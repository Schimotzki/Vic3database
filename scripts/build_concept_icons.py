"""Export concept icons from the icon library, trimming the faint (alpha < 64) halo.

Usage: python -I build_concept_icons.py <library_root> <out_dir>
Square icons are centred on a square canvas; wide icons keep their aspect ratio.
"""
import sys
from pathlib import Path
from PIL import Image

LIB = Path(sys.argv[1])
OUT = Path(sys.argv[2])
ICONS = {
    "state.png": "社会与经济类-地区/state.png",
    "active_interest.png": "外交类-外交/active_interest.png",
    "maplist_btn.png": "操作类-游戏界面/左侧边栏图标 1.9.7/maplist_btn.png",
    "state_homelands.png": "社会与经济类-地区/地区属性 1.10.0/state_homelands.png",
    "culture_icon.png": "未使用图标/culture_icon.png",
    "character.png": "操作类-游戏界面/右下角弹窗图标 1.9.7/character.png",
    "all_powerblocs.png": "操作类-游戏界面/地图模式图标 1.10.0/all_powerblocs.png",
    "diplomatic_treaties.png": "外交类-条约/diplomatic_treaties.png",
    "schools.png": "内政类-机构/机构图标 1.9.7/schools.png",
}
WIDE_RATIO = 1.5  # wider than this keeps its aspect ratio, otherwise square canvas
OUT.mkdir(parents=True, exist_ok=True)
for name, rel in ICONS.items():
    im = Image.open(LIB / rel).convert("RGBA")
    alpha = im.getchannel("A").point(lambda v: 255 if v >= 64 else 0)
    box = alpha.getbbox()
    if not box:
        raise SystemExit(f"{name}: empty after alpha>=64 threshold")
    im = im.crop(box)
    w, h = im.size
    if w / h < WIDE_RATIO and h / w < WIDE_RATIO:
        side = max(w, h)
        canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        canvas.paste(im, ((side - w) // 2, (side - h) // 2))
        im = canvas
    # keep files small: cap at 128px on the long side
    im.thumbnail((128, 128), Image.LANCZOS)
    im.save(OUT / name, optimize=True)
    print(name, im.size)
