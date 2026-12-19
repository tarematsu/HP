import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  OFFICIAL_NEWS_STAGE_MESSAGE,
  officialNewsQueueFailure,
  officialNewsStageTask,
  processOfficialNewsStage,
  runOfficialNewsStageChain,
} from '../src/other-official-news-stages.js';
import { runNogizakaQueue } from '../src/nogizaka-entry.js';
import { runSakurazakaQueue } from '../src/sakurazaka-entry.js';

const BASE = Date.UTC(2026, 0, 1, 0, 20, 0);
const CANDIDATES = [
  { newsId: 'a', href: 'https://example.com/a', listTitle: 'A' },
  { newsId: 'b', href: 'https://example.com/b', listTitle: 'B' },
];

function messageStage(stage, extra = {}) {
  return {
    message_type: OFFICIAL_NEWS_STAGE_MESSAGE,
    message_version: 1,
    stage,
    scheduled_at: BASE,
    ...extra,
  };
}

test('news probe performs only the list scan and queues the first detail', async () => {
  const sent = [];
  const result = await processOfficialNewsStage({}, {
    stage: 'probe', scheduledAt: BASE, candidates: [], candidateIndex: 0,
    afterNewsCheck: false,
  }, {
    config: () => ({ marker: 'config' }),
    list: async (_env, config, now) => {
      assert.equal(config.marker, 'config');
      assert.equal(now, BASE);
      return { skipped: false, failed: false, candidates: CANDIDATES };
    },
    send: async (message) => sent.push(message),
  });
  assert.equal(result.next_stage, 'news-detail');
  assert.equal(result.candidates, 2);
  assert.equal(sent[0].stage, 'news-detail');
  assert.equal(sent[0].candidate_index, 0);
  assert.deepEqual(sent[0].candidates, CANDIDATES);
});

test('not-due and failed news checks reconcile instead of starting Stationhead collection', async () => {
  for (const value of [
    { skipped: true, failed: false, reason: 'not-due', candidates: [] },
    { skipped: true, failed: true, reason: 'official_news_list_failed' },
  ]) {
    const sent = [];
    const result = await processOfficialNewsStage({}, {
      stage: 'probe', scheduledAt: BASE, afterNewsCheck: false,
    }, {
      config: () => ({}),
      list: async () => value,
      send: async (message) => sent.push(message),
    });
    assert.equal(result.next_stage, 'reconcile');
    assert.equal(sent[0].stage, 'reconcile');
  }
});

test('detail stage processes candidates one at a time', async () => {
  const sent = [];
  const result = await processOfficialNewsStage({}, {
    stage: 'news-detail', scheduledAt: BASE, candidates: CANDIDATES, candidateIndex: 0,
    afterNewsCheck: false,
  }, {
    config: () => ({}),
    detail: async (_env, _config, now, candidate) => {
      assert.equal(now, BASE);
      assert.equal(candidate.newsId, 'a');
      return { skipped: false, failed: false, saved: 1 };
    },
    send: async (message) => sent.push(message),
  });
  assert.equal(result.next_stage, 'news-detail');
  assert.equal(sent[0].candidate_index, 1);
  assert.equal('after_solo_monitor' in sent[0], false);
});

test('station authentication is isolated and preserves deferred news work', async () => {
  const sent = [];
  const calls = [];
  const result = await processOfficialNewsStage({}, {
    stage: 'station-auth', scheduledAt: BASE, afterNewsCheck: true,
  }, {
    auth: async () => calls.push('auth'),
    send: async (message) => sent.push(message),
  });
  assert.deepEqual(calls, ['auth']);
  assert.equal(result.next_stage, 'station-main');
  assert.equal(sent[0].stage, 'station-main');
  assert.equal(sent[0].after_news_check, true);
});

test('station main raw save queues a separate D1 decode invocation', async () => {
  const sent = [];
  const result = await processOfficialNewsStage({}, {
    stage: 'station-main', scheduledAt: BASE, afterNewsCheck: true,
  }, {
    config: () => ({}),
    main: async () => ({ skipped: false }),
    send: async (message) => sent.push(message),
  });
  assert.equal(result.next_stage, 'station-decode');
  assert.equal(sent[0].stage, 'station-decode');
  assert.equal(sent[0].after_news_check, true);
});

