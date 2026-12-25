"""Temporary helper mod generator for Vicdata Historical Portrait Studio v2."""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from typing import Any

from .clausewitz import (
    ClausewitzAssignment,
    ClausewitzNode,
    apply_definition_assignment,
    parse_clausewitz,
    serialize_clausewitz_node,
)
from .config import StudioConfig, load_overrides


STRIPPED_TEMPLATE_KEYS = frozenset({
    "on_created",
    "commander_usage",
    "agitator_usage",
    "interest_group_leader_usage",
    "executive_usage",
    "hq",
    "commander_rank",
})


def _assert_safe_mod_target(mod_dir: Path, user_mod_dir: Path) -> None:
    resolved_mod = mod_dir.resolve()
    resolved_root = user_mod_dir.resolve()
    if resolved_mod == resolved_root or resolved_root not in resolved_mod.parents:
        raise ValueError(
            f"Refusing to write mod outside VIC3_USER_MOD_DIR ({resolved_root}): {resolved_mod}"
        )


def _load_template_map(cfg: StudioConfig, branch: str) -> dict[str, ClausewitzNode]:
    sources: list[tuple[str, Path]] = [("vanilla", cfg.game_dir)]
    overlay_dir = cfg.mod_dir_for_branch(branch)
    if branch != "vanilla":
        if overlay_dir is None or not overlay_dir.exists():
            raise FileNotFoundError(
                f"Configured mod dir for branch {branch!r} does not exist: {overlay_dir}"
            )
        sources.append((branch, overlay_dir))

    definitions = {}
    for branch_name, root in sources:
        tpl_dir = root / "common" / "character_templates"
        if not tpl_dir.exists():
            continue
        for txt_path in sorted(tpl_dir.glob("*.txt")):
            rel_path = txt_path.relative_to(root).as_posix()
            parsed = parse_clausewitz(txt_path.read_text(encoding="utf-8-sig", errors="replace"))
            for assign in parsed.assignments:
                apply_definition_assignment(
                    definitions=definitions,
                    assignment=assign,
                    source_file=rel_path,
                    source_branch=branch_name,
                )
    return {k: v.node for k, v in definitions.items()}


def _build_sanitized_template_block(
    tpl_key: str,
    orig_node: ClausewitzNode,
    entry: dict[str, Any],
    override_entry: dict[str, Any],
) -> list[str]:
    node = orig_node.clone()
    effective_birth = entry.get("effective_birth_date")
    will_write_birth = bool(entry.get("needs_age_override") and effective_birth)
    extra_traits = [str(t) for t in entry.get("extra_visual_traits", []) if t]
    override_traits = override_entry.get("traits") if isinstance(override_entry, dict) else None

    filtered_assignments: list[ClausewitzAssignment] = []
    traits_assign: ClausewitzAssignment | None = None

    for assign in node.assignments:
        if assign.key in STRIPPED_TEMPLATE_KEYS:
            continue
        if assign.key == "birth_date" and will_write_birth:
            continue
        if assign.key == "age" and will_write_birth:
            continue
        if assign.key == "traits" and isinstance(override_traits, list):
            continue
        if assign.key == "traits" and isinstance(assign.value, ClausewitzNode):
            traits_assign = assign
        filtered_assignments.append(assign)

    if will_write_birth:
        filtered_assignments.append(
            ClausewitzAssignment(key="birth_date", op="=", value=str(effective_birth))
        )

    if isinstance(override_traits, list):
        rebuilt_traits = [str(t).strip() for t in override_traits if str(t).strip()]
        for tr in extra_traits:
            if tr not in rebuilt_traits:
                rebuilt_traits.append(tr)
        traits_node = ClausewitzNode(items=rebuilt_traits)
        filtered_assignments.append(
            ClausewitzAssignment(key="traits", op="=", value=traits_node)
        )
    elif extra_traits:
        if traits_assign is None:
            traits_node = ClausewitzNode(items=list(extra_traits))
            filtered_assignments.append(
                ClausewitzAssignment(key="traits", op="=", value=traits_node)
            )
        else:
            assert isinstance(traits_assign.value, ClausewitzNode)
            for tr in extra_traits:
                if tr not in traits_assign.value.items:
                    traits_assign.value.items.append(tr)

    extra_flags = override_entry.get("extra_flags")
    if isinstance(extra_flags, dict):
        extra_keys = set(extra_flags.keys())
        filtered_assignments = [a for a in filtered_assignments if a.key not in extra_keys]
        for fk, fv in extra_flags.items():
            val_str = ("yes" if fv else "no") if isinstance(fv, bool) else str(fv)
            filtered_assignments.append(
                ClausewitzAssignment(key=str(fk), op="=", value=val_str)
            )

    clean_node = ClausewitzNode(assignments=filtered_assignments, items=node.items)
    lines = [f"REPLACE:{tpl_key} = {{"]
    lines.extend(serialize_clausewitz_node(clean_node, indent=1))
    lines.append("}")
    return lines


