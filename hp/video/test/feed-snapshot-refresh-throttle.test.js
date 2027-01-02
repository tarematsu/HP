import assert from 'node:assert/strict';
import test from 'node:test';

import { publishFeedSnapshot, refreshFeedSnapshot } from '../src/feed-snapshot.js';

test('v6 snapshot does not throttle the first v8 refresh', async () => {
  let dbQueries = 0;
  const puts = [];
  const env = {
    DB: { prepare() { return { async all() { dbQueries += 1; return { results: [] }; } }; } },
    DATA_BUCKET: {
      async head() {
        return {
          customMetadata: {
            generatedAt: '2026-12-17T16:00:00.000Z',
            rowCount: '123',
            schemaVersion: '6'
          }
        };
      },
      async put(key, body, options) { puts.push({ key, body, options }); }
    }
  };
  assert.equal(await refreshFeedSnapshot(env, '2026-12-17T16:03:00.000Z'), 0);
  assert.equal(dbQueries, 1);
  assert.ok(puts.some((put) => put.key === 'video/active-playback/v1.json'));
});

test('unchanged refresh updates the throttle marker so stale snapshot metadata cannot retrigger scans', async () => {
  const objects = new Map();
  const puts = [];
  const bucket = {
    async head(key) {
      const object = objects.get(key);
      return object ? { customMetadata: object.customMetadata } : null;
    },
    async put(key, body, options) {
      puts.push(key);
      objects.set(key, { body, customMetadata: options?.customMetadata || {} });
    }
  };
  let scans = 0;
  const makeDb = () => ({
    prepare() {
      return {
        async all() {
          scans += 1;
          return {
            results: [{
              id: 1,
              mediaUrl: 'https://cdn.example/video/1920x1080/1.mp4',
              firstSeenAt: '2026-12-16T00:00:00.000Z',
              classification: null
            }]
          };
        }
      };
    }
  });
  // Fresh DB object per call so only the R2 marker can throttle.
  const refresh = (at) => refreshFeedSnapshot({ DB: makeDb(), DATA_BUCKET: bucket }, at);

  assert.equal(await refresh('2026-12-17T16:00:00.000Z'), 1);
  assert.equal(scans, 1);
  const snapshotPuts = () => puts.filter((key) => key.endsWith('v1.json')).length;
  assert.equal(snapshotPuts(), 1);

  // Six minutes later the throttle expires and a scan runs, but content is
  // unchanged: the snapshot body is not rewritten, only the marker moves.
  assert.equal(await refresh('2026-12-17T16:06:00.000Z'), 1);
  assert.equal(scans, 2);
  assert.equal(snapshotPuts(), 1);
  assert.equal(
    objects.get('video/active-playback/v1.json').customMetadata.generatedAt,
    '2026-12-17T16:00:00.000Z'
  );
  assert.equal(
    objects.get('video/active-playback/v1.refresh.json').customMetadata.generatedAt,
    '2026-12-17T16:06:00.000Z'
  );

  // Two minutes after that scan the marker throttles, even though the
  // snapshot generatedAt is eight minutes old.
  assert.equal(await refresh('2026-12-17T16:08:00.000Z'), 1);
  assert.equal(scans, 2);
});

test('scan claim throttles a concurrent isolate before the scan finishes', async () => {
  const objects = new Map();
  const bucket = {
    async head(key) {
      const object = objects.get(key);
      return object ? { customMetadata: object.customMetadata } : null;
    },
    async put(key, body, options) {
      objects.set(key, { body, customMetadata: options?.customMetadata || {} });
    }
  };
  let scans = 0;
  let releaseScan;
  const scanGate = new Promise((resolve) => { releaseScan = resolve; });
  const makeDb = () => ({
    prepare() {
      return {
        async all() {
          scans += 1;
          await scanGate;
          return { results: [] };
        }
      };
    }
  });
  const first = refreshFeedSnapshot(
    { DB: makeDb(), DATA_BUCKET: bucket }, '2026-12-17T16:00:00.000Z');
  // Let the first refresh write its claim and enter the scan.
  await new Promise((resolve) => setTimeout(resolve, 10));
  const second = await refreshFeedSnapshot(
    { DB: makeDb(), DATA_BUCKET: bucket }, '2026-12-17T16:00:30.000Z');
  assert.equal(second, 0);
  assert.equal(scans, 1);
  releaseScan();
  assert.equal(await first, 0);
  assert.equal(scans, 1);
});

test('refresh reuses primed fallback rows instead of repeating the full scan', async () => {
  const { primeActivePlaybackRows } = await import('../src/active-playback-rows.js');
  const cleared = [];
  const db = {
    prepare(sql) {
      if (sql.includes('feed_dirty_epoch')) {
        return { async first() { return { version: 9, epoch: 4 }; } };
      }
      if (sql.startsWith('DELETE FROM feed_dirty_groups')) {
        return { bind(version) { cleared.push(version); return { async run() {} }; } };
      }
      throw new Error('must not scan');
    }
  };
  const generatedAt = new Date().toISOString();
  // Primed rows carry the version captured before the fallback scan;
  // publishing them records that checkpoint and clears dirty rows
  // only up to it, not up to the current version.
  primeActivePlaybackRows(db, [{
    id: 7,
    mediaUrl: 'https://cdn.example/video/1920x1080/7.mp4',
    firstSeenAt: generatedAt,
    classification: null,
  }], generatedAt, 7);
  const puts = [];
  const bucket = {
    async head() { return null; },
    async put(key, body, options) { puts.push({ key, customMetadata: options?.customMetadata }); },
  };
  const requestedAt = new Date(Date.parse(generatedAt) + 60_000).toISOString();
  assert.equal(await refreshFeedSnapshot({ DB: db, DATA_BUCKET: bucket }, requestedAt), 1);
  assert.ok(puts.some((put) => put.key === 'video/active-playback/v1.json'));
  const marker = puts.find((put) => put.key === 'video/active-playback/v1.refresh.json');
  assert.equal(marker.customMetadata.feedVersion, '7');
  assert.ok(marker.customMetadata.contentHash);
  assert.deepEqual(cleared, [7]);
});

