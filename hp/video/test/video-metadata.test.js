import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeVideoMetadataPayload,
  persistVideoMetadata,
  persistPendingVideoMetadata,
  applyPendingVideoMetadata,
  enqueueVideoMetadataProbeTasks,
  handleVideoMetadataTasks
} from '../src/video-metadata.js';

test('accepts native metadata with anime/other classification only after completed analysis', () => {
  const items = normalizeVideoMetadataPayload({
    items: [{
      url: 'https://video.twimg.com/ext_tw_video/example/vid/avc1/1280x720/sample.mp4',
      width: 1280,
      height: 720,
      durationMs: 12000,
      sizeBytes: 900000,
      bitrateBps: 600000,
      contentSha256: 'a'.repeat(64),
      variantGroupKey: 'phash-v1-12345678',
      classification: 'anime',
      analysisState: 'complete',
      analysisVersion: 'local-v1',
      sourceAccount: 'KaiyoYagi'
    }]
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].classification, 'anime');
  assert.equal(items[0].analysisState, 'complete');
  assert.equal(items[0].sourceAccount, 'KaiyoYagi');
  assert.equal(items[0].nativeProbeComplete, false);
});

test('keeps unclassified media pending and rejects invalid classifications', () => {
  const pending = normalizeVideoMetadataPayload({
    items: [{ url: 'https://video.twimg.com/sample.mp4', classification: 'anime' }]
  });
  assert.equal(pending[0].classification, null);
  assert.equal(pending[0].analysisState, 'pending');

  assert.equal(normalizeVideoMetadataPayload({
    items: [{
      url: 'https://video.twimg.com/sample.mp4',
      classification: 'unknown',
      analysisState: 'complete'
    }]
  }), null);
});

test('rejects duplicate URLs, malformed fingerprints, and out-of-range dimensions', () => {
  assert.equal(normalizeVideoMetadataPayload({
    items: [
      { url: 'https://video.twimg.com/a.mp4' },
      { url: 'https://video.twimg.com/a.mp4' }
    ]
  }), null);
  assert.equal(normalizeVideoMetadataPayload({
    items: [{ url: 'https://video.twimg.com/a.mp4', contentSha256: 'bad' }]
  }), null);
  assert.equal(normalizeVideoMetadataPayload({
    items: [{ url: 'https://video.twimg.com/a.mp4', width: 20000 }]
  }), null);
});

test('accepts a full native TwiVideo metadata batch up to 200 items', () => {
  const items = Array.from({ length: 200 }, (_, index) => ({
    url: `https://video.twimg.com/batch/${index}.mp4`
  }));
  assert.equal(normalizeVideoMetadataPayload({ items }).length, 200);
  assert.equal(normalizeVideoMetadataPayload({ items: [...items, { url: 'https://video.twimg.com/overflow.mp4' }] }), null);
});

test('persists metadata by matching the already-imported media URL', async () => {
  let captured;
  const db = {
    prepare(sql) {
      return {
        bind(...bindings) {
          captured = { sql, bindings };
          return { async all() { return { results: [{ video_id: 7 }] }; } };
        }
      };
    }
  };
  const count = await persistVideoMetadata(db, [{
    url: 'https://video.twimg.com/a.mp4',
    width: 1920,
    height: 1080,
    durationMs: 3000,
    sizeBytes: 100000,
    bitrateBps: 200000,
    contentSha256: null,
    variantGroupKey: 'framehash-12345678',
    classification: null,
    analysisState: 'pending',
    analysisVersion: null
  }], '2026-12-17T00:00:00.000Z');

  assert.equal(count, 1);
  assert.match(captured.sql, /INNER JOIN videos AS video ON video\.media_url = incoming\.mediaUrl/);
  assert.match(captured.sql, /ON CONFLICT\(video_id\) DO UPDATE/);
  assert.equal(captured.bindings.length, 4);
});

test('stages metadata before a chunked URL import and applies it after insertion', async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      return {
        bind(...bindings) {
          calls.push({ sql, bindings });
          return { async all() { return { results: [{ video_id: 9 }] }; } };
        }
      };
    },
    async batch(statements) {
      calls.push({ batchSize: statements.length });
      return [{ results: [{ video_id: 9 }] }, { success: true }];
    }
  };
  const item = {
    url: 'https://video.twimg.com/ext_tw_video/123/pu/vid/avc1/1280x720/a.mp4',
    width: 1280,
    height: 720,
    durationMs: null,
    sizeBytes: null,
    bitrateBps: null,
    contentSha256: null,
    variantGroupKey: 'twivideo-ext_tw_video-123',
    classification: null,
    analysisState: 'pending',
    analysisVersion: null
  };
  assert.equal(await persistPendingVideoMetadata(db, [item]), 1);
  assert.match(calls[0].sql, /INSERT INTO video_metadata_pending/);

  assert.equal(await applyPendingVideoMetadata(db, [item.url]), 1);
  assert.match(calls[1].sql, /INNER JOIN videos AS video ON video.media_url = pending.media_url/);
  assert.equal(calls[3].batchSize, 2);
});


test('liveness enqueues only a bounded set of active TwiVideo rows missing basic metadata', async () => {
  let captured;
  const db = {
    prepare(sql) {
      return {
        bind(...bindings) {
          captured = { sql, bindings };
          return { async run() { return { meta: { changes: 6 } }; } };
        }
      };
    }
  };
  assert.equal(await enqueueVideoMetadataProbeTasks(db, '2026-12-17T00:00:00.000Z'), 6);
  assert.match(captured.sql, /video_metadata_probe_queue/);
  assert.match(captured.sql, /video\.status = 'active'/);
  assert.match(captured.sql, /video\.media_url LIKE 'https:\/\/video\.twimg\.com\/%'/);
  assert.match(captured.sql, /metadata\.size_bytes IS NULL/);
  assert.equal(captured.bindings[1], 6);
});

test('native metadata task endpoint returns queued URLs without exposing non-queued videos', async () => {
  let captured;
  const db = {
    prepare(sql) {
      return {
        bind(...bindings) {
          captured = { sql, bindings };
          return { async all() {
            return { results: [{ id: 11, url: 'https://video.twimg.com/a.mp4' }] };
          } };
        }
      };
    }
  };
  const response = await handleVideoMetadataTasks(
    new Request('https://video.internal/api/admin/video-metadata/tasks'),
    { DB: db }
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    items: [{ id: 11, url: 'https://video.twimg.com/a.mp4' }]
  });
  assert.match(captured.sql, /FROM video_metadata_probe_queue/);
  assert.equal(captured.bindings[0], 6);
});

test('probe enqueue skips the candidate scan when the queue is already full', async () => {
  const sqls = [];
  const db = {
    prepare(sql) {
      sqls.push(sql);
      return {
        async first() { return { count: 24 }; },
        bind() { return { async run() { return { meta: { changes: 6 } }; } }; }
      };
    }
  };
  assert.equal(await enqueueVideoMetadataProbeTasks(db, '2026-12-17T00:00:00.000Z'), 0);
  assert.equal(sqls.length, 1);
  assert.match(sqls[0], /COUNT\(\*\)/);
});
