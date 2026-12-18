import assert from 'node:assert/strict';
import test from 'node:test';

import {
  planPlaybackFeedChanges,
  rebuildPlaybackFeed
} from '../src/source-feed-unlimited.js';
import { VideoFeedCoordinator } from '../src/video-feed-coordinator.js';

function statement(db, sql) {
  return {
    sql: sql.replace(/\s+/g, ' ').trim(),
    args: [],
    bind(...args) {
      this.args = args;
      return this;
    },
    async all() {
      return { results: [] };
    },
    async first() {
      if (
        this.sql.startsWith('UPDATE playback_feed_state')
        && this.sql.includes('RETURNING content_hash AS contentHash')
      ) {
        const [token, lockedAt, , staleBefore] = this.args;
        const lockActive = String(db.state.contentHash || '').startsWith('finalizing:')
          && db.state.updatedAt
          && db.state.updatedAt > staleBefore;
        if (lockActive) return null;
        db.state.contentHash = token;
        db.state.updatedAt = lockedAt;
        db.state.version += 1;
        return { contentHash: token };
      }
      if (this.sql.startsWith('SELECT content_hash AS contentHash')) return { ...db.state };
      return null;
    },
    async run() {
      db.runs.push(this);

      if (this.sql.includes('AND version=?')) {
        const [token, lockedAt, expectedVersion] = this.args;
        if (db.state.version !== expectedVersion || String(db.state.contentHash || '').startsWith('finalizing:')) {
          return { meta: { changes: 0 } };
        }
        db.state.contentHash = token;
        db.state.updatedAt = lockedAt;
        db.state.version += 1;
        return { meta: { changes: 1 } };
      }

      if (this.sql.includes('SET content_hash=?, row_count=?')) {
        const [contentHash, rowCount, updatedAt, token] = this.args;
        if (db.state.contentHash !== token) return { meta: { changes: 0 } };
        db.state.contentHash = contentHash;
        db.state.rowCount = rowCount;
        db.state.updatedAt = updatedAt;
        db.state.version += 1;
        return { meta: { changes: 1 } };
      }

      if (this.sql.includes('SET content_hash=NULL')) {
        const [updatedAt, token] = this.args;
        if (db.state.contentHash !== token) return { meta: { changes: 0 } };
        db.state.contentHash = null;
        db.state.updatedAt = updatedAt;
        db.state.version += 1;
        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 1 } };
    }
  };
}

function createFeedDb(desiredRows, currentRows) {
  const batches = [];
  const runs = [];
  return {
    batches,
    runs,
    state: {
      contentHash: null,
      rowCount: 0,
      version: 0,
      updatedAt: null
    },
    prepare(sql) {
      return statement(this, sql);
    },
    async batch(statements) {
      batches.push(statements);
      if (statements[0]?.sql.startsWith('SELECT video.id AS videoId')) {
        return [
          { results: desiredRows },
          { results: currentRows }
        ];
      }
      return statements.map(() => ({ results: [], meta: { changes: 0 } }));
    }
  };
}

function feedStateWrites(db) {
  return db.runs.filter((item) => item.sql.includes('SET content_hash=?, row_count=?'));
}

function rankingWriteBatches(db) {
  return db.batches.filter((batch) => batch.some((item) => (
    item.sql.startsWith('DELETE FROM ranking_entries')
    || item.sql.startsWith('UPDATE ranking_entries')
    || item.sql.startsWith('INSERT INTO ranking_entries')
  )));
}

const replacementItems = [
  { key: 'one' },
  { key: 'two' },
  { key: 'three' }
];

test('feed planner returns only stale and missing rows, preserving retained ranks', () => {
  const plan = planPlaybackFeedChanges(
    [{ videoId: 30 }, { videoId: 20 }, { videoId: 10 }],
    [
      { videoId: 30, rank: 1 },
      { videoId: 10, rank: 2 },
      { videoId: 40, rank: 3 }
    ]
  );

  // Retained rows keep their rank (no rank-shift rewrites); the new
  // row ranks ahead of the category minimum.
  assert.deepEqual(plan, {
    desiredCount: 3,
    stale: [{ videoId: 40, period: '24h:horizontal' }],
    moved: [],
    upserts: [
      { videoId: 20, period: '24h:horizontal', rank: 0 }
    ],
    entries: [
      { videoId: 30, period: '24h:horizontal', rank: 1 },
      { videoId: 20, period: '24h:horizontal', rank: 0 },
      { videoId: 10, period: '24h:horizontal', rank: 2 }
    ]
  });
});

