// Lay sixteen socks on a sheet: node socks/scene.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const at = (name) => new URL(name, import.meta.url);
const { socks, bands } = JSON.parse(readFileSync(at('light.json'), 'utf8'));
const mean = (r) => Array.from({ length: bands }, (_, b) => (r[4 * b] + r[4 * b + 1] + r[4 * b + 2] + r[4 * b + 3]) / 4);
let s = 11;
const roll = () => (s = (s * 48271) % 2147483647) / 2147483647;

const cloths = [...Array(16).keys()].map((i) => i >> 1);
for (let i = 15; i > 0; i--) {
  const j = Math.floor(roll() * (i + 1));
  [cloths[i], cloths[j]] = [cloths[j], cloths[i]];
}
const lines = [`${socks.length + 1} 16`];
for (const { r } of socks) lines.push(mean(r).map((x) => x.toFixed(5)).join(' '));
lines.push(Array(bands).fill('0.82').join(' '));
cloths.forEach((cloth, i) => {
  const x = ((i % 4) - 1.5) * 1.5 + (roll() - 0.5) * 0.08, z = (Math.floor(i / 4) - 1.5) * 1.16 + (roll() - 0.5) * 0.06;
  // The leg and foot stick out to one side, so shift each sock to put its middle in its place.
  const turn = (roll() < 0.5 ? 1 : -1) * (0.95 + roll() * 0.6), side = roll() < 0.5 ? -1 : 1;
  const mx = 0.08 * side, mz = -0.05, c = Math.cos(turn), d = Math.sin(turn);
  lines.push([(x - mx * c - mz * d).toFixed(3), (z + mx * d - mz * c).toFixed(3), turn.toFixed(3), side, cloth].join(' '));
});
writeFileSync(at('scene.txt'), `${lines.join('\n')}\n`);
