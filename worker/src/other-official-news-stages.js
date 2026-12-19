export const OFFICIAL_NEWS_STAGE_MESSAGE = 'other-official-news-stage';

// Deterministic message-shape failures: retrying the same body can
// never succeed, so the queue handlers ack them after logging instead
// of burning max_retries into the DLQ. Everything else (upstream
// HTTP, D1, auth, missing bindings) is treated as transient: a later
// attempt, deploy, or the next cron dispatch can still succeed.
const PERMANENT_QUEUE_FAILURES = [
  /^unsupported (?:Nogizaka|Sakurazaka) task(?::| version$)/,
  /^unsupported official news stage task$/,
  /^official news stage timestamp is invalid$/,
  /^Sakurazaka cycle timestamp is invalid$/,
  /^official news detail candidate is missing$/,
  /^collection test metadata is incomplete$/,
];

// D1 and Queues free-tier daily limits reset at midnight UTC.
// Retrying on the normal 60-900s backoff cannot succeed before the
// reset and only burns Queue operations (and max_retries into the
// DLQ), so park the message until just after the reset instead.
const D1_DAILY_LIMIT_FAILURE =
  /exceeded D1's free tier daily row (?:read|write) limit/i;
const QUEUE_DAILY_LIMIT_FAILURE =
  /exceeded the daily (?:write )?operations limit in Queues free tier/i;
const DAILY_LIMIT_MAX_RETRY_DELAY_SECONDS = 6 * 60 * 60;
const DAILY_LIMIT_RESET_BUFFER_SECONDS = 5 * 60;

export function dailyLimitRetryDelaySeconds(nowMs = Date.now()) {
  const now = new Date(nowMs);
  const nextUtcMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
  );
  const untilResetSeconds = Math.ceil((nextUtcMidnight - nowMs) / 1000);
  return Math.min(
    DAILY_LIMIT_MAX_RETRY_DELAY_SECONDS,
    Math.max(60, untilResetSeconds + DAILY_LIMIT_RESET_BUFFER_SECONDS),
  );
}

export function isOfficialNewsDailyLimitFailure(error) {
  const message = String(error?.message || error || '');
  return D1_DAILY_LIMIT_FAILURE.test(message)
    || QUEUE_DAILY_LIMIT_FAILURE.test(message);
}

export function officialNewsQueueFailure(error, attempts, nowMs = Date.now()) {
  const message = String(error?.message || error || '');
  const permanent = PERMANENT_QUEUE_FAILURES.some((pattern) => pattern.test(message));
  const d1DailyLimit = !permanent && D1_DAILY_LIMIT_FAILURE.test(message);
  const queueDailyLimit = !permanent && QUEUE_DAILY_LIMIT_FAILURE.test(message);
  const attempt = Math.max(1, Math.trunc(Number(attempts)) || 1);
  return {
    permanent,
    d1DailyLimit,
    queueDailyLimit,
    // Daily-limit failures wait until after the midnight-UTC reset
    // (capped at 6h per attempt; max_retries spans the rest). Other
    // transient failures back off 60s, 120s, 240s, ... capped at
    // 15min, instead of a flat 60s retry hammering a down upstream
    // into the DLQ.
    retryDelaySeconds: permanent
      ? null
      : d1DailyLimit || queueDailyLimit
        ? dailyLimitRetryDelaySeconds(nowMs)
        : Math.min(900, 60 * (2 ** (attempt - 1))),
  };
}

// Every stage chain is re-derivable from the per-minute cron dispatch:
// the news check is due-state driven and the station probe repeats
// every minute while an announcement is active. A stage whose root
// dispatch is older than this is therefore superseded work, not lost
// work. Dropping it instead of processing it is what stops a backlog
// accumulated during a delivery pause or an outage (one duplicated
// root per minute, each expanding into a list -> detail x N ->
// complete -> reconcile chain) from burning the whole Queue daily
// operation budget in minutes when delivery resumes. Normal chains
// finish in well under a minute; 20 minutes also covers the full
// transient-retry backoff span of a single message.
export const OFFICIAL_NEWS_STAGE_MAX_AGE_MS = 20 * 60_000;

export function isStaleOfficialNewsStage(scheduledAt, nowMs = Date.now()) {
  const scheduled = Number(scheduledAt);
  return Number.isFinite(scheduled)
    && nowMs - scheduled > OFFICIAL_NEWS_STAGE_MAX_AGE_MS;
}

export function staleOfficialNewsStageResult(stage, scheduledAt, nowMs = Date.now()) {
  return {
    stage,
    pending: false,
    skipped: true,
    reason: 'stale-stage-dropped',
    age_ms: Math.max(0, Math.trunc(nowMs - Number(scheduledAt))),
  };
}

