import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

import { recoverStalledMinuteFactJobs } from '../src/minute-facts-inbox.js';
import { runOfflineMinuteRebuilds } from '../src/minute-offline-rebuild.js';
import { runRollupMaintenance } from '../src/rollup-maintenance-coordinator.js';
import { pruneOldSnapshots } from '../src/snapshot-retention.js';
import { runStreamGoalPrediction } from '../src/stream-goal-prediction.js';
import { createWranglerRemoteD1 } from './remote-d1-adapter.mjs';

const workerRoot = resolve(import.meta.dirname, '..');
const wranglerScript = resolve(workerRoot, 'node_modules/wrangler/bin/wrangler.js');
const DEFAULT_RUNTIME_MAINTENANCE_COLLECTOR_ID = 'other-cron';
const RUNTIME_MAINTENANCE_MIN_INTERVAL_MS = 10 * 60_000;
const OFFLINE_REBUILD_COLLECTOR_ID = 'minute-offline-rebuild-actions';
const OFFLINE_REBUILD_MIN_INTERVAL_MS = 4 * 60 * 60_000;
const databases = {
  buddies: process.env.BUDDIES_DATABASE_NAME || 'stationhead-buddies',
  minute: process.env.FACTS_DATABASE_NAME || 'stationhead-minute',
  other: process.env.OTHER_DATABASE_NAME || 'stationhead-other',
};

function positiveInteger(value, fallback, minimum, maximum) {
  const parsed = Math.trunc(Number(value));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(minimum, Math.min(maximum, parsed));
}

function enabled(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());
}

function budgetCap(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  return positiveInteger(value, fallback, 0, 100_000_000);
}

function collectorId(value, fallback = DEFAULT_RUNTIME_MAINTENANCE_COLLECTOR_ID) {
  const normalized = String(value ?? '').trim();
  return normalized || fallback;
}

function remoteDatabase(database, suffix) {
  return createWranglerRemoteD1({
    database,
    cwd: workerRoot,
    wranglerScript,
    tempPrefix: `.runtime-maintenance-${suffix}-`,
  });
}

function productionEnvironment() {
  return {
    BUDDIES_DB: remoteDatabase(databases.buddies, 'buddies'),
    MINUTE_DB: remoteDatabase(databases.minute, 'minute'),
    OTHER_DB: remoteDatabase(databases.other, 'other'),
    SNAPSHOT_RETENTION_ENABLED: true,
    SNAPSHOT_RETENTION_MS: 30 * 24 * 60 * 60_000,
    SNAPSHOT_RETENTION_INTERVAL_MS: 24 * 60 * 60_000,
    STREAM_GOAL_PREDICTION_INTERVAL_MS: 30 * 60_000,
  };
}

// D1 metering summary plus a soft budget cap. Production bindings are
// remote-D1 adapters exposing cumulative `counters`; injected bindings
// without them report available:false and zero totals. Phase values are
// additive-field diffs between snapshots (max_single_rows_read is
// cumulative-only, so it appears in totals/by_database, not in per-phase
// diffs). Anything outside a named phase (status reads/writes) lands in
// `unattributed`, so phases + unattributed reconcile to totals.
//
// The cap is checked only at heavy-phase boundaries (rollup, rebuilds,
// retention): if cumulative metered rows_read/rows_written already exceed
// the caps, that phase and subsequent heavy phases are deferred to a later
// run (result `budget_skipped`, status still ok, no rebuild success status
// written, so internal cadence/state does not advance). Light phases
// (inbox recovery, prediction) always run. force bypasses the cap entirely
// and forceRebuild bypasses it for the rebuild phase. Unmetered bindings
// (available:false) fail open.
const METERING_BINDINGS = [
  ['buddies', 'BUDDIES_DB'],
  ['minute', 'MINUTE_DB'],
  ['other', 'OTHER_DB'],
];
const METERING_ADDITIVE_FIELDS = ['statements', 'rows_read', 'rows_written', 'changes'];

