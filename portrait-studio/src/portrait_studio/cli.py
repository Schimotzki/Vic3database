"""Unified CLI entry point for Vicdata Historical Portrait Studio v2."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Sequence

from .capturer import run_capture
from .config import load_studio_config
from .modgen import generate_helper_mod
from .packer import pack_portraits, parse_grid_or_size
from .scanner import scan_roster


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="vicdata-portrait",
        description="Vicdata Historical Portrait Studio v2 CLI",
    )
    parser.add_argument("--env-file", type=Path, default=None, help="Path to .env file")
    parser.add_argument("--layout-file", type=Path, default=None, help="Path to capture-layout.json")

    subparsers = parser.add_subparsers(dest="command", required=True)

    p_scan = subparsers.add_parser("scan", help="Scan templates/DNA and build deduplicated roster.json")
    p_scan.add_argument("--branch", choices=("vanilla", "vc", "ra"), default="vanilla")
    p_scan.add_argument("--overrides", type=Path, default=None)
    p_scan.add_argument("--only-missing", action="store_true")
    p_scan.add_argument("--diff", type=Path, default=None, help="Baseline portraits-index.json for incremental diff")
    p_scan.add_argument("--only-overrides", action="store_true")
    p_scan.add_argument("--sample-list", type=Path, default=None, help="Filter to explicit dna_keys JSON list")
    p_scan.add_argument("--output", type=Path, default=None, help="Custom output roster.json path")

    p_mod = subparsers.add_parser("gen-mod", help="Generate temporary helper mod in Victoria 3/mod/")
    p_mod.add_argument("--branch", choices=("vanilla", "vc", "ra"), default="vanilla")
    p_mod.add_argument("--roster", type=Path, default=None)
    p_mod.add_argument("--overrides", type=Path, default=None)
    p_mod.add_argument("--only-overrides", action="store_true")

    p_cap = subparsers.add_parser("capture", help="Run closed-loop unattended portrait capture")
    p_cap.add_argument("--branch", choices=("vanilla", "vc", "ra"), default="vanilla")
    p_cap.add_argument("--roster", type=Path, default=None)
    p_cap.add_argument("--start-idx", type=int, default=0)
    p_cap.add_argument("--limit", type=int, default=None)
    p_cap.add_argument("--dry-run", action="store_true")

    p_pack = subparsers.add_parser("pack", help="Encode dual-size WebPs, JSON index, and contact sheets")
    p_pack.add_argument("--branch", choices=("vanilla", "vc", "ra"), default="vanilla")
    p_pack.add_argument("--roster", type=Path, default=None)
    p_pack.add_argument("--overrides", type=Path, default=None)
    p_pack.add_argument("--detail-size", default="640x800")
    p_pack.add_argument("--thumb-size", default="160x160")
    p_pack.add_argument("--sheet-grid", default="10x10")
    p_pack.add_argument("--only-overrides", action="store_true")
    p_pack.add_argument("--base-dist", type=Path, default=None, help="Optional vanilla dist dir for VC incremental reuse")

    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)
    cfg = load_studio_config(env_file=args.env_file, layout_file=args.layout_file)

    if args.command == "scan":
        roster = scan_roster(
            cfg=cfg,
            branch=args.branch,
            overrides_path=args.overrides,
            only_missing=args.only_missing,
            diff_index_path=args.diff,
            only_overrides=args.only_overrides,
            sample_list_path=args.sample_list,
            output_roster_path=args.output,
        )
        out_file = args.output if args.output is not None else cfg.roster_path(args.branch)
        print(json.dumps({
            "command": "scan",
            "branch": args.branch,
            "roster_path": out_file.as_posix(),
            "stats": roster["stats"],
        }, ensure_ascii=False, indent=2))
        return 0

    if args.command == "gen-mod":
        summary = generate_helper_mod(
            cfg=cfg,
            branch=args.branch,
            roster_path=args.roster,
            overrides_path=args.overrides,
            only_overrides=args.only_overrides,
        )
        print(json.dumps({"command": "gen-mod", **summary}, ensure_ascii=False, indent=2))
        return 0

    if args.command == "capture":
        summary = run_capture(
            cfg=cfg,
            branch=args.branch,
            roster_path=args.roster,
            start_idx=args.start_idx,
            limit=args.limit,
            dry_run=args.dry_run,
        )
        print(json.dumps({"command": "capture", **summary}, ensure_ascii=False, indent=2))
        return 0

    if args.command == "pack":
        summary = pack_portraits(
            cfg=cfg,
            branch=args.branch,
            roster_path=args.roster,
            overrides_path=args.overrides,
            detail_size=parse_grid_or_size(args.detail_size),
            thumb_size=parse_grid_or_size(args.thumb_size),
            sheet_grid=parse_grid_or_size(args.sheet_grid),
            only_overrides=args.only_overrides,
            base_dist_dir=args.base_dist,
        )
        print(json.dumps({"command": "pack", **summary}, ensure_ascii=False, indent=2))
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
