import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { runRuntimeOfflineMaintenanceActions } from '../worker/scripts/run-runtime-offline-maintenance-actions.mjs';

const workflow = readFileSync(new URL('../.github/workflows/run-runtime-offline-maintenance.yml', import.meta.url), 'utf8');
const dataRepairWorkflow = readFileSync(new URL('../.github/workflows/run-data-integrity-repair.yml', import.meta.url), 'utf8');
const dailyDeepWorkflow = readFileSync(new URL('../.github/workflows/run-daily-deep-repair.yml', import.meta.url), 'utf8');
const runner = readFileSync(new URL('../worker/scripts/run-runtime-offline-maintenance-actions.mjs', import.meta.url), 'utf8');
const deployed = readFileSync(new URL('../worker/src/runtime-orchestrator-deployed-entry.js', import.meta.url), 'utf8');
const runtime = JSON.parse(readFileSync(new URL('../worker/wrangler.runtime.jsonc', import.meta.url), 'utf8'));

function statusDatabase(writes) {
  return {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async run() {
              writes.push({ sql, values });
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
}

test('repair responsibilities are split across independent 30-minute, four-hour, and daily workflows', () => {
  assert.doesNotMatch(workflow, /workflow_run:/);
  assert.match(workflow, /cron: '11,41 \* \* \* \*'/);
  assert.match(workflow, /RUNTIME_MAINTENANCE_COLLECTOR_ID: other-cron/);
  assert.match(workflow, /RUNTIME_MAINTENANCE_LIGHT_ONLY: 'true'/);
  assert.match(workflow, /RUNTIME_MAINTENANCE_SKIP_REBUILD: 'true'/);
  assert.doesNotMatch(workflow, /publish-recent-daily-summaries-actions\.mjs/);
  assert.doesNotMatch(workflow, /detect-pages-read-model-revision-drift-actions\.mjs/);
  assert.doesNotMatch(workflow, /run-minute-facts-gap-scan-actions\.mjs/);
  assert.match(workflow, /cancel-in-progress: false/);

  assert.match(dataRepairWorkflow, /cron: '31 \*\/4 \* \* \*'/);
  assert.match(dataRepairWorkflow, /run-minute-facts-gap-scan-actions\.mjs/);
  assert.match(dataRepairWorkflow, /run-runtime-offline-maintenance-actions\.mjs/);
  assert.match(dataRepairWorkflow, /RUNTIME_MAINTENANCE_COLLECTOR_ID: data-integrity-repair-actions/);
  assert.match(dataRepairWorkflow, /RUNTIME_MAINTENANCE_REBUILD_ONLY: 'true'/);
  // Scheduled runs must not force (force bypasses the D1 budget cap);
  // only manual dispatch keeps the override.
  assert.match(dataRepairWorkflow, /RUNTIME_MAINTENANCE_FORCE: \$\{\{ github\.event_name == 'workflow_dispatch' && 'true' \|\| 'false' \}\}/);
  assert.match(dataRepairWorkflow, /RUNTIME_MAINTENANCE_ROWS_READ_CAP: '125000'/);
  assert.match(dataRepairWorkflow, /RUNTIME_MAINTENANCE_ROWS_WRITTEN_CAP: '10000'/);
  assert.doesNotMatch(dataRepairWorkflow, /publish-recent-daily-summaries-actions\.mjs/);
  assert.doesNotMatch(dataRepairWorkflow, /detect-pages-read-model-revision-drift-actions\.mjs/);

  assert.match(dailyDeepWorkflow, /^\s*workflow_dispatch:\s*$/m);
  assert.doesNotMatch(dailyDeepWorkflow, /^\s*schedule:\s*$|cron:/m);
  assert.match(dailyDeepWorkflow, /RUNTIME_MAINTENANCE_COLLECTOR_ID: daily-deep-repair-actions/);
  assert.match(dailyDeepWorkflow, /RUNTIME_MAINTENANCE_SKIP_REBUILD: 'true'/);
  assert.match(dailyDeepWorkflow, /publish-recent-daily-summaries-actions\.mjs/);
  assert.doesNotMatch(dailyDeepWorkflow, /detect-pages-read-model-revision-drift-actions\.mjs/);
  assert.doesNotMatch(dailyDeepWorkflow, /pages-revision-drift|due_keys/);

  assert.match(runner, /RUNTIME_MAINTENANCE_LIGHT_ONLY/);
  assert.match(runner, /RUNTIME_MAINTENANCE_REBUILD_ONLY/);
  assert.match(runner, /RUNTIME_MAINTENANCE_SKIP_REBUILD/);
  assert.match(runner, /RUNTIME_MAINTENANCE_COLLECTOR_ID/);
  assert.match(runner, /OFFLINE_REBUILD_MIN_INTERVAL_MS = 4 \* 60 \* 60_000/);
});

test('runtime read-model maintenance has a soft in-process D1 budget cap, no external write guard', () => {
  assert.doesNotMatch(workflow, /cloudflare-d1-write-guard\.mjs/);
  assert.doesNotMatch(dataRepairWorkflow, /cloudflare-d1-write-guard\.mjs/);
  assert.doesNotMatch(dailyDeepWorkflow, /cloudflare-d1-write-guard\.mjs/);
  assert.doesNotMatch(runner, /d1-budget-guard/);
  assert.match(runner, /RUNTIME_MAINTENANCE_ROWS_READ_CAP/);
  assert.match(runner, /RUNTIME_MAINTENANCE_ROWS_WRITTEN_CAP/);
  assert.match(runner, /budget_skipped/);
});

test('lightweight mode stops after inbox recovery and prediction', async () => {
  const writes = [];
  const calls = [];
  const now = 1_000;
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => now,
    lightOnly: true,
    env: { BUDDIES_DB: {}, MINUTE_DB: {}, OTHER_DB: statusDatabase(writes) },
    runInboxRecovery: async () => { calls.push('inbox'); return 'inbox'; },
    runPrediction: async () => { calls.push('prediction'); return 'prediction'; },
    runRollup: async () => assert.fail('rollup must not run in lightweight mode'),
    runRebuilds: async () => assert.fail('rebuild must not run in lightweight mode'),
    runRetention: async () => assert.fail('retention must not run in lightweight mode'),
  });

  assert.deepEqual(calls, ['inbox', 'prediction']);
  assert.deepEqual(writes.map(({ values }) => values[1]), ['running', 'ok']);
  assert.equal(result.event, 'runtime_light_maintenance_actions_complete');
});

