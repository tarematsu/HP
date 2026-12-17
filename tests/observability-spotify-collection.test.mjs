import assert from 'node:assert/strict';
import test from 'node:test';
import { auditSpotifyCharts, auditSpotifyD1 } from '../.github/scripts/audit-spotify-collection.mjs';
import { SPOTIFY_CHART_SOURCES } from '../packages/sh-shared/spotify-charts.mjs';
import { SPOTIFY_MONTHLY_LISTENER_ARTISTS } from '../worker/src/spotify-monthly-listeners.js';
import { SPOTIFY_TARGET_ARTISTS } from '../worker/src/spotify-playcount-common.js';
import { DatabaseSync } from 'node:sqlite';
const now = Date.parse('2026-10-18T01:00:00Z');
function r2(mutate = () => {}) {
  return { async get(key) {
    const spec = SPOTIFY_CHART_SOURCES.find(item => key.includes(item.id));
    if (!spec) throw Error('unexpected private key');
    let value = key.startsWith('spotify/charts/state/')
      ? { chart_id: spec.id, latest_status: 'ok', observed_at: now, latest_chart_date: '2026-10-17', history_complete: false }
      : { chart_id: spec.id, periods: [{ chart_date: '2026-10-17', status: 'ok', entries: [] }] };
    value = mutate(value, key) ?? value;
    return { json: async () => value };
  } };
}
test('all configured charts and playlists require source state and saved capture; no matches is valid', async () => {
  const rows = await auditSpotifyCharts(r2(), now);
  assert.equal(rows.length, 21);
  assert.equal(rows.filter(row => row.status === 'PAUSED').length, 5);
  assert.equal(rows.filter(row => row.status === 'OK').length, 16);
  assert(rows.filter(row => row.status === 'PAUSED').every(row => row.detail.includes('intentionally paused')));
  assert(rows.filter(row => row.status === 'OK').every(row => row.detail.includes('history=in progress')));
});
test('history writes/check timestamps cannot freshen old source observations', async () => {
  const rows = await auditSpotifyCharts(r2(value => value.observed_at ? { ...value, observed_at: now - 49 * 3600000, updated_at: now, checked_at: now } : value), now);
  assert.equal(rows.filter(row => row.status === 'PAUSED').length, 5);
  assert.equal(rows.filter(row => row.status === 'STALE').length, 16);
});
test('failed latest, failed history, invalid identity, stale chart and absent capture fail closed', async () => {
  for (const change of [
    value => ({ ...value, latest_status: 'error', error_code: '401' }),
    value => ({ ...value, history_status: 'error' }),
    value => ({ ...value, chart_id: 'wrong' }),
    value => ({ ...value, latest_chart_date: '2026-09-01' }),
    value => ({ ...value, periods: [] }),
  ]) {
    const rows = await auditSpotifyCharts(r2(change), now);
    assert.equal(rows.filter(row => row.status === 'PAUSED').length, 5);
    assert.equal(rows.filter(row => row.status === 'OK').length, 0);
  }
  const rows = await auditSpotifyCharts({ get: async () => { throw Error('Bearer SECRET'); } }, now);
  assert.equal(rows.filter(row => row.status === 'PAUSED').length, 5);
  assert.equal(rows.filter(row => row.status === 'UNKNOWN').length, 16);
  assert(!JSON.stringify(rows).includes('SECRET'));
});
function db({ missing = false, failed = false } = {}) {
  return { prepare(sql) {
    assert.match(sql, /snapshot_date>=\?|snapshot_date=\?/);
    return { bind(...args) { return {
      all: async () => sql.includes('sh_spotify_artist_daily')
        ? { results: SPOTIFY_TARGET_ARTISTS.map(artist => ({ snapshot_date: '2026-10-18', artist_key: artist.artist_key, actual_track_count: 123, actual_collected_at: now })) }
        : { results: [{ snapshot_date: '2026-10-18', status: failed ? 'error' : 'complete', completed_at: now, tracks_collected: 123, albums_queued: 4, albums_completed: 4 }] },
      first: async () => missing && args[1] === SPOTIFY_MONTHLY_LISTENER_ARTISTS[0].artist_key ? null : { snapshot_date: '2026-10-18', monthly_listeners: 0, tracks: 123, collected_at: now },
    }; } };
  } };
}
test('bounded D1 checks require every artist, preserve zero values and catch collection errors', async () => {
  const rows = await auditSpotifyD1(db(), now);
  assert.equal(rows.length, 4 + SPOTIFY_MONTHLY_LISTENER_ARTISTS.length);
  assert(rows.every(row => row.status === 'OK'));
  assert.equal((await auditSpotifyD1(db({ missing: true }), now))[4].status, 'UNKNOWN');
  assert.equal((await auditSpotifyD1(db({ failed: true }), now))[0].status, 'FAIL');
});

test('carried-forward rows cannot satisfy per-artist source evidence', async () => {
  const statements = [];
  const empty = { prepare(sql) { statements.push(sql); return { bind() { return {
    all: async () => ({ results: [] }), first: async () => null,
  }; } }; } };
  const rows = await auditSpotifyD1(empty, now);
  assert(rows.every(row => row.status === 'UNKNOWN'));
  // One bounded artist-daily summary read covers every artist; with no
  // summary rows at all there is no daily probe to fall back to.
  assert.equal(statements.filter(sql => sql.includes('sh_spotify_artist_daily')).length, 1);
  assert.equal(statements.filter(sql => sql.includes('sh_spotify_track_targets')).length, 0);
});

