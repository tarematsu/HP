import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app = readFileSync(new URL('../public/app-resilient.js', import.meta.url), 'utf8');

test('next video head is preloaded with a memory cap', () => {
  // Preload is capped to a few seconds of head buffer (scaled by
  // device memory) instead of holding a second full file, and it
  // starts after a short delay so quick swipes do not spin up a
  // throwaway download.
  assert.match(app, /findPlayable\(1 - state\.activeSlot, nextIndex, true\)/);
  assert.match(app, /PRELOAD_BUFFER_SECONDS/);
  assert.match(app, /navigator\?\.deviceMemory/);
  assert.match(app, /PRELOAD_DELAY_MS = 1200/);
  assert.match(app, /enforcePreloadCap/);
  assert.match(app, /HAVE_FUTURE_DATA/);
});

test('memory pressure sheds the offscreen buffer', () => {
  assert.match(app, /videoscraper:memory-pressure/);
  assert.match(app, /MEMORY_PRESSURE_EVENT_NAME/);
});

test('feed items keep only id and mediaUrl', () => {
  assert.match(app, /matches\.push\(\{ id, mediaUrl: item\.mediaUrl \}\)/);
});

test('swipe reuses the preloaded buffer instead of reloading', () => {
  assert.match(app, /const reuse = state\.slotIndexes\[slot\] === normalizedIndex/);
  assert.match(app, /if \(!reuse\) resetSlot\(slot\);/);
  assert.match(app, /video\.getAttribute\('src'\) !== url/);
});

test('incoming video starts playing before it slides in', () => {
  const play = app.indexOf('startVideo(incoming)');
  const slide = app.indexOf("incoming.classList.add('is-moving')");
  assert.ok(play > 0 && slide > play);
  // No loader flash for an already-preloaded next video.
  assert.match(app, /setTimeout\(\(\) => setLoading\(true\), 250\)/);
});

test('feed loads in one 2000-row page per category', () => {
  assert.match(app, /const FEED_PAGE_SIZE = 2000;/);
});
