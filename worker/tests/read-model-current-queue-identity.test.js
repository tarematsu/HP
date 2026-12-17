import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import {
  attachPlaybackReadModelTrackMetadata,
  loadPlaybackReadModelTrackMetadata,
} from '../src/read-model-stationhead-metadata.js';

function database(calls) {
  return {
    prepare(sql) {
      const statement = {
        bindings: [],
        bind(...bindings) {
          this.bindings = bindings;
          return this;
        },
        async all() {
          calls.push({ sql, bindings: this.bindings });
          if (/JOIN sh_queue_revision_items/.test(sql)) {
            return { results: [{
              position: 0,
              queue_track_id: 9001,
              stationhead_track_id: 77,
              spotify_id: null,
              isrc: null,
              fetched_at: 100,
            }] };
          }
          if (/FROM sh_tracks/.test(sql) && /WHERE isrc IN/.test(sql)) {
            return { results: [{ track_id: 77, isrc: 'JPABC770001' }] };
          }
          if (/FROM sh_tracks(?! AS t)/.test(sql)) {
            return { results: [{
              stationhead_track_id: 77,
              spotify_id: 'spotify-77',
              isrc: 'JPABC770001',
              title: null,
              artist: null,
              fetched_at: 200,
            }] };
          }
          if (/FROM sh_tracks AS t/.test(sql)) {
            return { results: [{
              track_id: 77,
              spotify_id: 'spotify-77',
              isrc: 'JPABC770001',
              title: 'Resolved Current Song',
              artist: 'Resolved Current Artist',
              thumbnail_url: 'https://img.example/current.jpg',
              fetched_at: 300,
            }] };
          }
          return { results: [] };
        },
      };
      return statement;
    },
  };
}

test('current placeholder track resolves identity by position and presentation from canonical metadata', async () => {
  const calls = [];
  const queue = {
    tracks: [{
      position: 0,
      queue_track_id: null,
      stationhead_track_id: null,
      spotify_id: null,
      isrc: null,
      title: '曲名不明',
      artist: 'アーティスト不明',
      thumbnail_url: null,
      duration_ms: 238000,
    }],
  };

  const rows = await loadPlaybackReadModelTrackMetadata({ MINUTE_DB: database(calls) }, queue.tracks);
  const hydrated = attachPlaybackReadModelTrackMetadata(queue, rows);

  assert.equal(hydrated.tracks[0].queue_track_id, 9001);
  assert.equal(hydrated.tracks[0].stationhead_track_id, 77);
  assert.equal(hydrated.tracks[0].spotify_id, 'spotify-77');
  assert.equal(hydrated.tracks[0].isrc, 'JPABC770001');
  assert.equal(hydrated.tracks[0].title, 'Resolved Current Song');
  assert.equal(hydrated.tracks[0].artist, 'Resolved Current Artist');
  assert.equal(hydrated.tracks[0].thumbnail_url, 'https://img.example/current.jpg');
  // MINUTE branch ranks revisions directly; it must not touch the
  // sh_queue_items VIEW (which ranks every complete revision).
  const queueCall = calls.find((call) => /sh_queue_revisions/.test(call.sql));
  assert.ok(queueCall);
  assert.match(queueCall.sql, /JOIN sh_queue_revision_items/);
  assert.match(queueCall.sql, /r\.queue_start_time=l\.start_time AND r\.station_id=l\.station_id/);
  assert.match(queueCall.sql, /r\.status='complete'/);
  assert.match(queueCall.sql, /PARTITION BY r\.channel_id,COALESCE\(r\.station_id,-1\),r\.queue_start_time/);
  assert.match(queueCall.sql, /ORDER BY r\.effective_at DESC,r\.id DESC/);
  assert.match(queueCall.sql, /r\.rn=1 AND i\.position IN \(\?\)/);
  assert.doesNotMatch(queueCall.sql, /sh_queue_items/);
  assert.deepEqual(queueCall.bindings, [0]);
  assert.ok(calls.some((call) => /FROM sh_tracks/.test(call.sql)));
  assert.ok(calls.some((call) => /FROM sh_tracks AS t/.test(call.sql)));
  assert.equal(calls.some((call) => /FROM sh_track_metadata/.test(call.sql)), false);
});

function placeholderTracks(positions) {
  return positions.map((position) => ({
    position,
    queue_track_id: null,
    stationhead_track_id: null,
    spotify_id: null,
    isrc: null,
    title: '曲名不明',
    artist: 'アーティスト不明',
    thumbnail_url: null,
  }));
}

function capturingDatabase(calls) {
  return {
    prepare(sql) {
      return {
        bind(...bindings) {
          calls.push({ sql, bindings });
          return this;
        },
        async all() { return { results: [] }; },
      };
    },
  };
}

