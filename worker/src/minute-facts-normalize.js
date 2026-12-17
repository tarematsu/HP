import {
  MINUTE_MS,
  text,
  finiteNumber as num,
  integerOrNull as integer,
  booleanCode as bool,
} from './shared-utils.js';
export { integer, bool };
export function reportedStreamCount(value) {
  const parsed = integer(value);
  return parsed != null && parsed >= 0 ? parsed : null;
}


export function minuteBucket(timestamp) {
  return Math.floor(Number(timestamp) / MINUTE_MS) * MINUTE_MS;
}

export function timestampMs(value) {
  const parsed = num(value);
  if (parsed == null) return null;
  return Math.abs(parsed) < 100_000_000_000 ? Math.trunc(parsed * 1000) : Math.trunc(parsed);
}

export function normalizedHandle(value) {
  return text(value)?.toLowerCase() || null;
}

export function normalizedIsrc(value) {
  return text(value)?.toUpperCase() || null;
}

export function normalizedLegacyTrack(title, artist) {
  const titleKey = text(title)?.toLowerCase() || '';
  const artistKey = text(artist)?.toLowerCase() || '';
  return titleKey || artistKey ? `${titleKey}\u001f${artistKey}` : null;
}

export function uniqueAliases(aliases) {
  const seen = new Set();
  return aliases.filter((alias) => {
    if (!alias?.type || !alias?.value) return false;
    const key = `${alias.type}:${alias.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function sha256(value) {
  const input = new TextEncoder().encode(value);
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', input);
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  let hash = 2166136261;
  for (const byte of input) hash = Math.imul(hash ^ byte, 16777619);
  return `fnv1a:${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function queueStructurePayload(queue) {
  return {
    queue_id: integer(queue?.queue_id),
    start_time: timestampMs(queue?.start_time),
    tracks: (Array.isArray(queue?.tracks) ? queue.tracks : [])
      .map((track, fallbackPosition) => ({
        position: integer(track?.position) ?? fallbackPosition,
        queue_track_id: integer(track?.queue_track_id),
        stationhead_track_id: integer(track?.stationhead_track_id),
        isrc: normalizedIsrc(track?.isrc),
        spotify_id: text(track?.spotify_id),
        deezer_id: text(track?.deezer_id),
        duration_ms: integer(track?.duration_ms),
      }))
      .sort((left, right) => left.position - right.position),
  };
}

export async function queueStructuralHash(queue, payload = null) {
  return sha256(JSON.stringify(payload ?? queueStructurePayload(queue)));
}

export async function batchRun(db, statements, chunkSize = 35) {
  for (let index = 0; index < statements.length; index += chunkSize) {
    await db.batch(statements.slice(index, index + chunkSize));
  }
}

export function scheduleQueueTracks(tracks) {
  let offset = 0;
  let scheduleValid = true;
  return tracks.map((track) => {
    const duration = integer(track.duration_ms);
    const validItem = scheduleValid && duration != null && duration > 0;
    const scheduled = { ...track, playbackOffset: scheduleValid ? offset : null, scheduleValid: validItem };
    if (validItem) offset += duration;
    else scheduleValid = false;
    return scheduled;
  });
}

export function queueRevisionItemStatement(db, revisionId, track, biteCount, { updateBite = false } = {}) {
  // revisionId may be a { sql, bindings } expression (atomic complete insert
  // referencing the row inserted earlier in the same batch by unique key).
  const revisionExpression = revisionId && typeof revisionId === 'object' ? revisionId.sql : '?';
  const revisionBindings = revisionId && typeof revisionId === 'object'
    ? revisionId.bindings
    : [revisionId];
  return db.prepare(`INSERT INTO sh_queue_revision_items(
      revision_id,position,track_id,queue_track_id,stationhead_track_id,isrc,spotify_id,
      deezer_id,duration_ms,playback_offset_ms,schedule_valid,bite_count
    ) VALUES(${revisionExpression},?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(revision_id,position) DO UPDATE SET
      track_id=excluded.track_id,queue_track_id=excluded.queue_track_id,
      stationhead_track_id=excluded.stationhead_track_id,isrc=excluded.isrc,
      spotify_id=excluded.spotify_id,deezer_id=excluded.deezer_id,
      duration_ms=excluded.duration_ms,playback_offset_ms=excluded.playback_offset_ms,
      schedule_valid=excluded.schedule_valid${updateBite ? ',bite_count=excluded.bite_count' : ''}
    WHERE track_id IS NOT excluded.track_id
      OR queue_track_id IS NOT excluded.queue_track_id
      OR stationhead_track_id IS NOT excluded.stationhead_track_id
      OR isrc IS NOT excluded.isrc
      OR spotify_id IS NOT excluded.spotify_id
      OR deezer_id IS NOT excluded.deezer_id
      OR duration_ms IS NOT excluded.duration_ms
      OR playback_offset_ms IS NOT excluded.playback_offset_ms
      OR schedule_valid IS NOT excluded.schedule_valid${updateBite ? '\n      OR bite_count IS NOT excluded.bite_count' : ''}`).bind(
    ...revisionBindings, track.position, track.trackId, track.queue_track_id, track.stationhead_track_id,
    track.isrc, track.spotify_id, track.deezer_id, track.duration_ms,
    track.playbackOffset, track.scheduleValid ? 1 : 0, biteCount,
  );
}

export function findScheduledPosition(items, elapsedMs) {
  const match = (items || []).find((item) => Number(item.schedule_valid) === 1
    && elapsedMs >= Number(item.playback_offset_ms)
    && elapsedMs < Number(item.playback_offset_ms) + Number(item.duration_ms));
  return match?.position == null ? null : Number(match.position);
}

export const FACT_QUALITY_FLAGS = Object.freeze({
  QUEUE_MISSING: 2,
  TRACK_UNKNOWN: 8,
  TRACK_INFERRED: 16,
  COMMENTS_DEGRADED: 32,
  STREAM_REJECTED: 64,
  DELAYED_PAYLOAD: 128,
  OFFLINE: 256,
  PAUSED: 512,
  LEGACY_QUALITY_REDUCED: 1024,
});

export function qualityScore(flags) {
  let score = 1;
  if (flags & FACT_QUALITY_FLAGS.QUEUE_MISSING) score -= 0.2;
  if (flags & FACT_QUALITY_FLAGS.TRACK_UNKNOWN) score -= 0.3;
  if (flags & FACT_QUALITY_FLAGS.COMMENTS_DEGRADED) score -= 0.1;
  if (flags & FACT_QUALITY_FLAGS.STREAM_REJECTED) score -= 0.1;
  if (flags & FACT_QUALITY_FLAGS.DELAYED_PAYLOAD) score -= 0.1;
  return Math.max(0, Number(score.toFixed(2)));
}

export function scoreCode(value, fallback = null) {
  const parsed = num(value);
  if (parsed == null) return fallback;
  return Math.max(0, Math.min(100, Math.round(parsed * 100)));
}

export const MINUTE_FACT_COLLECTOR_CODES = Object.freeze({
  'cloudflare-worker': 1,
  'cloudflare-worker:rebuild': 2,
  'legacy-migration': 3,
});

export function minuteFactCollectorCode(value) {
  return MINUTE_FACT_COLLECTOR_CODES[text(value)] ?? 0;
}

export async function ensureMinuteFactCollectorCode(db, value) {
  const collectorId = text(value) || 'cloudflare-worker';
  const knownCode = minuteFactCollectorCode(collectorId);
  if (knownCode) return knownCode;
  await db.prepare(`INSERT OR IGNORE INTO sh_minute_fact_collectors(collector_id)
    VALUES(?)`).bind(collectorId).run();
  const row = await db.prepare(`SELECT collector_code FROM sh_minute_fact_collectors
    WHERE collector_id=? LIMIT 1`).bind(collectorId).first();
  return integer(row?.collector_code) || 0;
}

const WINNER_CONDITION = `
  ? > f.source_priority
  OR (? = f.source_priority AND ? > f.quality_score_code)
  OR (? = f.source_priority AND ? = f.quality_score_code AND ? >= f.observed_at)`;

function contextPresent(fact) {
  return fact.queue_revision_id != null
    || Number(fact.queue_available || 0) !== 0
    || fact.queue_position != null
    || fact.broadcast_session_id == null;
}

function compactScoreCode(fact) {
  return integer(fact.quality_score_code) ?? scoreCode(fact.quality_score, 100);
}

export function minuteFactContextDeleteStatement(db, fact) {
  return db.prepare(`DELETE FROM sh_minute_fact_context_v2
    WHERE fact_id=(
      SELECT f.id FROM sh_minute_facts f
      WHERE f.channel_id=? AND f.minute_at=?
        AND (${WINNER_CONDITION})
    )
    AND ?=0`).bind(
    fact.channel_id,
    fact.minute_at,
    fact.source_priority,
    fact.source_priority,
    compactScoreCode(fact),
    fact.source_priority,
    compactScoreCode(fact),
    fact.observed_at,
    contextPresent(fact) ? 1 : 0,
  );
}

export { text };
