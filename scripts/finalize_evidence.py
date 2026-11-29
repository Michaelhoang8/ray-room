"""Inventory retained evidence without manufacturing test outcomes or screenshots."""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
descriptions = {
    'render.jpg': 'Actual CUA browser screenshot: completed 640x480 copper Trefoil, 16 samples, 29.81 seconds.',
    'camera.jpg': 'Actual CUA browser screenshot: camera, area-light and render settings dialog.',
    'materials.jpg': 'Actual CUA browser screenshot: completed cobalt Trefoil, 16 samples, 30.06 seconds.',
    'diagnostics.jpg': 'Actual CUA browser screenshot: measured SAH/median/brute comparison and exact-output verdict.',
    'cancelled.jpg': 'Actual CUA browser screenshot: stopped partial frame at six of sixteen samples; completed exports disabled.',
    'mobile.jpg': 'Actual CUA browser screenshot: completed cobalt Balance at a 390px mobile-sized viewport; no physical device claim.',
}
screenshots = []
for name, description in descriptions.items():
    path = ROOT / 'docs/screenshots' / name
    with Image.open(path) as image:
        assert image.format == 'JPEG'
        dimensions = list(image.size)
    screenshots.append({'path': path.relative_to(ROOT).as_posix(), 'dimensions': dimensions,
                        'bytes': path.stat().st_size, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
                        'description': description, 'edited': False})
(ROOT / 'evidence/screenshots.json').write_text(json.dumps({'captured_on': '2026-11-29',
    'method': 'Root CUA browser controls and screenshot API; original emitted JPEG bytes saved directly.',
    'screenshots': screenshots}, indent=2) + '\n', encoding='utf-8', newline='\n')

report = json.loads((ROOT / 'evidence/browser-render-report.json').read_text(encoding='utf-8'))
with Image.open(ROOT / 'evidence/browser-export.png') as image:
    assert image.size == (report['config']['width'], report['config']['height'])
    pixel_hash = hashlib.sha256(image.convert('RGBA').tobytes()).hexdigest()
assert pixel_hash == report['rgba_sha256']
comparison = json.loads((ROOT / 'evidence/browser-comparison.json').read_text(encoding='utf-8'))
assert comparison['equal'] and len(comparison['results']) == 3
assert len({item['linear_sha256'] for item in comparison['results']}) == 1
assert len({item['rgba_sha256'] for item in comparison['results']}) == 1
qa = {'reviewed_on': '2026-11-29', 'method': 'Root CUA interaction; export validation repeated independently with Pillow and SHA-256.',
      'actual_downloaded_png_dimensions': [report['config']['width'], report['config']['height']],
      'actual_downloaded_png_rgba_sha256': pixel_hash, 'report_matches_downloaded_pixels': True,
      'comparison_hashes_match': True,
      'observed_checks': ['Copper and cobalt completed 16-sample renders', 'Camera/light controls opened',
                         'Pixel inspector: 320,240; sRGB 150/144/131', 'Actual PNG/report/comparison downloads',
                         'Stopped at 6/16; partial retained and exports disabled',
                         '390px viewport, 375px document width; no horizontal overflow',
                         'Balance completed 16 samples in 21.05 seconds', 'No browser log errors observed'],
      'automated_browser_runner': 'Configured in CI; not executed locally. Delayed-file import race tests remain CI checks.',
      'recording': 'No local video retained; CI runner is configured to record its actual browser session.'}
(ROOT / 'evidence/browser-review.json').write_text(json.dumps(qa, indent=2) + '\n', encoding='utf-8', newline='\n')
validation_path = ROOT / 'evidence/validation.json'
validation = json.loads(validation_path.read_text(encoding='utf-8'))
validation['browser_status'] = 'Root CUA interactive review and six actual screenshots passed. PNG pixels independently match the downloaded report hash. Automated Chromium regression is configured in CI and has not been executed locally.'
validation['peer_review']['resolution'] = 'invalidate() advances importRevision; controlled delayed File.text CI regressions added. Root CUA covered normal interactions/cancellation; delayed-import automation remains pending CI.'
validation['browser_review'] = 'evidence/browser-review.json'
validation_path.write_text(json.dumps(validation, indent=2) + '\n', encoding='utf-8', newline='\n')

inventory = []
for path in sorted(ROOT.rglob('*')):
    relative = path.relative_to(ROOT)
    if not path.is_file() or any(part in {'.git', 'node_modules', 'runtime', '__pycache__'} for part in relative.parts) or relative.as_posix() == 'evidence/inventory.json':
        continue
    raw = path.read_bytes()
    # Git stores repository text with LF; binary evidence remains byte-exact.
    is_binary = path.suffix.lower() in {'.png', '.jpg', '.jpeg', '.webm', '.mp4'}
    payload = raw if is_binary else raw.replace(b'\r\n', b'\n')
    inventory.append({'path': relative.as_posix(), 'bytes': len(payload),
                      'hash_encoding': 'original bytes' if is_binary else 'UTF-8 text with LF newlines',
                      'sha256': hashlib.sha256(payload).hexdigest()})
(ROOT / 'evidence/inventory.json').write_text(json.dumps({'generated_at': datetime.now(timezone.utc).isoformat(),
    'files': inventory}, indent=2) + '\n', encoding='utf-8', newline='\n')
print(json.dumps({'screenshots': len(screenshots), 'png_report_hash_matches': True, 'inventory_files': len(inventory)}))
