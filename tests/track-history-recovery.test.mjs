import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TRACK_HISTORY_GRACE_MS,
  TRACK_HISTORY_SQL,
} from '../site/functions/lib/track-history-restored-handler.js';
import { addTracks, createDatabase } from './helpers/track-history-db.mjs';

function addQueueSnapshot(db, { start, observed, paused = 0, station = 1 }) {
  db.prepare(`
    INSERT INTO sh_queue_snapshots (
      observed_at,station_id,queue_id,start_time,is_paused,raw_json
    ) VALUES (?, ?, 1, ?, ?, '{}')
  `).run(observed, station, start, paused);
}

function addChannelSnapshot(db, {
  observed,
  station = 1,
  launched = 1,
  broadcasting = 1,
}) {
  db.prepare(`
    INSERT INTO sh_channel_snapshots (
      observed_at,station_id,is_launched,is_broadcasting
    ) VALUES (?, ?, ?, ?)
  `).run(observed, station, launched, broadcasting);
}

function queryTracks(db, from, to, limit = 100000) {
  const fromTs = Date.parse(`${from}T00:00:00Z`);
  const toTs = Date.parse(`${to}T00:00:00Z`) + 86400000;
  return db.prepare(TRACK_HISTORY_SQL).all(
    toTs,
    fromTs - TRACK_HISTORY_GRACE_MS, toTs,
    fromTs - TRACK_HISTORY_GRACE_MS, toTs,
    fromTs - TRACK_HISTORY_GRACE_MS, toTs,
    toTs,
    TRACK_HISTORY_GRACE_MS,
    fromTs, toTs,
    fromTs, toTs,
    limit,
  );
}

test('restores sparse historical queue reachability from channel snapshots', () => {
  const db = createDatabase();
  const start = Date.parse('2026-06-30T00:00:00Z');
  addTracks(db, { start, count: 20, spotifyId: (position) => `spotify-1-${start}-${position}` });
  addQueueSnapshot(db, { start, observed: start + 60_000 });
  addChannelSnapshot(db, { observed: start + 30 * 60_000 });

  const rows = queryTracks(db, '2026-06-30', '2026-06-30');

  assert.equal(rows.length, 12);
  assert.equal(rows.at(-1).position, 11);
});

test('counts only active time before a queue remains paused', () => {
  const db = createDatabase();
  const start = Date.parse('2026-06-30T00:00:00Z');
  addTracks(db, { start, count: 20, spotifyId: (position) => `spotify-1-${start}-${position}` });
  addQueueSnapshot(db, { start, observed: start + 60_000 });
  addQueueSnapshot(db, { start, observed: start + 10 * 60_000, paused: 1 });
  addChannelSnapshot(db, { observed: start + 30 * 60_000 });

  const rows = queryTracks(db, '2026-06-30', '2026-06-30');

  assert.deepEqual(rows.map((row) => row.position), [0, 1, 2, 3]);
});

test('does not use inactive channel observations as playback evidence', () => {
  const db = createDatabase();
  const start = Date.parse('2026-06-30T00:00:00Z');
  addTracks(db, { start, count: 20, spotifyId: (position) => `spotify-1-${start}-${position}` });
  addQueueSnapshot(db, { start, observed: start + 60_000 });
  addChannelSnapshot(db, {
    observed: start + 30 * 60_000,
    launched: 0,
    broadcasting: 0,
  });

  const rows = queryTracks(db, '2026-06-30', '2026-06-30');

  assert.deepEqual(rows.map((row) => row.position), [0, 1, 2]);
});

test('stops old queue reconstruction at the next queue start', () => {
  const db = createDatabase();
  const first = Date.parse('2026-06-30T00:00:00Z');
  const second = first + 15 * 60_000;
  addTracks(db, { start: first, count: 20, spotifyId: (position) => `spotify-1-${first}-${position}` });
  addQueueSnapshot(db, { start: first, observed: first + 60_000 });
  addTracks(db, { start: second, count: 2, spotifyId: (position) => `spotify-1-${second}-${position}` });
  addQueueSnapshot(db, { start: second, observed: second + 60_000 });
  addChannelSnapshot(db, { observed: first + 30 * 60_000 });

  const rows = queryTracks(db, '2026-06-30', '2026-06-30');
  const firstQueueRows = rows.filter((row) => String(row.spotify_id).includes(String(first)));

  assert.deepEqual(firstQueueRows.map((row) => row.position), [0, 1, 2]);
});