const JSON_QUEUE_SEND_OPTIONS = Object.freeze({ contentType: 'json' });
let authModulePromise;
let checkModulePromise;
let splitModulePromise;
let reconcileModulePromise;
let rawMaterializerModulePromise;
let utilsModulePromise;

function loadAuthModule() {
  authModulePromise ||= import('./sakurazaka-auth.js');
  return authModulePromise;
}

function loadCheckModule() {
  checkModulePromise ||= import('./official-news-check-stages.js');
  return checkModulePromise;
}

function loadSplitModule() {
  splitModulePromise ||= import('./official-news-split-stages.js');
  return splitModulePromise;
}

function loadReconcileModule() {
  reconcileModulePromise ||= import('./official-news-reconcile.js');
  return reconcileModulePromise;
}

function loadRawMaterializerModule() {
  rawMaterializerModulePromise ||= import('./sakurazaka-raw-materializer.js');
  return rawMaterializerModulePromise;
}

function loadUtilsModule() {
  utilsModulePromise ||= import('./official-news-utils.js');
  return utilsModulePromise;
}

function continuationExtra(task, extra = null) {
  const value = { ...(extra || {}) };
  if (task.afterNewsCheck) value.after_news_check = true;
  return Object.keys(value).length ? value : null;
}

async function sendStage(env, stage, scheduledAt, dependencies, extra = null) {
  const body = {
    message_type: OFFICIAL_NEWS_STAGE_MESSAGE,
    message_version: 1,
    stage,
    scheduled_at: scheduledAt,
    ...(extra || {}),
  };
  if (dependencies.send) return dependencies.send(body);
  if (!env?.HOST_MONITOR_QUEUE?.send) throw new Error('HOST_MONITOR_QUEUE binding is missing');
  return env.HOST_MONITOR_QUEUE.send(body, JSON_QUEUE_SEND_OPTIONS);
}

async function stageConfig(env, dependencies) {
  const config = dependencies.config || (await loadUtilsModule()).officialNewsConfig;
  return config(env);
}

async function runList(env, task, dependencies) {
  const list = dependencies.list || (await loadCheckModule()).runOfficialNewsListStage;
  const result = await list(env, await stageConfig(env, dependencies), task.scheduledAt);
  let nextStage;
  let extra = null;
  if (result?.failed || result?.reason === 'not-due') {
    nextStage = 'reconcile';
  } else if (result?.candidates?.length) {
    nextStage = 'news-detail';
    extra = { candidates: result.candidates, candidate_index: 0 };
  } else {
    nextStage = 'news-complete';
  }
  await sendStage(env, nextStage, task.scheduledAt, dependencies, continuationExtra(task, extra));
  return {
    stage: 'probe',
    pending: true,
    next_stage: nextStage,
    candidates: result?.candidates?.length || 0,
    skipped: result?.skipped === true,
    reason: result?.reason ?? null,
  };
}

async function runDetail(env, task, dependencies) {
  const detail = dependencies.detail || (await loadCheckModule()).runOfficialNewsDetailStage;
  const candidate = task.candidates[task.candidateIndex];
  if (!candidate) throw new Error('official news detail candidate is missing');
  const result = await detail(
    env,
    await stageConfig(env, dependencies),
    task.scheduledAt,
    candidate,
  );
  let nextStage;
  let extra = null;
  if (result?.failed) {
    nextStage = 'reconcile';
  } else if (task.candidateIndex + 1 < task.candidates.length) {
    nextStage = 'news-detail';
    extra = { candidates: task.candidates, candidate_index: task.candidateIndex + 1 };
  } else {
    nextStage = 'news-complete';
  }
  await sendStage(env, nextStage, task.scheduledAt, dependencies, continuationExtra(task, extra));
  return {
    stage: 'news-detail',
    pending: true,
    next_stage: nextStage,
    candidate_index: task.candidateIndex,
    candidates: task.candidates.length,
    skipped: result?.skipped === true,
    reason: result?.reason ?? null,
    saved: Number(result?.saved || 0),
  };
}

async function runComplete(env, task, dependencies) {
  const complete = dependencies.complete || (await loadCheckModule()).completeOfficialNewsCheck;
  const result = await complete(env, task.scheduledAt);
  await sendStage(env, 'reconcile', task.scheduledAt, dependencies, continuationExtra(task));
  return {
    stage: 'news-complete',
    pending: true,
    next_stage: 'reconcile',
    skipped: result?.skipped === true,
    reason: result?.reason ?? null,
  };
}

async function runStationAuth(env, task, dependencies) {
  const auth = dependencies.auth || (await loadAuthModule()).ensureSakurazakaSession;
  await auth(env);
  await sendStage(env, 'station-main', task.scheduledAt, dependencies, continuationExtra(task));
  return {
    stage: 'station-auth',
    pending: true,
    next_stage: 'station-main',
  };
}

