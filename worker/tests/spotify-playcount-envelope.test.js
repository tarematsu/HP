import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { sqliteD1 } from './helpers/sqlite-d1.js';

import { processSpotifyPlaycountBatch } from '../src/spotify-playcount-consumer.js';

function createDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE sh_spotify_collection_runs (
      snapshot_date TEXT PRIMARY KEY, status TEXT NOT NULL, attempt_no INTEGER NOT NULL DEFAULT 1,
      run_token TEXT NOT NULL, albums_queued INTEGER NOT NULL DEFAULT 0,
      albums_completed INTEGER NOT NULL DEFAULT 0, catalog_total INTEGER NOT NULL DEFAULT 0,
      catalog_completed INTEGER NOT NULL DEFAULT 0, tracks_collected INTEGER NOT NULL DEFAULT 0,
      errors INTEGER NOT NULL DEFAULT 0, started_at INTEGER NOT NULL DEFAULT 1,
      attempt_started_at INTEGER NOT NULL DEFAULT 1, completed_at INTEGER,
      updated_at INTEGER NOT NULL DEFAULT 1, last_error TEXT
    );
    CREATE TABLE sh_spotify_collection_album_runs (
      snapshot_date TEXT NOT NULL, run_token TEXT NOT NULL, album_id TEXT NOT NULL,
      status TEXT NOT NULL, track_count INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT, updated_at INTEGER NOT NULL,
      PRIMARY KEY (snapshot_date,album_id)
    );
    CREATE TABLE sh_spotify_tracks (
      track_id TEXT PRIMARY KEY, album_id TEXT NOT NULL, name TEXT NOT NULL DEFAULT '',
      disc_number INTEGER, track_number INTEGER, duration_ms INTEGER,
      artists_json TEXT NOT NULL DEFAULT '[]', updated_at INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE sh_spotify_track_targets (
      track_id TEXT NOT NULL, artist_key TEXT NOT NULL, PRIMARY KEY (track_id,artist_key)
    );
    CREATE INDEX idx_sh_spotify_track_targets_artist
      ON sh_spotify_track_targets (artist_key,track_id);
    CREATE TABLE sh_spotify_releases (
      album_id TEXT PRIMARY KEY, release_date TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE sh_spotify_release_targets (
      album_id TEXT NOT NULL, artist_key TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (album_id,artist_key)
    );
    CREATE TABLE sh_spotify_track_aliases (
      source_track_id TEXT PRIMARY KEY, song_key TEXT NOT NULL DEFAULT '',
      canonical_track_id TEXT NOT NULL, stationhead_track_id INTEGER,
      first_seen_at INTEGER NOT NULL DEFAULT 1, last_seen_at INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX idx_sh_spotify_track_aliases_canonical
      ON sh_spotify_track_aliases (canonical_track_id,source_track_id);
    CREATE INDEX idx_sh_spotify_track_aliases_source_cover
      ON sh_spotify_track_aliases (source_track_id,song_key,canonical_track_id,last_seen_at);
    CREATE TABLE sh_spotify_song_identities (
      song_key TEXT PRIMARY KEY, canonical_track_id TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE sh_spotify_playcount_candidates (
      snapshot_date TEXT NOT NULL, run_token TEXT NOT NULL, track_id TEXT NOT NULL,
      album_id TEXT, playcount INTEGER NOT NULL, collected_at INTEGER NOT NULL,
      PRIMARY KEY (snapshot_date,track_id)
    );
    CREATE TABLE sh_spotify_playcount_daily (
      snapshot_date TEXT NOT NULL, track_id TEXT NOT NULL, playcount INTEGER NOT NULL,
      delta INTEGER, collected_at INTEGER NOT NULL,
      is_carried_forward INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (snapshot_date,track_id)
    );
    CREATE TABLE sh_spotify_artist_daily (
      snapshot_date TEXT NOT NULL, artist_key TEXT NOT NULL, total_delta INTEGER,
      track_count INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      top10_delta INTEGER, top10_year_delta INTEGER,
      actual_track_count INTEGER, actual_collected_at INTEGER,
      PRIMARY KEY (snapshot_date,artist_key)
    );
    CREATE TABLE sh_spotify_maintenance_state (
      maintenance_key TEXT PRIMARY KEY, cursor_track_id TEXT NOT NULL DEFAULT '',
      is_complete INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO sh_spotify_maintenance_state VALUES ('legacy-alias-bootstrap-v1','',1,1);
    INSERT INTO sh_spotify_collection_runs (
      snapshot_date,status,run_token,albums_queued,albums_completed
    ) VALUES ('2026-09-30','queued','run-1',3,0);
    INSERT INTO sh_spotify_releases VALUES
      ('album-a','2026-09-01'),('album-b','2025-01-01'),('album-c','2024-01-01');
  `);
  return sqlite;
}

function albumPayload(albumId, trackId, playcount) {
  const artist = { uri: 'spotify:artist:target-artist', profile: { name: 'Target' } };
  return {
    data: {
      album: {
        artists: { items: [artist] },
        tracks: {
          totalCount: 1,
          items: [{
            track: {
              id: trackId, name: `Song ${trackId}`, playcount,
              discNumber: 1, trackNumber: 1,
              duration: { totalMilliseconds: 1000 },
              artists: { items: [artist] },
            },
          }],
        },
      },
    },
  };
}

function entry(albumId, state) {
  return {
    body: {
      message_type: 'spotify-playcount-album', message_version: 3,
      snapshot_date: '2026-09-30', run_token: 'run-1', album_id: albumId,
      targets: [{ artist_key: 'sakurazaka46', spotify_artist_id: 'target-artist' }],
    },
    ack: () => { state.acked.push(albumId); },
    retry: () => { state.retried.push(albumId); },
  };
}

test('envelope outcomes flush once, then redelivery finalizes the run', async () => {
  const sqlite = createDatabase();
  const db = sqliteD1(sqlite, { batch: 'transaction' });
  const env = { OTHER_DB: db };
  let failAlbumB = true;
  const fetchStub = async (url) => {
    const variables = JSON.parse(new URL(url).searchParams.get('variables'));
    const albumId = variables.uri.replace('spotify:album:', '');
    if (albumId === 'album-b' && failAlbumB) {
      return { ok: false, status: 500, text: async () => 'boom' };
    }
    const tracks = { 'album-a': ['track-a', 100], 'album-b': ['track-b', 200], 'album-c': ['track-c', 300] };
    const [trackId, playcount] = tracks[albumId];
    return { ok: true, status: 200, text: async () => JSON.stringify(albumPayload(albumId, trackId, playcount)) };
  };
  const dependencies = { session: { accessToken: 'test' }, fetch: fetchStub };

  const first = { acked: [], retried: [] };
  const result = await processSpotifyPlaycountBatch(
    { messages: [entry('album-a', first), entry('album-b', first), entry('album-c', first)] },
    env, dependencies,
  );
  assert.deepEqual(result, { processed: 2, failed: 1, ignored: 0 });
  assert.deepEqual(first.acked.sort(), ['album-a', 'album-c']);
  assert.deepEqual(first.retried, ['album-b']);
  const run = sqlite.prepare(`SELECT status,albums_completed,errors
    FROM sh_spotify_collection_runs WHERE snapshot_date='2026-09-30'`).get();
  assert.deepEqual({ ...run }, { status: 'queued', albums_completed: 2, errors: 1 });
  const receipts = sqlite.prepare(`SELECT album_id,status,track_count,attempts
    FROM sh_spotify_collection_album_runs ORDER BY album_id`).all().map((row) => ({ ...row }));
  assert.deepEqual(receipts, [
    { album_id: 'album-a', status: 'complete', track_count: 1, attempts: 1 },
    { album_id: 'album-b', status: 'error', track_count: 0, attempts: 1 },
    { album_id: 'album-c', status: 'complete', track_count: 1, attempts: 1 },
  ]);

  failAlbumB = false;
  const second = { acked: [], retried: [] };
  const retryResult = await processSpotifyPlaycountBatch(
    { messages: [entry('album-b', second)] }, env, dependencies,
  );
  assert.deepEqual(retryResult, { processed: 1, failed: 0, ignored: 0 });
  assert.deepEqual(second.acked, ['album-b']);
  const completed = sqlite.prepare(`SELECT status,albums_completed,errors,tracks_collected
    FROM sh_spotify_collection_runs WHERE snapshot_date='2026-09-30'`).get();
  assert.deepEqual({ ...completed }, {
    status: 'complete', albums_completed: 3, errors: 0, tracks_collected: 3,
  });
  const daily = sqlite.prepare(`SELECT track_id,playcount,delta
    FROM sh_spotify_playcount_daily WHERE snapshot_date='2026-09-30' ORDER BY track_id`)
    .all().map((row) => ({ ...row }));
  assert.deepEqual(daily, [
    { track_id: 'track-a', playcount: 100, delta: 100 },
    { track_id: 'track-b', playcount: 200, delta: null },
    { track_id: 'track-c', playcount: 300, delta: null },
  ]);
  const artistDaily = sqlite.prepare(`SELECT artist_key,track_count,total_delta,top10_year_delta
    FROM sh_spotify_artist_daily WHERE snapshot_date='2026-09-30'`).all()
    .map((row) => ({ ...row }));
  assert.deepEqual(artistDaily, [{
    artist_key: 'sakurazaka46', track_count: 3, total_delta: 100, top10_year_delta: 100,
  }]);
  assert.equal(
    sqlite.prepare('SELECT COUNT(*) AS c FROM sh_spotify_collection_album_runs').get().c,
    0,
  );
});
