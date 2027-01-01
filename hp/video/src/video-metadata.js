import { refreshFeedSnapshot } from './feed-snapshot.js';

const MAX_ITEMS = 200;
const MAX_GROUP_KEY_LENGTH = 200;
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;

function optionalInteger(value, min, max) {
  if (value == null) return null;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) return undefined;
  return number;
}

function normalizeItem(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const url = typeof value.url === 'string' ? value.url.trim() : '';
  if (!url || url.length > 4096) return null;
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'https:' || parsedUrl.hostname !== 'video.twimg.com'
        || parsedUrl.username || parsedUrl.password || parsedUrl.port) return null;
  } catch {
    return null;
  }

  const width = optionalInteger(value.width, 1, 16384);
  const height = optionalInteger(value.height, 1, 16384);
  const durationMs = optionalInteger(value.durationMs, 1, 86400000);
  const sizeBytes = optionalInteger(value.sizeBytes, 1, 1099511627776);
  const bitrateBps = optionalInteger(value.bitrateBps, 1, 1000000000);
  if ([width, height, durationMs, sizeBytes, bitrateBps].includes(undefined)) return null;

  const sha = value.contentSha256 == null ? null : String(value.contentSha256).toLowerCase();
  if (sha != null && !SHA256_PATTERN.test(sha)) return null;
  const group = value.variantGroupKey == null ? null : String(value.variantGroupKey).trim();
  if (group != null && (group.length < 8 || group.length > MAX_GROUP_KEY_LENGTH)) return null;
  const sourceAccount = value.sourceAccount == null ? null : String(value.sourceAccount).trim();
  if (sourceAccount != null && !/^[a-z0-9_]{1,15}$/i.test(sourceAccount)) return null;
  const state = value.analysisState === 'complete' ? 'complete'
    : value.analysisState === 'failed' ? 'failed' : 'pending';
  const classification = state === 'complete' && value.classification === 'anime' ? 'anime'
    : state === 'complete' && value.classification === 'other' ? 'other' : null;
  if (state === 'complete' && !classification) return null;
  return {
    url, width, height, durationMs, sizeBytes, bitrateBps,
    contentSha256: sha, variantGroupKey: group, classification,
    analysisState: state,
    nativeProbeComplete: value.nativeProbeComplete === true,
    analysisVersion: typeof value.analysisVersion === 'string'
      ? value.analysisVersion.slice(0, 80) : null,
    sourceAccount
  };
}

export function normalizeVideoMetadataPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || !Array.isArray(body.items) || body.items.length > MAX_ITEMS) return null;
  const items = [];
  const seen = new Set();
  for (const raw of body.items) {
    const item = normalizeItem(raw);
    if (!item || seen.has(item.url)) return null;
    seen.add(item.url);
    items.push(item);
  }
  return items;
}

