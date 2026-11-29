"""Convert actual renderer PPM output to PNG and retain exact derivation hashes."""
import hashlib
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
items = []
(ROOT / 'assets').mkdir(exist_ok=True)
for scene in ('knot', 'arch', 'stack', 'field'):
    source = ROOT / 'runtime' / (scene + '.ppm')
    target = ROOT / 'assets' / (scene + '.png')
    with Image.open(source) as image:
        image.save(target)
    items.append({'scene': scene, 'width': 240, 'height': 180, 'samples': 32,
                  'source_ppm_sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
                  'png': target.relative_to(ROOT).as_posix(),
                  'png_sha256': hashlib.sha256(target.read_bytes()).hexdigest()})
(ROOT / 'evidence').mkdir(exist_ok=True)
(ROOT / 'evidence/assets.json').write_text(json.dumps({'source': 'Original procedural scenes rendered by scripts/render.mjs --thumbnails',
                                                       'items': items}, indent=2) + '\n', encoding='utf-8', newline='\n')
print('Prepared four actual rendered thumbnails.')
