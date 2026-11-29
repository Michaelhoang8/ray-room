import { mkdirSync, writeFileSync } from 'node:fs';
import { createStudio, randomStream, radiance, newStats } from '../studio.js';
import { closest, buildTree } from '../geometry.js';
import { unit } from '../core.js';

mkdirSync('runtime', { recursive: true });
const cases = [];
for (const sceneName of ['knot', 'arch', 'stack', 'field']) {
  const scene = createStudio({ scene: sceneName });
  const median = buildTree(scene.shapes, 'median'),
    random = randomStream(741, cases.length, 0),
    rays = [];
  for (let i = 0; i < 400; i++) {
    const origin = [random() * 10 - 5, random() * 7, random() * 10 - 5];
    const target = scene.shapes[Math.floor(random() * scene.shapes.length)].center;
    const ray = {
      origin,
      direction:
        i < 200
          ? unit(target.map((value, axis) => value - origin[axis]))
          : unit([random() * 2 - 1, random() * 2 - 1, random() * 2 - 1]),
    };
    const simplify = (hit) => (hit ? { id: hit.object.id, t: hit.t } : null);
    rays.push({
      ray,
      actual: simplify(closest(ray, scene.shapes, scene.tree)),
      median: simplify(closest(ray, scene.shapes, median)),
      brute: simplify(closest(ray, scene.shapes, null)),
    });
  }
  cases.push({
    scene: sceneName,
    shapes: scene.shapes.map((shape) =>
      shape.kind === 'sphere'
        ? { kind: shape.kind, id: shape.id, center: shape.center, radius: shape.radius }
        : { kind: shape.kind, id: shape.id, a: shape.a, b: shape.b, c: shape.c },
    ),
    rays,
  });
}
const directScene = createStudio({ scene: 'stack', bounces: 1 });
directScene.shapes = [];
directScene.tree = null;
directScene.light = { center: [0, 2, 0], width: 2, depth: 2, emission: [1, 1, 1] };
const rng = randomStream(918, 4, 2),
  samples = 100000,
  sums = [0, 0, 0],
  squared = [0, 0, 0];
for (let i = 0; i < samples; i++) {
  const value = radiance(
    directScene,
    { origin: [0, 1, 0], direction: [0, -1, 0] },
    rng,
    newStats(),
  );
  for (let c = 0; c < 3; c++) {
    sums[c] += value[c];
    squared[c] += value[c] ** 2;
  }
}
const directLight = {
  samples,
  mean: sums.map((value) => value / samples),
  standard_error: sums.map((value, c) =>
    Math.sqrt((squared[c] - (value * value) / samples) / (samples - 1) / samples),
  ),
  fixture:
    'Unoccluded unit-radiance 2x2 rectangle at height2 over the floor origin; one surface hit, no indirect transport.',
};
writeFileSync(
  'runtime/oracle-input.json',
  JSON.stringify({ schema: 'ray-room/geometry-oracle-v1', cases, directLight }),
);
