import assert from 'node:assert/strict';
import test from 'node:test';

import { ensureDatabaseOnce } from '../src/db-init.js';
import { parsePlaybackCursor } from '../src/playback-cursor.js';
import {
  inferVideoDimensions,
  inferVideoOrientation,
  normalizeVideoOrientationFilter,
} from '../src/video-orientation.js';
import { normalizeCollectionCandidates } from '../src/collection-candidates.js';

test('playback cursor primitives preserve deterministic order', () => {
  assert.deepEqual(parsePlaybackCursor('1.42.7'), {
    phase: 1,
    shuffleKey: 42,
    videoId: 7,
  });
});

test('orientation inference uses the final dimensions in a media URL', () => {
  assert.deepEqual(inferVideoDimensions('https://cdn.example/640x360/720x1280/video.mp4'), {
    width: 720,
    height: 1280,
  });
  assert.equal(inferVideoOrientation('https://cdn.example/640x360/720x1280/video.mp4'), 'vertical');
  assert.equal(inferVideoOrientation('https://cdn.example/1280x720/video.mp4'), 'horizontal');
  assert.equal(inferVideoOrientation('https://cdn.example/500x500/video.mp4'), 'horizontal');
  assert.equal(inferVideoOrientation('not a url'), 'horizontal');
  assert.equal(normalizeVideoOrientationFilter('vertical'), 'vertical');
  assert.equal(normalizeVideoOrientationFilter('horizontal'), 'horizontal');
  assert.equal(normalizeVideoOrientationFilter(' Vertical '), 'vertical');
  assert.equal(normalizeVideoOrientationFilter('HORIZONTAL'), 'horizontal');
  assert.equal(normalizeVideoOrientationFilter('square'), 'both');
  assert.equal(normalizeVideoOrientationFilter(null), 'both');
});

test('collection accepts low-resolution URLs and classifies only by orientation', () => {
  const items = normalizeCollectionCandidates([
    'https://cdn.example/video/360x640/low-portrait.mp4',
    'https://cdn.example/video/640x360/low-landscape.mp4',
    'https://cdn.example/video/1920x1080/high-landscape.mp4'
  ], 'cdn.example');

  assert.deepEqual(items.map((item) => item.orientation), [
    'vertical', 'horizontal', 'horizontal'
  ]);
  assert.equal(items.length, 3);
});

test('database initialization coalesces callers and retries after failure', async () => {
  const db = {};
  let runs = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const initializer = async () => {
    runs += 1;
    await gate;
    return 'ready';
  };
  const first = ensureDatabaseOnce(db, 'integration-key', initializer);
  const second = ensureDatabaseOnce(db, 'integration-key', initializer);
  release();
  assert.equal(await first, 'ready');
  assert.equal(await second, 'ready');
  assert.equal(runs, 1);

  const retryDb = {};
  let attempts = 0;
  await assert.rejects(ensureDatabaseOnce(retryDb, 'retry-key', async () => {
    attempts += 1;
    throw new Error('temporary failure');
  }));
  const recovered = await ensureDatabaseOnce(retryDb, 'retry-key', async () => {
    attempts += 1;
    return 'recovered';
  });
  assert.equal(recovered, 'recovered');
  assert.equal(attempts, 2);
});
