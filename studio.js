import { add, sub, mul, dot, cross, unit, reflect } from './core.js';
import { triangle, sphere, buildTree, closest, treeMetrics, EPSILON } from './geometry.js';

export const SCENES = [
  { id: 'knot', name: 'Trefoil', subtitle: 'Closed triangle surface' },
  { id: 'arch', name: 'Arc', subtitle: 'Ring & sphere study' },
  { id: 'stack', name: 'Balance', subtitle: 'Analytic spheres' },
  { id: 'field', name: 'Array', subtitle: 'Acceleration study' },
];
export const MATERIALS = {
  copper: { color: [0.7, 0.26, 0.12], mirror: 0.38 },
  chalk: { color: [0.78, 0.76, 0.69], mirror: 0.08 },
  cobalt: { color: [0.07, 0.19, 0.58], mirror: 0.28 },
  graphite: { color: [0.13, 0.14, 0.14], mirror: 0.55 },
};
export const DEFAULTS = {
  scene: 'knot',
  material: 'copper',
  width: 640,
  height: 480,
  samples: 16,
  bounces: 5,
  azimuth: 24,
  elevation: 16,
  distance: 8.6,
  exposure: 0,
  lightSize: 3.5,
  lightPower: 9,
  seed: 41,
  acceleration: 'sah',
  mode: 'beauty',
};
export function validateStudio(input = {}) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !Object.hasOwn(DEFAULTS, key))
  )
    throw Error('Unknown studio configuration fields.');
  const config = { ...DEFAULTS, ...input };
  for (const [key, low, high, integer] of [
    ['width', 16, 960, true],
    ['height', 16, 720, true],
    ['samples', 1, 256, true],
    ['bounces', 1, 10, true],
    ['azimuth', -180, 180],
    ['elevation', 5, 75],
    ['distance', 5, 16],
    ['exposure', -3, 3],
    ['lightSize', 0.2, 6],
    ['lightPower', 0.1, 30],
    ['seed', 0, 4294967295, true],
  ])
    if (
      !Number.isFinite(config[key]) ||
      config[key] < low ||
      config[key] > high ||
      (integer && !Number.isInteger(config[key]))
    )
      throw Error(`${key} must be ${integer ? 'an integer ' : ''}from ${low} to ${high}.`);
  if (
    !SCENES.some((scene) => scene.id === config.scene) ||
    !Object.hasOwn(MATERIALS, config.material) ||
    !['sah', 'median', 'brute'].includes(config.acceleration) ||
    !['beauty', 'normals', 'depth'].includes(config.mode)
  )
    throw Error('Invalid scene, material, acceleration, or pass.');
  return config;
}

