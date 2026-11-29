import { createStudio, sampleTile, displayPixels, newStats } from './studio.js';

self.onmessage = ({ data }) => {
  try {
    const started = performance.now(),
      scene = createStudio(data),
      totals = newStats();
    const accumulation = new Float64Array(scene.config.width * scene.config.height * 3);
    let row = 0,
      sample = 0;
    self.postMessage({
      type: 'scene',
      triangles: scene.shapes.filter((shape) => shape.kind === 'triangle').length,
      spheres: scene.shapes.filter((shape) => shape.kind === 'sphere').length,
      buildMs: scene.buildMs,
      tree: scene.treeMetrics,
    });
    function next() {
      try {
        const count = Math.min(12, scene.config.height - row);
        const tile = sampleTile(scene, row, count, sample),
          offset = row * scene.config.width * 3;
        for (let i = 0; i < tile.linear.length; i++) accumulation[offset + i] += tile.linear[i];
        for (const key of Object.keys(totals)) totals[key] += tile.stats[key];
        const pixels = displayPixels(
          accumulation.subarray(offset, offset + tile.linear.length),
          sample + 1,
          scene.config.exposure,
          scene.config.mode,
        );
        self.postMessage(
          {
            type: 'tile',
            row,
            count,
            sample,
            width: scene.config.width,
            pixels: pixels.buffer,
            progress:
              (sample * scene.config.height + row + count) /
              (scene.config.samples * scene.config.height),
          },
          [pixels.buffer],
        );
        row += count;
        if (row === scene.config.height) {
          row = 0;
          sample++;
          self.postMessage({
            type: 'pass',
            samples: sample,
            milliseconds: performance.now() - started,
          });
        }
        if (sample === scene.config.samples)
          self.postMessage(
            {
              type: 'complete',
              config: scene.config,
              stats: {
                ...totals,
                milliseconds: performance.now() - started,
                buildMs: scene.buildMs,
                primitives: scene.shapes.length,
                ...scene.treeMetrics,
              },
              linear: accumulation.buffer,
            },
            [accumulation.buffer],
          );
        else setTimeout(next, 0);
      } catch (error) {
        self.postMessage({ type: 'error', message: error.message });
      }
    }
    next();
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message });
  }
};
