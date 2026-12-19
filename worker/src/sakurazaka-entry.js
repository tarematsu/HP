import './fetch-guard.js';
import {
  OFFICIAL_NEWS_STAGE_MESSAGE,
  isOfficialNewsDailyLimitFailure,
  isStaleOfficialNewsStage,
  officialNewsQueueFailure,
  officialNewsStageTask,
  processOfficialNewsStage,
  runOfficialNewsStageChain,
  staleOfficialNewsStageResult,
} from './other-official-news-stages.js';
import { queueAttributedEnv } from './queue-attribution.js';
import { sakurazakaCollectionTestWindow } from './sakurazaka-collection-test.js';
import {
  officialNewsDueState,
  scheduledTimestamp,
} from './sakurazaka-support.js';
import { JSON_QUEUE_SEND_OPTIONS } from './shared-utils.js';

export const SAKURAZAKA_CRON = '* * * * *';
export const SAKURAZAKA_CYCLE_MESSAGE = 'sakurazaka-cycle';

function cycleBody(scheduledAt, newsCheckDue, stationProbeDue) {
  return {
    message_type: SAKURAZAKA_CYCLE_MESSAGE,
    message_version: 1,
    scheduled_at: scheduledAt,
    news_check_due: newsCheckDue,
    station_probe_due: stationProbeDue,
  };
}

function stageBody(stage, scheduledAt, extra = null) {
  return {
    message_type: OFFICIAL_NEWS_STAGE_MESSAGE,
    message_version: 1,
    stage,
    scheduled_at: scheduledAt,
    ...(extra || {}),
  };
}

async function dueWork(env, scheduledAt, dependencies = {}) {
  if (!dependencies.officialNewsCheckDue && !dependencies.officialNewsProbeDue) {
    return officialNewsDueState(env, scheduledAt);
  }
  const [newsCheckDue, stationProbeDue] = await Promise.all([
    dependencies.officialNewsCheckDue?.(env, scheduledAt),
    dependencies.officialNewsProbeDue?.(env, scheduledAt),
  ]);
  return {
    newsCheckDue: Boolean(newsCheckDue),
    stationProbeDue: Boolean(stationProbeDue),
  };
}

async function send(queue, body) {
  if (!queue?.send) throw new Error('SAKURAZAKA_QUEUE binding is missing');
  await queue.send(body, JSON_QUEUE_SEND_OPTIONS);
}

// The queue consumer's max_concurrency=1 used to serialize chains;
// inline execution keeps an in-isolate guard so a slow chain is not
// duplicated by the next minute tick in the same isolate. Work is
// due-state driven, so skipping a tick loses nothing.
let sakurazakaChainInFlight = false;

async function dispatchDueStages(env, scheduledAt, due, dependencies = {}) {
  const initial = due.stationProbeDue
    ? stageBody('station-auth', scheduledAt, { after_news_check: due.newsCheckDue })
    : due.newsCheckDue
      ? stageBody('probe', scheduledAt)
      : null;
  if (!initial) return { stages: [], chain: null };
  if (sakurazakaChainInFlight) {
    return { stages: [], chain: { skipped: true, reason: 'chain-in-flight' } };
  }
  sakurazakaChainInFlight = true;
  try {
    const chain = await runOfficialNewsStageChain(env, initial, {
      ...(dependencies.stageDependencies || {}),
      fallbackSend: (body) => send(env?.SAKURAZAKA_QUEUE, body),
    });
    return { stages: [initial.stage], chain };
  } finally {
    sakurazakaChainInFlight = false;
  }
}

function collectionTestExtra(test, due) {
  return {
    collection_test: true,
    collection_test_id: test.testId,
    collection_test_handle: test.targetHandle,
    after_news_check: due.newsCheckDue,
  };
}

async function dispatchCollectionTest(env, observedAt, due, test) {
  await send(env?.SAKURAZAKA_QUEUE, stageBody(
    'station-auth',
    observedAt,
    collectionTestExtra(test, due),
  ));
  return ['station-auth'];
}

