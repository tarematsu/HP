import assert from 'node:assert/strict';
import test from 'node:test';

import {
  invalidateAllActivePlaybackCache,
  readAllActivePlaybackCursorPage
} from '../src/active-playback-feed.js';

function mediaUrl(id, orientation = 'horizontal', resolution = 720) {
  const shortEdge = resolution >= 1080 ? 1080 : 720;
  const longEdge = resolution >= 1080 ? 1920 : 1280;
  const dimensions = orientation === 'vertical'
    ? `${shortEdge}x${longEdge}`
    : `${longEdge}x${shortEdge}`;
  return `https://cdn.example/video/${dimensions}/${id}.mp4`;
}

function createDb(rows) {
  const db = {
    sql: [],
    prepare(sql) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      return {
        async all() {
          db.sql.push(normalized);
          return {
            results: rows
              .filter((row) => row.status === 'active')
              .map(({ id, mediaUrl, firstSeenAt, classification, width, height }) => ({ id, mediaUrl, firstSeenAt, classification, width, height }))
          };
        }
      };
    }
  };
  return db;
}

function firstSeenAt(daysAgo = 1) {
  return new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();
}

test('all-active weighted paging exhausts more than 2000 stored videos with one D1 read', async () => {
  const rows = Array.from({ length: 2105 }, (_, index) => ({
    id: index + 1,
    // Full HD so past rows survive retention at any age.
    mediaUrl: mediaUrl(index + 1, 'horizontal', 1080),
    firstSeenAt: firstSeenAt(index % 220),
    status: 'active'
  }));
  const db = createDb(rows);
  const ids = [];
  let cursor = 'start';

  do {
    const page = await readAllActivePlaybackCursorPage(db, {
      orientation: 'both',
      cursor,
      seed: 12345,
      limit: 100
    });
    ids.push(...page.items.map((item) => item.id));
    cursor = page.nextCursor;
  } while (cursor);

  assert.equal(ids.length, 2105);
  assert.equal(new Set(ids).size, 2105);
  assert.equal(db.sql.length, 1);
  assert.ok(db.sql.every((sql) => sql.includes("video.status = 'active'")));
  assert.ok(db.sql.every((sql) => sql.includes('ROW_NUMBER() OVER')));
  assert.ok(db.sql.every((sql) => sql.includes('metadata.variant_group_key')));
  assert.ok(db.sql.every((sql) => sql.includes('FIRST_VALUE(metadata.duration_ms)')));
  assert.ok(db.sql.every((sql) => sql.includes('ABS(durationMs - referenceDuration)')));
  assert.ok(db.sql.every((sql) => sql.includes('playbackGroupKey')));
  assert.ok(db.sql.every((sql) => sql.includes('COALESCE(sizeBytes, 0) DESC')));
  assert.ok(db.sql.every((sql) => !sql.includes('ranking_entries')));
  assert.ok(db.sql.every((sql) => !sql.includes('LIMIT')));
  assert.ok(db.sql.every((sql) => !sql.includes('OFFSET')));
});

test('fallback cache invalidation forces one fresh D1 snapshot read', async () => {
  const rows = [
    { id: 1, mediaUrl: mediaUrl(1), firstSeenAt: firstSeenAt(1), status: 'active' },
    { id: 2, mediaUrl: mediaUrl(2, 'horizontal', 1080), firstSeenAt: firstSeenAt(10), status: 'active' }
  ];
  const db = createDb(rows);

  await readAllActivePlaybackCursorPage(db, {
    orientation: 'both', cursor: 'start', seed: 7, limit: 1
  });
  await readAllActivePlaybackCursorPage(db, {
    orientation: 'both', cursor: 'start', seed: 7, limit: 1
  });
  assert.equal(db.sql.length, 1);

  invalidateAllActivePlaybackCache(db);
  await readAllActivePlaybackCursorPage(db, {
    orientation: 'both', cursor: 'start', seed: 7, limit: 1
  });
  assert.equal(db.sql.length, 2);
});

test('orientation filters apply across the complete active-video set', async () => {
  const rows = [
    ...Array.from({ length: 201 }, (_, index) => ({
      id: index + 1,
      mediaUrl: mediaUrl(index + 1, 'horizontal'),
      firstSeenAt: firstSeenAt(1),
      status: 'active'
    })),
    { id: 202, mediaUrl: mediaUrl(202, 'vertical'), firstSeenAt: firstSeenAt(1), status: 'active' },
    { id: 203, mediaUrl: mediaUrl(203, 'vertical'), firstSeenAt: firstSeenAt(1), status: 'hidden' }
  ];
  const db = createDb(rows);

  const page = await readAllActivePlaybackCursorPage(db, {
    orientation: 'vertical',
    cursor: 'start',
    seed: 77,
    limit: 100
  });
  assert.deepEqual(page.items.map((item) => item.id), []);
  assert.equal(page.nextCursor, null);
});

