import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DAY_MS,
  previousUtcDay,
  utcMonthlyRange,
  utcWeeklyRange,
} from '../../packages/sh-shared/time-buckets.mjs';

test('previous day helper returns a bounded UTC range', () => {
  const now = Date.parse('2026-07-09T04:00:00Z');
  const utc = previousUtcDay(now);

  assert.equal(utc.end - utc.start, DAY_MS);
  assert.equal(utc.key, '2026-07-08');
});

test('weekly and monthly ranges expose matching key and timestamp bounds', () => {
  const week = utcWeeklyRange('2026-07-30');
  assert.equal(week.key, '2026-07-27');
  assert.equal(week.startKey, '2026-07-27');
  assert.equal(week.endKey, '2026-08-03');
  assert.equal(week.start, Date.parse('2026-07-27T00:00:00Z'));
  assert.equal(week.end - week.start, 7 * DAY_MS);

  const month = utcMonthlyRange('2026-07-30');
  assert.equal(month.key, '2026-07');
  assert.equal(month.startKey, '2026-07-01');
  assert.equal(month.endKey, '2026-08-01');
  assert.equal(month.start, Date.parse('2026-07-01T00:00:00Z'));
  assert.equal(month.end, Date.parse('2026-08-01T00:00:00Z'));
});
