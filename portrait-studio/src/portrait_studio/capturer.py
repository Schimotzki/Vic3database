"""Closed-loop unattended capture state machine."""

from __future__ import annotations

import json
import logging
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from .config import CaptureLayout, StudioConfig
from .pixel_codec import DecodeResult, decode_pixel_bar, render_debug_overlay
from .win32_capture import (
    WindowInfo,
    bring_to_foreground,
    capture_client_frame,
    click_client_point,
    validate_game_window,
)


def _crop_portrait(frame: Image.Image, layout: CaptureLayout) -> Image.Image:
    px, py, pw, ph = layout.portrait_crop_rect
    return frame.crop((px, py, px + pw, py + ph))


def _save_png_atomic(image: Image.Image, target_path: Path) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = target_path.with_suffix(".tmp.png")
    image.save(tmp_path, format="PNG", compress_level=3)
    os.replace(tmp_path, target_path)


def _setup_logger(log_path: Path) -> logging.Logger:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    logger = logging.getLogger("portrait_studio.capture")
    logger.setLevel(logging.INFO)
    logger.handlers.clear()
    formatter = logging.Formatter("%(asctime)s [%(levelname)s] %(message)s")

    fh = logging.FileHandler(log_path, encoding="utf-8")
    fh.setFormatter(formatter)
    logger.addHandler(fh)

    sh = logging.StreamHandler()
    sh.setFormatter(formatter)
    logger.addHandler(sh)
    return logger


def _save_failure_diagnostic(
    cfg: StudioConfig,
    branch: str,
    frame: Image.Image | None,
    decode_res: DecodeResult | None,
    expected_idx: int,
    tag: str,
) -> Path | None:
    if frame is None:
        return None
    diag_dir = cfg.diagnostics_dir(branch)
    diag_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    out_path = diag_dir / f"fail_idx_{expected_idx}_{tag}_{ts}.png"
    if decode_res is not None:
        img = render_debug_overlay(frame, cfg.layout, decode_res, expected_idx=expected_idx)
    else:
        img = frame
    _save_png_atomic(img, out_path)
    return out_path


def _wait_for_stable_portrait(
    cfg: StudioConfig,
    win_info: WindowInfo,
    expected_idx: int,
    logger: logging.Logger,
) -> tuple[Image.Image, Image.Image, DecodeResult]:
    layout = cfg.layout
    timing = layout.timing

    time.sleep(timing.min_settle_ms / 1000.0)
    deadline = time.monotonic() + (timing.stable_timeout_ms / 1000.0)

    prev_probe_arr: np.ndarray | None = None
    last_mae: float | None = None

    while time.monotonic() <= deadline:
        win_info = validate_game_window(layout)
        frame = capture_client_frame(win_info, backend=cfg.capture_backend)
        dec = decode_pixel_bar(frame, layout)

        if not dec.ok or dec.idx != expected_idx:
            raise RuntimeError(
                f"Pixel bar mismatch during settle: expected={expected_idx}, "
                f"decoded={dec.idx}, reason={dec.error_reason}"
            )

        crop = _crop_portrait(frame, layout)
        # 缩略探测图消除近景毛皮/呼吸亚像素高频抖动，保存时仍写完整无损原图
        probe = crop.resize((160, 200), Image.Resampling.BILINEAR)
        probe_arr = np.asarray(probe, dtype=np.float32)

        if float(np.std(probe_arr)) < 2.0:
            prev_probe_arr = probe_arr
            time.sleep(timing.sample_interval_ms / 1000.0)
            continue

        if prev_probe_arr is not None:
            mae = float(np.mean(np.abs(probe_arr - prev_probe_arr)))
            last_mae = mae
            if mae <= timing.stable_mae_threshold:
                logger.info(
                    "idx=%d settled (MAE=%.3f <= %.3f)",
                    expected_idx,
                    mae,
                    timing.stable_mae_threshold,
                )
                return frame, crop, dec

        prev_probe_arr = probe_arr
        time.sleep(timing.sample_interval_ms / 1000.0)

    raise TimeoutError(
        f"Timed out waiting for portrait stability at idx={expected_idx} "
        f"(timeout={timing.stable_timeout_ms}ms, last_mae={last_mae})"
    )


