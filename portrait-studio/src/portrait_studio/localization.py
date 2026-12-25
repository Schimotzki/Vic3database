"""Localization loader and bilingual character name resolver."""

from __future__ import annotations

import re
from pathlib import Path


LOC_ENTRY_RE = re.compile(r'^\s*([A-Za-z0-9_.\'-]+)\s*:\s*(?:\d+\s*)?"(.*)"\s*$')

EAST_ASIAN_CULTURES = frozenset({
    "cu:han",
    "cu:manchu",
    "cu:japanese",
    "cu:korean",
    "cu:vietnamese",
    "cu:yue",
    "cu:hakka",
    "cu:min",
})


class LocalizationTable:
    def __init__(self, exact: dict[str, str], lower: dict[str, str]) -> None:
        self.exact = exact
        self.lower = lower

    def lookup(self, key: str | None) -> str | None:
        if not key:
            return None
        val = self.exact.get(key)
        if val is not None:
            return val
        return self.lower.get(key.lower())


def _unescape_loc_value(raw: str) -> str:
    return raw.replace('\\"', '"').replace("\\n", "\n").strip()


def load_localization_dir(roots: list[Path], language: str) -> LocalizationTable:
    exact: dict[str, str] = {}
    lower: dict[str, str] = {}
    header = f"l_{language}:"

    for root in roots:
        loc_root = root / "localization" / language
        if not loc_root.exists():
            continue
        all_files = sorted(loc_root.rglob("*.yml"))
        # replace/ 子目录下的文件后加载以覆盖同键
        normal_files = [p for p in all_files if "replace" not in p.relative_to(loc_root).parts]
        replace_files = [p for p in all_files if "replace" in p.relative_to(loc_root).parts]
        for yml_path in [*normal_files, *replace_files]:
            text = yml_path.read_text(encoding="utf-8-sig", errors="replace")
            for line in text.splitlines():
                stripped = line.strip()
                if not stripped or stripped.startswith("#") or stripped == header:
                    continue
                m = LOC_ENTRY_RE.match(line)
                if not m:
                    continue
                key = m.group(1)
                val = _unescape_loc_value(m.group(2))
                exact[key] = val
                lower[key.lower()] = val

    return LocalizationTable(exact=exact, lower=lower)


def _humanize_fallback(key: str | None) -> str:
    if not key:
        return ""
    return key.replace("_", " ").strip()


def _resolve_token(table: LocalizationTable, key: str | None) -> str:
    if not key:
        return ""
    found = table.lookup(key)
    if found:
        return found
    return _humanize_fallback(key)


def _contains_cjk(text: str) -> bool:
    return any("\u4e00" <= ch <= "\u9fff" for ch in text)


def format_character_names(
    first_name_key: str | None,
    last_name_key: str | None,
    single_name_key: str | None,
    culture: str | None,
    loc_en: LocalizationTable,
    loc_zh: LocalizationTable,
) -> dict[str, str]:
    if single_name_key and not (first_name_key or last_name_key):
        en_single = _resolve_token(loc_en, single_name_key)
        zh_single = _resolve_token(loc_zh, single_name_key)
        return {
            "en": en_single,
            "zh": zh_single,
            "first_name_key": single_name_key,
            "last_name_key": "",
        }

    en_first = _resolve_token(loc_en, first_name_key)
    en_last = _resolve_token(loc_en, last_name_key)
    zh_first = _resolve_token(loc_zh, first_name_key)
    zh_last = _resolve_token(loc_zh, last_name_key)

    en_parts = [p for p in (en_first, en_last) if p]
    en_name = " ".join(en_parts)

    is_east_asian = (culture or "").lower() in EAST_ASIAN_CULTURES
    if zh_first and zh_last:
        if is_east_asian:
            # 保持 first last 原序拼接，与 Vicdata extract_vic3_characters.mjs 对齐，避免个别历史人物反序
            zh_name = f"{zh_first} {zh_last}"
        elif _contains_cjk(zh_first) or _contains_cjk(zh_last):
            zh_name = f"{zh_first}·{zh_last}"
        else:
            zh_name = f"{zh_first} {zh_last}"
    else:
        zh_name = zh_first or zh_last or en_name

    return {
        "en": en_name,
        "zh": zh_name,
        "first_name_key": first_name_key or "",
        "last_name_key": last_name_key or "",
    }
