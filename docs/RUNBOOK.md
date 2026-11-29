# Run and verify

Use Python 3.10+ and Node 22+. No npm install is required by the application.

```sh
python run.py --port 8893
node --test
npm run check
python -m unittest discover -s tests -v
node scripts/oracle-fixture.mjs
python scripts/oracle.py
node scripts/benchmark.mjs
```

Open `http://127.0.0.1:8893/`. The default Trefoil frame is 640×480 at 16 samples; it can take tens of seconds on a laptop CPU. Stop interrupts immediately by terminating the worker. Lower dimensions/samples through Camera & light for quick iterations. A stopped frame deliberately cannot be exported as a completed image or report.

The independent oracle writes its generated input under ignored `runtime/` and its compact result under `evidence/`. The benchmark writes a source-hash-bound report to `evidence/measurements.json`. Timings vary by CPU, runtime and background activity; compare raw samples rather than treating saved medians as a universal target.

To regenerate the four thumbnails:

```sh
node scripts/render.mjs --thumbnails
python -m pip install Pillow==12.1.0
python scripts/prepare_assets.py
```

The optional CI browser regression runner requires Playwright 1.58.0 and its Chromium binary:

```sh
python -m pip install playwright==1.58.0
python -m playwright install chromium
python scripts/verify_browser.py
```

It owns port 8894, stops its own server in `finally`, and writes screenshots, an actual WebM browser recording, downloaded PNG/PFM/JSON and a verification record under `runtime/browser/`. The main preview on 8893 is separate. GitHub Actions pins Ubuntu 24.04 for this browser version and uploads the complete artifact even on a failed assertion. Desktop and 390px tests cover exports, hashes, cancellation, invalid import retention, diagnostic passes, exposure, comparison and overflow.

## Recovery and scope

- If a frame fails, its exports remain disabled. Correct settings and render again; no persisted server state needs repair.
- If an imported file fails validation, current settings remain intact. Imports contain settings only, with a 16KB size limit and a versioned schema.
- Brute force on a full triangle scene is deliberately slow. Use the bounded diagnostics comparison to inspect correctness without accidentally waiting for a large frame.
- The app serves only enumerated files, with `connect-src 'none'`, no remote calls and no credentials. Binding is loopback. This is a local tool, not a hardened public multi-tenant rendering service.
- Fixed geometric tolerances and flat-shaded meshes are suitable for these bounded scenes. Arbitrary-scale meshes and production watertight guarantees are outside scope.
