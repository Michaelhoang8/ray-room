// From a lamp's spectrum and a cloth's to the colour you see.
export const PER_BAND = 4;

/** How much each band of light counts towards the three numbers an eye makes, under one lamp. White comes to 1. */
export function weights({ cmf, bands }, power) {
  const out = [0, 1, 2].map(() => new Float64Array(bands));
  let white = 0;
  for (let i = 0; i < bands * PER_BAND; i++) {
    white += power[i] * cmf[1][i];
    for (let c = 0; c < 3; c++) out[c][Math.floor(i / PER_BAND)] += power[i] * cmf[c][i];
  }
  return out.map((row) => row.map((x) => x / white));
}
export const totals = (w) => w.map((row) => row.reduce((a, b) => a + b, 0));

/** The same sum without rounding to bands. */
export function seen({ cmf }, power, cloth) {
  const out = [0, 0, 0];
  let white = 0;
  cloth.forEach((r, i) => {
    white += power[i] * cmf[1][i];
    for (let c = 0; c < 3; c++) out[c] += power[i] * cmf[c][i] * r;
  });
  return out.map((x) => x / white);
}

const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
export function lab(xyz, white) {
  const [x, y, z] = xyz.map((v, i) => f(v / white[i]));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** CIEDE2000: how different two colours look. About 1 is the least most people can see. */
export function difference([L1, a1, b1], [L2, a2, b2]) {
  const rad = Math.PI / 180, pull = (c) => Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7));
  const G = 0.5 * (1 - pull((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2));
  const x1 = a1 * (1 + G), x2 = a2 * (1 + G), C1 = Math.hypot(x1, b1), C2 = Math.hypot(x2, b2);
  const angle = (b, a) => (a || b ? (Math.atan2(b, a) / rad + 360) % 360 : 0), h1 = angle(b1, x1), h2 = angle(b2, x2);
  let turn = C1 * C2 === 0 ? 0 : h2 - h1;
  if (turn > 180) turn -= 360;
  if (turn < -180) turn += 360;
  const dL = L2 - L1, dC = C2 - C1, dH = 2 * Math.sqrt(C1 * C2) * Math.sin((turn / 2) * rad);
  const L = (L1 + L2) / 2, C = (C1 + C2) / 2;
  let h = h1 + h2;
  if (C1 * C2 !== 0) h = Math.abs(h1 - h2) <= 180 ? h / 2 : h < 360 ? (h + 360) / 2 : (h - 360) / 2;
  const T = 1 - 0.17 * Math.cos((h - 30) * rad) + 0.24 * Math.cos(2 * h * rad) + 0.32 * Math.cos((3 * h + 6) * rad) - 0.2 * Math.cos((4 * h - 63) * rad);
  const SL = 1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2), SC = 1 + 0.045 * C, SH = 1 + 0.015 * C * T;
  const RT = -2 * pull(C) * Math.sin(60 * Math.exp(-(((h - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

const times = (a, b) => a.map((row) => b[0].map((_, j) => row.reduce((s, x, k) => s + x * b[k][j], 0)));
export const apply = (m, v) => m.map((row) => row.reduce((s, x, i) => s + x * v[i], 0));
const CONES = [[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]];
const BACK = [[0.9869929, -0.1470543, 0.1599627], [0.4323053, 0.5183603, 0.0492912], [-0.0085287, 0.0400428, 0.9684867]];
const SCREEN = [[3.2404542, -1.5371385, -0.4985314], [-0.969266, 1.8760108, 0.041556], [0.0556434, -0.2040259, 1.0572252]];
const PAPER = [0.95047, 1, 1.08883];

/** Eyes get used to a lamp, but not all the way. This turns what a lamp shows into what to put on a screen. */
export function toScreen(white, used = 0.88) {
  const from = apply(CONES, white), to = apply(CONES, PAPER);
  const gain = from.map((x, i) => [0, 1, 2].map((j) => (i === j ? (to[i] / x) ** used : 0)));
  return times(SCREEN, times(BACK, times(gain, CONES)));
}
export const gamma = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