async function runStationMain(env, task, dependencies) {
  const main = dependencies.main || (await loadSplitModule()).runOfficialNewsMainOnly;
  const result = await main(env, await stageConfig(env, dependencies), task.scheduledAt);
  if (result?.skipped) {
    await sendStage(env, 'reconcile', task.scheduledAt, dependencies, continuationExtra(task));
    return {
      stage: 'station-main',
      pending: true,
      next_stage: 'reconcile',
      skipped: true,
      reason: result.reason ?? null,
    };
  }
  await sendStage(env, 'station-decode', task.scheduledAt, dependencies, continuationExtra(task));
  return {
    stage: 'station-main',
    pending: true,
    next_stage: 'station-decode',
    skipped: false,
  };
}

async function runStationDecode(env, task, dependencies) {
  const decode = dependencies.decode || (await loadSplitModule()).runOfficialNewsDecodeOnly;
  const result = await decode(env, await stageConfig(env, dependencies), task.scheduledAt);
  await sendStage(env, 'station-finalize', task.scheduledAt, dependencies, continuationExtra(task));
  return {
    stage: 'station-decode',
    pending: true,
    next_stage: 'station-finalize',
    active: result?.active === true,
    station_id: result?.station_id ?? null,
  };
}

async function runRetiredStationChat(_env, task, dependencies) {
  await sendStage(_env, 'station-finalize', task.scheduledAt, dependencies, continuationExtra(task));
  return {
    stage: 'station-chat',
    pending: true,
    next_stage: 'station-finalize',
    skipped: true,
    reason: 'comment-collection-retired',
  };
}

async function runStationFinalize(env, task, dependencies) {
  const finalize = dependencies.finalize || (await loadSplitModule()).runOfficialNewsFinalizeOnly;
  const result = await finalize(env, await stageConfig(env, dependencies), task.scheduledAt);
  await sendStage(env, 'raw-materialize', task.scheduledAt, dependencies, continuationExtra(task));
  return {
    stage: 'station-finalize',
    pending: true,
    next_stage: 'raw-materialize',
    skipped: result?.skipped === true,
    reason: result?.reason ?? null,
    active: result?.active === true,
  };
}

async function runReconcile(env, task, dependencies) {
  const reconcile = dependencies.reconcile
    || (await loadReconcileModule()).reconcileOfficialAnnouncements;
  const result = await reconcile(env, task.scheduledAt);
  return {
    stage: 'reconcile',
    pending: false,
    skipped: result?.skipped === true,
    reason: result?.reason ?? null,
  };
}

async function runRawMaterialize(env, task, dependencies) {
  const materialize = dependencies.rawMaterialize
    || (await loadRawMaterializerModule()).materializeSakurazakaRawMinute;
  const result = await materialize(env, task.scheduledAt);
  if (!task.afterNewsCheck) {
    try {
      const reconciliation = await runReconcile(env, task, dependencies);
      return {
        stage: 'raw-materialize',
        pending: false,
        next_stage: null,
        reconciled: true,
        reconcile_skipped: reconciliation.skipped,
        reconcile_reason: reconciliation.reason,
        skipped: result?.skipped === true,
        reason: result?.reason ?? null,
        active: result?.active === true,
        session_id: result?.session_id ?? null,
        station_id: result?.station_id ?? null,
      };
    } catch (error) {
      await sendStage(env, 'reconcile', task.scheduledAt, dependencies, continuationExtra(task));
      return {
        stage: 'raw-materialize',
        pending: true,
        next_stage: 'reconcile',
        reconciled: false,
        reconcile_deferred: true,
        reconcile_error: String(error?.message || error).slice(0, 300),
        skipped: result?.skipped === true,
        reason: result?.reason ?? null,
        active: result?.active === true,
        session_id: result?.session_id ?? null,
        station_id: result?.station_id ?? null,
      };
    }
  }
  await sendStage(env, 'probe', task.scheduledAt, dependencies);
  return {
    stage: 'raw-materialize',
    pending: true,
    next_stage: 'probe',
    skipped: result?.skipped === true,
    reason: result?.reason ?? null,
    active: result?.active === true,
    session_id: result?.session_id ?? null,
    station_id: result?.station_id ?? null,
  };
}

function compactCandidate(candidate) {
  return {
    newsId: String(candidate?.newsId || '').slice(0, 100),
    href: String(candidate?.href || '').slice(0, 1000),
    listTitle: String(candidate?.listTitle || '').slice(0, 500),
  };
}

