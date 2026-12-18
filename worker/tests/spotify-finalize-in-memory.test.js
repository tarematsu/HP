import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { sqliteD1 } from './helpers/sqlite-d1.js';

import {
  loadComputedFinalize,
  spotifyPreviousTargetPlaycountsStatement,
} from '../src/spotify-playcount-consumer.js';
import {
  spotifyDailyAdjustedStatement,
  spotifyDailyAliasCleanupStatement,
  spotifyDailyFinalizeR2Statement,
} from '../src/spotify-playcount-daily-write.js';
import {
  spotifyArtistDailyComputedStatements,
  spotifyArtistDailyRanking,
  spotifyArtistDailyRefreshStatements,
  spotifyCanonicalReleasePendingTracks,
} from '../src/spotify-playcount-summary.js';

const SNAPSHOT_DATE = '2026-09-30';
const PREVIOUS_DATE = '2026-09-29';
const MESSAGE = { snapshot_date: SNAPSHOT_DATE, run_token: 'run-1' };

function createDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE sh_spotify_playcount_daily (
      snapshot_date TEXT NOT NULL, track_id TEXT NOT NULL,
      playcount INTEGER NOT NULL, delta INTEGER,
      collected_at INTEGER NOT NULL, is_carried_forward INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (snapshot_date,track_id)
    );
    CREATE TABLE sh_spotify_track_targets (
      track_id TEXT NOT NULL, artist_key TEXT NOT NULL,
      PRIMARY KEY (track_id,artist_key)
    );
    CREATE INDEX idx_sh_spotify_track_targets_artist
      ON sh_spotify_track_targets (artist_key,track_id);
    CREATE TABLE sh_spotify_tracks (
      track_id TEXT PRIMARY KEY, album_id TEXT NOT NULL
    );
    CREATE TABLE sh_spotify_releases (
      album_id TEXT PRIMARY KEY, release_date TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE sh_spotify_track_aliases (
      source_track_id TEXT PRIMARY KEY, song_key TEXT NOT NULL DEFAULT '',
      canonical_track_id TEXT NOT NULL,
      first_seen_at INTEGER NOT NULL DEFAULT 1, last_seen_at INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX idx_sh_spotify_track_aliases_canonical
      ON sh_spotify_track_aliases (canonical_track_id,source_track_id);
    CREATE TABLE sh_spotify_artist_daily (
      snapshot_date TEXT NOT NULL, artist_key TEXT NOT NULL,
      total_delta INTEGER, track_count INTEGER NOT NULL,
      updated_at INTEGER NOT NULL, top10_delta INTEGER, top10_year_delta INTEGER,
      actual_track_count INTEGER, actual_collected_at INTEGER,
      PRIMARY KEY (snapshot_date,artist_key)
    );
  `);
  return sqlite;
}

// Fifteen artist-a tracks (top-10 truncation), overlapping artist-b
// credits, alias sources, and every delta adjustment branch.
function seed(sqlite) {
  sqlite.exec(`
    INSERT INTO sh_spotify_releases VALUES
      ('album-old','2024-03-01'),('album-new','2026-09-15'),
      ('album-mid','2025-06-01'),('album-blank','');
    INSERT INTO sh_spotify_artist_daily VALUES
      ('${SNAPSHOT_DATE}','artist-gone',1,1,10,1,1,NULL,NULL),
      ('${SNAPSHOT_DATE}','artist-a',999,99,10,999,999,NULL,NULL);
  `);
  const candidates = [];
  const addTrack = (trackId, albumId, artists, previous, playcount) => {
    sqlite.prepare('INSERT INTO sh_spotify_tracks VALUES (?,?)').run(trackId, albumId);
    for (const artistKey of artists) {
      sqlite.prepare('INSERT INTO sh_spotify_track_targets VALUES (?,?)').run(trackId, artistKey);
    }
    if (previous != null) {
      sqlite.prepare(`INSERT INTO sh_spotify_playcount_daily VALUES (?,?,?,NULL,1,0)`)
        .run(PREVIOUS_DATE, trackId, previous);
    }
    candidates.push({
      track_id: trackId, album_id: albumId, playcount, collected_at: 5000,
    });
  };
  for (let index = 1; index <= 12; index += 1) {
    addTrack(`a${index}`, index <= 6 ? 'album-new' : 'album-old', ['artist-a'],
      1000, 1000 + index * 10);
  }
  addTrack('shared', 'album-new', ['artist-a', 'artist-b'], 500, 700);
  addTrack('zeroed', 'album-old', ['artist-b'], 123456, 0);
  addTrack('zero-baseline-new', 'album-new', ['artist-b'], 0, 600);
  addTrack('zero-baseline-old', 'album-old', ['artist-b'], 0, 500);
  addTrack('first-new', 'album-new', ['artist-b'], null, 800);
  addTrack('first-old', 'album-old', ['artist-b'], null, 700);
  addTrack('regressed-new', 'album-new', ['artist-b'], 200, 40);
  addTrack('regressed-old', 'album-old', ['artist-b'], 200, 198);
  addTrack('blank-release', 'album-blank', ['artist-b'], null, 300);
  // Canonical track whose own album is new but an alias source album is
  // older: canonical release (year filter) must use the older date, while
  // previous playcount is the MAX over alias sources.
  addTrack('canonical', 'album-new', ['artist-b'], 110, 130);
  sqlite.exec(`
    INSERT INTO sh_spotify_tracks VALUES
      ('alias-a','album-mid'),('alias-b','album-old');
    INSERT INTO sh_spotify_track_aliases (source_track_id,canonical_track_id) VALUES
      ('alias-a','canonical'),('alias-b','canonical'),('canonical','canonical');
    INSERT INTO sh_spotify_playcount_daily VALUES
      ('${PREVIOUS_DATE}','alias-a',120,NULL,1,0),
      ('${PREVIOUS_DATE}','alias-b',90,NULL,1,0);
  `);
  return candidates;
}

function snapshot(sqlite) {
  return {
    daily: sqlite.prepare(`SELECT track_id,playcount,delta,collected_at,is_carried_forward
      FROM sh_spotify_playcount_daily WHERE snapshot_date=? ORDER BY track_id`)
      .all(SNAPSHOT_DATE).map((row) => ({ ...row })),
    artistDaily: sqlite.prepare(`SELECT artist_key,total_delta,track_count,updated_at,
        top10_delta,top10_year_delta,actual_track_count,actual_collected_at
      FROM sh_spotify_artist_daily WHERE snapshot_date=? ORDER BY artist_key`)
      .all(SNAPSHOT_DATE).map((row) => ({ ...row })),
  };
}

async function previousRows(db) {
  const result = await spotifyPreviousTargetPlaycountsStatement(
    db, PREVIOUS_DATE, ['artist-a', 'artist-b'],
  ).all();
  return result.results;
}

test('in-memory finalize leaves exactly the SQL finalize and summary state', async () => {
  const sqlDb = createDatabase();
  const sqlCandidates = seed(sqlDb);
  const sqlD1 = sqliteD1(sqlDb, { batch: 'transaction' });
  await sqlD1.batch([
    spotifyDailyFinalizeR2Statement(sqlD1, MESSAGE, PREVIOUS_DATE, sqlCandidates),
    spotifyDailyAliasCleanupStatement(sqlD1, SNAPSHOT_DATE),
    ...spotifyArtistDailyRefreshStatements(sqlD1, SNAPSHOT_DATE, 9000),
  ]);

  const memDb = createDatabase();
  const memCandidates = seed(memDb);
  const memD1 = sqliteD1(memDb, { batch: 'transaction' });
  const computed = await loadComputedFinalize(
    memD1, MESSAGE, memCandidates, await previousRows(memD1),
  );
  assert.ok(computed, 'computed finalize must apply to the seeded candidate set');
  await memD1.batch([
    spotifyDailyAdjustedStatement(memD1, SNAPSHOT_DATE, computed.adjusted),
    spotifyDailyAliasCleanupStatement(memD1, SNAPSHOT_DATE),
    ...spotifyArtistDailyComputedStatements(memD1, SNAPSHOT_DATE, computed.computed, 9000),
  ]);

  assert.deepEqual(snapshot(memDb), snapshot(sqlDb));
  const artistA = snapshot(memDb).artistDaily.find((row) => row.artist_key === 'artist-a');
  assert.equal(artistA.track_count, 13);
  assert.ok(artistA.top10_delta < artistA.total_delta, 'top 10 must truncate');
  // Actual evidence excludes the carried-forward 'zeroed' track (artist-b).
  assert.equal(artistA.actual_track_count, 13);
  assert.equal(artistA.actual_collected_at, 5000);
  const artistB = snapshot(memDb).artistDaily.find((row) => row.artist_key === 'artist-b');
  assert.equal(artistB.track_count, 10);
  assert.equal(artistB.actual_track_count, 9);
  assert.equal(artistB.actual_collected_at, 5000);

  // Replaying either writer with identical values writes zero rows: the
  // no-op guard covers the actual-evidence columns too.
  for (const statement of spotifyArtistDailyComputedStatements(
    memD1, SNAPSHOT_DATE, computed.computed, 9500,
  )) {
    assert.equal((await statement.run()).meta.changes, 0);
  }
  for (const statement of spotifyArtistDailyRefreshStatements(sqlD1, SNAPSHOT_DATE, 9500)) {
    assert.equal((await statement.run()).meta.changes, 0);
  }
});

test('computed finalize falls back when the candidate set is not the whole daily set', async () => {
  const extraDb = createDatabase();
  const extraCandidates = seed(extraDb);
  extraDb.prepare(`INSERT INTO sh_spotify_playcount_daily VALUES (?,?,?,NULL,1,0)`)
    .run(SNAPSHOT_DATE, 'not-a-candidate', 42);
  const extraD1 = sqliteD1(extraDb, { batch: 'transaction' });
  assert.equal(
    await loadComputedFinalize(extraD1, MESSAGE, extraCandidates, await previousRows(extraD1)),
    null,
  );

  const untargetedDb = createDatabase();
  const untargetedCandidates = seed(untargetedDb);
  untargetedDb.exec(`DELETE FROM sh_spotify_track_targets WHERE track_id='shared'`);
  const untargetedD1 = sqliteD1(untargetedDb, { batch: 'transaction' });
  assert.equal(
    await loadComputedFinalize(
      untargetedD1, MESSAGE, untargetedCandidates, await previousRows(untargetedD1),
    ),
    null,
  );

  const aliasDb = createDatabase();
  const aliasCandidates = seed(aliasDb);
  aliasCandidates.push({
    track_id: 'alias-a', album_id: 'album-mid', playcount: 121, collected_at: 5000,
  });
  aliasDb.prepare('INSERT INTO sh_spotify_track_targets VALUES (?,?)').run('alias-a', 'artist-b');
  const aliasD1 = sqliteD1(aliasDb, { batch: 'transaction' });
  assert.equal(
    await loadComputedFinalize(aliasD1, MESSAGE, aliasCandidates, await previousRows(aliasD1)),
    null,
  );
});

test('known-empty daily set skips the extras re-read and release dates are selective', async () => {
  const db = createDatabase();
  const candidates = seed(db);
  const executed = [];
  const d1 = sqliteD1(db, {
    batch: 'transaction',
    onExecute: (kind, sql, bindings) => executed.push({ kind, sql, bindings }),
  });
  const computed = await loadComputedFinalize(
    d1, MESSAGE, candidates, await previousRows(d1), { dailySetKnownEmpty: true },
  );
  assert.ok(computed, 'computed finalize must apply on a known-empty daily set');
  // No scan of today's daily rows: the caller proved the set is empty.
  assert.equal(
    executed.some(({ sql }) => /extra_count/.test(sql)), false,
  );
  // Album release dates are fetched only for candidates whose delta branch
  // reads them (missing/zero previous or a regression), never one seek per
  // candidate: the seeded set needs only three distinct albums via those
  // branches, and the fetch is a single distinct-album query.
  const releaseFetches = executed.filter(({ sql }) => /FROM sh_spotify_releases\s+WHERE album_id IN/.test(sql));
  assert.equal(releaseFetches.length, 1);
  const fetchedAlbums = JSON.parse(releaseFetches[0].bindings[0]);
  assert.deepEqual([...fetchedAlbums].sort(), ['album-blank', 'album-new', 'album-old']);
  // The selective fetch still resolves every release-year delta branch.
  const byTrack = new Map(computed.adjusted.map((row) => [row.track_id, row]));
  assert.equal(byTrack.get('first-new').delta, 800);
  assert.equal(byTrack.get('first-old').delta, null);
  assert.equal(byTrack.get('zero-baseline-new').delta, 600);
  assert.equal(byTrack.get('zero-baseline-old').delta, null);
  assert.equal(byTrack.get('regressed-new').delta, 40);
  assert.equal(byTrack.get('regressed-old').delta, -2);
  assert.equal(byTrack.get('zeroed').playcount, 123456);
  assert.equal(byTrack.get('zeroed').delta, 0);
});

test('confirm compare reports unchanged only on an exact stored match', async () => {
  const db = createDatabase();
  const candidates = seed(db);
  const d1 = sqliteD1(db, { batch: 'transaction' });
  const previous = await previousRows(d1);
  const first = await loadComputedFinalize(d1, MESSAGE, candidates, previous, {
    dailySetKnownEmpty: true,
  });
  await d1.batch([
    spotifyDailyAdjustedStatement(d1, SNAPSHOT_DATE, first.adjusted),
    spotifyDailyAliasCleanupStatement(d1, SNAPSHOT_DATE),
    ...spotifyArtistDailyComputedStatements(d1, SNAPSHOT_DATE, first.computed, 9000),
  ]);

  // Identical playcounts with a later collected_at: exact compare ignores
  // evidence timestamps, so the caller may skip every daily/artist write.
  const confirmCandidates = candidates.map((row) => ({ ...row, collected_at: 99000 }));
  const unchanged = await loadComputedFinalize(
    d1, MESSAGE, confirmCandidates, previous, { confirmCompare: true },
  );
  assert.equal(unchanged.unchanged, true);

  // Any playcount movement, or a stored row outside the candidate set,
  // must not take the skip path (extras fall back to the SQL finalize).
  const moved = confirmCandidates.map((row) => (
    row.track_id === 'shared' ? { ...row, playcount: row.playcount + 1 } : row
  ));
  const changed = await loadComputedFinalize(
    d1, MESSAGE, moved, previous, { confirmCompare: true },
  );
  assert.equal(changed.unchanged, false);

  db.prepare(`INSERT INTO sh_spotify_playcount_daily VALUES (?,?,?,NULL,1,0)`)
    .run(SNAPSHOT_DATE, 'not-a-candidate', 42);
  assert.equal(
    await loadComputedFinalize(d1, MESSAGE, confirmCandidates, previous, { confirmCompare: true }),
    null,
  );
});

test('canonical release fetch stops once the year top 10 is confirmed', () => {
  const adjusted = Array.from({ length: 100 }, (_, index) => ({
    track_id: `t${index}`, playcount: 10000 - index, delta: 1000 - index,
  }));
  const ranked = spotifyArtistDailyRanking(
    adjusted, new Map(adjusted.map((row) => [row.track_id, ['artist-a']])),
  );
  const canonical = new Map();
  const fetched = new Set();
  const first = spotifyCanonicalReleasePendingTracks(ranked, canonical, fetched, SNAPSHOT_DATE);
  assert.equal(first.length, 60);
  for (const trackId of first) {
    fetched.add(trackId);
    canonical.set(trackId, '2024-01-01');
  }
  const second = spotifyCanonicalReleasePendingTracks(ranked, canonical, fetched, SNAPSHOT_DATE);
  assert.equal(second.length, 40);
  for (const trackId of second) {
    fetched.add(trackId);
    canonical.set(trackId, '2026-01-01');
  }
  assert.deepEqual(
    spotifyCanonicalReleasePendingTracks(ranked, canonical, fetched, SNAPSHOT_DATE),
    [],
  );

  // Ten current-year tracks inside the first chunk end the fetch even
  // though lower-ranked tracks were never looked up.
  const earlyCanonical = new Map(
    first.slice(0, 10).map((trackId) => [trackId, '2026-02-01']),
  );
  assert.deepEqual(
    spotifyCanonicalReleasePendingTracks(
      ranked, earlyCanonical, new Set(first.slice(0, 10)), SNAPSHOT_DATE,
    ),
    [],
  );
});
