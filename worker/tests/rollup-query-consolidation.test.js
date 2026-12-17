import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/rollup-maintenance.js', import.meta.url), 'utf8');

function section(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `${start} section is missing`);
  return source.slice(from, to);
}

test('legacy daily rollups dedupe each channel to one row per minute and select one channel', () => {
  const cte = section('const DAILY_MINUTE_ROWS_CTE', 'const DAILY_BOUNDARIES_SQL');
  assert.match(cte, /PARTITION BY snapshots\.channel_id,CAST\(snapshots\.observed_at\/60000 AS INTEGER\)/);
  assert.match(cte, /WHERE minute_rank=1/);
  assert.match(cte, /ORDER BY COUNT\(\*\) DESC,MAX\(observed_at\) DESC,channel_id ASC/);
  const boundaries = section('const DAILY_BOUNDARIES_SQL', '// The normal maintenance path');
  assert.equal((boundaries.match(/channel_id=\(SELECT channel_id FROM selected_channel\)/g) || []).length, 5);
  for (const alias of ['stream_start', 'stream_end', 'member_start', 'member_end', 'primary_host']) {
    assert.match(boundaries, new RegExp(`AS ${alias}`));
  }
  const daily = section('async function rollupDaily', 'async function rollupMinuteDaily');
  assert.match(daily, /validateSummaryCounts\('sh_daily_summary', aggregate\)/);
});

test('normal daily maintenance selects the dominant channel before context joins', () => {
  const cte = section('const MINUTE_DAILY_ROWS_CTE', 'const MINUTE_DAILY_SUMMARY_SQL');
  assert.match(cte, /FROM sh_minute_facts AS f INDEXED BY idx_sh_minute_facts_time/);
  assert.match(cte, /WHERE f\.minute_at>=\?1 AND f\.minute_at<\?2/);
  assert.equal((cte.match(/\?1/g) || []).length, 1);
  assert.equal((cte.match(/\?2/g) || []).length, 1);
  assert.ok(
    cte.indexOf('selected_channel AS') < cte.indexOf('LEFT JOIN sh_minute_fact_context_v2'),
    'context joins must run only after the dominant channel is selected',
  );
  assert.doesNotMatch(cte, /sh_minute_fact_context AS c|sh_channel_snapshots/);
  const rebuild = section('async function rebuildDailyWhenComplete', 'function dayKey');
  assert.match(rebuild, /rollupMinuteDaily\(minuteDb, otherDb, period, now, qualityFlags\)/);
  assert.doesNotMatch(rebuild, /rollupDaily\(minuteDb/);
});

test('weekly and monthly boundary SQL reuses the same two numbered parameters', () => {
  const sql = section('const SUMMARY_BOUNDARIES_SQL', 'function dailySummaryCountsValid');
  assert.equal((sql.match(/\?1/g) || []).length, 5);
  assert.equal((sql.match(/\?2/g) || []).length, 5);
  assert.doesNotMatch(sql, /\?(?![12])/);
  const fromDaily = section('async function rollupFromDaily', 'function utcPeriod');
  assert.equal((fromDaily.match(/prepare\(SUMMARY_BOUNDARIES_SQL\)/g) || []).length, 1);
  assert.doesNotMatch(fromDaily, /range\.startKey, range\.endKey,\s*range\.startKey/);
});

test('daily summary upserts enforce the 1440 sample invariant', () => {
  const validation = section('function dailySummaryCountsValid', 'async function upsertSummary');
  assert.match(validation, /MAX_DAILY_MINUTE_SAMPLES/);
  assert.match(validation, /reliableSampleCount <= sampleCount/);
  const upsert = section('async function upsertSummary', 'async function rollupDaily');
  assert.match(upsert, /validateSummaryCounts\(table, aggregate\)/);
  assert.doesNotMatch(upsert, /\bfirst\?\.|\blast\?\.|\bprimaryHost\b/);
});

test('maintenance prioritizes stored daily summaries with invalid sample counts', () => {
  const invalid = section('async function invalidDailyPeriods', 'function mergePeriods');
  assert.match(invalid, /sample_count>\?/);
  assert.match(invalid, /reliable_sample_count>sample_count/);
  const maintenance = section('export async function runRollupMaintenance', 'export async function runRollupMaintenanceSafely');
  assert.match(maintenance, /\[\.\.\.invalidPeriods, \.\.\.dirtyPeriods\]/);
});
