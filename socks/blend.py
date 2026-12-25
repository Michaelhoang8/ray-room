"""Find pairs of cloths that match under an old bulb and differ in daylight: python socks/blend.py

Each cloth is a blend of real materials the CIE measured, so nothing here could not exist. A linear program picks
the two blends that come to the same colour under the bulb and lie as far apart as they can in daylight.
Needs numpy, scipy and colour-science 0.4.7.
"""

import json
import warnings
from pathlib import Path

import colour
import numpy as np
from colour.quality.cfi2017 import load_TCS_CIE2017
from scipy.optimize import linprog

warnings.filterwarnings('ignore')
SHAPE = colour.SpectralShape(400, 700, 5)
REAL = load_TCS_CIE2017(colour.SpectralShape(380, 780, 5)).values.T[:, 4:65]
CMF = colour.MSDS_CMFS['CIE 1931 2 Degree Standard Observer'].copy().align(SHAPE).values
LAMPS = {
    'bulb': ('Old bulb', 'A'), 'day': ('Daylight', 'D65'), 'tube': ('Office tube', 'FL2'),
    'tri': ('Shop tube', 'FL11'), 'led': ('White LED', 'LED-B3'), 'street': ('Street lamp', 'HP1'),
}
# Which measured material to start from, and how dark to dye it.
STARTS = {'grey': (90, 0.45), 'rose': (3, 0.45), 'blue': (84, 1), 'mustard': (18, 1)}
POWER = {k: colour.SDS_ILLUMINANTS[cie].copy().align(SHAPE).values for k, (_, cie) in LAMPS.items()}
EYE = {k: (CMF * p[:, None]).T / (CMF[:, 1] * p).sum() for k, p in POWER.items()}


def lab(lamp, cloth):
    return colour.XYZ_to_Lab(EYE[lamp] @ cloth, colour.XYZ_to_xy(EYE[lamp] @ np.ones(len(cloth))))


def gap(lamp, a, b):
    return float(colour.delta_E(lab(lamp, a), lab(lamp, b), method='CIE 2000'))


def pair(target):
    many, day, best = len(REAL), EYE['day'] @ REAL.T, None
    same = np.zeros((6, 2 * many))
    same[:3, :many] = same[3:, many:] = EYE['bulb'] @ REAL.T
    whole = np.zeros((2, 2 * many))
    whole[0, :many] = whole[1, many:] = 1
    for angle in np.linspace(0, np.pi, 8, endpoint=False):
        way = np.array([np.cos(angle) / target[0], 0, np.sin(angle) / target[2]]) @ day
        found = linprog(np.r_[-way, way], A_eq=same, b_eq=np.r_[target, target], A_ub=whole, b_ub=[1, 1], bounds=(0, 1))
        if found.status == 0:
            a, b = found.x[:many] @ REAL, found.x[many:] @ REAL
            if best is None or gap('day', a, b) > gap('day', *best):
                best = a, b
    return best


def main():
    socks = []
    for name, (start, shade) in STARTS.items():
        for twin, cloth in zip('ab', pair(EYE['bulb'] @ REAL[start] * shade)):
            socks.append({'name': name, 'twin': twin, 'r': [round(float(x), 5) for x in cloth[:60]]})
    lamps = [
        {'id': k, 'name': name, 'cie': cie, 'power': [round(float(x / POWER[k].max()), 5) for x in POWER[k][:60]]}
        for k, (name, cie) in LAMPS.items()
    ]
    cmf = [[round(float(x), 6) for x in CMF[:60, c]] for c in range(3)]
    text = json.dumps({'from': 400, 'step': 5, 'bands': 15, 'cmf': cmf, 'lamps': lamps, 'socks': socks}, separators=(',', ':'))
    Path(__file__).with_name('light.json').write_text(text, newline='\n')


if __name__ == '__main__':
    main()
