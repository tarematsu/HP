import assert from 'node:assert/strict';
import test from 'node:test';

import { blockPlaybackMedia } from '../src/video-blocklist.js';
import {
  NG_PENDING_PREFIX,
  applyPendingVideoBlocks,
  queueVideoBlock
} from '../src/video-ng-queue.js';

function createBucket() {
  const objects = new Map();
  return {
    objects,
    async put(key, body) {
      objects.set(key, String(body));
    },
    async get(key) {
      if (!objects.has(key)) return null;
      return { async text() { return objects.get(key); } };
    },
    async list({ prefix, limit }) {
      return {
        objects: [...objects.keys()]
          .filter((key) => key.startsWith(prefix))
          .slice(0, limit)
          .map((key) => ({ key }))
      };
    },
    async delete(keys) {
      for (const key of [].concat(keys)) objects.delete(key);
    }
  };
}

function createDb({ failBatch = false } = {}) {
  const db = {
    batchStatements: [],
    prepare(sql) {
      return {
        sql: sql.replace(/\s+/g, ' ').trim(),
        args: [],
        bind(...args) {
          this.args = args;
          return this;
        },
        async first() {
          throw new Error('NG queue path must not read D1');
        }
      };
    },
    async batch(statements) {
      if (failBatch) throw new Error("D1_ERROR: daily limit exceeded");
      db.batchStatements = statements.map((statement) => ({
        sql: statement.sql,
        args: statement.args
      }));
      return statements.map(() => ({ meta: { changes: 1 } }));
    }
  };
  return db;
}

const event = {
  canonicalKey: 'video.twimg.com/ext_tw_video/123/pu/vid/720x1280/example.mp4',
  mediaUrl: 'https://video.twimg.com/ext_tw_video/123/pu/vid/720x1280/example.mp4?tag=12',
  blockedAt: '2026-12-18T12:12:00.000Z'
};

test('NG registration queues to R2 without touching D1', async () => {
  const bucket = createBucket();
  const db = createDb();
  const request = new Request('https://app.example/api/videos/block', {
    method: 'POST',
    headers: {
      authorization: 'Bearer test-token',
      'content-type': 'application/json'
    },
    body: JSON.stringify({ mediaUrl: event.mediaUrl })
  });

  const result = await blockPlaybackMedia({
    ADMIN_TOKEN: 'test-token',
    MEDIA_HOST: 'video.twimg.com',
    DB: db,
    DATA_BUCKET: bucket
  }, request);

  assert.equal(result.status, 200);
  assert.equal(result.data.blocked, true);
  assert.equal(result.data.queued, true);
  assert.equal(result.data.canonicalKey, event.canonicalKey);
  assert.equal(db.batchStatements.length, 0);
  assert.equal(bucket.objects.size, 1);
  const [key, body] = [...bucket.objects.entries()][0];
  assert.ok(key.startsWith(NG_PENDING_PREFIX));
  assert.equal(JSON.parse(body).canonicalKey, event.canonicalKey);

  // Re-NG of the same video overwrites the same deterministic key.
  await queueVideoBlock({ DATA_BUCKET: bucket }, event);
  assert.equal(bucket.objects.size, 1);
});

test('pending NG events batch-apply to D1 and drain the queue', async () => {
  const bucket = createBucket();
  const db = createDb();
  await queueVideoBlock({ DATA_BUCKET: bucket }, event);
  await queueVideoBlock({ DATA_BUCKET: bucket }, {
    ...event,
    canonicalKey: 'video.twimg.com/ext_tw_video/456/pu/vid/720x1280/other.mp4',
    mediaUrl: 'https://video.twimg.com/ext_tw_video/456/pu/vid/720x1280/other.mp4'
  });

  const result = await applyPendingVideoBlocks(
    { DB: db, DATA_BUCKET: bucket },
    { force: true }
  );

  assert.equal(result.applied, 2);
  assert.equal(bucket.objects.size, 0);
  assert.equal(db.batchStatements.length, 6);
  assert.match(db.batchStatements[0].sql, /INSERT INTO video_blocklist/);
  assert.match(db.batchStatements[0].sql, /SELECT \?, \?, id, \?, 'playback-block'/);
  assert.match(db.batchStatements[1].sql, /DELETE FROM ranking_entries/);
  assert.match(db.batchStatements[2].sql, /UPDATE videos SET status = 'hidden'/);
});

test('D1 failure keeps NG events pending for the next attempt', async () => {
  const bucket = createBucket();
  await queueVideoBlock({ DATA_BUCKET: bucket }, event);

  const failed = await applyPendingVideoBlocks(
    { DB: createDb({ failBatch: true }), DATA_BUCKET: bucket },
    { force: true }
  );
  assert.equal(failed.applied, 0);
  assert.equal(failed.pending, 1);
  assert.equal(bucket.objects.size, 1);

  const retried = await applyPendingVideoBlocks(
    { DB: createDb(), DATA_BUCKET: bucket },
    { force: true }
  );
  assert.equal(retried.applied, 1);
  assert.equal(bucket.objects.size, 0);
});

test('poison pending objects are dropped instead of wedging the queue', async () => {
  const bucket = createBucket();
  await bucket.put(`${NG_PENDING_PREFIX}broken.json`, 'not json');
  await queueVideoBlock({ DATA_BUCKET: bucket }, event);

  const result = await applyPendingVideoBlocks(
    { DB: createDb(), DATA_BUCKET: bucket },
    { force: true }
  );

  assert.equal(result.applied, 1);
  assert.equal(bucket.objects.size, 0);
});

test('batch NG registration queues every item in one request', async () => {
  const bucket = createBucket();
  const db = createDb();
  const urls = [
    event.mediaUrl,
    'https://video.twimg.com/ext_tw_video/456/pu/vid/720x1280/other.mp4?tag=12',
    'https://example.invalid/not-a-video.mp4'
  ];
  const request = new Request('https://app.example/api/videos/block', {
    method: 'POST',
    headers: {
      authorization: 'Bearer test-token',
      'content-type': 'application/json'
    },
    body: JSON.stringify({ mediaUrls: urls })
  });

  const result = await blockPlaybackMedia({
    ADMIN_TOKEN: 'test-token',
    MEDIA_HOST: 'video.twimg.com',
    DB: db,
    DATA_BUCKET: bucket
  }, request);

  assert.equal(result.status, 200);
  assert.equal(result.data.ok, true);
  assert.deepEqual([...result.data.accepted].sort(), [urls[0], urls[1]].sort());
  assert.deepEqual(result.data.rejected, [urls[2]]);
  assert.deepEqual(result.data.failed, []);
  assert.equal(bucket.objects.size, 2);
  assert.equal(db.batchStatements.length, 0);
});
