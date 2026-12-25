import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { difference, lab, seen, toScreen, totals, weights } from './light.js';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const light = JSON.parse(read('light.json')), size = JSON.parse(read('page/size.json'));
const lamp = (id) => light.lamps.find((l) => l.id === id).power;
const names = ['grey', 'rose', 'blue', 'mustard'];
const near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const gap = (id, name) => {
  const white = seen(light, lamp(id), Array(60).fill(1));
  const [a, b] = light.socks.filter((s) => s.name === name).map((s) => lab(seen(light, lamp(id), s.r), white));
  return difference(a, b);
};

test('colour difference matches the published test pairs', () => {
  // From Sharma, Wu and Dalal (2005), chosen because they catch the usual mistakes.
  for (const [a, b, answer] of [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1],
    [[50, 0, 0], [50, -1, 2], 2.3669],
    [[50, 2.49, -0.001], [50, -2.49, 0.0011], 7.2195],
    [[50, -0.001, 2.49], [50, 0.0009, -2.49], 4.8045],
    [[50, 2.5, 0], [73, 25, -18], 27.1492],
    [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
    [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373],
    [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
  ]) {
    near(difference(a, b), answer, 5e-5);
    near(difference(b, a), answer, 5e-5);
  }
});

test('every lamp and pair matches a separate program', () => {
  // Worked out with the Colour library for Python, from the same numbers.
  const answers = {
    bulb: [0.0303, 0.0383, 0.0385, 0.0175], day: [14.2235, 11.7543, 10.7935, 9.2669], tube: [7.2461, 8.4437, 9.0765, 4.7963],
    tri: [4.3094, 7.9043, 7.4136, 3.2598], led: [7.8857, 7.4742, 7.137, 5.4394], street: [6.3641, 12.3983, 8.8453, 4.3963],
  };
  for (const [id, row] of Object.entries(answers)) names.forEach((name, i) => near(gap(id, name), row[i], 0.002));
});

test('the look-alikes match under the old bulb and clearly differ in daylight', () => {
  for (const name of names) {
    assert.ok(gap('bulb', name) < 0.1);
    assert.ok(gap('day', name) > 8);
  }
  for (const { r } of light.socks) assert.ok(r.every((x) => x > 0 && x < 1));
});

test('fifteen bands lose hardly anything against sixty', () => {
  for (const { id, power } of light.lamps) {
    const w = weights(light, power), white = totals(w);
    for (const { r } of light.socks) {
      const bands = Array.from({ length: 15 }, (_, k) => (r[4 * k] + r[4 * k + 1] + r[4 * k + 2] + r[4 * k + 3]) / 4);
      const short = w.map((row) => row.reduce((s, x, k) => s + x * bands[k], 0));
      assert.ok(difference(lab(short, white), lab(seen(light, power, r), white)) < 1.2, id);
    }
  }
});

test('in the finished picture the twins still look alike by the bulb', () => {
  const cloths = read('scene.txt').trim().split('\n').slice(10).map((line) => +line.split(' ')[4]);
  const colour = (id, s) => {
    const w = weights(light, lamp(id)), xyz = w.map((row) => row.reduce((a, x, k) => a + x * size.means[s][k], 0));
    // Socks lie at different distances from the window, so compare the colour and not the brightness.
    const [, a, b] = lab(xyz.map((v) => (v * 0.2) / xyz[1]), totals(w));
    return [a, b];
  };
  const apart = (id, s, t) => { const p = colour(id, s), q = colour(id, t); return Math.hypot(p[0] - q[0], p[1] - q[1]); };
  for (let s = 0; s < 16; s++) for (let t = 0; t < s; t++) {
    if (cloths[s] >> 1 !== cloths[t] >> 1) continue;
    assert.ok(apart('bulb', s, t) < 3, `${s} ${t} by the bulb: ${apart('bulb', s, t)}`);
    if (cloths[s] !== cloths[t]) assert.ok(apart('day', s, t) > 5, `${s} ${t} by day: ${apart('day', s, t)}`);
  }
});

test('white paper comes out white once your eyes are fully used to a lamp', () => {
  const white = totals(weights(light, lamp('bulb')));
  for (const channel of toScreen(white, 1).map((row) => row.reduce((s, x, i) => s + x * white[i], 0))) near(channel, 1, 0.001);
});

test('the committed page is current', async () => {
  const before = read('index.html');
  await import('./build.mjs');
  assert.equal(read('index.html'), before);
});