test('decoded station always skips chat and proceeds to finalization', async () => {
  for (const active of [true, false]) {
    const sent = [];
    const result = await processOfficialNewsStage({}, {
      stage: 'station-decode', scheduledAt: BASE, afterNewsCheck: true,
    }, {
      config: () => ({}),
      decode: async () => ({ active, station_id: 123 }),
      send: async (message) => sent.push(message),
    });
    assert.equal(result.next_stage, 'station-finalize');
    assert.equal(sent[0].stage, 'station-finalize');
    assert.equal(sent[0].after_news_check, true);
  }
});

test('legacy queued station-chat work is skipped and forwarded to finalization', async () => {
  const sent = [];
  const result = await processOfficialNewsStage({}, {
    stage: 'station-chat', scheduledAt: BASE, afterNewsCheck: false,
  }, {
    send: async (message) => sent.push(message),
  });
  assert.equal(result.next_stage, 'station-finalize');
  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'comment-collection-retired');
  assert.equal(sent[0].stage, 'station-finalize');
});

test('every station finalization queues raw materialization before reconcile or news', async () => {
  for (const afterNewsCheck of [false, true]) {
    const sent = [];
    const result = await processOfficialNewsStage({}, {
      stage: 'station-finalize', scheduledAt: BASE, afterNewsCheck,
    }, {
      config: () => ({}),
      finalize: async () => ({ skipped: false, active: true }),
      send: async (message) => sent.push(message),
    });
    assert.equal(result.next_stage, 'raw-materialize');
    assert.equal(sent[0].stage, 'raw-materialize');
    assert.equal(sent[0].after_news_check, afterNewsCheck ? true : undefined);
  }
});

test('raw materialization reconciles inline unless a deferred news check remains', async () => {
  const sent = [];
  const calls = [];
  const result = await processOfficialNewsStage({ marker: true }, {
    stage: 'raw-materialize', scheduledAt: BASE, afterNewsCheck: false,
  }, {
    rawMaterialize: async (env, now) => {
      calls.push(['materialize', env.marker, now]);
      return { skipped: false, active: true, session_id: 7, station_id: 123 };
    },
    reconcile: async (env, now) => {
      calls.push(['reconcile', env.marker, now]);
      return { skipped: false };
    },
    send: async (message) => sent.push(message),
  });
  assert.deepEqual(calls, [
    ['materialize', true, BASE],
    ['reconcile', true, BASE],
  ]);
  assert.equal(result.next_stage, null);
  assert.equal(result.pending, false);
  assert.equal(result.reconciled, true);
  assert.equal(result.session_id, 7);
  assert.deepEqual(sent, []);

  const newsSent = [];
  const newsCalls = [];
  const newsResult = await processOfficialNewsStage({ marker: true }, {
    stage: 'raw-materialize', scheduledAt: BASE, afterNewsCheck: true,
  }, {
    rawMaterialize: async (env, now) => {
      newsCalls.push(['materialize', env.marker, now]);
      return { skipped: false, active: true, session_id: 8, station_id: 456 };
    },
    reconcile: async () => {
      throw new Error('deferred news path must not reconcile before the news check');
    },
    send: async (message) => newsSent.push(message),
  });
  assert.deepEqual(newsCalls, [['materialize', true, BASE]]);
  assert.equal(newsResult.next_stage, 'probe');
  assert.equal(newsResult.pending, true);
  assert.equal(newsResult.session_id, 8);
  assert.equal(newsSent[0].stage, 'probe');
});

test('legacy queued solo-monitor messages are redirected to raw materialization', () => {
  assert.equal(officialNewsStageTask(messageStage('solo-monitor')).stage, 'raw-materialize');
});

