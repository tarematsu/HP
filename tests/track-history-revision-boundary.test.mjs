import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TRACK_HISTORY_GRACE_MS,
  TRACK_HISTORY_SQL,
} from '../site/functions/lib/track-history-restored-handler.js';
import { createDatabase } from './helpers/track-history-db.mjs';

function addQueue(db, { start, tracks, evidenceAt = start, station = 1, queueId = start }) {
  const insert = db.prepare(`INSERT INTO sh_queue_items (
    observed_at,station_id,queue_id,start_time,position,queue_track_id,
    stationhead_track_id,spotify_id,isrc,duration_ms,raw_json
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  tracks.forEach((track, position) => insert.run(
    start,
    station,
    queueId,
    start,
    position,
    track.queueTrackId ?? position + 1,
    track.stationheadTrackId ?? null,
    track.spotifyId ?? null,
    track.isrc ?? null,
    track.duration,
    JSON.stringify({ title: track.title || track.spotifyId, artist: 'Artist' }),
  ));
  db.prepare(`INSERT INTO sh_queue_snapshots (
    observed_at,station_id,queue_id,start_time,is_paused,raw_json
  ) VALUES (?,?,?,?,0,'{}')`).run(evidenceAt, station, queueId, start);
}

function queryTracks(db, day) {
  const fromTs = Date.parse(`${day}T00:00:00Z`);
  const toTs = fromTs + 86400000;
  return db.prepare(TRACK_HISTORY_SQL).all(
    toTs,
    fromTs - TRACK_HISTORY_GRACE_MS, toTs,
    fromTs - TRACK_HISTORY_GRACE_MS, toTs,
    fromTs - TRACK_HISTORY_GRACE_MS, toTs,
    toTs,
    TRACK_HISTORY_GRACE_MS,
    fromTs, toTs,
    fromTs, toTs,
    1000,
  );
}

test('does not count a playing track again and preserves the next track wall time', () => {
  const db = createDatabase();
  const firstStart = Date.parse('2026-07-18T12:00:00Z');
  const secondStart = firstStart + 60_000;

  addQueue(db, {
    start: firstStart,
    tracks: [
      { spotifyId: 'song-a', queueTrackId: 101, duration: 3 * 60_000 },
      { spotifyId: 'removed-song', queueTrackId: 102, duration: 3 * 60_000 },
    ],
  });
  addQueue(db, {
    start: secondStart,
    evidenceAt: secondStart + 4 * 60_000,
    tracks: [
      { spotifyId: 'song-a', queueTrackId: 201, duration: 3 * 60_000 },
      { spotifyId: 'replacement-song', queueTrackId: 202, duration: 3 * 60_000 },
    ],
  });

  const rows = queryTracks(db, '2026-07-18');
  const byId = new Map(rows.map((row) => [row.spotify_id, row]));

  assert.equal(byId.get('song-a').play_count, 1);
  assert.equal(byId.get('replacement-song').played_at, firstStart + 3 * 60_000);
  assert.equal(byId.has('removed-song'), false);
});

test('preserves the original playback origin across multiple queue changes', () => {
  const db = createDatabase();
  const firstStart = Date.parse('2026-07-18T12:00:00Z');
  const secondStart = firstStart + 60_000;
  const thirdStart = firstStart + 2 * 60_000;

  addQueue(db, {
    start: firstStart,
    tracks: [
      { spotifyId: 'song-a', queueTrackId: 101, duration: 4 * 60_000 },
      { spotifyId: 'removed-one', duration: 60_000 },
    ],
  });
  addQueue(db, {
    start: secondStart,
    tracks: [
      { spotifyId: 'song-a', queueTrackId: 201, duration: 4 * 60_000 },
      { spotifyId: 'removed-two', duration: 60_000 },
    ],
  });
  addQueue(db, {
    start: thirdStart,
    evidenceAt: thirdStart + 3 * 60_000,
    tracks: [
      { spotifyId: 'song-a', queueTrackId: 301, duration: 4 * 60_000 },
      { spotifyId: 'replacement-song', duration: 60_000 },
    ],
  });

  const rows = queryTracks(db, '2026-07-18');
  const byId = new Map(rows.map((row) => [row.spotify_id, row]));

  assert.equal(byId.get('song-a').play_count, 1);
  assert.equal(byId.get('replacement-song').played_at, firstStart + 4 * 60_000);
  assert.equal(byId.has('removed-one'), false);
  assert.equal(byId.has('removed-two'), false);
});

test('uses active playback progress when a pause crosses the queue boundary', () => {
  const db = createDatabase();
  const firstStart = Date.parse('2026-07-18T12:00:00Z');
  const secondStart = firstStart + 2 * 60_000;

  addQueue(db, {
    start: firstStart,
    tracks: [
      { spotifyId: 'song-a', queueTrackId: 101, duration: 3 * 60_000 },
      { spotifyId: 'removed-song', duration: 60_000 },
    ],
  });
  db.prepare(`INSERT INTO sh_queue_snapshots (
    observed_at,station_id,queue_id,start_time,is_paused,raw_json
  ) VALUES (?,?,?,?,1,'{}')`).run(firstStart + 60_000, 1, firstStart, firstStart);
  addQueue(db, {
    start: secondStart,
    evidenceAt: secondStart + 4 * 60_000,
    tracks: [
      { spotifyId: 'song-a', queueTrackId: 201, duration: 3 * 60_000 },
      { spotifyId: 'replacement-song', duration: 60_000 },
    ],
  });

  const rows = queryTracks(db, '2026-07-18');
  const byId = new Map(rows.map((row) => [row.spotify_id, row]));

  assert.equal(byId.get('song-a').play_count, 1);
  assert.equal(byId.get('replacement-song').played_at, secondStart + 2 * 60_000);
  assert.equal(byId.has('removed-song'), false);
});

test('still counts the same song twice when the first play ended at the boundary', () => {
  const db = createDatabase();
  const firstStart = Date.parse('2026-07-18T12:00:00Z');
  const secondStart = firstStart + 60_000;

  addQueue(db, {
    start: firstStart,
    tracks: [{ spotifyId: 'song-a', queueTrackId: 101, duration: 60_000 }],
  });
  addQueue(db, {
    start: secondStart,
    tracks: [{ spotifyId: 'song-a', queueTrackId: 201, duration: 60_000 }],
  });

  const rows = queryTracks(db, '2026-07-18');

  assert.equal(rows.length, 1);
  assert.equal(rows[0].spotify_id, 'song-a');
  assert.equal(rows[0].play_count, 2);
});
