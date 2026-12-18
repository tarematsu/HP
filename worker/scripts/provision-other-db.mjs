import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  OTHER_REQUIRED_TABLES,
  OTHER_RETIRED_MIGRATIONS,
  OTHER_RETIRED_OBJECTS,
} from './other-db-tables.mjs';
import { parseWranglerJsonOutput as parseJsonOutput, rowsFromWranglerJsonOutput as rowsFromJsonOutput } from './wrangler-command.mjs';

const workerRoot = resolve(import.meta.dirname, '..');
const repositoryRoot = resolve(workerRoot, '..');
const wranglerScript = resolve(workerRoot, 'node_modules/wrangler/bin/wrangler.js');
const migrationsDir = resolve(repositoryRoot, 'database/other-migrations');
const metadataPath = resolve(repositoryRoot, 'database/other-db.json');
const metadataConsolidationScript = resolve(workerRoot, 'scripts/consolidate-track-metadata.mjs');
const databaseName = process.env.OTHER_DATABASE_NAME || 'stationhead-other';
const BINDING = 'OTHER_DB';
const APPLE_MUSIC_COMPATIBILITY_TABLE = 'sh_host_queue_items';
const LEGACY_TRACK_METADATA_TABLE = 'sh_track_metadata';
const OBSOLETE_COLLECTION_TABLES = Object.freeze([
  'sh_host_raw_events',
  'sh_host_profile_snapshots',
  'sh_host_comments',
]);
const OFFICIAL_PARTY_SUMMARY_TABLE = 'sh_official_broadcast_summary';
const OFFICIAL_PARTY_METRICS_MIGRATION = '039_official_party_materialized_metrics.sql';
const SPOTIFY_COLLECTION_RUNS_TABLE = 'sh_spotify_collection_runs';
const SPOTIFY_CATALOG_PROGRESS_MIGRATION = '044_spotify_catalog_progress.sql';
const SPOTIFY_TRACK_ALIASES_TABLE = 'sh_spotify_track_aliases';
const SPOTIFY_STATIONHEAD_IDENTITY_MIGRATION = '052_spotify_stationhead_identity.sql';
const SPOTIFY_ARTIST_DAILY_TABLE = 'sh_spotify_artist_daily';
const SPOTIFY_ARTIST_DAILY_ACTUAL_MIGRATION = '080_spotify_artist_daily_actual_evidence.sql';

// Runtime writes the operational tables and Pages reads the public projections.
// Provisioning updates only those two explicit owners.
const configPaths = [
  resolve(workerRoot, 'wrangler.runtime.jsonc'),
  resolve(repositoryRoot, 'site/wrangler.jsonc'),
];

if (!process.env.CLOUDFLARE_API_TOKEN) {
  throw new Error('CLOUDFLARE_API_TOKEN is required');
}
if (!process.env.CLOUDFLARE_ACCOUNT_ID) {
  console.warn('CLOUDFLARE_ACCOUNT_ID is not set; Wrangler will infer the account from the API token.');
}

function completedRemoteFileImportDespiteWranglerRace(error, args) {
  if (args[0] !== 'd1' || args[1] !== 'execute' || !args.includes('--file')) return false;
  const stdout = String(error?.stdout || '');
  const stderr = String(error?.stderr || '');
  return stderr.includes('Not currently importing anything.')
    && /Processed\s+\d+\s+queries?\./u.test(stdout);
}

