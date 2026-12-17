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


const NATIVE_PROBE_TASK_LIMIT = 6;

export async function enqueueVideoMetadataProbeTasks(db, queuedAt = new Date().toISOString()) {
  // Cheap queue-size check first: the candidate scan below walks active
  // videos (thousands of rows read) even when the queue is already full.
  const countStatement = db.prepare(
    'SELECT COUNT(*) AS count FROM video_metadata_probe_queue'
  );
  const queued = typeof countStatement?.first === 'function'
    ? await countStatement.first().catch(() => null)
    : null;
  if (Number(queued?.count || 0) >= 24) return 0;
  const result = await db.prepare(
    `INSERT OR IGNORE INTO video_metadata_probe_queue (
       video_id, media_url, queued_at, attempt_count
     )
     SELECT video.id, video.media_url, ?, 0
       FROM videos AS video
       LEFT JOIN video_metadata AS metadata ON metadata.video_id = video.id
      WHERE video.status = 'active'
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
        AND (SELECT COUNT(*) FROM video_metadata_probe_queue) < 24
      ORDER BY video.id
      LIMIT ?`
  ).bind(queuedAt, NATIVE_PROBE_TASK_LIMIT).run();
  return Number(result?.meta?.changes || 0);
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