def _generate_templates_file(
    cfg: StudioConfig,
    roster: dict[str, Any],
    overrides_entries: dict[str, Any],
) -> tuple[str, int]:
    branch = str(roster.get("branch", "vanilla"))
    tpl_map = _load_template_map(cfg, branch)
    lines: list[str] = [
        "# Auto-generated by Vicdata Historical Portrait Studio v2",
        "# Preserves original template key, DNA, and visual roles while stripping on_created/usage side-effects.",
        "",
    ]
    replaced_count = 0
    seen_templates: set[str] = set()

    for entry in roster.get("entries", []):
        tpl_key = str(entry["canonical_template"])
        if tpl_key in seen_templates:
            continue
        seen_templates.add(tpl_key)
        dna_key = str(entry["dna_key"])
        ov = overrides_entries.get(dna_key, {}) if isinstance(overrides_entries, dict) else {}
        needs_replace = bool(
            entry.get("needs_age_override")
            or entry.get("has_on_created")
            or entry.get("extra_visual_traits")
            or ov.get("birth_date")
            or ov.get("extra_flags")
            or ov.get("traits")
        )
        if not needs_replace:
            continue
        orig_node = tpl_map.get(tpl_key)
        if orig_node is None:
            raise KeyError(f"Canonical template {tpl_key} not found in {branch} source")
        lines.extend(_build_sanitized_template_block(tpl_key, orig_node, entry, ov))
        lines.append("")
        replaced_count += 1

    return "\n".join(lines), replaced_count


def _emit_create_character_block(entry: dict[str, Any], indent: int) -> list[str]:
    pad = "\t" * indent
    tpl_key = entry["canonical_template"]
    spawn_role = entry.get("spawn_role")
    lines = [
        f"{pad}create_character = {{",
        f"{pad}\ttemplate = {tpl_key}",
    ]
    if spawn_role == "ruler":
        lines.append(f"{pad}\truler = yes")
    elif spawn_role == "heir":
        lines.append(f"{pad}\their = yes")
    lines.extend([
        f"{pad}\tsave_temporary_scope_as = vicdata_studio_created",
        f"{pad}}}",
    ])
    return lines