function meteringSnapshot(env) {
  const snapshot = {};
  for (const [name, binding] of METERING_BINDINGS) {
    const counters = env?.[binding]?.counters;
    const available = Boolean(counters && typeof counters === 'object');
    snapshot[name] = {
      available,
      database: typeof env?.[binding]?.database === 'string' ? env[binding].database : null,
      statements: 0,
      rows_read: 0,
      rows_written: 0,
      changes: 0,
      max_single_rows_read: 0,
    };
    if (available) {
      for (const field of [...METERING_ADDITIVE_FIELDS, 'max_single_rows_read']) {
        const value = Number(counters[field]);
        snapshot[name][field] = Number.isFinite(value) && value > 0 ? value : 0;
      }
    }
  }
  return snapshot;
}

function meteringDiff(after, before) {
  const diff = {};
  for (const field of METERING_ADDITIVE_FIELDS) diff[field] = after[field] - before[field];
  return diff;
}

function meteringTotals(snapshot) {
  const totals = { statements: 0, rows_read: 0, rows_written: 0, changes: 0, max_single_rows_read: 0 };
  for (const entry of Object.values(snapshot)) {
    for (const field of METERING_ADDITIVE_FIELDS) totals[field] += entry[field];
    totals.max_single_rows_read = Math.max(totals.max_single_rows_read, entry.max_single_rows_read);
  }
  return totals;
}

function d1MeteringSummary(env, phases) {
  const byDatabase = meteringSnapshot(env);
  const totals = meteringTotals(byDatabase);
  const unattributed = {};
  for (const field of METERING_ADDITIVE_FIELDS) {
    unattributed[field] = totals[field]
      - Object.values(phases).reduce((sum, phase) => sum + (phase[field] || 0), 0);
  }
  return {
    available: Object.values(byDatabase).some((entry) => entry.available),
    totals,
    by_database: byDatabase,
    phases,
    unattributed,
  };
}

function timestamp(clock, fallback) {
  const value = Number(clock());
  return Number.isFinite(value) ? value : fallback;
}

function errorText(error) {
  return String(error?.message || error || 'runtime offline maintenance failed').slice(0, 1000);
}

function inboxRecoveryOptions(options, startedAt) {
  return {
    now: startedAt,
    limit: positiveInteger(
      options.inboxRecoveryLimit ?? process.env.MINUTE_FACT_STALLED_RECOVERY_LIMIT,
      1000,
      1,
      5000,
    ),
    deadLimit: positiveInteger(
      options.inboxDeadRecoveryLimit ?? process.env.MINUTE_FACT_DEAD_REQUEUE_LIMIT,
      100,
      1,
      1000,
    ),
  };
}

async function loadMaintenanceStatus(db, collector = DEFAULT_RUNTIME_MAINTENANCE_COLLECTOR_ID) {
  if (!db?.prepare) return null;
  const statement = db.prepare(`SELECT status,last_attempt_at,last_success_at
    FROM sh_collector_status WHERE collector_id=? LIMIT 1`).bind(collector);
  if (typeof statement?.first !== 'function') return null;
  return statement.first();
}

function recentSuccessfulMaintenance(row, startedAt, minimumIntervalMs) {
  if (String(row?.status || '') !== 'ok') return false;
  const attemptAt = Number(row?.last_attempt_at);
  const successAt = Number(row?.last_success_at);
  const completedAt = Math.max(
    Number.isFinite(attemptAt) && attemptAt > 0 ? attemptAt : 0,
    Number.isFinite(successAt) && successAt > 0 ? successAt : 0,
  );
  return completedAt > 0
    && startedAt - completedAt >= 0
    && startedAt - completedAt < minimumIntervalMs;
}

