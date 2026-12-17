import {
  DAY_MS,
  utcDayStart,
  utcMonthlyRange,
  utcWeeklyRange,
} from '../../packages/sh-shared/time-buckets.mjs';
import { minuteFactReconcileCandidates, reconcileMinuteFactsForDay } from './minute-facts-day-reconcile.js';
import {
  DAILY_SUMMARY_AGGREGATE_SQL,
  MINUTE_DAILY_SUMMARY_SQL,
  SUMMARY_BOUNDARIES_SQL,
  upsertSummaryRow,
} from '../../packages/sh-shared/rollup-summary-sql.mjs';

const MAX_DAILY_MINUTE_SAMPLES = 1_440;
function dailySummaryCountsValid(summary) {
  const sampleCount = Number(summary?.sample_count);
  const reliableSampleCount = Number(summary?.reliable_sample_count ?? summary?.sample_count);
  return Number.isInteger(sampleCount)
    && sampleCount >= 1
    && sampleCount <= MAX_DAILY_MINUTE_SAMPLES
    && Number.isInteger(reliableSampleCount)
    && reliableSampleCount >= 0
    && reliableSampleCount <= sampleCount;
}

function validateSummaryCounts(table, aggregate) {
  if (table !== 'sh_daily_summary') return;
  if (!dailySummaryCountsValid(aggregate)) {
    throw new Error(
      `daily summary sample counts are invalid: ${aggregate?.sample_count}/${aggregate?.reliable_sample_count}`,
    );
  }
}

async function upsertSummary(db, table, key, aggregate, boundaries, updatedAt, qualityFlags = '["live_rollup"]') {
  return upsertSummaryRow(db, table, key, aggregate, boundaries, updatedAt, qualityFlags,
    () => validateSummaryCounts(table, aggregate));
}

async function rollupMinuteDaily(minuteDb, otherDb, period, now, qualityFlags) {
  const summary = await minuteDb.prepare(MINUTE_DAILY_SUMMARY_SQL)
    .bind(period.start, period.end).first();
  if (!summary || Number(summary.sample_count || 0) < 1) return false;
  validateSummaryCounts('sh_daily_summary', summary);
  return upsertSummary(otherDb, 'sh_daily_summary', period.key, summary, summary, now, qualityFlags);
}

async function rollupFromDaily(otherDb, table, range, now, qualityFlags = '["live_rollup"]') {
  const aggregate = await otherDb.prepare(DAILY_SUMMARY_AGGREGATE_SQL)
    .bind(range.startKey, range.endKey).first();
  if (!aggregate || Number(aggregate.sample_count || 0) < 1) return false;
  const boundaries = await otherDb.prepare(SUMMARY_BOUNDARIES_SQL)
    .bind(range.startKey, range.endKey).first();
  return upsertSummary(otherDb, table, range.key, aggregate, boundaries, now, qualityFlags);
}

function utcPeriod(dayKey) {
  const start = utcDayStart(dayKey);
  return { key: dayKey, start, end: start + DAY_MS };
}

async function loadSummary(db, table, key) {
  return db.prepare(`SELECT period_key,sample_count,reliable_sample_count,quality_flags,updated_at FROM ${table}
    WHERE period_key=? LIMIT 1`).bind(key).first();
}

function taggedGeneration(summary, tag = 'minute_generation') {
  const flags = String(summary?.quality_flags || '');
  const match = flags.match(new RegExp(tag + ':([^"\\]]+)'));
  return match?.[1] || null;
}

function summaryGeneration(summary) {
  return taggedGeneration(summary, 'minute_generation');
}

function rangeGeneration(rows, tag = 'minute_generation') {
  let hash = 2166136261;
  for (const row of rows) {
    const value = row.period_key + ':' + (taggedGeneration(row, tag) || 'missing');
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
  }
  return rows.length + ':' + hash.toString(16).padStart(8, '0');
}

async function loadRangeGenerations(otherDb, range) {
  const result = await otherDb.prepare(`SELECT period_key,quality_flags FROM sh_daily_summary
    WHERE period_key>=? AND period_key<? ORDER BY period_key ASC`)
    .bind(range.startKey, range.endKey).all();
  return result.results || [];
}