def _emit_binary_dispatch_lines(
    entries: list[dict[str, Any]],
    indent: int,
    overrides_entries: dict[str, Any] | None = None,
) -> list[str]:
    pad = "\t" * indent
    if not entries:
        return []
    if len(entries) == 1:
        entry = entries[0]
        dna_key = str(entry.get("dna_key", ""))
        ov = overrides_entries.get(dna_key, {}) if isinstance(overrides_entries, dict) else {}
        raw_host_effects = ov.get("host_country_effects") if isinstance(ov, dict) else None
        host_effects = (
            [str(line).strip() for line in raw_host_effects if str(line).strip()]
            if isinstance(raw_host_effects, list)
            else []
        )
        home_tag = entry.get("home_country_tag")
        lines: list[str] = []
        if home_tag:
            lines.extend([
                f"{pad}if = {{",
                f"{pad}\tlimit = {{ exists = c:{home_tag} }}",
                f"{pad}\tc:{home_tag} = {{",
            ])
            for eff in host_effects:
                lines.append(f"{pad}\t\t{eff}")
            lines.extend(_emit_create_character_block(entry, indent + 2))
            lines.extend([
                f"{pad}\t}}",
                f"{pad}}}",
                f"{pad}else = {{",
            ])
            for eff in host_effects:
                lines.append(f"{pad}\t{eff}")
            lines.extend(_emit_create_character_block(entry, indent + 1))
            lines.append(f"{pad}}}")
        else:
            for eff in host_effects:
                lines.append(f"{pad}{eff}")
            lines.extend(_emit_create_character_block(entry, indent))

        lines.extend([
            f"{pad}set_variable = {{",
            f"{pad}\tname = vicdata_studio_current",
            f"{pad}\tvalue = scope:vicdata_studio_created",
            f"{pad}}}",
        ])
        return lines

    mid = len(entries) // 2
    left = entries[:mid]
    right = entries[mid:]
    split_idx = right[0]["idx"]

    lines = [
        f"{pad}if = {{",
        f"{pad}\tlimit = {{ var:vicdata_studio_idx < {split_idx} }}",
    ]
    lines.extend(_emit_binary_dispatch_lines(left, indent + 1, overrides_entries=overrides_entries))
    lines.append(f"{pad}}}")
    lines.append(f"{pad}else = {{")
    lines.extend(_emit_binary_dispatch_lines(right, indent + 1, overrides_entries=overrides_entries))
    lines.append(f"{pad}}}")
    return lines


def _generate_effects_file(
    roster: dict[str, Any],
    overrides_entries: dict[str, Any] | None = None,
) -> str:
    entries = list(roster.get("entries", []))
    total = len(entries)
    max_idx = max(0, total - 1)

    lines: list[str] = [
        "# Auto-generated by Vicdata Historical Portrait Studio v2",
        "",
        "vicdata_studio_clear_current = {",
        "\tif = {",
        "\t\tlimit = { exists = var:vicdata_studio_current }",
        "\t\tvar:vicdata_studio_current = { # character scope",
        "\t\t\tkill_character = {",
        "\t\t\t\thidden = yes",
        "\t\t\t}",
        "\t\t}",
        "\t\tremove_variable = vicdata_studio_current",
        "\t}",
        "}",
        "",
        "vicdata_studio_sync_bits = {",
        "\tif = {",
        "\t\tlimit = { exists = var:vicdata_studio_idx }",
        "\t\tset_local_variable = {",
        "\t\t\tname = vicdata_bit_rem",
        "\t\t\tvalue = var:vicdata_studio_idx",
        "\t\t}",
    ]

    for bit_idx in range(11, -1, -1):
        bit_val = 1 << bit_idx
        lines.extend([
            "\t\tif = {",
            f"\t\t\tlimit = {{ exists = local_var:vicdata_bit_rem  local_var:vicdata_bit_rem >= {bit_val} }}",
            f"\t\t\tset_variable = {{ name = vicdata_studio_b_{bit_idx} value = 1 }}",
            f"\t\t\tchange_local_variable = {{ name = vicdata_bit_rem subtract = {bit_val} }}",
            "\t\t}",
            "\t\telse = {",
            f"\t\t\tset_variable = {{ name = vicdata_studio_b_{bit_idx} value = 0 }}",
            "\t\t}",
        ])

    lines.extend([
        "\t}",
        "}",
        "",
        "vicdata_studio_spawn_current = {",
        "\tif = {",
        "\t\tlimit = { exists = var:vicdata_studio_idx }",
    ])
    lines.extend(_emit_binary_dispatch_lines(entries, indent=2, overrides_entries=overrides_entries))
    lines.extend([
        "\t}",
        "}",
        "",
        "vicdata_studio_open = {",
        "\tset_variable = { name = vicdata_studio_open value = 1 }",
        "\tset_variable = { name = vicdata_studio_idx value = 0 }",
        "\tvicdata_studio_clear_current = yes",
        "\tvicdata_studio_spawn_current = yes",
        "\tvicdata_studio_sync_bits = yes",
        "}",
        "",
        "vicdata_studio_next = {",
        "\tif = {",
        f"\t\tlimit = {{ exists = var:vicdata_studio_idx  var:vicdata_studio_idx < {max_idx} }}",
        "\t\tchange_variable = { name = vicdata_studio_idx add = 1 }",
        "\t\tvicdata_studio_clear_current = yes",
        "\t\tvicdata_studio_spawn_current = yes",
        "\t\tvicdata_studio_sync_bits = yes",
        "\t}",
        "}",
        "",
        "vicdata_studio_reset = {",
        "\tset_variable = { name = vicdata_studio_idx value = 0 }",
        "\tvicdata_studio_clear_current = yes",
        "\tvicdata_studio_spawn_current = yes",
        "\tvicdata_studio_sync_bits = yes",
        "}",
        "",
        "vicdata_studio_close = {",
        "\tvicdata_studio_clear_current = yes",
        "\tremove_variable = vicdata_studio_open",
        "}",
        "",
    ])
    return "\n".join(lines)