def _wait_for_index(
    cfg: StudioConfig,
    target_idx: int,
    timeout_ms: int,
    poll_ms: int,
) -> tuple[Image.Image, DecodeResult]:
    layout = cfg.layout
    deadline = time.monotonic() + (timeout_ms / 1000.0)
    last_frame: Image.Image | None = None
    last_dec: DecodeResult | None = None

    while time.monotonic() <= deadline:
        win_info = validate_game_window(layout)
        frame = capture_client_frame(win_info, backend=cfg.capture_backend)
        dec = decode_pixel_bar(frame, layout)
        last_frame = frame
        last_dec = dec
        if dec.ok and dec.idx == target_idx:
            return frame, dec
        time.sleep(poll_ms / 1000.0)

    detail = last_dec.error_reason if last_dec else "no frame"
    got_idx = last_dec.idx if last_dec else None
    err = TimeoutError(
        f"Timed out waiting for pixel bar idx={target_idx} "
        f"(last decoded={got_idx}, detail={detail})"
    )
    setattr(err, "last_frame", last_frame)
    setattr(err, "last_decode", last_dec)
    raise err


def run_dry_run(cfg: StudioConfig, branch: str) -> dict[str, Any]:
    layout = cfg.layout
    win_info = validate_game_window(layout)
    bring_to_foreground(win_info.hwnd)
    frame = capture_client_frame(win_info, backend=cfg.capture_backend)
    dec = decode_pixel_bar(frame, layout)

    diag_dir = cfg.diagnostics_dir(branch)
    diag_dir.mkdir(parents=True, exist_ok=True)
    preview_path = diag_dir / "dry_run_overlay.png"
    overlay = render_debug_overlay(frame, layout, dec)
    _save_png_atomic(overlay, preview_path)

    return {
        "mode": "dry_run",
        "window_title": win_info.title,
        "client_origin_screen": list(win_info.client_origin_screen),
        "client_size": list(win_info.client_size),
        "decode_ok": dec.ok,
        "decoded_idx": dec.idx,
        "sync_w_luma": dec.sync_w_luma,
        "sync_b_luma": dec.sync_b_luma,
        "bit_lumas": [round(x, 1) for x in dec.bit_lumas],
        "error_reason": dec.error_reason,
        "overlay_path": preview_path.as_posix(),
    }