test('Buddies branch keeps reading the sh_queue_items table without track_id', async () => {
  const minuteCalls = [];
  const buddiesCalls = [];
  await loadPlaybackReadModelTrackMetadata({
    MINUTE_DB: capturingDatabase(minuteCalls),
    BUDDIES_DB: capturingDatabase(buddiesCalls),
  }, placeholderTracks([0]));

  assert.equal(buddiesCalls.length, 1);
  assert.match(buddiesCalls[0].sql, /JOIN sh_queue_items q/);
  assert.match(buddiesCalls[0].sql, /SELECT NULL AS track_id/);
  assert.doesNotMatch(buddiesCalls[0].sql, /sh_queue_revisions/);
  assert.match(minuteCalls[0].sql, /SELECT i\.track_id AS track_id/);
});

test('MINUTE direct ranked query returns the same rows as the sh_queue_items VIEW form', async () => {
  const calls = [];
  await loadPlaybackReadModelTrackMetadata(
    { MINUTE_DB: capturingDatabase(calls) },
    placeholderTracks([0, 2]),
  );
  const directSql = calls[0].sql;
  assert.deepEqual(calls[0].bindings, [0, 2]);

  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE sh_queue_current (station_id INTEGER, start_time INTEGER, observed_at INTEGER);
    CREATE TABLE sh_queue_revisions (
      id INTEGER PRIMARY KEY, channel_id INTEGER, station_id INTEGER,
      queue_id INTEGER, queue_start_time INTEGER, effective_at INTEGER, status TEXT
    );
    CREATE TABLE sh_queue_revision_items (
      revision_id INTEGER, position INTEGER, track_id INTEGER,
      queue_track_id INTEGER, stationhead_track_id INTEGER,
      spotify_id TEXT, isrc TEXT
    );
    -- Latest current queue is station 99 / start 1000.
    INSERT INTO sh_queue_current VALUES (88, 500, 4000), (99, 1000, 5000);
    INSERT INTO sh_queue_revisions VALUES
      (1, 46, 99, 7, 1000, 3000, 'complete'),
      (2, 46, 99, 7, 1000, 4000, 'complete'),
      (3, 46, 99, 7, 1000, 4500, 'pending'),
      (4, 47, 99, 8, 1000, 3500, 'complete'),
      (5, 46, 88, 9, 500, 4900, 'complete'),
      (6, 46, NULL, 7, 1000, 4800, 'complete'),
      (7, 46, 99, 7, 2000, 4950, 'complete');
  `);
  const item = db.prepare('INSERT INTO sh_queue_revision_items VALUES (?,?,?,?,?,?,?)');
  for (const revisionId of [1, 2, 3, 4, 5, 6, 7]) {
    for (const position of [0, 1, 2]) {
      item.run(
        revisionId, position,
        revisionId * 100 + position, revisionId * 1000 + position,
        revisionId * 10 + position, `sp-${revisionId}-${position}`,
        `JPTEST${revisionId}${position}`,
      );
    }
  }
  // Migration 066 VIEW shape, reduced to the columns this reader selects.
  db.exec(`
    CREATE VIEW sh_queue_items AS
    WITH ranked_revisions AS (
      SELECT r.*,
        ROW_NUMBER() OVER (
          PARTITION BY r.channel_id,COALESCE(r.station_id,-1),r.queue_start_time
          ORDER BY r.effective_at DESC,r.id DESC
        ) AS revision_rank
      FROM sh_queue_revisions r
      WHERE r.status='complete' AND r.queue_start_time IS NOT NULL
    )
    SELECT r.effective_at AS observed_at, r.station_id,
      r.queue_start_time AS start_time, i.position, i.track_id,
      i.queue_track_id, i.stationhead_track_id, i.spotify_id, i.isrc
    FROM ranked_revisions r
    JOIN sh_queue_revision_items i ON i.revision_id=r.id
    WHERE r.revision_rank=1;
  `);
  const viewSql = `WITH latest_queue AS (
        SELECT station_id,start_time
        FROM sh_queue_current
        WHERE station_id IS NOT NULL AND start_time IS NOT NULL
        ORDER BY observed_at DESC
        LIMIT 1
      )
      SELECT q.track_id AS track_id,
        q.position,q.queue_track_id,q.stationhead_track_id,q.spotify_id,q.isrc,
        NULL AS title,NULL AS artist,NULL AS album_name,NULL AS thumbnail_url,
        q.observed_at AS fetched_at
      FROM latest_queue l
      JOIN sh_queue_items q
        ON q.station_id=l.station_id AND q.start_time=l.start_time
      WHERE q.position IN (?,?)
      ORDER BY q.observed_at DESC`;
  const sortRows = (rows) => rows
    .map((row) => ({ ...row }))
    .sort((a, b) => b.fetched_at - a.fetched_at
      || a.position - b.position || a.track_id - b.track_id);
  const directRows = sortRows(db.prepare(directSql).all(0, 2));
  const viewRows = sortRows(db.prepare(viewSql).all(0, 2));
  assert.deepEqual(directRows, viewRows);
  // Latest complete revision per channel (2 for ch46, 4 for ch47); pending,
  // other-station/start and NULL-station revisions never surface.
  assert.deepEqual(directRows.map((row) => [row.track_id, row.position, row.fetched_at]), [
    [200, 0, 4000], [202, 2, 4000], [400, 0, 3500], [402, 2, 3500],
  ]);
  db.close();
});
