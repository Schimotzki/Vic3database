"""Build filename-based reference icons for one vanilla database; never writes VC."""
import argparse
import json
from pathlib import Path
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument("--database", type=Path, required=True)
parser.add_argument("--site", type=Path, default=Path("site"))
args = parser.parse_args()
index = json.loads((args.database / "index.json").read_text(encoding="utf-8-sig"))
game = Path(index["source_paths"]["game_data"])
sources = {}
for source in sorted(game.rglob("*.dds")):
    sources.setdefault(source.name.lower(), source)
targets = {}

def add(source, category, extension):
    if not source or not isinstance(source, str):
        return
    path = game / source
    if not path.is_file():
        path = sources.get(Path(source).name.lower())
    if not path or not path.is_file():
        raise FileNotFoundError(source)
    target = args.site / "assets" / category / (path.stem + extension)
    targets[target] = path

for collection, category, field, extension in [
    ("companies", "companies", "icon", ".png"),
    ("buildings", "buildings", "icon", ".png"),
    ("ideologies", "ideologies", "icon", ".png"),
    ("laws", "laws", "icon", ".png"),
    ("technologies", "technologies", "icon", ".webp"),
    ("interest_groups", "interest-groups", "texture", ".webp"),
    ("prestige_goods", "prestige-goods", "icon", ".png"),
]:
    rows = json.loads((args.database / index["files"][collection]).read_text(encoding="utf-8-sig"))
    for row in rows:
        source = row.get(field)
        if isinstance(source, dict):
            source = source.get("source")
        add(source, category, extension)
for source in sorted((game / "gfx/interface/icons/dlc_icons").glob("*.dds")):
    add(str(source.relative_to(game)), "dlc", ".png")

for target, source in targets.items():
    target.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as image:
        rgba = image.convert("RGBA")
        if target.suffix == ".webp":
            rgba.save(target, "WEBP", quality=85, method=2)
        else:
            rgba.save(target, "PNG")
print(json.dumps({"reference_assets": "ok", "icons": len(targets)}, indent=2))
