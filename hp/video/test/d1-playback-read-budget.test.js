import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const entryCoreSource = readFileSync(
  new URL('../src/entry-core.js', import.meta.url),
  'utf8'
);
const playerSource = readFileSync(
  new URL('../public/app-resilient.js', import.meta.url),
  'utf8'
);
const activePlaybackSource = readFileSync(
  new URL('../src/active-playback-feed.js', import.meta.url),
  'utf8'
);
const snapshotSource = readFileSync(
  new URL('../src/feed-snapshot.js', import.meta.url),
  'utf8'
);
const rowsSource = readFileSync(
  new URL('../src/active-playback-rows.js', import.meta.url),
  'utf8'
);

test('complete playback uses all active saved videos without a 2000-video cap', () => {
  assert.match(
    entryCoreSource,
    /intParam\(url\.searchParams\.get\('limit'\), 24, 1, 2000\)/
  );
  assert.match(entryCoreSource, /nextCursor: page\.nextCursor/);
  // env is threaded so the published R2 snapshot can serve the page
  // instead of the D1 fallback full scan.
  assert.match(entryCoreSource, /readAllActivePlaybackCursorPage\(env\.DB, options, env\)/);
  assert.doesNotMatch(entryCoreSource, /readSeededPlaybackCursorPage/);
  assert.doesNotMatch(entryCoreSource, /readOrientationPlaybackCursorPage/);
  assert.match(playerSource, /const FEED_PAGE_SIZE = 2000;/);
  assert.match(playerSource, /while \(cursor\)/);
  assert.match(activePlaybackSource, /const MAX_PAGE_SIZE = 2000;/);
  // The feed SQL lives once in active-playback-rows.js; the snapshot
  // refresh and the D1 fallback share the statement and its scan.
  assert.match(activePlaybackSource, /activePlaybackRowsStatement/);
  assert.match(snapshotSource, /activePlaybackRowsStatement\(env\.DB\)/);
  assert.doesNotMatch(activePlaybackSource, /FROM videos AS video/);
  assert.doesNotMatch(snapshotSource, /FROM videos AS video/);
  assert.match(rowsSource, /FROM videos AS video/);
  assert.match(rowsSource, /video\.status = 'active'/);
  assert.doesNotMatch(rowsSource, /ranking_entries/);
  assert.doesNotMatch(rowsSource, /PLAYBACK_FEED_LIMIT/);
  assert.doesNotMatch(rowsSource, /LIMIT \?/);
  assert.doesNotMatch(rowsSource, /OFFSET/);
});

test('R2 outage fallback snapshots D1 once and reuses the full active set across cursor pages', () => {
  assert.match(activePlaybackSource, /FALLBACK_CACHE_TTL_MS = 5 \* 60_000/);
  assert.match(activePlaybackSource, /d1-fallback-v1\.json/);
  assert.match(activePlaybackSource, /fallbackRowsCaches = new WeakMap\(\)/);
  assert.match(activePlaybackSource, /readSharedFallbackSnapshot\(\)/);
  assert.match(activePlaybackSource, /writeSharedFallbackSnapshot\(snapshot\)/);
  assert.match(activePlaybackSource, /readFallbackSnapshot\(db\)/);
  assert.match(activePlaybackSource, /fallbackRowsCaches\.delete\(db\)/);
});
