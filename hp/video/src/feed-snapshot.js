import { feedContentHash } from './d1-compaction.js';
import {
  inferVideoOrientation,
  matchesVideoOrientationFilter
} from './video-orientation.js';
import { runtimeEnvForDb } from './runtime-env.js';
import { buildWeightedPlaybackPage, prepareWeightedRows } from './weighted-playback.js';

const SNAPSHOT_KEY = 'video/active-playback/v1.json';
const SNAPSHOT_SCHEMA_VERSION = 5;
const SNAPSHOT_READ_VERSIONS = new Set([4, 5]);
const SNAPSHOT_CACHE_TTL_MS = 5 * 60_000;
// Full active-video scan costs ~42k rows read per refresh; coalesce bursts.
const SNAPSHOT_REFRESH_MIN_INTERVAL_MS = 5 * 60_000;
const SNAPSHOT_CACHE_URL = 'https://homepanel.internal/video/active-playback/v1.json';
const SNAPSHOT_CACHES = new WeakMap();
const LAST_REFRESH_BY_DB = new WeakMap();

function validItem(value) {
  return value
    && typeof value === 'object'
    && Number.isSafeInteger(Number(value.id))
    && Number(value.id) > 0
    && typeof value.mediaUrl === 'string'
    && typeof value.firstSeenAt === 'string'
    && ['vertical', 'horizontal', 'square', 'unknown'].includes(String(value.orientation))
    && (value.classification == null || ['anime', 'other'].includes(String(value.classification)));
}

// v5 items are tuples [id, mediaUrl, firstSeenMs, flag] where flag is
// 'a' (anime), 'o' (other) or '' (null); orientation is re-derived from
// the URL. v4 object items remain readable for rollback safety.
function decodeItem(item, version) {
  if (version === 5) {
    if (!Array.isArray(item) || item.length !== 4) return null;
    const [id, mediaUrl, firstSeenMs, flag] = item;
    if (!Number.isSafeInteger(Number(id)) || Number(id) <= 0) return null;
    if (typeof mediaUrl !== 'string' || !mediaUrl) return null;
    if (!Number.isFinite(Number(firstSeenMs))) return null;
    if (!['a', 'o', ''].includes(flag)) return null;
    return {
      id: Number(id),
      mediaUrl,
      firstSeenAt: new Date(Number(firstSeenMs)).toISOString(),
      orientation: inferVideoOrientation(mediaUrl),
      classification: flag === 'a' ? 'anime' : flag === 'o' ? 'other' : null
    };
  }
  if (!validItem(item)) return null;
  return {
    id: Number(item.id),
    mediaUrl: item.mediaUrl,
    firstSeenAt: String(item.firstSeenAt || ''),
    orientation: String(item.orientation),
    classification: item.classification === 'anime' || item.classification === 'other' ? item.classification : null
  };
}

function parseSnapshot(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (!SNAPSHOT_READ_VERSIONS.has(value.schemaVersion) || !Array.isArray(value.items)) return null;
  const decoded = value.items.map((item) => decodeItem(item, value.schemaVersion));
  if (decoded.some((item) => item === null)) return null;
  const generatedAt = String(value.generatedAt || '');
  const generatedMs = Date.parse(generatedAt);
  return {
    schemaVersion: value.schemaVersion,
    contentHash: String(value.contentHash || ''),
    generatedAt,
    items: prepareWeightedRows(decoded, Number.isFinite(generatedMs) ? generatedMs : Date.now())
  };
}

function encodeSnapshotBody(snapshot) {
  return JSON.stringify({
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    contentHash: snapshot.contentHash,
    generatedAt: snapshot.generatedAt,
    items: snapshot.items.map((item) => [
      item.id,
      item.mediaUrl,
      Date.parse(item.firstSeenAt) || 0,
      item.classification === 'anime' ? 'a' : item.classification === 'other' ? 'o' : ''
    ])
  });
}

function cacheApi() {
  return globalThis.caches?.default || null;
}

async function cacheSnapshot(snapshot, bodyText = null) {
  const cache = cacheApi();
  if (!cache) return;
  await cache.put(SNAPSHOT_CACHE_URL, new Response(bodyText ?? JSON.stringify(snapshot), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=300'
    }
  })).catch(() => {});
}