test('artist-daily summary audit matches per-artist evidence, carried-only and NULL fallback', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE sh_spotify_collection_runs(
      snapshot_date TEXT PRIMARY KEY,status TEXT,completed_at INTEGER,updated_at INTEGER,
      tracks_collected INTEGER,albums_queued INTEGER,albums_completed INTEGER);
    CREATE TABLE sh_spotify_track_targets(track_id TEXT,artist_key TEXT,PRIMARY KEY(track_id,artist_key));
    CREATE TABLE sh_spotify_playcount_daily(
      snapshot_date TEXT,track_id TEXT,playcount INTEGER,delta INTEGER,
      collected_at INTEGER,is_carried_forward INTEGER,PRIMARY KEY(snapshot_date,track_id));
    CREATE TABLE sh_spotify_artist_daily(
      snapshot_date TEXT,artist_key TEXT,actual_track_count INTEGER,
      actual_collected_at INTEGER,PRIMARY KEY(snapshot_date,artist_key));
    CREATE TABLE sh_spotify_artist_monthly_listeners_daily(
      snapshot_date TEXT,artist_key TEXT,monthly_listeners INTEGER,collected_at INTEGER,
      PRIMARY KEY(snapshot_date,artist_key));
  `);
  const [first, second, third] = SPOTIFY_TARGET_ARTISTS.map(artist => artist.artist_key);
  sqlite.prepare('INSERT INTO sh_spotify_collection_runs VALUES(?,?,?,?,?,?,?)')
    .run('2026-10-18', 'complete', now, now, 4, 1, 1);
  const summary = sqlite.prepare('INSERT INTO sh_spotify_artist_daily VALUES(?,?,?,?)');
  // first: actual rows on the complete date; second: carried-only that day
  // (actual_track_count=0) with actual rows the day before; third: newest
  // summary row predates migration 080 (NULL evidence) while daily actual
  // rows exist that day, so only third pays the daily range probe.
  summary.run('2026-10-18', first, 2, now);
  summary.run('2026-10-18', second, 0, null);
  summary.run('2026-10-17', second, 1, now - 24 * 3600000);
  summary.run('2026-10-18', third, null, null);
  const target = sqlite.prepare('INSERT INTO sh_spotify_track_targets VALUES(?,?)');
  const daily = sqlite.prepare('INSERT INTO sh_spotify_playcount_daily VALUES(?,?,?,?,?,?)');
  target.run('t4', third);
  daily.run('2026-10-18', 't4', 40, 4, now - 1000, 0);
  daily.run('2026-10-17', 't4', 36, 3, now - 24 * 3600000, 0);
  const statements = [];
  const adapter = { prepare(sql) {
    statements.push(sql);
    return { bind(...args) { return {
      all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
      first: async () => sqlite.prepare(sql).get(...args) ?? null,
    }; } };
  } };
  const rows = await auditSpotifyD1(adapter, now);
  assert.match(rows[1].detail, /latest actual=2026-10-18; tracks=2/);
  assert.equal(rows[1].status, 'OK');
  // Carried-only artist reports the previous actual day from the summary.
  assert.match(rows[2].detail, /latest actual=2026-10-17; tracks=1/);
  assert.equal(rows[2].status, 'OK');
  // NULL-evidence artist falls back to the daily probe and finds today.
  assert.match(rows[3].detail, /latest actual=2026-10-18; tracks=1/);
  assert.equal(rows[3].status, 'OK');
  assert.equal(statements.filter(sql => sql.includes('sh_spotify_artist_daily')).length, 1);
  const rangeProbes = statements.filter(sql => sql.includes('target.artist_key=?'));
  assert.equal(rangeProbes.length, 1);
  assert.ok(rangeProbes.every(sql => sql.includes('COALESCE(d.is_carried_forward,0)=0')));
});

test('newer non-complete run still reads actual evidence from the summary', async () => {
  const statements = [];
  const db = { prepare(sql) {
    statements.push(sql);
    return { bind() { return {
      all: async () => sql.includes('sh_spotify_artist_daily')
        ? { results: SPOTIFY_TARGET_ARTISTS.map(artist => ({
          snapshot_date: '2026-10-18', artist_key: artist.artist_key,
          actual_track_count: 5, actual_collected_at: now,
        })) }
        : { results: [
          { snapshot_date: '2026-10-18', status: 'queued', completed_at: null, tracks_collected: 0, albums_queued: 1, albums_completed: 0 },
          { snapshot_date: '2026-10-17', status: 'complete', completed_at: now, tracks_collected: 4, albums_queued: 1, albums_completed: 1 },
        ] },
      first: async () => ({ snapshot_date: '2026-10-18', tracks: 5, collected_at: now, monthly_listeners: 0 }),
    }; } };
  } };
  const rows = await auditSpotifyD1(db, now);
  assert.ok(rows.slice(1, 4).every(row => row.status === 'OK'));
  assert.equal(statements.filter(sql => sql.includes('sh_spotify_artist_daily')).length, 1);
  assert.equal(statements.filter(sql => sql.includes('target.artist_key=?')).length, 0);
});