async function writeMaintenanceStatus(db, {
  collectorId: statusCollectorId = DEFAULT_RUNTIME_MAINTENANCE_COLLECTOR_ID,
  status,
  attemptAt,
  successAt = null,
  error = null,
  failureCode = null,
  failureStage = null,
  failureSummary = null,
  failureHint = null,
  updatedAt,
}) {
  if (!db?.prepare) throw new Error('OTHER_DB binding missing for runtime maintenance health');
  await db.prepare(`
    INSERT INTO sh_collector_status(
      collector_id,status,last_attempt_at,last_success_at,last_error,
      failure_code,failure_stage,failure_summary,failure_hint,updated_at
    ) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)
    ON CONFLICT(collector_id) DO UPDATE SET
      status=excluded.status,
      last_attempt_at=excluded.last_attempt_at,
      last_success_at=CASE
        WHEN excluded.last_success_at IS NOT NULL THEN excluded.last_success_at
        ELSE sh_collector_status.last_success_at
      END,
      last_error=excluded.last_error,
      failure_code=excluded.failure_code,
      failure_stage=excluded.failure_stage,
      failure_summary=excluded.failure_summary,
      failure_hint=excluded.failure_hint,
      updated_at=excluded.updated_at
  `).bind(
    statusCollectorId,
    status,
    attemptAt,
    successAt,
    error,
    failureCode,
    failureStage,
    failureSummary,
    failureHint,
    updatedAt,
  ).run();
}

function skippedOfflineRebuildSummary(reason = 'rebuild-cadence') {
  return {
    event: 'offline_minute_rebuild_summary',
    skipped: true,
    reason,
    passes: 0,
    processed: 0,
    processed_rebuild: 0,
    processed_live: 0,
    failed: 0,
    dead: 0,
    skipped_budget: 0,
    duration_ms: 0,
    budget_exhausted: false,
  };
}

