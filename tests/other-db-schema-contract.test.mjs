import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  OTHER_REQUIRED_TABLES,
  OTHER_RETIRED_MIGRATIONS,
  OTHER_RETIRED_OBJECTS,
} from '../worker/scripts/other-db-tables.mjs';
import {
  metadataValuePresent,
  normalizedIsrc,
} from '../worker/scripts/track-metadata-consolidation-lib.mjs';

test('OTHER_DB schema contract retains rankings and active Sakurazaka raw/derived collection', () => {
  assert.ok(OTHER_REQUIRED_TABLES.includes('sh_channel_rankings'));
  assert.ok(OTHER_REQUIRED_TABLES.includes('sh_weekly_ranking_read_model'));
  assert.ok(OTHER_REQUIRED_TABLES.includes('sh_sakurazaka46jp_main'));
  assert.equal(OTHER_REQUIRED_TABLES.includes('sh_sakurazaka46jp_chat'), false);
  assert.equal(OTHER_REQUIRED_TABLES.includes('sh_sakurazaka46jp_track_metadata'), false);
  assert.ok(OTHER_RETIRED_OBJECTS.includes('sh_sakurazaka46jp_track_metadata'));
  assert.ok(OTHER_REQUIRED_TABLES.includes('sh_sakurazaka46jp_collection_tests'));
  assert.ok(OTHER_RETIRED_OBJECTS.includes('sh_track_metadata'));
  assert.ok(OTHER_RETIRED_OBJECTS.includes('sh_playback_channel_current'));
  assert.ok(OTHER_RETIRED_OBJECTS.includes('sh_sakurazaka46jp_chat'));
  assert.ok(OTHER_RETIRED_OBJECTS.includes('sh_nogizaka46smej_chat'));
  assert.deepEqual(OTHER_RETIRED_MIGRATIONS, [
    '005_legacy_history_tables.sql',
    '006_legacy_snapshot_stream_count.sql',
  ]);
});

test('active ranking schema is separated from the retired legacy archive migration', () => {
  const migration = readFileSync('database/other-migrations/014_restore_channel_rankings.sql', 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS sh_channel_rankings/);
  assert.doesNotMatch(migration, /sh_legacy_snapshots/);
});

test('featured ranking reads keep the channel/date/rank expression index', () => {
  const migrationPath = 'database/other-migrations/015_channel_rankings_featured_index.sql';
  const migration = readFileSync(migrationPath, 'utf8');
  assert.match(migration, /ON sh_channel_rankings\(lower\(channel_name\), ranking_date, rank\)/);
});

test('weekly ranking read model has one canonical payload row', () => {
  const migration = readFileSync('database/other-migrations/037_weekly_ranking_read_model.sql', 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS sh_weekly_ranking_read_model/);
  assert.match(migration, /id INTEGER PRIMARY KEY CHECK \(id = 1\)/);
  assert.match(migration, /payload_json TEXT NOT NULL/);
  assert.match(migration, /refreshed_at INTEGER NOT NULL/);
});

test('OTHER_DB metadata advances through collection test to the pending official listening party', () => {
  const rawMigration = readFileSync('database/other-migrations/016_sakurazaka46jp_raw_collection.sql', 'utf8');
  const derivedMigration = readFileSync('database/other-migrations/017_sakurazaka_raw_derived_metadata.sql', 'utf8');
  const collectionTestMigration = readFileSync('database/other-migrations/018_sakurazaka_collection_test.sql', 'utf8');
  const cleanupMigration = readFileSync('database/other-migrations/058_remove_stationhead_comments.sql', 'utf8');
  const migrationPath = 'database/other-migrations/019_rock_in_japan_2026_listening_party.sql';
  const migration = readFileSync(migrationPath, 'utf8');
  const metadata = JSON.parse(readFileSync('database/other-db.json', 'utf8'));
  assert.equal(metadata.schema, migrationPath);
  assert.match(rawMigration, /sh_sakurazaka46jp_main/);
  assert.match(cleanupMigration, /DROP TABLE IF EXISTS sh_sakurazaka46jp_chat/);
  assert.match(cleanupMigration, /DROP TABLE IF EXISTS sh_nogizaka46smej_chat/);
  assert.match(derivedMigration, /CREATE TABLE IF NOT EXISTS sh_sakurazaka46jp_track_metadata/);
  assert.match(derivedMigration, /PRIMARY KEY\(session_id, observed_at, position\)/);
  assert.doesNotMatch(derivedMigration, /ALTER TABLE/);
  assert.match(collectionTestMigration, /CREATE TABLE IF NOT EXISTS sh_sakurazaka46jp_collection_tests/);
  assert.match(migration, /2026\.09\.21 『ROCK IN JAPAN FESTIVAL 2026 SETLIST LISTENING PARTY』/);
  assert.match(migration, /1789958700000/);
  assert.match(migration, /sample_count,listener_avg,listener_max,likes_max,distinct_tracks,refreshed_at/);
});

test('remote provisioning and local smoke tests share the schema contract', () => {
  const provisioner = readFileSync('worker/scripts/provision-other-db.mjs', 'utf8');
  const smokeTest = readFileSync('site/scripts/test-local-d1.mjs', 'utf8');
  assert.match(provisioner, /from '\.\/other-db-tables\.mjs'/);
  assert.match(provisioner, /consolidateLegacyTrackMetadata\(\)/);
  assert.match(smokeTest, /OTHER_REQUIRED_TABLES/);
  assert.match(smokeTest, /migrationFiles\('database\/other-migrations'/);
});

test('OTHER_DB provisioning treats retired metadata as an expected no-op', () => {
  const provisioner = readFileSync('worker/scripts/provision-other-db.mjs', 'utf8');
  assert.match(provisioner, /LEGACY_TRACK_METADATA_TABLE = 'sh_track_metadata'/);
  assert.match(provisioner, /if \(!hasSchemaObject\(LEGACY_TRACK_METADATA_TABLE, 'table'\)\)/);
  assert.match(provisioner, /reason: 'source-table-retired'/);
});

test('metadata consolidation compares canonical ISRC values and recognizes missing text', () => {
  assert.equal(normalizedIsrc(' jp-ab c-123 '), 'JPABC123');
  assert.equal(normalizedIsrc('JPABC123'), 'JPABC123');
  assert.equal(metadataValuePresent('  '), false);
  assert.equal(metadataValuePresent(null), false);
  assert.equal(metadataValuePresent('title'), true);
});

test('database workflow tracks contracts and serializes cross-database cleanup', () => {
  const databaseWorkflow = readFileSync('.github/workflows/database.yml', 'utf8');
  // OTHER_DB is provisioned exactly once (Deploy production workflow_call);
  // the workflow no longer path-tracks the table contract or chains
  // other-db behind buddies-db (double-provision removal).
  assert.match(databaseWorkflow, /run: node scripts\/provision-other-db\.mjs/);
  assert.match(databaseWorkflow, /group: sh-database-operations-v2/);
  assert.doesNotMatch(databaseWorkflow, /needs: buddies-db/);
});
