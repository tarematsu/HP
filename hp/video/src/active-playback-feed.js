import {
  matchesVideoOrientationFilter,
  normalizeVideoOrientationFilter
} from './video-orientation.js';
import {
  invalidateFeedSnapshotCache,
  readFeedSnapshotPage
} from './feed-snapshot.js';
import { buildWeightedPlaybackPage, prepareWeightedRows } from './weighted-playback.js';
import { inferVideoOrientation } from './video-orientation.js';

const MAX_PAGE_SIZE = 100;
const FALLBACK_CACHE_TTL_MS = 5 * 60_000;
const FALLBACK_CACHE_URL = 'https://homepanel.internal/video/active-playback/d1-fallback-v1.json';
const fallbackRowsCaches = new WeakMap();

function pageLimit(value) {
  const parsed = Math.trunc(Number(value) || 0);
  return Math.min(MAX_PAGE_SIZE, Math.max(1, parsed || MAX_PAGE_SIZE));
}

function cacheApi() {
  return globalThis.caches?.default || null;
}

function validFallbackRow(value) {
  return value
    && typeof value === 'object'
    && Number.isSafeInteger(Number(value.id))
    && Number(value.id) > 0
    && typeof value.mediaUrl === 'string'
    && typeof value.firstSeenAt === 'string'
    && (value.classification == null || ['anime', 'other'].includes(String(value.classification)));
}

function parseFallbackSnapshot(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (!Array.isArray(value.rows) || !value.rows.every(validFallbackRow)) return null;
  const generatedAt = String(value.generatedAt || '');
  if (!Number.isFinite(Date.parse(generatedAt))) return null;
  return {
    generatedAt,
    rows: prepareWeightedRows(value.rows.map((row) => ({
      id: Number(row.id),
      mediaUrl: row.mediaUrl,
      firstSeenAt: row.firstSeenAt,
      orientation: inferVideoOrientation(row.mediaUrl),
      classification: row.classification === 'anime' || row.classification === 'other' ? row.classification : null
    })), Date.parse(generatedAt))
  };
}

async function readSharedFallbackSnapshot() {
  const cache = cacheApi();
  if (!cache) return null;
  const response = await cache.match(FALLBACK_CACHE_URL).catch(() => null);
  if (!response) return null;
  return parseFallbackSnapshot(await response.json().catch(() => null));
}

async function writeSharedFallbackSnapshot(snapshot) {
  const cache = cacheApi();
  if (!cache) return;
  await cache.put(FALLBACK_CACHE_URL, new Response(JSON.stringify({ generatedAt: snapshot.generatedAt, rows: snapshot.rows.map(({ weightExponent, orientation, ...row }) => row) }), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=300'
    }
  })).catch(() => {});
}

export function activePlaybackRowsStatement(db) {
  return db.prepare(
    `WITH candidates AS (
       SELECT video.id AS id,
              video.media_url AS mediaUrl,
              video.first_seen_at AS firstSeenAt,
              metadata.classification AS classification,
              video.status AS status,
              COALESCE(metadata.variant_group_key, 'video:' || video.id) AS groupKey,
              metadata.duration_ms AS durationMs,
              metadata.width AS width,
              metadata.height AS height,
              metadata.bitrate_bps AS bitrateBps,
              metadata.size_bytes AS sizeBytes,
              FIRST_VALUE(metadata.duration_ms) OVER (
                PARTITION BY COALESCE(metadata.variant_group_key, 'video:' || video.id)
                ORDER BY
                  COALESCE(metadata.width, 0) * COALESCE(metadata.height, 0) DESC,
                  COALESCE(metadata.height, 0) DESC,
                  COALESCE(metadata.bitrate_bps, 0) DESC,
                  COALESCE(metadata.size_bytes, 0) DESC,
                  video.id ASC
              ) AS referenceDuration
         FROM videos AS video
         LEFT JOIN video_metadata AS metadata ON metadata.video_id = video.id
        WHERE video.status = 'active'
     ),
     compatible AS (
       SELECT *,
              CASE
                WHEN referenceDuration IS NOT NULL AND durationMs IS NOT NULL
                  AND ABS(durationMs - referenceDuration) > MAX(1000, referenceDuration * 0.02)
                THEN groupKey || ':duration:' || CAST(durationMs / 1000 AS INTEGER)
                ELSE groupKey
              END AS playbackGroupKey
         FROM candidates
     ),
     ranked AS (
       SELECT id, mediaUrl, firstSeenAt, classification, status,
              ROW_NUMBER() OVER (
                PARTITION BY playbackGroupKey
                ORDER BY
                  COALESCE(width, 0) * COALESCE(height, 0) DESC,
                  COALESCE(height, 0) DESC,
                  COALESCE(bitrateBps, 0) DESC,
                  COALESCE(sizeBytes, 0) DESC,
                  id ASC
              ) AS variantRank
         FROM compatible
     )
     SELECT id, mediaUrl, firstSeenAt, classification
       FROM ranked
      WHERE variantRank = 1 AND status = 'active'
      ORDER BY id`
  );
}