export async function runRuntimeOfflineMaintenanceActions(options = {}) {
  const clock = options.now || Date.now;
  const startedAt = Number(clock());
  if (!Number.isFinite(startedAt)) throw new Error('runtime offline maintenance start time is invalid');
  const deadline = startedAt + positiveInteger(
    process.env.RUNTIME_MAINTENANCE_DEADLINE_MS,
    12 * 60_000,
    60_000,
    14 * 60_000,
  );
  const env = options.env || productionEnvironment();
  const meteringPhases = {};
  const meteredPhase = async (name, run) => {
    const before = meteringTotals(meteringSnapshot(env));
    try {
      return await run();
    } finally {
      meteringPhases[name] = meteringDiff(meteringTotals(meteringSnapshot(env)), before);
    }
  };
  const runInboxRecovery = options.runInboxRecovery || recoverStalledMinuteFactJobs;
  const runPrediction = options.runPrediction || runStreamGoalPrediction;
  const runRollup = options.runRollup || runRollupMaintenance;
  const runRebuilds = options.runRebuilds || runOfflineMinuteRebuilds;
  const runRetention = options.runRetention || pruneOldSnapshots;
  const lightOnly = options.lightOnly === true || enabled(process.env.RUNTIME_MAINTENANCE_LIGHT_ONLY);
  const rebuildOnly = options.rebuildOnly === true || enabled(process.env.RUNTIME_MAINTENANCE_REBUILD_ONLY);
  const skipRebuild = options.skipRebuild === true || enabled(process.env.RUNTIME_MAINTENANCE_SKIP_REBUILD);
  const force = options.force === true || enabled(process.env.RUNTIME_MAINTENANCE_FORCE);
  const runtimeCollectorId = collectorId(
    options.collectorId ?? process.env.RUNTIME_MAINTENANCE_COLLECTOR_ID,
  );
  const minimumIntervalMs = positiveInteger(
    options.minimumIntervalMs ?? process.env.RUNTIME_MAINTENANCE_MIN_INTERVAL_MS,
    RUNTIME_MAINTENANCE_MIN_INTERVAL_MS,
    0,
    30 * 60_000,
  );
  const rebuildMinimumIntervalMs = positiveInteger(
    options.rebuildMinimumIntervalMs ?? process.env.OFFLINE_REBUILD_MIN_INTERVAL_MS,
    OFFLINE_REBUILD_MIN_INTERVAL_MS,
    0,
    24 * 60 * 60_000,
  );
  // Caps are per-run gates for the scheduled four-hour lane (6 runs/day),
  // sized against the daily D1 free budget (5M read / 100k written):
  // worst-case gate allowance is 750k read (15% of daily) and 60k written
  // per day, instead of the previous 3M read / 300k written. A heavy phase
  // already running can still overshoot; the gate only stops starting one
  // after light phases burned the allowance. Manual force bypasses this.
  const rowsReadCap = budgetCap(
    options.rowsReadCap ?? process.env.RUNTIME_MAINTENANCE_ROWS_READ_CAP,
    125_000,
  );
  const rowsWrittenCap = budgetCap(
    options.rowsWrittenCap ?? process.env.RUNTIME_MAINTENANCE_ROWS_WRITTEN_CAP,
    10_000,
  );
  const budgetSkipped = [];
  let budgetExceeded = false;
  const budgetCapExceeded = () => {
    if (force) return false;
    const snapshot = meteringSnapshot(env);
    if (!Object.values(snapshot).some((entry) => entry.available)) return false;
    const totals = meteringTotals(snapshot);
    return totals.rows_read >= rowsReadCap || totals.rows_written >= rowsWrittenCap;
  };
  // Heavy phases only. Once the cap is exceeded at a phase boundary, that
  // phase and subsequent heavy phases defer (latch); a bypassed phase
  // (forceRebuild rebuilds) still runs without clearing the latch.
  const heavyPhase = async (name, run, skippedValue, bypass = false) => {
    if (!bypass && (budgetExceeded || budgetCapExceeded())) {
      budgetExceeded = true;
      budgetSkipped.push(name);
      meteringPhases[name] = { statements: 0, rows_read: 0, rows_written: 0, changes: 0 };
      return skippedValue;
    }
    return meteredPhase(name, run);
  };
  const readRuntimeStatus = options.loadMaintenanceStatus
    || ((db) => loadMaintenanceStatus(db, runtimeCollectorId));
  const readRebuildStatus = options.loadRebuildStatus
    || ((db) => loadMaintenanceStatus(db, OFFLINE_REBUILD_COLLECTOR_ID));
  const writeRuntimeStatus = options.writeMaintenanceStatus
    || ((db, value) => writeMaintenanceStatus(db, {
      collectorId: runtimeCollectorId,
      ...value,
    }));
  const writeRebuildStatus = options.writeRebuildStatus
    || ((db, value) => writeMaintenanceStatus(db, {
      collectorId: OFFLINE_REBUILD_COLLECTOR_ID,
      ...value,
    }));
  if (minimumIntervalMs > 0 && !force) {
    const previous = await readRuntimeStatus(env.OTHER_DB);
    if (recentSuccessfulMaintenance(previous, startedAt, minimumIntervalMs)) {
      return {
        ok: true,
        skipped: true,
        event: 'runtime_offline_maintenance_actions_coalesced',
        reason: 'recent-success',
        elapsed_ms: 0,
        last_success_preserved: true,
        d1_metering: d1MeteringSummary(env, meteringPhases),
      };
    }
  }
  const ensureTime = () => {
    if (Number(clock()) >= deadline) {
      throw new Error('runtime offline maintenance deadline exceeded');
    }
  };

  const runRebuildPhase = async () => {
    if (skipRebuild) return skippedOfflineRebuildSummary('separate-integrity-repair');
    const previousRebuild = rebuildMinimumIntervalMs > 0 && options.forceRebuild !== true
      ? await readRebuildStatus(env.OTHER_DB)
      : null;
    if (rebuildMinimumIntervalMs > 0
        && options.forceRebuild !== true
        && recentSuccessfulMaintenance(previousRebuild, startedAt, rebuildMinimumIntervalMs)) {
      return skippedOfflineRebuildSummary();
    }
    const rebuilds = await runRebuilds(env, {
      now: clock,
      maxJobs: 1,
      maxPasses: 1,
      totalBudgetMs: 60_000,
    });
    const rebuildFinishedAt = timestamp(clock, startedAt);
    await writeRebuildStatus(env.OTHER_DB, {
      status: 'ok',
      attemptAt: startedAt,
      successAt: rebuildFinishedAt,
      updatedAt: rebuildFinishedAt,
    });
    return rebuilds;
  };

  await writeRuntimeStatus(env.OTHER_DB, {
    status: 'running',
    attemptAt: startedAt,
    updatedAt: startedAt,
  });

  try {
    ensureTime();
    const inboxRecovery = await meteredPhase('inbox_recovery', () => runInboxRecovery(
      env,
      inboxRecoveryOptions(options, startedAt),
    ));
    ensureTime();

    if (rebuildOnly) {
      const rebuilds = await heavyPhase(
        'rebuilds',
        runRebuildPhase,
        skippedOfflineRebuildSummary('budget-cap'),
        skipRebuild || options.forceRebuild === true,
      );
      const finishedAt = timestamp(clock, startedAt);
      await writeRuntimeStatus(env.OTHER_DB, {
        status: 'ok',
        attemptAt: startedAt,
        successAt: finishedAt,
        updatedAt: finishedAt,
      });
      return {
        ok: true,
        event: 'runtime_rebuild_maintenance_actions_complete',
        elapsed_ms: Math.max(0, finishedAt - startedAt),
        inbox_recovery: inboxRecovery,
        rebuilds,
        budget_skipped: budgetSkipped,
        d1_metering: d1MeteringSummary(env, meteringPhases),
      };
    }

    const prediction = await meteredPhase('prediction', () => runPrediction(env, startedAt));
    ensureTime();

    if (lightOnly) {
      const finishedAt = timestamp(clock, startedAt);
      await writeRuntimeStatus(env.OTHER_DB, {
        status: 'ok',
        attemptAt: startedAt,
        successAt: finishedAt,
        updatedAt: finishedAt,
      });
      return {
        ok: true,
        event: 'runtime_light_maintenance_actions_complete',
        elapsed_ms: Math.max(0, finishedAt - startedAt),
        inbox_recovery: inboxRecovery,
        prediction,
        d1_metering: d1MeteringSummary(env, meteringPhases),
      };
    }

    const rollup = await heavyPhase(
      'rollup',
      () => runRollup(env.BUDDIES_DB, env.OTHER_DB, env.MINUTE_DB, startedAt),
      { skipped: true, reason: 'budget-cap' },
    );
    ensureTime();
    const rebuilds = await heavyPhase(
      'rebuilds',
      runRebuildPhase,
      skippedOfflineRebuildSummary('budget-cap'),
      skipRebuild || options.forceRebuild === true,
    );
    ensureTime();
    const retention = await heavyPhase(
      'retention',
      () => runRetention(env, startedAt),
      { skipped: true, reason: 'budget-cap' },
    );
    const finishedAt = timestamp(clock, startedAt);

    await writeRuntimeStatus(env.OTHER_DB, {
      status: 'ok',
      attemptAt: startedAt,
      successAt: finishedAt,
      updatedAt: finishedAt,
    });

    return {
      ok: true,
      event: 'runtime_offline_maintenance_actions_complete',
      elapsed_ms: Math.max(0, finishedAt - startedAt),
      inbox_recovery: inboxRecovery,
      prediction,
      rollup,
      rebuilds,
      retention,
      budget_skipped: budgetSkipped,
      d1_metering: d1MeteringSummary(env, meteringPhases),
    };
  } catch (error) {
    const failedAt = timestamp(clock, startedAt);
    const message = errorText(error);
    try {
      await writeRuntimeStatus(env.OTHER_DB, {
        status: 'error',
        attemptAt: startedAt,
        error: message,
        failureCode: 'runtime_offline_maintenance_failed',
        failureStage: 'offline-maintenance',
        failureSummary: message,
        failureHint: 'Inspect the runtime maintenance workflow log.',
        updatedAt: failedAt,
      });
    } catch (statusError) {
      console.error(JSON.stringify({
        event: 'runtime_offline_maintenance_status_failed',
        error: errorText(statusError),
      }));
    }
    const failureMetering = d1MeteringSummary(env, meteringPhases);
    if (failureMetering.available) {
      console.error(JSON.stringify({
        event: 'runtime_offline_maintenance_d1_metering',
        ok: false,
        d1_metering: failureMetering,
      }));
    }
    throw error;
  }
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await runRuntimeOfflineMaintenanceActions()));
}
