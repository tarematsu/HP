import assert from 'node:assert/strict';
import test from 'node:test';

import { persistHostEvent } from '../../packages/sh-shared/host-ingest.mjs';
import { ingestOptimizedBody } from '../../packages/sh-shared/ingest.mjs';
import { FakeD1Database } from './helpers/fake-d1.js';

const env = (db) => ({ DB: db, OTHER_DB: db, INGEST_SECRET: 'test-key' });

test('queue ingest claims, snapshots and writes changed tracks in one request flow', async () => {
  const db = new FakeD1Database();
  const body = await ingestOptimizedBody(env(db), {
      type: 'queue',
      collector_id: 'integration-collector',
      observed_at: 1_751_500_100_000,
      data: {
        station_id: 3328626,
        queue_id: 41,
        start_time: 1_751_500_000_000,
        is_paused: false,
        tracks: [{
          position: 0,
          queue_track_id: 100,
          stationhead_track_id: 200,
          spotify_id: 'spotify-1',
          isrc: 'JPABC1234567',
          duration_ms: 180_000,
          bite_count: 15,
          raw: { source: 'integration' },
        }],
      },
    });

  assert.equal(body.ok, true);
  assert.equal(body.accepted, true);
  assert.equal(body.duplicate, false);
  assert.equal(body.queue_inspected, true);
  assert.equal(body.queue_items_written, 1);
  assert.equal(body.like_observations_written, 1);
  assert.equal(db.callsMatching(/INSERT INTO sh_ingest_claims/, 'run').length, 1);
  assert.equal(db.callsMatching(/INSERT INTO sh_queue_snapshots/, 'run').length, 1);
  assert.equal(db.callsMatching(/INSERT INTO sh_queue_items/, 'run').length, 1);
  assert.equal(db.callsMatching(/INSERT INTO sh_track_like_current/, 'run').length, 1);
  assert.equal(db.callsMatching(/INSERT INTO sh_track_like_observations/, 'run').length, 1);
});

test('queue ingest keeps accepting checkpoint writes without forcing duplicate claims', async () => {
  const observedAt = 1_751_500_160_000;
  const db = new FakeD1Database();
  const body = await ingestOptimizedBody(env(db), {
      type: 'queue',
      collector_id: 'integration-collector',
      observed_at: observedAt,
      data: {
        station_id: 3328626,
        queue_id: 41,
        start_time: 1_751_500_000_000,
        is_paused: false,
        tracks: [{
          position: 0,
          queue_track_id: 100,
          stationhead_track_id: 200,
          spotify_id: 'spotify-1',
          isrc: 'JPABC1234567',
          duration_ms: 180_000,
          bite_count: 15,
        }],
      },
    });

  assert.equal(body.accepted, true);
  assert.equal(body.duplicate, false);
  assert.equal(body.queue_inspected, true);
  assert.equal(body.queue_items_written, 1);
  assert.equal(body.like_observations_written, 1);
  assert.equal(db.callsMatching(/sh_ingest_claims/, 'run').length, 1);
  assert.equal(db.callsMatching(/INSERT INTO sh_queue_items/, 'run').length, 1);
  assert.equal(db.callsMatching(/INSERT INTO sh_track_like_observations/, 'run').length, 1);
});

test('host snapshot ingest creates a claim and persists one session observation', async () => {
  const db = new FakeD1Database();
  const body = await persistHostEvent(env(db), {
      type: 'solo_station_snapshot',
      collector_id: 'integration-collector',
      observed_at: 1_751_500_200_000,
      data: {
        session_id: 9001,
        station_id: 3328626,
        broadcast_id: 81,
        is_broadcasting: true,
        status: 'live',
        listener_count: 123,
        total_listens: 456,
        handle: 'sakurazaka46jp',
      },
    });

  assert.equal(body.ok, true);
  assert.equal(body.accepted, true);
  assert.equal(db.callsMatching(/INSERT INTO sh_ingest_claims/, 'run').length, 1);
  assert.equal(db.callsMatching(/INSERT INTO sh_host_station_snapshots/, 'run').length, 1);
});

test('solo websocket raw event ingestion is permanently retired', async () => {
  const db = new FakeD1Database();
  const body = await persistHostEvent(env(db), {
      type: 'solo_ws_event',
      observed_at: 1_751_500_300_000,
      data: { session_id: 9001, station_id: 3328626, event: 'listenerCount', data: { count: 321 } },
    });
  assert.deepEqual(body, {
    ok: false,
    status: 410,
    error: 'raw solo event ingestion retired',
  });
  assert.equal(db.callsMatching(/sh_host_raw_events/).length, 0);
});
