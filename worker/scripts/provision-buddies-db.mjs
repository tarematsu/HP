import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BUDDIES_ALL_TABLES } from './buddies-db-tables.mjs';
import { parseWranglerJsonOutput as parseJsonOutput, rowsFromWranglerJsonOutput as rowsFromJsonOutput, runWranglerSync } from './wrangler-command.mjs';

const workerRoot = resolve(import.meta.dirname, '..');
const wrangler = (args) => runWranglerSync(args, { cwd: workerRoot, stdio: ['ignore', 'pipe', 'inherit'] });
const repositoryRoot = resolve(workerRoot, '..');
const migrationsDir = resolve(repositoryRoot, 'database/buddies-migrations');
const metadataPath = resolve(repositoryRoot, 'database/buddies-db.json');
const databaseName = process.env.BUDDIES_DATABASE_NAME || 'stationhead-buddies';
const APPLE_MUSIC_COMPATIBILITY_MIGRATION = '008_remove_apple_music_compatibility.sql';
const APPLE_MUSIC_COMPATIBILITY_TABLES = Object.freeze([
  'sh_queue_items',
  'sh_track_like_current',
  'sh_track_like_observations',
]);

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

function tableColumns(table) {
  return new Set(remoteRows(`PRAGMA table_info(${table})`)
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
    console.warn('Changed-only buddies deployment has no usable base/head; applying all migrations.');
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
      changedPaths.has(`database/buddies-migrations/${migrationFile}`)
    ));
    console.log(JSON.stringify({
      operation: 'buddies-db-migration-selection',
      mode: 'changed-only',
      base_sha: baseSha,
      head_sha: headSha,
      selected,
    }));
    return selected;
  } catch (error) {
    console.warn(`Could not resolve changed buddies migrations; applying all: ${String(error?.message || error)}`);
    return migrationFiles;
  }
}

function removeAppleMusicCompatibilityColumns() {
  for (const table of APPLE_MUSIC_COMPATIBILITY_TABLES) {
    if (!tableColumns(table).has('apple_music_id')) continue;
    wrangler([
      'd1', 'execute', databaseName,
      '--remote', '--yes',
      '--command', `ALTER TABLE ${table} DROP COLUMN apple_music_id`,
    ]);
  }
}

function ensureTrackMetadataIsrcColumn() {
  let columns = tableColumns('sh_track_metadata');
  if (!columns.has('isrc')) {
    wrangler([
      'd1', 'execute', databaseName,
      '--remote', '--yes',
      '--command', 'ALTER TABLE sh_track_metadata ADD COLUMN isrc TEXT',
    ]);
    columns = tableColumns('sh_track_metadata');
  }
  if (!columns.has('isrc')) {
    throw new Error('Buddies schema verification failed; sh_track_metadata.isrc is missing');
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

const migrationFiles = readdirSync(migrationsDir)
  .filter((name) => name.endsWith('.sql'))
  .sort();
const selectedMigrationFiles = selectedDeploymentMigrations(migrationFiles, !databaseExisted);
for (const migrationFile of selectedMigrationFiles) {
  if (migrationFile === APPLE_MUSIC_COMPATIBILITY_MIGRATION) {
    removeAppleMusicCompatibilityColumns();
    continue;
  }
  wrangler([
    'd1', 'execute', databaseName,
    '--remote', '--yes',
    '--file', resolve(migrationsDir, migrationFile),
  ]);
}
ensureTrackMetadataIsrcColumn();

const tableList = BUDDIES_ALL_TABLES.map((table) => `'${table}'`).join(',');
const rows = remoteRows(
  `SELECT name FROM sqlite_schema WHERE type='table' AND name IN (${tableList}) ORDER BY name`,
);
const installed = new Set(rows.map((row) => row.name));
const missing = BUDDIES_ALL_TABLES.filter((table) => !installed.has(table));
if (missing.length) throw new Error(`Buddies schema verification failed; missing: ${missing.join(', ')}`);

writeFileSync(metadataPath, `${JSON.stringify({
  binding: 'DB',
  database_name: databaseName,
  database_id: databaseId,
  migrations_dir: 'database/buddies-migrations',
  schema: `database/buddies-migrations/${migrationFiles.at(-1)}`,
}, null, 2)}\n`);

console.log(JSON.stringify({
  ok: true,
  database_name: databaseName,
  database_id: databaseId,
  migrations_applied: selectedMigrationFiles,
  tables: installed.size,
  binding_change: {
    config: 'worker/wrangler.jsonc',
    binding: 'DB',
    database_name: databaseName,
    database_id: databaseId,
  },
}));
