import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeVideoMetadataPayload,
  persistVideoMetadata,
  persistPendingVideoMetadata,
  applyPendingVideoMetadata,
  enqueueVideoMetadataProbeTasks,
  handleVideoMetadataTasks,
  parseMp4Metadata,
  processVideoMetadataProbeQueue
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
          if (sql.includes('INSERT OR IGNORE INTO video_metadata_probe_queue')) {
            captured = { sql, bindings };
          }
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
  assert.equal(captured.bindings[1], 60);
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
  assert.equal(captured.bindings[0], 60);
});

test('probe enqueue skips the candidate scan when the queue is already full', async () => {
  const sqls = [];
  const db = {
    prepare(sql) {
      sqls.push(sql);
      return {
        async first() { return { count: 240 }; },
        bind() { return { async run() { return { meta: { changes: 6 } }; } }; }
      };
    }
  };
  assert.equal(await enqueueVideoMetadataProbeTasks(db, '2026-12-17T00:00:00.000Z'), 0);
  assert.equal(sqls.length, 1);
  assert.match(sqls[0], /COUNT\(\*\)/);
});

function mp4Box(type, payload) {
  const bytes = new Uint8Array(8 + payload.length);
  new DataView(bytes.buffer).setUint32(0, bytes.length);
  bytes.set([...type].map(char => char.charCodeAt(0)), 4);
  bytes.set(payload, 8);
  return bytes;
}