async function readSnapshot(bucket) {
  const cached = SNAPSHOT_CACHES.get(bucket);
  const now = Date.now();
  if (cached?.expiresAt > now) return cached.snapshot;

  const cache = cacheApi();
  if (cache) {
    const response = await cache.match(SNAPSHOT_CACHE_URL).catch(() => null);
    if (response) {
      const snapshot = parseSnapshot(await response.json().catch(() => null));
      if (snapshot) {
        SNAPSHOT_CACHES.set(bucket, { snapshot, expiresAt: now + SNAPSHOT_CACHE_TTL_MS });
        return snapshot;
      }
    }
  }

  const object = await bucket.get(SNAPSHOT_KEY);
  if (!object) return null;
  const bodyText = await object.text();
  let parsed = null;
  try { parsed = JSON.parse(bodyText); } catch { parsed = null; }
  const snapshot = parseSnapshot(parsed);
  if (!snapshot) throw new Error('R2 active playback snapshot is invalid');
  SNAPSHOT_CACHES.set(bucket, { snapshot, expiresAt: now + SNAPSHOT_CACHE_TTL_MS });
  void cacheSnapshot(snapshot, bodyText);
  return snapshot;
}

export async function readFeedSnapshotPage(db, options) {
  const env = runtimeEnvForDb(db);
  const bucket = env?.DATA_BUCKET;
  if (!bucket) return null;
  let snapshot;
  try {
    snapshot = await readSnapshot(bucket);
  } catch (error) {
    console.error('r2-active-playback-read-failed', {
      error: String(error?.message || error)
    });
    return null;
  }
  if (!snapshot) return null;

  const limit = Math.max(0, Number(options.limit) || 0);
  if (!limit) return { items: [], nextCursor: null };
  const orientation = String(options.orientation || 'both');
  const candidates = orientation === 'both'
    ? snapshot.items
    : snapshot.items.filter((item) => (item.orientation === 'vertical' || item.orientation === 'horizontal')
      ? (orientation === 'anime'
        ? item.classification === 'anime'
        : item.classification !== 'anime' && item.orientation === orientation)
      : matchesVideoOrientationFilter(item.mediaUrl, orientation, item.classification));
  const snapshotTime = Date.parse(snapshot.generatedAt);
  const page = buildWeightedPlaybackPage(candidates, {
    ...options,
    nowMs: Number.isFinite(snapshotTime) ? snapshotTime : Date.now()
  });
  return {
    items: page.rows.map((item) => ({ id: item.id, mediaUrl: item.mediaUrl, classification: item.classification ?? null })),
    nextCursor: page.nextCursor
  };
}

export async function publishFeedSnapshot(env, rows, contentHash, generatedAt) {
  const bucket = env?.DATA_BUCKET;
  if (!bucket) return { written: false, reason: 'bucket-unavailable' };
  const seen = new Set();
  const items = [];
  for (const row of rows || []) {
    const id = Number(row?.videoId ?? row?.id);
    const mediaUrl = String(row?.mediaUrl || '');
    if (!Number.isSafeInteger(id) || id <= 0 || !mediaUrl || seen.has(id)) continue;
    seen.add(id);
    items.push({
      id,
      mediaUrl,
      firstSeenAt: String(row?.firstSeenAt || ''),
      orientation: inferVideoOrientation(mediaUrl),
      classification: row?.classification === 'anime' || row?.classification === 'other' ? row.classification : null
    });
  }
  const snapshot = {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    contentHash: String(contentHash || ''),
    generatedAt: String(generatedAt || new Date().toISOString()),
    items
  };

  const existing = await bucket.head(SNAPSHOT_KEY);
  const snapshotDay = snapshot.generatedAt.slice(0, 10);
  const existingDay = String(existing?.customMetadata?.generatedAt || '').slice(0, 10);
  const unchanged = existing?.customMetadata?.contentHash === snapshot.contentHash
    && Number(existing?.customMetadata?.rowCount) === snapshot.items.length
    && Number(existing?.customMetadata?.schemaVersion) === SNAPSHOT_SCHEMA_VERSION
    && existingDay === snapshotDay;
  if (!unchanged) {
    await bucket.put(SNAPSHOT_KEY, encodeSnapshotBody(snapshot), {
      httpMetadata: {
        contentType: 'application/json; charset=utf-8',
        cacheControl: 'private, max-age=300'
      },
      customMetadata: {
        contentHash: snapshot.contentHash,
        rowCount: String(snapshot.items.length),
        generatedAt: snapshot.generatedAt,
        schemaVersion: String(SNAPSHOT_SCHEMA_VERSION)
      }
    });
  }
  const generatedMs = Date.parse(snapshot.generatedAt);
  prepareWeightedRows(snapshot.items, Number.isFinite(generatedMs) ? generatedMs : Date.now());
  SNAPSHOT_CACHES.set(bucket, {
    snapshot,
    expiresAt: Date.now() + SNAPSHOT_CACHE_TTL_MS
  });
  await cacheSnapshot(snapshot, encodeSnapshotBody({
    ...snapshot,
    items: snapshot.items.map(({ weightExponent, ...item }) => item)
  }));
  return { written: !unchanged, rowCount: snapshot.items.length };
}

