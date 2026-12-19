import assert from 'node:assert/strict';
import test from 'node:test';
import {
  dailyLimitRetryDelaySeconds,
  isOfficialNewsDailyLimitFailure,
  isStaleOfficialNewsStage,
  OFFICIAL_NEWS_STAGE_MAX_AGE_MS,
  officialNewsQueueFailure,
} from '../worker/src/other-official-news-stages.js';

const READ_LIMIT = new Error(
  "D1_ERROR: Your account has exceeded D1's free tier daily row read limit. "
  + 'Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.',
);
const WRITE_LIMIT = new Error(
  "Your account has exceeded D1's free tier daily row write limit.",
);

test('D1 daily limit failures park until after the midnight UTC reset', () => {
  // 2026-12-18T17:31:00Z is 6h29m before the reset; capped at 6h.
  const evening = Date.UTC(2026, 11, 18, 17, 31);
  assert.equal(dailyLimitRetryDelaySeconds(evening), 6 * 60 * 60);
  // 2026-12-18T22:00:00Z is 2h before the reset; wait 2h + 5min buffer.
  const late = Date.UTC(2026, 11, 18, 22, 0);
  assert.equal(dailyLimitRetryDelaySeconds(late), 2 * 60 * 60 + 300);
  // Just before midnight still waits past the reset, never a short retry.
  const justBefore = Date.UTC(2026, 11, 18, 23, 59, 30);
  assert.equal(dailyLimitRetryDelaySeconds(justBefore), 330);

  for (const error of [READ_LIMIT, WRITE_LIMIT]) {
    const failure = officialNewsQueueFailure(error, 1, late);
    assert.equal(failure.permanent, false);
    assert.equal(failure.d1DailyLimit, true);
    assert.equal(failure.retryDelaySeconds, 2 * 60 * 60 + 300);
  }
});

test('other transient failures keep the short exponential backoff', () => {
  const failure = officialNewsQueueFailure(new Error('upstream 503'), 3);
  assert.equal(failure.permanent, false);
  assert.equal(failure.d1DailyLimit, false);
  assert.equal(failure.retryDelaySeconds, 240);
});

test('permanent failures are acked without retry', () => {
  const failure = officialNewsQueueFailure(
    new Error('unsupported Nogizaka task: bogus'),
    1,
  );
  assert.equal(failure.permanent, true);
  assert.equal(failure.d1DailyLimit, false);
  assert.equal(failure.retryDelaySeconds, null);
});

const QUEUE_LIMIT = new Error(
  'You have exceeded the daily write operations limit in Queues free tier (10253)',
);

test('Queues daily limit failures park until after the midnight UTC reset', () => {
  const late = Date.UTC(2026, 11, 19, 0, 20);
  const failure = officialNewsQueueFailure(QUEUE_LIMIT, 1, late);
  assert.equal(failure.permanent, false);
  assert.equal(failure.d1DailyLimit, false);
  assert.equal(failure.queueDailyLimit, true);
  // Capped at 6h per attempt; the next attempt spans the rest.
  assert.equal(failure.retryDelaySeconds, 6 * 60 * 60);
  assert.equal(isOfficialNewsDailyLimitFailure(QUEUE_LIMIT), true);
  assert.equal(isOfficialNewsDailyLimitFailure(READ_LIMIT), true);
  assert.equal(isOfficialNewsDailyLimitFailure(new Error('upstream 503')), false);
});

test('stage chains older than the max age are stale, fresh ones are not', () => {
  const now = Date.UTC(2026, 11, 19, 0, 20);
  assert.equal(isStaleOfficialNewsStage(now, now), false);
  assert.equal(
    isStaleOfficialNewsStage(now - OFFICIAL_NEWS_STAGE_MAX_AGE_MS, now),
    false,
  );
  assert.equal(
    isStaleOfficialNewsStage(now - OFFICIAL_NEWS_STAGE_MAX_AGE_MS - 1, now),
    true,
  );
  // Roots queued during a multi-hour delivery pause are all stale.
  assert.equal(isStaleOfficialNewsStage(now - 6 * 60 * 60_000, now), true);
  // Future timestamps (early window / clock skew) are never stale.
  assert.equal(isStaleOfficialNewsStage(now + 60_000, now), false);
});