export async function persistVideoMetadata(db, items, updatedAt = new Date().toISOString()) {
  if (!items.length) return 0;
  const payload = JSON.stringify(items);
  const result = await db.prepare(
    `WITH incoming AS (
       SELECT json_extract(value, '$.url') AS mediaUrl,
              json_extract(value, '$.width') AS width,
              json_extract(value, '$.height') AS height,
              json_extract(value, '$.durationMs') AS durationMs,
              json_extract(value, '$.sizeBytes') AS sizeBytes,
              json_extract(value, '$.bitrateBps') AS bitrateBps,
              json_extract(value, '$.contentSha256') AS contentSha256,
              json_extract(value, '$.variantGroupKey') AS variantGroupKey,
              json_extract(value, '$.classification') AS classification,
              json_extract(value, '$.analysisState') AS analysisState,
              json_extract(value, '$.nativeProbeComplete') AS nativeProbeComplete,
              json_extract(value, '$.analysisVersion') AS analysisVersion,
              json_extract(value, '$.sourceAccount') AS sourceAccount
         FROM json_each(?)
     )
     INSERT INTO video_metadata (
       video_id, width, height, duration_ms, size_bytes, bitrate_bps,
       content_sha256, variant_group_key, classification, analysis_state,
       analysis_version, analyzed_at, native_probe_at, updated_at, source_account
     )
     SELECT video.id, incoming.width, incoming.height, incoming.durationMs,
            incoming.sizeBytes, incoming.bitrateBps, incoming.contentSha256,
            incoming.variantGroupKey, incoming.classification, incoming.analysisState,
            incoming.analysisVersion,
            CASE WHEN incoming.analysisState = 'complete' THEN ? ELSE NULL END,
            CASE WHEN incoming.nativeProbeComplete THEN ? ELSE NULL END, ?, incoming.sourceAccount
       FROM incoming
       INNER JOIN videos AS video ON video.media_url = incoming.mediaUrl
      WHERE 1
     ON CONFLICT(video_id) DO UPDATE SET
       width = COALESCE(excluded.width, video_metadata.width),
       height = COALESCE(excluded.height, video_metadata.height),
       duration_ms = COALESCE(excluded.duration_ms, video_metadata.duration_ms),
       size_bytes = COALESCE(excluded.size_bytes, video_metadata.size_bytes),
       bitrate_bps = COALESCE(excluded.bitrate_bps, video_metadata.bitrate_bps),
       content_sha256 = COALESCE(excluded.content_sha256, video_metadata.content_sha256),
       variant_group_key = COALESCE(excluded.variant_group_key, video_metadata.variant_group_key),
       classification = COALESCE(excluded.classification, video_metadata.classification),
       analysis_state = CASE
         WHEN excluded.analysis_state = 'complete' THEN 'complete'
         WHEN video_metadata.analysis_state = 'complete' THEN 'complete'
         ELSE excluded.analysis_state END,
       analysis_version = COALESCE(excluded.analysis_version, video_metadata.analysis_version),
       source_account = COALESCE(excluded.source_account, video_metadata.source_account),
       analyzed_at = COALESCE(excluded.analyzed_at, video_metadata.analyzed_at),
       native_probe_at = COALESCE(excluded.native_probe_at, video_metadata.native_probe_at),
       updated_at = excluded.updated_at
     RETURNING video_id`
  ).bind(payload, updatedAt, updatedAt, updatedAt).all();
  return (result?.results || []).length;
}

export async function handleVideoMetadataImport(request, env) {
  if (request.method !== 'POST') {
    return Response.json({ ok: false, error: 'Method not allowed' }, {
      status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' }
    });
  }
  const length = Number(request.headers.get('content-length') || 0);
  if (length > 256 * 1024) {
    return Response.json({ ok: false, error: 'Payload too large' }, { status: 413 });
  }
  let body;
  try { body = await request.json(); } catch {
    return Response.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });
  }
  const items = normalizeVideoMetadataPayload(body);
  if (!items || items.length === 0) {
    return Response.json({ ok: false, error: 'Invalid metadata payload' }, { status: 400 });
  }
  try {
    const updated = await persistVideoMetadata(env.DB, items);
    await env.DB.prepare(
      `DELETE FROM video_metadata_probe_queue
        WHERE media_url IN (
          SELECT json_extract(value, '$.url') FROM json_each(?)
        )`
    ).bind(JSON.stringify(items)).run();
    await refreshFeedSnapshot(env);
    return Response.json({ ok: true, received: items.length, updated }, {
      headers: { 'Cache-Control': 'no-store' }
    });
  } catch (error) {
    console.error('video-metadata-import-failed', {
      error: String(error?.message || error).slice(0, 200)
    });
    return Response.json({ ok: false, error: 'Metadata persistence failed', retryable: true }, {
      status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' }
    });
  }
}