test('vertical, horizontal and anime plan as independent feeds', () => {
  const vertical = 'https://cdn.example/ext_media/1/pu/vid/720x1280/a.mp4';
  const horizontal = 'https://cdn.example/ext_media/2/pu/vid/1280x720/a.mp4';
  const plan = planPlaybackFeedChanges(
    [
      { videoId: 1, mediaUrl: vertical },
      { videoId: 2, mediaUrl: horizontal },
      { videoId: 3, mediaUrl: horizontal, classification: 'anime' },
      { videoId: 4, mediaUrl: vertical, classification: 'anime' }
    ],
    [
      { videoId: 9, rank: 5, period: '24h:anime', mediaUrl: horizontal, classification: 'anime' },
      { videoId: 8, rank: 1, period: '24h', mediaUrl: vertical }
    ]
  );
  // Anime rows never land in the orientation periods (and vice
  // versa); the legacy row migrates into its category period.
  assert.deepEqual(plan.upserts, [
    { videoId: 1, period: '24h:vertical', rank: 1 },
    { videoId: 2, period: '24h:horizontal', rank: 1 },
    { videoId: 3, period: '24h:anime', rank: 1 },
    { videoId: 4, period: '24h:anime', rank: 2 }
  ]);
  assert.deepEqual(plan.stale, [
    { videoId: 9, period: '24h:anime' },
    { videoId: 8, period: '24h' }
  ]);
});

test('legacy combined rows migrate to their category period keeping rank', () => {
  const vertical = 'https://cdn.example/ext_media/1/pu/vid/720x1280/a.mp4';
  const plan = planPlaybackFeedChanges(
    [{ videoId: 8, mediaUrl: vertical }],
    [{ videoId: 8, rank: 7, period: '24h', mediaUrl: vertical }]
  );
  assert.deepEqual(plan.moved, [{ videoId: 8, period: '24h:vertical' }]);
  assert.deepEqual(plan.upserts, [{ videoId: 8, period: '24h:vertical', rank: 7 }]);
  assert.deepEqual(plan.stale, [{ videoId: 8, period: '24h' }]);
});

test('each category feed caps at 2000 independently', () => {
  const vertical = 'https://cdn.example/ext_media/1/pu/vid/720x1280/a.mp4';
  const horizontal = 'https://cdn.example/ext_media/2/pu/vid/1280x720/a.mp4';
  const desired = [];
  for (let id = 1; id <= 2005; id += 1) desired.push({ videoId: id, mediaUrl: vertical });
  for (let id = 3001; id <= 3003; id += 1) {
    desired.push({ videoId: id, mediaUrl: horizontal, classification: 'anime' });
  }
  const plan = planPlaybackFeedChanges(desired, []);
  assert.equal(plan.desiredCount, 2003);
  assert.equal(plan.upserts.filter((row) => row.period === '24h:vertical').length, 2000);
  assert.equal(plan.upserts.filter((row) => row.period === '24h:anime').length, 3);
});

test('unchanged playback feed skips ranking writes and commits feed state under the lock', async () => {
  const desired = [{ videoId: 30 }, { videoId: 20 }, { videoId: 10 }];
  const current = [
    { videoId: 30, rank: 1 },
    { videoId: 20, rank: 2 },
    { videoId: 10, rank: 3 }
  ];
  const db = createFeedDb(desired, current);

  const count = await rebuildPlaybackFeed(db, '2026-07-02T00:00:00.000Z', {
    replaceItems: replacementItems
  });
  const stateWrites = feedStateWrites(db);

  assert.equal(count, 3);
  assert.equal(rankingWriteBatches(db).length, 0);
  assert.equal(stateWrites.length, 1);
  assert.equal(stateWrites[0].args[1], 3);
  assert.equal(stateWrites[0].args[2], '2026-07-02T00:00:00.000Z');
  assert.equal(db.state.rowCount, 3);
  assert.equal(String(db.state.contentHash).startsWith('finalizing:'), false);
});

test('source ordering changes preserve existing ranks without ranking writes', async () => {
  const db = createFeedDb(
    [{ videoId: 10 }, { videoId: 30 }, { videoId: 20 }],
    [
      { videoId: 30, rank: 1 },
      { videoId: 20, rank: 2 },
      { videoId: 10, rank: 3 }
    ]
  );

  const count = await rebuildPlaybackFeed(db, '2026-07-02T00:00:00.000Z', {
    replaceItems: replacementItems
  });

  assert.equal(count, 3);
  assert.equal(rankingWriteBatches(db).length, 0);
  assert.equal(db.state.rowCount, 3);
});

test('changed playback feed removes stale rows and appends only new membership', async () => {
  const db = createFeedDb(
    [{ videoId: 30 }, { videoId: 20 }, { videoId: 10 }],
    [
      { videoId: 30, rank: 1 },
      { videoId: 10, rank: 2 },
      { videoId: 40, rank: 3 }
    ]
  );

  const count = await rebuildPlaybackFeed(db, '2026-07-02T00:00:00.000Z', {
    replaceItems: replacementItems
  });
  const writeBatch = rankingWriteBatches(db)[0];
  const stateWrites = feedStateWrites(db);

  assert.equal(count, 3);
  assert.ok(writeBatch);
  assert.equal(writeBatch.length, 2);
  assert.equal(writeBatch[0].sql.startsWith('DELETE FROM ranking_entries'), true);
  assert.equal(writeBatch[1].sql.startsWith('INSERT INTO ranking_entries'), true);
  assert.equal(writeBatch.some((item) => item.sql.startsWith('UPDATE ranking_entries')), false);
  assert.equal(writeBatch.some((item) => item.sql === 'DELETE FROM ranking_entries WHERE period = ?'), false);
  assert.equal(stateWrites.length, 1);
  assert.equal(stateWrites[0].args[1], 3);
  assert.equal(db.state.rowCount, 3);
});

