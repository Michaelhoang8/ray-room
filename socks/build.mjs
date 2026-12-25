// Pack the page into one file that opens anywhere: node socks/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const at = (name) => new URL(name, import.meta.url);
const text = (name) => readFileSync(at(name), 'utf8').replaceAll('\r\n', '\n');
const base64 = (name) => readFileSync(at(name)).toString('base64');
const socks = text('scene.txt').trim().split('\n').slice(10).map((line) => line.split(' ').map(Number));

let page = text('page/source.html');
for (const [key, value] of Object.entries({
  '@@SHOW@@': base64('page/Paytone.woff2'),
  '@@TEXT@@': base64('page/RedHat.woff2'),
  '@@DATA@@': JSON.stringify({
    light: JSON.parse(text('light.json')),
    size: JSON.parse(text('page/size.json')),
    cloths: socks.map((sock) => sock[4]),
    bands: Array.from({ length: 15 }, (_, k) => base64(`page/bands/${String(k).padStart(2, '0')}.webp`)),
    which: base64('page/which.webp'),
  }),
  '@@CODE@@': (text('light.js') + text('page/page.js')).replace(/^export /gm, ''),
}))
  page = page.replace(key, () => value);
writeFileSync(at('index.html'), page);