export function officialNewsStageTask(body) {
  if (body?.message_type !== OFFICIAL_NEWS_STAGE_MESSAGE
      || Number(body?.message_version) !== 1) {
    throw new Error('unsupported official news stage task');
  }
  const scheduledAt = Number(body.scheduled_at);
  if (!Number.isFinite(scheduledAt)) throw new Error('official news stage timestamp is invalid');
  let stage = 'probe';
  if (body.stage === 'news-detail') stage = 'news-detail';
  else if (body.stage === 'news-complete') stage = 'news-complete';
  else if (body.stage === 'station-auth') stage = 'station-auth';
  else if (body.stage === 'station-main' || body.stage === 'station-probe') stage = 'station-main';
  else if (body.stage === 'station-decode') stage = 'station-decode';
  else if (body.stage === 'station-chat') stage = 'station-chat';
  else if (body.stage === 'station-finalize') stage = 'station-finalize';
  else if (body.stage === 'raw-materialize' || body.stage === 'solo-monitor') stage = 'raw-materialize';
  else if (body.stage === 'reconcile') stage = 'reconcile';
  const candidates = Array.isArray(body.candidates)
    ? body.candidates.slice(0, 40).map(compactCandidate).filter((item) => item.newsId && item.href)
    : [];
  const candidateIndex = Math.max(0, Math.trunc(Number(body.candidate_index) || 0));
  const afterNewsCheck = body.after_news_check === true;
  return { stage, scheduledAt, candidates, candidateIndex, afterNewsCheck };
}

// Queue operations are the tightest free-tier budget this pipeline
// touches (10,000/day shared account-wide; the two official-news
// queues alone burned 99% of a 12,982-operation day on 2026-12-19),
// while Workers requests sit near 10% of their budget and the cron
// dispatch already runs every minute. So the stage chain executes
// inline in the dispatching cron invocation instead of round-tripping
// every stage through the queue at 3 billable operations per message
// (write + read + delete): a station probe chain is 5 messages
// (15 operations/minute while an announcement is active) and a news
// chain up to ~8. The queue remains only as the failure fallback: a
// stage that throws is enqueued once for the consumer's delayed
// retry, and the next minute tick re-derives any work that could not
// even be enqueued (e.g. while the Queue daily limit is spent).
// D1 reads/writes are unchanged (same stage functions, same order);
// CPU per invocation becomes the sum of the chain instead of one
// stage, which at the measured per-stage p50 (~1ms) stays under the
// 10ms design target for a typical chain.
const OFFICIAL_NEWS_CHAIN_MAX_STAGES = 32;

export async function runOfficialNewsStageChain(env, initialBody, dependencies = {}) {
  const { fallbackSend, ...stageDependencies } = dependencies;
  let body = initialBody;
  const stagesRun = [];
  let lastResult = null;
  for (let index = 0; index < OFFICIAL_NEWS_CHAIN_MAX_STAGES; index += 1) {
    const task = officialNewsStageTask(body);
    let nextBody = null;
    try {
      lastResult = await processOfficialNewsStage(env, task, {
        ...stageDependencies,
        send: async (next) => { nextBody = next; },
      });
    } catch (error) {
      if (!fallbackSend) throw error;
      // Enqueue the failed stage itself (not the whole chain) so the
      // queue consumer resumes exactly where inline execution stopped.
      await fallbackSend(body);
      return {
        stages_run: stagesRun,
        failed_stage: task.stage,
        queued_fallback: true,
        error: String(error?.message || error).slice(0, 300),
      };
    }
    stagesRun.push(task.stage);
    if (!nextBody) {
      return { stages_run: stagesRun, queued_fallback: false, result: lastResult };
    }
    body = nextBody;
  }
  if (!fallbackSend) throw new Error('official news stage chain exceeded stage budget');
  await fallbackSend(body);
  return {
    stages_run: stagesRun,
    failed_stage: null,
    queued_fallback: true,
    error: 'stage budget exceeded',
  };
}

export async function processOfficialNewsStage(env, task, dependencies = {}) {
  if (task.stage === 'raw-materialize') return runRawMaterialize(env, task, dependencies);
  if (task.stage === 'reconcile') return runReconcile(env, task, dependencies);
  if (task.stage === 'station-finalize') return runStationFinalize(env, task, dependencies);
  if (task.stage === 'station-chat') return runRetiredStationChat(env, task, dependencies);
  if (task.stage === 'station-decode') return runStationDecode(env, task, dependencies);
  if (task.stage === 'station-main') return runStationMain(env, task, dependencies);
  if (task.stage === 'station-auth') return runStationAuth(env, task, dependencies);
  if (task.stage === 'news-complete') return runComplete(env, task, dependencies);
  if (task.stage === 'news-detail') return runDetail(env, task, dependencies);
  return runList(env, task, dependencies);
}
