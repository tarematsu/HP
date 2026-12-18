import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app = readFileSync(new URL('../public/app-resilient.js', import.meta.url), 'utf8');

test('next video is fully preloaded, not metadata-only', () => {
  assert.match(app, /findPlayable\(1 - state\.activeSlot, nextIndex\)/);
  assert.doesNotMatch(app, /preloadOnly \? 'metadata'/);
  assert.match(app, /HAVE_FUTURE_DATA/);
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