export async function persistPendingVideoMetadata(db, items, updatedAt = new Date().toISOString()) {
  if (!items.length) return 0;
  const result = await db.prepare(
    `WITH incoming AS (
       SELECT json_extract(value, '$.url') AS mediaUrl,
              json_extract(value, '$.width') AS width,
              json_extract(value, '$.height') AS height,
              json_extract(value, '$.durationMs') AS durationMs,
              json_extract(value, '$.sizeBytes') AS sizeBytes,
              json_extract(value, '$.bitrateBps') AS bitrateBps,
              json_extract(value, '$.contentSha256') AS contentSha256,
              json_extract(value, '$.variantGroupKey') AS variantGroupKey,
              json_extract(value, '$.classification') AS classification,
              json_extract(value, '$.analysisState') AS analysisState,
              json_extract(value, '$.analysisVersion') AS analysisVersion,
              json_extract(value, '$.sourceAccount') AS sourceAccount
         FROM json_each(?)
     )
     INSERT INTO video_metadata_pending (
       media_url, width, height, duration_ms, size_bytes, bitrate_bps,
       content_sha256, variant_group_key, classification, analysis_state,
       analysis_version, analyzed_at, updated_at, source_account
     )
     SELECT mediaUrl, width, height, durationMs, sizeBytes, bitrateBps,
            contentSha256, variantGroupKey, classification, analysisState,
            analysisVersion,
            CASE WHEN analysisState = 'complete' THEN ? ELSE NULL END, ?, sourceAccount
       FROM incoming
      WHERE 1
     ON CONFLICT(media_url) DO UPDATE SET
       width = COALESCE(excluded.width, video_metadata_pending.width),
       height = COALESCE(excluded.height, video_metadata_pending.height),
       duration_ms = COALESCE(excluded.duration_ms, video_metadata_pending.duration_ms),
       size_bytes = COALESCE(excluded.size_bytes, video_metadata_pending.size_bytes),
       bitrate_bps = COALESCE(excluded.bitrate_bps, video_metadata_pending.bitrate_bps),
       content_sha256 = COALESCE(excluded.content_sha256, video_metadata_pending.content_sha256),
       variant_group_key = COALESCE(excluded.variant_group_key, video_metadata_pending.variant_group_key),
       classification = COALESCE(excluded.classification, video_metadata_pending.classification),
       analysis_state = CASE WHEN excluded.analysis_state = 'complete'
         THEN 'complete' ELSE video_metadata_pending.analysis_state END,
       analysis_version = COALESCE(excluded.analysis_version, video_metadata_pending.analysis_version),
       source_account = COALESCE(excluded.source_account, video_metadata_pending.source_account),
       analyzed_at = COALESCE(excluded.analyzed_at, video_metadata_pending.analyzed_at),
       updated_at = excluded.updated_at
     WHERE video_metadata_pending.width IS NOT COALESCE(excluded.width, video_metadata_pending.width)
        OR video_metadata_pending.height IS NOT COALESCE(excluded.height, video_metadata_pending.height)
        OR video_metadata_pending.duration_ms IS NOT COALESCE(excluded.duration_ms, video_metadata_pending.duration_ms)
        OR video_metadata_pending.size_bytes IS NOT COALESCE(excluded.size_bytes, video_metadata_pending.size_bytes)
        OR video_metadata_pending.bitrate_bps IS NOT COALESCE(excluded.bitrate_bps, video_metadata_pending.bitrate_bps)
        OR video_metadata_pending.content_sha256 IS NOT COALESCE(excluded.content_sha256, video_metadata_pending.content_sha256)
        OR video_metadata_pending.variant_group_key IS NOT COALESCE(excluded.variant_group_key, video_metadata_pending.variant_group_key)
        OR video_metadata_pending.classification IS NOT COALESCE(excluded.classification, video_metadata_pending.classification)
        OR (excluded.analysis_state = 'complete' AND video_metadata_pending.analysis_state IS NOT 'complete')
        OR video_metadata_pending.analysis_version IS NOT COALESCE(excluded.analysis_version, video_metadata_pending.analysis_version)
        OR video_metadata_pending.source_account IS NOT COALESCE(excluded.source_account, video_metadata_pending.source_account)
        OR video_metadata_pending.analyzed_at IS NOT COALESCE(excluded.analyzed_at, video_metadata_pending.analyzed_at)
     RETURNING media_url`
  ).bind(JSON.stringify(items), updatedAt, updatedAt).all();
  return (result?.results || []).length;
}

