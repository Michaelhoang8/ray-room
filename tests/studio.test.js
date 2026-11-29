import test from 'node:test';
import assert from 'node:assert/strict';
import { triangle, sphere, hitTriangle, buildTree, closest, treeMetrics } from '../geometry.js';
import { unit, dot } from '../core.js';
import {
  validateStudio,
  randomStream,
  cosineDirection,
  createStudio,
  sampleTile,
  displayPixels,
  areaLightWeight,
  newStats,
} from '../studio.js';
import { render } from '../scripts/render.mjs';

const near = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
const mat = { color: [0.5, 0.5, 0.5], mirror: 0 };

test('triangle hits preserve barycentrics, sidedness, scale and nearest distance', () => {
  const shape = triangle([0, 0, 0], [2, 0, 0], [0, 2, 0], mat, 0);
  const hit = hitTriangle({ origin: [0.5, 0.5, 3], direction: [0, 0, -2] }, shape);
  near(hit.t, 1.5);
  near(hit.u, 0.25);
  near(hit.v, 0.25);
  assert.equal(hit.front, true);
  assert.equal(hitTriangle({ origin: [0.5, 0.5, -1], direction: [0, 0, 1] }, shape).front, false);
  assert.equal(hitTriangle({ origin: [1.5, 1.5, 1], direction: [0, 0, -1] }, shape), null);
  assert.equal(hitTriangle({ origin: [0.5, 0.5, 1], direction: [1, 0, 0] }, shape), null);
  assert.equal(
    hitTriangle({ origin: [0.5, 0.5, 1], direction: [0, 0, -1] }, shape, 0.01, 0.5),
    null,
  );
  assert.throws(() => triangle([0, 0, 0], [1, 0, 0], [2, 0, 0], mat, 1));
});

test('mixed SAH and median trees match brute force for 2000 seeded rays each', () => {
  const scene = createStudio({ scene: 'arch' }),
    random = randomStream(984, 2, 3);
  for (const method of ['sah', 'median']) {
    const tree = buildTree(scene.shapes, method);
    for (let i = 0; i < 2000; i++) {
      const ray = {
        origin: [random() * 8 - 4, random() * 7, random() * 8 - 4],
        direction: unit([random() * 2 - 1, random() * 2 - 1, random() * 2 - 1]),
      };
      const actual = closest(ray, scene.shapes, tree),
        expected = closest(ray, scene.shapes, null);
      assert.equal(actual?.object.id, expected?.object.id);
      if (actual) near(actual.t, expected.t);
    }
  }
});

test('degenerate centroid trees and exact-distance hit ties remain deterministic', () => {
  assert.equal(buildTree([]), null);
  assert.throws(() => buildTree([], 'invalid'));
  const shapes = Array.from({ length: 20 }, (_, i) => sphere([0, 0, 0], 1, mat, 20 - i));
  const ray = { origin: [0, 0, 3], direction: [0, 0, -1] };
  for (const method of ['sah', 'median']) {
    assert.equal(closest(ray, shapes, buildTree(shapes, method)).object.id, 1);
    assert.equal(treeMetrics(buildTree(shapes, method)).depth, 1);
  }
});

test('cosine sampler stays unit length, in hemisphere and has expected first moment', () => {
  const random = randomStream(11, 2, 0),
    normal = unit([1, 3, -1]);
  let sum = 0;
  for (let i = 0; i < 20000; i++) {
    const direction = cosineDirection(normal, random(), random());
    near(Math.hypot(...direction), 1);
    assert.ok(dot(normal, direction) >= -1e-12);
    sum += dot(normal, direction);
  }
  near(sum / 20000, 2 / 3, 0.006);
});

test('rectangle-light estimator uses area PDF and inverse squared distance', () => {
  near(areaLightWeight(1, 1, 4, 2), 1 / (2 * Math.PI));
  near(areaLightWeight(0.5, 0.5, 4, 2), 1 / (8 * Math.PI));
  near(areaLightWeight(-1, 1, 4, 2), 0);
});

test('sample identity is independent of tile order and earlier random stream consumption', () => {
  const scene = createStudio({ scene: 'stack', width: 24, height: 16, samples: 4 });
  const whole = sampleTile(scene, 0, 16, 2).linear;
  const tail = sampleTile(scene, 8, 8, 2).linear;
  sampleTile(scene, 0, 16, 0);
  const head = sampleTile(scene, 0, 8, 2).linear;
  assert.deepEqual(new Float64Array([...head, ...tail]), whole);
  assert.notDeepEqual(sampleTile(scene, 0, 16, 3).linear, whole);
  for (const args of [
    [-1, 4, 0],
    [0, 17, 0],
    [0, 0, 0],
    [0, 4, 4],
    [0, 4, 0.5],
  ])
    assert.throws(() => sampleTile(scene, ...args));
});

test('SAH, median and brute force produce identical linear radiance and display bytes', () => {
  const base = { scene: 'arch', width: 16, height: 16, samples: 2, bounces: 3 };
  const accelerated = render({ ...base, acceleration: 'sah' });
  const median = render({ ...base, acceleration: 'median' });
  const brute = render({ ...base, acceleration: 'brute' });
  assert.deepEqual(accelerated.linear, brute.linear);
  assert.deepEqual(accelerated.pixels, median.pixels);
  assert.ok(accelerated.stats.primitiveTests < brute.stats.primitiveTests / 10);
  assert.equal(accelerated.stats.primaryRays, 512);
});

test('normal and depth passes emit one path ray per sample with no shadow rays', () => {
  for (const mode of ['normals', 'depth']) {
    const result = render({ scene: 'stack', width: 16, height: 16, samples: 1, mode });
    assert.equal(result.stats.tracedRays, 256);
    assert.equal(result.stats.shadowRays, 0);
    assert.ok(result.linear.every(Number.isFinite));
  }
});

test('linear accumulation precedes Reinhard and sRGB; exposure never mutates HDR', () => {
  const linear = new Float64Array([0, 2, 6]);
  const snapshot = linear.slice();
  assert.deepEqual([...displayPixels(linear, 2)], [0, 188, 225, 255]);
  assert.ok(displayPixels(linear, 2, 1)[1] > 188);
  assert.deepEqual(linear, snapshot);
  assert.deepEqual(
    [...displayPixels(new Float64Array([0, 0.5, 1]), 1, 0, 'normals')],
    [0, 128, 255, 255],
  );
});

test('all procedural scenes stay finite and bounded; hostile configurations reject', () => {
  for (const scene of ['knot', 'arch', 'stack', 'field']) {
    const result = render({ scene, width: 16, height: 16, samples: 1 });
    assert.ok(result.linear.every((value) => Number.isFinite(value) && value >= 0));
    assert.ok(new Set(result.pixels).size > 20);
  }
  for (const patch of [
    null,
    [],
    { samples: 0 },
    { samples: 257 },
    { width: 961 },
    { height: 721 },
    { bounces: 11 },
    { seed: 1.5 },
    { lightSize: NaN },
    { extra: 1 },
    { acceleration: true },
    { material: '__proto__' },
    { scene: 'missing' },
    { mode: 'unknown' },
    { exposure: Infinity },
  ])
    assert.throws(() => validateStudio(patch));
  assert.deepEqual(newStats(), {
    primaryRays: 0,
    tracedRays: 0,
    shadowRays: 0,
    primitiveTests: 0,
    boxTests: 0,
  });
});