test('four-hour rebuild-only mode never invokes prediction, rollup, or retention', async () => {
  const writes = [];
  const calls = [];
  const now = 2_000_000;
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => now,
    force: true,
    rebuildOnly: true,
    collectorId: 'data-integrity-repair-actions',
    env: { BUDDIES_DB: {}, MINUTE_DB: {}, OTHER_DB: statusDatabase(writes) },
    runInboxRecovery: async () => { calls.push('inbox'); return 'inbox'; },
    runPrediction: async () => assert.fail('prediction must not run in rebuild-only mode'),
    runRollup: async () => assert.fail('rollup must not run in rebuild-only mode'),
    runRebuilds: async (env, dependencies) => {
      calls.push('rebuilds');
      assert.equal(dependencies.maxJobs, 1);
      assert.equal(dependencies.maxPasses, 1);
      assert.equal(dependencies.totalBudgetMs, 60_000);
      return 'rebuilds';
    },
    runRetention: async () => assert.fail('retention must not run in rebuild-only mode'),
  });

  assert.deepEqual(calls, ['inbox', 'rebuilds']);
  assert.equal(writes[0].values[0], 'data-integrity-repair-actions');
  assert.equal(result.event, 'runtime_rebuild_maintenance_actions_complete');
  assert.equal(result.rebuilds, 'rebuilds');
});

