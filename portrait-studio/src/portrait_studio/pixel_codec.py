"""14-cell binary pixel bar decoder and diagnostic overlay renderer."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from PIL import Image, ImageDraw

from .config import CaptureLayout


@dataclass(frozen=True)
class DecodeResult:
    ok: bool
    idx: int | None
    sync_w_luma: float | None
    sync_b_luma: float | None
    bit_lumas: list[float]
    bits: list[int]
    error_reason: str | None = None


def _region_luma(rgb_arr: np.ndarray, rect: tuple[int, int, int, int]) -> float:
    x, y, w, h = rect
    patch = rgb_arr[y : y + h, x : x + w]
    if patch.size == 0:
        raise ValueError(f"Sample rect out of bounds: {rect}")
    # Rec. 709 luma
    luma = (
        0.2126 * patch[:, :, 0].astype(np.float32)
        + 0.7152 * patch[:, :, 1].astype(np.float32)
        + 0.0722 * patch[:, :, 2].astype(np.float32)
    )
    return float(np.mean(luma))


def decode_pixel_bar(image: Image.Image | np.ndarray, layout: CaptureLayout) -> DecodeResult:
    arr = np.asarray(image) if not isinstance(image, np.ndarray) else image
    if arr.ndim != 3 or arr.shape[2] < 3:
        return DecodeResult(
            ok=False,
            idx=None,
            sync_w_luma=None,
            sync_b_luma=None,
            bit_lumas=[],
            bits=[],
            error_reason=f"Unexpected image shape: {arr.shape}",
        )

    height, width = arr.shape[0], arr.shape[1]
    exp_w, exp_h = layout.expected_client_size
    if (width, height) != (exp_w, exp_h):
        return DecodeResult(
            ok=False,
            idx=None,
            sync_w_luma=None,
            sync_b_luma=None,
            bit_lumas=[],
            bits=[],
            error_reason=f"Expected {exp_w}x{exp_h}, got {width}x{height}",
        )

    pb = layout.pixel_bar
    total_cells = pb.total_cells
    lumas: list[float] = []
    for cell_idx in range(total_cells):
        sx, sy, sw, sh = pb.sample_rect(cell_idx)
        if sx < 0 or sy < 0 or sx + sw > width or sy + sh > height:
            return DecodeResult(
                ok=False,
                idx=None,
                sync_w_luma=None,
                sync_b_luma=None,
                bit_lumas=[],
                bits=[],
                error_reason=f"Sample cell {cell_idx} out of bounds: {(sx, sy, sw, sh)}",
            )
        lumas.append(_region_luma(arr, (sx, sy, sw, sh)))

    if pb.has_sync_anchors:
        sync_w_luma = lumas[0]
        sync_b_luma = lumas[-1]
        data_lumas = lumas[1:-1]
        if sync_w_luma < pb.white_luma_min:
            return DecodeResult(
                ok=False,
                idx=None,
                sync_w_luma=sync_w_luma,
                sync_b_luma=sync_b_luma,
                bit_lumas=data_lumas,
                bits=[],
                error_reason=(
                    f"SYNC_W anchor not white (luma={sync_w_luma:.1f} < {pb.white_luma_min}); "
                    "studio window may be closed, obscured, or misaligned"
                ),
            )
        if sync_b_luma > pb.black_luma_max:
            return DecodeResult(
                ok=False,
                idx=None,
                sync_w_luma=sync_w_luma,
                sync_b_luma=sync_b_luma,
                bit_lumas=data_lumas,
                bits=[],
                error_reason=(
                    f"SYNC_B anchor not black (luma={sync_b_luma:.1f} > {pb.black_luma_max}); "
                    "studio window may be obscured or misaligned"
                ),
            )
    else:
        sync_w_luma = None
        sync_b_luma = None
        data_lumas = lumas

    bits: list[int] = []
    value = 0
    for bit_pos, luma in enumerate(data_lumas):
        if luma >= pb.white_luma_min:
            bit = 1
        elif luma <= pb.black_luma_max:
            bit = 0
        else:
            return DecodeResult(
                ok=False,
                idx=None,
                sync_w_luma=sync_w_luma,
                sync_b_luma=sync_b_luma,
                bit_lumas=data_lumas,
                bits=bits,
                error_reason=(
                    f"Ambiguous gray luma at data cell {bit_pos}: {luma:.1f} "
                    f"(expected <= {pb.black_luma_max} or >= {pb.white_luma_min})"
                ),
            )
        bits.append(bit)
        value = (value << 1) | bit

    return DecodeResult(
        ok=True,
        idx=value,
        sync_w_luma=sync_w_luma,
        sync_b_luma=sync_b_luma,
        bit_lumas=data_lumas,
        bits=bits,
        error_reason=None,
    )


def paint_synthetic_pixel_bar(
    image: Image.Image,
    layout: CaptureLayout,
    idx: int,
) -> Image.Image:
    """Paint a 14-cell pixel bar onto a 1920x1080 image (used for unit testing)."""
    pb = layout.pixel_bar
    if idx < 0 or idx >= (1 << pb.bit_count):
        raise ValueError(f"idx out of 12-bit range: {idx}")
    out = image.copy()
    draw = ImageDraw.Draw(out)

    values: list[int] = []
    if pb.has_sync_anchors:
        values.append(1)
    for shift in range(pb.bit_count - 1, -1, -1):
        values.append((idx >> shift) & 1)
    if pb.has_sync_anchors:
        values.append(0)

    for cell_idx, bit in enumerate(values):
        x, y, w, h = pb.cell_rect(cell_idx)
        color = (255, 255, 255) if bit == 1 else (0, 0, 0)
        draw.rectangle([x, y, x + w - 1, y + h - 1], fill=color)
    return out


def render_debug_overlay(
    image: Image.Image,
    layout: CaptureLayout,
    decode_result: DecodeResult,
    expected_idx: int | None = None,
) -> Image.Image:
    overlay = image.convert("RGB").copy()
    draw = ImageDraw.Draw(overlay)

    wx, wy, ww, wh = layout.studio_window_rect
    draw.rectangle([wx, wy, wx + ww - 1, wy + wh - 1], outline=(0, 200, 255), width=2)

    px, py, pw, ph = layout.portrait_crop_rect
    draw.rectangle([px, py, px + pw - 1, py + ph - 1], outline=(0, 255, 128), width=2)

    pb = layout.pixel_bar
    for cell_idx in range(pb.total_cells):
        cx, cy, cw, ch = pb.cell_rect(cell_idx)
        draw.rectangle([cx, cy, cx + cw - 1, cy + ch - 1], outline=(255, 180, 0), width=1)
        sx, sy, sw, sh = pb.sample_rect(cell_idx)
        draw.rectangle([sx, sy, sx + sw - 1, sy + sh - 1], outline=(255, 60, 60), width=1)

    nx, ny = layout.buttons.next_click_client
    draw.ellipse([nx - 6, ny - 6, nx + 6, ny + 6], outline=(255, 0, 255), width=2)

    status = (
        f"ok={decode_result.ok} decoded={decode_result.idx} expected={expected_idx} "
        f"syncW={decode_result.sync_w_luma} syncB={decode_result.sync_b_luma} "
        f"err={decode_result.error_reason}"
    )
    draw.rectangle([wx, max(0, wy - 28), wx + ww, wy], fill=(20, 20, 20))
    draw.text((wx + 6, max(2, wy - 22)), status, fill=(255, 220, 120))
    return overlay