def _generate_sguis_file(roster: dict[str, Any]) -> str:
    max_idx = max(0, len(roster.get("entries", [])) - 1)
    lines: list[str] = [
        "# Auto-generated by Vicdata Historical Portrait Studio v2",
        "",
        "vicdata_studio_open_sgui = {",
        "\tscope = country",
        "\tis_shown = {",
        "\t\tvar:vicdata_studio_open ?= 1",
        "\t}",
        "}",
        "",
        "vicdata_studio_next_sgui = {",
        "\tscope = country",
        "\tis_valid = {",
        "\t\texists = var:vicdata_studio_idx",
        f"\t\tvar:vicdata_studio_idx < {max_idx}",
        "\t}",
        "\teffect = {",
        "\t\tvicdata_studio_next = yes",
        "\t}",
        "}",
        "",
        "vicdata_studio_reset_sgui = {",
        "\tscope = country",
        "\teffect = {",
        "\t\tvicdata_studio_reset = yes",
        "\t}",
        "}",
        "",
        "vicdata_studio_close_sgui = {",
        "\tscope = country",
        "\teffect = {",
        "\t\tvicdata_studio_close = yes",
        "\t}",
        "}",
        "",
    ]

    for bit_idx in range(12):
        lines.extend([
            f"vicdata_studio_bit_{bit_idx}_sgui = {{",
            "\tscope = country",
            "\tis_shown = {",
            f"\t\tvar:vicdata_studio_b_{bit_idx} ?= 1",
            "\t}",
            "}",
            "",
        ])
    return "\n".join(lines)


def _generate_decisions_file() -> str:
    return "\n".join([
        "vicdata_studio_open_decision = {",
        "\tis_shown = {",
        "\t\tis_player = yes",
        "\t}",
        "\tpossible = {",
        "\t\talways = yes",
        "\t}",
        "\twhen_taken = {",
        "\t\thidden_effect = {",
        "\t\t\tvicdata_studio_open = yes",
        "\t\t}",
        "\t}",
        "\tai_chance = {",
        "\t\tvalue = 0",
        "\t}",
        "}",
        "",
    ])


