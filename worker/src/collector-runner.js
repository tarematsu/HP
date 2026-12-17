import { jwtExpiryMs } from './shared.js';
import {
  asCollectorFailure,
} from './collector-failure.js';
import { buildCollectionPlan } from './collector-plan.js';
import { configFromEnv, shJson } from './collector-config.js';
import {
  extractIds,
  extractQueue,
  minuteFactQueue,
  minuteFactSnapshot,
  normalizeSnapshot,
  readModelPresentation,
  validateChannelPayload,
} from './collector-payload.js';
import { ingest } from './collector-ingest.js';
import { loadCollectorState, saveCollectorState, saveCollectorStateAndClearFailure } from './collector-state.js';
import { handoffMinuteFactJob } from './minute-facts-queue.js';
import {
  preparedCollectionPayload,
  withCollectionSignal,
} from './collector-run-shared.js';

export {
  preparedCollectionPayload,
  throwIfCollectionAborted,
  withAbortableD1,
} from './collector-run-shared.js';

const SLOW_STAGE_THRESHOLD_MS = 1_000;

export function timedStage(
  stage,
  operation,
  thresholdMs = SLOW_STAGE_THRESHOLD_MS,
  timings = null,
) {
  if (!timings) return operation();
  return measureTimedStage(stage, operation, thresholdMs, timings);
}

async function measureTimedStage(stage, operation, thresholdMs, timings) {
  const startedAt = Date.now();
  let outcome = 'success';
  try {
    return await operation();
  } catch (error) {
    outcome = 'error';
    throw error;
  } finally {
    const durationMs = Date.now() - startedAt;
    timings.push({ stage, outcome, duration_ms: durationMs });
    if (outcome === 'error' || durationMs >= thresholdMs) {
      console.log(JSON.stringify({
        event: 'collector_stage_timing',
        stage,
        outcome,
        duration_ms: durationMs,
      }));
    }
  }
}

function logCollectionTiming(source, observedAt, startedAt, timings, outcome, stage = null) {
  console.log(JSON.stringify({
    event: 'collector_timing',
    source,
    observed_at: observedAt,
    outcome,
    total_ms: Date.now() - startedAt,
    ...(stage ? { failed_stage: stage } : {}),
    stages: timings,
  }));
}

function collectionTimingEnabled(env = {}) {
  return ['1', 'true', 'yes', 'on'].includes(
    String(env.COLLECTOR_TIMING_ENABLED ?? '').trim().toLowerCase(),
  );
}