test('merge finalize resolves only incoming items and retains narrow current rows', async () => {
  const vertical = 'https://cdn.example/ext_media/3/pu/vid/720x1280/a.mp4';
  const db = createFeedDb(
    [{ videoId: 3, canonicalKey: 'new', mediaUrl: vertical }],
    [
      // Current rows carry only videoId/period/rank now; category
      // derives from the period.
      { videoId: 1, period: '24h:vertical', rank: 1 },
      { videoId: 2, period: '24h:horizontal', rank: 1 },
      // Legacy combined row still carries media/classification and
      // migrates into its category period during the merge.
      { videoId: 8, period: '24h', rank: 7, mediaUrl: vertical }
    ]
  );

  const count = await rebuildPlaybackFeed(db, '2026-07-02T00:00:00.000Z', {
    mergeItems: [{ key: 'new' }]
  });

  assert.equal(count, 4);
  const writeBatch = rankingWriteBatches(db)[0];
  assert.ok(writeBatch);
  const deletePayload = JSON.parse(writeBatch[0].args[1]);
  assert.deepEqual(deletePayload, [{ period: '24h', videoId: 8 }]);
  const upsertPayload = JSON.parse(writeBatch[1].args[2]);
  assert.deepEqual(
    upsertPayload.sort((a, b) => a.videoId - b.videoId),
    [
      { period: '24h:vertical', videoId: 3, rank: 0 },
      { period: '24h:vertical', videoId: 8, rank: 7 }
    ]
  );
});

test('coordinator merge finalize syncs incoming items only, keeping canonical candidates', async () => {
  const vertical = 'https://cdn.example/ext_media/3/pu/vid/720x1280/a.mp4';
  const db = createFeedDb(
    [{ videoId: 3, canonicalKey: 'new', mediaUrl: vertical }],
    [
      { videoId: 1, period: '24h:vertical', rank: 1 },
      { videoId: 2, period: '24h:horizontal', rank: 1 }
    ]
  );
  const storage = new Map();
  const coordinator = new VideoFeedCoordinator(
    {
      storage: {
        async get(key) { return storage.get(key); },
        async put(key, value) { storage.set(key, value); },
        async delete(key) { storage.delete(key); }
      }
    },
    { DB: db }
  );
  const post = (path, body) => coordinator.fetch(new Request(`https://scheduler.internal${path}`, {
    method: 'POST',
    body: JSON.stringify(body)
  }));

  const staged = await post('/video-feed-stage', { mergeItems: [{ key: 'old-one' }, { key: 'old-two' }] });
  assert.equal(staged.status, 202);

  const finalized = await post('/video-feed-finalize', {
    capturedAt: '2026-07-02T00:00:00.000Z',
    mergeItems: [{ key: 'new' }]
  });
  assert.deepEqual(await finalized.json(), { count: 3, deferred: false });

  // The desired-items statement received only the incoming key, not
  // the full canonical candidate list.
  const desiredStatement = db.batches[0][0];
  assert.deepEqual(JSON.parse(desiredStatement.args[0]), [{ key: 'new', rank: 1 }]);
  // Canonical candidates still track old + new for replace finalizes.
  const canonicalChunk = storage.get('video-feed-canonical-v1:chunk:0');
  assert.deepEqual(canonicalChunk.map((item) => item.key), ['new', 'old-one', 'old-two']);
});

test('merge finalize evicts the category tail beyond the 2000 cap', async () => {
  const vertical = 'https://cdn.example/ext_media/3/pu/vid/720x1280/a.mp4';
  const current = [];
  for (let id = 1; id <= 2001; id += 1) {
    current.push({ videoId: id, period: '24h:vertical', rank: id });
  }
  const db = createFeedDb(
    [{ videoId: 9001, canonicalKey: 'new', mediaUrl: vertical }],
    current
  );

  const count = await rebuildPlaybackFeed(db, '2026-07-02T00:00:00.000Z', {
    mergeItems: [{ key: 'new' }]
  });

  // Incoming enters at the head; the two tail members beyond the
  // per-category cap are evicted, nobody else is rewritten.
  assert.equal(count, 2000);
  const writeBatch = rankingWriteBatches(db)[0];
  assert.deepEqual(JSON.parse(writeBatch[0].args[1]), [
    { videoId: 2000, period: '24h:vertical' },
    { videoId: 2001, period: '24h:vertical' }
  ]);
  assert.deepEqual(JSON.parse(writeBatch[1].args[2]), [
    { videoId: 9001, period: '24h:vertical', rank: 0 }
  ]);
});
