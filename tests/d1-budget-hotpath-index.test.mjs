import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const descriptor = JSON.parse(read('database/facts-db.json'));
const prSchema = read('worker/scripts/apply-facts-pr-schema.mjs');
const offlineActions = read('worker/scripts/run-runtime-offline-maintenance-actions.mjs');
const runtime = JSON.parse(read('worker/wrangler.runtime.jsonc'));
const migration = (name) => read(`database/facts-migrations/${name}`);

test('MINUTE_DB deployment selects changed migrations through the current schema tip', () => {
  assert.equal(descriptor.binding, 'MINUTE_DB');
  assert.equal(descriptor.schema, descriptor.migrations.at(-1));
  assert.equal(descriptor.migrations[0], 'database/facts-migrations/025_d1_budget_hotpath_index.sql');
  assert.ok(descriptor.migrations.length >= 46);
  assert.deepEqual(descriptor.migrations, [...descriptor.migrations].sort());
  assert.equal(new Set(descriptor.migrations).size, descriptor.migrations.length);
  for (const path of descriptor.migrations) {
    assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), path);
  }
  // Changed-only selection with a schema-tip fallback; special cases stay guarded.
  assert.match(prSchema, /descriptor\.migrations/);
  assert.match(prSchema, /changed-migration-set/);
  assert.match(prSchema, /schema-tip-fallback/);
  assert.match(prSchema, /FACTS_DEPLOY_CHANGED_ONLY/);
  assert.match(prSchema, /appleMusicCompatibilityPresent/);
  assert.match(prSchema, /playbackPositionColumnPresent/);
  assert.match(prSchema, /syncTrackHistoryR2Days/);
});

test('hotpath migrations keep bounded index shapes and avoid full scans', () => {
  assert.match(
    migration('025_d1_budget_hotpath_index.sql'),
    /ON sh_minute_facts\(\s*source_code,\s*minute_at DESC,\s*id DESC,\s*channel_id,\s*observed_at,\s*is_broadcasting\s*\)/s,
  );
  assert.match(migration('025_d1_budget_hotpath_index.sql'), /ON sh_minute_fact_jobs\(status, job_kind, minute_at, id\)/);
  assert.doesNotMatch(migration('030_compact_track_history_source.sql'), /ROW_NUMBER\(\) OVER/);
  assert.doesNotMatch(migration('035_recover_dashboard_rollup_schema.sql'), /FROM sh_minute_facts/);
  assert.match(migration('039_reduce_fact_write_amplification.sql'), /DROP INDEX IF EXISTS idx_sh_minute_facts_source_minute_desc/);
  assert.doesNotMatch(migration('039_reduce_fact_write_amplification.sql'), /CREATE INDEX|INSERT|UPDATE|DELETE/);
  assert.doesNotMatch(migration('041_restore_complete_live_metrics.sql'), /SELECT previous/);
  assert.match(migration('043_retire_repair_candidate_index.sql'), /DROP INDEX IF EXISTS idx_sh_minute_facts_repair_candidates/);
  assert.doesNotMatch(migration('043_retire_repair_candidate_index.sql'), /CREATE INDEX|FROM sh_minute_facts|INSERT|UPDATE|DELETE/);
  assert.doesNotMatch(migration('044_retire_minute_fact_repair_work.sql'), /FROM sh_minute_facts|CREATE INDEX/);
  assert.match(migration('046_track_minute_fact_pending_age.sql'), /MIN\(CASE WHEN status='pending' THEN updated_at END\)/);
  assert.doesNotMatch(migration('046_track_minute_fact_pending_age.sql'), /MIN\(minute_at\)/);
  assert.doesNotMatch(
    migration('047_join_latest_daily_members.sql'),
    /SELECT d\.last_total_member_count FROM sh_total_member_daily/,
  );
  assert.match(migration('048_use_counter_current_projection.sql'), /FROM sh_track_counter_current cc/);
  assert.doesNotMatch(migration('048_use_counter_current_projection.sql'), /FROM sh_track_counter_changes cc/);
  assert.match(migration('051_canonical_rollup_minute_range.sql'), /INDEXED BY idx_sh_minute_facts_time/);
  assert.match(migration('059_current_daily_summary_5m.sql'), /NEW\.minute_at%300000=0/);
  assert.doesNotMatch(migration('064_retire_redundant_indexes.sql'), /CREATE INDEX|INSERT|UPDATE|DELETE/);
  assert.match(migration('065_direct_5m_stream_history.sql'), /DROP TABLE IF EXISTS sh_stream_5m_average_read_model/);
  assert.match(migration('068_retire_legacy_d1_materializations.sql'), /DROP TABLE IF EXISTS sh_pages_track_history_read_model/);
  assert.doesNotMatch(migration('035_recover_dashboard_rollup_schema.sql'), /ANALYZE|PRAGMA optimize/);
  assert.doesNotMatch(migration('038_deploy_safe_remaining_hotpaths.sql'), /INSERT|FROM sh_tracks|ANALYZE|PRAGMA optimize/);
  assert.doesNotMatch(migration('042_minute_fact_repair_candidate_index.sql'), /INSERT|UPDATE|DELETE|ANALYZE|PRAGMA optimize/);
  assert.doesNotMatch(migration('050_reduce_minute_job_write_amplification.sql'), /CREATE INDEX|INSERT|DELETE|ANALYZE|PRAGMA optimize/);
});

test('production keeps realtime derive bounded while Actions owns ordinary reconstruction', () => {
  for (const name of [
    'HISTORICAL_REBUILD_ENABLED',
    'REBUILD_HISTORICAL_BACKFILL_ENABLED',
    'MINUTE_FACT_ACTIONS_MAINTENANCE_ENABLED',
    'REBUILD_HISTORICAL_BACKFILL_INTERVAL_MS',
    'MINUTE_FACT_REPAIR_BURST_ENABLED',
  ]) {
    assert.equal(Object.hasOwn(runtime.vars, name), false, name);
  }
  assert.equal(runtime.vars.DERIVE_DISPATCH_LIMIT, 2);
  assert.equal(runtime.vars.DERIVE_REVISION_RECOVERY_LIMIT, 1);
  assert.equal(runtime.vars.LIVE_DERIVE_DIRECT_QUEUE_ENABLED, true);
  assert.equal(runtime.vars.LIVE_DERIVE_INLINE_ENABLED, true);
  assert.equal(runtime.vars.MINUTE_FACT_TIMEOUT_MS, 0);
  assert.equal(runtime.vars.REVISION_PROGRESS_R2_ENABLED, false);
  assert.equal(runtime.vars.DERIVE_REVISION_CHUNK_TRACKS, 20);
  assert.equal(Object.keys(runtime.vars).some((name) => name.startsWith('REBUILD_')), false);
  assert.equal(Object.keys(runtime.vars).some((name) => name.startsWith('GAP_SCAN_')), false);
  assert.match(offlineActions, /runRuntimeOfflineMaintenanceActions/);
  assert.match(offlineActions, /pruneOldSnapshots/);
  assert.match(offlineActions, /runRollupMaintenance/);

  const orderedDrain = runtime.queues.consumers.find(
    ({ queue }) => queue === 'stationhead-minute-derive',
  );
  assert.equal(orderedDrain.max_batch_size, 1);
  assert.equal(orderedDrain.max_concurrency, 1);
  assert.equal(runtime.queues.producers.some(({ binding }) => binding === 'MINUTE_DERIVE_QUEUE'), false);
  assert.equal(runtime.triggers, undefined);
});
