import { DEFAULTS, SCENES, validateStudio, displayPixels } from './studio.js';

const $ = (id) => document.getElementById(id),
  form = $('controls'),
  canvas = $('canvas');
const context = canvas.getContext('2d', { willReadFrequently: true });
let config = { ...DEFAULTS },
  worker = null,
  revision = 0,
  completed = null,
  importRevision = 0;
let inspectPoint = { x: 0, y: 0 };
let compareWorker = null,
  comparison = null;
const titleCase = (value) => value[0].toUpperCase() + value.slice(1);

function read() {
  const next = { ...config };
  for (const element of form.elements)
    if (element.name) {
      next[element.name] = ['mode', 'acceleration'].includes(element.name)
        ? element.value
        : Number(element.value);
    }
  return validateStudio(next);
}

function syncForm() {
  for (const element of form.elements)
    if (element.name) element.value = String(config[element.name]);
  labels();
}

function labels() {
  for (const element of form.querySelectorAll('input[type="range"]')) {
    const suffix = ['azimuth', 'elevation'].includes(element.name)
      ? '°'
      : element.name === 'exposure'
        ? ' EV'
        : '';
    $(element.name + '-out').value = element.value + suffix;
  }
  document
    .querySelectorAll('[data-scene]')
    .forEach((button) =>
      button.setAttribute('aria-pressed', String(button.dataset.scene === config.scene)),
    );
  document
    .querySelectorAll('[data-material]')
    .forEach((button) =>
      button.setAttribute('aria-pressed', String(button.dataset.material === config.material)),
    );
  $('material-name').textContent = titleCase(config.material);
}

function invalidate(message) {
  revision++;
  importRevision++;
  worker?.terminate();
  worker = null;
  compareWorker?.terminate();
  compareWorker = null;
  comparison = null;
  $('compare').disabled = false;
  $('comparison-export').disabled = true;
  $('comparison-results').replaceChildren();
  $('comparison-status').textContent =
    '32 × 24 px · 2 samples · up to 5 hits · same seed and scene';
  completed = null;
  for (const id of ['cancel', 'png', 'report', 'linear', 'inspect']) $(id).disabled = true;
  $('inspect').setAttribute('aria-pressed', 'false');
  $('pixel-inspector').hidden = true;
  $('stats').replaceChildren();
  $('diagnostic-state').textContent = 'Complete a render to inspect measurements.';
  $('status').textContent = message;
  document.body.dataset.state = 'idle';
}

function drawCompleted() {
  context.putImageData(
    new ImageData(
      displayPixels(
        completed.linear,
        completed.config.samples,
        config.exposure,
        completed.config.mode,
      ),
      canvas.width,
      canvas.height,
    ),
    0,
    0,
  );
  completed.config.exposure = config.exposure;
}

form.addEventListener('input', (event) => {
  importRevision++;
  labels();
  if (event.target.name === 'exposure' && completed) {
    config.exposure = Number(event.target.value);
    drawCompleted();
    $('status').textContent = `Complete · exposure ${config.exposure.toFixed(2)} EV · no retrace`;
    inspectPixel();
  } else invalidate('Settings changed · render to update the frame');
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  render();
});
$('cancel').onclick = () => invalidate('Stopped · partial frame retained · exports disabled');
$('render-again').onclick = render;