export function randomStream(seed, pixel, sample) {
  let state = (seed ^ Math.imul(pixel + 1, 0x9e3779b9) ^ Math.imul(sample + 1, 0x85ebca6b)) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function cosineDirection(normal, u, v) {
  const tangent = unit(cross(Math.abs(normal[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], normal));
  const bitangent = cross(normal, tangent),
    radius = Math.sqrt(u),
    angle = 2 * Math.PI * v;
  return add(
    mul(normal, Math.sqrt(1 - u)),
    add(mul(tangent, radius * Math.cos(angle)), mul(bitangent, radius * Math.sin(angle))),
  );
}

function tube(pointAt, segments, sides, radius, material, startId) {
  const vertices = [];
  for (let i = 0; i < segments; i++) {
    const t = (i * Math.PI * 2) / segments,
      center = pointAt(t);
    const tangent = unit(sub(pointAt(t + 0.001), pointAt(t - 0.001)));
    const normal = unit(cross(tangent, [0, 0, 1])),
      binormal = cross(tangent, normal);
    vertices.push(
      Array.from({ length: sides }, (_, j) => {
        const angle = (j * Math.PI * 2) / sides;
        return add(
          center,
          add(mul(normal, radius * Math.cos(angle)), mul(binormal, radius * Math.sin(angle))),
        );
      }),
    );
  }
  const shapes = [];
  for (let i = 0; i < segments; i++)
    for (let j = 0; j < sides; j++) {
      const a = vertices[i][j],
        b = vertices[(i + 1) % segments][j];
      const c = vertices[(i + 1) % segments][(j + 1) % sides],
        d = vertices[i][(j + 1) % sides];
      shapes.push(triangle(a, b, c, material, startId + shapes.length));
      shapes.push(triangle(a, c, d, material, startId + shapes.length));
    }
  return shapes;
}

export function createStudio(input = {}) {
  const config = validateStudio(input),
    material = MATERIALS[config.material];
  let shapes;
  if (config.scene === 'knot') {
    shapes = tube(
      (t) => [
        0.61 * (2 + Math.cos(3 * t)) * Math.cos(2 * t),
        1.98 + 0.61 * (2 + Math.cos(3 * t)) * Math.sin(2 * t),
        0.61 * Math.sin(3 * t),
      ],
      96,
      12,
      0.26,
      material,
      0,
    );
  } else if (config.scene === 'arch') {
    shapes = tube(
      (t) => [1.35 * Math.cos(t), 1.71 + 1.35 * Math.sin(t), 0],
      80,
      16,
      0.35,
      material,
      0,
    );
    shapes.push(sphere([-1.35, 0.44, 1.2], 0.44, MATERIALS.chalk, shapes.length));
  } else if (config.scene === 'stack') {
    shapes = [
      sphere([-0.25, 0.85, 0], 0.85, material, 0),
      sphere([0.25, 2.09, 0.05], 0.55, MATERIALS.chalk, 1),
      sphere([0.03, 2.91, 0.05], 0.3, material, 2),
      sphere([-1.5, 0.3, 0.9], 0.3, MATERIALS.graphite, 3),
    ];
  } else {
    shapes = Array.from({ length: 80 }, (_, i) =>
      sphere(
        [((i % 10) - 4.5) * 0.52, 0.19 + 0.1 * (i % 3), (Math.floor(i / 10) - 3.5) * 0.52],
        0.19 + 0.1 * (i % 3),
        i % 3 === 0 ? MATERIALS.chalk : material,
        i,
      ),
    );
  }
  const builtAt = performance.now(),
    tree = config.acceleration === 'brute' ? null : buildTree(shapes, config.acceleration);
  const buildMs = performance.now() - builtAt;
  const azimuth = (config.azimuth * Math.PI) / 180,
    elevation = (config.elevation * Math.PI) / 180;
  const target = [0, config.scene === 'field' ? 0.2 : 1.7, 0];
  const origin = [
    config.distance * Math.cos(elevation) * Math.sin(azimuth),
    target[1] + config.distance * Math.sin(elevation),
    config.distance * Math.cos(elevation) * Math.cos(azimuth),
  ];
  const forward = unit(sub(target, origin)),
    right = unit(cross(forward, [0, 1, 0])),
    up = cross(right, forward);
  return {
    config,
    shapes,
    tree,
    buildMs,
    treeMetrics: treeMetrics(tree),
    camera: { origin, forward, right, up },
    light: {
      center: [-2, 6, 2],
      width: config.lightSize,
      depth: config.lightSize * 0.7,
      emission: [config.lightPower, config.lightPower * 0.94, config.lightPower * 0.84],
    },
  };
}

export function studioRay(scene, x, y) {
  const { camera, config } = scene,
    half = Math.tan((36 * Math.PI) / 360);
  const u = (((2 * x) / config.width - 1) * half * config.width) / config.height;
  const v = (1 - (2 * y) / config.height) * half;
  return {
    origin: camera.origin,
    direction: unit(add(camera.forward, add(mul(camera.right, u), mul(camera.up, v)))),
  };
}

export function intersectStudio(scene, ray, stats, tMax = Infinity, includeLight = true) {
  let hit = closest(ray, scene.shapes, scene.tree, stats, tMax);
  if (Math.abs(ray.direction[1]) > 1e-12) {
    const floorT = -ray.origin[1] / ray.direction[1];
    if (floorT >= EPSILON && floorT < (hit?.t ?? tMax))
      hit = {
        t: floorT,
        point: add(ray.origin, mul(ray.direction, floorT)),
        normal: [0, 1, 0],
        object: { id: -1, material: { color: [0.66, 0.62, 0.55], mirror: 0 } },
      };
    if (includeLight) {
      const lightT = (scene.light.center[1] - ray.origin[1]) / ray.direction[1];
      const point = add(ray.origin, mul(ray.direction, lightT));
      if (
        lightT >= EPSILON &&
        lightT < (hit?.t ?? tMax) &&
        Math.abs(point[0] - scene.light.center[0]) <= scene.light.width / 2 &&
        Math.abs(point[2] - scene.light.center[2]) <= scene.light.depth / 2
      )
        hit = {
          t: lightT,
          point,
          normal: [0, -1, 0],
          emitter: true,
          front: ray.direction[1] > 0,
        };
    }
  }
  return hit;
}

export function areaLightWeight(cosSurface, cosLight, distanceSquared, area) {
  return (Math.max(0, cosSurface) * Math.max(0, cosLight) * area) / (Math.PI * distanceSquared);
}

export function radiance(scene, inputRay, random, stats) {
  let ray = inputRay,
    throughput = [1, 1, 1],
    result = [0, 0, 0],
    previousSpecular = true;
  for (let depth = 0; depth < scene.config.bounces; depth++) {
    stats.tracedRays++;
    const hit = intersectStudio(scene, ray, stats);
    if (!hit) {
      // Environment is sampled only through BSDF continuation, never by direct-light sampling.
      const blend = Math.max(0, ray.direction[1]);
      const environment = [0.62, 0.58, 0.5].map(
        (value, i) => value * (0.6 + 0.4 * blend) + [0.05, 0.07, 0.1][i] * blend,
      );
      result = result.map((value, i) => value + throughput[i] * environment[i]);
      break;
    }
    if (scene.config.mode === 'normals') return hit.normal.map((value) => 0.5 * (value + 1));
    if (scene.config.mode === 'depth') return [0, 1, 2].map(() => Math.exp(-hit.t / 10));
    if (hit.emitter) {
      // Diffuse-to-emitter paths are already estimated by next-event sampling.
      if (hit.front && previousSpecular)
        result = result.map((value, i) => value + throughput[i] * scene.light.emission[i]);
      break;
    }
    const material = hit.object.material,
      origin = add(hit.point, mul(hit.normal, EPSILON * 4));
    const lightPoint = [
      scene.light.center[0] + (random() - 0.5) * scene.light.width,
      scene.light.center[1],
      scene.light.center[2] + (random() - 0.5) * scene.light.depth,
    ];
    const toLight = sub(lightPoint, hit.point),
      distanceSquared = dot(toLight, toLight),
      distance = Math.sqrt(distanceSquared);
    const direction = mul(toLight, 1 / distance);
    const weight = areaLightWeight(
      dot(hit.normal, direction),
      direction[1],
      distanceSquared,
      scene.light.width * scene.light.depth,
    );
    if (weight > 0 && material.mirror < 1) {
      stats.shadowRays++;
      if (!intersectStudio(scene, { origin, direction }, stats, distance - EPSILON * 8, false)) {
        result = result.map(
          (value, i) =>
            value +
            throughput[i] *
              (1 - material.mirror) *
              material.color[i] *
              scene.light.emission[i] *
              weight,
        );
      }
    }
    previousSpecular = random() < material.mirror;
    ray = {
      origin,
      direction: previousSpecular
        ? reflect(ray.direction, hit.normal)
        : cosineDirection(hit.normal, random(), random()),
    };
    throughput = throughput.map((value, i) => value * material.color[i]);
    if (depth >= 3) {
      const survive = Math.min(0.95, Math.max(...throughput));
      if (random() >= survive) break;
      throughput = throughput.map((value) => value / survive);
    }
  }
  return result;
}

export function newStats() {
  return { primaryRays: 0, tracedRays: 0, shadowRays: 0, primitiveTests: 0, boxTests: 0 };
}

export function sampleTile(scene, startRow, rowCount, sampleIndex) {
  if (
    !Number.isInteger(startRow) ||
    !Number.isInteger(rowCount) ||
    startRow < 0 ||
    rowCount < 1 ||
    startRow + rowCount > scene.config.height ||
    !Number.isInteger(sampleIndex) ||
    sampleIndex < 0 ||
    sampleIndex >= scene.config.samples
  )
    throw Error('Sample or tile is outside the render.');
  const { config } = scene,
    linear = new Float64Array(config.width * rowCount * 3),
    stats = newStats();
  for (let y = startRow; y < startRow + rowCount; y++)
    for (let x = 0; x < config.width; x++) {
      const random = randomStream(config.seed, y * config.width + x, sampleIndex);
      const ray = studioRay(scene, x + random(), y + random());
      const color = radiance(scene, ray, random, stats),
        offset = ((y - startRow) * config.width + x) * 3;
      linear.set(color, offset);
      stats.primaryRays++;
    }
  return { linear, stats };
}

export function displayPixels(linear, samples, exposure = 0, mode = 'beauty') {
  const pixels = new Uint8ClampedArray((linear.length / 3) * 4),
    scale = 2 ** exposure;
  for (let i = 0; i < linear.length / 3; i++) {
    for (let c = 0; c < 3; c++) {
      const value = Math.max(0, linear[i * 3 + c] / samples);
      const mapped = mode === 'beauty' ? (value * scale) / (1 + value * scale) : Math.min(1, value);
      pixels[i * 4 + c] = Math.round(
        255 *
          (mode === 'beauty'
            ? mapped <= 0.0031308
              ? 12.92 * mapped
              : 1.055 * mapped ** (1 / 2.4) - 0.055
            : mapped),
      );
    }
    pixels[i * 4 + 3] = 255;
  }
  return pixels;
}
