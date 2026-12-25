"""Read-only raw-key, reference and image audit; requires Pillow.
Usage: python scripts/check_country_flag_integrity.py [version ...]
"""
import collections
import json
from pathlib import Path
import sys

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


def audit(version):
    file = ROOT / 'site' / 'versions' / version / 'country-flags.js'
    source = file.read_text(encoding='utf-8-sig')
    # object_pairs_hook observes duplicate keys BEFORE JavaScript/JSON object
    # assignment can erase them, including collisions in nested metadata.
    collisions = []

    def unique_object(pairs):
        counts = collections.Counter(key for key, _ in pairs)
        collisions.extend(key for key, count in counts.items() if count > 1)
        return dict(pairs)

    payload, _ = json.JSONDecoder(object_pairs_hook=unique_object).raw_decode(source[source.index('{'):])
    assert not collisions, f'{version}: duplicate raw JSON keys {collisions}'
    references = 0
    decoded = set()
    defaults = {}
    for tag, record in payload.items():
        assert record['tag'] == tag, (version, tag, record['tag'])
        variants = record['variants']
        assert variants, (version, tag, 'empty variants')
        keys = [variant['key'] for variant in variants]
        assert len(keys) == len(set(keys)), (version, tag, 'duplicate variant keys')
        default = next((variant for variant in variants if variant['key'] == tag), variants[0])
        for variant in variants:
            references += 1
            image = (ROOT / 'site' / variant['image']).resolve()
            assert image.is_relative_to((ROOT / 'site').resolve()), image
            assert image.is_file(), (version, tag, variant['image'])
            if image not in decoded:
                with Image.open(image) as bitmap:
                    bitmap.load()
                    assert bitmap.format == 'PNG' and bitmap.width > 0 and bitmap.height > 0, image
                decoded.add(image)
        if tag in {'ABS', 'GBR', 'JAP', 'USA', 'FRA', 'CHI', 'RUS', 'PRU'}:
            defaults[tag] = {key: default.get(key) for key in ('key', 'exportKey', 'image', 'defaultKind', 'triggerRaw')}
    print(json.dumps({'version': version, 'rawUniqueCountries': len(payload), 'references': references,
                      'decodedImages': len(decoded), 'defaults': defaults}, ensure_ascii=False))


for requested_version in sys.argv[1:] or ['1.15.3']:
    audit(requested_version)