test('daily deep mode repairs aggregates but leaves minute rebuilds to the four-hour lane', async () => {
  const writes = [];
  const calls = [];
  const now = 3_000_000;
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => now,
    force: true,
    skipRebuild: true,
    collectorId: 'daily-deep-repair-actions',
    env: { BUDDIES_DB: {}, MINUTE_DB: {}, OTHER_DB: statusDatabase(writes) },
    runInboxRecovery: async () => { calls.push('inbox'); return 'inbox'; },
    runPrediction: async () => { calls.push('prediction'); return 'prediction'; },
    runRollup: async () => { calls.push('rollup'); return 'rollup'; },
    runRebuilds: async () => assert.fail('daily deep mode must not process rebuild jobs'),
    runRetention: async () => { calls.push('retention'); return 'retention'; },
  });

  assert.deepEqual(calls, ['inbox', 'prediction', 'rollup', 'retention']);
  assert.equal(writes[0].values[0], 'daily-deep-repair-actions');
  assert.equal(result.rebuilds.skipped, true);
  assert.equal(result.rebuilds.reason, 'separate-integrity-repair');
});

test('recent successful lightweight attempt coalesces before any work', async () => {
  const writes = [];
  const calls = [];
  const now = 2_000_000;
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => now,
    env: { BUDDIES_DB: {}, MINUTE_DB: {}, OTHER_DB: statusDatabase(writes) },
    loadMaintenanceStatus: async () => ({
      status: 'ok',
      last_attempt_at: now - 30_000,
      last_success_at: now - 60 * 60_000,
    }),
    runInboxRecovery: async () => { calls.push('inbox'); },
    runPrediction: async () => { calls.push('prediction'); },
    runRollup: async () => { calls.push('rollup'); },
    runRebuilds: async () => { calls.push('rebuilds'); },
    runRetention: async () => { calls.push('retention'); },
  });

  assert.deepEqual(calls, []);
  assert.deepEqual(writes, []);
  assert.equal(result.event, 'runtime_offline_maintenance_actions_coalesced');
  assert.equal(result.reason, 'recent-success');
});

test('full maintenance remains available for the daily deep pass with sustainable retention throughput', async () => {
  const calls = [];
  const writes = [];
  const now = 1_000;
  const buddiesDb = { name: 'buddies' };
  const minuteDb = { name: 'minute' };
  const otherDb = statusDatabase(writes);
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => now,
    force: true,
    env: { BUDDIES_DB: buddiesDb, MINUTE_DB: minuteDb, OTHER_DB: otherDb },
    runInboxRecovery: async () => { calls.push('inbox'); return 'inbox'; },
    runPrediction: async () => { calls.push('prediction'); return 'prediction'; },
    runRollup: async (...args) => {
      calls.push('rollup');
      assert.deepEqual(args, [buddiesDb, otherDb, minuteDb, now]);
      return 'rollup';
    },
    runRebuilds: async (env, dependencies) => {
      calls.push('rebuilds');
      assert.equal(dependencies.maxJobs, 1);
      assert.equal(dependencies.maxPasses, 1);
      return 'rebuilds';
    },
    runRetention: async () => { calls.push('retention'); return 'retention'; },
  });

  assert.deepEqual(calls, ['inbox', 'prediction', 'rollup', 'rebuilds', 'retention']);
  assert.equal(result.event, 'runtime_offline_maintenance_actions_complete');
  assert.match(runner, /SNAPSHOT_RETENTION_INTERVAL_MS: 24 \* 60 \* 60_000/);
  assert.doesNotMatch(runner, /SNAPSHOT_RETENTION_BATCH_SIZE:/);
  assert.doesNotMatch(runner, /SNAPSHOT_RETENTION_MAX_BATCHES:/);
});

test('offline rebuild remains independently limited to four hours', async () => {
  const calls = [];
  const writes = [];
  const now = 20 * 60 * 60_000;
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => now,
    force: true,
    rebuildOnly: true,
    env: { BUDDIES_DB: {}, MINUTE_DB: {}, OTHER_DB: statusDatabase(writes) },
    loadRebuildStatus: async () => ({
      status: 'ok',
      last_attempt_at: now - 60 * 60_000,
      last_success_at: now - 60 * 60_000,
    }),
    runInboxRecovery: async () => { calls.push('inbox'); return 'inbox'; },
    runRebuilds: async () => assert.fail('rebuilds must wait for the four-hour cadence'),
  });

  assert.deepEqual(calls, ['inbox']);
  assert.equal(result.rebuilds.skipped, true);
  assert.equal(result.rebuilds.reason, 'rebuild-cadence');
});

