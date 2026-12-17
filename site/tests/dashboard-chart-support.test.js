import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  directFiveMinuteStreamHistory,
} from '../../packages/sh-shared/dashboard-chart-support.mjs';

const source = readFileSync(new URL('../../packages/sh-shared/dashboard-chart-support.mjs', import.meta.url), 'utf8');

test('stream chart converts rolling 15-minute growth back to a five-minute equivalent', () => {
  const base = 1_800_000_000_000;
  assert.deepEqual(directFiveMinuteStreamHistory([
    { observed_at: base, current_stream_count: 10 },
    { observed_at: base + 300_000, current_stream_count: 16 },
    { observed_at: base + 600_000, current_stream_count: 25 },
    { observed_at: base + 900_000, current_stream_count: 40 },
    { observed_at: base + 1_200_000, current_stream_count: 58 },
  ]), [
    { observed_at: base + 900_000, stream_delta: 10, sample_count: 3 },
    { observed_at: base + 1_200_000, stream_delta: 14, sample_count: 3 },
  ]);
});

test('15-minute smoothing omits windows with missing buckets or counter resets', () => {
  const base = 1_800_000_000_000;
  assert.deepEqual(directFiveMinuteStreamHistory([
    { observed_at: base, current_stream_count: 100 },
    { observed_at: base + 300_000, current_stream_count: 110 },
    { observed_at: base + 600_000, current_stream_count: 90 },
    { observed_at: base + 900_000, current_stream_count: 120 },
    { observed_at: base + 1_500_000, current_stream_count: 140 },
  ]), []);
});

test('Pages request path no longer reads or averages minute stream facts', () => {
  assert.doesNotMatch(source, /sh_stream_5m_average_read_model/);
  assert.doesNotMatch(source, /reported_current_stream_count/);
  assert.doesNotMatch(source, /AVG\(|GROUP BY|FROM sh_minute_facts/);
  assert.match(source, /export function directFiveMinuteStreamHistory/);
});

test('dashboard chart support no longer queries comment velocity fallback storage', () => {
  assert.doesNotMatch(source, /sh_comment_velocity_samples/);
  assert.doesNotMatch(source, /COMMENT_VELOCITY_FALLBACK_SQL|mergeVelocityFallback|velocityFallbackByBucket/);
});