def _generate_camera_file() -> str:
    return "\n".join([
        "camera_vicdata_bust = {",
        "\tcamera = {",
        "\t\tposition = cylindrical{ 265 -14 10 } # Radius, height, angle",
        "\t\tposition_node = camera_torso_look_at",
        "",
        "\t\tlook_at = { 0 -14 0 } # L/R, U/D, F/B",
        "\t\tlook_at_node = bn_h_head_mid",
        "\t\tfov = 20",
        "\t\tcamera_near_far = { 10 450 }",
        "\t}",
        "",
        '\tunknown = "gfx/portraits/example_portraits/unknown.dds"',
        "}",
        "",
    ])


def _generate_gui_file(cfg: StudioConfig) -> str:
    layout = cfg.layout
    wx, wy, ww, wh = layout.studio_window_rect
    px, py, pw, ph = layout.portrait_crop_rect
    rel_px = px - wx
    rel_py = py - wy

    pb = layout.pixel_bar
    bar_rel_x = pb.origin_client[0] - wx
    bar_rel_y = pb.origin_client[1] - wy
    step = pb.cell_size + pb.cell_gap
    bar_width = pb.total_cells * pb.cell_size + (pb.total_cells - 1) * pb.cell_gap

    next_cx, next_cy = layout.buttons.next_click_client
    reset_cx, reset_cy = layout.buttons.reset_click_client
    close_cx, close_cy = layout.buttons.close_click_client
    next_w, next_h = 200, 30
    reset_w, reset_h = 120, 30
    close_w, close_h = 80, 30

    next_x = (next_cx - wx) - next_w // 2
    next_y = (next_cy - wy) - next_h // 2
    reset_x = (reset_cx - wx) - reset_w // 2
    reset_y = (reset_cy - wy) - reset_h // 2
    close_x = (close_cx - wx) - close_w // 2
    close_y = (close_cy - wy) - close_h // 2

    lines: list[str] = [
        "widget = {",
        '\tname = "vicdata_portrait_studio_window"',
        "\tlayer = top",
        "\tparentanchor = top|left",
        f"\tposition = {{ {wx} {wy} }}",
        f"\tsize = {{ {ww} {wh} }}",
        "\tignore_in_debug_draw = yes",
        '\tvisible = "[And(IsInGame, GetScriptedGui(\'vicdata_studio_open_sgui\').IsShown(GuiScope.SetRoot(GetPlayer.MakeScope).End))]"',
        '\tdatacontext = "[GetPlayer.MakeScope.Var(\'vicdata_studio_current\').GetCharacter]"',
        "",
        "\t# 不透明主背景底板，防止下方地图或 HUD 透出干扰读码与抠图",
        "\ticon = {",
        "\t\tsize = { 100% 100% }",
        '\t\ttexture = "gfx/interface/backgrounds/white.dds"',
        "\t\tcolor = { 0.08 0.09 0.11 1.0 }",
        "\t\tusing = clickthrough_blocker",
        "\t}",
        "",
        "\t# 纯净肖像裁切区（740x925 超采样视口 + 专用半身镜头，无边框/图标/点击交互）",
        "\twidget = {",
        '\t\tname = "vicdata_studio_portrait_viewport"',
        f"\t\tposition = {{ {rel_px} {rel_py} }}",
        f"\t\tsize = {{ {pw} {ph} }}",
        "",
        "\t\ticon = {",
        "\t\t\tsize = { 100% 100% }",
        '\t\t\ttexture = "gfx/interface/backgrounds/white.dds"',
        "\t\t\tcolor = { 0.09 0.10 0.12 1.0 }",
        "\t\t}",
        "",
        "\t\tcharacter_portrait_base_no_mask = {",
        '\t\t\tdatacontext = "[GetPlayer.MakeScope.Var(\'vicdata_studio_current\')]"',
        "\t\t\tignore_in_debug_draw = yes",
        f"\t\t\tsize = {{ {pw} {ph} }}",
        "",
        '\t\t\tblockoverride "portrait_size" {',
        f"\t\t\t\tsize = {{ {pw} {ph} }}",
        "\t\t\t}",
        "",
        '\t\t\tblockoverride "portrait_texture" {',
        '\t\t\t\tportrait_texture = "[Scope.GetCharacter.GetAnimatedPortrait(\'politician_environment\', \'camera_vicdata_bust\', \'idle\', GetPortraitRenderSize(PdxGuiWidget.Self))]"',
        "\t\t\t}",
        "",
        '\t\t\tblockoverride "portrait_frame" {}',
        '\t\t\tblockoverride "portrait_icons" {}',
        '\t\t\tblockoverride "tooltip" {}',
        '\t\t\tblockoverride "show_hat" {}',
        '\t\t\tblockoverride "portrait_button" {}',
        "\t\t}",
        "\t}",
        "",
        "\t# 裁切区之外：当前序号与角色姓名调试文本",
        "\ttextbox = {",
        f"\t\tposition = {{ {rel_px} {rel_py + ph + 5} }}",
        f"\t\tsize = {{ {pw} 22 }}",
        "\t\talign = hcenter|nobaseline",
        '\t\tdefault_format = "#header"',
        '\t\traw_text = "Idx [GetPlayer.MakeScope.Var(\'vicdata_studio_idx\').GetValue|0] | [Character.GetFullNameNoFormatting]"',
        "\t}",
        "",
        "\t# 14 格二进制像素状态条：[SYNC_W] + [bit_11 .. bit_0] + [SYNC_B]",
        "\twidget = {",
        '\t\tname = "vicdata_studio_pixel_bar"',
        f"\t\tposition = {{ {bar_rel_x} {bar_rel_y} }}",
        f"\t\tsize = {{ {bar_width} {pb.cell_size} }}",
        "",
        "\t\t# 第 0 格：SYNC_W 恒白锚块",
        "\t\ticon = {",
        "\t\t\tposition = { 0 0 }",
        f"\t\t\tsize = {{ {pb.cell_size} {pb.cell_size} }}",
        '\t\t\ttexture = "gfx/interface/backgrounds/white.dds"',
        "\t\t\tcolor = { 1.0 1.0 1.0 1.0 }",
        "\t\t}",
    ]

    for cell_idx in range(1, 13):
        bit_idx = 12 - cell_idx
        cx = cell_idx * step
        lines.extend([
            "",
            f"\t\t# 第 {cell_idx} 格：bit_{bit_idx}",
            "\t\ticon = {",
            f"\t\t\tposition = {{ {cx} 0 }}",
            f"\t\t\tsize = {{ {pb.cell_size} {pb.cell_size} }}",
            '\t\t\ttexture = "gfx/interface/backgrounds/white.dds"',
            "\t\t\tcolor = { 0.0 0.0 0.0 1.0 }",
            "\t\t}",
            "\t\ticon = {",
            f"\t\t\tposition = {{ {cx} 0 }}",
            f"\t\t\tsize = {{ {pb.cell_size} {pb.cell_size} }}",
            '\t\t\ttexture = "gfx/interface/backgrounds/white.dds"',
            "\t\t\tcolor = { 1.0 1.0 1.0 1.0 }",
            f'\t\t\tvisible = "[GetScriptedGui(\'vicdata_studio_bit_{bit_idx}_sgui\').IsShown(GuiScope.SetRoot(GetPlayer.MakeScope).End)]"',
            "\t\t}",
        ])

    sync_b_x = 13 * step
    lines.extend([
        "",
        "\t\t# 第 13 格：SYNC_B 恒黑锚块",
        "\t\ticon = {",
        f"\t\t\tposition = {{ {sync_b_x} 0 }}",
        f"\t\t\tsize = {{ {pb.cell_size} {pb.cell_size} }}",
        '\t\t\ttexture = "gfx/interface/backgrounds/white.dds"',
        "\t\t\tcolor = { 0.0 0.0 0.0 1.0 }",
        "\t\t}",
        "\t}",
        "",
        "\t# 固定坐标 Next 按钮（唯一主控步进按钮）",
        "\tbutton = {",
        '\t\tname = "vicdata_studio_next_button"',
        "\t\tusing = default_button_primary",
        f"\t\tposition = {{ {next_x} {next_y} }}",
        f"\t\tsize = {{ {next_w} {next_h} }}",
        '\t\traw_text = "Next"',
        '\t\tenabled = "[GetScriptedGui(\'vicdata_studio_next_sgui\').IsValid(GuiScope.SetRoot(GetPlayer.MakeScope).End)]"',
        '\t\tonclick = "[GetScriptedGui(\'vicdata_studio_next_sgui\').Execute(GuiScope.SetRoot(GetPlayer.MakeScope).End)]"',
        "\t}",
        "",
        "\t# 固定坐标 Reset 按钮",
        "\tbutton = {",
        '\t\tname = "vicdata_studio_reset_button"',
        "\t\tusing = default_button",
        f"\t\tposition = {{ {reset_x} {reset_y} }}",
        f"\t\tsize = {{ {reset_w} {reset_h} }}",
        '\t\traw_text = "Reset"',
        '\t\tonclick = "[GetScriptedGui(\'vicdata_studio_reset_sgui\').Execute(GuiScope.SetRoot(GetPlayer.MakeScope).End)]"',
        "\t}",
        "",
        "\t# 固定坐标 Close 按钮",
        "\tbutton = {",
        '\t\tname = "vicdata_studio_close_button"',
        "\t\tusing = default_button",
        f"\t\tposition = {{ {close_x} {close_y} }}",
        f"\t\tsize = {{ {close_w} {close_h} }}",
        '\t\traw_text = "Close"',
        '\t\tshortcut = "close_window"',
        '\t\tonclick = "[GetScriptedGui(\'vicdata_studio_close_sgui\').Execute(GuiScope.SetRoot(GetPlayer.MakeScope).End)]"',
        "\t}",
        "}",
        "",
    ])
    return "\n".join(lines)


