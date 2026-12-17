import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const otherMigration = read('../../database/other-migrations/079_drop_spotify_playcount_track_index.sql');
const actualEvidenceMigration = read('../../database/other-migrations/080_spotify_artist_daily_actual_evidence.sql');
const factsMigration = read('../../database/facts-migrations/076_drop_write_amplifying_indexes.sql');
const cloudMigration = read('../../hp/cloud/migrations/202612180200_drop_unused_collection_run_indexes.sql');
const retentionSource = read('../src/snapshot-retention.js');
const buddiesDrop = read('../../database/buddies-migrations/021_drop_redundant_indexes.sql');

function plan(db, sql, ...bindings) {
  return db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...bindings)
    .map(({ detail }) => String(detail));
}
function indexNames(db, table) {
  return db.prepare(`SELECT name FROM pragma_index_list('${table}')`).all()
    .map(({ name }) => String(name));
}

test('spotify playcount readers seek the daily primary key without the track index', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE sh_spotify_track_targets(
      track_id TEXT NOT NULL,artist_key TEXT NOT NULL,PRIMARY KEY(track_id,artist_key));
    CREATE INDEX idx_sh_spotify_track_targets_artist
      ON sh_spotify_track_targets(artist_key,track_id);
    CREATE TABLE sh_spotify_playcount_daily(
      snapshot_date TEXT NOT NULL,track_id TEXT NOT NULL,playcount INTEGER NOT NULL,
      delta INTEGER,collected_at INTEGER NOT NULL,is_carried_forward INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(snapshot_date,track_id));
    CREATE INDEX idx_sh_spotify_playcount_daily_track
      ON sh_spotify_playcount_daily(track_id,snapshot_date);
    CREATE TABLE sh_spotify_tracks(track_id TEXT PRIMARY KEY,album_id TEXT,name TEXT);
    CREATE TABLE music_service_track_refs(
      service TEXT,source_track_id TEXT,track_id INTEGER,PRIMARY KEY(service,source_track_id));
  `);
  const target = db.prepare('INSERT INTO sh_spotify_track_targets VALUES(?,?)');
  const daily = db.prepare('INSERT INTO sh_spotify_playcount_daily VALUES(?,?,?,?,?,?)');
  const track = db.prepare('INSERT INTO sh_spotify_tracks VALUES(?,?,?)');
  for (let day = 1; day <= 30; day += 1) {
    const date = `2026-11-${String(day).padStart(2, '0')}`;
    for (let index = 0; index < 300; index += 1) {
      const trackId = `track-${index}`;
      if (day === 1) {
        target.run(trackId, 'sakurazaka46');
        track.run(trackId, 'album', `Song ${index}`);
      }
      daily.run(date, trackId, day * 100 + index, index, day, 0);
    }
  }
  db.exec(otherMigration);
  assert.equal(indexNames(db, 'sh_spotify_playcount_daily')
    .includes('idx_sh_spotify_playcount_daily_track'), false);

  // Latest-detail join (spotifyLatestDetailSql shape).
  const detail = plan(db, `SELECT target.artist_key,d.snapshot_date,ref.track_id,
      d.track_id AS spotify_track_id,track.name,d.playcount,d.delta,d.collected_at
    FROM sh_spotify_track_targets AS target INDEXED BY idx_sh_spotify_track_targets_artist
    INNER JOIN sh_spotify_playcount_daily AS d
      ON d.track_id=target.track_id AND d.snapshot_date=?
    INNER JOIN sh_spotify_tracks AS track ON track.track_id=d.track_id
    LEFT JOIN music_service_track_refs AS ref
      ON ref.service='spotify' AND ref.source_track_id=d.track_id
    WHERE target.artist_key=?`, '2026-11-30', 'sakurazaka46');
  assert.ok(detail.some((line) => line.includes('SEARCH d USING INDEX sqlite_autoindex_sh_spotify_playcount_daily_1')), detail.join('\n'));
  assert.ok(detail.every((line) => !line.startsWith('SCAN d')), detail.join('\n'));

  // Previous-day seek and exact-date audit aggregation.
  const previous = plan(db, `SELECT MAX(playcount) FROM sh_spotify_playcount_daily
    WHERE snapshot_date=? AND track_id IN (?,?)`, '2026-11-29', 'track-1', 'track-2');
  assert.ok(previous.some((line) => line.includes('sqlite_autoindex_sh_spotify_playcount_daily_1')), previous.join('\n'));
  const audit = plan(db, `SELECT target.artist_key,MAX(d.collected_at),COUNT(*)
    FROM sh_spotify_playcount_daily AS d
    INNER JOIN sh_spotify_track_targets AS target ON target.track_id=d.track_id
    WHERE d.snapshot_date=? AND target.artist_key IN (?)
      AND COALESCE(d.is_carried_forward,0)=0
    GROUP BY target.artist_key`, '2026-11-30', 'sakurazaka46');
  assert.ok(audit.every((line) => !line.startsWith('SCAN d')), audit.join('\n'));
});

test('facts index drops keep primary-key read-model and revision seeks', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE sh_queue_revisions(
      id INTEGER PRIMARY KEY,session_id INTEGER,channel_id INTEGER NOT NULL,
      structural_hash TEXT NOT NULL,queue_start_time INTEGER,
      effective_at INTEGER NOT NULL,status TEXT NOT NULL,
      UNIQUE(channel_id,effective_at,structural_hash));
    CREATE INDEX idx_sh_queue_revisions_session ON sh_queue_revisions(session_id,effective_at);
    CREATE INDEX idx_sh_queue_revisions_reuse ON sh_queue_revisions(
      channel_id,structural_hash,session_id,queue_start_time,effective_at DESC,id DESC)
      WHERE status IN ('complete','pending');
    CREATE TABLE sh_channel_read_model(
      channel_id INTEGER PRIMARY KEY,observed_at INTEGER,presentation_json TEXT);
    CREATE INDEX idx_sh_channel_read_model_observed ON sh_channel_read_model(observed_at DESC);
    CREATE TABLE sh_collector_read_model(
      collector_id TEXT PRIMARY KEY,updated_at INTEGER,last_success_at INTEGER);
    CREATE INDEX idx_sh_collector_read_model_updated ON sh_collector_read_model(updated_at DESC);
    CREATE TABLE sh_track_counter_changes(
      id INTEGER PRIMARY KEY,occurrence_key TEXT,observed_at INTEGER,count_value INTEGER);
    CREATE UNIQUE INDEX idx_sh_counter_changes_event
      ON sh_track_counter_changes(occurrence_key,observed_at,count_value);
    CREATE INDEX idx_sh_counter_changes_time
      ON sh_track_counter_changes(observed_at DESC,id DESC);
    INSERT INTO sh_queue_revisions VALUES(1,2,7,'hash',100,110,'complete');
    INSERT INTO sh_channel_read_model VALUES(7,110,'{}');
    INSERT INTO sh_collector_read_model VALUES('cloudflare-worker',110,110);
    INSERT INTO sh_track_counter_changes VALUES(1,'revision:1:0',110,5);
  `);
  db.exec(factsMigration);
  assert.equal(indexNames(db, 'sh_queue_revisions').includes('idx_sh_queue_revisions_session'), false);
  assert.deepEqual(indexNames(db, 'sh_channel_read_model'), []);
  assert.equal(indexNames(db, 'sh_collector_read_model').includes('idx_sh_collector_read_model_updated'), false);
  assert.equal(indexNames(db, 'sh_track_counter_changes').includes('idx_sh_counter_changes_time'), false);
  assert.equal(indexNames(db, 'sh_track_counter_changes').includes('idx_sh_counter_changes_event'), true);

  const reuse = plan(db, `SELECT id FROM sh_queue_revisions
    WHERE channel_id=? AND structural_hash=? AND session_id IS ? AND queue_start_time IS ?
      AND status IN ('complete','pending') ORDER BY effective_at DESC,id DESC LIMIT 1`,
  7, 'hash', 2, 100);
  assert.ok(reuse.some((line) => line.includes('idx_sh_queue_revisions_reuse')), reuse.join('\n'));
  for (const [sql, binding] of [
    ['SELECT presentation_json FROM sh_channel_read_model WHERE channel_id=?', 7],
    ['SELECT updated_at FROM sh_collector_read_model WHERE collector_id=?', 'cloudflare-worker'],
    ['SELECT count_value FROM sh_track_counter_changes WHERE occurrence_key=?', 'revision:1:0'],
  ]) {
    const details = plan(db, sql, binding);
    assert.ok(details.every((line) => !line.startsWith('SCAN')), details.join('\n'));
  }
});

