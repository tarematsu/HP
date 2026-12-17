import { FACT_QUALITY_FLAGS, minuteBucket, minuteFactStatement, qualityScore, queueRevisionItemStatement, reportedStreamCount, scheduleQueueTracks, findScheduledPosition, timestampMs, batchRun, ensureMinuteFactCollectorCode } from './minute-facts-normalize.js';
import { queueStructuralHash, queueStructurePayload, resetQueueStructureCacheForTests } from './minute-facts-queue-cache.js';
import { minuteFactStatements } from './minute-facts-statement-plan.js';
import { resolveHost, resolveLiveSession, resolveTrack } from './minute-facts-legacy-resolve.js';

export {
  FACT_QUALITY_FLAGS,
  minuteBucket,
  minuteFactStatement,
  minuteFactStatements,
  qualityScore,
  queueRevisionItemStatement,
  queueStructuralHash,
  queueStructurePayload,
  resetQueueStructureCacheForTests,
  reportedStreamCount,
  scheduleQueueTracks,
  findScheduledPosition,
  timestampMs,
  batchRun,
  resolveHost,
  resolveLiveSession,
  resolveTrack,
};

export const MINUTE_FACT_SOURCES = Object.freeze({
  1: 'live_collector',
  2: 'live_reconstructed',
  3: 'legacy_normalized',
  4: 'legacy_raw',
});
export const MINUTE_FACT_SOURCE_CODES = Object.freeze(
  Object.fromEntries(Object.entries(MINUTE_FACT_SOURCES).map(([code, name]) => [name, Number(code)])),
);

export const TRACK_DETECTION_METHODS = Object.freeze({
  0: 'unknown',
  1: 'queue_inferred',
  2: 'queue_reconstructed',
});
export const TRACK_DETECTION_METHOD_CODES = Object.freeze(
  Object.fromEntries(Object.entries(TRACK_DETECTION_METHODS).map(([code, name]) => [name, Number(code)])),
);

export async function upsertMinuteFact(db, fact) {
  const collectorCode = fact.collector_code == null
    ? await ensureMinuteFactCollectorCode(db, fact.collector_id)
    : fact.collector_code;
  return db.batch(minuteFactStatements(db, { ...fact, collector_code: collectorCode }));
}