def _generate_localization_files() -> tuple[str, str]:
    en = "\n".join([
        "l_english:",
        ' vicdata_studio_open_decision: "Open Vicdata Portrait Studio v2"',
        ' vicdata_studio_open_decision_desc: "Opens the fixed-viewport historical character portrait studio overlay for automated capture."',
        "",
    ])
    zh = "\n".join([
        "l_simp_chinese:",
        ' vicdata_studio_open_decision: "打开 Vicdata 历史肖像展柜 v2"',
        ' vicdata_studio_open_decision_desc: "打开固定视口的历史角色肖像展柜，用于自动化批量抓图。"',
        "",
    ])
    return en, zh


def validate_braces_balanced(text: str, file_label: str) -> None:
    depth = 0
    in_quote = False
    escaped = False
    for line_no, line in enumerate(text.splitlines(), start=1):
        for ch in line:
            if escaped:
                escaped = False
                continue
            if ch == "\\" and in_quote:
                escaped = True
                continue
            if ch == '"':
                in_quote = not in_quote
                continue
            if not in_quote:
                if ch == "#":
                    break
                if ch == "{":
                    depth += 1
                elif ch == "}":
                    depth -= 1
                    if depth < 0:
                        raise ValueError(f"Unmatched '}}' in {file_label}:{line_no}")
    if depth != 0:
        raise ValueError(f"Unclosed '{{' (depth={depth}) in {file_label}")