test('collection-run index drops keep method, incomplete and retention seeks', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE collection_runs(
      id INTEGER PRIMARY KEY,period TEXT,started_at TEXT,source_method TEXT,
      source_url TEXT,completed_at TEXT,error TEXT);
    CREATE INDEX idx_collection_runs_started ON collection_runs(started_at DESC);
    CREATE INDEX idx_collection_runs_method_id ON collection_runs(source_method,id DESC);
    CREATE INDEX idx_collection_runs_method_started ON collection_runs(source_method,started_at DESC);
    CREATE INDEX idx_collection_runs_incomplete
      ON collection_runs(source_method,started_at) WHERE completed_at IS NULL;
    CREATE INDEX idx_collection_runs_period_id ON collection_runs(period,id DESC);
    INSERT INTO collection_runs VALUES(1,'2026-12-18','2026-12-18T00:00:00Z','feed','x',NULL,NULL);
  `);
  db.exec(cloudMigration);
  const names = indexNames(db, 'collection_runs');
  assert.equal(names.includes('idx_collection_runs_period_id'), false);
  assert.equal(names.includes('idx_collection_runs_method_started'), false);
  const latest = plan(db, `SELECT id FROM collection_runs
    WHERE source_method=? ORDER BY id DESC LIMIT ?`, 'feed', 10);
  assert.ok(latest.some((line) => line.includes('idx_collection_runs_method_id')), latest.join('\n'));
  const stale = plan(db, `SELECT id FROM collection_runs
    WHERE completed_at IS NULL AND source_method=? AND started_at<?`,
  'feed', '2026-12-19T00:00:00Z');
  assert.ok(stale.some((line) => line.includes('idx_collection_runs_incomplete')), stale.join('\n'));
  const retention = plan(db, 'SELECT id FROM collection_runs WHERE started_at<?',
    '2026-12-19T00:00:00Z');
  assert.ok(retention.some((line) => line.includes('idx_collection_runs_started')), retention.join('\n'));
});

test('snapshot retention requires the surviving like-observations time index', () => {
  // Buddies migration 021 drops the (observed_at DESC) duplicate; requiring
  // that name would make retention skip forever once the drop is applied.
  assert.match(buddiesDrop, /DROP INDEX IF EXISTS idx_sh_track_like_observations_time;/);
  assert.match(retentionSource, /'idx_sh_track_like_observations_time_track'/);
  assert.doesNotMatch(retentionSource, /'idx_sh_track_like_observations_time',/);
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE sh_track_like_observations(
      id INTEGER PRIMARY KEY,observed_at INTEGER,track_key TEXT);
    CREATE INDEX idx_sh_track_like_observations_time_track
      ON sh_track_like_observations(observed_at DESC,track_key,id DESC);
  `);
  const insert = db.prepare('INSERT INTO sh_track_like_observations VALUES(?,?,?)');
  for (let index = 0; index < 100; index += 1) insert.run(index, index, `track-${index}`);
  const details = plan(db, `DELETE FROM sh_track_like_observations WHERE id IN (
      SELECT id FROM sh_track_like_observations
      WHERE observed_at<? ORDER BY observed_at ASC LIMIT ?)`, 50, 10);
  assert.ok(details.some((line) => line.includes('idx_sh_track_like_observations_time_track')), details.join('\n'));
  assert.ok(details.every((line) => !line.includes('SCAN sh_track_like_observations')), details.join('\n'));
});