export async function applyPendingVideoMetadata(db, urls) {
  if (!Array.isArray(urls) || !urls.length) return 0;
  const payload = JSON.stringify(urls);
  const insert = db.prepare(
    `INSERT INTO video_metadata (
       video_id, width, height, duration_ms, size_bytes, bitrate_bps,
       content_sha256, variant_group_key, classification, analysis_state,
       analysis_version, analyzed_at, updated_at, source_account
     )
     SELECT video.id, pending.width, pending.height, pending.duration_ms,
            pending.size_bytes, pending.bitrate_bps, pending.content_sha256,
            pending.variant_group_key, pending.classification, pending.analysis_state,
            pending.analysis_version, pending.analyzed_at, pending.updated_at, pending.source_account
       FROM video_metadata_pending AS pending
       INNER JOIN videos AS video ON video.media_url = pending.media_url
      WHERE pending.media_url IN (SELECT value FROM json_each(?))
     ON CONFLICT(video_id) DO UPDATE SET
       width = COALESCE(excluded.width, video_metadata.width),
       height = COALESCE(excluded.height, video_metadata.height),
       duration_ms = COALESCE(excluded.duration_ms, video_metadata.duration_ms),
       size_bytes = COALESCE(excluded.size_bytes, video_metadata.size_bytes),
       bitrate_bps = COALESCE(excluded.bitrate_bps, video_metadata.bitrate_bps),
       content_sha256 = COALESCE(excluded.content_sha256, video_metadata.content_sha256),
       variant_group_key = COALESCE(excluded.variant_group_key, video_metadata.variant_group_key),
       classification = COALESCE(excluded.classification, video_metadata.classification),
       analysis_state = CASE WHEN excluded.analysis_state = 'complete'
         THEN 'complete' WHEN video_metadata.analysis_state = 'complete'
         THEN 'complete' ELSE excluded.analysis_state END,
       analysis_version = COALESCE(excluded.analysis_version, video_metadata.analysis_version),
       source_account = COALESCE(excluded.source_account, video_metadata.source_account),
       analyzed_at = COALESCE(excluded.analyzed_at, video_metadata.analyzed_at),
       updated_at = excluded.updated_at
     RETURNING video_id`
  ).bind(payload);
  const remove = db.prepare(
    `DELETE FROM video_metadata_pending
      WHERE media_url IN (
        SELECT video.media_url FROM videos AS video
         WHERE video.media_url IN (SELECT value FROM json_each(?))
      )`
  ).bind(payload);
  const results = await db.batch([insert, remove]);
  return (results?.[0]?.results || []).length;
}


const NATIVE_PROBE_TASK_LIMIT = 60;
// After the backfill drains, the candidate scan still walks active videos
// (thousands of rows read) to insert nothing. The liveness caller runs
// hourly, so a sub-hour in-isolate backoff never actually skipped a
// scan, and isolate recycling forgot it anyway. Persist the empty-scan
// marker in d1_maintenance_state (one row, read together with the queue
// count) and back off for six hours; new videos only wait for the
// metadata probe, never for playback.
const PROBE_ENQUEUE_EMPTY_BACKOFF_MS = 6 * 60 * 60_000;
// The candidate scan is additionally bounded by a persisted id cursor:
// each scan only walks videos past probe_cursor_id, so once the
// backfill drains an hourly run reads just the newly added tail
// instead of re-walking every active video to reach the few
// candidates (or none). A full rescan from id 0 once a day still
// picks up rows that become candidates again behind the cursor
// (native-probe retries after seven days, status flips back to
// active, metadata rows removed).
const PROBE_FULL_SCAN_INTERVAL_MS = 24 * 60 * 60_000;
const LAST_EMPTY_PROBE_SCAN_BY_DB = new WeakMap();

export function buildAnimeProbeEnqueueSql({ returning = true } = {}) {
  return `INSERT OR IGNORE INTO video_metadata_probe_queue (
       video_id, media_url, queued_at, attempt_count
     )
     SELECT video.id, video.media_url, ?, 0
       FROM video_metadata AS metadata INDEXED BY idx_video_metadata_classification
       CROSS JOIN videos AS video ON video.id = metadata.video_id
      WHERE metadata.classification = 'anime'
        AND metadata.analysis_state = 'complete'
        AND video.status = 'active'
        AND video.media_url LIKE 'https://video.twimg.com/%'
        AND metadata.duration_ms IS NULL
        AND (metadata.native_probe_at IS NULL
          OR julianday('now') - julianday(metadata.native_probe_at) >= 7)
        AND NOT EXISTS (
          SELECT 1 FROM video_metadata_probe_queue AS queued
           WHERE queued.video_id = video.id
        )
      ORDER BY metadata.video_id
      LIMIT ?${returning ? '\n     RETURNING video_id' : ''}`;
}

export function buildGeneralProbeEnqueueSql({ cursorAvailable = true } = {}) {
  return `INSERT OR IGNORE INTO video_metadata_probe_queue (
       video_id, media_url, queued_at, attempt_count
     )
     SELECT video.id, video.media_url, ?, 0
       FROM videos AS video
       LEFT JOIN video_metadata AS metadata ON metadata.video_id = video.id
      WHERE video.status = 'active'
        ${cursorAvailable ? 'AND video.id > ?' : ''}
        AND video.media_url LIKE 'https://video.twimg.com/%'
        AND (metadata.video_id IS NULL
          OR metadata.width IS NULL
          OR metadata.height IS NULL
          OR metadata.size_bytes IS NULL
          OR metadata.duration_ms IS NULL)
        AND metadata.source_account IS NULL
        AND (metadata.video_id IS NULL OR metadata.native_probe_at IS NULL
          OR julianday('now') - julianday(metadata.native_probe_at) >= 7)
        AND NOT EXISTS (
          SELECT 1 FROM video_metadata_probe_queue AS queued
           WHERE queued.video_id = video.id
        )
      ORDER BY video.id
      LIMIT ?${cursorAvailable ? '\n     RETURNING video_id' : ''}`;
}