def run_capture(
    cfg: StudioConfig,
    branch: str = "vanilla",
    roster_path: Path | None = None,
    start_idx: int = 0,
    limit: int | None = None,
    dry_run: bool = False,
) -> dict[str, Any]:
    if dry_run:
        return run_dry_run(cfg, branch)

    r_path = roster_path if roster_path is not None else cfg.roster_path(branch)
    if not r_path.exists():
        raise FileNotFoundError(f"Roster not found: {r_path}")
    roster = json.loads(r_path.read_text(encoding="utf-8-sig"))
    entries = list(roster.get("entries", []))
    if not entries:
        raise ValueError(f"Roster is empty: {r_path}")

    selected = [e for e in entries if e["idx"] >= start_idx]
    if limit is not None:
        selected = selected[:limit]
    if not selected:
        raise ValueError(f"No roster entries at or after start_idx={start_idx}")

    diag_dir = cfg.diagnostics_dir(branch)
    logger = _setup_logger(diag_dir / "capture.log")
    raw_dir = cfg.raw_dir(branch)
    raw_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = cfg.branch_dir(branch) / "capture-manifest.jsonl"

    layout = cfg.layout
    timing = layout.timing
    win_info = validate_game_window(layout)
    bring_to_foreground(win_info.hwnd)

    init_frame = capture_client_frame(win_info, backend=cfg.capture_backend)
    init_dec = decode_pixel_bar(init_frame, layout)
    if not init_dec.ok or init_dec.idx != selected[0]["idx"]:
        diag_path = _save_failure_diagnostic(
            cfg, branch, init_frame, init_dec, selected[0]["idx"], "initial_mismatch"
        )
        raise RuntimeError(
            f"Initial pixel bar mismatch: expected={selected[0]['idx']}, "
            f"decoded={init_dec.idx}, reason={init_dec.error_reason}. "
            f"Diagnostic saved: {diag_path}"
        )

    captured_count = 0
    for pos, entry in enumerate(selected):
        expected_idx = int(entry["idx"])
        dna_key = str(entry["dna_key"])
        out_png = raw_dir / f"{dna_key}.png"
        has_next = pos + 1 < len(selected)
        next_idx = int(selected[pos + 1]["idx"]) if has_next else None

        attempts = 0
        saved_this_entry = False
        while True:
            try:
                win_info = validate_game_window(layout)
                if not saved_this_entry:
                    _, crop, _ = _wait_for_stable_portrait(cfg, win_info, expected_idx, logger)
                    _save_png_atomic(crop, out_png)
                    saved_this_entry = True
                    captured_count += 1
                    record = {
                        "ts": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
                        "idx": expected_idx,
                        "dna_key": dna_key,
                        "dna_hash": entry["dna_hash"],
                        "canonical_template": entry["canonical_template"],
                        "raw_png": out_png.relative_to(cfg.branch_dir(branch)).as_posix(),
                    }
                    with manifest_path.open("a", encoding="utf-8") as mf:
                        mf.write(json.dumps(record, ensure_ascii=False) + "\n")
                    logger.info(
                        "Saved [%d/%d] idx=%d dna=%s (%s)",
                        pos + 1,
                        len(selected),
                        expected_idx,
                        dna_key,
                        entry["names"]["zh"],
                    )

                if has_next and next_idx is not None:
                    click_client_point(win_info, layout.buttons.next_click_client)
                    _wait_for_index(
                        cfg,
                        target_idx=next_idx,
                        timeout_ms=timing.advance_timeout_ms,
                        poll_ms=timing.advance_poll_ms,
                    )
                break
            except Exception as exc:
                attempts += 1
                logger.warning(
                    "Error at idx=%d (attempt %d/%d): %s",
                    expected_idx,
                    attempts,
                    timing.max_retries + 1,
                    exc,
                )
                if attempts > timing.max_retries:
                    last_frame = getattr(exc, "last_frame", None)
                    last_dec = getattr(exc, "last_decode", None)
                    if last_frame is None:
                        try:
                            win_info = validate_game_window(layout)
                            last_frame = capture_client_frame(win_info, backend=cfg.capture_backend)
                            last_dec = decode_pixel_bar(last_frame, layout)
                        except Exception:
                            pass
                    diag_path = _save_failure_diagnostic(
                        cfg, branch, last_frame, last_dec, expected_idx, "abort"
                    )
                    logger.error(
                        "Aborting capture at idx=%d (%s). Diagnostic: %s",
                        expected_idx,
                        dna_key,
                        diag_path,
                    )
                    raise RuntimeError(
                        f"Capture aborted at idx={expected_idx} ({dna_key}): {exc}. "
                        f"Diagnostic: {diag_path}"
                    ) from exc

                time.sleep(0.25)
                win_info = validate_game_window(layout)
                check_frame = capture_client_frame(win_info, backend=cfg.capture_backend)
                check_dec = decode_pixel_bar(check_frame, layout)
                if saved_this_entry and has_next and next_idx is not None and check_dec.ok and check_dec.idx == next_idx:
                    logger.info("Retry check confirms already advanced to idx=%d", next_idx)
                    break

    return {
        "mode": "capture",
        "branch": branch,
        "captured_count": captured_count,
        "start_idx": selected[0]["idx"],
        "end_idx": selected[-1]["idx"],
        "raw_dir": raw_dir.as_posix(),
        "manifest": manifest_path.as_posix(),
    }