test('legacy budget inputs cannot defer repair', async () => {
  const calls = [];
  const writes = [];
  await runRuntimeOfflineMaintenanceActions({
    now: () => 2_000,
    force: true,
    d1Allowed: false,
    d1SkipReason: 'projected-read-budget-exceeded',
    env: { BUDDIES_DB: {}, MINUTE_DB: {}, OTHER_DB: statusDatabase(writes) },
    runInboxRecovery: async () => { calls.push('inbox'); return 'inbox'; },
    runPrediction: async () => { calls.push('prediction'); return 'prediction'; },
    runRollup: async () => { calls.push('rollup'); return 'rollup'; },
    runRebuilds: async () => { calls.push('rebuilds'); return 'rebuilds'; },
    runRetention: async () => { calls.push('retention'); return 'retention'; },
  });
  assert.deepEqual(calls, ['inbox', 'prediction', 'rollup', 'rebuilds', 'retention']);
});

test('Actions persists runtime maintenance failures for public health', async () => {
  const writes = [];
  await assert.rejects(
    runRuntimeOfflineMaintenanceActions({
      now: () => 2_000,
      env: { BUDDIES_DB: {}, MINUTE_DB: {}, OTHER_DB: statusDatabase(writes) },
      runInboxRecovery: async () => ({ processed: 0 }),
      runPrediction: async () => { throw new Error('prediction failed'); },
      runRollup: async () => assert.fail('rollup must not run'),
      runRebuilds: async () => assert.fail('rebuilds must not run'),
      runRetention: async () => assert.fail('retention must not run'),
    }),
    /prediction failed/,
  );

  assert.deepEqual(writes.map(({ values }) => values[1]), ['running', 'error']);
  assert.equal(writes[1].values[4], 'prediction failed');
  assert.equal(writes[1].values[5], 'runtime_offline_maintenance_failed');
});

test('runtime deployment has no scheduled surface or offline relay queues', () => {
  assert.equal(runtime.triggers, undefined);
  assert.doesNotMatch(deployed, /scheduled\s*:|runRuntimeOrchestratorScheduled/);
  assert.equal(runtime.queues.consumers.some(({ queue }) => queue === 'stationhead-host-monitor'), false);
  assert.equal(runtime.queues.producers.some(({ binding }) => binding === 'HOST_MONITOR_QUEUE'), false);
});

test('maintenance summary carries observe-only D1 metering totals, per-database, and per-phase', async () => {
  const writes = [];
  const counters = () => ({
    statements: 0, rows_read: 0, rows_written: 0, changes: 0, max_single_rows_read: 0,
  });
  const buddies = { database: 'stationhead-buddies', counters: counters() };
  const minute = { database: 'stationhead-minute', counters: counters() };
  const other = statusDatabase(writes);
  other.database = 'stationhead-other';
  other.counters = counters();
  const bump = (db, rowsRead, rowsWritten = 0) => {
    db.counters.statements += 1;
    db.counters.rows_read += rowsRead;
    db.counters.rows_written += rowsWritten;
    db.counters.changes += rowsWritten;
    db.counters.max_single_rows_read = Math.max(db.counters.max_single_rows_read, rowsRead);
  };
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => 4_000_000,
    force: true,
    skipRebuild: true,
    env: { BUDDIES_DB: buddies, MINUTE_DB: minute, OTHER_DB: other },
    runInboxRecovery: async () => { bump(minute, 100, 2); return 'inbox'; },
    runPrediction: async () => { bump(other, 50, 1); return 'prediction'; },
    runRollup: async () => { bump(buddies, 1_000, 10); bump(other, 20); return 'rollup'; },
    runRebuilds: async () => assert.fail('rebuilds skipped'),
    runRetention: async () => { bump(other, 5, 5); return 'retention'; },
  });
  const metering = result.d1_metering;
  assert.equal(metering.available, true);
  assert.deepEqual(metering.totals, {
    statements: 5, rows_read: 1_175, rows_written: 18, changes: 18, max_single_rows_read: 1_000,
  });
  assert.equal(metering.by_database.buddies.database, 'stationhead-buddies');
  assert.equal(metering.by_database.minute.rows_read, 100);
  assert.equal(metering.by_database.other.rows_read, 75);
  assert.deepEqual(metering.phases.inbox_recovery, {
    statements: 1, rows_read: 100, rows_written: 2, changes: 2,
  });
  assert.equal(metering.phases.rollup.rows_read, 1_020);
  assert.equal(metering.phases.rebuilds.rows_read, 0);
  assert.deepEqual(metering.unattributed, {
    statements: 0, rows_read: 0, rows_written: 0, changes: 0,
  });
});

