import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const rollup = readFileSync(new URL('../worker/src/rollup-maintenance.js', import.meta.url), 'utf8');
const reconcile = readFileSync(new URL('../worker/src/minute-facts-day-reconcile.js', import.meta.url), 'utf8');

test('daily reconciliation detects missing and stale channel-minute facts', () => {
  assert.match(reconcile, /PARTITION BY channel_id,CAST\(observed_at\/60000 AS INTEGER\)/);
  assert.match(reconcile, /const rebuild = \[\.\.\.missing, \.\.\.stale\]/);
});

test('reconciliation bounds the active rebuild backlog before enqueueing stale history', () => {
  assert.match(reconcile, /DEFAULT_ACTIVE_REBUILD_CAP = 1/);
  assert.match(reconcile, /status IN \('pending','processing'\) AND job_kind='rebuild'/);
  assert.match(reconcile, /const enqueueCapacity = Math\.max\(0, activeRebuildCap - activeRebuilds\)/);
});

test('missing done and dead jobs are forcefully requeued from source snapshots', () => {
  assert.match(reconcile, /requeueCompleted: true/);
  assert.match(reconcile, /forceRepair: true/);
  assert.match(reconcile, /status IN \('pending','processing','dead'\)/);
});

test('reconciliation fingerprints source content and verifies concurrent appends with one tip seek', () => {
  assert.match(reconcile, /ORDER BY observed_at DESC,id DESC\s+LIMIT 1/);
  assert.doesNotMatch(reconcile, /const verified = await loadExpectedMinutes/);
  assert.match(reconcile, /source-changed-during-reconcile/);
});

test('stale historical days rotate once per UTC day while yesterday remains frequent', () => {
  assert.match(reconcile, /DEFAULT_LOOKBACK_DAYS = 90/);
  assert.match(reconcile, /if \(utcHour !== historicalHour\) return periods/);
  assert.match(rollup, /summaryGeneration\(existing\) === reconciliation\.generation/);
  assert.doesNotMatch(rollup, /runMinuteFactsRepair/);
});

test('dirty days persist and aggregate generations propagate to dependent summaries', () => {
  assert.match(rollup, /persistentDirtyPeriods/);
  assert.match(rollup, /rangeGeneration\(dailyRows\)/);
});