export async function refreshFeedSnapshot(env, generatedAt = new Date().toISOString()) {
  if (!env?.DB) return 0;
  const bucket = env?.DATA_BUCKET;
  if (!bucket) {
    // Without R2 there is no cross-isolate throttle marker; still coalesce
    // bursts in-isolate so invalidate storms cannot full-scan repeatedly.
    const requestedAt = Date.parse(generatedAt);
    const last = LAST_REFRESH_BY_DB.get(env.DB);
    if (last && Number.isFinite(requestedAt)
        && requestedAt - last.at >= 0
        && requestedAt - last.at < SNAPSHOT_REFRESH_MIN_INTERVAL_MS) {
      return last.rowCount;
    }
  }
  if (bucket) {
    const existing = await bucket.head(SNAPSHOT_KEY).catch(() => null);
    const existingAt = Date.parse(String(existing?.customMetadata?.generatedAt || ''));
    const requestedAt = Date.parse(generatedAt);
    if (Number.isFinite(existingAt) && Number.isFinite(requestedAt)
        && requestedAt - existingAt >= 0
        && requestedAt - existingAt < SNAPSHOT_REFRESH_MIN_INTERVAL_MS
        && Number(existing?.customMetadata?.schemaVersion) === SNAPSHOT_SCHEMA_VERSION) {
      return Number(existing.customMetadata.rowCount) || 0;
    }
  }
  const result = await env.DB.prepare(
    `WITH candidates AS (
       SELECT video.id AS videoId,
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
       SELECT videoId, mediaUrl, firstSeenAt, classification, status,
              ROW_NUMBER() OVER (
                PARTITION BY playbackGroupKey
                ORDER BY
                  COALESCE(width, 0) * COALESCE(height, 0) DESC,
                  COALESCE(height, 0) DESC,
                  COALESCE(bitrateBps, 0) DESC,
                  COALESCE(sizeBytes, 0) DESC,
                  videoId ASC
              ) AS variantRank
         FROM compatible
     )
     SELECT videoId, mediaUrl, firstSeenAt, classification
       FROM ranked
      WHERE variantRank = 1 AND status = 'active'
      ORDER BY videoId`
  ).all();
  const rows = result?.results || [];
  const hash = await feedContentHash(rows);
  await publishFeedSnapshot(env, rows, hash, generatedAt);
  const refreshedAt = Date.parse(generatedAt);
  if (Number.isFinite(refreshedAt)) {
    LAST_REFRESH_BY_DB.set(env.DB, { at: refreshedAt, rowCount: rows.length });
  }
  return rows.length;
}

export function invalidateFeedSnapshotCache(db) {
  const bucket = runtimeEnvForDb(db)?.DATA_BUCKET;
  if (bucket) SNAPSHOT_CACHES.delete(bucket);
  const cache = cacheApi();
  if (cache) void cache.delete(SNAPSHOT_CACHE_URL).catch(() => {});
}

export { SNAPSHOT_KEY };
