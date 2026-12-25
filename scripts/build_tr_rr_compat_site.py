#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
构建《Tech&Res - 真实资源兼容包》独立资料子站（site/tr-rr-compat/）。

功能说明：
1. 以 site/explorable-real-world-resources/ 的瘦身数据与页面骨架为基座，同步主站共享 app/、styles/ 与双语词库。
2. 转换 Tech & Res 源模组的 7 个建筑图标与 1 个水力发电潜力州特质图标（DDS -> PNG）。
3. 注入 TechRes_RealResources_Compat 的定量重算数据：
   - 676 州水厂上限（building_water_plant）
   - 6 种可勘探矿产与天然气（铝土矿、铀矿、稀土、天然气、普通矿石、高级矿石）
   - 5 个开局铜矿历史保底州
   - 116 州水力发电潜力特质（state_trait_hydroelectric_water_deposits）
   - 33 个地形特质的可再生能源发电厂吞吐量修正（解析自 ztr_rr_renewable_traits_fix.txt）
   - 7 个新增建筑条目与完整中英双语本地化，并重算 data-index.js 的 SHA-256 指纹。
4. 打包生成中英文双语复合下载包（真实资源 10 Excel + 12 张 8K 图 & 兼容包 7 Excel + 7 张 8K 图）。
5. 生成 trrr-theme.css、site-manifest.js、victorian-century-config.js、site.webmanifest 与 index.html。

用法：
  python scripts/build_tr_rr_compat_site.py [--skip-downloads]
