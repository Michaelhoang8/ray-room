import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { render } from '../scripts/render.mjs';

// Exercise the real worker module with a small transport shim, without a browser UI.
// Browser lifecycle and download behavior have separate CI coverage.
function browserWorker() {
  const moduleURL = new URL('../worker.js', import.meta.url).href;
  return new Worker(
    `
    const { parentPort } = require('node:worker_threads');
    globalThis.self = { postMessage: (value, transfer) => parentPort.postMessage(value, transfer) };
    import(${JSON.stringify(moduleURL)}).then(() => {
      parentPort.on('message', data => self.onmessage({ data }));
      parentPort.postMessage({ type: 'ready' });
    });
  `,
    { eval: true },
  );
}

function runWorker(worker, config, onMessage) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Worker timeout')), 15000);
    worker.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    worker.on('message', (data) => {
      try {
        if (data.type === 'ready') worker.postMessage(config);
        else {
          onMessage(data);
          if (['complete', 'error'].includes(data.type)) {
            clearTimeout(timer);
            resolve(data);
          }
        }
      } catch (error) {
        clearTimeout(timer);
        reject(error);
      }
    });
  });
}

test('real worker transfers progressive tiles and a complete reproducible linear frame', async () => {
  const config = { scene: 'stack', width: 24, height: 24, samples: 3 };
  const worker = browserWorker(),
    frame = new Uint8ClampedArray(24 * 24 * 4),
    passes = [];
  let previousProgress = 0,
    tiles = 0,
    sceneSeen = false;
  try {
    const complete = await runWorker(worker, config, (data) => {
      if (data.type === 'scene') sceneSeen = true;
      if (data.type === 'tile') {
        assert.ok(sceneSeen);
        assert.ok(data.progress > previousProgress && data.progress <= 1);
        previousProgress = data.progress;
        frame.set(new Uint8ClampedArray(data.pixels), data.row * 24 * 4);
        tiles++;
      }
      if (data.type === 'pass') passes.push(data.samples);
    });
    assert.equal(complete.type, 'complete');
    assert.equal(tiles, 6);
    assert.deepEqual(passes, [1, 2, 3]);
    assert.equal(previousProgress, 1);
    const reference = render(config);
    assert.deepEqual(frame, reference.pixels);
    assert.deepEqual(new Float64Array(complete.linear), reference.linear);
    assert.equal(complete.stats.primaryRays, 24 * 24 * 3);
  } finally {
    await worker.terminate();
  }
});

test('real worker rejects invalid configuration before emitting any image data', async () => {
  const worker = browserWorker(),
    messages = [];
  try {
    const result = await runWorker(worker, { samples: 0 }, (data) => messages.push(data.type));
    assert.equal(result.type, 'error');
    assert.match(result.message, /samples/);
    assert.deepEqual(messages, ['error']);
  } finally {
    await worker.terminate();
  }
});
