import { createStudio, sampleTile, displayPixels, newStats } from './studio.js';

async function digest(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
}

self.onmessage = async ({ data }) => {
  try {
    const results = [];
    for (const acceleration of ['sah', 'median', 'brute']) {
      const started = performance.now();
      const scene = createStudio({
        ...data,
        width: 32,
        height: 24,
        samples: 2,
        bounces: Math.min(data.bounces, 5),
        mode: 'beauty',
        acceleration,
      });
      const linear = new Float64Array(32 * 24 * 3),
        stats = newStats();
      for (let sample = 0; sample < 2; sample++) {
        const tile = sampleTile(scene, 0, 24, sample);
        for (let i = 0; i < linear.length; i++) linear[i] += tile.linear[i];
        for (const key of Object.keys(stats)) stats[key] += tile.stats[key];
      }
      const milliseconds = performance.now() - started;
      const pixels = displayPixels(linear, 2, scene.config.exposure);
      const result = {
        config: scene.config,
        stats: { ...stats, milliseconds, buildMs: scene.buildMs },
        linear_sha256: await digest(linear.buffer),
        rgba_sha256: await digest(pixels.buffer),
      };
      results.push(result);
      self.postMessage({ type: 'result', result });
    }
    self.postMessage({
      type: 'complete',
      results,
      equal: results.every(
        (result) =>
          result.linear_sha256 === results[0].linear_sha256 &&
          result.rgba_sha256 === results[0].rgba_sha256,
      ),
    });
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message });
  }
};