async function persistReconcileState(db, period, reconciliation, now) {
  const status = reconciliation.complete
    ? 'complete:' + reconciliation.generation
    : 'dirty:' + (reconciliation.reason || 'incomplete') + ':' + reconciliation.generation;
  await db.prepare(`INSERT INTO sh_data_maintenance_state(
      id,last_rollup_key,last_cleanup_at,legacy_backfill_id,updated_at
    ) VALUES(?,?,0,0,?) ON CONFLICT(id) DO UPDATE SET
      last_rollup_key=excluded.last_rollup_key,updated_at=excluded.updated_at`)
    .bind('minute-day:' + period.key, status, now).run();
}

async function persistentDirtyPeriods(db, now, limit = 3) {
  const result = await db.prepare(`SELECT id FROM sh_data_maintenance_state
    WHERE id LIKE 'minute-day:%' AND last_rollup_key LIKE 'dirty:%'
    ORDER BY updated_at ASC LIMIT ?`).bind(limit).all();
  const currentDay = Math.floor(now / DAY_MS) * DAY_MS;
  return (result.results || []).map((row) => {
    const key = String(row.id).slice('minute-day:'.length);
    const start = utcDayStart(key);
    return { key, start, end: start + DAY_MS };
  }).filter((period) => period.end <= currentDay);
}

async function invalidDailyPeriods(otherDb, now, limit = 3) {
  const result = await otherDb.prepare(`SELECT period_key FROM sh_daily_summary
    WHERE sample_count<1 OR sample_count>?
      OR reliable_sample_count<0 OR reliable_sample_count>sample_count
    ORDER BY period_key ASC LIMIT ?`)
    .bind(MAX_DAILY_MINUTE_SAMPLES, limit).all();
  const currentDay = Math.floor(now / DAY_MS) * DAY_MS;
  return (result.results || [])
    .map((row) => utcPeriod(String(row.period_key || '')))
    .filter((period) => Number.isFinite(period.start) && period.end <= currentDay);
}

function mergePeriods(primary, secondary, limit = 6) {
  const byKey = new Map();
  for (const period of [...primary, ...secondary]) {
    if (!byKey.has(period.key)) byKey.set(period.key, period);
    if (byKey.size >= limit) break;
  }
  return [...byKey.values()];
}

async function rebuildDailyWhenComplete(minuteDb, otherDb, period, reconciliation, now) {
  const existing = await loadSummary(otherDb, 'sh_daily_summary', period.key);
  if (!reconciliation.complete) {
    return {
      skipped: true,
      reason: reconciliation.blocked ? 'minute-facts-dead-jobs' : 'minute-facts-incomplete',
      periodKey: period.key,
      reconciliation,
    };
  }
  if (existing
      && dailySummaryCountsValid(existing)
      && summaryGeneration(existing) === reconciliation.generation) {
    return { skipped: true, reason: 'already-current', periodKey: period.key, reconciliation };
  }
  const qualityFlags = JSON.stringify([
    'daily_reconciled',
    'minute_generation:' + reconciliation.generation,
  ]);
  const written = await rollupMinuteDaily(minuteDb, otherDb, period, now, qualityFlags);
  return {
    skipped: !written,
    rebuilt: Boolean(existing && written),
    generated: Boolean(!existing && written),
    reason: written ? null : 'minute-facts-empty',
    periodKey: period.key,
    previousGeneration: summaryGeneration(existing),
    generation: reconciliation.generation,
    reconciliation,
  };
}

