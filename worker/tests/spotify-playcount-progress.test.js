import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { sqliteD1 } from './helpers/sqlite-d1.js';

import { updateAlbumProgress, updateAlbumProgressBatch } from '../src/spotify-playcount-consumer.js';

function createDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE sh_spotify_collection_runs (
      snapshot_date TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      run_token TEXT NOT NULL,
      albums_queued INTEGER NOT NULL DEFAULT 0,
      albums_completed INTEGER NOT NULL DEFAULT 0,
      errors INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      last_error TEXT
    );
    CREATE TABLE sh_spotify_collection_album_runs (
      snapshot_date TEXT NOT NULL,
      run_token TEXT NOT NULL,
      album_id TEXT NOT NULL,
      status TEXT NOT NULL,
      track_count INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (snapshot_date, album_id)
    );
  `);
  sqlite.prepare(`INSERT INTO sh_spotify_collection_runs (
      snapshot_date,status,run_token,albums_queued,albums_completed,errors,updated_at
    ) VALUES (?,?,?,?,?,?,?)`)
    .run('2026-09-28', 'queued', 'run-1', 2, 0, 0, 1);
  return sqlite;
}

function d1(sqlite) {
  return sqliteD1(sqlite, { batch: 'transaction' });
}

function runRow(sqlite) {
  const row = sqlite.prepare(`SELECT albums_queued,albums_completed,errors,run_token,status
    FROM sh_spotify_collection_runs WHERE snapshot_date=?`).get('2026-09-28');
  return row ? { ...row } : row;
}

function albumRow(sqlite, albumId) {
  const row = sqlite.prepare(`SELECT run_token,status,track_count,attempts,last_error
    FROM sh_spotify_collection_album_runs WHERE snapshot_date=? AND album_id=?`)
    .get('2026-09-28', albumId);
  return row ? { ...row } : row;
}

test('album progress counters are idempotent across duplicate and recovered deliveries', async () => {
  const sqlite = createDatabase();
  const db = d1(sqlite);
  const albumA = { snapshot_date: '2026-09-28', run_token: 'run-1', album_id: 'album-a' };
  const albumB = { snapshot_date: '2026-09-28', run_token: 'run-1', album_id: 'album-b' };

  await updateAlbumProgress(db, albumA, { status: 'complete', trackCount: 3 }, 10);
  assert.deepEqual(runRow(sqlite), {
    albums_queued: 2,
    albums_completed: 1,
    errors: 0,
    run_token: 'run-1',
    status: 'queued',
  });
  assert.deepEqual(albumRow(sqlite, 'album-a'), {
    run_token: 'run-1', status: 'complete', track_count: 3, attempts: 1, last_error: null,
  });

  await updateAlbumProgress(db, albumA, { status: 'complete', trackCount: 3 }, 11);
  assert.equal(runRow(sqlite).albums_completed, 1);
  assert.equal(albumRow(sqlite, 'album-a').attempts, 2);

  await updateAlbumProgress(db, albumB, { status: 'error', error: new Error('temporary') }, 12);
  assert.equal(runRow(sqlite).errors, 1);
  assert.equal(albumRow(sqlite, 'album-b').status, 'error');

  await updateAlbumProgress(db, albumB, { status: 'error', error: new Error('temporary') }, 13);
  assert.equal(runRow(sqlite).errors, 1);
  assert.equal(albumRow(sqlite, 'album-b').attempts, 2);

  await updateAlbumProgress(db, albumB, { status: 'complete', trackCount: 5 }, 14);
  assert.equal(runRow(sqlite).albums_completed, 2);
  assert.equal(runRow(sqlite).errors, 0);
  assert.deepEqual(albumRow(sqlite, 'album-b'), {
    run_token: 'run-1', status: 'complete', track_count: 5, attempts: 3, last_error: null,
  });

  await updateAlbumProgress(db, albumB, { status: 'error', error: new Error('late duplicate') }, 15);
  assert.equal(runRow(sqlite).albums_completed, 2);
  assert.equal(runRow(sqlite).errors, 0);
  assert.equal(albumRow(sqlite, 'album-b').status, 'complete');
  assert.equal(albumRow(sqlite, 'album-b').attempts, 4);
});

test('stale run tokens cannot change current counters or album state', async () => {
  const sqlite = createDatabase();
  const db = d1(sqlite);
  const stale = { snapshot_date: '2026-09-28', run_token: 'old-run', album_id: 'album-a' };

  await updateAlbumProgress(db, stale, { status: 'complete', trackCount: 2 }, 20);
  assert.equal(runRow(sqlite).albums_completed, 0);
  assert.equal(runRow(sqlite).errors, 0);
  assert.equal(albumRow(sqlite, 'album-a'), undefined);
});

test('album progress no longer recounts every album row after each Queue delivery', () => {
  const source = readFileSync(new URL('../src/spotify-playcount-consumer.js', import.meta.url), 'utf8');
  assert.doesNotMatch(
    source,
    /SELECT COUNT\(\*\) FROM sh_spotify_collection_album_runs/,
  );
  assert.match(source, /albums_completed=albums_completed\+\(/);
  assert.match(source, /errors=MAX\(0,errors\+\(/);
  assert.match(source, /updateAlbumProgressBatch/);
});

test('batched album progress leaves exactly the per-album final state', async () => {
  const priorAlbums = [
    // album_id, run_token, status, track_count, attempts
    ['prior-complete', 'run-1', 'complete', 7, 2],
    ['prior-error', 'run-1', 'error', 0, 3],
    ['prior-other-token', 'old-run', 'complete', 9, 4],
    ['prior-other-error', 'old-run', 'error', 5, 1],
  ];
  const outcomes = [
    ['fresh-complete', { status: 'complete', trackCount: 3 }],
    ['fresh-error', { status: 'error', error: new Error('fresh failure') }],
    ['error-then-complete', { status: 'error', error: new Error('first failure') }],
    ['error-then-complete', { status: 'complete', trackCount: 4 }],
    ['complete-then-error', { status: 'complete', trackCount: 6 }],
    ['complete-then-error', { status: 'error', error: new Error('late failure') }],
    ['prior-complete', { status: 'error', error: new Error('duplicate failure') }],
    ['prior-error', { status: 'complete', trackCount: 8 }],
    ['prior-other-token', { status: 'error', error: new Error('replaced failure') }],
    ['prior-other-error', { status: 'complete', trackCount: 2 }],
    ['fresh-complete', { status: 'complete', trackCount: 3 }],
  ];
  const setup = () => {
    const sqlite = createDatabase();
    sqlite.prepare(`UPDATE sh_spotify_collection_runs
      SET albums_queued=10,albums_completed=1,errors=1,last_error='seed'`).run();
    const insert = sqlite.prepare(`INSERT INTO sh_spotify_collection_album_runs (
        snapshot_date,run_token,album_id,status,track_count,attempts,last_error,updated_at
      ) VALUES ('2026-09-28',?,?,?,?,?,NULL,1)`);
    for (const [albumId, token, status, trackCount, attempts] of priorAlbums) {
      insert.run(token, albumId, status, trackCount, attempts);
    }
    return sqlite;
  };
  const snapshot = (sqlite) => ({
    run: { ...sqlite.prepare(`SELECT albums_completed,errors,updated_at,last_error
      FROM sh_spotify_collection_runs WHERE snapshot_date='2026-09-28'`).get() },
    albums: sqlite.prepare(`SELECT album_id,run_token,status,track_count,attempts,last_error,updated_at
      FROM sh_spotify_collection_album_runs ORDER BY album_id`).all().map((row) => ({ ...row })),
  });
  const message = (albumId) => ({ snapshot_date: '2026-09-28', run_token: 'run-1', album_id: albumId });

  const sequential = setup();
  for (const [albumId, outcome] of outcomes) {
    await updateAlbumProgress(d1(sequential), message(albumId), outcome, 100);
  }
  const batched = setup();
  await updateAlbumProgressBatch(
    d1(batched),
    outcomes.map(([albumId, outcome]) => ({ message: message(albumId), outcome })),
    100,
  );
  assert.deepEqual(snapshot(batched), snapshot(sequential));
  assert.equal(snapshot(batched).run.albums_completed, 6);
  assert.equal(snapshot(batched).run.errors, 2);
  assert.equal(snapshot(batched).run.last_error, 'replaced failure');
});
