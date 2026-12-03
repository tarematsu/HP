import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { deriveConfig } from '../worker/src/minute-facts-derive.js';
import { boundedTrackHistorySql } from '../worker/src/pages-track-history-stage.js';
import { streamGoalPredictionIntervalMs } from '../worker/src/stream-goal-prediction.js';
import { trackHistoryRefreshRanges } from '../worker/src/pages-track-history-support.js';
import { TRACK_HISTORY_SQL } from '../site/functions/lib/track-history-restored-handler.js';

function source(path) {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

const DAY_MS = 86_400_000;

test('public health uses a primary-key high-water mark instead of a full fact count', () => {
  const text = source('../site/functions/api/health.js');
  assert.match(text, /COALESCE\(MAX\(id\),0\) AS count FROM sh_minute_facts/);
  assert.doesNotMatch(text, /COUNT\(\*\) AS count FROM sh_minute_facts/);
});

test('stream-goal prediction keeps a six-hour library default and Actions owns production cadence', () => {
  assert.equal(streamGoalPredictionIntervalMs({}), 6 * 60 * 60_000);
  assert.equal(streamGoalPredictionIntervalMs({ STREAM_GOAL_PREDICTION_INTERVAL_MS: 1_800_000 }), 1_800_000);
  const entry = source('../worker/src/stream-goal-prediction.js');
  const runtime = JSON.parse(source('../worker/wrangler.runtime.jsonc'));
  const actions = source('../worker/scripts/run-runtime-offline-maintenance-actions.mjs');
  assert.match(entry, /PREDICTION_WINDOW_MS = 6 \* 60 \* 60_000/);
  assert.equal(Object.hasOwn(runtime.vars, 'STREAM_GOAL_PREDICTION_INTERVAL_MS'), false);
  assert.match(actions, /STREAM_GOAL_PREDICTION_INTERVAL_MS: 30 \* 60_000/);
  assert.match(actions, /runStreamGoalPrediction/);
});

test('track-history refresh scans one completed recent and one backfill day per cycle', () => {
  const now = Date.UTC(2026, 6, 19, 12);
  const currentDay = Math.floor(now / DAY_MS) * DAY_MS;
  const previousFullAt = currentDay - 2 * DAY_MS;
  const ranges = trackHistoryRefreshRanges(
    now,
    { next_to: currentDay - 35 * DAY_MS },
    { full_reconciled_at: previousFullAt },
  );
  assert.equal(ranges.fullReconcile, false);
  assert.equal(ranges.recent.fromTs, currentDay - DAY_MS);
  assert.equal(ranges.recent.toTs, currentDay);
  assert.equal(ranges.backfill.toTs - ranges.backfill.fromTs, DAY_MS);

  const monthly = trackHistoryRefreshRanges(
    now,
    { next_to: currentDay - 35 * DAY_MS },
    { full_reconciled_at: currentDay - 31 * DAY_MS },
  );
  assert.equal(monthly.fullReconcile, true);
  assert.equal(monthly.recent.fromTs, currentDay - 35 * DAY_MS);
  assert.equal(monthly.recent.toTs, currentDay);
});

test('Pages track-history shards use materialized queue starts without changing binds', () => {
  const bounded = boundedTrackHistorySql();
  assert.match(bounded, /queue_bounds AS (?:MATERIALIZED )?\(\s*SELECT \? AS range_end/);
  assert.match(bounded, /FROM sh_track_history_queue_starts starts/);
  assert.match(bounded, /starts\.start_time>=bounds\.range_end-172800000/);
  assert.doesNotMatch(bounded, /WHERE start_time IS NOT NULL AND start_time < \?/);
  assert.doesNotMatch(bounded, /FROM sh_queue_items items/);
  assert.equal((bounded.match(/\?/g) || []).length, (TRACK_HISTORY_SQL.match(/\?/g) || []).length);
});

test('minute derive samples full inbox statistics hourly by default', () => {
  assert.equal(deriveConfig({}).statsIntervalMs, 60 * 60_000);
  const text = source('../worker/src/minute-facts-derive.js');
  assert.match(text, /startedAt % config\.statsIntervalMs < 60_000/);
  assert.match(text, /summary\.stats_skipped = true/);
});

test('facts provisioning updates only unrepaired revision rows', () => {
  const text = source('../worker/scripts/provision-facts-db.mjs');
  assert.match(text, /WHERE coverage_complete IS NOT CASE/);
  assert.match(text, /WHERE source_visible_count IS NULL/);
  assert.match(text, /019_d1_budget_indexes\.sql/);
  assert.doesNotMatch(text, /SET source_visible_count=COALESCE\(source_visible_count,materialized_item_count,item_count\)/);
});

test('live verification uses primary-key probes and keeps revision analytics opt-in', () => {
  const text = source('../worker/scripts/verify-facts-live.mjs');
  assert.match(text, /SELECT id FROM sh_minute_facts ORDER BY id DESC LIMIT 1/);
  assert.doesNotMatch(text, /SELECT MAX\(id\) FROM sh_minute_facts/);
  assert.match(text, /FACTS_VERIFY_REVISION_REACH/);
  assert.match(text, /if \(includeRevisionReach\)/);
  assert.match(text, /WITH recent_revisions AS/);
  assert.match(text, /ORDER BY r\.effective_at DESC,r\.id DESC\s+LIMIT 500/);
  assert.doesNotMatch(text, /COUNT\(\*\) AS fact_count,\s+MAX\(observed_at\)/);
});

test('D1 budget indexes stay selective and refresh planner statistics', () => {
  const buddies = source('../database/buddies-migrations/007_d1_budget_indexes.sql');
  const facts = source('../database/facts-migrations/019_d1_budget_indexes.sql');
  assert.match(buddies, /sh_channel_snapshots\(observed_at, id\)/);
  assert.match(buddies, /sh_queue_items\(start_time, station_id\)/);
  assert.match(buddies, /sh_queue_snapshots\(station_id, observed_at DESC, id DESC\)/);
  assert.match(facts, /WHERE reported_current_stream_count IS NOT NULL/);
  assert.match(facts, /WHERE source_code=1/);
  assert.match(facts, /sh_minute_facts\(source_code, channel_id, minute_at DESC, id DESC\)/);
  assert.match(facts, /COALESCE\(processed_at,updated_at\), id/);
  assert.match(facts, /WHERE status='done' AND LENGTH\(payload_json\)>2/);
  assert.match(facts, /ANALYZE sh_minute_facts/);
  assert.match(facts, /ANALYZE sh_minute_fact_jobs/);
  assert.match(facts, /sh_broadcast_sessions\(channel_id, broadcast_start_time/);
  assert.match(facts, /sh_tracks\(stationhead_track_id\)/);
  assert.match(facts, /WHERE stationhead_track_id IS NOT NULL/);
  assert.match(facts, /WHERE status='pending'/);
  assert.match(facts, /WHERE status='processing'/);
  assert.match(facts, /WHERE status='complete' AND source='live_collector'/);
});

test('minute fact outbox cleanup uses the matching partial index predicate', () => {
  const migration = source('../database/buddies-migrations/013_minute_fact_outbox_cleanup_index.sql');
  const handoff = source('../worker/src/collector-minute-fact-handoff.js');
  const readiness = /status='sent'\s+AND \(payload_json='\{\}' OR instr\(payload_json,'"consumed":true'\)>0\)/;

  assert.match(migration, /CREATE INDEX IF NOT EXISTS idx_sh_minute_fact_outbox_cleanup/);
  assert.match(migration, /ON sh_minute_fact_outbox\(sent_at ASC, job_id ASC\)/);
  assert.match(migration, readiness);
  assert.match(handoff, /INDEXED BY idx_sh_minute_fact_outbox_cleanup/);
  assert.match(handoff, readiness);
  assert.match(handoff, /ORDER BY sent_at ASC,job_id ASC LIMIT \?/);
  assert.doesNotMatch(handoff, /payload_json LIKE/);
  assert.doesNotMatch(handoff, /COALESCE\(sent_at,created_at\)/);
});

test('measured daily budgets use the full Cloudflare free-tier ceilings', () => {
  const workflow = source('../.github/workflows/sh-observability.yml');
  const auditor = source('../.github/scripts/audit-cloudflare-daily-usage.py');
  const budget = { requests: 100_000, reads: 5_000_000, writes: 100_000, queueOperations: 10_000 };

  assert.deepEqual(budget, { requests: 100_000, reads: 5_000_000, writes: 100_000, queueOperations: 10_000 });
  assert.doesNotMatch(workflow, /cron: "37 \* \* \* \*"/);
  assert.match(workflow, /cron: "0 1 \* \* \*"/);
  assert.equal((workflow.match(/- cron:/g) || []).length, 1);
  assert.match(workflow, /DAILY_REQUEST_BUDGET: "100000"/);
  assert.match(workflow, /DAILY_D1_READ_BUDGET: "5000000"/);
  assert.match(workflow, /DAILY_D1_WRITE_BUDGET: "100000"/);
  assert.match(workflow, /DAILY_QUEUE_BUDGET: "10000"/);
  assert.match(workflow, /audit-cloudflare-daily-usage\.py/);
  assert.match(auditor, /d1AnalyticsAdaptiveGroups/);
  assert.match(auditor, /workersInvocationsAdaptive/);
  assert.match(auditor, /usage\[key\] >= limits\[key\]/);
  assert.match(auditor, /databaseId/);
});

test('D1 query insights remain an independent manual diagnostic', () => {
  const workflow = source('../.github/workflows/fetch-cloudflare-d1-usage.yml');
  assert.match(workflow, /^  workflow_dispatch:\n/m);
  assert.doesNotMatch(workflow, /^  schedule:\n/m);
  assert.doesNotMatch(workflow, /^  pull_request:\n/m);
  assert.match(workflow, /name: Fetch top D1 queries with GraphQL/);
  assert.match(workflow, /query-cloudflare-d1-costs\.py/);
  assert.doesNotMatch(workflow, /Restore Wrangler dependencies|wrangler d1 insights|npm ci/);
});
