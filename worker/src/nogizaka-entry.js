import './fetch-guard.js';
import { stationheadOperationalHealth } from '../../packages/sh-shared/stationhead-operational-state.mjs';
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
import { ensureSakurazakaSession } from './sakurazaka-auth.js';
import {
  NOGIZAKA_HANDLE,
  NOGIZAKA_MONITOR_STATE_ID,
  completeNogizakaNewsCheck,
  nogizakaNewsDueState,
  nogizakaOfficialNewsConfig,
  runNogizakaNewsDetailStage,
  runNogizakaNewsListStage,
} from './nogizaka-official-news.js';
import {
  collectNogizakaStationMain,
  decodeNogizakaStationMain,
  finalizeNogizakaStationProbe,
} from './nogizaka-official-news-probe.js';
import { materializeNogizakaRawMinute } from './nogizaka-raw-materializer.js';
import { reconcileNogizakaReadModels } from './nogizaka-read-model.js';
import { NOGIZAKA_CRON } from './scheduled-crons.js';
import { JSON_QUEUE_SEND_OPTIONS } from './shared-utils.js';

export { NOGIZAKA_CRON };

function scheduledTimestamp(controller) {
  const value = Number(controller?.scheduledTime);
  return Number.isFinite(value) && value >= 0 ? value : Date.now();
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

async function send(queue, body) {
  if (!queue?.send) throw new Error('HOST_MONITOR_QUEUE binding is missing for Nogizaka');
  await queue.send(body, JSON_QUEUE_SEND_OPTIONS);
}

let nogizakaChainInFlight = false;

export async function runNogizakaScheduled(controller, env, dependencies = {}) {
  const cron = String(controller?.cron || '');
  if (cron !== NOGIZAKA_CRON) return { skipped: true, reason: 'unsupported-cron', cron };
  const scheduledAt = scheduledTimestamp(controller);
  const activeEnv = queueAttributedEnv(env, 'sh-nogizaka46smej');
  const { newsCheckDue, stationProbeDue } = !dependencies.newsCheckDue && !dependencies.stationProbeDue
    ? await nogizakaNewsDueState(activeEnv, scheduledAt)
    : await (async () => {
      const [check, probe] = await Promise.all([
        dependencies.newsCheckDue?.(activeEnv, scheduledAt),
        dependencies.stationProbeDue?.(activeEnv, scheduledAt),
      ]);
      return { newsCheckDue: Boolean(check), stationProbeDue: Boolean(probe) };
    })();

  const initial = stationProbeDue
    ? stageBody('station-auth', scheduledAt, { after_news_check: newsCheckDue })
    : newsCheckDue
      ? stageBody('probe', scheduledAt)
      : null;
  if (!initial) {
    return { skipped: true, reason: 'no-due-work', scheduled_at: scheduledAt };
  }
  // Inline chain execution (queue only as failure fallback); see
  // runOfficialNewsStageChain. The in-isolate guard replaces the
  // queue consumer's max_concurrency=1 serialization.
  if (nogizakaChainInFlight) {
    return {
      dispatched: false,
      skipped: true,
      reason: 'chain-in-flight',
      scheduled_at: scheduledAt,
      news_check_due: newsCheckDue,
      station_probe_due: stationProbeDue,
    };
  }
  nogizakaChainInFlight = true;
  try {
    const chain = await runOfficialNewsStageChain(activeEnv, initial, {
      ...stageDependencies(),
      ...(dependencies.stageDependencies || {}),
      fallbackSend: (body) => send(activeEnv.HOST_MONITOR_QUEUE, body),
    });
    return {
      dispatched: true,
      dispatched_stages: [initial.stage],
      chain,
      scheduled_at: scheduledAt,
      news_check_due: newsCheckDue,
      station_probe_due: stationProbeDue,
      news_check_after_collection: stationProbeDue && newsCheckDue,
    };
  } catch (error) {
    // A daily-limit rejection cannot succeed before the midnight-UTC
    // reset, and the per-minute dispatch re-derives the same due work
    // after it. Log and skip instead of failing every minute tick.
    if (!isOfficialNewsDailyLimitFailure(error)) throw error;
    console.warn(JSON.stringify({
      event: 'nogizaka_dispatch_skipped_daily_limit',
      scheduled_at: scheduledAt,
      error: String(error?.message || error).slice(0, 300),
    }));
    return {
      dispatched: false,
      skipped: true,
      reason: 'queue-daily-limit',
      scheduled_at: scheduledAt,
      news_check_due: newsCheckDue,
      station_probe_due: stationProbeDue,
    };
  } finally {
    nogizakaChainInFlight = false;
  }
}

function stageDependencies() {
  return {
    config: nogizakaOfficialNewsConfig,
    list: runNogizakaNewsListStage,
    detail: runNogizakaNewsDetailStage,
    complete: completeNogizakaNewsCheck,
    auth: ensureSakurazakaSession,
    main: collectNogizakaStationMain,
    decode: decodeNogizakaStationMain,
    finalize: finalizeNogizakaStationProbe,
    rawMaterialize: materializeNogizakaRawMinute,
    reconcile: reconcileNogizakaReadModels,
  };
}

async function processMessage(message, env, dependencies = {}) {
  const body = message?.body || {};
  if (body.message_type !== OFFICIAL_NEWS_STAGE_MESSAGE || Number(body.message_version) !== 1) {
    throw new Error(`unsupported Nogizaka task: ${String(body.message_type || 'unknown')}`);
  }
  const task = officialNewsStageTask(body);
  const nowMs = Number(dependencies.nowMs) || Date.now();
  if (isStaleOfficialNewsStage(task.scheduledAt, nowMs)) {
    return staleOfficialNewsStageResult(task.stage, task.scheduledAt, nowMs);
  }
  return processOfficialNewsStage(env, task, { ...stageDependencies(), ...dependencies });
}

export async function runNogizakaQueue(batch, env, dependencies = {}) {
  const messages = batch?.messages || [];
  const activeEnv = queueAttributedEnv(env, 'sh-nogizaka46smej');
  for (const message of messages) {
    try {
      const result = await processMessage(message, activeEnv, dependencies);
      console.log(JSON.stringify({
        event: 'nogizaka_task_completed',
        message_type: message?.body?.message_type || null,
        ...result,
      }));
      message.ack();
    } catch (error) {
      const failure = officialNewsQueueFailure(error, message?.attempts);
      console.error(JSON.stringify({
        event: 'nogizaka_task_failed',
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

function component(result, name, degraded) {
  if (result.status === 'fulfilled') return result.value || null;
  degraded.push(name);
  console.error(JSON.stringify({
    event: 'nogizaka_health_component_failed',
    component: name,
    error: String(result.reason?.message || result.reason).slice(0, 500),
  }));
  return null;
}

export async function nogizakaHealth(env) {
  const handle = String(env?.SOLO_BROADCAST_HANDLE || NOGIZAKA_HANDLE).trim().toLowerCase();
  const [rawResult, derivedResult, newsResult] = await Promise.allSettled([
    readHealthState(env?.OTHER_DB, `SELECT observed_at,station_id,is_broadcasting
      FROM sh_nogizaka46smej_main ORDER BY observed_at DESC LIMIT 1`),
    readHealthState(env?.OTHER_DB, `SELECT id,status,station_id,last_observed_at
      FROM sh_host_broadcast_sessions
      WHERE source_scope='nogizaka46smej_solo' AND handle=?
      ORDER BY started_at DESC,id DESC LIMIT 1`, [handle]),
    readHealthState(env?.OTHER_DB, `SELECT last_check_at,last_success_at,last_error,updated_at
      FROM sh_official_news_monitor_state WHERE id=? LIMIT 1`, [NOGIZAKA_MONITOR_STATE_ID]),
  ]);
  const degraded = [];
  const raw = component(rawResult, 'raw_collection', degraded);
  const derived = component(derivedResult, 'raw_materializer', degraded);
  const news = component(newsResult, 'official_news', degraded);
  const ok = degraded.length === 0;
  const lastObservedAt = Number(raw?.observed_at || derived?.last_observed_at || 0) || null;
  const lastSuccessAt = Number(news?.last_success_at || lastObservedAt || 0) || null;
  const operational = stationheadOperationalHealth({
    source: 'nogizaka',
    ok,
    observedAt: Number(news?.updated_at || lastObservedAt || Date.now()),
    lastRunAt: lastObservedAt,
    lastSuccessAt,
    checkpoint: {
      kind: 'official-news/raw-materializer',
      at: Number(derived?.last_observed_at || lastObservedAt || 0) || null,
      status: ok ? 'ok' : 'degraded',
    },
    error: news?.last_error
      ? { code: 'OFFICIAL_NEWS_ERROR', stage: 'official-news', message: news.last_error, at: news.updated_at }
      : degraded.length
        ? { code: 'HEALTH_COMPONENT_ERROR', stage: degraded[0], message: degraded.join(','), at: Date.now() }
        : null,
  });
  return Response.json({
    ok,
    worker: 'sh-nogizaka46smej',
    handle,
    operational,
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
  scheduled: runNogizakaScheduled,
  queue: runNogizakaQueue,
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return nogizakaHealth(env);
    }
    return Response.json({ ok: false, error: 'not found' }, { status: 404 });
  },
};