export async function collectOnce(env, source = 'manual') {
  const observedAt = Date.now();
  const startedAt = observedAt;
  const timings = collectionTimingEnabled(env) ? [] : null;
  const measure = (stage, operation) => timedStage(
    stage,
    operation,
    SLOW_STAGE_THRESHOLD_MS,
    timings,
  );
  let stage = 'collector_start';
  let state = null;
  const activeEnv = withCollectionSignal(env);

  try {
    if (!activeEnv.DB) throw new Error('DB binding is missing');
    const config = configFromEnv(activeEnv);
    throwIfCollectionAborted(activeEnv, stage);

    stage = activeEnv.__shAuthState ? 'sh_auth' : 'd1_read_collector_state';
    state = await measure(stage, () => loadCollectorState(activeEnv));
    const previousRunAt = Number(state.lastRunAt || 0);
    const metadataRetry = Boolean(state.lastError);
    state.lastRunAt = observedAt;
    state.lastError = null;

    let snapshot;
    let queue;
    let initialPlan;
    const prepared = activeEnv.__shPreparedCollection;
    if (prepared) {
      stage = 'sh_channel_payload';
      const resolvePrepared = () => preparedCollectionPayload(
        prepared,
        state,
        config,
        previousRunAt,
        observedAt,
        metadataRetry,
      );
      ({ snapshot, queue, initialPlan } = timings
        ? await measure(stage, resolvePrepared)
        : resolvePrepared());
    } else {
      stage = 'sh_channel_request';
      const channel = await measure(stage, () => shJson(
        state,
        config,
        `/channels/alias/${encodeURIComponent(config.channelAlias)}`,
      ));

      stage = 'sh_channel_payload';
      ({ snapshot, queue, initialPlan } = await measure(stage, () => {
        validateChannelPayload(channel, config.channelAlias);
        extractIds(channel, state);

        const normalizedSnapshot = normalizeSnapshot(channel, state, config);
        const extractedQueue = extractQueue(channel, state.stationId);
        return {
          snapshot: normalizedSnapshot,
          queue: extractedQueue,
          initialPlan: buildCollectionPlan({
            queue: extractedQueue,
            previousRunAt,
            observedAt,
            metadataRefreshIntervalMs: config.metadataRefreshIntervalMs,
            metadataRetry,
          }),
        };
      }));
    }

    if (initialPlan.snapshot) {
      stage = 'd1_write_snapshot';
      await measure(stage, () => ingest(
        activeEnv,
        'snapshot',
        snapshot,
        observedAt,
        { returnDetails: true },
      ));
    }

    let queueResult = null;
    let metadataPlanned = false;
    if (initialPlan.queue) {
      stage = 'd1_write_queue';
      queueResult = await measure(stage, () => ingest(activeEnv, 'queue', queue, observedAt));
      metadataPlanned = initialPlan.metadataDue || queueResult?.structure_changed === true;
    }

    const factSnapshot = minuteFactSnapshot(snapshot);
    const factQueue = minuteFactQueue(queue);
    const presentation = readModelPresentation(snapshot);
    const factQueueReadModel = {
      station_id: factQueue?.station_id ?? state.stationId,
      queue_id: factQueue?.queue_id ?? null,
      start_time: factQueue?.start_time ?? null,
      is_paused: factQueue?.is_paused ?? null,
    };
    if (factQueue === null) factQueueReadModel.value = null;
    stage = 'd1_outbox_minute_fact';
    const minuteFactJob = await measure(stage, () => handoffMinuteFactJob(activeEnv, {
      observedAt,
      snapshot: factSnapshot,
      queue: factQueue,
    }, {
      enrichTrackMetadata: metadataPlanned,
      collectComments: false,
      readModelPresentationOnly: true,
      readModel: {
        channel: {
          channel_id: state.channelId,
          observed_at: observedAt,
          presentation,
        },
        queue: factQueueReadModel,
        collector: {
          collector_id: config.collectorId,
          last_run_at: observedAt,
          last_success_at: observedAt,
          last_error_present: false,
          updated_at: observedAt,
        },
      },
    }));

    throwIfCollectionAborted(activeEnv, 'd1_write_collector_state');
    stage = 'd1_write_collector_state';
    await measure(stage, () => saveCollectorStateAndClearFailure(activeEnv, state, {
      lastRunAt: observedAt,
      lastSuccessAt: Date.now(),
      lastError: null,
      tokenExpiresAt: state.tokenExpiresAt || jwtExpiryMs(state.authToken),
    }));
    if (timings) logCollectionTiming(source, observedAt, startedAt, timings, 'ok');

    return {
      ok: true,
      source,
      observed_at: observedAt,
      channel_alias: config.channelAlias,
      channel_id: state.channelId,
      station_id: state.stationId,
      queue_tracks: queue?.tracks?.length || 0,
      queue_inspected: Boolean(queueResult?.queue_inspected),
      queue_structure_changed: Boolean(queueResult?.structure_changed),
      queue_likes_changed: Boolean(queueResult?.likes_changed),
      queue_items_written: Number(queueResult?.queue_items_written || 0),
      like_observations_written: Number(queueResult?.like_observations_written || 0),
      metadata_saved: 0,
      metadata_deferred: Boolean(queue),
      metadata_delegated: Boolean(metadataPlanned),
      minute_fact_job_enqueued: Boolean(minuteFactJob?.enqueued),
      minute_fact_outbox_pending: Boolean(minuteFactJob?.outbox_pending),
      minute_fact_job_minute_at: minuteFactJob?.minute_at ?? null,
      heartbeat_written: false,
      token_expires_at: state.tokenExpiresAt || null,
    };
  } catch (error) {
    const failure = asCollectorFailure(error, stage, Date.now());
    if (state) {
      await saveCollectorState(activeEnv, state, {
        lastRunAt: observedAt,
        lastError: failure.message.slice(0, 2000),
        tokenExpiresAt: state.tokenExpiresAt || jwtExpiryMs(state.authToken),
      }).catch(() => {});
    }
    if (timings) logCollectionTiming(source, observedAt, startedAt, timings, 'error', stage);
    throw failure;
  }
}