export async function runSakurazakaScheduled(controller, env, dependencies = {}) {
  const cron = String(controller?.cron || '');
  if (cron !== SAKURAZAKA_CRON) return { skipped: true, reason: 'unsupported-cron', cron };
  const scheduledAt = scheduledTimestamp(controller);
  const currentAt = Date.now();
  const [due, collectionTest] = await Promise.all([
    dueWork(env, scheduledAt, dependencies),
    sakurazakaCollectionTestWindow(env, currentAt),
  ]);
  // Queue attribution is only needed when a task is actually dispatched.
  // Avoid allocating queue proxies on every no-work minute Cron invocation.
  const activeEnv = (collectionTest.active || due.newsCheckDue || due.stationProbeDue)
    ? queueAttributedEnv(env, 'sh-sakurazaka46jp')
    : null;

  try {
    if (collectionTest.active) {
      const stages = await dispatchCollectionTest(activeEnv, currentAt, due, collectionTest);
      return {
        dispatched: true,
        dispatched_stages: stages,
        scheduled_at: scheduledAt,
        collection_test_observed_at: currentAt,
        collection_test: true,
        collection_test_id: collectionTest.testId,
        collection_test_handle: collectionTest.targetHandle,
        collection_test_ends_at: collectionTest.endsAt,
        news_check_due: due.newsCheckDue,
        station_probe_due: due.stationProbeDue,
        news_check_after_collection: due.newsCheckDue,
      };
    }

    if (!due.newsCheckDue && !due.stationProbeDue) {
      return { skipped: true, reason: 'no-due-work', scheduled_at: scheduledAt };
    }
    const { stages, chain } = await dispatchDueStages(activeEnv, scheduledAt, due, dependencies);
    return {
      dispatched: stages.length > 0,
      dispatched_stages: stages,
      chain,
      scheduled_at: scheduledAt,
      news_check_due: due.newsCheckDue,
      station_probe_due: due.stationProbeDue,
      news_check_after_collection: due.newsCheckDue && due.stationProbeDue,
    };
  } catch (error) {
    // A daily-limit rejection cannot succeed before the midnight-UTC
    // reset, and the per-minute dispatch re-derives the same due work
    // after it. Log and skip instead of failing every minute tick.
    if (!isOfficialNewsDailyLimitFailure(error)) throw error;
    console.warn(JSON.stringify({
      event: 'sakurazaka_dispatch_skipped_daily_limit',
      scheduled_at: scheduledAt,
      error: String(error?.message || error).slice(0, 300),
    }));
    return {
      dispatched: false,
      skipped: true,
      reason: 'queue-daily-limit',
      scheduled_at: scheduledAt,
      news_check_due: due.newsCheckDue,
      station_probe_due: due.stationProbeDue,
    };
  }
}

async function runCycle(env, body) {
  const scheduledAt = Number(body.scheduled_at);
  const explicitDue = typeof body.news_check_due === 'boolean'
    && typeof body.station_probe_due === 'boolean';
  const due = explicitDue
    ? {
      newsCheckDue: body.news_check_due,
      stationProbeDue: body.station_probe_due,
    }
    : await dueWork(env, scheduledAt);
  const { stages, chain } = await dispatchDueStages(env, scheduledAt, due);
  return {
    task: 'dispatch',
    stages,
    chain,
    legacy_cycle: cycleBody(scheduledAt, due.newsCheckDue, due.stationProbeDue),
  };
}

function collectionTestMetadata(body) {
  if (body?.collection_test !== true) return null;
  const testId = String(body.collection_test_id || '').trim();
  const targetHandle = String(body.collection_test_handle || '').trim().toLowerCase();
  if (!testId || !targetHandle) throw new Error('collection test metadata is incomplete');
  return { testId, targetHandle };
}

function collectionTestEnv(env, targetHandle) {
  const active = Object.create(env || null);
  Object.assign(active, {
    OFFICIAL_NEWS_STATIONHEAD_HANDLE: targetHandle,
    OFFICIAL_NEWS_SH_HANDLE: targetHandle,
    SOLO_BROADCAST_HANDLE: targetHandle,
  });
  return active;
}

async function processCollectionTestStage(env, body, task) {
  const test = collectionTestMetadata(body);
  if (task.stage === 'station-finalize' || task.stage === 'raw-materialize') {
    if (task.afterNewsCheck) {
      await send(env?.HOST_MONITOR_QUEUE, stageBody('probe', task.scheduledAt));
    }
    return {
      stage: task.stage,
      pending: false,
      skipped: true,
      reason: 'collection-test-boundary',
      collection_test: true,
      collection_test_id: test.testId,
      collection_test_handle: test.targetHandle,
    };
  }

  const testEnv = collectionTestEnv(env, test.targetHandle);
  const forward = async (nextBody) => send(env?.HOST_MONITOR_QUEUE, {
    ...nextBody,
    collection_test: true,
    collection_test_id: test.testId,
    collection_test_handle: test.targetHandle,
  });
  const result = await processOfficialNewsStage(testEnv, task, { send: forward });
  return {
    ...result,
    collection_test: true,
    collection_test_id: test.testId,
    collection_test_handle: test.targetHandle,
  };
}

