const $ = (id) => document.getElementById(id);
const { light, size, cloths } = DATA, { width: W, height: H } = size;
const LAMPS = Object.fromEntries(light.lamps.map((l) => [l.id, l]));
const NAMES = { grey: 'Grey', rose: 'Rose', blue: 'Blue', mustard: 'Mustard' };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const picture = async (data) => {
  const image = new Image();
  image.src = `data:image/webp;base64,${data}`;
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }), pen = canvas.getContext('2d', { willReadFrequently: true });
  pen.drawImage(image, 0, 0);
  const all = pen.getImageData(0, 0, W, H).data, grey = new Uint8Array(W * H);
  for (let i = 0; i < grey.length; i++) grey[i] = all[4 * i];
  return grey;
};
const [which, ...bands] = await Promise.all([DATA.which, ...DATA.bands].map(picture));
const unpack = Float32Array.from({ length: 256 }, (_, v) => size.top * (v / 255) ** 2);
const curve = Uint8ClampedArray.from({ length: 4097 }, (_, i) => Math.round(255 * gamma(i / 4096)));

/** Put a lamp on: every pixel is fifteen numbers times fifteen weights. */
const BRIGHT = 1.02;
function develop(canvas, lamp) {
  const w = weights(light, LAMPS[lamp].power), m = toScreen(totals(w));
  const mix = m.map((row) => Float32Array.from({ length: 15 }, (_, k) => BRIGHT * (row[0] * w[0][k] + row[1] * w[1][k] + row[2] * w[2][k])));
  const sums = [new Float32Array(W * H), new Float32Array(W * H), new Float32Array(W * H)];
  bands.forEach((band, k) => {
    const looks = mix.map((row) => unpack.map((v) => v * row[k]));
    for (let c = 0; c < 3; c++) {
      const sum = sums[c], look = looks[c];
      for (let i = 0; i < sum.length; i++) sum[i] += look[band[i]];
    }
  });
  canvas.width = W;
  canvas.height = H;
  const pen = canvas.getContext('2d'), out = pen.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    for (let c = 0; c < 3; c++) out.data[4 * i + c] = curve[Math.max(0, Math.min(4096, (sums[c][i] * 4096) | 0))];
    out.data[4 * i + 3] = 255;
  }
  pen.putImageData(out, 0, 0);
}
develop($('night'), 'bulb');
develop($('day'), 'day');

// ---- pairing ----
const middles = cloths.map((_, s) => {
  let x = 0, y = 0, n = 0, left = W, right = 0, top = H, low = 0;
  for (let i = 0; i < which.length; i++) if (Math.round(which[i] / 15) === s + 1) {
    const px = i % W, py = (i / W) | 0;
    x += px; y += py; n++;
    left = Math.min(left, px); right = Math.max(right, px); top = Math.min(top, py); low = Math.max(low, py);
  }
  return { x: x / n, y: y / n, left, right, top, low };
});
let pairs = [], held = null, open = false;
const colour = (s) => NAMES[light.socks[cloths[s]].name].toLowerCase();
const partner = (s) => pairs.find((p) => p.includes(s));

$('press').innerHTML = middles.map((m, s) => `<button data-sock="${s}" style="left:${(100 * m.left) / W}%;top:${(100 * m.top) / H}%;width:${(100 * (m.right - m.left)) / W}%;height:${(100 * (m.low - m.top)) / H}%" aria-label="Sock ${s + 1}, ${colour(s)} by lamplight"></button>`).join('');

