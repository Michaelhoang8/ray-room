import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createStudio, sampleTile, displayPixels, newStats, SCENES } from '../studio.js';

export function render(config) {
  const started = performance.now(),
    scene = createStudio(config),
    stats = newStats();
  const linear = new Float64Array(scene.config.width * scene.config.height * 3);
  for (let sample = 0; sample < scene.config.samples; sample++) {
    const tile = sampleTile(scene, 0, scene.config.height, sample);
    for (let i = 0; i < linear.length; i++) linear[i] += tile.linear[i];
    for (const key of Object.keys(stats)) stats[key] += tile.stats[key];
  }
  const pixels = displayPixels(
    linear,
    scene.config.samples,
    scene.config.exposure,
    scene.config.mode,
  );
  return {
    config: scene.config,
    linear,
    pixels,
    stats: {
      ...stats,
      milliseconds: performance.now() - started,
      buildMs: scene.buildMs,
      primitives: scene.shapes.length,
      ...scene.treeMetrics,
    },
  };
}

export function ppm(path, pixels, width, height) {
  const bytes = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++)
    for (let c = 0; c < 3; c++) bytes[i * 3 + c] = pixels[i * 4 + c];
  writeFileSync(path, Buffer.concat([Buffer.from(`P6\n${width} ${height}\n255\n`), bytes]));
}

if (process.argv.includes('--thumbnails')) {
  mkdirSync('runtime', { recursive: true });
  for (const scene of SCENES) {
    const result = render({
      scene: scene.id,
      width: 240,
      height: 180,
      samples: 32,
      elevation: scene.id === 'field' ? 30 : 16,
    });
    ppm(join('runtime', scene.id + '.ppm'), result.pixels, 240, 180);
    console.log(scene.id, result.stats);
  }
}
