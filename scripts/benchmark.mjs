import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { cpus, platform, arch } from 'node:os';
import { render, ppm } from './render.mjs';

mkdirSync('evidence', { recursive: true });
mkdirSync('runtime', { recursive: true });
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const files = ['core.js', 'geometry.js', 'studio.js', 'scripts/render.mjs'];
const sources = Object.fromEntries(files.map((file) => [file, hash(readFileSync(file))]));
const report = {
  schema: 'ray-room/measurement-v1',
  measured_at: new Date().toISOString(),
  environment: {
    node: process.version,
    platform: platform(),
    architecture: arch(),
    cpu: cpus()[0].model,
  },
  sources,
  limitations: [
    'Small CPU frames; no GPU, real-time, AAA workload or cross-machine speed claim.',
    'Three measured runs follow one warmup per method; build and render included. Method order is fixed.',
    'Convergence reference averages four different seeds at 256 spp each; it is a finite Monte Carlo estimate, not exact radiometric ground truth.',
    'Finite surface-hit cap truncates transport; increasing samples cannot remove that bias.',
  ],
  comparisons: [],
  convergence: [],
};

for (const scene of ['arch', 'field']) {
  const base = { scene, width: 32, height: 24, samples: 2, bounces: 5 };
  const methods = [];
  for (const acceleration of ['sah', 'median', 'brute']) {
    render({ ...base, acceleration });
    const runs = Array.from({ length: 3 }, () => render({ ...base, acceleration }));
    const times = runs.map((run) => run.stats.milliseconds).sort((a, b) => a - b);
    methods.push({
      method: acceleration,
      config: runs[0].config,
      timing_ms: runs.map((run) => run.stats.milliseconds),
      median_ms: times[1],
      stats: runs[0].stats,
      linear_sha256: hash(Buffer.from(runs[0].linear.buffer)),
      rgba_sha256: hash(runs[0].pixels),
    });
    assert.ok(runs.every((run) => hash(run.pixels) === methods.at(-1).rgba_sha256));
  }
  assert.equal(new Set(methods.map((method) => method.linear_sha256)).size, 1);
  assert.equal(new Set(methods.map((method) => method.rgba_sha256)).size, 1);
  assert.ok(methods[0].stats.primitiveTests < methods[2].stats.primitiveTests);
  report.comparisons.push({ scene, identical_linear_and_display: true, methods });
  console.log(
    'Comparison:',
    scene,
    methods.map((method) => [method.method, method.median_ms.toFixed(1)]),
  );
}

for (const scene of ['stack', 'knot']) {
  const base = { scene, width: 48, height: 36, bounces: 5, acceleration: 'sah' };
  const seeds = [1181, 2671, 3583, 4789],
    reference = new Float64Array(48 * 36 * 3);
  for (const seed of seeds) {
    const result = render({ ...base, seed, samples: 256 });
    for (let i = 0; i < reference.length; i++)
      reference[i] += result.linear[i] / (256 * seeds.length);
  }
  const curve = [];
  for (const samples of [1, 4, 16, 64]) {
    const estimates = [51, 99, 123].map((seed) => {
      const result = render({ ...base, seed, samples });
      const mse =
        reference.reduce((sum, value, i) => sum + (value - result.linear[i] / samples) ** 2, 0) /
        reference.length;
      if (seed === 51) ppm(`runtime/${scene}-${samples}spp.ppm`, result.pixels, 48, 36);
      return { seed, mse, milliseconds: result.stats.milliseconds };
    });
    curve.push({
      samples,
      estimates,
      mean_mse: estimates.reduce((sum, estimate) => sum + estimate.mse, 0) / estimates.length,
    });
  }
  assert.ok(
    curve.at(-1).mean_mse < curve[0].mean_mse / 4,
    'Mean 64-spp error should improve over 1-spp on these fixed fixtures.',
  );
  report.convergence.push({
    scene,
    config: base,
    reference_seeds: seeds,
    reference_samples_per_seed: 256,
    reference_linear_sha256: hash(Buffer.from(reference.buffer)),
    curve,
  });
  console.log(
    'Convergence:',
    scene,
    curve.map((point) => [point.samples, point.mean_mse]),
  );
}
writeFileSync('evidence/measurements.json', JSON.stringify(report, null, 2) + '\n');