test('task validation preserves active raw collection stages and legacy station-chat compatibility', () => {
  assert.deepEqual(officialNewsStageTask(messageStage('probe')), {
    stage: 'probe', scheduledAt: BASE, candidates: [], candidateIndex: 0,
    afterNewsCheck: false,
  });
  const task = officialNewsStageTask(messageStage('station-auth', {
    after_news_check: true,
    after_solo_monitor: true,
  }));
  assert.equal(task.afterNewsCheck, true);
  assert.equal('afterSoloMonitor' in task, false);
  assert.equal(officialNewsStageTask(messageStage('station-probe')).stage, 'station-main');
  for (const stage of [
    'station-auth', 'station-main', 'station-decode', 'station-chat',
    'station-finalize', 'raw-materialize', 'reconcile',
  ]) {
    assert.equal(officialNewsStageTask(messageStage(stage)).stage, stage);
  }

  const source = readFileSync(new URL('../src/sakurazaka-entry.js', import.meta.url), 'utf8');
  assert.match(source, /body\.message_type === OFFICIAL_NEWS_STAGE_MESSAGE/);
  assert.match(source, /processOfficialNewsStage/);
  assert.match(source, /for \(const message of messages\)/);
  assert.doesNotMatch(source, /soloMonitorDue|solo_monitor_due|after_solo_monitor/);
});

test('queue failure classification acks only deterministic message-shape errors', () => {
  for (const message of [
    'unsupported Nogizaka task: bogus',
    'unsupported Sakurazaka task: bogus',
    'unsupported Sakurazaka task version',
    'unsupported official news stage task',
    'official news stage timestamp is invalid',
    'Sakurazaka cycle timestamp is invalid',
    'official news detail candidate is missing',
    'collection test metadata is incomplete',
  ]) {
    assert.deepEqual(officialNewsQueueFailure(new Error(message), 1),
      {
        permanent: true, d1DailyLimit: false, queueDailyLimit: false,
        retryDelaySeconds: null,
      }, message);
  }
  // Upstream/infra failures stay transient and back off exponentially.
  assert.deepEqual(officialNewsQueueFailure(new Error('official news list HTTP 503'), 1),
    { permanent: false, d1DailyLimit: false, queueDailyLimit: false, retryDelaySeconds: 60 });
  assert.deepEqual(officialNewsQueueFailure(new Error('D1 unavailable'), 2),
    { permanent: false, d1DailyLimit: false, queueDailyLimit: false, retryDelaySeconds: 120 });
  assert.deepEqual(officialNewsQueueFailure(new Error('HOST_MONITOR_QUEUE binding is missing'), 3),
    { permanent: false, d1DailyLimit: false, queueDailyLimit: false, retryDelaySeconds: 240 });
  assert.deepEqual(officialNewsQueueFailure(new Error('auth failed'), 99),
    { permanent: false, d1DailyLimit: false, queueDailyLimit: false, retryDelaySeconds: 900 });
});

function queueMessage(body, attempts = 1) {
  const settled = { acked: false, retries: [] };
  return {
    settled,
    message: {
      body,
      attempts,
      ack() { settled.acked = true; },
      retry(options) { settled.retries.push(options); },
    },
  };
}

async function captureFailureLogs(run) {
  const logs = [];
  const original = console.error;
  console.error = (...args) => logs.push(JSON.parse(args[0]));
  try {
    await run();
  } finally {
    console.error = original;
  }
  return logs;
}

test('nogizaka queue acks permanent failures and backs off transient ones with stage logged', async () => {
  const permanent = queueMessage({ message_type: 'bogus', stage: 'probe' });
  let logs = await captureFailureLogs(() => runNogizakaQueue(
    { messages: [permanent.message] }, {},
  ));
  assert.equal(permanent.settled.acked, true);
  assert.deepEqual(permanent.settled.retries, []);
  assert.equal(logs[0].event, 'nogizaka_task_failed');
  assert.equal(logs[0].stage, 'probe');
  assert.equal(logs[0].permanent, true);

  const transient = queueMessage(messageStage('probe'), 2);
  logs = await captureFailureLogs(() => runNogizakaQueue(
    { messages: [transient.message] }, {},
    {
      nowMs: BASE,
      config: () => ({}),
      list: async () => { throw new Error('upstream unavailable'); },
    },
  ));
  assert.equal(transient.settled.acked, false);
  assert.deepEqual(transient.settled.retries, [{ delaySeconds: 120 }]);
  assert.equal(logs[0].stage, 'probe');
  assert.equal(logs[0].attempts, 2);
  assert.equal(logs[0].permanent, false);
  assert.equal(logs[0].retry_delay_seconds, 120);
});

