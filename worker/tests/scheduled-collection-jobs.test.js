import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DAILY_SUMMARY_PUBLICATION_CRON,
  HISTORY_READ_MODEL_RECOVERY_CRON,
  STATIONHEAD_LEADERBOARD_CRON,
  runScheduledCollectionJob,
} from '../src/scheduled-collection-jobs-entry.js';

const NOW = Date.UTC(2026, 9, 6, 12, 17);

test('leaderboard collection reconciles read-model revisions immediately after collection', async () => {
  const calls = [];
  const result = await runScheduledCollectionJob(
    { cron: STATIONHEAD_LEADERBOARD_CRON, scheduledTime: NOW },
    { marker: 'env' },
    {
      async refreshLeaderboard(env, message, now) {
        calls.push(['collect', env.marker, message, now]);
        return { status: 'published' };
      },
      async enqueueHistory(env, now) {
        calls.push(['enqueue', env.marker, now]);
        return { queued: 1, keys: ['weekly-ranking'] };
      },
    },
  );

  assert.deepEqual(calls, [
    ['collect', 'env', {}, NOW],
    ['enqueue', 'env', NOW],
  ]);
  assert.deepEqual(result.read_models, { queued: 1, keys: ['weekly-ranking'] });
});

test('five-minute history cron is recovery-only reconciliation', async () => {
  assert.equal(HISTORY_READ_MODEL_RECOVERY_CRON, '*/5 * * * *');
  const calls = [];
  const result = await runScheduledCollectionJob(
    { cron: HISTORY_READ_MODEL_RECOVERY_CRON, scheduledTime: NOW },
    {},
    {
      async enqueueHistory(_env, now) {
        calls.push(now);
        return { queued: 0, keys: [] };
      },
    },
  );

  assert.deepEqual(calls, [NOW]);
  assert.deepEqual(result, { queued: 0, keys: [] });
});

test('daily summary publication is routed to the bounded Worker-native publisher', async () => {
  const calls = [];
  const env = { marker: 'env' };
  const result = await runScheduledCollectionJob(
    { cron: DAILY_SUMMARY_PUBLICATION_CRON, scheduledTime: NOW },
    env,
    {
      async publishDaily(receivedEnv, now) {
        calls.push(['publish', receivedEnv, now]);
        return { published: ['2026-10-05'], unavailable: [] };
      },
      async enqueueHistory(receivedEnv, now) {
        calls.push(['enqueue', receivedEnv, now]);
        return { queued: 1, keys: ['daily'] };
      },
    },
  );

  // Daily publication also reconciles history once, mirroring the
  // leaderboard hook, instead of waiting for the next recovery slot.
  assert.deepEqual(calls, [['publish', env, NOW], ['enqueue', env, NOW]]);
  assert.deepEqual(result, {
    published: ['2026-10-05'], unavailable: [], read_models: { queued: 1, keys: ['daily'] },
  });
});
