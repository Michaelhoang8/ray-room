"""Independent scalar Python geometry oracle; never imports application helpers.

Triangles use plane intersection followed by Gram-matrix barycentrics, a different
formulation from the renderer's Moller-Trumbore kernel. This oracle checks finite
generated scenes, not all floating-point edge cases or light transport physics.
"""
from __future__ import annotations

import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def subtract(a, b):
    return [x - y for x, y in zip(a, b)]


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def cross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def intersect(ray, shape):
    origin, direction = ray['origin'], ray['direction']
    if shape['kind'] == 'sphere':
        offset = subtract(origin, shape['center'])
        a, b = dot(direction, direction), 2 * dot(offset, direction)
        c = dot(offset, offset) - shape['radius'] ** 2
        discriminant = b * b - 4 * a * c
        if discriminant < 0:
            return None
        for distance in sorted(((-b - math.sqrt(discriminant)) / (2 * a), (-b + math.sqrt(discriminant)) / (2 * a))):
            if distance >= 1e-5:
                return distance
        return None
    ab, ac = subtract(shape['b'], shape['a']), subtract(shape['c'], shape['a'])
    normal = cross(ab, ac)
    denominator = dot(normal, direction)
    if abs(denominator) < 1e-12:
        return None
    distance = dot(normal, subtract(shape['a'], origin)) / denominator
    if distance < 1e-5:
        return None
    point = [o + distance * d for o, d in zip(origin, direction)]
    ap = subtract(point, shape['a'])
    aa, bb, cc = dot(ab, ab), dot(ab, ac), dot(ac, ac)
    determinant = aa * cc - bb * bb
    u = (cc * dot(ap, ab) - bb * dot(ap, ac)) / determinant
    v = (aa * dot(ap, ac) - bb * dot(ap, ab)) / determinant
    return distance if u >= 0 and v >= 0 and u + v <= 1 else None


def main():
    raw = (ROOT / 'runtime/oracle-input.json').read_bytes()
    fixture = json.loads(raw)
    scenes, total, max_error = [], 0, 0.0
    for case in fixture['cases']:
        hits = 0
        for item in case['rays']:
            candidates = [(distance, shape['id']) for shape in case['shapes']
                          if (distance := intersect(item['ray'], shape)) is not None]
            expected = min(candidates) if candidates else None
            for method in ('actual', 'median', 'brute'):
                actual = item[method]
                assert (actual is None) == (expected is None), (case['scene'], method, item, expected)
                if actual:
                    assert actual['id'] == expected[1], (method, actual, expected)
                    error = abs(actual['t'] - expected[0])
                    max_error = max(error, max_error)
                    assert error < 1e-8, (method, actual, expected)
            hits += expected is not None
            total += 1
        scenes.append({'scene': case['scene'], 'rays': len(case['rays']), 'hits': hits, 'primitives': len(case['shapes'])})
    # Independent deterministic area integration: cosine factors convert area to solid angle.
    resolution = 400
    step = 2 / resolution
    integral = sum(4 / (math.pi * (x * x + z * z + 4) ** 2) * step * step
                   for i in range(resolution) for j in range(resolution)
                   for x, z in [(-1 + (i + 0.5) * step, -1 + (j + 0.5) * step)])
    expected_rgb = [integral * albedo for albedo in (0.66, 0.62, 0.55)]
    direct = fixture['directLight']
    for expected, actual, error in zip(expected_rgb, direct['mean'], direct['standard_error']):
        assert abs(expected - actual) < 5 * error + 1e-6, (expected, actual, error)
    report = {'schema': 'ray-room/independent-oracle-v1', 'checked_at': datetime.now(timezone.utc).isoformat(),
              'input_sha256': hashlib.sha256(raw).hexdigest(), 'rays': total, 'methods_per_ray': 3,
              'max_distance_absolute_error': max_error, 'scenes': scenes, 'passed': True,
              'direct_light': {**direct, 'quadrature_resolution': resolution, 'quadrature_expected_rgb': expected_rgb,
                               'tolerance': 'Five sample standard errors plus 1e-6 quadrature allowance'},
              'scope': 'Independent plane/Gram triangle and quadratic sphere oracle, plus rectangular direct-light quadrature. No full indirect-transport reference renderer.'}
    (ROOT / 'evidence').mkdir(exist_ok=True)
    (ROOT / 'evidence/independent-oracle.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8', newline='\n')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
