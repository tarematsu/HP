import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const entry = await read('../src/entry.js');
const entryCore = await read('../src/entry-core.js');
const compactedFeed = await read('../src/source-feed-compacted.js');
const playbackFeedSync = await read('../src/playback-feed-sync.js');
const feedSnapshot = await read('../src/feed-snapshot.js');
const activePlaybackRows = await read('../src/active-playback-rows.js');
const worker = await read('../src/worker.js');

test('authenticated status responses remain private behind the gateway boundary', () => {
  assert.match(entryCore, /if \(!authorized\(request, env\)\) return unauthorized\(\)/);
  assert.match(entry, /X-HomePanel-Internal-Service/);
  assert.doesNotMatch(entry, /migrationFreezeEnabled|protectPrivateStatusResponse|cache\.match\(|cache\.put\(/);
  assert.match(entryCore, /'cache-control', 'private, no-store'/);
  assert.doesNotMatch(entryCore, /STATUS_SHARED_CACHE_CONTROL/);
});

test('admin collect-all runs the active source set once with one feed finalization', () => {
  assert.match(entryCore, /runAllScheduledCollections\(env\)/);
  assert.doesNotMatch(entryCore, /for \(const path of ADMIN_COLLECTION_PATHS\)/);
  assert.match(entryCore, /finally\(\(\) => invalidateCaches\(env\)\)/);
  assert.match(worker, /deferFeedMaintenance: true/);
  assert.doesNotMatch(worker, /json\(await runAndRecord/);
});

test('compacted finalization refreshes an all-active R2 playback snapshot', () => {
  assert.match(compactedFeed, /refreshFeedSnapshot\(env, capturedAt\)/);
  assert.doesNotMatch(compactedFeed, /publishFeedSnapshot/);
  assert.match(feedSnapshot, /video\/active-playback\/v1\.json/);
  assert.match(feedSnapshot, /activePlaybackRowsStatement\(env\.DB\)/);
  assert.match(activePlaybackRows, /video\.status = 'active'/);
  assert.doesNotMatch(feedSnapshot, /ranking_entries|PLAYBACK_FEED_LIMIT/);
  assert.doesNotMatch(activePlaybackRows, /ranking_entries|PLAYBACK_FEED_LIMIT/);
});

test('playback feed rebuild uses one diff plan and supports DO-local state commits', () => {
  assert.match(playbackFeedSync, /planPlaybackFeedChanges\(desiredRows, currentRows\)/);
  assert.match(playbackFeedSync, /if \(options\.lock === false\)/);
  assert.doesNotMatch(playbackFeedSync, /last_seen_at/);
});