async function readFallbackSnapshot(db) {
  const now = Date.now();
  const local = fallbackRowsCaches.get(db);
  if (local?.expiresAt > now) return local.snapshot;

  const shared = await readSharedFallbackSnapshot();
  if (shared) {
    fallbackRowsCaches.set(db, {
      snapshot: shared,
      expiresAt: now + FALLBACK_CACHE_TTL_MS
    });
    return shared;
  }

  const result = await activePlaybackRowsStatement(db).all();
  const snapshot = {
    generatedAt: new Date(now).toISOString(),
    rows: prepareWeightedRows((result?.results || []).map((row) => ({
      id: Number(row.id),
      mediaUrl: String(row.mediaUrl || ''),
      firstSeenAt: String(row.firstSeenAt || ''),
      orientation: inferVideoOrientation(String(row.mediaUrl || '')),
      classification: row.classification === 'anime' || row.classification === 'other' ? row.classification : null
    })).filter(validFallbackRow), now)
  };
  fallbackRowsCaches.set(db, {
    snapshot,
    expiresAt: now + FALLBACK_CACHE_TTL_MS
  });
  void writeSharedFallbackSnapshot(snapshot);
  return snapshot;
}

export function invalidateAllActivePlaybackCache(db) {
  invalidateFeedSnapshotCache(db);
  if (db && (typeof db === 'object' || typeof db === 'function')) fallbackRowsCaches.delete(db);
  const cache = cacheApi();
  if (cache) void cache.delete(FALLBACK_CACHE_URL).catch(() => {});
}

export async function readAllActivePlaybackCursorPage(db, options = {}) {
  const limit = pageLimit(options.limit);
  const orientation = normalizeVideoOrientationFilter(options.orientation);
  const snapshot = await readFeedSnapshotPage(db, {
    ...options,
    limit,
    orientation
  });
  if (snapshot) return snapshot;

  const fallback = await readFallbackSnapshot(db);
  const candidates = orientation === 'both'
    ? fallback.rows
    : fallback.rows.filter((row) => (row.orientation === 'vertical' || row.orientation === 'horizontal')
      ? (orientation === 'anime'
        ? row.classification === 'anime'
        : row.classification !== 'anime' && row.orientation === orientation)
      : matchesVideoOrientationFilter(row.mediaUrl, orientation, row.classification));
  const generatedAtMs = Date.parse(fallback.generatedAt);
  const page = buildWeightedPlaybackPage(candidates, {
    ...options,
    limit,
    nowMs: Number.isFinite(generatedAtMs) ? generatedAtMs : Date.now()
  });
  return {
    items: page.rows.map((row) => ({ id: row.id, mediaUrl: row.mediaUrl, classification: row.classification ?? null })),
    nextCursor: page.nextCursor
  };
}