test('maintenance summary reports metering unavailable for unmetered bindings', async () => {
  const writes = [];
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => 5_000_000,
    force: true,
    lightOnly: true,
    env: { BUDDIES_DB: {}, MINUTE_DB: {}, OTHER_DB: statusDatabase(writes) },
    runInboxRecovery: async () => 'inbox',
    runPrediction: async () => 'prediction',
  });
  assert.equal(result.d1_metering.available, false);
  assert.equal(result.d1_metering.totals.rows_read, 0);
  assert.equal(result.d1_metering.by_database.other.available, false);
});

function meteredEnv(writes) {
  const counters = () => ({
    statements: 0, rows_read: 0, rows_written: 0, changes: 0, max_single_rows_read: 0,
  });
  const other = statusDatabase(writes);
  other.counters = counters();
  return {
    env: { BUDDIES_DB: { counters: counters() }, MINUTE_DB: { counters: counters() }, OTHER_DB: other },
    other,
  };
}

test('budget cap exceeded in light phases skips heavy phases, still completes ok, writes no rebuild status', async () => {
  const writes = [];
  const calls = [];
  const { env, other } = meteredEnv(writes);
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => 6_000_000,
    minimumIntervalMs: 0,
    env,
    runInboxRecovery: async () => { calls.push('inbox'); return 'inbox'; },
    runPrediction: async () => {
      calls.push('prediction');
      other.counters.rows_read += 125_001; // past the default read cap
      return 'prediction';
    },
    runRollup: async () => assert.fail('rollup must defer past the budget cap'),
    runRebuilds: async () => assert.fail('rebuilds must defer past the budget cap'),
    runRetention: async () => assert.fail('retention must defer past the budget cap'),
  });

  assert.deepEqual(calls, ['inbox', 'prediction']);
  assert.equal(result.ok, true);
  assert.equal(result.event, 'runtime_offline_maintenance_actions_complete');
  assert.deepEqual(result.budget_skipped, ['rollup', 'rebuilds', 'retention']);
  assert.deepEqual(result.rollup, { skipped: true, reason: 'budget-cap' });
  assert.equal(result.rebuilds.skipped, true);
  assert.equal(result.rebuilds.reason, 'budget-cap');
  assert.deepEqual(result.retention, { skipped: true, reason: 'budget-cap' });
  // Runtime status still ok; no rebuild success status, so rebuild cadence
  // state does not advance.
  assert.deepEqual(writes.map(({ values }) => values[1]), ['running', 'ok']);
  assert.deepEqual(
    writes.map(({ values }) => values[0]),
    ['other-cron', 'other-cron'],
  );
});

test('budget cap is rechecked at each heavy-phase boundary (written cap)', async () => {
  const writes = [];
  const calls = [];
  const { env, other } = meteredEnv(writes);
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => 7_000_000,
    minimumIntervalMs: 0,
    rowsWrittenCap: 10,
    env,
    runInboxRecovery: async () => { calls.push('inbox'); return 'inbox'; },
    runPrediction: async () => { calls.push('prediction'); return 'prediction'; },
    runRollup: async () => {
      calls.push('rollup');
      other.counters.rows_written += 11;
      return 'rollup';
    },
    runRebuilds: async () => assert.fail('rebuilds must defer once the written cap is exceeded'),
    runRetention: async () => assert.fail('retention must defer once the written cap is exceeded'),
  });

  assert.deepEqual(calls, ['inbox', 'prediction', 'rollup']);
  assert.equal(result.rollup, 'rollup');
  assert.deepEqual(result.budget_skipped, ['rebuilds', 'retention']);
  assert.equal(writes.some(({ values }) => values[0] === 'minute-offline-rebuild-actions'), false);
});