test('recent categories keep near-Full-HD and above; anime uses its classification', async () => {
  const rows = [
    { id: 1, mediaUrl: 'https://cdn.example/video/360x640/a.mp4', firstSeenAt: firstSeenAt(1), status: 'active' },
    { id: 2, mediaUrl: 'https://cdn.example/video/1080x1920/b.mp4', firstSeenAt: firstSeenAt(1), status: 'active' },
    { id: 3, mediaUrl: 'https://cdn.example/video/640x360/c.mp4', firstSeenAt: firstSeenAt(1), status: 'active' },
    { id: 4, mediaUrl: 'https://cdn.example/video/1920x1080/d.mp4', firstSeenAt: firstSeenAt(1), status: 'active' },
    { id: 5, mediaUrl: 'https://cdn.example/video/360x640/anime.mp4', firstSeenAt: firstSeenAt(1), status: 'active', classification: 'anime' }
  ];
  const db = createDb(rows);

  const vertical = await readAllActivePlaybackCursorPage(db, {
    orientation: 'vertical', cursor: 'start', seed: 1, limit: 100
  });
  const horizontal = await readAllActivePlaybackCursorPage(db, {
    orientation: 'horizontal', cursor: 'start', seed: 1, limit: 100
  });
  const anime = await readAllActivePlaybackCursorPage(db, {
    orientation: 'anime', cursor: 'start', seed: 1, limit: 100
  });

  // Recent vertical/horizontal exclude SD and HD; the anime row is
  // below HD so anime (HD+ at any age) excludes it.
  assert.deepEqual(vertical.items.map((item) => item.id), [2]);
  assert.deepEqual(horizontal.items.map((item) => item.id), [4]);
  assert.deepEqual(anime.items.map((item) => item.id), []);
  assert.equal(db.sql.length, 1);
});

test('recent below-floor metadata and unknown resolution stay out of the feed', async () => {
  const rows = [
    { id: 1, mediaUrl: mediaUrl(1), firstSeenAt: firstSeenAt(1), status: 'active' },
    // HD-looking URL, but metadata says 640x360.
    { id: 2, mediaUrl: mediaUrl(2), firstSeenAt: firstSeenAt(1), status: 'active', width: 640, height: 360 },
    { id: 3, mediaUrl: 'https://cdn.example/video/no-dimensions/3.mp4', firstSeenAt: firstSeenAt(1), status: 'active' },
    { id: 4, mediaUrl: 'https://cdn.example/video/720x1280/4.mp4', firstSeenAt: firstSeenAt(1), status: 'active' }
  ];
  const db = createDb(rows);
  const page = await readAllActivePlaybackCursorPage(db, {
    orientation: 'both', cursor: 'start', seed: 3, limit: 100
  });
  assert.deepEqual(page.items.map((item) => item.id), []);
});

test('published R2 snapshot serves the page without a D1 full scan when env is threaded', async () => {
  const db = createDb([
    { id: 99, mediaUrl: mediaUrl(99, 'horizontal', 1080), firstSeenAt: firstSeenAt(1), status: 'active' }
  ]);
  let snapshotId = 1;
  const bucket = {
    async get(key) {
      assert.equal(key, 'video/active-playback/v1.json');
      const body = JSON.stringify({
        schemaVersion: 8,
        contentHash: `hash-${snapshotId}`,
        generatedAt: new Date().toISOString(),
        items: [
          [snapshotId, mediaUrl(snapshotId, 'horizontal', 1080), Date.now() - 86_400_000, '', 0, 0, 0],
          // Past below-near-Full-HD snapshot row: never served.
          [999, 'https://cdn.example/video/640x360/999.mp4', Date.now() - 8 * 86_400_000, '', 0, 0, 0]
        ]
      });
      return { async text() { return body; } };
    }
  };
  const env = { DB: db, DATA_BUCKET: bucket };

  const page = await readAllActivePlaybackCursorPage(db, {
    orientation: 'both', cursor: 'start', seed: 7, limit: 10
  }, env);
  assert.deepEqual(page.items.map((item) => item.id), [1]);
  assert.equal(db.sql.length, 0);

  // Invalidation with env drops the cached snapshot copy too.
  snapshotId = 2;
  invalidateAllActivePlaybackCache(db, env);
  const refreshed = await readAllActivePlaybackCursorPage(db, {
    orientation: 'both', cursor: 'start', seed: 7, limit: 10
  }, env);
  assert.deepEqual(refreshed.items.map((item) => item.id), [2]);
  assert.equal(db.sql.length, 0);
});