function wrangler(args) {
  try {
    return execFileSync(process.execPath, [wranglerScript, ...args], {
      cwd: workerRoot,
      env: process.env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    if (completedRemoteFileImportDespiteWranglerRace(error, args)) {
      console.warn('Wrangler lost the completed D1 import status; continuing after confirmed processed queries.');
      return String(error.stdout || '');
    }
    if (error.stderr) process.stderr.write(error.stderr);
    throw error;
  }
}

function listDatabases() {
  return parseJsonOutput(wrangler(['d1', 'list', '--json']));
}

function remoteRows(command) {
  return rowsFromJsonOutput(wrangler([
    'd1', 'execute', databaseName,
    '--remote', '--yes', '--json',
    '--command', command,
  ]));
}

function sqlList(values) {
  return values.map((value) => `'${String(value).replaceAll("'", "''")}'`).join(',');
}

function schemaObjects(names) {
  if (!names.length) return [];
  return remoteRows(`SELECT name,type FROM sqlite_schema
    WHERE name IN (${sqlList(names)}) ORDER BY name`);
}

function hasSchemaObject(name, type = null) {
  return schemaObjects([name]).some((row) => (
    String(row?.name || '') === name
    && (type == null || String(row?.type || '') === type)
  ));
}

function tableColumns(tableName) {
  return new Set(remoteRows(`PRAGMA table_info(${tableName})`)
    .map((row) => String(row?.name || '')));
}

function enabled(value) {
  return /^(?:1|true|yes|on)$/i.test(String(value || '').trim());
}

function selectedDeploymentMigrations(migrationFiles, forceAll = false) {
  if (forceAll || !enabled(process.env.D1_DEPLOY_CHANGED_ONLY)) return migrationFiles;
  const baseSha = String(process.env.DEPLOY_BASE_SHA || '').trim();
  const headSha = String(process.env.DEPLOY_HEAD_SHA || '').trim();
  if (!baseSha || !headSha || /^0+$/.test(baseSha)) {
    console.warn('Changed-only OTHER_DB deployment has no usable base/head; applying all migrations.');
    return migrationFiles;
  }
  try {
    const changedPaths = new Set(execFileSync('git', [
      'diff', '--name-only', `${baseSha}..${headSha}`,
    ], {
      cwd: repositoryRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).split(/\r?\n/u).map((value) => value.trim()).filter(Boolean));
    const selected = migrationFiles.filter((migrationFile) => (
      changedPaths.has(`database/other-migrations/${migrationFile}`)
    ));
    console.log(JSON.stringify({
      operation: 'other-db-migration-selection',
      mode: 'changed-only',
      base_sha: baseSha,
      head_sha: headSha,
      selected,
    }));
    return selected;
  } catch (error) {
    console.warn(`Could not resolve changed OTHER_DB migrations; applying all: ${String(error?.message || error)}`);
    return migrationFiles;
  }
}

function ensureOfficialPartyMetricColumns() {
  const columns = tableColumns(OFFICIAL_PARTY_SUMMARY_TABLE);
  const requiredColumns = [
    ['listener_min', 'REAL'],
    ['comment_count', 'INTEGER'],
    ['session_id', 'INTEGER'],
  ];
  for (const [name, type] of requiredColumns) {
    if (columns.has(name)) continue;
    wrangler([
      'd1', 'execute', databaseName,
      '--remote', '--yes',
      '--command', `ALTER TABLE ${OFFICIAL_PARTY_SUMMARY_TABLE} ADD COLUMN ${name} ${type}`,
    ]);
    columns.add(name);
  }
}

function ensureSpotifyCatalogProgressColumns() {
  const columns = tableColumns(SPOTIFY_COLLECTION_RUNS_TABLE);
  const requiredColumns = [
    ['catalog_total', 'INTEGER NOT NULL DEFAULT 0'],
    ['catalog_completed', 'INTEGER NOT NULL DEFAULT 0'],
  ];
  for (const [name, type] of requiredColumns) {
    if (columns.has(name)) continue;
    wrangler([
      'd1', 'execute', databaseName,
      '--remote', '--yes',
      '--command', `ALTER TABLE ${SPOTIFY_COLLECTION_RUNS_TABLE} ADD COLUMN ${name} ${type}`,
    ]);
    columns.add(name);
  }
}

function ensureSpotifyStationheadIdentityColumn() {
  const columns = tableColumns(SPOTIFY_TRACK_ALIASES_TABLE);
  if (columns.has('stationhead_track_id')) return;
  wrangler([
    'd1', 'execute', databaseName,
    '--remote', '--yes',
    '--command', `ALTER TABLE ${SPOTIFY_TRACK_ALIASES_TABLE} ADD COLUMN stationhead_track_id INTEGER`,
  ]);
}

function ensureSpotifyArtistDailyActualColumns() {
  const columns = tableColumns(SPOTIFY_ARTIST_DAILY_TABLE);
  const requiredColumns = [
    ['actual_track_count', 'INTEGER'],
    ['actual_collected_at', 'INTEGER'],
  ];
  for (const [name, type] of requiredColumns) {
    if (columns.has(name)) continue;
    wrangler([
      'd1', 'execute', databaseName,
      '--remote', '--yes',
      '--command', `ALTER TABLE ${SPOTIFY_ARTIST_DAILY_TABLE} ADD COLUMN ${name} ${type}`,
    ]);
    columns.add(name);
  }
}

function applyMigration(migrationFile) {
  const migrationPath = resolve(migrationsDir, migrationFile);
  if (migrationFile === SPOTIFY_CATALOG_PROGRESS_MIGRATION) {
    // Migration 044 only adds two columns and production may already contain
    // either or both after an earlier successful deployment. Replay it by
    // adding only missing columns instead of executing the raw ALTER statements.
    ensureSpotifyCatalogProgressColumns();
    return;
  }
  if (migrationFile === SPOTIFY_STATIONHEAD_IDENTITY_MIGRATION) {
    // Add the new column only once. The remaining compaction SQL is executed
    // only when this migration is part of the selected deployment diff.
    ensureSpotifyStationheadIdentityColumn();
    const remainderSql = readFileSync(migrationPath, 'utf8')
      .replace(/^[\s\S]*?ALTER TABLE sh_spotify_track_aliases\s+ADD COLUMN stationhead_track_id INTEGER;\s*/u, '');
    wrangler([
      'd1', 'execute', databaseName,
      '--remote', '--yes',
      `--command=${remainderSql}`,
    ]);
    return;
  }
  if (migrationFile === SPOTIFY_ARTIST_DAILY_ACTUAL_MIGRATION) {
    // Add the actual-evidence columns only once; the indexes and the
    // bounded three-day backfill in the remainder are replay-safe.
    ensureSpotifyArtistDailyActualColumns();
    const remainderSql = readFileSync(migrationPath, 'utf8')
      .replace(/^ALTER TABLE sh_spotify_artist_daily ADD COLUMN actual_track_count INTEGER;\s*/mu, '')
      .replace(/^ALTER TABLE sh_spotify_artist_daily ADD COLUMN actual_collected_at INTEGER;\s*/mu, '');
    wrangler([
      'd1', 'execute', databaseName,
      '--remote', '--yes',
      `--command=${remainderSql}`,
    ]);
    return;
  }
  if (migrationFile !== OFFICIAL_PARTY_METRICS_MIGRATION) {
    wrangler([
      'd1', 'execute', databaseName,
      '--remote', '--yes',
      '--file', migrationPath,
    ]);
    return;
  }

  // Migration 039 predates migration bookkeeping and contains non-idempotent
  // ADD COLUMN statements. Production may already have one or more columns,
  // so ensure only missing columns and then replay the idempotent backfill SQL.
  ensureOfficialPartyMetricColumns();
  const backfillSql = readFileSync(migrationPath, 'utf8')
    .replace(/^ALTER TABLE sh_official_broadcast_summary ADD COLUMN listener_min REAL;\s*/u, '')
    .replace(/^ALTER TABLE sh_official_broadcast_summary ADD COLUMN comment_count INTEGER;\s*/u, '')
    .replace(/^ALTER TABLE sh_official_broadcast_summary ADD COLUMN session_id INTEGER;\s*/u, '');
  wrangler([
    'd1', 'execute', databaseName,
    '--remote', '--yes',
    `--command=${backfillSql}`,
  ]);
}

function removeAppleMusicCompatibilityColumn() {
  const columns = tableColumns(APPLE_MUSIC_COMPATIBILITY_TABLE);
  if (!columns.has('apple_music_id')) return;
  wrangler([
    'd1', 'execute', databaseName,
    '--remote', '--yes',
    '--command', `ALTER TABLE ${APPLE_MUSIC_COMPATIBILITY_TABLE} DROP COLUMN apple_music_id`,
  ]);
}

function consolidateLegacyTrackMetadata() {
  if (!hasSchemaObject(LEGACY_TRACK_METADATA_TABLE, 'table')) {
    console.log(JSON.stringify({
      ok: true,
      skipped: true,
      operation: 'track-metadata-consolidation',
      reason: 'source-table-retired',
    }));
    return;
  }
  execFileSync(process.execPath, [metadataConsolidationScript], {
    cwd: workerRoot,
    env: {
      ...process.env,
      OTHER_DATABASE_NAME: databaseName,
      TRACK_METADATA_APPLY: 'true',
      TRACK_METADATA_DROP_SOURCE: 'true',
    },
    encoding: 'utf8',
    stdio: ['ignore', 'inherit', 'inherit'],
  });
}

function removeObsoleteCollectionTables() {
  const existing = schemaObjects(OBSOLETE_COLLECTION_TABLES)
    .filter((row) => String(row?.type || '') === 'table')
    .map((row) => String(row?.name || ''))
    .filter((name) => OBSOLETE_COLLECTION_TABLES.includes(name));
  if (!existing.length) return;
  const sql = existing.map((table) => `DROP TABLE IF EXISTS ${table};`).join('\n');
  wrangler([
    'd1', 'execute', databaseName,
    '--remote', '--yes',
    `--command=${sql}`,
  ]);
  console.log(JSON.stringify({
    ok: true,
    operation: 'retired-host-collection-cleanup',
    removed: existing,
  }));
}

function verifySchema() {
  const installed = new Map(schemaObjects(OTHER_REQUIRED_TABLES)
    .map((row) => [String(row.name), String(row.type)]));
  const missing = OTHER_REQUIRED_TABLES.filter((table) => installed.get(table) !== 'table');
  if (missing.length) {
    throw new Error(`OTHER_DB schema verification failed; missing tables: ${missing.join(', ')}`);
  }

  const retired = schemaObjects(OTHER_RETIRED_OBJECTS).map((row) => String(row.name));
  if (retired.length) {
    const metadataHint = retired.includes(LEGACY_TRACK_METADATA_TABLE)
      ? ' Track metadata consolidation did not remove the legacy OTHER_DB table.'
      : '';
    throw new Error(`OTHER_DB schema verification failed; retired objects remain: ${retired.join(', ')}.${metadataHint}`);
  }
}

let database = listDatabases().find((item) => item.name === databaseName);
const databaseExisted = Boolean(database);
if (!database) {
  wrangler(['d1', 'create', databaseName]);
  database = listDatabases().find((item) => item.name === databaseName);
}
if (!database) throw new Error(`Wrangler did not create or list ${databaseName}`);

const databaseId = database.uuid || database.id || database.database_id;
if (!databaseId) throw new Error(`Could not determine database id for ${databaseName}`);

for (const configPath of configPaths) {
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  const bindings = Array.isArray(config.d1_databases) ? config.d1_databases : [];
  const nextBinding = { binding: BINDING, database_name: databaseName, database_id: databaseId };
  const index = bindings.findIndex((item) => item.binding === BINDING);
  if (index >= 0) bindings[index] = nextBinding;
  else bindings.push(nextBinding);
  config.d1_databases = bindings;
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
}

const retiredMigrationFiles = new Set(OTHER_RETIRED_MIGRATIONS);
const migrationFiles = readdirSync(migrationsDir)
  .filter((name) => name.endsWith('.sql'))
  .sort();
const availableMigrationFiles = migrationFiles.filter((name) => !retiredMigrationFiles.has(name));
const activeMigrationFiles = selectedDeploymentMigrations(availableMigrationFiles, !databaseExisted);
for (const migrationFile of activeMigrationFiles) applyMigration(migrationFile);
// Changed-only selection loses a migration forever if the deploy that
// introduced it fails before provisioning (2026-12-18: migration 080 was
// skipped that way and the Spotify writers errored on the missing
// actual_* columns). The writers require these columns, so re-apply the
// replay-safe migration whenever they are absent, selected or not.
if (databaseExisted
  && !activeMigrationFiles.includes(SPOTIFY_ARTIST_DAILY_ACTUAL_MIGRATION)
  && availableMigrationFiles.includes(SPOTIFY_ARTIST_DAILY_ACTUAL_MIGRATION)) {
  const columns = tableColumns(SPOTIFY_ARTIST_DAILY_TABLE);
  if (!columns.has('actual_track_count') || !columns.has('actual_collected_at')) {
    console.warn('Spotify artist-daily actual-evidence columns are missing; applying migration 080 outside the changed-only selection.');
    applyMigration(SPOTIFY_ARTIST_DAILY_ACTUAL_MIGRATION);
    activeMigrationFiles.push(SPOTIFY_ARTIST_DAILY_ACTUAL_MIGRATION);
  }
}
removeAppleMusicCompatibilityColumn();
consolidateLegacyTrackMetadata();
removeObsoleteCollectionTables();
verifySchema();

writeFileSync(metadataPath, `${JSON.stringify({
  binding: BINDING,
  database_name: databaseName,
  database_id: databaseId,
  schema: `database/other-migrations/${availableMigrationFiles.at(-1)}`,
}, null, 2)}\n`);
console.log(JSON.stringify({
  ok: true,
  database_name: databaseName,
  database_id: databaseId,
  migrations_applied: activeMigrationFiles,
  tables: OTHER_REQUIRED_TABLES.length,
}));