test('rebuild-only path applies the same budget preflight', async () => {
  const writes = [];
  const calls = [];
  const { env, other } = meteredEnv(writes);
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => 8_000_000,
    minimumIntervalMs: 0,
    rebuildOnly: true,
    env,
    runInboxRecovery: async () => {
      calls.push('inbox');
      other.counters.rows_read += 125_001;
      return 'inbox';
    },
    runRebuilds: async () => assert.fail('rebuilds must defer past the budget cap'),
  });

  assert.deepEqual(calls, ['inbox']);
  assert.equal(result.ok, true);
  assert.deepEqual(result.budget_skipped, ['rebuilds']);
  assert.equal(result.rebuilds.reason, 'budget-cap');
  assert.deepEqual(writes.map(({ values }) => values[1]), ['running', 'ok']);
  assert.equal(writes.some(({ values }) => values[0] === 'minute-offline-rebuild-actions'), false);
});

test('force bypasses the budget cap for every heavy phase', async () => {
  const writes = [];
  const calls = [];
  const { env, other } = meteredEnv(writes);
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => 9_000_000,
    force: true,
    env,
    runInboxRecovery: async () => { calls.push('inbox'); return 'inbox'; },
    runPrediction: async () => {
      calls.push('prediction');
      other.counters.rows_read += 125_001;
      return 'prediction';
    },
    runRollup: async () => { calls.push('rollup'); return 'rollup'; },
    runRebuilds: async () => { calls.push('rebuilds'); return 'rebuilds'; },
    runRetention: async () => { calls.push('retention'); return 'retention'; },
  });

  assert.deepEqual(calls, ['inbox', 'prediction', 'rollup', 'rebuilds', 'retention']);
  assert.deepEqual(result.budget_skipped, []);
});

test('forceRebuild bypasses the budget cap for rebuilds only', async () => {
  const writes = [];
  const calls = [];
  const { env, other } = meteredEnv(writes);
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => 10_000_000,
    minimumIntervalMs: 0,
    forceRebuild: true,
    env,
    runInboxRecovery: async () => { calls.push('inbox'); return 'inbox'; },
    runPrediction: async () => {
      calls.push('prediction');
      other.counters.rows_read += 125_001;
      return 'prediction';
    },
    runRollup: async () => assert.fail('rollup must still defer past the budget cap'),
    runRebuilds: async () => { calls.push('rebuilds'); return 'rebuilds'; },
    runRetention: async () => assert.fail('retention must still defer past the budget cap'),
  });

  assert.deepEqual(calls, ['inbox', 'prediction', 'rebuilds']);
  assert.equal(result.rebuilds, 'rebuilds');
  assert.deepEqual(result.budget_skipped, ['rollup', 'retention']);
  assert.equal(writes.some(({ values }) => values[0] === 'minute-offline-rebuild-actions'), true);
});

test('unmetered bindings fail open past the budget cap', async () => {
  const writes = [];
  const calls = [];
  const result = await runRuntimeOfflineMaintenanceActions({
    now: () => 11_000_000,
    minimumIntervalMs: 0,
    rowsReadCap: 0,
    rowsWrittenCap: 0,
    env: { BUDDIES_DB: {}, MINUTE_DB: {}, OTHER_DB: statusDatabase(writes) },
    runInboxRecovery: async () => { calls.push('inbox'); return 'inbox'; },
    runPrediction: async () => { calls.push('prediction'); return 'prediction'; },
    runRollup: async () => { calls.push('rollup'); return 'rollup'; },
    runRebuilds: async () => { calls.push('rebuilds'); return 'rebuilds'; },
    runRetention: async () => { calls.push('retention'); return 'retention'; },
  });

  assert.deepEqual(calls, ['inbox', 'prediction', 'rollup', 'rebuilds', 'retention']);
  assert.deepEqual(result.budget_skipped, []);
  assert.equal(result.d1_metering.available, false);
});
