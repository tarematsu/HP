import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeVideoMetadataPayload,
  persistVideoMetadata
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
      analysisVersion: 'local-v1'
    }]
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].classification, 'anime');
  assert.equal(items[0].analysisState, 'complete');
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
  assert.equal(captured.bindings.length, 3);
});