function threads() {
  const mark = (s) => `<circle cx="${middles[s].x}" cy="${middles[s].y}" r="17" fill="none" stroke="#fff" stroke-width="6"/><circle cx="${middles[s].x}" cy="${middles[s].y}" r="17" fill="none" stroke="#2e1224" stroke-width="2.5"/>`;
  $('threads').innerHTML = pairs.map(([a, b]) => {
    const p = middles[a], q = middles[b], good = cloths[a] === cloths[b], dx = q.x - p.x, dy = q.y - p.y, far = Math.hypot(dx, dy);
    const bend = Math.min(60, far * 0.16), cx = (p.x + q.x) / 2 - (dy / far) * bend, cy = (p.y + q.y) / 2 + (dx / far) * bend;
    const line = `M${p.x} ${p.y}Q${cx} ${cy} ${q.x} ${q.y}`, mx = (p.x + q.x) / 4 + cx / 2, my = (p.y + q.y) / 4 + cy / 2;
    return `<path d="${line}" fill="none" stroke="#2e1224" stroke-width="9" stroke-linecap="round" opacity=".5"/><path d="${line}" fill="none" stroke="${open && !good ? '#ff3b4e' : '#fff'}" stroke-width="5" stroke-linecap="round" stroke-dasharray="15 9"/>` +
      (open ? `<circle cx="${mx}" cy="${my}" r="21" fill="${good ? '#68872c' : '#e0213a'}" stroke="#fff" stroke-width="4"/><path d="${good ? `M${mx - 9} ${my}l6 7l12-14` : `M${mx - 7} ${my - 7}l14 14m0-14l-14 14`}" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` : '');
  }).join('') + (held === null ? '' : mark(held));
}
function tell() {
  const left = 8 - pairs.length, wrong = pairs.filter(([a, b]) => cloths[a] !== cloths[b]).length;
  $('say').textContent = open
    ? !pairs.length ? 'Now look again. Four of those colours were really eight.'
      : wrong ? `${wrong} odd ${wrong === 1 ? 'pair' : 'pairs'} out of ${pairs.length}. By lamplight nobody could have told them apart.`
      : `All ${pairs.length} match. That was luck: by lamplight they look the same.`
    : held !== null ? 'Now press the one that goes with it.'
      : left ? `${left} ${left === 1 ? 'pair' : 'pairs'} to go.` : 'All paired up. Sure about that?';
  $('curtains').textContent = open ? 'Close the curtains' : 'Open the curtains';
  $('rest').textContent = open ? 'Start again' : 'Pair the rest for me';
  $('rest').hidden = !open && !left;
  $('lamps').hidden = !open;
}
const look = () => { threads(); tell(); };

$('press').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || open) return;
  const s = +b.dataset.sock, old = partner(s);
  if (old) { pairs = pairs.filter((p) => p !== old); held = null; }
  else if (held === s) held = null;
  else if (held === null) held = s;
  else { pairs.push([held, s]); held = null; }
  look();
});
$('rest').addEventListener('click', () => {
  if (open) { pairs = []; held = null; draw(false); return; }
  held = null;
  // Fair to the lamp: go only by what it shows, first come first served.
  const free = cloths.map((_, s) => s).filter((s) => !partner(s));
  while (free.length) {
    const a = free.shift(), i = free.findIndex((b) => light.socks[cloths[b]].name === light.socks[cloths[a]].name);
    if (i < 0) free.length && pairs.push([a, free.shift()]);
    else pairs.push([a, free.splice(i, 1)[0]]);
  }
  look();
});
function draw(on) {
  open = on;
  $('sheet').classList.toggle('light', on);
  if (on) choose('day');
  look();
}
$('curtains').addEventListener('click', () => { held = null; draw(!open); });

// ---- lamps ----
let lamp = 'day', kind = 'grey';
const [flatWhite] = [Array(60).fill(1)];
const cloth = (name, twin) => light.socks.find((s) => s.name === name && s.twin === twin).r;
const under = (id, r) => seen(light, LAMPS[id].power, r), white = (id) => under(id, flatWhite);
const gapOf = (id, name) => difference(lab(under(id, cloth(name, 'a')), white(id)), lab(under(id, cloth(name, 'b')), white(id)));
const css = (id, r) => `rgb(${apply(toScreen(white(id)), under(id, r)).map((x) => Math.round(255 * gamma(x))).join(' ')})`;

