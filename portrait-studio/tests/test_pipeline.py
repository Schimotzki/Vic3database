"""Automated unit tests for Vicdata Historical Portrait Studio v2."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

from portrait_studio.clausewitz import (
    apply_definition_assignment,
    compute_dna_hash,
    extract_top_level_dna_blocks,
    parse_clausewitz,
)
from portrait_studio.config import DEFAULT_LAYOUT_PATH, CaptureLayout, StudioConfig
from portrait_studio.modgen import (
    _emit_binary_dispatch_lines,
    generate_helper_mod,
    validate_braces_balanced,
)
from portrait_studio.packer import pack_portraits
from portrait_studio.pixel_codec import decode_pixel_bar, paint_synthetic_pixel_bar
from portrait_studio.scanner import scan_roster


class TestClausewitzAndHash(unittest.TestCase):
    def test_patch_directives_and_dna_hash_stability(self) -> None:
        base_txt = """
        tpl_a = {
            first_name = Arthur
            last_name = Wellesley
            dna = dna_wellington
            birth_date = 1769.5.1
            ruler = yes
        }
        """
        patch_txt = """
        REPLACE_OR_CREATE:tpl_a = {
            first_name = Arthur
            last_name = Wellesley
            dna = dna_wellington
            birth_date = 1769.5.1
            noble = yes
        }
        INJECT:tpl_a = {
            traits = { brave }
        }
        """
        defs = {}
        for assign in parse_clausewitz(base_txt).assignments:
            apply_definition_assignment(defs, assign, "base.txt", "vanilla")
        for assign in parse_clausewitz(patch_txt).assignments:
            apply_definition_assignment(defs, assign, "patch.txt", "vc")

        rec = defs["tpl_a"]
        self.assertEqual(rec.node.get_last("noble"), "yes")
        self.assertFalse(rec.node.has_key("ruler"))
        self.assertEqual(rec.node.get_last("traits").items, ["brave"])

        dna_a = """
        dna_test = {
            # comment one
            portrait_info = { genes = { hair_color = { 10 20 30 40 } } }
        }
        """
        dna_b = "dna_test={ portrait_info={ genes={ hair_color={ 10   20 30 40 } } } }\n"
        blocks_a = extract_top_level_dna_blocks(dna_a)
        blocks_b = extract_top_level_dna_blocks(dna_b)
        self.assertEqual(len(blocks_a), 1)
        self.assertEqual(compute_dna_hash(blocks_a[0][2]), compute_dna_hash(blocks_b[0][2]))


class TestPixelCodec(unittest.TestCase):
    def setUp(self) -> None:
        self.layout = CaptureLayout.from_file(DEFAULT_LAYOUT_PATH)
        self.canvas = Image.new("RGB", self.layout.expected_client_size, (30, 35, 45))

    def test_encode_decode_boundaries(self) -> None:
        for val in (0, 1, 42, 627, 679, 2048, 4095):
            img = paint_synthetic_pixel_bar(self.canvas, self.layout, val)
            res = decode_pixel_bar(img, self.layout)
            self.assertTrue(res.ok, msg=f"Failed for {val}: {res.error_reason}")
            self.assertEqual(res.idx, val)
            self.assertGreaterEqual(res.sync_w_luma, 250.0)
            self.assertLessEqual(res.sync_b_luma, 5.0)

    def test_reject_missing_sync_anchor(self) -> None:
        res = decode_pixel_bar(self.canvas, self.layout)
        self.assertFalse(res.ok)
        self.assertIn("SYNC_W", res.error_reason or "")

    def test_reject_gray_ambiguous_cell(self) -> None:
        img = paint_synthetic_pixel_bar(self.canvas, self.layout, 123)
        draw = ImageDraw.Draw(img)
        cx, cy, cw, ch = self.layout.pixel_bar.cell_rect(5)
        draw.rectangle([cx, cy, cx + cw - 1, cy + ch - 1], fill=(128, 128, 128))
        res = decode_pixel_bar(img, self.layout)
        self.assertFalse(res.ok)
        self.assertIn("Ambiguous gray luma", res.error_reason or "")


class TestEndToEndSyntheticPipeline(unittest.TestCase):
    def test_scan_modgen_and_pack_with_overrides(self) -> None:
        layout = CaptureLayout.from_file(DEFAULT_LAYOUT_PATH)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            game_dir = root / "game"
            mod_root = root / "user_mods"
            out_dir = root / "output"
            mod_root.mkdir(parents=True)

            (game_dir / "common" / "dna_data").mkdir(parents=True)
            (game_dir / "common" / "character_templates").mkdir(parents=True)
            (game_dir / "common" / "country_definitions").mkdir(parents=True)
            (game_dir / "common" / "history" / "characters").mkdir(parents=True)
            (game_dir / "gfx" / "portraits" / "portrait_modifiers").mkdir(parents=True)
            (game_dir / "localization" / "english").mkdir(parents=True)
            (game_dir / "localization" / "simp_chinese").mkdir(parents=True)

            (game_dir / "common" / "country_definitions" / "00_test.txt").write_text(
                "AAA = { color = { 10 20 30 } }\n",
                encoding="utf-8",
            )
            (game_dir / "common" / "history" / "characters" / "aaa.txt").write_text(
                "CHARACTERS = {\n  c:AAA ?= {\n    create_character = { template = tpl_alpha }\n  }\n}\n",
                encoding="utf-8",
            )
            (game_dir / "common" / "dna_data" / "00_test.txt").write_text(
                'dna_alpha = { portrait_info = { genes = { hair = { 1 2 3 4 } } } }\n'
                'dna_beta = { portrait_info = { genes = { hair = { 5 6 7 8 } } } }\n',
                encoding="utf-8",
            )
            (game_dir / "common" / "character_templates" / "00_test.txt").write_text(
                "tpl_alpha = {\n"
                "  first_name = Alpha\n"
                "  last_name = One\n"
                "  dna = dna_alpha\n"
                "  birth_date = 1790.1.1\n"
                "  ruler = yes\n"
                "}\n"
                "tpl_beta = {\n"
                "  first_name = Beta\n"
                "  last_name = Two\n"
                "  dna = dna_beta\n"
                "  birth_date = 1850.3.15\n"
                "  age = 10\n"
                "  ruler = yes\n"
                "  on_created = { set_variable = foo }\n"
                "}\n",
                encoding="utf-8",
            )
            (game_dir / "localization" / "english" / "names_l_english.yml").write_text(
                'l_english:\n Alpha:0 "Alpha"\n One:0 "One"\n Beta:0 "Beta"\n Two:0 "Two"\n',
                encoding="utf-8-sig",
            )
            (game_dir / "localization" / "simp_chinese" / "names_l_simp_chinese.yml").write_text(
                'l_simp_chinese:\n Alpha:0 "阿尔法"\n One:0 "一世"\n Beta:0 "贝塔"\n Two:0 "二世"\n',
                encoding="utf-8-sig",
            )

            cfg = StudioConfig(
                package_root=DEFAULT_LAYOUT_PATH.parents[1],
                game_dir=game_dir,
                vc_mod_dir=None,
                user_mod_dir=mod_root,
                output_dir=out_dir,
                game_version="1.15.3",
                capture_backend="mss",
                layout=layout,
            )

            roster = scan_roster(cfg, branch="vanilla")
            self.assertEqual(roster["stats"]["unique_dna_total"], 2)
            self.assertEqual(roster["stats"]["age_overridden_selected"], 1)
            by_key = {e["dna_key"]: e for e in roster["entries"]}
            self.assertEqual(by_key["dna_alpha"]["home_country_tag"], "AAA")
            self.assertTrue(by_key["dna_beta"]["needs_age_override"])
            self.assertEqual(by_key["dna_beta"]["effective_birth_date"], "1801.1.1")
            self.assertFalse(by_key["dna_alpha"]["needs_age_override"])
            self.assertTrue(by_key["dna_alpha"]["has_restricted_role"])

            mod_summary = generate_helper_mod(cfg, branch="vanilla")
            self.assertEqual(mod_summary["entry_count"], 2)
            self.assertEqual(mod_summary["replaced_template_count"], 1)

            mod_dir = Path(mod_summary["mod_dir"])
            tpl_patch = (mod_dir / "common" / "character_templates" / "zz_vicdata_studio_templates.txt").read_text(encoding="utf-8-sig")
            self.assertNotIn("REPLACE:tpl_alpha = {", tpl_patch)
            self.assertIn("REPLACE:tpl_beta = {", tpl_patch)
            self.assertIn("ruler = yes", tpl_patch)
            self.assertNotIn("on_created =", tpl_patch)
            self.assertNotIn("age =", tpl_patch)
            self.assertIn("birth_date = 1801.1.1", tpl_patch)

            camera_txt = (mod_dir / "gfx" / "portraits" / "cameras" / "zz_vicdata_studio_camera.txt").read_text(encoding="utf-8-sig")
            self.assertIn("camera_vicdata_bust", camera_txt)

            effects_txt = (mod_dir / "common" / "scripted_effects" / "vicdata_studio_effects.txt").read_text(encoding="utf-8-sig")
            self.assertIn("c:AAA = {", effects_txt)

            for rel in mod_summary["files_written"]:
                p = mod_dir / rel
                self.assertTrue(p.exists())
                if p.suffix in (".txt", ".gui"):
                    validate_braces_balanced(p.read_text(encoding="utf-8-sig"), rel)

            fake_entries = [{"idx": i, "canonical_template": f"tpl_{i}", "home_country_tag": "GBR"} for i in range(700)]
            dispatch_txt = "\n".join(_emit_binary_dispatch_lines(fake_entries, indent=0))
            validate_braces_balanced(dispatch_txt, "dispatch_700")
            self.assertEqual(dispatch_txt.count("create_character = {"), 1400)

            raw_dir = cfg.raw_dir("vanilla")
            raw_dir.mkdir(parents=True, exist_ok=True)
            for idx, key in enumerate(("dna_alpha", "dna_beta")):
                im = Image.new("RGB", (740, 925), (40 + idx * 50, 60, 90))
                draw = ImageDraw.Draw(im)
                draw.ellipse([260, 120, 480, 360], fill=(210, 180, 150))
                im.save(raw_dir / f"{key}.png", format="PNG")

            pack_res = pack_portraits(cfg, branch="vanilla")
            self.assertEqual(pack_res["total_items"], 2)
            idx_doc = json.loads(Path(pack_res["index_path"]).read_text(encoding="utf-8"))
            self.assertEqual(idx_doc["count"], 2)
            self.assertEqual(idx_doc["items"][0]["detail"]["width"], 640)
            self.assertEqual(idx_doc["items"][0]["thumb"]["width"], 160)
            self.assertEqual(len(pack_res["contact_sheets"]), 1)
            self.assertTrue(Path(pack_res["contact_sheets"][0]).exists())

            ov_path = root / "overrides.json"
            ov_path.write_text(
                json.dumps(
                    {
                        "schema_version": 2,
                        "entries": {
                            "dna_alpha": {
                                "recapture": True,
                                "traits": ["masterful_diplomat", "direct"],
                                "extra_flags": {
                                    "culture": "cu:buryat",
                                    "religion": "rel:protestant",
                                },
                                "host_country_effects": [
                                    "set_variable = japan_emperor_restored",
                                    "add_technology_researched = bolt_action_rifles",
                                ],
                            }
                        },
                    },
                    ensure_ascii=False,
                    indent=2,
                ),
                encoding="utf-8",
            )
            ov_roster = scan_roster(
                cfg,
                branch="vanilla",
                overrides_path=ov_path,
                only_overrides=True,
                output_roster_path=root / "roster-ov.json",
            )
            self.assertEqual(len(ov_roster["entries"]), 1)
            ov_mod = generate_helper_mod(
                cfg,
                branch="vanilla",
                roster_path=root / "roster-ov.json",
                overrides_path=ov_path,
            )
            ov_effects = (Path(ov_mod["mod_dir"]) / "common" / "scripted_effects" / "vicdata_studio_effects.txt").read_text(encoding="utf-8-sig")
            validate_braces_balanced(ov_effects, "ov_effects")
            idx_var = ov_effects.index("set_variable = japan_emperor_restored")
            idx_tech = ov_effects.index("add_technology_researched = bolt_action_rifles")
            idx_create = ov_effects.index("template = tpl_alpha")
            self.assertTrue(idx_var < idx_tech < idx_create)
            ov_tpls = (Path(ov_mod["mod_dir"]) / "common" / "character_templates" / "zz_vicdata_studio_templates.txt").read_text(encoding="utf-8-sig")
            validate_braces_balanced(ov_tpls, "ov_tpls")
            self.assertIn("REPLACE:tpl_alpha = {", ov_tpls)
            self.assertIn("masterful_diplomat", ov_tpls)
            self.assertIn("culture = cu:buryat", ov_tpls)
            self.assertIn("religion = rel:protestant", ov_tpls)

    def test_ra_branch_and_home_country_resolution(self) -> None:
        layout = CaptureLayout.from_file(DEFAULT_LAYOUT_PATH)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            game_dir = root / "game"
            ra_dir = root / "ra_mod"
            mod_root = root / "user_mods"
            out_dir = root / "output"
            mod_root.mkdir(parents=True)

            for base in (game_dir, ra_dir):
                (base / "common" / "dna_data").mkdir(parents=True)
                (base / "common" / "character_templates").mkdir(parents=True)
                (base / "common" / "country_definitions").mkdir(parents=True)
            (game_dir / "common" / "history" / "states").mkdir(parents=True)
            (game_dir / "localization" / "english").mkdir(parents=True)
            (game_dir / "localization" / "simp_chinese").mkdir(parents=True)

            (game_dir / "common" / "country_definitions" / "00_c.txt").write_text(
                "PRU = { color = { 1 2 3 } }\nGER = { color = { 4 5 6 } }\nSAR = { color = { 7 8 9 } }\n",
                encoding="utf-8",
            )
            (game_dir / "common" / "history" / "states" / "00_states.txt").write_text(
                "STATES = {\n"
                "  s:STATE_PIEDMONT = {\n"
                "    create_state = { country = c:SAR owned_provinces = { x000001 } }\n"
                "  }\n"
                "  s:STATE_BRANDENBURG = {\n"
                "    create_state = { country = c:PRU owned_provinces = { x000002 } }\n"
                "  }\n"
                "}\n",
                encoding="utf-8",
            )
            (ra_dir / "common" / "dna_data" / "ra_dna.txt").write_text(
                "dna_ra_ger = { portrait_info = { genes = { hair = { 1 1 1 1 } } } }\n"
                "dna_ra_ita = { portrait_info = { genes = { hair = { 2 2 2 2 } } } }\n",
                encoding="utf-8",
            )
            (ra_dir / "common" / "character_templates" / "ecchi_leaders_GER.txt").write_text(
                "ra_ger_tpl = {\n"
                "  first_name = Otto\n"
                "  last_name = Test\n"
                "  dna = dna_ra_ger\n"
                "  birth_date = 1800.1.1\n"
                "}\n",
                encoding="utf-8",
            )
            (ra_dir / "common" / "character_templates" / "historical_agitators.txt").write_text(
                "ra_ita_tpl = {\n"
                "  first_name = Giuseppe\n"
                "  last_name = Test\n"
                "  dna = dna_ra_ita\n"
                "  birth_date = 1805.1.1\n"
                "  home_region = STATE_PIEDMONT\n"
                "}\n",
                encoding="utf-8",
            )
            (game_dir / "localization" / "english" / "ra_l_english.yml").write_text(
                'l_english:\n Otto:0 "Otto"\n Test:0 "Test"\n Giuseppe:0 "Giuseppe"\n',
                encoding="utf-8-sig",
            )
            (game_dir / "localization" / "simp_chinese" / "ra_l_simp_chinese.yml").write_text(
                'l_simp_chinese:\n Otto:0 "奥托"\n Test:0 "测试"\n Giuseppe:0 "朱塞佩"\n',
                encoding="utf-8-sig",
            )

            cfg = StudioConfig(
                package_root=DEFAULT_LAYOUT_PATH.parents[1],
                game_dir=game_dir,
                vc_mod_dir=None,
                ra_mod_dir=ra_dir,
                user_mod_dir=mod_root,
                output_dir=out_dir,
                game_version="1.15.3",
                capture_backend="mss",
                layout=layout,
            )

            roster = scan_roster(cfg, branch="ra")
            by_key = {e["dna_key"]: e for e in roster["entries"]}
            self.assertEqual(by_key["dna_ra_ger"]["home_country_tag"], "PRU")
            self.assertEqual(by_key["dna_ra_ita"]["home_country_tag"], "SAR")

            mod_summary = generate_helper_mod(cfg, branch="ra")
            self.assertEqual(mod_summary["branch"], "ra")
            self.assertEqual(mod_summary["entry_count"], 2)


if __name__ == "__main__":
    unittest.main()
