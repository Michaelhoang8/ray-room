// Mixed sphere/triangle acceleration. All coordinates use the bounded studio scale.
import { add, sub, mul, dot, cross, unit, hitSphere, hitBox } from './core.js';

export const EPSILON = 1e-5;

export function triangle(a, b, c, material, id) {
  const edge1 = sub(b, a),
    edge2 = sub(c, a);
  const normal = cross(edge1, edge2);
  if (Math.hypot(...normal) < 1e-12) throw Error('Degenerate triangle.');
  return {
    kind: 'triangle',
    a,
    b,
    c,
    edge1,
    edge2,
    normal: unit(normal),
    material,
    id,
    bounds: {
      min: a.map((v, axis) => Math.min(v, b[axis], c[axis]) - EPSILON),
      max: a.map((v, axis) => Math.max(v, b[axis], c[axis]) + EPSILON),
    },
    center: a.map((v, axis) => (v + b[axis] + c[axis]) / 3),
  };
}

export function sphere(center, radius, material, id) {
  return {
    kind: 'sphere',
    center,
    radius,
    material,
    id,
    bounds: { min: center.map((v) => v - radius), max: center.map((v) => v + radius) },
  };
}

export function hitTriangle(ray, shape, tMin = EPSILON, tMax = Infinity) {
  const p = cross(ray.direction, shape.edge2),
    determinant = dot(shape.edge1, p);
  if (Math.abs(determinant) < 1e-12) return null;
  const inverse = 1 / determinant,
    fromA = sub(ray.origin, shape.a);
  const u = dot(fromA, p) * inverse;
  if (u < 0 || u > 1) return null;
  const q = cross(fromA, shape.edge1),
    v = dot(ray.direction, q) * inverse;
  if (v < 0 || u + v > 1) return null;
  const t = dot(shape.edge2, q) * inverse;
  if (t < tMin || t > tMax) return null;
  const front = dot(ray.direction, shape.normal) < 0;
  return {
    t,
    u,
    v,
    point: add(ray.origin, mul(ray.direction, t)),
    normal: front ? shape.normal : mul(shape.normal, -1),
    front,
    object: shape,
  };
}

function enclosing(shapes) {
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (const shape of shapes)
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], shape.bounds.min[axis]);
      max[axis] = Math.max(max[axis], shape.bounds.max[axis]);
    }
  return { min, max };
}

function surfaceArea(bounds) {
  const d = sub(bounds.max, bounds.min);
  return 2 * (d[0] * d[1] + d[0] * d[2] + d[1] * d[2]);
}

export function buildTree(shapes, method = 'sah') {
  if (!['sah', 'median'].includes(method)) throw Error('Unknown BVH builder.');
  if (!shapes.length) return null;
  const bounds = enclosing(shapes);
  if (shapes.length <= 4) return { bounds, shapes: [...shapes] };
  const centroid = enclosing(
    shapes.map((shape) => ({ bounds: { min: shape.center, max: shape.center } })),
  );
  const extent = sub(centroid.max, centroid.min);
  let axis = extent.indexOf(Math.max(...extent)),
    left,
    right;
  if (extent[axis] < 1e-12) return { bounds, shapes: [...shapes] };
  if (method === 'sah') {
    // Twelve centroid bins on each nondegenerate axis; leaf cost is primitive count.
    let best = { cost: shapes.length, axis: -1, split: -1 };
    for (let dimension = 0; dimension < 3; dimension++) {
      if (extent[dimension] < 1e-12) continue;
      const bins = Array.from({ length: 12 }, () => []);
      for (const shape of shapes) {
        const bin = Math.min(
          11,
          Math.floor(
            (12 * (shape.center[dimension] - centroid.min[dimension])) / extent[dimension],
          ),
        );
        bins[bin].push(shape);
      }
      for (let split = 1; split < 12; split++) {
        const before = bins.slice(0, split).flat(),
          after = bins.slice(split).flat();
        if (!before.length || !after.length) continue;
        const cost =
          1 +
          (surfaceArea(enclosing(before)) * before.length +
            surfaceArea(enclosing(after)) * after.length) /
            surfaceArea(bounds);
        if (cost < best.cost) best = { cost, axis: dimension, split };
      }
    }
    if (best.axis >= 0) {
      axis = best.axis;
      const threshold = centroid.min[axis] + (extent[axis] * best.split) / 12;
      left = shapes.filter((shape) => shape.center[axis] < threshold);
      right = shapes.filter((shape) => shape.center[axis] >= threshold);
    } else if (shapes.length <= 8) return { bounds, shapes: [...shapes] };
  }
  if (!left?.length || !right?.length) {
    const sorted = [...shapes].sort((a, b) => a.center[axis] - b.center[axis] || a.id - b.id);
    left = sorted.slice(0, Math.floor(sorted.length / 2));
    right = sorted.slice(left.length);
  }
  return { bounds, axis, left: buildTree(left, method), right: buildTree(right, method) };
}

export function closest(ray, shapes, tree, stats = null, tMax = Infinity) {
  let best = null;
  function test(shape) {
    if (stats) stats.primitiveTests++;
    const hit =
      shape.kind === 'sphere'
        ? hitSphere(ray, shape, EPSILON, best?.t ?? tMax)
        : hitTriangle(ray, shape, EPSILON, best?.t ?? tMax);
    if (hit && (!best || hit.t < best.t || (hit.t === best.t && shape.id < best.object.id)))
      best = hit;
  }
  function visit(node) {
    if (!node) return;
    if (stats) stats.boxTests++;
    if (!hitBox(ray, node.bounds, EPSILON, best?.t ?? tMax)) return;
    if (node.shapes) node.shapes.forEach(test);
    else {
      const forward = ray.direction[node.axis] >= 0;
      visit(forward ? node.left : node.right);
      visit(forward ? node.right : node.left);
    }
  }
  if (tree) visit(tree);
  else shapes.forEach(test);
  return best;
}

export function treeMetrics(tree) {
  if (!tree) return { nodes: 0, leaves: 0, depth: 0 };
  if (tree.shapes) return { nodes: 1, leaves: 1, depth: 1 };
  const left = treeMetrics(tree.left),
    right = treeMetrics(tree.right);
  return {
    nodes: 1 + left.nodes + right.nodes,
    leaves: left.leaves + right.leaves,
    depth: 1 + Math.max(left.depth, right.depth),
  };
}