"""

from __future__ import annotations
import os

import argparse
import hashlib
import json
import re
import shutil
import sys
import zipfile
from pathlib import Path
from typing import Any

from PIL import Image

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

ROOT_DIR = Path(__file__).resolve().parent.parent
MAIN_SITE_DIR = ROOT_DIR / "site"
ERWR_SITE_DIR = MAIN_SITE_DIR / "explorable-real-world-resources"
TARGET_SITE_DIR = MAIN_SITE_DIR / "tr-rr-compat"
BRAND_SRC_DIR = ROOT_DIR / "brand" / "trrr"

TR_MOD_DIR = Path(r"D:\SteamLibrary\steamapps\workshop\content\529340\3472248460")
COMPAT_DIR = Path(os.environ.get("VIC3_COMPAT_DIR", "./mod/TechRes_RealResources_Compat"))
COMPAT_METADATA_JSON = COMPAT_DIR / "mod" / ".metadata" / "metadata.json"
COMPUTED_JSON = COMPAT_DIR / "analysis" / "computed_resources.json"
BUILD_SUMMARY_JSON = COMPAT_DIR / "analysis" / "build_summary.json"
RENEWABLE_TRAITS_TXT = COMPAT_DIR / "mod" / "common" / "state_traits" / "ztr_rr_renewable_traits_fix.txt"
COMPAT_EXCEL_DIR = COMPAT_DIR / "datasets" / "Excel文件"
COMPAT_PNG_DIR = COMPAT_DIR / "datasets" / "PNG文件"
COMPAT_THUMBNAIL_PNG = COMPAT_DIR / "assets" / "thumbnail.png"

ERWR_DATASETS_DIR = Path(os.environ.get("VIC3_ERWR_DATASETS_DIR", "./datasets/erwr"))
ERWR_ZH_EXCEL_DIR = ERWR_DATASETS_DIR / "simp_Chinese" / "Excel文件"
ERWR_ZH_PNG_DIR = ERWR_DATASETS_DIR / "simp_Chinese" / "PNG文件"
ERWR_EN_EXCEL_DIR = ERWR_DATASETS_DIR / "English" / "Excel files"
ERWR_EN_PNG_DIR = ERWR_DATASETS_DIR / "English" / "PNG files"

def _load_compat_mod_version() -> str:
    meta = json.loads(COMPAT_METADATA_JSON.read_text(encoding="utf-8-sig"))
    version = str(meta.get("version") or "").strip()
    if not version:
        raise RuntimeError(f"无法从 {COMPAT_METADATA_JSON} 读取兼容包版本号")
    return version


SITE_SLUG = "tr-rr-compat"
SITE_ID = "tr-rr-compat"
COMPAT_MOD_VERSION = _load_compat_mod_version()
COMPAT_MOD_TAG = f"v{COMPAT_MOD_VERSION}"
COMPAT_VERSION = f"Compat {COMPAT_MOD_TAG}"
WORKSHOP_URL = "https://steamcommunity.com/sharedfiles/filedetails/?id=3850637387"
SITE_CANONICAL_URL = f"https://www.vic3database.org/{SITE_SLUG}/"

NEW_RESOURCES_META: dict[str, dict[str, Any]] = {
    "building_commonores_mine": {
        "zh": "普通矿石矿",
        "en": "Common Ores Mines",
        "bg": "bg_mining",
        "bg_zh": "矿井",
        "bg_en": "Mines",
        "bg_cat_zh": "乡村",
        "bg_cat_en": "Rural",
        "cluster_key": "mining",
        "cluster_order": 1,
        "item_order": 110,
        "city_type": "mine",
        "dds": "building_commonores_mine.dds",
        "png": "commonores_mine.png",
        "group": "mines",
        "statGroup": "mining",
        "isMiningTooltip": True,
        "gradient": {"low": "#cddbe0", "high": "#4b6b7a"},
        "breaks": [40, 120, 300, 650],
    },
    "building_bauxite_mine": {
        "zh": "铝土矿",
        "en": "Bauxite Mines",
        "bg": "bg_mining",
        "bg_zh": "矿井",
        "bg_en": "Mines",
        "bg_cat_zh": "乡村",
        "bg_cat_en": "Rural",
        "cluster_key": "mining",
        "cluster_order": 1,
        "item_order": 120,
        "city_type": "mine",
        "dds": "building_bauxite_mine.dds",
        "png": "bauxite_mine.png",
        "group": "mines",
        "statGroup": "mining",
        "isMiningTooltip": True,
        "gradient": {"low": "#ecd3c5", "high": "#b85c38"},
        "breaks": [40, 120, 350, 800],
    },
    "building_advancedores_mine": {
        "zh": "高级矿石矿",
        "en": "Advanced Ores Mines",
        "bg": "bg_mining",
        "bg_zh": "矿井",
        "bg_en": "Mines",
        "bg_cat_zh": "乡村",
        "bg_cat_en": "Rural",
        "cluster_key": "mining",
        "cluster_order": 1,
        "item_order": 130,
        "city_type": "mine",
        "dds": "building_advancedores_mine.dds",
        "png": "advancedores_mine.png",
        "group": "mines",
        "statGroup": "mining",
        "isMiningTooltip": True,
        "gradient": {"low": "#e8d6c3", "high": "#9a6434"},
        "breaks": [50, 180, 500, 1200],
    },
    "building_uranium_mine": {
        "zh": "铀矿",
        "en": "Uranium Mines",
        "bg": "bg_mining",
        "bg_zh": "矿井",
        "bg_en": "Mines",
        "bg_cat_zh": "乡村",
        "bg_cat_en": "Rural",
        "cluster_key": "mining",
        "cluster_order": 1,
        "item_order": 140,
        "city_type": "mine",
        "dds": "building_curie_uranium_mine.dds",
        "png": "uranium_mine.png",
        "group": "mines",
        "statGroup": "mining",
        "isMiningTooltip": True,
        "gradient": {"low": "#cde8c8", "high": "#3d8b40"},
        "breaks": [20, 60, 130, 240],
    },
    "building_rare_earths_mine": {
        "zh": "稀土矿",
        "en": "Rare Earths Mines",
        "bg": "bg_mining",
        "bg_zh": "矿井",
        "bg_en": "Mines",
        "bg_cat_zh": "乡村",
        "bg_cat_en": "Rural",
        "cluster_key": "mining",
        "cluster_order": 1,
        "item_order": 150,
        "city_type": "mine",
        "dds": "building_rare_earths_mine.dds",
        "png": "rare_earths_mine.png",
        "group": "mines",
        "statGroup": "mining",
        "isMiningTooltip": True,
        "gradient": {"low": "#dad0ea", "high": "#6d4c9f"},
        "breaks": [40, 150, 450, 1100],
    },
    "building_natural_gas_rig": {
        "zh": "天然气井",
        "en": "Natural Gas Rigs",
        "bg": "bg_mining",
        "bg_zh": "矿井",
        "bg_en": "Mines",
        "bg_cat_zh": "乡村",
        "bg_cat_en": "Rural",
        "cluster_key": "oil",
        "cluster_order": 5,
        "item_order": 10,
        "city_type": "mine",
        "dds": "building_natural_gas_rig.dds",
        "png": "natural_gas_rig.png",
        "group": "resources",
        "statGroup": "oil",
        "isMiningTooltip": False,
        "gradient": {"low": "#c6e4e8", "high": "#2b7a8c"},
        "breaks": [40, 150, 450, 1100],
    },
    "building_water_plant": {
        "zh": "水厂",
        "en": "Water Plants",
        "bg": "bg_water_farms",
        "bg_zh": "蓄水池",
        "bg_en": "Water Basins",
        "bg_cat_zh": "乡村",
        "bg_cat_en": "Rural",
        "cluster_key": "fishing",
        "cluster_order": 6,
        "item_order": 20,
        "city_type": "city",
        "dds": "building_water_plant.dds",
        "png": "water_plant.png",
        "group": "resources",
        "statGroup": "fishing",
        "isMiningTooltip": False,
        "gradient": {"low": "#c7e4f5", "high": "#2c7fb8"},
        "breaks": [20, 50, 100, 160],
    },
}

NEW_TRAITS_META: dict[str, dict[str, Any]] = {
    "state_trait_hydroelectric_water_deposits": {
        "zh": "水力发电潜力",
        "en": "Hydroelectric Potential",
        "icon_dds": "gfx/interface/icons/state_trait_icons/hydroelectric_water.dds",
        "src_dds": "hydroelectric_water.dds",
        "png": "hydroelectric_water.png",
        "modifiers": [],
        "summary_zh": "",
        "summary_en": "",
    },
}


def read_site_token() -> str:
    html = (MAIN_SITE_DIR / "index.html").read_text(encoding="utf-8")
    m = re.search(r'href="styles\.css\?v=([^"]+)"', html)
    if not m:
        raise RuntimeError("无法从 site/index.html 读取缓存版本令牌")
    return m.group(1)


SITE_TOKEN_RE = re.compile(r"^site-(\d+)\.(\d+)\.(\d+)$")
STYLES_IMPORT_RE = re.compile(r'(@import url\("(styles/[^"?]+)\?v=)([^"]+)("\))')


def parse_site_token(token: str) -> tuple[int, int, int] | None:
    """site-1.16.001 -> (1, 16, 1)；非 site-1.x.xxx 形式的旧令牌视为最低。"""
    m = SITE_TOKEN_RE.match(str(token or ""))
    return (int(m.group(1)), int(m.group(2)), int(m.group(3))) if m else None


def max_site_token(*tokens: str) -> str:
    """取最大令牌（只升不降）。"""
    best = tokens[0]
    for token in tokens[1:]:
        a, b = parse_site_token(best), parse_site_token(token)
        if b is not None and (a is None or b > a):
            best = token
    return best


def read_import_tokens(css_bytes: bytes) -> dict[str, str]:
    text = css_bytes.decode("utf-8")
    return {m.group(2): m.group(3) for m in STYLES_IMPORT_RE.finditer(text)}


def sync_compat_stylesheet() -> None:
    """兼容包 styles.css 以 ERWR 为源（它是手工维护的），@import 令牌取 ERWR 与主站同名文件的较大者。

    不增删导入行（ERWR 不用 industry-planner.css，主站有也不插入），不降级令牌，保留源文件换行符。
    """
    erwr_bytes = (ERWR_SITE_DIR / "styles.css").read_bytes()
    main_tokens = read_import_tokens((MAIN_SITE_DIR / "styles.css").read_bytes())

    def bump(m: re.Match[str]) -> str:
        token = max_site_token(m.group(3), main_tokens.get(m.group(2), m.group(3)))
        return f"{m.group(1)}{token}{m.group(4)}"

    merged = STYLES_IMPORT_RE.sub(bump, erwr_bytes.decode("utf-8"))
    (TARGET_SITE_DIR / "styles.css").write_bytes(merged.encode("utf-8"))


def read_data_chunk(path: Path) -> tuple[str, dict[str, Any]]:
    text = path.read_text(encoding="utf-8")
    idx = text.index("{")
    end = text.rindex("}") + 1
    return text[:idx], json.loads(text[idx:end])


def write_data_chunk(path: Path, head: str, body: dict[str, Any]) -> None:
    content = f"{head}{json.dumps(body, ensure_ascii=False, separators=(',', ':'))};\n"
    path.write_bytes(content.encode("utf-8"))


def read_locale_chunk(path: Path) -> tuple[str, dict[str, Any]]:
    text = path.read_text(encoding="utf-8")
    idx = text.index('= {"locale"') + 2
    end = text.rindex("}") + 1
    return text[:idx], json.loads(text[idx:end])


def write_locale_chunk(path: Path, head: str, body: dict[str, Any]) -> str:
    content = f"{head}{json.dumps(body, ensure_ascii=False, separators=(',', ':'))};\n"
    raw = content.encode("utf-8")
    path.write_bytes(raw)
    return hashlib.sha256(raw).hexdigest()


def parse_renewable_traits_fix(path: Path) -> dict[str, float]:
    text = path.read_text(encoding="utf-8")
    pattern = re.compile(
        r"INJECT:(\w+)\s*=\s*\{[^}]*?modifier\s*=\s*\{[^}]*?building_renewable_energy_power_plant_throughput_add\s*=\s*([-+]?\d+(?:\.\d+)?)",
        re.S,
    )
    found: dict[str, float] = {}
    for m in pattern.finditer(text):
        found[m.group(1)] = float(m.group(2))
    if len(found) != 33:
        raise RuntimeError(f"预期解析 33 个可再生能源特质修正，实际得到 {len(found)} 个")
    return found


def format_pct(val: float) -> str:
    pct = val * 100.0
    if abs(pct - round(pct)) < 1e-6:
        pct_str = str(int(round(pct)))
    else:
        pct_str = f"{pct:.2f}".rstrip("0").rstrip(".")
    sign = "+" if val > 0 else ""
    return f"{sign}{pct_str}%"


def extract_erwr_keys_from_ui(locale_file: Path) -> dict[str, str]:
    text = locale_file.read_text(encoding="utf-8")
    start = text.index('"messages":' if '"messages":' in text else "messages:")
    brace_start = text.index("{", start)
    brace_end = text.rindex("}", 0, text.rindex("}")) + 1
    # Use regex fallback to reliably extract "erwr.*": "..." pairs from JS object literal
    pairs: dict[str, str] = {}
    for m in re.finditer(r'"(erwr\.[^"]+)":\s*("(?:\\.|[^"\\])*")', text[brace_start:brace_end]):
        pairs[m.group(1)] = json.loads(m.group(2))
    return pairs


def merge_ui_locale(main_ui_path: Path, erwr_ui_path: Path, dest_ui_path: Path, extra_entries: dict[str, str]) -> None:
    text = main_ui_path.read_text(encoding="utf-8")
    erwr_msgs = extract_erwr_keys_from_ui(erwr_ui_path)
    merged = {**erwr_msgs, **extra_entries}
    # Insert merged keys right before the closing `  },` of messages
    lines = []
    for k, v in merged.items():
        if f'"{k}":' in text:
            continue
        lines.append(f'    {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False)},')
    if lines:
        insert_block = "\n".join(lines) + "\n"
        # Find the last property before `  },`
        m = re.search(r'(\n\s*"[^"]+":\s*"(?:\\.|[^"\\])*",?)(\r?\n\s*\},\r?\n\};\s*)$', text)
        if not m:
            raise RuntimeError(f"无法定位 UI 语言文件末尾结构: {main_ui_path}")
        prop_line = m.group(1)
        if not prop_line.rstrip().endswith(","):
            prop_line = prop_line + ","
        text = text[: m.start(1)] + prop_line + "\n" + insert_block.rstrip("\n") + m.group(2)
    dest_ui_path.write_text(text, encoding="utf-8")


def copy_base_files(skip_downloads: bool) -> None:
    preserved_downloads: Path | None = None
    if TARGET_SITE_DIR.exists():
        dl_dir = TARGET_SITE_DIR / "downloads"
        if skip_downloads and dl_dir.exists():
            preserved_downloads = ROOT_DIR / ".tmp_tr_rr_downloads"
            if preserved_downloads.exists():
                shutil.rmtree(preserved_downloads)
            shutil.move(str(dl_dir), str(preserved_downloads))
        shutil.rmtree(TARGET_SITE_DIR)

    TARGET_SITE_DIR.mkdir(parents=True, exist_ok=True)

    skip_roots = {
        "downloads", "app", "styles", "locales",
        "index.html", "erwr-theme.css", "site-manifest.js",
        "victorian-century-config.js", "site.webmanifest", "styles.css",
    }
    for entry in ERWR_SITE_DIR.iterdir():
        if entry.name in skip_roots:
            continue
        dest = TARGET_SITE_DIR / entry.name
        if entry.is_dir():
            shutil.copytree(entry, dest)
        else:
            shutil.copy2(entry, dest)

    # 同步主站 app/*.js（排除 content.js 与已退役脚本；若 ERWR 仍保留独有 trigger-renderer.js 则一并保留）
    app_dest = TARGET_SITE_DIR / "app"
    app_dest.mkdir(parents=True, exist_ok=True)
    excluded_app = {
        "content.js",
        "trigger-renderer.js",
        "company-solver-core-fallback.js",
        "company-solver-async-fallback.js",
    }
    for entry in (MAIN_SITE_DIR / "app").iterdir():
        if entry.is_file() and entry.name not in excluded_app:
            shutil.copy2(entry, app_dest / entry.name)
    erwr_trigger_renderer = ERWR_SITE_DIR / "app" / "trigger-renderer.js"
    if erwr_trigger_renderer.exists():
        shutil.copy2(erwr_trigger_renderer, app_dest / "trigger-renderer.js")

    # 同步主站 styles/*.css；styles.css 以 ERWR 为源，@import 令牌取 ERWR 与主站较大者
    shutil.copytree(MAIN_SITE_DIR / "styles", TARGET_SITE_DIR / "styles")
    sync_compat_stylesheet()

    # 同步主站 locales 并合并 ERWR 独有的 erwr.trigger.* 等词条
    loc_dest = TARGET_SITE_DIR / "locales"
    loc_dest.mkdir(parents=True, exist_ok=True)
    shutil.copy2(ERWR_SITE_DIR / "locales" / "manifest.js", loc_dest / "manifest.js")
    merge_ui_locale(
        MAIN_SITE_DIR / "locales" / "ui.zh-Hans.js",
        ERWR_SITE_DIR / "locales" / "ui.zh-Hans.js",
        loc_dest / "ui.zh-Hans.js",
        {},
    )
    merge_ui_locale(
        MAIN_SITE_DIR / "locales" / "ui.en.js",
        ERWR_SITE_DIR / "locales" / "ui.en.js",
        loc_dest / "ui.en.js",
        {},
    )

    if preserved_downloads is not None:
        shutil.move(str(preserved_downloads), str(TARGET_SITE_DIR / "downloads"))

    if BRAND_SRC_DIR.exists():
        brand_dest = TARGET_SITE_DIR / "assets" / "brand"
        if brand_dest.exists():
            shutil.rmtree(brand_dest)
        shutil.copytree(BRAND_SRC_DIR, brand_dest)

    print("[1/6] 已复制 ERWR 数据基座并同步主站共享前端脚本、样式、品牌图标与双语词库")


def convert_dds_icons() -> None:
    src_bld = TR_MOD_DIR / "gfx" / "interface" / "icons" / "building_icons"
    dst_bld = TARGET_SITE_DIR / "assets" / "buildings"
    dst_bld.mkdir(parents=True, exist_ok=True)
    for meta in NEW_RESOURCES_META.values():
        dds_fp = src_bld / meta["dds"]
        png_fp = dst_bld / meta["png"]
        if not dds_fp.exists():
            raise FileNotFoundError(f"缺少建筑 DDS 图标: {dds_fp}")
        with Image.open(dds_fp) as im:
            im.convert("RGBA").save(png_fp, format="PNG")

    src_trt = TR_MOD_DIR / "gfx" / "interface" / "icons" / "state_trait_icons"
    dst_trt = TARGET_SITE_DIR / "assets" / "state-traits"
    dst_trt.mkdir(parents=True, exist_ok=True)
    converted_traits: set[str] = set()
    for tmeta in NEW_TRAITS_META.values():
        if tmeta["png"] in converted_traits:
            continue
        dds_fp = src_trt / tmeta["src_dds"]
        png_fp = dst_trt / tmeta["png"]
        if not dds_fp.exists():
            raise FileNotFoundError(f"缺少州特质 DDS 图标: {dds_fp}")
        with Image.open(dds_fp) as im:
            rgba = im.convert("RGBA")
            rgba.save(png_fp, format="PNG")
            rgba.save(png_fp.with_suffix(".webp"), format="WEBP", quality=90, method=6)
        converted_traits.add(tmeta["png"])

    print(f"[2/6] 已转换 7 个建筑图标与 {len(converted_traits)} 个州特质图标为 PNG")


def sync_compat_home_thumbnail() -> None:
    """将兼容包新版封面缩略图（160x160 RGBA PNG）同步到主站与各子站 assets/home/tr-rr-compat.png。"""
    targets: list[Path] = [
        MAIN_SITE_DIR / "assets" / "home" / "tr-rr-compat.png",
        TARGET_SITE_DIR / "assets" / "home" / "tr-rr-compat.png",
    ]
    optional_dirs = [
        ERWR_SITE_DIR / "assets" / "home",
        MAIN_SITE_DIR / "vc" / "assets" / "home",
        ROOT_DIR / "Victorian Century Database" / "assets" / "home",
    ]
    for d in optional_dirs:
        if d.exists():
            targets.append(d / "tr-rr-compat.png")

    with Image.open(COMPAT_THUMBNAIL_PNG) as im:
        thumb = im.convert("RGBA").resize((160, 160), Image.Resampling.LANCZOS)

    synced_sizes: list[int] = []
    for fp in targets:
        fp.parent.mkdir(parents=True, exist_ok=True)
        thumb.save(fp, format="PNG", optimize=True)
        synced_sizes.append(fp.stat().st_size)

    print(f"[2.5/6] 已同步兼容包新版封面 160x160 缩略图至 {len(targets)} 处 ({synced_sizes[0]:,} bytes)")


def build_trait_object(trait_key: str) -> dict[str, Any]:
    meta = NEW_TRAITS_META[trait_key]
    return {
        "categories": [{"key": "resource", "loc": {"name": f"state_trait:{trait_key}:resource.name"}}],
        "disabling_technologies": [],
        "has_mapi": False,
        "icon": meta["icon_dds"],
        "id": f"state_trait:{trait_key}",
        "key": trait_key,
        "modifiers": [],
        "required_techs_for_colonization": [],
        "source_file": "TechRes_RealResources_Compat",
        "loc": {
            "name": f"state_trait:{trait_key}.name",
            "category": f"state_trait:{trait_key}.category",
            "modifierSummary": f"state_trait:{trait_key}.modifierSummary",
            "mapiValue": f"state_trait:{trait_key}.mapiValue",
        },
        "vc_change_kind": "added",
    }


def inject_data_and_locales(
    computed: dict[str, Any],
    build_summary: dict[str, Any],
    renewable_fixes: dict[str, float],
) -> None:
    reg_path = TARGET_SITE_DIR / "data-regions.js"
    reg_head, reg_body = read_data_chunk(reg_path)
    state_by_key = {r["key"]: r for r in reg_body["stateRegions"] if r.get("key")}

    fw_values: dict[str, int] = computed["freshwater"]["state_values"]
    hydro_set = set(computed["freshwater"]["hydroelectric_states"])
    copper_floor: dict[str, int] = build_summary["copper_history_floor_patches"]

    new_reg_zh: dict[str, str] = {}
    new_reg_en: dict[str, str] = {}

    for bkey, bmeta in NEW_RESOURCES_META.items():
        new_reg_zh[f"building:{bkey}.name"] = bmeta["zh"]
        new_reg_en[f"building:{bkey}.name"] = bmeta["en"]

    for t_key, t_meta in NEW_TRAITS_META.items():
        new_reg_zh[f"state_trait:{t_key}.name"] = t_meta["zh"]
        new_reg_en[f"state_trait:{t_key}.name"] = t_meta["en"]
        new_reg_zh[f"state_trait:{t_key}.category"] = "资源"
        new_reg_en[f"state_trait:{t_key}.category"] = "Resources"
        new_reg_zh[f"state_trait:{t_key}:resource.name"] = "资源"
        new_reg_en[f"state_trait:{t_key}:resource.name"] = "Resources"
        new_reg_zh[f"state_trait:{t_key}.modifierSummary"] = t_meta["summary_zh"]
        new_reg_en[f"state_trait:{t_key}.modifierSummary"] = t_meta["summary_en"]

    mod_key_re = "building_renewable_energy_power_plant_throughput_add"
    for t_key, val in renewable_fixes.items():
        pct_str = format_pct(val)
        new_reg_zh[f"state_trait:{t_key}:{mod_key_re}:building.name"] = "建筑"
        new_reg_en[f"state_trait:{t_key}:{mod_key_re}:building.name"] = "Buildings"
        new_reg_zh[f"state_trait:{t_key}:building.name"] = "建筑"
        new_reg_en[f"state_trait:{t_key}:building.name"] = "Buildings"
        new_reg_zh[f"state_trait:{t_key}:{mod_key_re}.name"] = "可再生能源发电厂吞吐量"
        new_reg_en[f"state_trait:{t_key}:{mod_key_re}.name"] = "Renewable Energy Power Plants Throughput"
        new_reg_zh[f"state_trait:{t_key}:{mod_key_re}.value"] = pct_str
        new_reg_en[f"state_trait:{t_key}:{mod_key_re}.value"] = pct_str
        new_reg_zh[f"state_trait:{t_key}:{mod_key_re}.summary"] = f"可再生能源发电厂吞吐量 {pct_str}"
        new_reg_en[f"state_trait:{t_key}:{mod_key_re}.summary"] = f"Renewable Energy Power Plants Throughput {pct_str}"
        new_reg_zh[f"state_trait:{t_key}:{mod_key_re}.description"] = "提高或降低可再生能源发电厂的投入和产出。"
        new_reg_en[f"state_trait:{t_key}:{mod_key_re}.description"] = "Raises or lowers the throughput of Renewable Energy Power Plants."

    renewable_states_patched = 0
    for st_key, sr in state_by_key.items():
        if sr.get("arable_land") is None:
            continue
        changed_fields = set(sr.get("vc_change_fields") or [])

        # A. 水厂 -> capped_resources
        if st_key in fw_values:
            capped = sr.setdefault("capped_resources", [])
            if not any(x.get("key") == "building_water_plant" for x in capped):
                capped.append(
                    {
                        "amount": int(fw_values[st_key]),
                        "key": "building_water_plant",
                        "loc": {"name": f"state_region:{st_key}:building_water_plant.name"},
                    }
                )
                changed_fields.add("capped_resources")
                new_reg_zh[f"state_region:{st_key}:building_water_plant.name"] = NEW_RESOURCES_META["building_water_plant"]["zh"]
                new_reg_en[f"state_region:{st_key}:building_water_plant.name"] = NEW_RESOURCES_META["building_water_plant"]["en"]

        # B. 6 种可勘探矿产与天然气 -> discoverable_resources
        disc_list = sr.setdefault("discoverable_resources", [])
        for rtype, m_res in computed["minerals"].items():
            val = m_res["state_values"].get(st_key)
            if not val:
                continue
            if not any(x.get("key") == rtype for x in disc_list):
                disc_list.append(
                    {
                        "amount": None,
                        "depleted_amount": None,
                        "depleted_type": "",
                        "discovered_amount": int(val["discovered"]),
                        "undiscovered_amount": int(val["undiscovered"]),
                        "key": rtype,
                        "loc": {
                            "name": f"state_region:{st_key}:{rtype}.name",
                        },
                    }
                )
                changed_fields.add("discoverable_resources")
                new_reg_zh[f"state_region:{st_key}:{rtype}.name"] = NEW_RESOURCES_META[rtype]["zh"]
                new_reg_en[f"state_region:{st_key}:{rtype}.name"] = NEW_RESOURCES_META[rtype]["en"]

        # C. 5 个铜矿历史保底州
        if st_key in copper_floor and not any(x.get("key") == "building_copper_mine" for x in disc_list):
            disc_list.append(
                {
                    "amount": None,
                    "depleted_amount": None,
                    "depleted_type": "",
                    "discovered_amount": int(copper_floor[st_key]),
                    "undiscovered_amount": 0,
                    "key": "building_copper_mine",
                    "loc": {
                        "name": f"state_region:{st_key}:building_copper_mine.name",
                    },
                }
            )
            changed_fields.add("discoverable_resources")
            new_reg_zh[f"state_region:{st_key}:building_copper_mine.name"] = "铜矿"
            new_reg_en[f"state_region:{st_key}:building_copper_mine.name"] = "Copper Mine"

        # D. 116 州水力发电潜力特质
        traits_list = sr.setdefault("traits", [])
        existing_trait_keys = {t.get("key") for t in traits_list if t.get("key")}
        if st_key in hydro_set and "state_trait_hydroelectric_water_deposits" not in existing_trait_keys:
            traits_list.append(build_trait_object("state_trait_hydroelectric_water_deposits"))
            changed_fields.add("traits")

        # E. 33 个可再生能源地形特质修正注入
        for trait in traits_list:
            t_key = trait.get("key")
            if t_key not in renewable_fixes:
                continue
            val = renewable_fixes[t_key]
            mods = trait.setdefault("modifiers", [])
            if not any(m.get("key") == mod_key_re for m in mods):
                mods.append(
                    {
                        "category": {"key": "building", "loc": {"name": f"state_trait:{t_key}:{mod_key_re}:building.name"}},
                        "key": mod_key_re,
                        "value": val,
                        "value_raw": str(val),
                        "loc": {
                            "name": f"state_trait:{t_key}:{mod_key_re}.name",
                            "description": f"state_trait:{t_key}:{mod_key_re}.description",
                            "value": f"state_trait:{t_key}:{mod_key_re}.value",
                            "summary": f"state_trait:{t_key}:{mod_key_re}.summary",
                        },
                    }
                )
                cats = trait.setdefault("categories", [])
                if not any(c.get("key") == "building" for c in cats):
                    cats.append({"key": "building", "loc": {"name": f"state_trait:{t_key}:building.name"}})
                if not trait.get("vc_change_kind"):
                    trait["vc_change_kind"] = "adjusted"
                changed_fields.add("traits")
                renewable_states_patched += 1

        if not sr.get("vc_change_kind") and changed_fields:
            sr["vc_change_kind"] = "adjusted"
        sr["vc_change_fields"] = sorted(changed_fields)

    write_data_chunk(reg_path, reg_head, reg_body)

    # 2. 更新 data-buildings.js
    bld_path = TARGET_SITE_DIR / "data-buildings.js"
    bld_head, bld_body = read_data_chunk(bld_path)
    existing_bld_keys = {b.get("key") for b in bld_body["buildings"]}
    new_bld_zh: dict[str, str] = {}
    new_bld_en: dict[str, str] = {}

    for idx_ord, (bkey, meta) in enumerate(NEW_RESOURCES_META.items()):
        if bkey not in existing_bld_keys:
            bld_body["buildings"].append(
                {
                    "aliases": [],
                    "board_group": {
                        "cluster_key": meta["cluster_key"],
                        "cluster_order": meta["cluster_order"],
                        "item_order": meta["item_order"],
                        "key": "resources",
                        "order": 2,
                        "loc": {"name": f"item:0:{bkey}:resources.name"},
                    },
                    "building_group": {
                        "category_key": "rural",
                        "key": meta["bg"],
                        "order": 90 + idx_ord,
                        "loc": {
                            "name": f"item:0:{bkey}:{meta['bg']}.name",
                            "categoryName": f"item:0:{bkey}:{meta['bg']}.categoryName",
                        },
                    },
                    "city_type": meta["city_type"],
                    "combination_count": 0,
                    "icon": {
                        "site_path": f"assets/buildings/{meta['png']}",
                        "source": f"gfx/interface/icons/building_icons/{meta['dds']}",
                    },
                    "key": bkey,
                    "patch_directives": [],
                    "production_method_group_keys": [],
                    "unlocking_technologies": [],
                    "loc": {
                        "name": f"item:0:{bkey}.name",
                        "description": f"item:0:{bkey}.description",
                        "nameFallback": f"item:0:{bkey}.nameFallback",
                    },
                }
            )
        new_bld_zh[f"item:0:{bkey}.name"] = meta["zh"]
        new_bld_en[f"item:0:{bkey}.name"] = meta["en"]
        new_bld_zh[f"item:0:{bkey}.description"] = ""
        new_bld_en[f"item:0:{bkey}.description"] = ""
        new_bld_zh[f"item:0:{bkey}.nameFallback"] = ""
        new_bld_en[f"item:0:{bkey}.nameFallback"] = ""
        new_bld_zh[f"item:0:{bkey}:resources.name"] = "资源"
        new_bld_en[f"item:0:{bkey}:resources.name"] = "Resources"
        new_bld_zh[f"item:0:{bkey}:{meta['bg']}.name"] = meta["bg_zh"]
        new_bld_en[f"item:0:{bkey}:{meta['bg']}.name"] = meta["bg_en"]
        new_bld_zh[f"item:0:{bkey}:{meta['bg']}.categoryName"] = meta["bg_cat_zh"]
        new_bld_en[f"item:0:{bkey}:{meta['bg']}.categoryName"] = meta["bg_cat_en"]

    write_data_chunk(bld_path, bld_head, bld_body)

    # 3. 更新 4 个语言包并回写 data-index.js 的 sha256 与 missing
    updates = [
        ("zh-Hans", "region", "locale-regions.zh-Hans.js", new_reg_zh),
        ("en", "region", "locale-regions.en.js", new_reg_en),
        ("zh-Hans", "building", "locale-buildings.zh-Hans.js", new_bld_zh),
        ("en", "building", "locale-buildings.en.js", new_bld_en),
    ]

    idx_path = TARGET_SITE_DIR / "data-index.js"
    idx_head, idx_body = read_data_chunk(idx_path)
    meta = idx_body.setdefault("meta", {})
    meta["dataset_name"] = "Tech & Res x Explorable Real-World Resources Compat"
    meta["site_title"] = "Tech & Res x Explorable Real-World Resources Compat Database"
    for sensitive_key in ("game_path", "mod_path", "source_paths"):
        meta.pop(sensitive_key, None)
        idx_body.pop(sensitive_key, None)

    for loc_code, board_name, fname, extra_msgs in updates:
        l_fp = TARGET_SITE_DIR / fname
        l_head, l_body = read_locale_chunk(l_fp)
        l_body["messages"].update(extra_msgs)
        new_sha = write_locale_chunk(l_fp, l_head, l_body)
        new_missing = sum(1 for v in l_body["messages"].values() if not v)

        descriptor = idx_body["locales"]["chunks"][loc_code][board_name]
        for entry in descriptor["files"]:
            if entry["path"] == fname:
                entry["sha256"] = new_sha
                entry["missing"] = new_missing
        descriptor["missing"] = sum(e["missing"] for e in descriptor["files"])

    # 名称与敏感路径已在上方改写/移除，这里补充兼容包自身的版本与创意工坊来源
    meta["compat_version"] = COMPAT_VERSION
    meta["workshop_url"] = WORKSHOP_URL

    write_data_chunk(idx_path, idx_head, idx_body)
    print(f"[3/6] 已注入 7 种资源、116 州水电特质、{renewable_states_patched} 处可再生能源特质修正，并同步语言包指纹")


def build_composite_downloads(skip_downloads: bool) -> None:
    dl_dir = TARGET_SITE_DIR / "downloads"
    dl_dir.mkdir(parents=True, exist_ok=True)
    zh_zip = dl_dir / "tr-rr-compat-bundle-zh.zip"
    en_zip = dl_dir / "tr-rr-compat-bundle-en.zip"

    if skip_downloads and zh_zip.exists() and en_zip.exists():
        print("[4/6] 已跳过复合下载包重建（复用已有 zip）")
        return

    erwr_zh_excels = sorted(ERWR_ZH_EXCEL_DIR.glob("*.xlsx"))
    erwr_zh_pngs = sorted(ERWR_ZH_PNG_DIR.glob("*.png"))
    erwr_en_excels = sorted(ERWR_EN_EXCEL_DIR.glob("*.xlsx"))
    erwr_en_pngs = sorted(ERWR_EN_PNG_DIR.glob("*.png"))
    compat_excels = sorted(COMPAT_EXCEL_DIR.glob("*.xlsx"))
    compat_pngs = sorted(COMPAT_PNG_DIR.glob("*.png"))

    assert len(erwr_zh_excels) == 10, f"ERWR ZH Excel 应为 10 份，实际 {len(erwr_zh_excels)}"
    assert len(erwr_zh_pngs) == 12, f"ERWR ZH PNG 应为 12 张，实际 {len(erwr_zh_pngs)}"
    assert len(erwr_en_excels) == 10, f"ERWR EN Excel 应为 10 份，实际 {len(erwr_en_excels)}"
    assert len(erwr_en_pngs) == 12, f"ERWR EN PNG 应为 12 张，实际 {len(erwr_en_pngs)}"
    assert len(compat_excels) == 7, f"Compat Excel 应为 7 份，实际 {len(compat_excels)}"
    assert len(compat_pngs) == 7, f"Compat PNG 应为 7 张，实际 {len(compat_pngs)}"

    readme_zh = (
        f"Tech&Res × 真实资源储量&耕地 兼容包（{COMPAT_MOD_TAG}）完整数据与 8K 分布图复合包\n"
        "========================================================================\n\n"
        "本压缩包整合以下全部审计工作簿与无损 8K（8192×3616）全球资源分布图：\n"
        "1. 真实资源储量&耕地_Excel/（10 份）：煤、铁、铜、铅、硫、金、石油、渔业、捕鲸、耕地\n"
        "2. 真实资源储量&耕地_8K分布图/（12 张）：上述 10 项 + 伐木、橡胶\n"
        "3. TechRes兼容包_Excel/（7 份）：铝土矿、铀矿、稀土矿、天然气井、普通矿石矿、高级矿石矿、水厂\n"
        "4. TechRes兼容包_8K分布图/（7 张）：上述 7 种新增/重算资源全球分布图\n\n"
        "总计：17 份 Excel 数据工作簿 + 19 张 8K 分布图。\n"
        f"在线资料站：https://www.vic3database.org/{SITE_SLUG}/\n"
        f"Steam 创意工坊：{WORKSHOP_URL}\n"
    )
    readme_en = (
        f"Tech & Res x Explorable Real-World Resources Compat ({COMPAT_MOD_TAG}) Full Dataset & 8K Map Bundle\n"
        "==========================================================================================\n\n"
        "This archive combines both the base Real-World Resources datasets and the Tech & Res Compat datasets:\n"
        "1. Real_Resources_Excel/ (10 workbooks): Coal, Iron, Copper, Lead, Sulfur, Gold, Oil, Fisheries, Whaling, Arable Land\n"
        "2. Real_Resources_8K_Maps/ (12 PNGs): Above 10 + Logging, Rubber\n"
        "3. TechRes_Compat_Excel/ (7 workbooks): Bauxite, Uranium, Rare Earths, Natural Gas, Common Ores, Advanced Ores, Water Plants\n"
        "4. TechRes_Compat_8K_Maps/ (7 PNGs): 8K (8192x3616) distribution maps for the 7 compat resources\n\n"
        "Total: 17 Excel workbooks + 19 lossless 8K global distribution maps.\n"
        f"Online Database: https://www.vic3database.org/{SITE_SLUG}/\n"
        f"Steam Workshop: {WORKSHOP_URL}\n"
    )

    with zipfile.ZipFile(zh_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        zf.writestr("说明_README.txt", readme_zh.encode("utf-8"))
        for fp in erwr_zh_excels:
            zf.write(fp, arcname=f"真实资源储量&耕地_Excel/{fp.name}")
        for fp in erwr_zh_pngs:
            zf.write(fp, arcname=f"真实资源储量&耕地_8K分布图/{fp.name}")
        for fp in compat_excels:
            zf.write(fp, arcname=f"TechRes兼容包_Excel/{fp.name}")
        for fp in compat_pngs:
            zf.write(fp, arcname=f"TechRes兼容包_8K分布图/{fp.name}")

    with zipfile.ZipFile(en_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        zf.writestr("README.txt", readme_en.encode("utf-8"))
        for fp in erwr_en_excels:
            zf.write(fp, arcname=f"Real_Resources_Excel/{fp.name}")
        for fp in erwr_en_pngs:
            zf.write(fp, arcname=f"Real_Resources_8K_Maps/{fp.name}")
        for fp in compat_excels:
            zf.write(fp, arcname=f"TechRes_Compat_Excel/{fp.name}")
        for fp in compat_pngs:
            zf.write(fp, arcname=f"TechRes_Compat_8K_Maps/{fp.name}")

    print(
        f"[4/6] 已生成复合下载包："
        f"zh={zh_zip.stat().st_size / 1048576:.1f} MB, "
        f"en={en_zip.stat().st_size / 1048576:.1f} MB"
    )


def write_theme_css() -> None:
    src_css = (ERWR_SITE_DIR / "erwr-theme.css").read_text(encoding="utf-8")
    css = (
        src_css
        .replace(
            "/* ===== Real-World Resources: Topographic Dark Theme (site-1.8.001) ===== */",
            "/* ===== Tech&Res × Real-World Resources Compat: Deep Manganese Violet & Titanium Gold Dark Theme ===== */",
            1,
        )
        .replace("--erwr-bg-rgb:          24, 26, 25;", "--erwr-bg-rgb:          24, 22, 31;", 1)
        .replace("--erwr-surface-rgb:     35, 39, 37;", "--erwr-surface-rgb:     34, 31, 44;", 1)
        .replace("--erwr-teal-rgb:        111, 156, 116;", "--erwr-teal-rgb:        197, 158, 82;", 1)
        .replace("--erwr-brand-rgb:       108, 133, 109;", "--erwr-brand-rgb:       106, 96, 143;", 1)
        .replace("rgba(56, 159, 135, 0.06)", "rgba(106, 96, 143, 0.12)")
    )
    (TARGET_SITE_DIR / "trrr-theme.css").write_text(css, encoding="utf-8")


def write_manifest_and_configs(site_token: str) -> None:
    manifest_file = TARGET_SITE_DIR / "assets" / "victorian-century-assets.json"
    webp_asset_paths: list[str] = []
    if manifest_file.exists():
        manifest_json = json.loads(manifest_file.read_text(encoding="utf-8"))
        webp_asset_paths = sorted(
            f"assets/{asset['path']}"
            for asset in manifest_json.get("assets", [])
            if asset.get("webp")
        )

    def format_site_version_display(token: str) -> str:
        raw = str(token or "").strip()
        if raw.startswith("site-"):
            raw = raw[len("site-"):]
        if raw.startswith("v"):
            return raw
        return f"v{raw}" if raw else ""

    site_ver = format_site_version_display(site_token)
    extra_resources = [
        {
            "key": k,
            "icon": m["png"],
            "group": m["group"],
            "label": m["zh"],
            "labelEn": m["en"],
            "statGroup": m["statGroup"],
            "isMiningTooltip": m["isMiningTooltip"],
            "gradient": m["gradient"],
            "breaks": m["breaks"],
        }
        for k, m in NEW_RESOURCES_META.items()
    ]

    manifest_obj = {
        "id": SITE_ID,
        "slug": SITE_SLUG,
        "slugAliases": [],
        "basePath": f"/{SITE_SLUG}/",
        "isStandalone": True,
        "siteVersion": COMPAT_VERSION,
        "victoria3Version": "1.15.3",
        "title": {
            "zh-Hans": "Tech&Res × 真实资源兼容包 资料站",
            "en": "Tech & Res × Real Resources Compat",
        },
        "bodyClasses": ["resources-only"],
        "theme": {
            "cornerIcon": "assets/dlc/dlc_vc.png",
            "badgeIcon": "",
        },
        "features": {
            "resourceSubsiteDetail": True,
            "singleRowTraitFamily": False,
        },
        "extraResources": extra_resources,
        "data": {
            "dataIndex": "data-index.js",
            "mapData": f"map-data.js?v={site_token}",
            "provinceMap": f"assets/map/provinces.png?v={site_token}",
            "dataRoot": ".",
            "localeRoot": "locales",
            "preloadAllChunks": False,
            "webpAssetPaths": [],
            "supportsVersionSwitch": False,
        },
        "modules": {
            "views": ["home", "region", "settings", "about"],
            "routes": ["", "home", "region", "state-region", "strategic-region", "geographic-region", "settings", "about"],
            "characterTabs": [],
            "showNews": False,
            "showMap": True,
            "skipNonCharacterFilters": False,
        },
        "entities": {
            "linkable": ["region", "stateRegion", "strategicRegion", "geographicRegion", "stateTrait"],
            "fallbackMode": "disable",
            "filterRoutes": [],
        },
        "search": {
            "kinds": ["region", "stateRegion", "strategicRegion", "geographicRegion", "stateTrait"],
        },
        "home": {
            "mode": "resources",
        },
        "about": {
            "mode": "standard",
            "siteName": "Tech & Res × Explorable Real-World Resources Compat",
            "sourceKey": "about.sourceVc",
            "tagGroupIds": "*",
            "showSpecialRule": True,
            "statusDemoMode": "standard",
            "stats": [
                {"type": "version", "labelKey": "about.currentVersion"},
                {"type": "count", "field": "countries", "labelKey": "nav.country"},
                {"type": "landStateRegions", "labelKey": "nav.region", "statKey": "region"},
                {"type": "count", "field": "cultures", "labelKey": "nav.culture"},
                {"type": "count", "field": "companies", "labelKey": "nav.company"},
                {"type": "count", "field": "ideologies", "labelKey": "nav.ideology"},
            ],
        },
        "settings": {
            "mode": "standard",
            "hidePlayerEasterEggsDefault": False,
        },
        "localeOverrides": {
            "zh-Hans": {
                "ui.homeAria": "Tech&Res × 真实资源兼容包资料站首页",
                "erwr.siteTitle": "Tech&Res × 真实资源兼容包 资料站",
                "erwr.hero.title": "Tech&Res × 真实资源兼容包资料站",
                "erwr.hero.intro1": f"本资料站对应《[1.15] Tech & Res》与《真实资源储量&耕地 (Explorable Real-World Resources)》定量兼容补丁（{COMPAT_MOD_TAG}），完整保留真实资源全部原版矿产、油田、渔业与全球 676 州耕地数值，零漂移消除双开覆盖冲突。",
                "erwr.hero.intro2": "依据 USGS、IAEA/OECD-NEA、EI Statistical Review 与 FAO AQUASTAT 权威公开储量与水文统计，沿用同款非线性幂指数公式，重制铝土矿（16,499）、铀矿（5,998）、稀土矿（19,997）、天然气井（30,002）、普通矿石矿（30,001）、高级矿石矿（38,001）与全球 676 州水厂上限（32,009），并全面接入 1.15 原生勘探发现机制。",
                "erwr.search.placeholder": "搜索地域、战略区域、矿产资源或地区特质……",
                "erwr.hero.navRegion": "地区资源地图",
                "erwr.hero.navRegionDesc": "浏览真实资源与 Tech&Res 新增矿产、水厂、MAPI 与地形分布",
                "erwr.hero.navStats": "资源与人口统计器",
                "erwr.hero.navStatsDesc": "按多州组合汇总全部矿产储量、耕地、水厂与可发现资源",
                "erwr.hero.navSteam": "Steam 模组页",
                "erwr.hero.navSteamDesc": f"查看兼容包订阅、加载顺序说明与 {COMPAT_MOD_TAG} 更新日志",
                "erwr.hero.navDownload": "下载完整数据与 8K 分布图复合包",
                "erwr.hero.navDownloadDesc": "打包获取真实资源（10 Excel + 12 图）与兼容包（7 Excel + 7 图）合集",
                "erwr.diff.toggle": "对比原版",
                "erwr.diff.added": "mod新增",
                "erwr.diff.removed": "mod删除",
                "erwr.diff.adjusted": "mod调整",
                "erwr.diff.vanillaEffect": "原版效果",
                "erwr.siteVersionBadge": COMPAT_VERSION,
                "erwr.siteVersionLine": f"站点 {site_ver} · 兼容包 {COMPAT_MOD_TAG} · 游戏基线 1.15.3",
                "map.realResourcesContext": "Tech&Res - 真实资源兼容包",
                "map.vcResourceContext": "Tech&Res - 真实资源兼容包",
            },
            "en": {
                "ui.homeAria": "Tech & Res × Real Resources Compat Home",
                "erwr.siteTitle": "Tech & Res × Real Resources Compat",
                "erwr.hero.title": "Tech & Res × Real Resources Compat Database",
                "erwr.hero.intro1": f"Dedicated interactive database for the quantitative compatibility patch ({COMPAT_MOD_TAG}) bridging [1.15] Tech & Res and Explorable Real-World Resources—preserving 100% of vanilla extractables, oil, rubber, and 676-state arable land with zero drift.",
                "erwr.hero.intro2": "Using USGS, IAEA/OECD-NEA, EI Statistical Review, and FAO AQUASTAT datasets with the original power-law geological and hydrological model, it rebuilds Bauxite (16,499), Uranium (5,998), Rare Earths (19,997), Natural Gas (30,002), Common Ores (30,001), Advanced Ores (38,001), and 676-state Water Plants (32,009) with full 1.15 tech-gated discovery.",
                "erwr.search.placeholder": "Search regions, strategic regions, minerals, or state traits…",
                "erwr.hero.navRegion": "Resource Map",
                "erwr.hero.navRegionDesc": "Browse global deposits, Tech & Res minerals, water plants, MAPI & terrain",
                "erwr.hero.navStats": "Resource & Population Statistics",
                "erwr.hero.navStatsDesc": "Aggregate mineral reserves, arable land, water plants & discoverables",
                "erwr.hero.navSteam": "Steam Workshop Page",
                "erwr.hero.navSteamDesc": f"Open Steam Workshop for subscription, load order & {COMPAT_MOD_TAG} changelog",
                "erwr.hero.navDownload": "Download Combined Excel & 8K Map Bundle",
                "erwr.hero.navDownloadDesc": "Includes Real-World Resources (10 Excels + 12 maps) & Compat (7 Excels + 7 maps)",
                "erwr.diff.toggle": "Compare Vanilla",
                "erwr.diff.added": "mod added",
                "erwr.diff.removed": "mod removed",
                "erwr.diff.adjusted": "mod modified",
                "erwr.diff.vanillaEffect": "vanilla effect",
                "erwr.siteVersionBadge": COMPAT_VERSION,
                "erwr.siteVersionLine": f"Site {site_ver} · Compat {COMPAT_MOD_TAG} · Base Game 1.15.3",
                "map.realResourcesContext": "Tech & Res - Real Resources Compat",
                "map.vcResourceContext": "Tech & Res - Real Resources Compat",
            },
        },
    }

    (TARGET_SITE_DIR / "site-manifest.js").write_text(
        f"window.VICDATA_SITE_MANIFEST = Object.freeze({json.dumps(manifest_obj, ensure_ascii=False, indent=2)});\n",
        encoding="utf-8",
    )

    cfg_source = (
        "window.VICTORIAN_CENTURY_SITE_CONFIG = Object.freeze({\n"
        '  siteTitle: "Tech & Res × Real Resources Compat",\n'
        f'  siteVersion: "{COMPAT_VERSION}",\n'
        '  victoria3Version: "1.15.3",\n'
        "  resourcesOnly: true,\n"
        f'  provinceMap: "assets/map/provinces.png?v={site_token}",\n'
        '  dataIndex: "data-index.js",\n'
        f'  mapData: "map-data.js?v={site_token}",\n'
        '  dataRoot: ".",\n'
        '  localeRoot: "locales",\n'
        "  webpAssetPaths: [],\n"
        "});\n"
    )
    (TARGET_SITE_DIR / "victorian-century-config.js").write_text(cfg_source, encoding="utf-8")

    manifest_web = json.loads((MAIN_SITE_DIR / "site.webmanifest").read_text(encoding="utf-8"))
    manifest_web["name"] = "Tech & Res × Real Resources Compat"
    manifest_web["short_name"] = "TechRes×ERWR"
    manifest_web["theme_color"] = "#262138"
    manifest_web["background_color"] = "#18161f"
    for icon in manifest_web.get("icons", []):
        icon["src"] = f"{icon['src'].split('?')[0]}?v={site_token}"
    (TARGET_SITE_DIR / "site.webmanifest").write_text(
        json.dumps(manifest_web, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def write_index_html(site_token: str) -> None:
    html = (ERWR_SITE_DIR / "index.html").read_text(encoding="utf-8")

    desc_zh = (
        "Tech&Res × 真实资源兼容包资料站，提供按 USGS / IAEA / EI / FAO 数据重制的铝土矿、铀矿、稀土、天然气、"
        "普通与高级矿石、676 州水厂与全部真实资源交互地图、多州统计器及复合数据包下载。"
    )
    desc_en = (
        "Tech & Res x Explorable Real-World Resources Compat database with interactive maps, state statistics, "
        "vanilla diff comparison, and downloadable Excel + 8K map bundles."
    )

    html = html.replace('<html lang="zh-Hans" data-site="erwr">', '<html lang="zh-Hans" data-site="trrr">', 1)
    html = html.replace('b.href="/explorable-real-world-resources/";', f'b.href="/{SITE_SLUG}/";', 1)
    html = html.replace(
        'if(segs[i]==="explorable-real-world-resources"||segs[i]==="real-resources")i+=1;',
        f'if(segs[i]==="{SITE_SLUG}")i+=1;',
        1,
    )
    html = html.replace(
        'document.title="Explorable Real-World Resources";',
        'document.title="Tech & Res × Real Resources Compat";',
        1,
    )
    html = html.replace(
        "<title>真实资源储量&amp;耕地模组资料站</title>",
        "<title>Tech&amp;Res × 真实资源兼容包资料站</title>",
        1,
    )
    html = re.sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{desc_zh}">', html, count=1)
    html = re.sub(r'<meta property="og:title" content="[^"]*">', '<meta property="og:title" content="Tech &amp; Res × Real Resources Compat">', html, count=1)
    html = re.sub(r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{desc_en}">', html, count=1)
    html = re.sub(r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{SITE_CANONICAL_URL}">', html, count=1)
    html = html.replace("Explorable Real-World Resources 首页", "Tech&amp;Res × 真实资源兼容包资料站首页")
    html = html.replace('title="Explorable Real-World Resources"', 'title="Tech &amp; Res × Real Resources Compat"')
    html = html.replace('href="erwr-theme.css', 'href="trrr-theme.css')

    # Steam 链接与复合下载包链接
    html = html.replace("https://steamcommunity.com/workshop/filedetails/?id=3459869359", WORKSHOP_URL)
    html = html.replace('href="downloads/erwr-maps-zh.zip"', 'href="downloads/tr-rr-compat-bundle-zh.zip"')
    html = html.replace('data-href-en="downloads/erwr-maps-en.zip"', 'data-href-en="downloads/tr-rr-compat-bundle-en.zip"')
    html = html.replace('data-href-zh-hans="downloads/erwr-maps-zh.zip"', 'data-href-zh-hans="downloads/tr-rr-compat-bundle-zh.zip"')

    # 顶栏资料库切换器：默认选中 tr-rr-compat
    library_select_block = """          <select id="standaloneLibrarySelect" aria-label="资料库切换" data-i18n-aria-label="ui.librarySwitch">
            <option value="tr-rr-compat" data-i18n="library.trRrCompat" selected>Tech&amp;Res - 真实资源兼容包</option>
            <option value="real-world-resources" data-i18n="library.realWorldResources">真实资源储量&amp;耕地</option>
            <option value="victorian-century" data-i18n="library.victorianCentury">维多利亚世纪</option>
            <option value="vic3" data-i18n="library.vic3">原版 1.15.3</option>
            <option value="realism-ai" data-i18n="library.realismAi">RA历史时间线 人物站</option>
          </select>"""
    html = re.sub(
        r'<select id="standaloneLibrarySelect"[\s\S]*?</select>',
        library_select_block,
        html,
        count=1,
    )

    # Hero 标题与文案同步替换，减少首屏闪动
    html = html.replace("真实资源储量&amp;耕地模组资料站", "Tech&amp;Res × 真实资源兼容包资料站")
    html = html.replace("下载高清资源分布图", "下载完整数据与 8K 分布图复合包")
    html = html.replace("打包获取 12 张 8K 全球矿产与耕地分布图", "打包获取真实资源（10 Excel + 12 图）与兼容包（7 Excel + 7 图）合集")
    raw_ver = str(site_token or "").strip()
    if raw_ver.startswith("site-"):
        raw_ver = raw_ver[len("site-"):]
    site_ver = raw_ver if raw_ver.startswith("v") else (f"v{raw_ver}" if raw_ver else "")
    html = re.sub(r'title="站点 v[^"]* · 游戏基线 1\.15\.\d+"', f'title="站点 {site_ver} · 兼容包 {COMPAT_MOD_TAG} · 游戏基线 1.15.3"', html)
    html = re.sub(r'data-i18n="erwr\.siteVersionBadge"([^>]*)>v[^<]+<', f'data-i18n="erwr.siteVersionBadge"\\1>{COMPAT_VERSION}<', html)
    html = re.sub(r'data-i18n="erwr\.siteVersionLine">[^<]+<', f'data-i18n="erwr.siteVersionLine">站点 {site_ver} · 兼容包 {COMPAT_MOD_TAG} · 游戏基线 1.15.3<', html)

    # 内联搜索虚拟资源条目：同时索引中英文名称，支持中英文搜新矿产与水厂
    old_virtual = 'entries.push({ kind: "resource", key: f.key, names: { "zh-Hans": f.label, "en": f.label } });'
    new_virtual = (
        'var bRec = typeof buildingByKey !== "undefined" ? buildingByKey.get(f.key) : null;\n'
        '                var zhName = f.label || f.key;\n'
        '                var enName = f.labelEn || (bRec && typeof entityText === "function" && localeRuntime.current === "en" ? entityText(bRec) : "") || zhName;\n'
        '                var dispName = (typeof localeRuntime !== "undefined" && localeRuntime.current === "en") ? enName : zhName;\n'
        '                entries.push({ kind: "resource", key: f.key, names: { "zh-Hans": dispName, "en": enName }, aliases: [zhName, enName] });'
    )
    if old_virtual in html:
        html = html.replace(old_virtual, new_virtual, 1)

    # 统一更新缓存版本号
    html = re.sub(r'\?v=site-[0-9.]+', f'?v={site_token}', html)
    html = re.sub(r'\?v=2026[0-9a-zA-Z.\-]+', f'?v={site_token}', html)

    (TARGET_SITE_DIR / "index.html").write_text(html, encoding="utf-8")
    print("[5/6] 已生成 trrr-theme.css、site-manifest.js、victorian-century-config.js、site.webmanifest 与 index.html")


def verify_build_integrity() -> None:
    idx_fp = TARGET_SITE_DIR / "data-index.js"
    _, idx_body = read_data_chunk(idx_fp)
    for loc_code in idx_body["locales"]["supported"]:
        for board, desc in idx_body["locales"]["chunks"][loc_code].items():
            for entry in desc["files"]:
                fp = TARGET_SITE_DIR / entry["path"]
                actual_sha = hashlib.sha256(fp.read_bytes()).hexdigest()
                if actual_sha != entry["sha256"]:
                    raise RuntimeError(f"指纹校验失败: {entry['path']} ({loc_code}/{board})")
    # 防回归：styles.css 令牌不得低于 ERWR 与主站；webmanifest 每个图标只能有一个 ?v=
    compat_tokens = read_import_tokens((TARGET_SITE_DIR / "styles.css").read_bytes())
    for label, source in (("ERWR", ERWR_SITE_DIR / "styles.css"), ("主站", MAIN_SITE_DIR / "styles.css")):
        for name, token in read_import_tokens(source.read_bytes()).items():
            if name in compat_tokens and max_site_token(compat_tokens[name], token) != compat_tokens[name]:
                raise RuntimeError(f"styles.css 令牌低于{label}: {name} {compat_tokens[name]} < {token}")
    web_manifest = json.loads((TARGET_SITE_DIR / "site.webmanifest").read_text(encoding="utf-8"))
    for icon in web_manifest.get("icons", []):
        if icon["src"].count("?v=") != 1:
            raise RuntimeError(f"site.webmanifest 图标令牌异常: {icon['src']}")
    print(f"[6/6] 语言包 SHA-256 指纹校验全部通过！输出目录：{TARGET_SITE_DIR}")


def main() -> int:
    parser = argparse.ArgumentParser(description="构建 Tech&Res × 真实资源兼容包子站")
    parser.add_argument("--skip-downloads", action="store_true", help="若 downloads/*.zip 已存在则跳过重打包")
    args = parser.parse_args()

    for req in (ERWR_SITE_DIR, COMPUTED_JSON, BUILD_SUMMARY_JSON, RENEWABLE_TRAITS_TXT, TR_MOD_DIR, COMPAT_THUMBNAIL_PNG):
        if not req.exists():
            raise FileNotFoundError(f"缺少依赖路径: {req}")

    site_token = read_site_token()
    computed = json.loads(COMPUTED_JSON.read_text(encoding="utf-8"))
    build_summary = json.loads(BUILD_SUMMARY_JSON.read_text(encoding="utf-8"))
    renewable_fixes = parse_renewable_traits_fix(RENEWABLE_TRAITS_TXT)

    copy_base_files(args.skip_downloads)
    convert_dds_icons()
    sync_compat_home_thumbnail()
    inject_data_and_locales(computed, build_summary, renewable_fixes)
    build_composite_downloads(args.skip_downloads)
    write_theme_css()
    write_manifest_and_configs(site_token)
    write_index_html(site_token)
    verify_build_integrity()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
