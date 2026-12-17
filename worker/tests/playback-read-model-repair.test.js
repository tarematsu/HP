import assert from 'node:assert/strict';
import test from 'node:test';

import { repairPlaybackReadModels } from '../src/playback-read-model-repair.js';

function queueDb(canonicalMetadata, updates, metadataCalls = []) {
  return {
    batch() {},
    prepare(sql) {
      const statement = {
        bindings: [],
        bind(...bindings) { this.bindings = bindings; return this; },
        async all() {
          if (/FROM sh_queue_read_model_current/.test(sql)) {
            return { results: [{
              channel_id: 1,
              queue_json: JSON.stringify({ tracks: [{
                position: 0,
                spotify_id: 'sp1',
                isrc: 'JPX1',
                title: null,
                artist: null,
                thumbnail_url: null,
              }] }),
            }] };
          }
          if (/FROM sh_tracks/.test(sql) && /WHERE isrc IN/.test(sql)) {
            return {
              results: canonicalMetadata
                .filter((row) => this.bindings.includes(row.isrc))
                .map((row) => ({ track_id: row.track_id, isrc: row.isrc })),
            };
          }
          if (/FROM sh_tracks AS t|FROM sh_track_dictionary/.test(sql)) {
            metadataCalls.push({ sql, bindings: this.bindings });
            const wanted = new Set(this.bindings);
            const key = /WHERE t\.id IN/.test(sql)
              ? 'track_id'
              : (/WHERE isrc IN/.test(sql) ? 'isrc' : 'spotify_id');
            const rows = canonicalMetadata.filter((row) => wanted.has(row[key]));
            return {
              results: /FROM sh_track_dictionary/.test(sql)
                ? rows.map((row) => ({ ...row, track_id: null }))
                : rows,
            };
          }
          return { results: [] };
        },
        async run() {
          updates.push({ sql, bindings: this.bindings });
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
}

function forbiddenDb(calls) {
  return {
    prepare(sql) {
      calls.push(sql);
      throw new Error('BUDDIES_DB must not supplement a working canonical owner');
    },
  };
}

test('metadata sync repairs an already persisted sparse playback queue', async () => {
  const updates = [];
  const metadataCalls = [];
  const db = queueDb([{
    track_id: 1,
    spotify_id: 'sp1',
    isrc: 'JPX1',
    title: 'Song',
    artist: 'Artist',
    thumbnail_url: 'https://img.example/cover.jpg',
    fetched_at: 10,
  }], updates, metadataCalls);

  const result = await repairPlaybackReadModels({ MINUTE_DB: db });

  assert.deepEqual(result, { repaired: 1, skipped: false });
  assert.equal(updates.length, 1);
  assert.equal(metadataCalls.length, 2);
  assert.match(metadataCalls[0].sql, /FROM sh_track_dictionary/);
  assert.match(metadataCalls[0].sql, /WHERE isrc IN/);
  assert.match(metadataCalls[1].sql, /FROM sh_tracks AS t/);
  const saved = JSON.parse(updates[0].bindings[0]);
  assert.deepEqual(saved.tracks[0], {
    position: 0,
    track_id: 1,
    spotify_id: 'sp1',
    isrc: 'JPX1',
    title: 'Song',
    artist: 'Artist',
    album_name: null,
    thumbnail_url: 'https://img.example/cover.jpg',
  });
});

test('playback repair does not blend BUDDIES metadata into an available canonical owner', async () => {
  const updates = [];
  const sourceCalls = [];
  const minuteDb = queueDb([{
    track_id: 1,
    spotify_id: 'sp1',
    isrc: 'JPX1',
    title: 'Canonical Song',
    artist: 'Canonical Artist',
    thumbnail_url: 'https://img.example/canonical.jpg',
    fetched_at: 20,
  }], updates);

  const result = await repairPlaybackReadModels({
    MINUTE_DB: minuteDb,
    BUDDIES_DB: forbiddenDb(sourceCalls),
  });

  assert.deepEqual(result, { repaired: 1, skipped: false });
  assert.deepEqual(sourceCalls, []);
  const saved = JSON.parse(updates[0].bindings[0]);
  assert.equal(saved.tracks[0].track_id, 1);
  assert.equal(saved.tracks[0].title, 'Canonical Song');
  assert.equal(saved.tracks[0].artist, 'Canonical Artist');
  assert.equal(saved.tracks[0].thumbnail_url, 'https://img.example/canonical.jpg');
});

test('playback repair scans incomplete tracks once and preserves first-seen unique keys', async () => {
  const metadataCalls = [];
  const queue = {
    tracks: [
      {
        spotify_id: 'complete',
        isrc: 'DONE1',
        title: 'Complete',
        artist: 'Artist',
        thumbnail_url: 'https://img.example/complete.jpg',
      },
      { spotify_id: 'sp1', isrc: 'jpx1', title: null, artist: null, thumbnail_url: null },
      { spotify_id: 'sp1', isrc: 'JPX1', title: null, artist: null, thumbnail_url: null },
      { spotify_id: null, isrc: 'jpx2', title: null, artist: null, thumbnail_url: null },
      { spotify_id: 'sp2', isrc: null, title: null, artist: null, thumbnail_url: null },
    ],
  };
  const minuteDb = {
    prepare(sql) {
      const statement = {
        bindings: [],
        bind(...bindings) { this.bindings = bindings; return this; },
        async all() {
          if (/FROM sh_queue_read_model_current/.test(sql)) {
            return { results: [{ channel_id: 1, queue_json: JSON.stringify(queue) }] };
          }
          metadataCalls.push(this.bindings);
          return { results: [] };
        },
      };
      return statement;
    },
  };

  const result = await repairPlaybackReadModels({ MINUTE_DB: minuteDb });

  assert.deepEqual(result, { repaired: 0, skipped: false });
  assert.deepEqual(metadataCalls, [['JPX1', 'JPX2'], ['JPX1', 'JPX2'], ['sp1', 'sp2'], ['sp1', 'sp2']]);
});

function completeQueueDb(calls, updates) {
  const complete = {
    track_id: 1,
    spotify_id: 'sp1',
    isrc: 'JPX1',
    title: 'Song',
    artist: 'Artist',
    thumbnail_url: 'https://img.example/cover.jpg',
  };
  return {
    batch() {},
    prepare(sql) {
      calls.push(sql);
      const statement = {
        bindings: [],
        bind(...bindings) { this.bindings = bindings; return this; },
        async all() {
          if (/FROM sh_queue_read_model_current/.test(sql)) {
            return { results: [{ channel_id: 1, queue_json: JSON.stringify({ tracks: [complete] }) }] };
          }
          return { results: [] };
        },
        async first() {
          if (/sh_pages_payload_read_model/.test(sql)) {
            return { payload_json: JSON.stringify({ ranking: [{ ...complete, like_count: 3 }] }) };
          }
          return null;
        },
        async run() {
          updates.push({ sql, bindings: this.bindings });
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
}

test('event-scoped repair skips canonical probes for complete queue and ranking rows', async () => {
  const calls = [];
  const updates = [];
  const db = completeQueueDb(calls, updates);

  const result = await repairPlaybackReadModels(
    { MINUTE_DB: db },
    { fullCanonicalize: false },
  );

  assert.deepEqual(result, { repaired: 0, skipped: false });
  assert.deepEqual(updates, []);
  assert.equal(calls.length, 2);
  assert.match(calls[0], /FROM sh_queue_read_model_current/);
  assert.match(calls[1], /FROM sh_pages_payload_read_model/);
});

test('event-scoped repair still repairs a sparse persisted queue', async () => {
  const updates = [];
  const db = queueDb([{
    track_id: 1,
    spotify_id: 'sp1',
    isrc: 'JPX1',
    title: 'Song',
    artist: 'Artist',
    thumbnail_url: 'https://img.example/cover.jpg',
    fetched_at: 10,
  }], updates);

  const result = await repairPlaybackReadModels(
    { MINUTE_DB: db },
    { fullCanonicalize: false },
  );

  assert.deepEqual(result, { repaired: 1, skipped: false });
  assert.equal(updates.length, 1);
});

test('full repair still canonicalizes complete rows after a metadata save', async () => {
  const calls = [];
  const updates = [];
  const db = completeQueueDb(calls, updates);

  const result = await repairPlaybackReadModels({ MINUTE_DB: db });

  assert.deepEqual(result, { repaired: 0, skipped: false });
  assert.ok(calls.some((sql) => /FROM sh_tracks AS t[\s\S]*WHERE t\.id IN/.test(sql)));
  assert.ok(calls.every((sql) => !/sh_track_canonical_metadata/.test(sql)));
});

test('event-scoped repair canonicalizes only incomplete rows of a mixed queue', async () => {
  const canonicalBindings = [];
  const updates = [];
  const complete = {
    track_id: 1, spotify_id: 'sp1', isrc: 'JPX1', title: 'Song',
    artist: 'Artist', thumbnail_url: 'https://img.example/cover.jpg',
  };
  const sparse = {
    track_id: 2, spotify_id: 'sp2', isrc: 'JPX2', title: null,
    artist: null, thumbnail_url: null,
  };
  const db = {
    batch() {},
    prepare(sql) {
      const statement = {
        bindings: [],
        bind(...bindings) { this.bindings = bindings; return this; },
        async all() {
          if (/FROM sh_queue_read_model_current/.test(sql)) {
            return { results: [{
              channel_id: 1,
              queue_json: JSON.stringify({ tracks: [complete, sparse] }),
            }] };
          }
          if (/WHERE t\.id IN/.test(sql)) {
            canonicalBindings.push(this.bindings);
            return { results: this.bindings.includes(2) ? [{
              track_id: 2, spotify_id: 'sp2', isrc: 'JPX2', title: 'Two',
              artist: 'Artist', thumbnail_url: 'https://img.example/two.jpg',
            }] : [] };
          }
          return { results: [] };
        },
        async first() { return null; },
        async run() {
          updates.push({ sql, bindings: this.bindings });
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };

  const result = await repairPlaybackReadModels(
    { MINUTE_DB: db },
    { fullCanonicalize: false },
  );

  assert.deepEqual(result, { repaired: 1, skipped: false });
  assert.ok(canonicalBindings.length > 0);
  assert.ok(canonicalBindings.every((bindings) => !bindings.includes(1)));
  const saved = JSON.parse(updates[0].bindings[0]);
  assert.deepEqual(saved.tracks[0], complete);
  assert.equal(saved.tracks[1].title, 'Two');
});
