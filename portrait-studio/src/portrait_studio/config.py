"""Configuration loading and path resolution for Vicdata Portrait Studio v2."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from dotenv import load_dotenv


PACKAGE_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_LAYOUT_PATH = PACKAGE_ROOT / "config" / "capture-layout.json"


def _expand_path(raw: str | Path, base_dir: Path) -> Path:
    text = os.path.expandvars(os.path.expanduser(str(raw).strip()))
    path = Path(text)
    if not path.is_absolute():
        path = base_dir / path
    return path.resolve()


@dataclass(frozen=True)
class PixelBarConfig:
    origin_client: tuple[int, int]
    cell_size: int
    cell_gap: int
    sample_box_size: int
    bit_count: int
    has_sync_anchors: bool
    white_luma_min: float
    black_luma_max: float

    @property
    def total_cells(self) -> int:
        return self.bit_count + (2 if self.has_sync_anchors else 0)

    def cell_rect(self, cell_index: int) -> tuple[int, int, int, int]:
        x0 = self.origin_client[0] + cell_index * (self.cell_size + self.cell_gap)
        y0 = self.origin_client[1]
        return (x0, y0, self.cell_size, self.cell_size)

    def sample_rect(self, cell_index: int) -> tuple[int, int, int, int]:
        cx, cy, cw, ch = self.cell_rect(cell_index)
        half = self.sample_box_size // 2
        center_x = cx + cw // 2
        center_y = cy + ch // 2
        return (
            center_x - half,
            center_y - half,
            self.sample_box_size,
            self.sample_box_size,
        )


@dataclass(frozen=True)
class ButtonsConfig:
    next_click_client: tuple[int, int]
    reset_click_client: tuple[int, int]
    close_click_client: tuple[int, int]


@dataclass(frozen=True)
class TimingConfig:
    min_settle_ms: int
    sample_interval_ms: int
    stable_mae_threshold: float
    stable_timeout_ms: int
    advance_poll_ms: int
    advance_timeout_ms: int
    max_retries: int


@dataclass(frozen=True)
class CaptureLayout:
    schema_version: int
    window_title_pattern: str
    expected_client_size: tuple[int, int]
    studio_window_rect: tuple[int, int, int, int]
    portrait_crop_rect: tuple[int, int, int, int]
    pixel_bar: PixelBarConfig
    buttons: ButtonsConfig
    timing: TimingConfig

    @classmethod
    def from_file(cls, path: Path) -> CaptureLayout:
        raw = json.loads(path.read_text(encoding="utf-8-sig"))
        pb = raw["pixel_bar"]
        btns = raw["buttons"]
        timing = raw["timing"]
        return cls(
            schema_version=int(raw.get("schema_version", 2)),
            window_title_pattern=str(raw.get("window_title_pattern", "Victoria 3")),
            expected_client_size=(
                int(raw["expected_client_size"][0]),
                int(raw["expected_client_size"][1]),
            ),
            studio_window_rect=tuple(int(v) for v in raw["studio_window_rect"]),  # type: ignore[arg-type]
            portrait_crop_rect=tuple(int(v) for v in raw["portrait_crop_rect"]),  # type: ignore[arg-type]
            pixel_bar=PixelBarConfig(
                origin_client=(int(pb["origin_client"][0]), int(pb["origin_client"][1])),
                cell_size=int(pb["cell_size"]),
                cell_gap=int(pb["cell_gap"]),
                sample_box_size=int(pb["sample_box_size"]),
                bit_count=int(pb["bit_count"]),
                has_sync_anchors=bool(pb.get("has_sync_anchors", True)),
                white_luma_min=float(pb.get("white_luma_min", 190.0)),
                black_luma_max=float(pb.get("black_luma_max", 65.0)),
            ),
            buttons=ButtonsConfig(
                next_click_client=(int(btns["next_click_client"][0]), int(btns["next_click_client"][1])),
                reset_click_client=(int(btns["reset_click_client"][0]), int(btns["reset_click_client"][1])),
                close_click_client=(int(btns["close_click_client"][0]), int(btns["close_click_client"][1])),
            ),
            timing=TimingConfig(
                min_settle_ms=int(timing.get("min_settle_ms", 350)),
                sample_interval_ms=int(timing.get("sample_interval_ms", 150)),
                stable_mae_threshold=float(timing.get("stable_mae_threshold", 1.2)),
                stable_timeout_ms=int(timing.get("stable_timeout_ms", 4500)),
                advance_poll_ms=int(timing.get("advance_poll_ms", 80)),
                advance_timeout_ms=int(timing.get("advance_timeout_ms", 4000)),
                max_retries=int(timing.get("max_retries", 1)),
            ),
        )


@dataclass(frozen=True)
class StudioConfig:
    package_root: Path
    game_dir: Path
    vc_mod_dir: Path | None
    user_mod_dir: Path
    output_dir: Path
    game_version: str
    capture_backend: str
    layout: CaptureLayout
    ra_mod_dir: Path | None = None
    mod_folder_name: str = "vicdata_portrait_studio_v2"

    def mod_dir_for_branch(self, branch: str) -> Path | None:
        if branch == "vanilla":
            return None
        if branch == "vc":
            return self.vc_mod_dir
        if branch == "ra":
            return self.ra_mod_dir
        raise ValueError(f"Unsupported branch: {branch}")

    def branch_dir(self, branch: str) -> Path:
        return self.output_dir / branch

    def roster_path(self, branch: str) -> Path:
        return self.branch_dir(branch) / "roster.json"

    def raw_dir(self, branch: str) -> Path:
        return self.branch_dir(branch) / "raw"

    def diagnostics_dir(self, branch: str) -> Path:
        return self.branch_dir(branch) / "diagnostics"

    def contact_sheets_dir(self, branch: str) -> Path:
        return self.branch_dir(branch) / "contact-sheets"

    def dist_dir(self, branch: str) -> Path:
        return self.branch_dir(branch) / "dist"

    def default_overrides_path(self) -> Path:
        return self.output_dir / "overrides.json"

    def target_mod_dir(self) -> Path:
        return (self.user_mod_dir / self.mod_folder_name).resolve()


def load_studio_config(
    env_file: Path | None = None,
    layout_file: Path | None = None,
) -> StudioConfig:
    env_path = env_file if env_file is not None else (PACKAGE_ROOT / ".env")
    if env_path.exists():
        load_dotenv(dotenv_path=env_path, override=False)

    raw_game = os.environ.get("VIC3_GAME_DIR", "").strip()
    if not raw_game:
        raise RuntimeError(
            "Missing VIC3_GAME_DIR in environment or portrait-studio/.env"
        )
    game_dir = _expand_path(raw_game, PACKAGE_ROOT)

    raw_vc = os.environ.get("VIC3_VC_MOD_DIR", "").strip()
    vc_mod_dir = _expand_path(raw_vc, PACKAGE_ROOT) if raw_vc else None

    raw_ra = os.environ.get("VIC3_RA_MOD_DIR", "").strip()
    ra_mod_dir = _expand_path(raw_ra, PACKAGE_ROOT) if raw_ra else None

    raw_user_mod = os.environ.get(
        "VIC3_USER_MOD_DIR",
        "~/Documents/Paradox Interactive/Victoria 3/mod",
    )
    user_mod_dir = _expand_path(raw_user_mod, PACKAGE_ROOT)

    raw_output = os.environ.get("VIC3_STUDIO_OUTPUT_DIR", "../output/portrait-studio")
    output_dir = _expand_path(raw_output, PACKAGE_ROOT)

    game_version = os.environ.get("VIC3_GAME_VERSION", "1.15.3").strip() or "1.15.3"
    capture_backend = (
        os.environ.get("VIC3_CAPTURE_BACKEND", "mss").strip().lower() or "mss"
    )

    layout_path = (
        layout_file.resolve() if layout_file is not None else DEFAULT_LAYOUT_PATH
    )
    layout = CaptureLayout.from_file(layout_path)

    return StudioConfig(
        package_root=PACKAGE_ROOT,
        game_dir=game_dir,
        vc_mod_dir=vc_mod_dir,
        ra_mod_dir=ra_mod_dir,
        user_mod_dir=user_mod_dir,
        output_dir=output_dir,
        game_version=game_version,
        capture_backend=capture_backend,
        layout=layout,
    )


def load_overrides(path: Path | None) -> dict[str, Any]:
    if path is None or not path.exists():
        return {"schema_version": 2, "defaults": {}, "entries": {}}
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict):
        raise ValueError(f"Invalid overrides JSON object: {path}")
    data.setdefault("defaults", {})
    data.setdefault("entries", {})
    return data
