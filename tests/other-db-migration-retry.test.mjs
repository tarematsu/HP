import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(path, 'utf8');
const provisioner = read('worker/scripts/provision-other-db.mjs');
const migration = (name) => read(`database/other-migrations/${name}`);

test('OTHER_DB provisioning makes ADD COLUMN migrations retry-safe', () => {
  // Each replayed ADD COLUMN is guarded by a column-existence check first.
  assert.match(provisioner, /PRAGMA table_info\(\$\{tableName\}\)/);
  assert.match(provisioner, /if \(columns\.has\(name\)\) continue/);
  assert.match(provisioner, /ensureOfficialPartyMetricColumns\(\)/);
  assert.match(provisioner, /ensureSpotifyCatalogProgressColumns\(\)/);
  assert.match(provisioner, /ensureSpotifyStationheadIdentityColumn\(\)/);
  assert.match(provisioner, /columns\.has\('stationhead_track_id'\)/);
  assert.match(migration('039_official_party_materialized_metrics.sql'), /ADD COLUMN listener_min REAL/);
  assert.match(migration('044_spotify_catalog_progress.sql'), /ADD COLUMN catalog_total INTEGER NOT NULL DEFAULT 0/);
  assert.match(migration('052_spotify_stationhead_identity.sql'), /ADD COLUMN stationhead_track_id INTEGER/);
  assert.match(provisioner, /ensureSpotifyArtistDailyActualColumns\(\)/);
  assert.match(migration('080_spotify_artist_daily_actual_evidence.sql'), /ADD COLUMN actual_track_count INTEGER/);
  assert.match(migration('080_spotify_artist_daily_actual_evidence.sql'), /ADD COLUMN actual_collected_at INTEGER/);
});

test('OTHER_DB provisioning re-applies migration 080 when its columns are missing', () => {
  // Changed-only selection must not permanently skip migration 080 after a
  // failed introducing deploy: missing actual_* columns re-trigger it.
  assert.match(provisioner, /!activeMigrationFiles\.includes\(SPOTIFY_ARTIST_DAILY_ACTUAL_MIGRATION\)/);
  assert.match(provisioner, /!columns\.has\('actual_track_count'\) \|\| !columns\.has\('actual_collected_at'\)/);
  assert.match(provisioner, /applyMigration\(SPOTIFY_ARTIST_DAILY_ACTUAL_MIGRATION\)/);
});

test('Spotify Top 10 summary migration is safe to replay during full provisioning', () => {
  assert.match(migration('047_spotify_artist_daily_summary.sql'), /top10_delta INTEGER/);
  assert.doesNotMatch(migration('050_spotify_artist_top10_daily.sql'), /ALTER TABLE sh_spotify_artist_daily ADD COLUMN/);
  assert.match(migration('050_spotify_artist_top10_daily.sql'), /UPDATE sh_spotify_artist_daily/);
});

test('OTHER_DB provisioning tolerates Wrangler losing a completed file-import status', () => {
  assert.match(provisioner, /function completedRemoteFileImportDespiteWranglerRace\(error, args\)/);
  assert.match(provisioner, /args\.includes\('--file'\)/);
  assert.match(provisioner, /Not currently importing anything\./);
  assert.match(provisioner, /Processed\\s\+\\d\+\\s\+queries\?/);
});