test('sakurazaka queue acks permanent failures and backs off transient ones with stage logged', async () => {
  const permanent = queueMessage({
    message_type: OFFICIAL_NEWS_STAGE_MESSAGE,
    message_version: 1,
    stage: 'news-detail',
    scheduled_at: BASE,
    candidates: [],
    candidate_index: 0,
  });
  let logs = await captureFailureLogs(() => runSakurazakaQueue(
    { messages: [permanent.message] }, {}, { nowMs: BASE },
  ));
  assert.equal(permanent.settled.acked, true);
  assert.deepEqual(permanent.settled.retries, []);
  assert.equal(logs[0].event, 'sakurazaka_task_failed');
  assert.equal(logs[0].stage, 'news-detail');
  assert.equal(logs[0].permanent, true);

  // station-auth without OTHER_DB is an infra failure: retry, do not ack.
  const transient = queueMessage(messageStage('station-auth'), 3);
  logs = await captureFailureLogs(() => runSakurazakaQueue(
    { messages: [transient.message] }, {}, { nowMs: BASE },
  ));
  assert.equal(transient.settled.acked, false);
  assert.deepEqual(transient.settled.retries, [{ delaySeconds: 240 }]);
  assert.equal(logs[0].stage, 'station-auth');
  assert.equal(logs[0].permanent, false);
});

test('stale stage chains are acked and dropped without expanding', async () => {
  // Roots queued during a delivery pause carry an old scheduled_at.
  // Processing them would re-run the full list/detail chain per
  // duplicated root; the per-minute cron dispatch re-derives the
  // same due work fresh, so the consumer acks and drops them.
  const staleAt = BASE - 6 * 60 * 60_000;
  for (const run of [
    (message) => runNogizakaQueue({ messages: [message] }, {}, { nowMs: BASE }),
    (message) => runSakurazakaQueue({ messages: [message] }, {}, { nowMs: BASE }),
  ]) {
    const stale = queueMessage({ ...messageStage('probe'), scheduled_at: staleAt });
    await run(stale.message);
    assert.equal(stale.settled.acked, true);
    assert.deepEqual(stale.settled.retries, []);

    const staleDetail = queueMessage({
      ...messageStage('news-detail', { candidates: CANDIDATES, candidate_index: 0 }),
      scheduled_at: staleAt,
    });
    await run(staleDetail.message);
    assert.equal(staleDetail.settled.acked, true);
    assert.deepEqual(staleDetail.settled.retries, []);
  }
});

test('stage chain executes inline without touching the queue', async () => {
  const fallback = [];
  const order = [];
  const chain = await runOfficialNewsStageChain({}, messageStage('station-auth'), {
    auth: async () => { order.push('auth'); },
    main: async () => { order.push('main'); return { skipped: false }; },
    decode: async () => { order.push('decode'); return { active: true, station_id: 's1' }; },
    finalize: async () => { order.push('finalize'); return { skipped: false, active: true }; },
    rawMaterialize: async () => { order.push('raw'); return { skipped: false, active: true }; },
    reconcile: async () => { order.push('reconcile'); return { skipped: false }; },
    fallbackSend: async (body) => fallback.push(body),
  });
  assert.deepEqual(order, ['auth', 'main', 'decode', 'finalize', 'raw', 'reconcile']);
  assert.deepEqual(chain.stages_run, [
    'station-auth', 'station-main', 'station-decode', 'station-finalize', 'raw-materialize',
  ]);
  assert.equal(chain.queued_fallback, false);
  assert.deepEqual(fallback, []);
});

test('stage chain enqueues only the failed stage for queue retry', async () => {
  const fallback = [];
  const chain = await runOfficialNewsStageChain({}, messageStage('probe'), {
    config: () => ({}),
    list: async () => ({ skipped: false, failed: false, candidates: CANDIDATES }),
    detail: async (_env, _config, _now, candidate) => {
      if (candidate.newsId === 'b') throw new Error('detail fetch failed');
      return { skipped: false, failed: false, saved: 1 };
    },
    fallbackSend: async (body) => fallback.push(body),
  });
  assert.deepEqual(chain.stages_run, ['probe', 'news-detail']);
  assert.equal(chain.failed_stage, 'news-detail');
  assert.equal(chain.queued_fallback, true);
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].stage, 'news-detail');
  assert.equal(fallback[0].candidate_index, 1);
});
