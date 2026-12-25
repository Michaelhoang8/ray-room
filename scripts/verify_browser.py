"""CI browser regressions and actual running-app captures.

This runner is separate from interactive browser review. It starts and stops its own
loopback server, uses bounded small render fixtures, and records actual Chromium.
"""
from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = 'http://127.0.0.1:8894'


def main():
    runtime = ROOT / 'runtime/browser'
    runtime.mkdir(parents=True, exist_ok=True)
    captures = runtime / 'screenshots'
    captures.mkdir(exist_ok=True)
    checks, errors, screenshots, layouts = [], [], [], []
    with (runtime / 'server.log').open('wb') as log:
        server = subprocess.Popen([sys.executable, 'run.py', '--port', '8894'], cwd=ROOT, stdout=log, stderr=log)
    try:
        for _ in range(100):
            try:
                with urllib.request.urlopen(BASE, timeout=1) as response:
                    if response.status == 200:
                        break
            except OSError:
                time.sleep(0.1)
        else:
            raise RuntimeError('Owned preview server did not start.')

        def check(name, condition=True):
            assert condition, name
            checks.append(name)

        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            context = browser.new_context(viewport={'width': 1440, 'height': 1000}, device_scale_factor=1,
                                          record_video_dir=str(runtime / 'video'), record_video_size={'width': 1440, 'height': 1000})
            page = context.new_page()
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(BASE)
            page.evaluate('document.fonts.ready')
            check('bundled_fonts_loaded', page.evaluate("document.fonts.check('16px RedHat') && document.fonts.check('32px Paytone')"))
            page.locator('#cancel').click()
            expect(page.locator('#status')).to_contain_text('Stopped')
            check('cancel_disables_export', page.locator('#png').is_disabled())

            def capture(name):
                path = captures / (name + '.png')
                page.screenshot(path=str(path), full_page=True, animations='disabled')
                screenshots.append({'path': path.relative_to(ROOT).as_posix(), 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()})

            def layout(name):
                state = page.evaluate('''() => ({width: innerWidth, document: document.documentElement.scrollWidth,
                    offenders: [...document.querySelectorAll('main *, header *, dialog[open] *')].map(e => {
                        const r = e.getBoundingClientRect(); return {tag:e.tagName,id:e.id,left:r.left,right:r.right};
                    }).filter(r => r.right > innerWidth + 1 || r.left < -1)})''')
                layouts.append({'name': name, **state})
                check(name + '_no_horizontal_overflow', state['document'] <= state['width'])

            def scene(patch=None):
                value = {'format': 'ray-room/studio-v2', 'config': {'width': 192, 'height': 144, 'samples': 4, **(patch or {})}}
                page.locator('#settings-open').click()
                page.locator('#import').set_input_files({'name': 'scene.json', 'mimeType': 'application/json',
                                                        'buffer': json.dumps(value).encode()})
                expect(page.locator('#status')).to_contain_text('Settings opened')
                page.get_by_role('button', name='Draw it like this', exact=True).click()
                expect(page.locator('body')).to_have_attribute('data-state', 'complete', timeout=180000)
                check('render_complete_' + value['config'].get('scene', 'knot'))

            scene()
            layout('desktop')
            capture('desktop-trefoil')
            with page.expect_download() as download:
                page.locator('#png').click()
            png_path = runtime / 'image.png'
            download.value.save_as(str(png_path))
            png = png_path.read_bytes()
            check('png_signature_and_dimensions', png[:8] == b'\x89PNG\r\n\x1a\n' and int.from_bytes(png[16:20], 'big') == 192 and int.from_bytes(png[20:24], 'big') == 144)

            page.locator('#inspect').click()
            page.locator('#canvas').press('ArrowRight')
            expect(page.locator('#pixel-readout')).to_contain_text('Dot 97, 72')
            check('keyboard_pixel_inspector_has_linear_and_display_values', 'Light' in page.locator('#pixel-readout').inner_text())
            capture('pixel-inspector')
            page.locator('#inspect').click()
            page.locator('#metrics-open').click()
            check('primary_ray_count_matches', '110,592' in page.locator('#stats').inner_text())
            with page.expect_download() as download:
                page.locator('#report').click()
            report_path = runtime / 'report.json'
            download.value.save_as(str(report_path))
            report = json.loads(report_path.read_text(encoding='utf-8'))
            rgba = page.locator('#canvas').evaluate('(canvas) => Array.from(canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data)')
            check('report_hash_matches_live_canvas', hashlib.sha256(bytes(rgba)).hexdigest() == report['rgba_sha256'])
            with page.expect_download() as download:
                page.locator('#linear').click()
            pfm_path = runtime / 'linear.pfm'
            download.value.save_as(str(pfm_path))
            pfm = pfm_path.read_bytes()
            header = b'PF\n192 144\n-1.0\n'
            check('linear_export_header_and_size', pfm.startswith(header) and len(pfm) == len(header) + 192 * 144 * 12)
            page.locator('#compare').click()
            expect(page.locator('#comparison-status')).to_contain_text('exactly the same', timeout=180000)
            check('all_three_comparison_rows', page.locator('#comparison-results tr').count() == 3)
            capture('traversal-comparison')
            with page.expect_download() as download:
                page.locator('#comparison-export').click()
            comparison_path = runtime / 'comparison.json'
            download.value.save_as(str(comparison_path))
            comparison = json.loads(comparison_path.read_text(encoding='utf-8'))
            check('comparison_export_exact_hashes', comparison['equal'] and len({r['linear_sha256'] for r in comparison['results']}) == 1)
            page.locator('#metrics-close').click()

            page.locator('#settings-open').click()
            page.locator('[name=exposure]').press('ArrowRight')
            expect(page.locator('#status')).to_contain_text('No need to draw it again')
            check('exposure_preserves_completed_state', page.locator('body').get_attribute('data-state') == 'complete')
            capture('camera-light')
            before = page.locator('[name=azimuth]').input_value()
            page.locator('#import').set_input_files({'name': 'bad.json', 'mimeType': 'application/json',
                                                   'buffer': b'{"format":"ray-room/studio-v2","config":{"scene":"<script>alert(1)</script>"}}'})
            expect(page.locator('#status')).to_contain_text('open that')
            check('invalid_import_preserves_controls', page.locator('[name=azimuth]').input_value() == before)
            page.locator('[name=azimuth]').press('ArrowRight')
            check('camera_change_invalidates_export', page.locator('#png').is_disabled())
            page.get_by_role('button', name='Draw it like this', exact=True).click()
            expect(page.locator('body')).to_have_attribute('data-state', 'complete', timeout=180000)
            page.get_by_role('button', name='Cobalt', exact=True).click()
            expect(page.locator('body')).to_have_attribute('data-state', 'complete', timeout=180000)
            check('material_change_reaches_current_frame', page.locator('[data-material=cobalt]').get_attribute('aria-pressed') == 'true')
            capture('cobalt-surface')

            # Delay only a named test file's read, then resolve it after an explicit
            # action. This deterministically exercises the asynchronous import fence.
            page.evaluate('''() => {
                const original = File.prototype.text;
                File.prototype.text = function() {
                    if (this.name === 'delayed.json') return new Promise(resolve => {
                        window.releaseSceneRead = () => original.call(this).then(resolve);
                    });
                    return original.call(this);
                };
            }''')
            delayed = json.dumps({'format': 'ray-room/studio-v2', 'config': {'scene': 'field', 'width': 16, 'height': 16, 'samples': 1}}).encode()
            page.locator('#settings-open').click()
            page.locator('#import').set_input_files({'name': 'delayed.json', 'mimeType': 'application/json', 'buffer': delayed})
            page.locator('#settings-close').click()
            page.locator('#render-again').click()
            page.evaluate('() => window.releaseSceneRead()')
            expect(page.locator('body')).to_have_attribute('data-state', 'complete', timeout=180000)
            check('explicit_render_fences_pending_import', page.locator('#scene-title').inner_text() == 'Knot')

            page.locator('#settings-open').click()
            page.locator('[name=samples]').fill('256')
            page.get_by_role('button', name='Draw it like this', exact=True).click()
            page.locator('#settings-open').click()
            page.locator('#import').set_input_files({'name': 'delayed.json', 'mimeType': 'application/json', 'buffer': delayed})
            page.locator('#settings-close').click()
            page.locator('#cancel').click()
            page.evaluate('() => window.releaseSceneRead()')
            expect(page.locator('#status')).to_contain_text('Stopped')
            check('stop_fences_pending_import', page.locator('body').get_attribute('data-state') == 'idle' and page.locator('#scene-title').inner_text() == 'Knot')

            scene({'scene': 'stack', 'mode': 'normals', 'samples': 1})
            page.locator('#metrics-open').click()
            check('normal_mode_has_zero_shadow_rays', page.locator('#stats div').filter(has=page.get_by_text('Looks towards the lamp', exact=True)).locator('dd').inner_text() == '0')
            page.locator('#metrics-close').click()
            capture('normal-pass')
            scene({'scene': 'arch', 'width': 144, 'height': 192, 'samples': 2})
            check('portrait_dimensions_preserved', page.locator('#canvas').get_attribute('width') == '144')
            page.set_viewport_size({'width': 390, 'height': 844})
            layout('mobile')
            capture('mobile-arc')
            page.locator('#settings-open').click()
            layout('mobile-controls')
            capture('mobile-controls')
            page.locator('[name=samples]').fill('256')
            page.get_by_role('button', name='Draw it like this', exact=True).click()
            page.locator('#cancel').click()
            expect(page.locator('#status')).to_contain_text('Stopped')
            page.wait_for_timeout(1000)
            check('cancelled_worker_cannot_reenable_export', page.locator('#png').is_disabled() and page.locator('body').get_attribute('data-state') == 'idle')
            capture('cancelled-frame')
            page.emulate_media(reduced_motion='reduce')
            check('reduced_motion_is_respected', page.locator('#png').evaluate('(element) => getComputedStyle(element).transitionDuration') == '0s')
            check('no_uncaught_javascript_errors', not errors)
            # The sock page: closed to the outside, playable, and fits a phone.
            socks = browser.new_page(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
            problems = []
            socks.on('pageerror', lambda error: problems.append(str(error)))
            socks.on('console', lambda line: problems.append(line.text) if line.type == 'error' else None)
            socks.goto(BASE + '/socks')
            expect(socks.locator('body')).to_have_attribute('data-ready', 'yes', timeout=60000)
            socks.locator('#rest').click()
            socks.locator('#curtains').click()
            expect(socks.locator('#say')).to_contain_text('4 odd pairs out of 8')
            socks.locator('#lamps [data-lamp=bulb]').click()
            check('sock_page_plays_and_fits', socks.evaluate('document.documentElement.scrollWidth <= innerWidth') and not problems)
            socks.close()
            context.close()
            browser.close()
        result = {'checked_at': datetime.now(timezone.utc).isoformat(), 'checks': checks, 'count': len(checks),
                  'errors': errors, 'screenshots': screenshots, 'layouts': layouts,
                  'scope': 'Actual Chromium desktop and 390px viewport emulation; not physical mobile hardware.'}
        (runtime / 'verification.json').write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8', newline='\n')
        print(json.dumps({'passed': len(checks), 'screenshots': len(screenshots)}))
    finally:
        server.terminate()
        try:
            server.wait(timeout=10)
        except subprocess.TimeoutExpired:
            server.kill()
            server.wait()


if __name__ == '__main__':
    main()
