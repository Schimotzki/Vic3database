"""Dual-size WebP encoder, JSON index builder, and 10x10 contact sheet generator."""

from __future__ import annotations

import hashlib
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from .config import StudioConfig, load_overrides


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(65536)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def parse_grid_or_size(spec: str) -> tuple[int, int]:
    parts = spec.lower().strip().split("x")
    if len(parts) != 2:
        raise ValueError(f"Expected WxH format, got: {spec}")
    w, h = int(parts[0]), int(parts[1])
    if w <= 0 or h <= 0:
        raise ValueError(f"Dimensions must be positive, got: {spec}")
    return (w, h)


def _crop_head_thumbnail(
    src: Image.Image,
    offset_y_ratio: float = 0.0,
    thumb_size: tuple[int, int] = (160, 160),
) -> Image.Image:
    src_w, src_h = src.size
    box_side = max(1, int(round(src_w * 0.60)))
    box_side = min(box_side, src_w, src_h)
    left = max(0, (src_w - box_side) // 2)
    base_top = int(round(src_h * 0.04))
    shift_px = int(round(src_h * offset_y_ratio))
    top = max(0, min(src_h - box_side, base_top + shift_px))
    cropped = src.crop((left, top, left + box_side, top + box_side))
    return cropped.resize(thumb_size, Image.Resampling.LANCZOS)


def _load_cjk_font(size: int) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    candidates = [
        Path("C:/Windows/Fonts/msyh.ttc"),
        Path("C:/Windows/Fonts/msyhbd.ttc"),
        Path("C:/Windows/Fonts/simhei.ttf"),
        Path("C:/Windows/Fonts/simsun.ttc"),
    ]
    for font_path in candidates:
        if font_path.exists():
            try:
                return ImageFont.truetype(str(font_path), size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def _sanitize_display_text(text: str) -> str:
    return (
        text.replace("\u2010", "-")
        .replace("\u2011", "-")
        .replace("\u2012", "-")
        .replace("\u2013", "-")
    )


def _truncate_text(text: str, max_chars: int) -> str:
    cleaned = _sanitize_display_text(text)
    if len(cleaned) <= max_chars:
        return cleaned
    return cleaned[: max_chars - 1] + "…"


def build_contact_sheets(
    items: list[dict[str, Any]],
    dist_dir: Path,
    sheets_dir: Path,
    grid: tuple[int, int] = (10, 10),
    age_overridden_keys: set[str] | None = None,
) -> list[str]:
    cols, rows = grid
    per_sheet = cols * rows
    sheets_dir.mkdir(parents=True, exist_ok=True)
    for old_sheet in sheets_dir.glob("sheet_*.png"):
        old_sheet.unlink()

    if not items:
        return []

    cell_w = 220
    cell_h = 318
    img_w = 184
    img_h = 230
    pad = 12
    title_h = 40

    font_title = _load_cjk_font(20)
    font_main = _load_cjk_font(13)
    font_sub = _load_cjk_font(11)
    overridden = age_overridden_keys or set()

    sheet_paths: list[str] = []
    total_sheets = (len(items) + per_sheet - 1) // per_sheet

    for sheet_idx in range(total_sheets):
        chunk = items[sheet_idx * per_sheet : (sheet_idx + 1) * per_sheet]
        actual_rows = (len(chunk) + cols - 1) // cols
        canvas_w = pad + cols * (cell_w + pad)
        canvas_h = title_h + pad + actual_rows * (cell_h + pad)
        canvas = Image.new("RGB", (canvas_w, canvas_h), (24, 26, 32))
        draw = ImageDraw.Draw(canvas)

        first_idx = chunk[0].get("idx", sheet_idx * per_sheet)
        last_idx = chunk[-1].get("idx", sheet_idx * per_sheet + len(chunk) - 1)
        draw.text(
            (pad, 10),
            f"Vicdata Portrait Studio v2 — Sheet {sheet_idx + 1}/{total_sheets} (idx {first_idx}..{last_idx}, count={len(chunk)})",
            fill=(230, 234, 242),
            font=font_title,
        )

        for pos, item in enumerate(chunk):
            r = pos // cols
            c = pos % cols
            x0 = pad + c * (cell_w + pad)
            y0 = title_h + pad + r * (cell_h + pad)
            draw.rectangle([x0, y0, x0 + cell_w - 1, y0 + cell_h - 1], fill=(34, 37, 45), outline=(65, 70, 84))

            detail_rel = item["detail"]["path"]
            detail_path = dist_dir / detail_rel
            if detail_path.exists():
                with Image.open(detail_path) as im:
                    preview = im.convert("RGB").resize((img_w, img_h), Image.Resampling.LANCZOS)
                canvas.paste(preview, (x0 + (cell_w - img_w) // 2, y0 + 8))

            thumb_rel = item["thumb"]["path"]
            thumb_path = dist_dir / thumb_rel
            if thumb_path.exists():
                with Image.open(thumb_path) as tim:
                    tprev = tim.convert("RGB").resize((48, 48), Image.Resampling.LANCZOS)
                tx = x0 + cell_w - 56
                ty = y0 + 12
                draw.rectangle([tx - 1, ty - 1, tx + 48, ty + 48], outline=(215, 180, 95))
                canvas.paste(tprev, (tx, ty))

            dna_key = str(item["dna_key"])
            age_tag = " [AGE]" if dna_key in overridden else ""
            item_idx = item.get("idx", sheet_idx * per_sheet + pos)
            zh_name = item.get("names", {}).get("zh", "")
            en_name = item.get("names", {}).get("en", "")
            line1 = _truncate_text(f"#{item_idx}{age_tag} {zh_name}", 25)
            line2 = _truncate_text(en_name, 28)
            line3 = _truncate_text(dna_key, 28)

            text_x = x0 + 8
            text_y = y0 + 8 + img_h + 6
            draw.text((text_x, text_y), line1, fill=(240, 240, 245), font=font_main)
            draw.text((text_x, text_y + 20), line2, fill=(185, 195, 210), font=font_sub)
            draw.text((text_x, text_y + 38), line3, fill=(135, 165, 200), font=font_sub)

        out_sheet = sheets_dir / f"sheet_{sheet_idx + 1:03d}.png"
        canvas.save(out_sheet, format="PNG", compress_level=4)
        sheet_paths.append(out_sheet.as_posix())

    return sheet_paths


def pack_portraits(
    cfg: StudioConfig,
    branch: str = "vanilla",
    roster_path: Path | None = None,
    overrides_path: Path | None = None,
    detail_size: tuple[int, int] = (640, 800),
    thumb_size: tuple[int, int] = (160, 160),
    sheet_grid: tuple[int, int] = (10, 10),
    only_overrides: bool = False,
    base_dist_dir: Path | None = None,
) -> dict[str, Any]:
    r_path = roster_path if roster_path is not None else cfg.roster_path(branch)
    if not r_path.exists():
        raise FileNotFoundError(f"Roster not found: {r_path}")
    roster = json.loads(r_path.read_text(encoding="utf-8-sig"))
    entries = list(roster.get("entries", []))

    overrides_doc = load_overrides(
        overrides_path if overrides_path is not None else cfg.default_overrides_path()
    )
    override_entries = overrides_doc.get("entries", {})

    raw_dir = cfg.raw_dir(branch)
    dist_dir = cfg.dist_dir(branch)
    portraits_dir = dist_dir / "portraits"
    thumbs_dir = dist_dir / "thumbs"
    portraits_dir.mkdir(parents=True, exist_ok=True)
    thumbs_dir.mkdir(parents=True, exist_ok=True)
    index_path = dist_dir / "portraits-index.json"

    existing_items_by_key: dict[str, dict[str, Any]] = {}
    if only_overrides and index_path.exists():
        old_doc = json.loads(index_path.read_text(encoding="utf-8-sig"))
        for item in old_doc.get("items", []):
            existing_items_by_key[str(item["dna_key"])] = item

    base_items_by_key: dict[str, dict[str, Any]] = {}
    if base_dist_dir is not None:
        base_idx = base_dist_dir / "portraits-index.json"
        if base_idx.exists():
            base_doc = json.loads(base_idx.read_text(encoding="utf-8-sig"))
            for item in base_doc.get("items", []):
                base_items_by_key[str(item["dna_key"])] = item

    packed_items: list[dict[str, Any]] = []
    age_overridden_keys: set[str] = set()
    encoded_count = 0
    reused_count = 0

    for entry in entries:
        dna_key = str(entry["dna_key"])
        if entry.get("needs_age_override"):
            age_overridden_keys.add(dna_key)
        ov = override_entries.get(dna_key, {}) if isinstance(override_entries, dict) else {}
        if only_overrides and not ov.get("recapture") and ov.get("thumb_crop_offset_y") is None:
            continue

        raw_png = raw_dir / f"{dna_key}.png"
        detail_rel = f"portraits/{dna_key}.webp"
        thumb_rel = f"thumbs/{dna_key}.webp"
        detail_out = dist_dir / detail_rel
        thumb_out = dist_dir / thumb_rel

        if raw_png.exists():
            with Image.open(raw_png) as src_im:
                rgb_im = src_im.convert("RGB")
                if rgb_im.size != detail_size:
                    detail_im = rgb_im.resize(detail_size, Image.Resampling.LANCZOS)
                else:
                    detail_im = rgb_im
                detail_im.save(detail_out, format="WEBP", quality=88, method=6)

                offset_y = float(ov.get("thumb_crop_offset_y", 0.0) or 0.0)
                thumb_im = _crop_head_thumbnail(rgb_im, offset_y_ratio=offset_y, thumb_size=thumb_size)
                thumb_im.save(thumb_out, format="WEBP", quality=85, method=6)
            encoded_count += 1
        elif base_dist_dir is not None and dna_key in base_items_by_key:
            base_item = base_items_by_key[dna_key]
            src_detail = base_dist_dir / base_item["detail"]["path"]
            src_thumb = base_dist_dir / base_item["thumb"]["path"]
            if not src_detail.exists() or not src_thumb.exists():
                raise FileNotFoundError(
                    f"Missing base assets for {dna_key} under {base_dist_dir}"
                )
            shutil.copy2(src_detail, detail_out)
            shutil.copy2(src_thumb, thumb_out)
            reused_count += 1
        else:
            raise FileNotFoundError(f"Raw PNG not found for {dna_key}: {raw_png}")

        item_record = {
            "idx": int(entry["idx"]),
            "dna_key": dna_key,
            "dna_hash": entry["dna_hash"],
            "branch": branch,
            "dna_source": entry.get("dna_source", branch),
            "canonical_template": entry["canonical_template"],
            "templates": entry["templates"],
            "names": {
                "en": entry["names"]["en"],
                "zh": entry["names"]["zh"],
            },
            "needs_age_override": bool(entry.get("needs_age_override")),
            "detail": {
                "path": detail_rel,
                "width": detail_size[0],
                "height": detail_size[1],
                "bytes": detail_out.stat().st_size,
                "sha256": _sha256_file(detail_out),
            },
            "thumb": {
                "path": thumb_rel,
                "width": thumb_size[0],
                "height": thumb_size[1],
                "bytes": thumb_out.stat().st_size,
                "sha256": _sha256_file(thumb_out),
            },
        }
        packed_items.append(item_record)
        existing_items_by_key[dna_key] = item_record

    if only_overrides and existing_items_by_key:
        final_items = sorted(existing_items_by_key.values(), key=lambda x: (x.get("idx", 0), x["dna_key"]))
    else:
        final_items = packed_items

    index_doc = {
        "schema_version": 2,
        "branch": branch,
        "game_version": cfg.game_version,
        "generated_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "detail_size": list(detail_size),
        "thumb_size": list(thumb_size),
        "count": len(final_items),
        "items": final_items,
    }
    index_path.write_text(json.dumps(index_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    sheets = build_contact_sheets(
        items=final_items,
        dist_dir=dist_dir,
        sheets_dir=cfg.contact_sheets_dir(branch),
        grid=sheet_grid,
        age_overridden_keys=age_overridden_keys,
    )

    return {
        "branch": branch,
        "dist_dir": dist_dir.as_posix(),
        "index_path": index_path.as_posix(),
        "total_items": len(final_items),
        "encoded_from_raw": encoded_count,
        "reused_from_base": reused_count,
        "contact_sheets": sheets,
    }