def generate_helper_mod(
    cfg: StudioConfig,
    branch: str = "vanilla",
    roster_path: Path | None = None,
    overrides_path: Path | None = None,
    only_overrides: bool = False,
) -> dict[str, Any]:
    r_path = roster_path if roster_path is not None else cfg.roster_path(branch)
    if not r_path.exists():
        raise FileNotFoundError(f"Roster not found: {r_path}. Run 'scan' first.")
    roster = json.loads(r_path.read_text(encoding="utf-8-sig"))

    overrides_doc = load_overrides(
        overrides_path if overrides_path is not None else cfg.default_overrides_path()
    )
    overrides_entries = overrides_doc.get("entries", {})

    if only_overrides:
        filtered = [
            e for e in roster.get("entries", [])
            if overrides_entries.get(e["dna_key"], {}).get("recapture")
        ]
        for i, item in enumerate(filtered):
            item["idx"] = i
        roster["entries"] = filtered

    entries = roster.get("entries", [])
    if len(entries) > 4096:
        raise ValueError(
            f"12-bit pixel bar supports at most 4096 entries, got {len(entries)}"
        )

    mod_dir = cfg.target_mod_dir()
    _assert_safe_mod_target(mod_dir, cfg.user_mod_dir)
    if mod_dir.exists():
        shutil.rmtree(mod_dir)
    mod_dir.mkdir(parents=True, exist_ok=True)

    metadata = {
        "name": "Vicdata Historical Portrait Studio v2",
        "id": "vicdata.portrait.studio.v2",
        "version": "2.0.0",
        "supported_game_version": "1.15.*",
        "short_description": f"Auto-generated portrait capture studio overlay for Vicdata ({branch}, {len(entries)} entries).",
        "tags": ["Utilities", "Graphics"],
        "relationships": [],
        "game_custom_data": {
            "multiplayer_synchronized": False,
        },
    }

    templates_txt, replaced_count = _generate_templates_file(cfg, roster, overrides_entries)
    effects_txt = _generate_effects_file(roster, overrides_entries=overrides_entries)
    sguis_txt = _generate_sguis_file(roster)
    decisions_txt = _generate_decisions_file()
    camera_txt = _generate_camera_file()
    widgets_txt = 'gui/vicdata_portrait_studio.gui = vicdata_portrait_studio_window\n'
    gui_txt = _generate_gui_file(cfg)
    loc_en_yml, loc_zh_yml = _generate_localization_files()

    files_to_write: list[tuple[Path, str, str]] = [
        (mod_dir / ".metadata" / "metadata.json", json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", "utf-8"),
        (mod_dir / "common" / "character_templates" / "zz_vicdata_studio_templates.txt", templates_txt, "utf-8-sig"),
        (mod_dir / "common" / "scripted_effects" / "vicdata_studio_effects.txt", effects_txt, "utf-8-sig"),
        (mod_dir / "common" / "scripted_guis" / "vicdata_studio_sguis.txt", sguis_txt, "utf-8-sig"),
        (mod_dir / "common" / "decisions" / "vicdata_studio_decisions.txt", decisions_txt, "utf-8-sig"),
        (mod_dir / "gfx" / "portraits" / "cameras" / "zz_vicdata_studio_camera.txt", camera_txt, "utf-8-sig"),
        (mod_dir / "gui" / "scripted_widgets" / "vicdata_portrait_studio_widgets.txt", widgets_txt, "utf-8-sig"),
        (mod_dir / "gui" / "vicdata_portrait_studio.gui", gui_txt, "utf-8-sig"),
        (mod_dir / "localization" / "english" / "vicdata_studio_l_english.yml", loc_en_yml, "utf-8-sig"),
        (mod_dir / "localization" / "simp_chinese" / "vicdata_studio_l_simp_chinese.yml", loc_zh_yml, "utf-8-sig"),
    ]

    for target_path, content, encoding in files_to_write:
        if target_path.suffix in (".txt", ".gui"):
            validate_braces_balanced(content, target_path.name)
        target_path.parent.mkdir(parents=True, exist_ok=True)
        target_path.write_text(content, encoding=encoding, newline="\n")

    return {
        "mod_dir": mod_dir.as_posix(),
        "branch": branch,
        "entry_count": len(entries),
        "replaced_template_count": replaced_count,
        "files_written": [p.relative_to(mod_dir).as_posix() for p, _, _ in files_to_write],
    }