function concatBytes(parts) {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function syntheticMp4({ width = 1280, height = 720, timescale = 600, duration = 7200 } = {}) {
  const mvhdPayload = new Uint8Array(100);
  const mvhdView = new DataView(mvhdPayload.buffer);
  mvhdView.setUint32(12, timescale);
  mvhdView.setUint32(16, duration);
  const trak = (handler, trackWidth, trackHeight) => {
    const tkhdPayload = new Uint8Array(84);
    const tkhdView = new DataView(tkhdPayload.buffer);
    tkhdView.setUint32(76, trackWidth * 65536);
    tkhdView.setUint32(80, trackHeight * 65536);
    const hdlrPayload = new Uint8Array(24);
    hdlrPayload.set([...handler].map(char => char.charCodeAt(0)), 8);
    return mp4Box('trak', concatBytes([
      mp4Box('tkhd', tkhdPayload),
      mp4Box('mdia', mp4Box('hdlr', hdlrPayload))
    ]));
  };
  return concatBytes([
    mp4Box('ftyp', new Uint8Array([0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0])),
    mp4Box('moov', concatBytes([
      mp4Box('mvhd', mvhdPayload),
      trak('soun', 1920, 1080),
      trak('vide', width, height)
    ]))
  ]);
}

function probeDb(rows) {
  const calls = [];
  const db = {
    prepare(sql) {
      const statement = {
        bind(...bindings) {
          calls.push({ sql, bindings });
          return {
            async all() {
              if (sql.includes('FROM video_metadata_probe_queue')) return { results: rows };
              return { results: [{ video_id: rows[0]?.id ?? 1 }] };
            },
            async run() { return { meta: { changes: 1 } }; }
          };
        },
        async all() { return { results: [] }; }
      };
      return statement;
    }
  };
  return { db, calls };
}

const probeRow = (attemptCount = 0) => ({
  id: 42,
  url: 'https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/1280x720/a.mp4',
  attemptCount
});

test('parseMp4Metadata reads mvhd duration and the video trak dimensions', () => {
  assert.deepEqual(parseMp4Metadata(syntheticMp4()), {
    width: 1280, height: 720, durationMs: 12000
  });
  assert.deepEqual(parseMp4Metadata(new Uint8Array([1, 2, 3])), {
    width: null, height: null, durationMs: null
  });
});

test('probe queue persists parsed metadata and deletes the queue row', async () => {
  const bytes = syntheticMp4();
  const { db, calls } = probeDb([probeRow()]);
  const ranges = [];
  const fetchImpl = async (url, init) => {
    ranges.push(init.headers.Range);
    return new Response(bytes, {
      status: 206,
      headers: { 'content-range': `bytes 0-${bytes.length - 1}/900000` }
    });
  };
  const result = await processVideoMetadataProbeQueue({ DB: db }, fetchImpl);
  assert.deepEqual(result, { processed: 1, updated: 1, failed: 0, deleted: 1 });
  assert.deepEqual(ranges, ['bytes=0-262143']);
  const persist = calls.find(call => call.sql.includes('INSERT INTO video_metadata ('));
  const [item] = JSON.parse(persist.bindings[0]);
  assert.equal(item.width, 1280);
  assert.equal(item.height, 720);
  assert.equal(item.durationMs, 12000);
  assert.equal(item.sizeBytes, 900000);
  assert.equal(item.bitrateBps, 600000);
  assert.equal(item.nativeProbeComplete, true);
  assert.equal(item.analysisVersion, 'worker-mp4-probe-v1');
  assert.ok(calls.some(call => call.sql.startsWith('DELETE FROM video_metadata_probe_queue')
    && call.bindings[0] === 42));
});

test('probe queue deletes dead URLs and increments attempts on fetch failure', async () => {
  const dead = probeDb([probeRow()]);
  const deadResult = await processVideoMetadataProbeQueue(
    { DB: dead.db }, async () => new Response(null, { status: 404 }));
  assert.equal(deadResult.deleted, 1);
  assert.equal(deadResult.updated, 0);
  assert.ok(dead.calls.some(call => call.sql.startsWith('DELETE FROM video_metadata_probe_queue')));

  const failing = probeDb([probeRow(1)]);
  const failResult = await processVideoMetadataProbeQueue(
    { DB: failing.db }, async () => { throw new Error('network down'); });
  assert.equal(failResult.failed, 1);
  assert.ok(failing.calls.some(call => call.sql.includes('attempt_count = attempt_count + 1')));

  const poison = probeDb([probeRow(4)]);
  await processVideoMetadataProbeQueue(
    { DB: poison.db }, async () => new Response(null, { status: 503 }));
  assert.ok(poison.calls.some(call => call.sql.startsWith('DELETE FROM video_metadata_probe_queue')));
});

test('probe queue fetches the tail range when moov is not in the first chunk', async () => {
  const moov = syntheticMp4({ width: 640, height: 360 });
  const total = 600000;
  const { db, calls } = probeDb([probeRow()]);
  const ranges = [];
  const fetchImpl = async (url, init) => {
    ranges.push(init.headers.Range);
    if (ranges.length === 1) {
      return new Response(mp4Box('ftyp', new Uint8Array(8)), {
        status: 206,
        headers: { 'content-range': `bytes 0-262143/${total}` }
      });
    }
    // Tail ranges start mid-mdat; moov follows unaligned padding.
    return new Response(concatBytes([new Uint8Array(100), moov]), {
      status: 206,
      headers: { 'content-range': `bytes ${total - 262144}-${total - 1}/${total}` }
    });
  };
  const result = await processVideoMetadataProbeQueue({ DB: db }, fetchImpl);
  assert.equal(result.updated, 1);
  assert.deepEqual(ranges, ['bytes=0-262143', `bytes=${total - 262144}-${total - 1}`]);
  const persist = calls.find(call => call.sql.includes('INSERT INTO video_metadata ('));
  const [item] = JSON.parse(persist.bindings[0]);
  assert.equal(item.width, 640);
  assert.equal(item.height, 360);
  assert.equal(item.sizeBytes, total);
});

test('probe enqueue backs off after an empty scan with an empty queue', async () => {
  let scans = 0;
  let markerWrites = 0;
  const db = {
    prepare(sql) {
      if (sql.includes('AS empty_scan_at')) {
        return { async first() { return { count: 0, empty_scan_at: 0 }; } };
      }
      return {
        bind() {
          return {
            async run() {
              if (sql.includes('probe_empty_scan_at')) markerWrites += 1;
              else scans += 1;
              return { meta: { changes: 0 } };
            }
          };
        }
      };
    }
  };
  assert.equal(await enqueueVideoMetadataProbeTasks(db, '2026-12-17T00:00:00.000Z'), 0);
  assert.equal(scans, 1);
  assert.equal(markerWrites, 1);
  // The hourly liveness cadence stays inside the backoff window, so
  // the candidate scan is skipped entirely.
  assert.equal(await enqueueVideoMetadataProbeTasks(db, '2026-12-17T01:00:00.000Z'), 0);
  assert.equal(scans, 1);
  // After the window a fresh scan runs again.
  assert.equal(await enqueueVideoMetadataProbeTasks(db, '2026-12-17T06:01:00.000Z'), 0);
  assert.equal(scans, 2);
});

test('persisted empty-scan marker skips the scan in a fresh isolate', async () => {
  let scans = 0;
  const db = {
    prepare(sql) {
      if (sql.includes('AS empty_scan_at')) {
        return {
          async first() {
            return { count: 0, empty_scan_at: Date.parse('2026-12-17T00:00:00.000Z') };
          },
        };
      }
      return {
        bind() {
          return { async run() { scans += 1; return { meta: { changes: 0 } }; } };
        },
      };
    },
  };
  assert.equal(await enqueueVideoMetadataProbeTasks(db, '2026-12-17T03:00:00.000Z'), 0);
  assert.equal(scans, 0);
});

test('probe enqueue backs off after an empty scan even with a non-empty queue', async () => {
  let scans = 0;
  let markerWrites = 0;
  const db = {
    prepare(sql) {
      if (sql.includes('AS empty_scan_at')) {
        return { async first() { return { count: 5, empty_scan_at: 0 }; } };
      }
      return { bind() { return { async run() {
        if (sql.includes('probe_empty_scan_at')) markerWrites += 1; else scans += 1;
        return { meta: { changes: 0 } };
      } }; } };
    },
  };
  assert.equal(await enqueueVideoMetadataProbeTasks(db, '2026-12-18T00:00:00.000Z'), 0);
  assert.equal(scans, 1);
  assert.equal(markerWrites, 1);
  assert.equal(await enqueueVideoMetadataProbeTasks(db, '2026-12-18T01:00:00.000Z'), 0);
  assert.equal(scans, 1);
});