async function persistEmptyProbeScanMarker(db, atMs) {
  await db.prepare(
    'UPDATE d1_maintenance_state SET probe_empty_scan_at = ? WHERE id = 1'
  ).bind(atMs).run().catch(() => {});
}

function nonNegativeInteger(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : 0;
}

export async function enqueueVideoMetadataProbeTasks(db, queuedAt = new Date().toISOString()) {
  // Cheap queue-size + probe-state check first: the candidate scan
  // below walks active videos (thousands of rows read) even when the
  // queue is already full or the last scan found nothing. MAX(id) is
  // a primary-key seek to the last row, and snapshots the exhaustion
  // cursor before the scan so videos inserted mid-scan stay ahead of
  // it and are seen by the next run.
  let queued = null;
  let cursorAvailable = false;
  try {
    queued = await db.prepare(
      `SELECT (SELECT COUNT(*) FROM video_metadata_probe_queue) AS count,
              (SELECT probe_empty_scan_at FROM d1_maintenance_state WHERE id = 1)
                AS empty_scan_at,
              (SELECT probe_cursor_id FROM d1_maintenance_state WHERE id = 1)
                AS cursor_id,
              (SELECT probe_full_scan_at FROM d1_maintenance_state WHERE id = 1)
                AS full_scan_at,
              (SELECT MAX(id) FROM videos) AS max_video_id`
    ).first();
    cursorAvailable = true;
  } catch {
    // Pre-migration database: fall back to the queue count alone, the
    // in-isolate marker below, and the unbounded scan.
    const countStatement = db.prepare(
      'SELECT COUNT(*) AS count FROM video_metadata_probe_queue'
    );
    queued = typeof countStatement?.first === 'function'
      ? await countStatement.first().catch(() => null)
      : null;
  }
  const queuedCount = Number(queued?.count || 0);
  // A full queue leaves the cursor and full-scan stamp untouched, so
  // a pending daily wrap still happens once the queue drains.
  if (queuedCount >= 240) return 0;
  const queuedAtMs = Date.parse(queuedAt);
  let cursorId = nonNegativeInteger(queued?.cursor_id);
  let fullScanAt = nonNegativeInteger(queued?.full_scan_at);
  if (cursorAvailable && Number.isFinite(queuedAtMs)
      && queuedAtMs - fullScanAt >= PROBE_FULL_SCAN_INTERVAL_MS) {
    // Daily wrap (also the first scan after the migration, when the
    // stamp defaults to 0): one full scan from the start, then the
    // cursor resumes advancing from wherever this scan reached.
    cursorId = 0;
    fullScanAt = queuedAtMs;
  }
  // The limit is the queue's remaining capacity, capped per run;
  // inserted === limit therefore means "stopped early", not "done".
  const limit = Math.min(NATIVE_PROBE_TASK_LIMIT, 240 - queuedCount);
  if (Number.isFinite(queuedAtMs)) {
    const persisted = Number(queued?.empty_scan_at || 0);
    const lastEmpty = persisted > 0 ? persisted : LAST_EMPTY_PROBE_SCAN_BY_DB.get(db);
    if (lastEmpty != null
        && queuedAtMs - lastEmpty >= 0
        && queuedAtMs - lastEmpty < PROBE_ENQUEUE_EMPTY_BACKOFF_MS) return 0;
  }
  const animeStatement = db.prepare(buildAnimeProbeEnqueueSql({ returning: cursorAvailable }));
  let animeInserted;
  if (cursorAvailable) {
    const result = await animeStatement.bind(queuedAt, limit).all();
    animeInserted = (result?.results || []).length;
  } else {
    const result = await animeStatement.bind(queuedAt, limit).run();
    animeInserted = Number(result?.meta?.changes || 0);
  }
  if (animeInserted >= limit) return animeInserted;
  const generalLimit = limit - animeInserted;
  const statement = db.prepare(buildGeneralProbeEnqueueSql({ cursorAvailable }));
  let inserted;
  let maxEnqueuedId = 0;
  if (cursorAvailable) {
    const result = await statement.bind(queuedAt, cursorId, generalLimit).all();
    const rows = result?.results || [];
    inserted = rows.length;
    for (const row of rows) {
      maxEnqueuedId = Math.max(maxEnqueuedId, nonNegativeInteger(row?.video_id));
    }
  } else {
    const result = await statement.bind(queuedAt, generalLimit).run();
    inserted = Number(result?.meta?.changes || 0);
  }
  if (Number.isFinite(queuedAtMs)) {
    if (animeInserted + inserted === 0) {
      // Back off even when the queue still holds rows: a stuck/slow
      // queue plus no new candidates otherwise rescans every hour.
      LAST_EMPTY_PROBE_SCAN_BY_DB.set(db, queuedAtMs);
    } else if (animeInserted + inserted > 0) {
      LAST_EMPTY_PROBE_SCAN_BY_DB.delete(db);
    }
  }
  if (cursorAvailable) {
    // A full batch stopped at the limit, so resume after the last
    // enqueued id; a short batch exhausted the range past the cursor,
    // so jump to the pre-scan MAX(id) snapshot and only new videos
    // are walked until the next daily wrap. The empty-scan marker
    // rides along in the same single-row update.
    const nextCursorId = inserted >= generalLimit
      ? maxEnqueuedId
      : nonNegativeInteger(queued?.max_video_id);
    const emptyScanAt = !Number.isFinite(queuedAtMs)
      ? nonNegativeInteger(queued?.empty_scan_at)
      : animeInserted + inserted === 0 ? queuedAtMs : 0;
    await db.prepare(
      `UPDATE d1_maintenance_state
          SET probe_empty_scan_at = ?, probe_cursor_id = ?,
              probe_full_scan_at = ?
        WHERE id = 1`
    ).bind(emptyScanAt, nextCursorId, fullScanAt).run().catch(() => {});
  } else if (Number.isFinite(queuedAtMs)) {
    await persistEmptyProbeScanMarker(db, animeInserted + inserted === 0 ? queuedAtMs : 0);
  }
  return animeInserted + inserted;
}

