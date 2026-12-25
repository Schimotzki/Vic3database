"""Scanner for Victoria 3 character templates and DNA definitions."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .clausewitz import (
    ClausewitzNode,
    DefinitionRecord,
    apply_definition_assignment,
    compute_dna_hash,
    extract_top_level_dna_blocks,
    parse_clausewitz,
    strip_comments,
)
from .config import StudioConfig, load_overrides
from .localization import format_character_names, load_localization_dir


HAS_TEMPLATE_RE = re.compile(r"\bhas_template\s*=\s*([A-Za-z0-9_.-]+)")
COUNTRY_TAG_DEF_RE = re.compile(
    r"(?m)^(?:(?:REPLACE_OR_CREATE|REPLACE|TRY_REPLACE|INJECT|TRY_INJECT|CREATE):)?([A-Z0-9]{3})\s*=\s*\{"
)
COUNTRY_SCOPE_RE = re.compile(r"\bc:([A-Z0-9]{3})\b")
COUNTRY_FILE_RE = re.compile(r"^country_([a-z0-9]{3})\.txt$", re.IGNORECASE)
ECCHI_FILE_TAG_RE = re.compile(r"^ecchi_leaders_([a-z0-9]{3})(?:_.*)?\.txt$", re.IGNORECASE)
FILE_HOME_TAG_PREFIX_RULES: tuple[tuple[str, str], ...] = (
    ("new_historical_german_", "PRU"),
    ("new_historical_french_", "FRA"),
    ("new_historical_austrian_", "AUS"),
    ("grefm_", "GRE"),
    ("usfp_", "USA"),
    ("dsk_leaders_usa", "USA"),
)
UNFORMED_1836_FALLBACK: dict[str, str] = {
    "GER": "PRU",
    "NGF": "PRU",
    "SGF": "BAV",
    "FND": "PRU",
    "ITA": "SAR",
    "CZH": "AUS",
    "ROM": "WAL",
    "POL": "KRA",
    "YUG": "SER",
    "SCA": "SWE",
    "BYZ": "GRE",
    "HRE": "AUS",
    "CSA": "USA",
}
SUMMON_RULER_RE = re.compile(
    r"TEMPLATE\s*=\s*([A-Za-z0-9_.-]+)\s+ON_CREATED_EFFECT\s*=\s*summon_generic_make_ruler_effect"
)
CREATE_CHAR_RE = re.compile(r"\bcreate_character\s*=\s*\{")
RESTRICTED_ROLE_KEYS = ("ruler", "heir", "ig_leader")


@dataclass
class DnaRecord:
    dna_key: str
    dna_hash: str
    source_branch: str
    source_file: str


def _collect_portrait_modifier_templates(roots: list[Path]) -> set[str]:
    matched: set[str] = set()
    for root in roots:
        pm_dir = root / "gfx" / "portraits" / "portrait_modifiers"
        if not pm_dir.exists():
            continue
        for txt_path in sorted(pm_dir.glob("*.txt")):
            text = txt_path.read_text(encoding="utf-8-sig", errors="replace")
            matched.update(HAS_TEMPLATE_RE.findall(text))
    return matched


def _collect_country_tags(roots: list[Path]) -> set[str]:
    tags: set[str] = set()
    for root in roots:
        cd_dir = root / "common" / "country_definitions"
        if not cd_dir.exists():
            continue
        for txt_path in sorted(cd_dir.glob("*.txt")):
            text = strip_comments(txt_path.read_text(encoding="utf-8-sig", errors="replace"))
            tags.update(COUNTRY_TAG_DEF_RE.findall(text))
    return tags


def _collect_history_template_countries(
    roots: list[Path], valid_tags: set[str]
) -> dict[str, str]:
    mapping: dict[str, str] = {}
    for root in roots:
        hist_dir = root / "common" / "history" / "characters"
        if not hist_dir.exists():
            continue
        for txt_path in sorted(hist_dir.glob("*.txt")):
            parsed = parse_clausewitz(txt_path.read_text(encoding="utf-8-sig", errors="replace"))
            root_chars = parsed.get_last("CHARACTERS")
            container = root_chars if isinstance(root_chars, ClausewitzNode) else parsed
            for assign in container.assignments:
                m = re.match(r"^c:([A-Z0-9]{3})$", assign.key)
                if not m or not isinstance(assign.value, ClausewitzNode):
                    continue
                tag = m.group(1)
                if valid_tags and tag not in valid_tags:
                    continue
                for sub in assign.value.assignments:
                    if sub.key == "create_character" and isinstance(sub.value, ClausewitzNode):
                        tpl = sub.value.get_last("template")
                        if tpl and not isinstance(tpl, ClausewitzNode):
                            mapping[str(tpl).strip()] = tag
    return mapping


def _collect_history_state_owners(
    roots: list[Path], valid_tags: set[str]
) -> tuple[dict[str, str], set[str]]:
    """Parse 1836 state ownership and starting country tags from common/history/states."""
    state_owners: dict[str, str] = {}
    starting_tags: set[str] = set()
    for root in roots:
        states_dir = root / "common" / "history" / "states"
        if not states_dir.exists():
            continue
        for txt_path in sorted(states_dir.glob("*.txt")):
            parsed = parse_clausewitz(txt_path.read_text(encoding="utf-8-sig", errors="replace"))
            states_node = parsed.get_last("STATES")
            container = states_node if isinstance(states_node, ClausewitzNode) else parsed
            for assign in container.assignments:
                sm = re.match(r"^(?:s:)?(STATE_[A-Za-z0-9_]+)$", assign.key)
                if not sm or not isinstance(assign.value, ClausewitzNode):
                    continue
                state_key = sm.group(1)
                first_owner: str | None = None
                for sub in assign.value.assignments:
                    if sub.key != "create_state" or not isinstance(sub.value, ClausewitzNode):
                        continue
                    raw_country = sub.value.get_last("country")
                    if not raw_country or isinstance(raw_country, ClausewitzNode):
                        continue
                    cm = COUNTRY_SCOPE_RE.search(str(raw_country))
                    if not cm:
                        continue
                    tag = cm.group(1).upper()
                    if valid_tags and tag not in valid_tags:
                        continue
                    starting_tags.add(tag)
                    if first_owner is None:
                        first_owner = tag
                if first_owner is not None:
                    state_owners[state_key] = first_owner
    return state_owners, starting_tags


def _extract_braced_blocks(text: str, start_re: re.Pattern[str]) -> list[str]:
    blocks: list[str] = []
    n = len(text)
    for m in start_re.finditer(text):
        i = m.end() - 1
        depth = 0
        in_quote = False
        escaped = False
        for j in range(i, min(n, i + 2500)):
            c = text[j]
            if escaped:
                escaped = False
            elif c == "\\" and in_quote:
                escaped = True
            elif c == '"':
                in_quote = not in_quote
            elif not in_quote:
                if c == "{":
                    depth += 1
                elif c == "}":
                    depth -= 1
                    if depth == 0:
                        blocks.append(text[m.start() : j + 1])
                        break
    return blocks


def _collect_scripted_roles(roots: list[Path]) -> tuple[set[str], set[str]]:
    ruler_tpls: set[str] = set()
    heir_tpls: set[str] = set()
    for root in roots:
        scan_dirs = [
            root / "common" / "scripted_effects",
            root / "events",
        ]
        for base_dir in scan_dirs:
            if not base_dir.exists():
                continue
            for txt_path in sorted(base_dir.rglob("*.txt")):
                cleaned = strip_comments(txt_path.read_text(encoding="utf-8-sig", errors="replace"))
                for m in SUMMON_RULER_RE.finditer(cleaned):
                    ruler_tpls.add(m.group(1))
                for blk in _extract_braced_blocks(cleaned, CREATE_CHAR_RE):
                    tm = re.search(r"\btemplate\s*=\s*([A-Za-z0-9_.-]+)", blk)
                    if not tm:
                        continue
                    tpl = tm.group(1)
                    if "set_character_as_ruler" in blk or re.search(r"\bruler\s*=\s*yes", blk):
                        ruler_tpls.add(tpl)
                    if re.search(r"\bheir\s*=\s*yes", blk):
                        heir_tpls.add(tpl)
    return ruler_tpls, heir_tpls


def _collect_dna_records(sources: list[tuple[str, Path]]) -> dict[str, DnaRecord]:
    records: dict[str, DnaRecord] = {}
    for branch_name, root in sources:
        dna_dir = root / "common" / "dna_data"
        if not dna_dir.exists():
            continue
        for txt_path in sorted(dna_dir.glob("*.txt")):
            rel_path = txt_path.relative_to(root).as_posix()
            text = txt_path.read_text(encoding="utf-8-sig", errors="replace")
            for directive, key, normalized in extract_top_level_dna_blocks(text):
                if directive in ("TRY_REPLACE", "TRY_INJECT") and key not in records:
                    continue
                if directive == "CREATE" and key in records:
                    continue
                records[key] = DnaRecord(
                    dna_key=key,
                    dna_hash=compute_dna_hash(normalized),
                    source_branch=branch_name,
                    source_file=rel_path,
                )
    return records


def _collect_template_records(sources: list[tuple[str, Path]]) -> dict[str, DefinitionRecord]:
    definitions: dict[str, DefinitionRecord] = {}
    for branch_name, root in sources:
        tpl_dir = root / "common" / "character_templates"
        if not tpl_dir.exists():
            continue
        for txt_path in sorted(tpl_dir.glob("*.txt")):
            rel_path = txt_path.relative_to(root).as_posix()
            text = txt_path.read_text(encoding="utf-8-sig", errors="replace")
            parsed = parse_clausewitz(text)
            for assign in parsed.assignments:
                apply_definition_assignment(
                    definitions=definitions,
                    assignment=assign,
                    source_file=rel_path,
                    source_branch=branch_name,
                )
    return definitions


def _parse_birth_year(birth_date: str | None) -> int | None:
    if not birth_date:
        return None
    m = re.match(r"^(\d{3,4})\.", str(birth_date).strip())
    return int(m.group(1)) if m else None


def _parse_int(value: Any) -> int | None:
    if value is None or isinstance(value, ClausewitzNode):
        return None
    try:
        return int(float(str(value).strip()))
    except ValueError:
        return None


def _is_truthy(value: Any) -> bool:
    return str(value).strip().lower() == "yes"


def _extract_traits(node: ClausewitzNode) -> list[str]:
    traits_val = node.get_last("traits")
    if isinstance(traits_val, ClausewitzNode):
        return [str(x) for x in traits_val.items if not isinstance(x, ClausewitzNode)]
    return []


def _find_tags_in_node(node: ClausewitzNode) -> list[str]:
    found: list[str] = []
    for item in node.items:
        if isinstance(item, ClausewitzNode):
            found.extend(_find_tags_in_node(item))
        else:
            found.extend(COUNTRY_SCOPE_RE.findall(str(item)))
    for assign in node.assignments:
        found.extend(COUNTRY_SCOPE_RE.findall(assign.key))
        if isinstance(assign.value, ClausewitzNode):
            found.extend(_find_tags_in_node(assign.value))
        else:
            found.extend(COUNTRY_SCOPE_RE.findall(str(assign.value)))
    return found


def _extract_home_region_key(node: ClausewitzNode) -> str | None:
    raw = node.get_last("home_region")
    if not raw or isinstance(raw, ClausewitzNode):
        return None
    val = str(raw).strip()
    if val.startswith("s:"):
        val = val[2:]
    return val if val.startswith("STATE_") else None


def _resolve_home_country_tag(
    rec: DefinitionRecord,
    history_countries: dict[str, str],
    valid_tags: set[str],
    state_owners: dict[str, str] | None = None,
    starting_tags: set[str] | None = None,
) -> str | None:
    resolved: str | None = None

    # 1. common/history/characters/*.txt 精确开局归属
    if rec.key in history_countries:
        resolved = history_countries[rec.key]

    # 2. 来源文件 country_<tag>.txt 或 RA 专项文件名映射
    if resolved is None:
        for sf in reversed(rec.source_files):
            fname = Path(sf).name
            m = COUNTRY_FILE_RE.match(fname)
            if m:
                tag = m.group(1).upper()
                if not valid_tags or tag in valid_tags:
                    resolved = tag
                    break
            em = ECCHI_FILE_TAG_RE.match(fname)
            if em:
                tag = em.group(1).upper()
                if not valid_tags or tag in valid_tags:
                    resolved = tag
                    break
            lower_name = fname.lower()
            for prefix, mapped_tag in FILE_HOME_TAG_PREFIX_RULES:
                if lower_name.startswith(prefix) and (not valid_tags or mapped_tag in valid_tags):
                    resolved = mapped_tag
                    break
            if resolved is not None:
                break

    # 3. 模板内 *_usage 触发器中的 c:<TAG>
    if resolved is None:
        for usage_key in (
            "commander_usage",
            "agitator_usage",
            "interest_group_leader_usage",
            "executive_usage",
        ):
            usage_node = rec.node.get_last(usage_key)
            if isinstance(usage_node, ClausewitzNode):
                for tag in _find_tags_in_node(usage_node):
                    if not valid_tags or tag in valid_tags:
                        resolved = tag
                        break
            if resolved is not None:
                break

    # 3b. 模板内 home_region 反查 1836 州区拥有国
    home_region_key = _extract_home_region_key(rec.node)
    if resolved is None and home_region_key and state_owners:
        owner_tag = state_owners.get(home_region_key)
        if owner_tag and (not valid_tags or owner_tag in valid_tags):
            resolved = owner_tag

    # 4. 模板名前缀 <TAG>_
    if resolved is None:
        pm = re.match(r"^([A-Za-z0-9]{3})_", rec.key)
        if pm:
            tag = pm.group(1).upper()
            if tag in valid_tags:
                resolved = tag

    # 5. 若解析出的国家在 1836 开局不存在（例如未统一的 GER/ITA/CZH），回退到 1836 母国以便 c:<TAG> 生效
    if resolved is not None and starting_tags and resolved not in starting_tags:
        if home_region_key and state_owners:
            owner_tag = state_owners.get(home_region_key)
            if owner_tag and owner_tag in starting_tags:
                return owner_tag
        fallback_tag = UNFORMED_1836_FALLBACK.get(resolved)
        if fallback_tag and fallback_tag in starting_tags:
            return fallback_tag

    return resolved


def _node_contains_value(node: ClausewitzNode, key: str, value: str) -> bool:
    for assign in node.assignments:
        if assign.key == key and not isinstance(assign.value, ClausewitzNode):
            if str(assign.value).strip() == value:
                return True
        if isinstance(assign.value, ClausewitzNode):
            if _node_contains_value(assign.value, key, value):
                return True
    return False


def _choose_canonical_template(
    candidates: list[DefinitionRecord],
    pm_templates: set[str],
    override_canonical: str | None,
) -> DefinitionRecord:
    if override_canonical:
        for rec in candidates:
            if rec.key == override_canonical:
                return rec

    def sort_key(rec: DefinitionRecord) -> tuple[int, int, int, str]:
        node = rec.node
        has_pm = 0 if rec.key in pm_templates else 1
        birth_year = _parse_birth_year(
            str(node.get_last("birth_date")) if node.has_key("birth_date") else None
        )
        is_adult_1836 = 0 if (birth_year is not None and birth_year <= 1816) else 1
        has_culture = 0 if node.has_key("culture") else 1
        return (has_pm, is_adult_1836, has_culture, rec.key)

    return sorted(candidates, key=sort_key)[0]


def _load_existing_index_hashes(index_path: Path | None) -> dict[str, str]:
    if index_path is None or not index_path.exists():
        return {}
    data = json.loads(index_path.read_text(encoding="utf-8-sig"))
    items = data.get("items", []) if isinstance(data, dict) else []
    result: dict[str, str] = {}
    for item in items:
        dk = item.get("dna_key")
        dh = item.get("dna_hash")
        if dk and dh:
            result[str(dk)] = str(dh)
    return result


def scan_roster(
    cfg: StudioConfig,
    branch: str = "vanilla",
    overrides_path: Path | None = None,
    only_missing: bool = False,
    diff_index_path: Path | None = None,
    only_overrides: bool = False,
    sample_list_path: Path | None = None,
    output_roster_path: Path | None = None,
) -> dict[str, Any]:
    if branch not in ("vanilla", "vc", "ra"):
        raise ValueError(f"Unsupported branch: {branch}")

    if not cfg.game_dir.exists():
        raise FileNotFoundError(f"VIC3_GAME_DIR does not exist: {cfg.game_dir}")

    sources: list[tuple[str, Path]] = [("vanilla", cfg.game_dir)]
    overlay_dir = cfg.mod_dir_for_branch(branch)
    if branch != "vanilla":
        if overlay_dir is None or not overlay_dir.exists():
            raise FileNotFoundError(
                f"Configured mod dir for branch {branch!r} does not exist: {overlay_dir}"
            )
        sources.append((branch, overlay_dir))

    source_roots = [p for _, p in sources]
    overrides_doc = load_overrides(
        overrides_path if overrides_path is not None else cfg.default_overrides_path()
    )
    override_defaults = overrides_doc.get("defaults", {})
    override_entries = overrides_doc.get("entries", {})

    adult_birth_date = str(override_defaults.get("adult_birth_date", "1801.1.1"))
    elder_birth_date = str(override_defaults.get("elder_birth_date", "1786.1.1"))
    late_year_threshold = int(override_defaults.get("late_birth_year_threshold", 1816))
    elder_year_threshold = int(override_defaults.get("elder_birth_year_threshold", 1756))

    dna_records = _collect_dna_records(sources)
    template_records = _collect_template_records(sources)
    pm_templates = _collect_portrait_modifier_templates(source_roots)
    valid_tags = _collect_country_tags(source_roots)
    history_countries = _collect_history_template_countries(source_roots, valid_tags)
    state_owners, starting_tags = _collect_history_state_owners(source_roots, valid_tags)
    scripted_rulers, scripted_heirs = _collect_scripted_roles(source_roots)
    loc_en = load_localization_dir(source_roots, "english")
    loc_zh = load_localization_dir(source_roots, "simp_chinese")

    templates_by_dna: dict[str, list[DefinitionRecord]] = {}
    templates_with_valid_dna = 0
    for rec in template_records.values():
        raw_dna = rec.node.get_last("dna")
        if not raw_dna or isinstance(raw_dna, ClausewitzNode):
            continue
        dna_key = str(raw_dna).strip()
        if dna_key not in dna_records:
            continue
        templates_with_valid_dna += 1
        templates_by_dna.setdefault(dna_key, []).append(rec)

    sample_order: dict[str, int] | None = None
    if sample_list_path is not None:
        sample_doc = json.loads(sample_list_path.read_text(encoding="utf-8-sig"))
        sample_keys = sample_doc.get("dna_keys", [])
        sample_order = {str(k): i for i, k in enumerate(sample_keys)}

    existing_raw_dir = cfg.raw_dir(branch)
    dist_index_path = cfg.dist_dir(branch) / "portraits-index.json"
    current_dist_hashes = _load_existing_index_hashes(dist_index_path)
    diff_hashes = _load_existing_index_hashes(diff_index_path)

    raw_entries: list[dict[str, Any]] = []
    age_overridden_total = 0

    for dna_key in sorted(templates_by_dna.keys()):
        ov = override_entries.get(dna_key, {}) if isinstance(override_entries, dict) else {}
        if ov.get("skip"):
            continue
        if sample_order is not None and dna_key not in sample_order:
            continue

        candidates = templates_by_dna[dna_key]
        canonical = _choose_canonical_template(
            candidates=candidates,
            pm_templates=pm_templates,
            override_canonical=ov.get("canonical_template"),
        )
        node = canonical.node
        dna_rec = dna_records[dna_key]

        orig_birth = str(node.get_last("birth_date")).strip() if node.has_key("birth_date") else None
        orig_age = _parse_int(node.get_last("age")) if node.has_key("age") else None
        birth_year = _parse_birth_year(orig_birth)

        needs_age_override = False
        effective_birth_date = orig_birth
        age_override_reason = None

        if ov.get("birth_date"):
            needs_age_override = True
            effective_birth_date = str(ov["birth_date"])
            age_override_reason = "override_birth_date"
        elif birth_year is not None and birth_year > late_year_threshold:
            needs_age_override = True
            effective_birth_date = adult_birth_date
            age_override_reason = f"birth_date_after_{late_year_threshold}"
        elif birth_year is not None and birth_year < elder_year_threshold:
            needs_age_override = True
            effective_birth_date = elder_birth_date
            age_override_reason = f"birth_date_before_{elder_year_threshold}"
        elif orig_birth is None and orig_age is not None and (orig_age < 20 or orig_age > 80):
            needs_age_override = True
            effective_birth_date = adult_birth_date
            age_override_reason = "age_out_of_adult_range"

        if needs_age_override:
            age_overridden_total += 1

        restricted_roles = [
            rk for rk in RESTRICTED_ROLE_KEYS if _is_truthy(node.get_last(rk, ""))
        ]
        has_on_created = node.has_key("on_created")

        # 归属国与皇室/君主外貌关联信息
        home_country_tag = (
            str(ov["home_country_tag"]).upper()
            if ov.get("home_country_tag")
            else _resolve_home_country_tag(
                canonical,
                history_countries,
                valid_tags,
                state_owners=state_owners,
                starting_tags=starting_tags,
            )
        )
        on_created_node = node.get_last("on_created")
        role_val = str(node.get_last("role", "")).strip()
        is_japanese_emperor = (
            role_val == "character_role_emperor_of_japan"
            or (
                isinstance(on_created_node, ClausewitzNode)
                and _node_contains_value(on_created_node, "add_trait", "special_character_japanese_emperor")
            )
        )
        extra_visual_traits: list[str] = []
        if is_japanese_emperor:
            extra_visual_traits.append("special_character_japanese_emperor")

        spawn_role: str | None = None
        if not is_japanese_emperor and "ruler" not in restricted_roles and "heir" not in restricted_roles:
            if canonical.key in scripted_rulers:
                spawn_role = "ruler"
            elif canonical.key in scripted_heirs:
                spawn_role = "heir"

        culture = str(node.get_last("culture")).strip() if node.has_key("culture") else ""
        first_key = str(node.get_last("first_name")).strip() if node.has_key("first_name") else ""
        last_key = str(node.get_last("last_name")).strip() if node.has_key("last_name") else ""
        single_key = str(node.get_last("name")).strip() if node.has_key("name") else ""
        names = format_character_names(
            first_name_key=first_key or None,
            last_name_key=last_key or None,
            single_name_key=single_key or None,
            culture=culture or None,
            loc_en=loc_en,
            loc_zh=loc_zh,
        )

        capture_reason = "full_scan"
        if only_overrides:
            if not ov.get("recapture"):
                continue
            capture_reason = "override_recapture"
        elif diff_index_path is not None:
            prev_hash = diff_hashes.get(dna_key)
            if prev_hash is None:
                capture_reason = "new"
            elif prev_hash != dna_rec.dna_hash:
                capture_reason = "dna_changed"
            else:
                continue
        elif only_missing:
            raw_exists = (existing_raw_dir / f"{dna_key}.png").exists()
            prev_dist_hash = current_dist_hashes.get(dna_key)
            if not raw_exists:
                capture_reason = "missing_raw"
            elif prev_dist_hash is not None and prev_dist_hash != dna_rec.dna_hash:
                capture_reason = "dna_changed"
            elif ov.get("recapture"):
                capture_reason = "override_recapture"
            else:
                continue

        source_files: list[str] = []
        for c in candidates:
            for sf in c.source_files:
                if sf not in source_files:
                    source_files.append(sf)

        raw_entries.append({
            "idx": 0,
            "dna_key": dna_key,
            "dna_hash": dna_rec.dna_hash,
            "dna_source": dna_rec.source_branch,
            "dna_source_file": dna_rec.source_file,
            "canonical_template": canonical.key,
            "canonical_has_portrait_modifier": canonical.key in pm_templates,
            "templates": sorted(c.key for c in candidates),
            "source_files": source_files,
            "home_country_tag": home_country_tag,
            "spawn_role": spawn_role,
            "is_japanese_emperor": is_japanese_emperor,
            "extra_visual_traits": extra_visual_traits,
            "names": names,
            "original_birth_date": orig_birth,
            "original_age": orig_age,
            "needs_age_override": needs_age_override,
            "effective_birth_date": effective_birth_date,
            "age_override_reason": age_override_reason,
            "has_restricted_role": bool(restricted_roles),
            "restricted_roles": restricted_roles,
            "has_on_created": has_on_created,
            "visual_profile": {
                "female": _is_truthy(node.get_last("female", "")),
                "noble": _is_truthy(node.get_last("noble", "")),
                "culture": culture or None,
                "religion": str(node.get_last("religion")).strip() if node.has_key("religion") else None,
                "interest_group": str(node.get_last("interest_group")).strip() if node.has_key("interest_group") else None,
                "ideology": str(node.get_last("ideology")).strip() if node.has_key("ideology") else None,
                "is_general": _is_truthy(node.get_last("is_general", "")),
                "is_admiral": _is_truthy(node.get_last("is_admiral", "")),
                "is_agitator": _is_truthy(node.get_last("is_agitator", "")),
                "traits": _extract_traits(node),
            },
            "capture_reason": capture_reason,
        })

    if sample_order is not None:
        raw_entries.sort(key=lambda item: sample_order[item["dna_key"]])
        missing_samples = [k for k in sample_order if k not in {e["dna_key"] for e in raw_entries}]
        if missing_samples:
            raise ValueError(f"Sample list contains unknown or unmapped dna_keys: {missing_samples}")

    for idx, entry in enumerate(raw_entries):
        entry["idx"] = idx

    roster = {
        "schema_version": 2,
        "generated_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "branch": branch,
        "game_version": cfg.game_version,
        "sources": {
            "vanilla_game_dir": cfg.game_dir.as_posix(),
            "overlay_mod_dir": overlay_dir.as_posix() if overlay_dir is not None else None,
        },
        "filters": {
            "only_missing": only_missing,
            "diff_against": diff_index_path.as_posix() if diff_index_path is not None else None,
            "only_overrides": only_overrides,
            "sample_list": sample_list_path.as_posix() if sample_list_path is not None else None,
        },
        "stats": {
            "total_templates_scanned": len(template_records),
            "dna_definitions_total": len(dna_records),
            "templates_with_valid_dna": templates_with_valid_dna,
            "unique_dna_total": len(templates_by_dna),
            "selected_count": len(raw_entries),
            "age_overridden_selected": sum(1 for e in raw_entries if e["needs_age_override"]),
            "age_overridden_total": age_overridden_total,
            "with_home_country_selected": sum(1 for e in raw_entries if e["home_country_tag"]),
        },
        "entries": raw_entries,
    }

    out_path = output_roster_path if output_roster_path is not None else cfg.roster_path(branch)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(roster, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return roster