function render() {
  try {
    config = read();
  } catch (error) {
    invalidate(error.message);
    return;
  }
  $('settings-panel').close();
  invalidate('Rendering · first sample');
  const current = revision;
  document.body.dataset.state = 'rendering';
  canvas.width = config.width;
  canvas.height = config.height;
  context.fillStyle = '#c9bdab';
  context.fillRect(0, 0, canvas.width, canvas.height);
  $('progress').value = 0;
  $('cancel').disabled = false;
  $('scene-title').textContent = SCENES.find((scene) => scene.id === config.scene).name;
  $('dimensions').textContent = `${config.width} × ${config.height} px`;
  $('pass-label').textContent = titleCase(config.mode);
  $('samples-label').textContent = `0 / ${config.samples} spp`;
  $('geometry').textContent = 'Building geometry';
  labels();
  try {
    worker = new Worker('./worker.js', { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (current !== revision) return;
      if (data.type === 'scene') {
        $('geometry').textContent =
          `${titleCase(config.material)} · ${data.triangles ? data.triangles.toLocaleString() + ' triangles' : data.spheres + ' spheres'}`;
      } else if (data.type === 'tile') {
        context.putImageData(
          new ImageData(new Uint8ClampedArray(data.pixels), data.width, data.count),
          0,
          data.row,
        );
        $('progress').value = data.progress;
      } else if (data.type === 'pass') {
        $('samples-label').textContent = `${data.samples} / ${config.samples} spp`;
        $('status').textContent =
          `Rendering · ${data.samples} samples · ${(data.milliseconds / 1000).toFixed(1)} s`;
      } else if (data.type === 'complete') {
        completed = {
          config: data.config,
          stats: data.stats,
          linear: new Float64Array(data.linear),
        };
        worker.terminate();
        worker = null;
        $('cancel').disabled = true;
        for (const id of ['png', 'report', 'linear', 'inspect']) $(id).disabled = false;
        document.body.dataset.state = 'complete';
        $('status').textContent =
          `Complete · ${(data.stats.milliseconds / 1000).toFixed(2)} s · ${config.acceleration === 'sah' ? '12-bin SAH' : config.acceleration === 'median' ? 'Median BVH' : 'Brute force'}`;
        $('diagnostic-state').textContent =
          `${config.width} × ${config.height} · ${config.samples} samples / pixel · seed ${config.seed}`;
        for (const [label, value] of [
          ['Wall time', `${(data.stats.milliseconds / 1000).toFixed(3)} s`],
          ['BVH build', `${data.stats.buildMs.toFixed(2)} ms`],
          ['Primary rays', data.stats.primaryRays.toLocaleString()],
          ['Path rays', data.stats.tracedRays.toLocaleString()],
          ['Shadow rays', data.stats.shadowRays.toLocaleString()],
          ['Primitive tests', data.stats.primitiveTests.toLocaleString()],
          ['Bounds tests', data.stats.boxTests.toLocaleString()],
          ['Tree nodes / depth', `${data.stats.nodes} / ${data.stats.depth}`],
        ]) {
          const item = document.createElement('div'),
            dt = document.createElement('dt'),
            dd = document.createElement('dd');
          dt.textContent = label;
          dd.textContent = value;
          item.append(dt, dd);
          $('stats').append(item);
        }
      } else if (data.type === 'error') invalidate(data.message);
    };
    worker.onerror = (event) => invalidate(`Renderer failed: ${event.message}`);
    worker.postMessage(config);
  } catch (error) {
    invalidate(error.message);
  }
}

function download(blob, name) {
  const url = URL.createObjectURL(blob),
    anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
function json(value, name) {
  download(new Blob([JSON.stringify(value, null, 2) + '\n'], { type: 'application/json' }), name);
}
async function sha256(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
}
$('save').onclick = () => {
  try {
    json({ format: 'ray-room/studio-v2', config: read() }, 'ray-room-scene.json');
  } catch (error) {
    $('status').textContent = error.message;
  }
};
$('report').onclick = async () => {
  if (!completed) return;
  const ticket = revision,
    snapshot = completed;
  const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const report = {
    format: 'ray-room/report-v2',
    config: { ...snapshot.config },
    stats: { ...snapshot.stats },
    rgba_sha256: await sha256(rgba),
    scope: 'Local CPU finite-depth path render; wall time includes worker tile scheduling.',
  };
  if (ticket === revision && completed === snapshot) json(report, 'ray-room-report.json');
};
$('linear').onclick = () => {
  if (!completed) return;
  // PFM: RGB Float32, bottom row first, negative scale declares little-endian bytes.
  const { width, height, samples } = completed.config;
  const bytes = new ArrayBuffer(width * height * 12),
    view = new DataView(bytes);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      for (let c = 0; c < 3; c++) {
        view.setFloat32(
          ((height - y - 1) * width + x) * 12 + c * 4,
          completed.linear[(y * width + x) * 3 + c] / samples,
          true,
        );
      }
  download(
    new Blob([`PF\n${width} ${height}\n-1.0\n`, bytes], { type: 'application/octet-stream' }),
    'ray-room-linear.pfm',
  );
};
$('compare').onclick = () => {
  let snapshot;
  try {
    snapshot = read();
  } catch (error) {
    $('comparison-status').textContent = error.message;
    return;
  }
  compareWorker?.terminate();
  compareWorker = new Worker('./benchmark-worker.js', { type: 'module' });
  const ticket = revision;
  comparison = null;
  $('compare').disabled = true;
  $('comparison-export').disabled = true;
  $('comparison-results').replaceChildren();
  $('comparison-status').textContent = 'Measuring 32 × 24 px · 2 samples · same seed and scene';
  compareWorker.onmessage = ({ data }) => {
    if (ticket !== revision) return;
    if (data.type === 'result') {
      const row = document.createElement('tr');
      for (const value of [
        data.result.config.acceleration === 'sah'
          ? '12-bin SAH'
          : titleCase(data.result.config.acceleration),
        `${data.result.stats.milliseconds.toFixed(1)} ms`,
        data.result.stats.primitiveTests.toLocaleString(),
      ]) {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      }
      $('comparison-results').append(row);
    } else if (data.type === 'complete' || data.type === 'error') {
      compareWorker.terminate();
      compareWorker = null;
      $('compare').disabled = false;
      if (data.type === 'error') $('comparison-status').textContent = data.message;
      else {
        comparison = {
          format: 'ray-room/comparison-v1',
          equal: data.equal,
          results: data.results,
          limitation:
            'One small-frame measurement per method; not a representative hardware benchmark. Time includes BVH build.',
        };
        $('comparison-export').disabled = false;
        $('comparison-status').textContent = data.equal
          ? 'Exact match · linear RGB and display hashes agree across all three methods'
          : 'Mismatch detected · inspect exported results';
      }
    }
  };
  compareWorker.onerror = (event) => {
    compareWorker?.terminate();
    compareWorker = null;
    $('compare').disabled = false;
    $('comparison-status').textContent = `Comparison failed: ${event.message}`;
  };
  compareWorker.postMessage(snapshot);
};
$('comparison-export').onclick = () => {
  if (comparison) json(comparison, 'ray-room-comparison.json');
};
$('png').onclick = () => {
  if (!completed) return;
  const ticket = revision;
  canvas.toBlob((blob) => {
    if (blob && ticket === revision && completed) download(blob, 'ray-room.png');
  });
};
$('import').onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const ticket = ++importRevision;
  try {
    if (file.size > 16000) throw Error('Scene files must be smaller than 16 KB.');
    const value = JSON.parse(await file.text());
    if (
      !value ||
      value.format !== 'ray-room/studio-v2' ||
      Object.keys(value).some((key) => !['format', 'config'].includes(key)) ||
      !value.config
    )
      throw Error('Expected a ray-room/studio-v2 scene.');
    const next = validateStudio(value.config);
    if (ticket !== importRevision) return;
    config = next;
    syncForm();
    invalidate('Scene imported · render to calculate the frame');
  } catch (error) {
    if (ticket === importRevision) $('status').textContent = `Import failed: ${error.message}`;
  }
};
document.querySelectorAll('[data-scene]').forEach((button) =>
  button.addEventListener('click', () => {
    importRevision++;
    config.scene = button.dataset.scene;
    config.azimuth = 24;
    config.elevation = config.scene === 'field' ? 30 : 16;
    syncForm();
    render();
  }),
);
document.querySelectorAll('[data-material]').forEach((button) =>
  button.addEventListener('click', () => {
    importRevision++;
    config.material = button.dataset.material;
    labels();
    render();
  }),
);
$('reset').onclick = () => {
  importRevision++;
  config = { ...DEFAULTS };
  syncForm();
  invalidate('Default scene restored · render to update the frame');
};
for (const name of ['settings', 'metrics']) {
  $(name + '-open').onclick = () => $(name + '-panel').showModal();
  $(name + '-close').onclick = () => $(name + '-panel').close();
}

function inspectPixel() {
  if (!completed || $('inspect').getAttribute('aria-pressed') !== 'true') return;
  const { x, y } = inspectPoint,
    zoom = $('pixel-zoom').getContext('2d');
  zoom.fillStyle = '#c9bdab';
  zoom.fillRect(0, 0, 90, 90);
  zoom.imageSmoothingEnabled = false;
  zoom.drawImage(canvas, x - 4, y - 4, 9, 9, 0, 0, 90, 90);
  zoom.strokeStyle = '#fff';
  zoom.strokeRect(40.5, 40.5, 9, 9);
  const rgb = context.getImageData(x, y, 1, 1).data;
  const linear = [
    ...completed.linear.subarray((y * canvas.width + x) * 3, (y * canvas.width + x) * 3 + 3),
  ].map((value) => (value / completed.config.samples).toFixed(3));
  $('pixel-readout').textContent =
    `${x}, ${y}\nsRGB ${rgb[0]} / ${rgb[1]} / ${rgb[2]}\nLinear ${linear.join(' / ')}`;
}
$('inspect').onclick = () => {
  if (!completed) return;
  const enabled = $('inspect').getAttribute('aria-pressed') !== 'true';
  $('inspect').setAttribute('aria-pressed', String(enabled));
  $('pixel-inspector').hidden = !enabled;
  if (enabled) {
    inspectPoint = { x: Math.floor(canvas.width / 2), y: Math.floor(canvas.height / 2) };
    inspectPixel();
    canvas.focus({ preventScroll: true });
  }
};
canvas.addEventListener('pointermove', (event) => {
  if (!completed || $('inspect').getAttribute('aria-pressed') !== 'true') return;
  const box = canvas.getBoundingClientRect(),
    scale = Math.min(box.width / canvas.width, box.height / canvas.height);
  const x = (event.clientX - box.left - (box.width - canvas.width * scale) / 2) / scale;
  const y = (event.clientY - box.top - (box.height - canvas.height * scale) / 2) / scale;
  if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return;
  inspectPoint = { x: Math.floor(x), y: Math.floor(y) };
  inspectPixel();
});
canvas.addEventListener('keydown', (event) => {
  if (!completed || $('inspect').getAttribute('aria-pressed') !== 'true') return;
  const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (!moves[event.key]) return;
  event.preventDefault();
  inspectPoint.x = Math.max(0, Math.min(canvas.width - 1, inspectPoint.x + moves[event.key][0]));
  inspectPoint.y = Math.max(0, Math.min(canvas.height - 1, inspectPoint.y + moves[event.key][1]));
  inspectPixel();
});
syncForm();
render();
