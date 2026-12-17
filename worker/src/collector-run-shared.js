import { buildCollectionPlan } from './collector-plan.js';

const RAW_D1_STATEMENT = Symbol('collector-raw-d1-statement');

export function signalFrom(value) {
  if (value && typeof value.aborted === 'boolean') return value;
  return value?.__COLLECTION_ABORT_SIGNAL || null;
}

export function collectionAbortError(signal, stage) {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error(`Collection aborted during ${stage}`);
  error.name = 'AbortError';
  error.code = 'COLLECTION_ABORTED';
  return error;
}

export function throwIfCollectionAborted(value, stage = 'collection') {
  const signal = signalFrom(value);
  if (signal?.aborted) throw collectionAbortError(signal, stage);
}

export function wrapD1Statement(statement, signal, stage) {
  return new Proxy(statement, {
    get(target, property) {
      if (property === RAW_D1_STATEMENT) return target;
      if (property === 'bind') {
        return (...args) => wrapD1Statement(target.bind(...args), signal, stage);
      }
      const value = Reflect.get(target, property, target);
      if (typeof value !== 'function') return value;
      if (!['first', 'run', 'all', 'raw'].includes(String(property))) return value.bind(target);
      return async (...args) => {
        throwIfCollectionAborted(signal, stage);
        const result = await value.apply(target, args);
        throwIfCollectionAborted(signal, stage);
        return result;
      };
    },
  });
}

export function withAbortableD1(db, signal, stage = 'd1') {
  if (!db || !signal) return db;
  return new Proxy(db, {
    get(target, property) {
      if (property === 'prepare') {
        return (sql) => {
          throwIfCollectionAborted(signal, stage);
          return wrapD1Statement(target.prepare(sql), signal, stage);
        };
      }
      if (property === 'batch') {
        return async (statements) => {
          throwIfCollectionAborted(signal, stage);
          const result = await target.batch(
            (statements || []).map((statement) => statement?.[RAW_D1_STATEMENT] || statement),
          );
          throwIfCollectionAborted(signal, stage);
          return result;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

export function withCollectionSignal(env, signal = signalFrom(env)) {
  if (!signal) return env;
  const db = withAbortableD1(env?.DB, signal, 'stationhead-buddies');

  const activeEnv = Object.create(env || null);
  Object.defineProperties(activeEnv, {
    __COLLECTION_ABORT_SIGNAL: {
      value: signal,
      enumerable: false,
    },
    DB: {
      value: db,
      enumerable: false,
    },
  });
  return activeEnv;
}

export function preparedCollectionPayload(
  prepared,
  state,
  config,
  previousRunAt,
  observedAt,
  metadataRetry,
  planKey = 'initialPlan',
) {
  const snapshot = prepared?.snapshot;
  const queue = prepared?.queue ?? null;
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new Error('prepared collection snapshot is missing');
  }
  if (queue !== null && (typeof queue !== 'object' || Array.isArray(queue))) {
    throw new Error('prepared collection queue is invalid');
  }
  state.channelId = snapshot.channel_id;
  state.stationId = snapshot.station_id;
  return {
    snapshot,
    queue,
    [planKey]: buildCollectionPlan({
      queue,
      previousRunAt,
      observedAt,
      metadataRefreshIntervalMs: config.metadataRefreshIntervalMs,
      metadataRetry,
    }),
  };
}

