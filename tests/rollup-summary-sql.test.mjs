import assert from 'node:assert/strict';
import test from 'node:test';

import { upsertSummaryRow } from '../packages/sh-shared/rollup-summary-sql.mjs';

function fakeDb() {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...values) {
          calls.push({ sql, values });
          return { run: async () => ({ success: true }) };
        },
      };
    },
  };
}

const aggregate = {
  period_start: 100,
  period_end: 200,
  sample_count: 10,
  listener_avg: 5,
  listener_min: 1,
  listener_max: 9,
  likes_max: null,
  distinct_tracks: null,
  quality_score: null,
};
const boundaries = {
  stream_start: 1000,
  stream_end: 1300,
  member_start: 50,
  member_end: 45,
  primary_host: 'host',
};

test('summary upsert binds growth, defaults, and the conflict update', async () => {
  const db = fakeDb();
  let validated = 0;
  const result = await upsertSummaryRow(
    db, 'sh_daily_summary', '2026-12-17', aggregate, boundaries, 999, '["live_rollup"]',
    () => { validated += 1; },
  );
  assert.equal(result, true);
  assert.equal(validated, 1);
  assert.equal(db.calls.length, 1);
  assert.match(db.calls[0].sql, /^INSERT INTO sh_daily_summary\(/);
  assert.match(db.calls[0].sql, /ON CONFLICT\(period_key\) DO UPDATE SET/);
  assert.equal((db.calls[0].sql.match(/\?/g) || []).length, 20);
  assert.deepEqual(db.calls[0].values, [
    '2026-12-17', 100, 200, 10, 10, 5, 1, 9,
    1000, 1300, 300, 50, 45, -5, null, null, 'host', 1, '["live_rollup"]', 999,
  ]);
});

test('empty aggregates skip validation and writes; resets null stream growth', async () => {
  const db = fakeDb();
  let validated = 0;
  assert.equal(await upsertSummaryRow(
    db, 'sh_daily_summary', '2026-12-17', null, boundaries, 999, '[]',
    () => { validated += 1; },
  ), false);
  assert.equal(await upsertSummaryRow(
    db, 'sh_daily_summary', '2026-12-17', { sample_count: 0 }, boundaries, 999, '[]',
    () => { validated += 1; },
  ), false);
  assert.equal(validated, 0);
  assert.equal(db.calls.length, 0);

  await upsertSummaryRow(
    db, 'sh_weekly_summary', '2026-12-14',
    { ...aggregate, reliable_sample_count: 4 },
    { ...boundaries, stream_end: 900 },
    999, '["pages_gap_repair"]',
  );
  assert.equal(db.calls[0].values[4], 4);
  assert.equal(db.calls[0].values[10], null);
});