test('migration 080 open-run and artist-date indexes serve the spotify seeks', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE sh_spotify_collection_runs(
      snapshot_date TEXT PRIMARY KEY,status TEXT,run_token TEXT,updated_at INTEGER);
    CREATE TABLE sh_spotify_artist_daily(
      snapshot_date TEXT NOT NULL,artist_key TEXT NOT NULL,total_delta INTEGER,
      track_count INTEGER NOT NULL DEFAULT 0,top10_delta INTEGER,
      top10_year_delta INTEGER,updated_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(snapshot_date,artist_key));
    CREATE TABLE sh_spotify_playcount_daily(
      snapshot_date TEXT NOT NULL,track_id TEXT NOT NULL,playcount INTEGER NOT NULL,
      delta INTEGER,collected_at INTEGER NOT NULL,
      is_carried_forward INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(snapshot_date,track_id));
    CREATE TABLE sh_spotify_track_targets(
      track_id TEXT NOT NULL,artist_key TEXT NOT NULL,
      PRIMARY KEY(track_id,artist_key));
  `);
  const run = db.prepare('INSERT INTO sh_spotify_collection_runs VALUES(?,?,?,?)');
  const summary = db.prepare(
    'INSERT INTO sh_spotify_artist_daily(snapshot_date,artist_key,track_count) VALUES(?,?,2)');
  const daily = db.prepare('INSERT INTO sh_spotify_playcount_daily VALUES(?,?,?,?,?,?)');
  db.exec(`INSERT INTO sh_spotify_track_targets VALUES
    ('t1','artist-a'),('t2','artist-a'),('t3','artist-b')`);
  for (let day = 0; day < 400; day += 1) {
    const date = new Date(Date.UTC(2025, 0, 1 + day)).toISOString().slice(0, 10);
    run.run(date, day === 399 ? 'stale' : 'complete', 'tok', day);
    summary.run(date, 'artist-a');
    summary.run(date, 'artist-b');
  }
  // Last summary day 2026-02-04: artist-a actual, artist-b carried-only.
  // The day before both actual; four days before actual but outside the
  // bounded three-day backfill, so it must stay NULL.
  daily.run('2026-02-04', 't1', 10, 1, 4000, 0);
  daily.run('2026-02-04', 't2', 20, 2, 4001, 1);
  daily.run('2026-02-04', 't3', 30, 0, 4002, 1);
  daily.run('2026-02-03', 't1', 9, 1, 3000, 0);
  daily.run('2026-02-03', 't3', 29, 1, 3001, 0);
  daily.run('2026-02-01', 't1', 8, 1, 1000, 0);

  db.exec(actualEvidenceMigration);
  assert.ok(indexNames(db, 'sh_spotify_collection_runs')
    .includes('idx_sh_spotify_collection_runs_open'));
  assert.ok(indexNames(db, 'sh_spotify_artist_daily')
    .includes('idx_sh_spotify_artist_daily_artist_date'));
  const evidence = (date, artist) => db.prepare(`SELECT actual_track_count,
      actual_collected_at FROM sh_spotify_artist_daily
    WHERE snapshot_date=? AND artist_key=?`).get(date, artist);
  assert.deepEqual({ ...evidence('2026-02-04', 'artist-a') },
    { actual_track_count: 1, actual_collected_at: 4000 });
  assert.deepEqual({ ...evidence('2026-02-04', 'artist-b') },
    { actual_track_count: 0, actual_collected_at: null });
  assert.deepEqual({ ...evidence('2026-02-03', 'artist-b') },
    { actual_track_count: 1, actual_collected_at: 3001 });
  assert.deepEqual({ ...evidence('2026-02-01', 'artist-a') },
    { actual_track_count: null, actual_collected_at: null },
    'backfill is bounded to the last three summary days');

  // The three open-run readers: oldest incomplete, stale-day list, oldest
  // stale probe. The stale readers spell out status<>'complete' so SQLite
  // can prove the partial-index predicate.
  for (const [sql, binding] of [
    [`SELECT snapshot_date,status,updated_at FROM sh_spotify_collection_runs
      WHERE snapshot_date < ? AND status != 'complete'
      ORDER BY snapshot_date LIMIT 1`, '2026-02-05'],
    [`SELECT snapshot_date FROM sh_spotify_collection_runs
      WHERE snapshot_date < ? AND status='stale' AND status<>'complete'
      ORDER BY snapshot_date`, '2026-02-05'],
    [`SELECT snapshot_date,run_token FROM sh_spotify_collection_runs
      WHERE snapshot_date <= ? AND status='stale' AND status<>'complete'
      ORDER BY snapshot_date LIMIT 1`, '2026-02-05'],
  ]) {
    const details = plan(db, sql, binding);
    assert.ok(details.some((line) =>
      line.includes('idx_sh_spotify_collection_runs_open')), details.join('\n'));
    assert.ok(details.every((line) => !line.startsWith('SCAN')), details.join('\n'));
  }

  // Audit summary read: bounded date window, no scan.
  const audit = plan(db, `SELECT snapshot_date,artist_key,
      actual_track_count,actual_collected_at
    FROM sh_spotify_artist_daily
    WHERE snapshot_date>=? AND artist_key IN (?,?)
    ORDER BY snapshot_date DESC`, '2026-02-02', 'artist-a', 'artist-b');
  assert.ok(audit.every((line) => !line.startsWith('SCAN')), audit.join('\n'));

  // Latest snapshot per artist seeks the artist-date index.
  for (const [sql, bindings] of [
    [`SELECT artist_key,MAX(snapshot_date) AS snapshot_date
      FROM sh_spotify_artist_daily WHERE artist_key IN (?,?)
      GROUP BY artist_key`, ['artist-a', 'artist-b']],
    [`SELECT snapshot_date FROM sh_spotify_artist_daily
      WHERE artist_key=? ORDER BY snapshot_date DESC LIMIT 1`, ['artist-a']],
  ]) {
    const details = plan(db, sql, ...bindings);
    assert.ok(details.some((line) =>
      line.includes('idx_sh_spotify_artist_daily_artist_date')), details.join('\n'));
    assert.ok(details.every((line) => !line.startsWith('SCAN')), details.join('\n'));
  }
});