async function processMessage(message, env, dependencies = {}) {
  const body = message?.body || {};
  if (Number(body.message_version) !== 1) throw new Error('unsupported Sakurazaka task version');
  const nowMs = Number(dependencies.nowMs) || Date.now();
  if (body.message_type === SAKURAZAKA_CYCLE_MESSAGE) {
    const scheduledAt = Number(body.scheduled_at);
    if (!Number.isFinite(scheduledAt)) throw new Error('Sakurazaka cycle timestamp is invalid');
    if (isStaleOfficialNewsStage(scheduledAt, nowMs)) {
      return {
        task: 'dispatch',
        stages: [],
        skipped: true,
        reason: 'stale-stage-dropped',
        age_ms: Math.max(0, Math.trunc(nowMs - scheduledAt)),
      };
    }
    return runCycle(env, body);
  }
  if (body.message_type === OFFICIAL_NEWS_STAGE_MESSAGE) {
    const task = officialNewsStageTask(body);
    if (body.collection_test === true) {
      return { task: 'official-news', ...(await processCollectionTestStage(env, body, task)) };
    }
    if (isStaleOfficialNewsStage(task.scheduledAt, nowMs)) {
      return {
        task: 'official-news',
        ...staleOfficialNewsStageResult(task.stage, task.scheduledAt, nowMs),
      };
    }
    return { task: 'official-news', ...(await processOfficialNewsStage(env, task)) };
  }
  throw new Error(`unsupported Sakurazaka task: ${String(body.message_type || 'unknown')}`);
}

export async function runSakurazakaQueue(batch, env, dependencies = {}) {
  const messages = batch?.messages || [];
  const activeEnv = queueAttributedEnv(env, 'sh-sakurazaka46jp');
  for (const message of messages) {
    try {
      const result = await processMessage(message, activeEnv, dependencies);
      console.log(JSON.stringify({
        event: 'sakurazaka_task_completed',
        message_type: message?.body?.message_type || null,
        ...result,
      }));
      message.ack();
    } catch (error) {
      const failure = officialNewsQueueFailure(error, message?.attempts);
      console.error(JSON.stringify({
        event: 'sakurazaka_task_failed',
        message_type: message?.body?.message_type || null,
        stage: message?.body?.stage || null,
        attempts: Math.max(1, Math.trunc(Number(message?.attempts)) || 1),
        permanent: failure.permanent,
        d1_daily_limit: failure.d1DailyLimit,
        queue_daily_limit: failure.queueDailyLimit,
        retry_delay_seconds: failure.retryDelaySeconds,
        error: String(error?.message || error).slice(0, 800),
      }));
      // Permanent message-shape failures can never succeed on retry;
      // ack them instead of feeding the DLQ. Transient failures back
      // off exponentially.
      if (failure.permanent) message.ack();
      else message.retry({ delaySeconds: failure.retryDelaySeconds });
    }
  }
}

async function readHealthState(db, sql, bindings = []) {
  if (typeof db?.prepare !== 'function') throw new Error('OTHER_DB binding is unavailable');
  let statement = db.prepare(sql);
  if (bindings.length) statement = statement.bind(...bindings);
  return statement.first();
}

function healthComponent(result, component, degraded) {
  if (result.status === 'fulfilled') return result.value || null;
  degraded.push(component);
  console.error(JSON.stringify({
    event: 'sakurazaka_health_component_failed',
    component,
    error: String(result.reason?.message || result.reason).slice(0, 500),
  }));
  return null;
}

export async function sakurazakaHealth(env) {
  const handle = String(env?.SOLO_BROADCAST_HANDLE || 'sakurazaka46jp').trim().toLowerCase();
  const [rawResult, derivedResult, newsResult] = await Promise.allSettled([
    readHealthState(env?.OTHER_DB, `SELECT observed_at,station_id,is_broadcasting
      FROM sh_sakurazaka46jp_main ORDER BY observed_at DESC LIMIT 1`),
    readHealthState(env?.OTHER_DB, `SELECT id,status,station_id,last_observed_at
      FROM sh_host_broadcast_sessions
      WHERE source_scope='sakurazaka46jp_solo' AND handle=?
      ORDER BY started_at DESC,id DESC LIMIT 1`, [handle]),
    readHealthState(env?.OTHER_DB, `SELECT last_check_at,last_success_at,last_error,updated_at
      FROM sh_official_news_monitor_state WHERE id='official-news' LIMIT 1`),
  ]);
  const degraded = [];
  const raw = healthComponent(rawResult, 'raw_collection', degraded);
  const derived = healthComponent(derivedResult, 'raw_materializer', degraded);
  const news = healthComponent(newsResult, 'official_news', degraded);
  const ok = degraded.length === 0;
  return Response.json({
    ok,
    worker: 'sh-sakurazaka46jp',
    raw_collection: raw,
    raw_materializer: derived,
    official_news: news,
    ...(degraded.length ? { degraded_components: degraded } : {}),
  }, {
    status: ok ? 200 : 503,
    headers: { 'cache-control': 'no-store' },
  });
}

export default {
  scheduled: runSakurazakaScheduled,
  queue: runSakurazakaQueue,
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return sakurazakaHealth(env);
    }
    return Response.json({ ok: false, error: 'not found' }, { status: 404 });
  },
};
