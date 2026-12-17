import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isKnownMissingPeriod,
  knownMissingPeriodKeys,
  materializeKnownMissingPeriods,
} from '../../packages/sh-shared/known-history-gap.mjs';

const materializedSource = readFileSync(
  new URL('../../packages/sh-shared/materialized-history-summary.mjs', import.meta.url),
  'utf8',
);
const gapSource = readFileSync(
  new URL('../../packages/sh-shared/known-history-gap.mjs', import.meta.url),
  'utf8',
);
const chartSource = readFileSync(
  new URL('../public/history/history-period-chart.js', import.meta.url),
  'utf8',
);

test('known gap expands to daily, weekly, and monthly read-model periods', () => {
  assert.equal(knownMissingPeriodKeys('daily').length, 171);
  assert.equal(knownMissingPeriodKeys('daily')[0], '2025-09-13');
  assert.equal(knownMissingPeriodKeys('daily').at(-1), '2026-06-22');

  assert.equal(knownMissingPeriodKeys('weekly').length, 27);
  assert.equal(knownMissingPeriodKeys('weekly')[0], '2025-09-08');
  assert.equal(knownMissingPeriodKeys('weekly').at(-1), '2026-06-22');

  assert.deepEqual(knownMissingPeriodKeys('monthly'), [
    '2025-09', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
  ]);
});

test('September 2025 source-empty dates are declared missing across daily, weekly, and monthly periods', () => {
  assert.deepEqual(knownMissingPeriodKeys('daily').filter((key) => key.startsWith('2025-09')), [
    '2025-09-13', '2025-09-14', '2025-09-15', '2025-09-16', '2025-09-17',
    '2025-09-18', '2025-09-19', '2025-09-20', '2025-09-21', '2025-09-22', '2025-09-23',
  ]);
  assert.equal(isKnownMissingPeriod('daily', '2025-09-12'), false);
  assert.equal(isKnownMissingPeriod('daily', '2025-09-13'), true);
  assert.equal(isKnownMissingPeriod('daily', '2025-09-23'), true);
  assert.equal(isKnownMissingPeriod('daily', '2025-09-24'), false);
  assert.equal(isKnownMissingPeriod('weekly', '2025-09-08'), true);
  assert.equal(isKnownMissingPeriod('weekly', '2025-09-15'), true);
  assert.equal(isKnownMissingPeriod('weekly', '2025-09-22'), true);
  assert.equal(isKnownMissingPeriod('monthly', '2025-09'), true);
});

test('known gap replaces any stored values only in the returned read model', () => {
  const rows = materializeKnownMissingPeriods([
    { period_key: '2026-01-13', listener_avg: 101 },
    { period_key: '2026-01-14', listener_avg: 999, sample_count: 1440 },
    { period_key: '2026-06-23', listener_avg: 202 },
  ], 'daily', '2026-01-13', '2026-06-23');

  const before = rows.find((row) => row.period_key === '2026-01-13');
  const missing = rows.find((row) => row.period_key === '2026-01-14');
  const after = rows.find((row) => row.period_key === '2026-06-23');

  assert.equal(before.listener_avg, 101);
  assert.equal(missing.known_missing, true);
  assert.equal(missing.listener_avg, '-');
  assert.equal(missing.sample_count, '-');
  assert.equal(after.listener_avg, 202);
});

test('September 2025 missing rows are materialized without inventing source values', () => {
  const rows = materializeKnownMissingPeriods(
    [{ period_key: '2025-09-12', listener_avg: 120 }, { period_key: '2025-09-24', listener_avg: 130 }],
    'daily',
    '2025-09-12',
    '2025-09-24',
    Date.parse('2026-11-11T00:00:00Z'),
  );
  const missing = rows.filter((row) => row.period_key >= '2025-09-13' && row.period_key <= '2025-09-23');
  assert.equal(missing.length, 11);
  assert.ok(missing.every((row) => row.known_missing === true && row.synthetic_missing === true));
  assert.ok(missing.every((row) => row.listener_avg === '-' && row.sample_count === '-'));
});

test('current or future gap periods are not materialized yet', () => {
  const now = Date.parse('2026-01-14T12:00:00Z');
  const rows = materializeKnownMissingPeriods([], 'daily', '2026-01-14', '2026-01-15', now);
  assert.deepEqual(rows, []);
});

test('weekly and monthly periods overlapping the gap are treated as missing', () => {
  assert.equal(isKnownMissingPeriod('weekly', '2026-01-12'), true);
  assert.equal(isKnownMissingPeriod('weekly', '2026-06-22'), true);
  assert.equal(isKnownMissingPeriod('weekly', '2026-06-29'), false);
  assert.equal(isKnownMissingPeriod('monthly', '2026-01'), true);
  assert.equal(isKnownMissingPeriod('monthly', '2026-06'), true);
  assert.equal(isKnownMissingPeriod('monthly', '2026-07'), false);
});

test('known missing rows are never persisted to D1', () => {
  assert.doesNotMatch(gapSource, /\.prepare\(|\bINSERT\b|\bUPDATE\b|\bDELETE\b/);
  assert.match(materializedSource, /isKnownMissingPeriod\(mode, key\)/);
  assert.match(materializedSource, /rows: materializeKnownMissingPeriods\(enrichedRows, mode, from, to, now\)/);
  assert.match(materializedSource, /if \(isKnownMissingPeriod\(mode, key\)\) return false/);
  assert.match(materializedSource, /return key === currentKey \|\| \(key < currentKey && finiteNumber\(row\?\.distinct_tracks\) == null\)/);
});

test('period chart paints known missing read-model rows as a gray band without reviving unrelated empty periods', () => {
  assert.match(chartSource, /row\?\.known_missing === true/);
  assert.match(chartSource, /\['listener_avg', 'listener_max', 'listener_min', 'stream_growth'\]/);
  assert.match(chartSource, /\.some\(\(key\) => finite\(row\?\.\[key\]\) != null\)/);
  assert.match(chartSource, /dashboardMissingIndexBands/);
  assert.match(chartSource, /drawDashboardMissingBands/);
  assert.match(chartSource, /appendDashboardLegendItem\('欠測'/);
  assert.match(chartSource, /灰色は欠測期間です。/);
});