function choose(id) {
  lamp = id;
  if (open) develop($('day'), id);
  for (const box of ['lamps', 'lamps2'])
    $(box).innerHTML = light.lamps.map((l) => `<button data-lamp="${l.id}" aria-pressed="${l.id === lamp}">${l.name}</button>`).join('');
  curves();
}
const X = (i) => 10 + (i / 59) * 520, rainbow = (nm) => {
  const i = Math.round((nm - 400) / 5), xyz = [0, 1, 2].map((c) => light.cmf[c][Math.min(59, i)]);
  return `rgb(${apply(toScreen([1, 1, 1], 0), xyz).map((v) => Math.round(255 * gamma(Math.max(0, v) * 0.62 + 0.06))).join(' ')})`;
};
function curves() {
  const a = cloth(kind, 'a'), b = cloth(kind, 'b'), top = Math.max(...a, ...b) * 1.08;
  const path = (r) => r.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${(210 - (v / top) * 195).toFixed(1)}`).join('');
  const strip = Array.from({ length: 60 }, (_, i) => `<rect x="${X(i) - 4.6}" y="214" width="9.6" height="12" fill="${rainbow(400 + 5 * i)}"/>`).join('');
  const names = '<text x="10" y="246">Violet</text><text x="270" y="246" text-anchor="middle">Green</text><text x="530" y="246" text-anchor="end">Red</text>';
  $('cloth').innerHTML = `${strip}${names}<path d="${path(a)}" fill="none" stroke="${css('day', a)}" stroke-width="8" stroke-linejoin="round"/><path d="${path(b)}" fill="none" stroke="${css('day', b)}" stroke-width="8" stroke-linejoin="round" stroke-dasharray="16 7"/>`;
  $('cloth').setAttribute('aria-label', `Two different curves, one for each ${NAMES[kind].toLowerCase()} sock, crossing each other several times`);
  const power = LAMPS[lamp].power;
  $('spectrum').innerHTML = `${power.map((v, i) => `<rect x="${X(i) - 4.6}" y="${210 - v * 195}" width="9.6" height="${v * 195}" fill="${rainbow(400 + 5 * i)}"/>`).join('')}${strip}${names}`;
  $('spectrum').setAttribute('aria-label', `The colours of light in: ${LAMPS[lamp].name}`);
  $('lampname').textContent = `What’s in the light: ${LAMPS[lamp].name.toLowerCase()}`;
  $('swatches').innerHTML = `<i style="background:${css(lamp, a)}"></i><i style="background:${css(lamp, b)}"></i>`;
  const gap = gapOf(lamp, kind);
  $('gap').textContent = gap < 0.5 ? 'Side by side, there’s no telling them apart.' : `Side by side they’re ${gap.toFixed(1)} apart. Around 1 is the least most people can see.`;
  $('kinds').innerHTML = Object.entries(NAMES).map(([id, name]) => `<button data-kind="${id}" aria-pressed="${id === kind}">${name}</button>`).join('');
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-lamp],[data-kind]');
  if (!b) return;
  const box = b.parentElement.id;
  if (b.dataset.lamp) { choose(b.dataset.lamp); document.querySelector(`#${box} [data-lamp=${lamp}]`).focus(); }
  else { kind = b.dataset.kind; curves(); document.querySelector(`[data-kind=${kind}]`).focus(); }
});

$('table').innerHTML = `<table><thead><tr><th scope="col">Light</th>${Object.values(NAMES).map((n) => `<th scope="col">${n}</th>`).join('')}</tr></thead><tbody>${light.lamps.map((l) => `<tr><th scope="row">${l.name}</th>${Object.keys(NAMES).map((k) => {
  const g = gapOf(l.id, k);
  return `<td class="${g < 1 ? 'no' : ''}"><i style="width:${(g * 7).toFixed(0)}px"></i>${g < 0.05 ? '0' : g.toFixed(1)}</td>`;
}).join('')}</tr>`).join('')}</tbody></table>`;
choose('day');
look();
document.body.dataset.ready = 'yes';
if (!calm) $('sheet').style.willChange = 'opacity';