export async function handleVideoMetadataTasks(request, env) {
  if (request.method !== 'GET') {
    return Response.json({ ok: false, error: 'Method not allowed' }, {
      status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' }
    });
  }
  const result = await env.DB.prepare(
    `SELECT video_id AS id, media_url AS url
       FROM video_metadata_probe_queue
      ORDER BY queued_at, video_id
      LIMIT ?`
  ).bind(NATIVE_PROBE_TASK_LIMIT).all();
  return Response.json({ ok: true, items: result?.results || [] }, {
    headers: { 'Cache-Control': 'private, no-store' }
  });
}

const PROBE_RANGE_BYTES = 262144;
const PROBE_FETCH_TIMEOUT_MS = 8000;
const PROBE_MAX_ATTEMPTS = 5;

function readUint32(bytes, offset) {
  return ((bytes[offset] << 24) >>> 0) + (bytes[offset + 1] << 16)
    + (bytes[offset + 2] << 8) + bytes[offset + 3];
}

function readUint64(bytes, offset) {
  const high = readUint32(bytes, offset);
  const low = readUint32(bytes, offset + 4);
  const value = high * 4294967296 + low;
  return Number.isSafeInteger(value) ? value : null;
}

function boxType(bytes, offset) {
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

// Iterates MP4 boxes in bytes[start, end). Declared sizes may extend past
// the available bytes (range-truncated chunk); ends are clamped so children
// near the start of a truncated container box remain parseable.
function* iterateBoxes(bytes, start, end) {
  let offset = start;
  while (offset + 8 <= end) {
    let size = readUint32(bytes, offset);
    const type = boxType(bytes, offset + 4);
    let headerSize = 8;
    if (size === 1) {
      if (offset + 16 > end) return;
      size = readUint64(bytes, offset + 8);
      headerSize = 16;
      if (size == null) return;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < headerSize) return;
    yield {
      type,
      payloadStart: offset + headerSize,
      end: Math.min(offset + size, end),
      declaredEnd: offset + size
    };
    if (offset + size <= offset) return;
    offset += size;
  }
}

function parseMvhd(bytes, box) {
  const start = box.payloadStart;
  if (start + 4 > box.end) return null;
  const version = bytes[start];
  let timescale;
  let duration;
  if (version === 1) {
    if (start + 32 > box.end) return null;
    timescale = readUint32(bytes, start + 20);
    duration = readUint64(bytes, start + 24);
  } else if (version === 0) {
    if (start + 20 > box.end) return null;
    timescale = readUint32(bytes, start + 12);
    duration = readUint32(bytes, start + 16);
  } else {
    return null;
  }
  if (!timescale || !duration) return null;
  const durationMs = Math.round((duration * 1000) / timescale);
  return durationMs > 0 ? durationMs : null;
}

function parseTkhd(bytes, box) {
  // Width/height are the last 8 bytes of tkhd, 16.16 fixed point.
  if (box.end - box.payloadStart < 8) return null;
  const width = Math.round(readUint32(bytes, box.end - 8) / 65536);
  const height = Math.round(readUint32(bytes, box.end - 4) / 65536);
  return width > 0 && height > 0 ? { width, height } : null;
}

function parseTrak(bytes, box) {
  let dimensions = null;
  let handler = null;
  for (const child of iterateBoxes(bytes, box.payloadStart, box.end)) {
    if (child.type === 'tkhd') {
      dimensions = parseTkhd(bytes, child) || dimensions;
    } else if (child.type === 'mdia') {
      for (const mediaChild of iterateBoxes(bytes, child.payloadStart, child.end)) {
        if (mediaChild.type === 'hdlr' && mediaChild.payloadStart + 12 <= mediaChild.end) {
          handler = boxType(bytes, mediaChild.payloadStart + 8);
        }
      }
    }
  }
  return dimensions ? { ...dimensions, handler } : null;
}

function parseMoov(bytes, box) {
  let durationMs = null;
  const tracks = [];
  for (const child of iterateBoxes(bytes, box.payloadStart, box.end)) {
    if (child.type === 'mvhd') durationMs = parseMvhd(bytes, child) ?? durationMs;
    else if (child.type === 'trak') {
      const track = parseTrak(bytes, child);
      if (track) tracks.push(track);
    }
  }
  const videoTrack = tracks.find(track => track.handler === 'vide')
    || tracks.reduce((best, track) => (!best
      || track.width * track.height > best.width * best.height ? track : best), null);
  return {
    width: videoTrack?.width ?? null,
    height: videoTrack?.height ?? null,
    durationMs,
    moovFound: true
  };
}

function parseMp4(bytes) {
  const empty = { width: null, height: null, durationMs: null, moovFound: false };
  if (!bytes || bytes.length < 8) return empty;
  for (const box of iterateBoxes(bytes, 0, bytes.length)) {
    if (box.type === 'moov') return parseMoov(bytes, box);
  }
  // A tail range starts mid-file, so top-level iteration cannot align.
  // Scan for the moov signature and validate by parsing its children.
  for (let index = 4; index + 4 <= bytes.length; index++) {
    if (bytes[index] !== 0x6d || bytes[index + 1] !== 0x6f
        || bytes[index + 2] !== 0x6f || bytes[index + 3] !== 0x76) continue;
    const start = index - 4;
    let size = readUint32(bytes, start);
    let headerSize = 8;
    if (size === 1) {
      if (start + 16 > bytes.length) continue;
      size = readUint64(bytes, start + 8);
      headerSize = 16;
      if (size == null) continue;
    } else if (size === 0) {
      size = bytes.length - start;
    }
    if (size < headerSize + 8) continue;
    const parsed = parseMoov(bytes, {
      payloadStart: start + headerSize,
      end: Math.min(start + size, bytes.length)
    });
    if (parsed.width != null || parsed.durationMs != null) return parsed;
  }
  return empty;
}

export function parseMp4Metadata(bytes) {
  const view = bytes instanceof Uint8Array ? bytes
    : bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : null;
  const { width, height, durationMs } = parseMp4(view);
  return { width, height, durationMs };
}

async function readBoundedBody(response, limit) {
  const reader = response.body?.getReader?.();
  if (!reader) {
    const buffer = await response.arrayBuffer();
    return new Uint8Array(buffer).subarray(0, limit);
  }
  const chunks = [];
  let total = 0;
  try {
    while (total < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value?.length) {
        chunks.push(value.subarray(0, limit - total));
        total += Math.min(value.length, limit - total);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

async function fetchProbeRange(fetchImpl, url, range) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_FETCH_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, {
      headers: { Range: range },
      redirect: 'follow',
      signal: controller.signal
    });
    const contentRange = response.headers?.get?.('content-range') || '';
    const rangeMatch = /^bytes\s+\d+-\d+\/(\d+)$/i.exec(contentRange.trim());
    let sizeBytes = rangeMatch ? Number(rangeMatch[1]) : null;
    if (sizeBytes == null && response.status === 200) {
      const length = Number(response.headers?.get?.('content-length'));
      if (Number.isSafeInteger(length) && length > 0) sizeBytes = length;
    }
    const ok = response.status === 200 || response.status === 206;
    const bytes = ok ? await readBoundedBody(response, PROBE_RANGE_BYTES) : null;
    return { status: response.status, sizeBytes, bytes };
  } finally {
    clearTimeout(timer);
  }
}

function boundedProbeInteger(value, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : null;
}

export async function processVideoMetadataProbeQueue(env, fetchImpl = fetch) {
  const db = env?.DB;
  if (!db) return { processed: 0, updated: 0, failed: 0, deleted: 0 };
  const result = await db.prepare(
    `SELECT video_id AS id, media_url AS url, attempt_count AS attemptCount
       FROM video_metadata_probe_queue
      ORDER BY queued_at, video_id
      LIMIT ?`
  ).bind(NATIVE_PROBE_TASK_LIMIT).all();
  const rows = result?.results || [];
  let updated = 0;
  let failed = 0;
  let deleted = 0;

  const deleteRow = async row => {
    await db.prepare('DELETE FROM video_metadata_probe_queue WHERE video_id = ?')
      .bind(row.id).run();
    deleted++;
  };
  const failRow = async row => {
    failed++;
    if (Number(row.attemptCount || 0) + 1 >= PROBE_MAX_ATTEMPTS) {
      await deleteRow(row);
    } else {
      await db.prepare(
        'UPDATE video_metadata_probe_queue SET attempt_count = attempt_count + 1 WHERE video_id = ?'
      ).bind(row.id).run();
    }
  };

  const processRow = async row => {
    try {
      const head = await fetchProbeRange(fetchImpl, row.url, `bytes=0-${PROBE_RANGE_BYTES - 1}`);
      if (head.status === 404 || head.status === 410) {
        await deleteRow(row);
        return;
      }
      if (!head.bytes) {
        await failRow(row);
        return;
      }
      let parsed = parseMp4(head.bytes);
      let sizeBytes = head.sizeBytes;
      if (!parsed.moovFound && sizeBytes != null && sizeBytes > PROBE_RANGE_BYTES) {
        const tailStart = sizeBytes - PROBE_RANGE_BYTES;
        const tail = await fetchProbeRange(
          fetchImpl, row.url, `bytes=${tailStart}-${sizeBytes - 1}`);
        if (tail.status === 404 || tail.status === 410) {
          await deleteRow(row);
          return;
        }
        if (tail.bytes) {
          const tailParsed = parseMp4(tail.bytes);
          parsed = {
            width: parsed.width ?? tailParsed.width,
            height: parsed.height ?? tailParsed.height,
            durationMs: parsed.durationMs ?? tailParsed.durationMs,
            moovFound: tailParsed.moovFound
          };
          sizeBytes = tail.sizeBytes ?? sizeBytes;
        }
      }
      const width = boundedProbeInteger(parsed.width, 1, 16384);
      const height = boundedProbeInteger(parsed.height, 1, 16384);
      const durationMs = boundedProbeInteger(parsed.durationMs, 1, 86400000);
      const boundedSize = boundedProbeInteger(sizeBytes, 1, 1099511627776);
      if (width == null && height == null && durationMs == null && boundedSize == null) {
        await failRow(row);
        return;
      }
      const bitrateBps = boundedSize != null && durationMs != null
        ? boundedProbeInteger(Math.round((boundedSize * 8 * 1000) / durationMs), 1, 1000000000)
        : null;
      const item = normalizeItem({
        url: row.url,
        width,
        height,
        durationMs,
        sizeBytes: boundedSize,
        bitrateBps,
        analysisState: 'pending',
        nativeProbeComplete: true,
        analysisVersion: 'worker-mp4-probe-v1'
      });
      if (!item) {
        await failRow(row);
        return;
      }
      await persistVideoMetadata(db, [item]);
      await deleteRow(row);
      updated++;
    } catch {
      await failRow(row).catch(() => {});
    }
  };
  let nextRow = 0;
  const workerCount = Math.min(6, rows.length);
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (nextRow < rows.length) {
      const row = rows[nextRow++];
      await processRow(row);
    }
  }));

  if (updated > 0) await refreshFeedSnapshot(env);
  return { processed: rows.length, updated, failed, deleted };
}
