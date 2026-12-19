import assert from 'node:assert/strict';
import test from 'node:test';

import {
  gestureAxes,
  isLandscapeLayout,
  seekGestureDeltaSeconds
} from '../public/gesture-layout.js';
import { videoSessionKey } from '../public/playback-gestures.js';

function seekDelta(deltaX, viewportWidth, duration) {
  return seekGestureDeltaSeconds(deltaX, 0, viewportWidth, 1, duration, false);
}

test('horizontal seek distance maps proportionally to playback time', () => {
  assert.equal(seekDelta(180, 360, 60), 30);
  assert.equal(seekDelta(-90, 360, 60), -15);
  assert.equal(seekDelta(360, 360, 600), 120);
  assert.equal(seekDelta(0, 360, 60), 0);
});

test('short videos use their duration as the full-width seek range', () => {
  assert.equal(seekDelta(160, 320, 20), 10);
});

test('screen orientation overrides stale WebView viewport dimensions', () => {
  assert.equal(isLandscapeLayout(390, 844, 'landscape-primary'), true);
  assert.equal(isLandscapeLayout(844, 390, 'portrait-primary'), false);
});

test('viewport dimensions remain the fallback when orientation metadata is unavailable', () => {
  assert.equal(isLandscapeLayout(844, 390, ''), true);
  assert.equal(isLandscapeLayout(390, 844, ''), false);
});

test('landscape controls use horizontal navigation and vertical seeking', () => {
  assert.deepEqual(gestureAxes(isLandscapeLayout(390, 844, 'landscape-primary')), {
    nextAxis: 'x',
    seekAxis: 'y'
  });
});

test('session key includes origin, path, and query', () => {
  assert.equal(
    videoSessionKey('https://media.example.test/path/720x1280/a.mp4?tag=12'),
    'https://media.example.test/path/720x1280/a.mp4?tag=12'
  );
});

test('NG retry classification queues transient failures only', async () => {
  const { isRetryableBlockError, queuePendingBlock, pendingBlocks } =
    await import('../public/playback-gestures.js');
  assert.equal(isRetryableBlockError({ status: 503, retryable: true }), true);
  assert.equal(isRetryableBlockError({ status: 500 }), true);
  assert.equal(isRetryableBlockError(new Error('network')), true);
  assert.equal(isRetryableBlockError({ status: 401 }), false);
  assert.equal(isRetryableBlockError({ status: 404 }), false);

  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value)
  };
  try {
    queuePendingBlock('https://video.twimg.com/a.mp4');
    queuePendingBlock('https://video.twimg.com/a.mp4');
    queuePendingBlock('https://video.twimg.com/b.mp4');
    assert.deepEqual(pendingBlocks(), [
      'https://video.twimg.com/a.mp4',
      'https://video.twimg.com/b.mp4'
    ]);
  } finally {
    delete globalThis.localStorage;
  }
});

test('NG tap advances immediately and registers in the background', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(
    new URL('../public/playback-gestures.js', import.meta.url), 'utf8'
  );
  const click = source.slice(source.indexOf("blockButton.addEventListener('click'"));
  // Local queue + advance happen synchronously in the tap; the
  // server registration is a background flush, never awaited first.
  assert.ok(click.indexOf('queuePendingBlock(mediaUrl)') < click.indexOf('advanceVideo()'));
  assert.ok(click.indexOf('advanceVideo()') < click.indexOf('void flushPendingBlocks()'));
  assert.doesNotMatch(click, /await blockMedia/);
  assert.match(source, /keepalive: true/);
  assert.match(source, /mediaUrls/);
});
