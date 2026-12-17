import { materializedResponseCadenceSeconds } from '../../packages/sh-shared/api-contract.mjs';
import { canonicalizeTrackRows } from '../../packages/sh-shared/canonical-track-rows.mjs';
import { saveMaterializedR2Response } from './pages-response-r2.js';
import {
  attachPlaybackReadModelTrackMetadata,
  loadPlaybackReadModelTrackMetadata,
} from './read-model-stationhead-metadata.js';
import {
  sanitizeQueueTrackMetadata,
  trackNeedsHydration,
} from './track-metadata-quality.js';

const TRACK_HISTORY_MODEL_KEY = 'track-history';
const TRACK_HISTORY_STATUS_KEY = 'track-history-status';
const STATUS_HEADERS = Object.freeze({ 'content-type': 'application/json; charset=utf-8' });

function safeQueue(value) {
  try {
    const parsed = JSON.parse(String(value || 'null'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function compactTrackHistoryStatus(status, now) {
  return {
    ok: true,
    ranking: Array.isArray(status?.ranking) ? status.ranking : [],
    ranking_summary: status?.ranking_summary && typeof status.ranking_summary === 'object'
      ? status.ranking_summary
      : {},
    ranking_scope: status?.ranking_scope || 'all-time-latest-counter',
    source_row_count: Number(status?.source_row_count || 0),
    excluded_play_count_dates: Array.isArray(status?.excluded_play_count_dates)
      ? status.excluded_play_count_dates
      : [],
    generated_at: Number(status?.generated_at || 0) || now,
  };
}

async function publishTrackHistoryStatus(env, status) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (typeof r2?.put !== 'function') return 0;
  const now = Date.now();
  const payload = compactTrackHistoryStatus(status, now);
  const body = JSON.stringify(payload);
  const cadenceSeconds = materializedResponseCadenceSeconds(TRACK_HISTORY_MODEL_KEY);
  try {
    await saveMaterializedR2Response(
      r2,
      TRACK_HISTORY_STATUS_KEY,
      body,
      200,
      STATUS_HEADERS,
      now,
      cadenceSeconds,
    );
    return 1;
  } catch (error) {
    console.warn(JSON.stringify({
      event: 'track_history_status_metadata_republish_failed',
      error: String(error?.message || error || '').slice(0, 500),
    }));
    return 0;
  }
}

// A row that already carries its canonical identity and complete
// presentation can only change through canonicalizeTrackRows when the
// canonical dictionary itself changed. That change arrives as a metadata
// save event (fullCanonicalize); without one, re-probing the canonical
// view for every queue/ranking row on every committed-enrichment job is
// pure D1 read waste. Rows that are incomplete or lack track_id still
// take the full repair path below, so sparse persisted queues and
// rankings are repaired exactly as before.
function rowCompleteCanonical(row) {
  const trackId = Number(row?.track_id);
  return Number.isSafeInteger(trackId) && trackId > 0 && !trackNeedsHydration(row);
}

// Without a metadata-save event, complete rows cannot change (see above),
// so canonicalize only the incomplete subset of a mixed queue/ranking and
// merge it back by index instead of probing the canonical tables for
// every row. canonicalizeTrackRows is a row-independent map.
async function canonicalizeIncompleteSubset(db, rows, options) {
  const indexes = [];
  const subset = [];
  rows.forEach((row, index) => {
    if (!rowCompleteCanonical(row)) {
      indexes.push(index);
      subset.push(row);
    }
  });
  if (!subset.length) return rows;
  const resolved = await canonicalizeTrackRows(db, subset, options);
  if (resolved === subset) return rows;
  const next = [...rows];
  indexes.forEach((index, position) => { next[index] = resolved[position]; });
  return next;
}

async function repairTrackHistoryStatusRanking(env, db, fullCanonicalize = true) {
  let row;
  try {
    const statement = db.prepare(`SELECT payload_json
      FROM sh_pages_payload_read_model
      WHERE model_key='track-history-status'
      LIMIT 1`);
    if (typeof statement?.first !== 'function') return 0;
    row = await statement.first();
  } catch (error) {
    if (/no such table|no such column/i.test(String(error?.message || error))) return 0;
    throw error;
  }
  const status = safeQueue(row?.payload_json);
  if (!status || !Array.isArray(status.ranking) || !status.ranking.length) return 0;
  if (!fullCanonicalize && status.ranking.every(rowCompleteCanonical)) {
    await publishTrackHistoryStatus(env, status);
    return 0;
  }
  const canonicalRanking = fullCanonicalize
    ? await canonicalizeTrackRows(db, status.ranking)
    : await canonicalizeIncompleteSubset(db, status.ranking);
  const changed = canonicalRanking !== status.ranking;
  const nextStatus = changed ? { ...status, ranking: canonicalRanking } : status;
  if (changed) {
    await db.prepare(`UPDATE sh_pages_payload_read_model
      SET payload_json=?
      WHERE model_key='track-history-status'`)
      .bind(JSON.stringify(nextStatus)).run();
  }
  await publishTrackHistoryStatus(env, nextStatus);
  return changed ? 1 : 0;
}

export async function repairPlaybackReadModels(env, options = {}) {
  const db = env?.MINUTE_DB;
  if (!db) return { repaired: 0, skipped: true, reason: 'db-binding-missing' };
  // Direct callers keep the historical full repair. The committed-metadata
  // pipeline passes fullCanonicalize only when its enrichment stage
  // actually saved metadata (the event that can change canonical rows);
  // otherwise only incomplete/identity-less rows are repaired.
  const fullCanonicalize = options?.fullCanonicalize !== false;
  const current = await db.prepare(`SELECT channel_id,queue_json
    FROM sh_queue_read_model_current WHERE queue_json IS NOT NULL`).all();
  let repaired = 0;
  for (const row of current.results || []) {
    const originalQueue = safeQueue(row.queue_json);
    const queue = sanitizeQueueTrackMetadata(originalQueue);
    if (!queue?.tracks?.length) continue;
    if (!fullCanonicalize
        && queue === originalQueue
        && queue.tracks.every(rowCompleteCanonical)) continue;

    const metadataRows = await loadPlaybackReadModelTrackMetadata(env, queue.tracks);
    const hydrated = metadataRows.length
      ? attachPlaybackReadModelTrackMetadata(queue, metadataRows)
      : queue;
    const canonicalSeeds = metadataRows.filter((metadata) => (
      Number.isSafeInteger(Number(metadata?.track_id))
      && Number(metadata.track_id) > 0
      && !trackNeedsHydration(metadata)
    ));
    const canonicalTracks = fullCanonicalize
      ? await canonicalizeTrackRows(db, hydrated.tracks, { seedRows: canonicalSeeds })
      : await canonicalizeIncompleteSubset(
        db,
        hydrated.tracks,
        { seedRows: canonicalSeeds },
      );
    const canonicalQueue = canonicalTracks === hydrated.tracks
      ? hydrated
      : { ...hydrated, tracks: canonicalTracks };
    if (canonicalQueue === originalQueue) continue;

    await db.prepare(`UPDATE sh_queue_read_model_current SET queue_json=? WHERE channel_id=?`)
      .bind(JSON.stringify(canonicalQueue), row.channel_id).run();
    repaired += 1;
  }
  await repairTrackHistoryStatusRanking(env, db, fullCanonicalize);
  return { repaired, skipped: false };
}