test('publish writes the snapshot body before the checkpoint marker', async () => {
  const puts = [];
  const bucket = {
    async head() { return null; },
    async put(key, body, options) { puts.push({ key, body, customMetadata: options?.customMetadata }); },
  };
  const published = await publishFeedSnapshot({ DATA_BUCKET: bucket }, [
    {
      id: 1,
      mediaUrl: 'https://cdn.example/video/1920x1080/1.mp4',
      firstSeenAt: '2026-12-16T00:00:00.000Z',
      classification: null,
    },
    {
      id: 2,
      mediaUrl: 'https://cdn.example/video/1080x1920/2.mp4',
      firstSeenAt: '2026-12-16T00:00:00.000Z',
      classification: null,
    },
    {
      id: 3,
      mediaUrl: 'https://cdn.example/video/1920x1080/3.mp4',
      firstSeenAt: '2026-12-16T00:00:00.000Z',
      classification: 'anime',
    },
  ], 'hash-1', '2026-12-18T00:00:00.000Z', 42);
  // Combined body, then checkpoint marker, then one snapshot object
  // per independent category feed.
  assert.deepEqual(puts.map((put) => put.key), [
    'video/active-playback/v1.json',
    'video/active-playback/v1.refresh.json',
    'video/active-playback/v1-vertical.json',
    'video/active-playback/v1-horizontal.json',
    'video/active-playback/v1-vertical-past.json',
    'video/active-playback/v1-horizontal-past.json',
    'video/active-playback/v1-anime.json',
  ]);
  assert.deepEqual(published.categoryCounts, { vertical: 1, horizontal: 1, 'vertical-past': 0, 'horizontal-past': 0, anime: 1 });
  // The horizontal anime-classified row (id 3) must not leak into
  // the horizontal feed; anime lives in the anime feed only
  // (user check 2026-12-20). Bodies are v7 tuples
  // [id, mediaUrl, firstSeenMs, flag, width, height, durationMs].
  const categoryIds = (put) => JSON.parse(put.body).items.map((item) => item[0]);
  assert.deepEqual(categoryIds(puts[2]), [2]);
  assert.deepEqual(categoryIds(puts[3]), [1]);
  assert.deepEqual(categoryIds(puts[4]), []);
  assert.deepEqual(categoryIds(puts[5]), []);
  assert.deepEqual(categoryIds(puts[6]), [3]);
  assert.equal(puts[6].customMetadata.category, 'anime');
  assert.equal(puts[6].customMetadata.rowCount, '1');
  assert.equal(puts[1].customMetadata.feedVersion, '42');
  assert.equal(puts[1].customMetadata.contentHash, 'hash-1');
  assert.equal(puts[1].customMetadata.rowCount, '3');
});

test('dirty-version gate skips the full scan when nothing feed-relevant changed', async () => {
  const objects = new Map();
  const puts = [];
  const bucket = {
    async head(key) {
      const object = objects.get(key);
      return object ? { customMetadata: object.customMetadata } : null;
    },
    async put(key, body, options) {
      puts.push({ key, customMetadata: options?.customMetadata || {} });
      objects.set(key, { body, customMetadata: options?.customMetadata || {} });
    },
  };
  let scans = 0;
  let version = 7;
  const makeDb = () => ({
    prepare(sql) {
      if (sql.includes('feed_dirty_epoch')) {
        return { async first() { return { version, epoch: 0 }; } };
      }
      if (sql.includes('COUNT(*)')) {
        // No recorded dirty rows: incremental is not eligible.
        return { bind() { return { async first() { return { count: 0 }; } }; } };
      }
      if (sql.startsWith('DELETE FROM feed_dirty_groups')) {
        return { bind() { return { async run() {} }; } };
      }
      return { async all() { scans += 1; return { results: [{
        id: 1, mediaUrl: 'https://cdn.example/video/1920x1080/1.mp4',
        firstSeenAt: '2026-12-16T00:00:00.000Z', classification: null,
      }] }; } };
    },
  });
  const refresh = (at) => refreshFeedSnapshot({ DB: makeDb(), DATA_BUCKET: bucket }, at);
  assert.equal(await refresh('2026-12-17T16:00:00.000Z'), 1);
  assert.equal(scans, 1);
  // Hours later, same version and UTC day: no scan.
  assert.equal(await refresh('2026-12-17T20:00:00.000Z'), 1);
  assert.equal(scans, 1);
  // A feed-relevant change bumps the version: scan again. The claim
  // marker written before the scan preserves the checkpoint trio and
  // only backdates generatedAt.
  version = 8;
  puts.length = 0;
  assert.equal(await refresh('2026-12-17T21:00:00.000Z'), 1);
  assert.equal(scans, 2);
  const claim = puts[0];
  assert.equal(claim.key, 'video/active-playback/v1.refresh.json');
  assert.equal(claim.customMetadata.feedVersion, '7');
  assert.ok(claim.customMetadata.contentHash);
  assert.equal(claim.customMetadata.rowCount, '1');
  assert.equal(claim.customMetadata.generatedAt, '2026-12-17T20:56:00.000Z');
  // Next UTC day forces the daily freshness rewrite scan.
  assert.equal(await refresh('2026-12-18T01:00:00.000Z'), 1);
  assert.equal(scans, 3);
});