function dayKey(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

async function refreshWeekly(otherDb, range, now, force = false) {
  const existing = await loadSummary(otherDb, 'sh_weekly_summary', range.key);
  const dailyRows = await loadRangeGenerations(otherDb, range);
  const expectedDays = Math.round((range.end - range.start) / DAY_MS);
  if (dailyRows.length !== expectedDays) {
    return { skipped: true, reason: 'daily-summaries-incomplete', periodKey: range.key };
  }
  const generation = rangeGeneration(dailyRows);
  if (existing && !force && taggedGeneration(existing, 'daily_generation') === generation) {
    return { skipped: true, reason: 'already-current', periodKey: range.key, generation };
  }
  const qualityFlags = JSON.stringify(['weekly_reconciled', 'daily_generation:' + generation]);
  const written = await rollupFromDaily(otherDb, 'sh_weekly_summary', range, now, qualityFlags);
  return { skipped: !written, rebuilt: Boolean(existing && written), generated: Boolean(!existing && written), reason: written ? null : 'daily-summaries-empty', periodKey: range.key, generation };
}

async function completeWeeklyCoverage(otherDb, monthRange) {
  const firstWeek = utcWeeklyRange(dayKey(monthRange.start));
  const lastWeek = utcWeeklyRange(dayKey(monthRange.end - 1));
  const expected = Math.round((lastWeek.start - firstWeek.start) / (7 * DAY_MS)) + 1;
  const row = await otherDb.prepare(`SELECT COUNT(*) AS count FROM sh_weekly_summary
    WHERE period_start>=? AND period_start<=?`)
    .bind(firstWeek.start, lastWeek.start).first();
  return Number(row?.count || 0) === expected;
}

async function refreshMonthly(otherDb, range, now, force = false) {
  const existing = await loadSummary(otherDb, 'sh_monthly_summary', range.key);
  if (!(await completeWeeklyCoverage(otherDb, range))) {
    return { skipped: true, reason: 'weekly-summaries-incomplete', periodKey: range.key };
  }
  const dailyRows = await loadRangeGenerations(otherDb, range);
  const expectedDays = Math.round((range.end - range.start) / DAY_MS);
  if (dailyRows.length !== expectedDays) {
    return { skipped: true, reason: 'daily-summaries-incomplete', periodKey: range.key };
  }
  const generation = rangeGeneration(dailyRows);
  if (existing && !force && taggedGeneration(existing, 'daily_generation') === generation) {
    return { skipped: true, reason: 'already-current', periodKey: range.key, generation };
  }
  const qualityFlags = JSON.stringify(['monthly_reconciled', 'daily_generation:' + generation]);
  const written = await rollupFromDaily(otherDb, 'sh_monthly_summary', range, now, qualityFlags);
  return { skipped: !written, rebuilt: Boolean(existing && written), generated: Boolean(!existing && written), reason: written ? null : 'daily-summaries-empty', periodKey: range.key, generation };
}

// Maintenance state remains in Buddies DB. Current daily summaries are built
// directly from MINUTE_DB's canonical minute facts; UTC rollups are stored in
// OTHER_DB because only monitoring and Pages read them.
export async function runRollupMaintenance(db, otherDb, minuteDb, now = Date.now()) {
  if (typeof minuteDb === 'number') {
    now = minuteDb;
    minuteDb = null;
  }
  if (!db || !otherDb || !minuteDb) return { skipped: true, reason: 'db-binding-missing' };
  const [dirtyPeriods, invalidPeriods] = await Promise.all([
    persistentDirtyPeriods(db, now),
    invalidDailyPeriods(otherDb, now),
  ]);
  const periods = mergePeriods(
    [...invalidPeriods, ...dirtyPeriods],
    minuteFactReconcileCandidates(now),
  );
  const results = [];
  for (const period of periods) {
    const reconciliation = await reconcileMinuteFactsForDay({ DB: db, MINUTE_DB: minuteDb }, period, now);
    await persistReconcileState(db, period, reconciliation, now);
    if (!reconciliation.complete) {
      results.push({ periodKey: period.key, reconciliation, skipped: true });
      continue;
    }
    const daily = await rebuildDailyWhenComplete(minuteDb, otherDb, period, reconciliation, now);
    const weekRange = utcWeeklyRange(period.key);
    const weekly = await refreshWeekly(
      otherDb,
      weekRange,
      now,
      daily.rebuilt === true || daily.generated === true,
    );
    const monthRange = utcMonthlyRange(period.key);
    const monthly = await refreshMonthly(
      otherDb,
      monthRange,
      now,
      daily.rebuilt === true || daily.generated === true || weekly.rebuilt === true,
    );
    results.push({ periodKey: period.key, reconciliation, daily, weekly, monthly });
  }
  return {
    skipped: results.every((result) => result.skipped || result.daily?.skipped),
    periods: results,
    legacyBackfill: { skipped: true, reason: 'legacy-migration-disabled' },
  };
}

export async function runRollupMaintenanceSafely(db, otherDb, minuteDb, now = Date.now()) {
  try {
    return await runRollupMaintenance(db, otherDb, minuteDb, now);
  } catch (error) {
    console.error('D1 rollup maintenance failed', error);
    return { skipped: true, reason: 'maintenance-error', error: error?.message || String(error) };
  }
}