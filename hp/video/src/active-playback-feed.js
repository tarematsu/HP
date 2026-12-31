import {
  isFeedEligibleVideo,
  matchesVideoOrientationFilter,
  normalizeVideoOrientationFilter
} from './video-orientation.js';
import {
  activePlaybackRowsStatement,
  invalidatePrimedActivePlaybackRows,
  primeActivePlaybackRows,
  readPrimedActivePlaybackRows
} from './active-playback-rows.js';
import {
  invalidateFeedSnapshotCache,
  readFeedSnapshotPage
} from './feed-snapshot.js';
import { buildWeightedPlaybackPage, prepareWeightedRows } from './weighted-playback.js';
import { inferVideoOrientation } from './video-orientation.js';

const MAX_PAGE_SIZE = 2000;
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
    rows: prepareWeightedRows(value.rows
      .filter((row) => isFeedEligibleVideo(
        row.mediaUrl, row.classification, row.firstSeenAt,
        Date.parse(generatedAt) || Date.now(), row.width, row.height, row.durationMs))
      .map((row) => ({
        id: Number(row.id),
        mediaUrl: row.mediaUrl,
        firstSeenAt: row.firstSeenAt,
        orientation: inferVideoOrientation(row.mediaUrl),
        classification: row.classification === 'anime' || row.classification === 'other' ? row.classification : null,
        width: Number(row.width) > 0 ? Number(row.width) : null,
        height: Number(row.height) > 0 ? Number(row.height) : null,
        durationMs: Number(row.durationMs) > 0 ? Number(row.durationMs) : null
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

export { activePlaybackRowsStatement };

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

  // A snapshot refresh in this cycle already paid for the full scan;
  // reuse its rows instead of scanning active videos a second time.
  const primed = readPrimedActivePlaybackRows(db);
  // Capture the dirty version before scanning so primed rows record
  // exactly the checkpoint they reflect; changes landing during or
  // after the scan bump the version and stay dirty for the merge.
  let feedVersion = null;
  if (!primed) {
    try {
      const statement = db.prepare(
        'SELECT feed_dirty_version AS version FROM d1_maintenance_state WHERE id = 1'
      );
      if (typeof statement?.first === 'function') {
        const row = await statement.first();
        if (row && Number.isSafeInteger(Number(row.version))) {
          feedVersion = Number(row.version);
        }
      }
    } catch { feedVersion = null; }
  }
  const result = primed ? null : await activePlaybackRowsStatement(db).all();
  const generatedAt = primed ? primed.generatedAt : new Date(now).toISOString();
  if (!primed) {
    // Share this scan in the other direction too: a snapshot refresh
    // in the same cycle reuses these rows instead of repeating the
    // full active-video scan it would otherwise claim and run.
    primeActivePlaybackRows(db, result?.results || [], generatedAt, feedVersion);
  }
  const snapshot = {
    generatedAt,
    rows: prepareWeightedRows((primed ? primed.rows : (result?.results || []))
      .filter((row) => isFeedEligibleVideo(
        row?.mediaUrl, row?.classification, row?.firstSeenAt,
        Date.parse(generatedAt) || Date.now(), row?.width, row?.height, row?.durationMs))
      .map((row) => ({
        id: Number(row.id),
        mediaUrl: String(row.mediaUrl || ''),
        firstSeenAt: String(row.firstSeenAt || ''),
        orientation: inferVideoOrientation(String(row.mediaUrl || '')),
        classification: row.classification === 'anime' || row.classification === 'other' ? row.classification : null,
        width: Number(row.width) > 0 ? Number(row.width) : null,
        height: Number(row.height) > 0 ? Number(row.height) : null,
        durationMs: Number(row.durationMs) > 0 ? Number(row.durationMs) : null
      })).filter(validFallbackRow), Date.parse(generatedAt))
  };
  fallbackRowsCaches.set(db, {
    snapshot,
    // Primed rows keep their original expiry so reuse cannot extend
    // row age beyond one cache TTL.
    expiresAt: primed ? Math.min(now + FALLBACK_CACHE_TTL_MS, primed.expiresAt) : now + FALLBACK_CACHE_TTL_MS
  });
  if (!primed) void writeSharedFallbackSnapshot(snapshot);
  return snapshot;
}

export function invalidateAllActivePlaybackCache(db, env = null) {
  invalidateFeedSnapshotCache(db, env);
  invalidatePrimedActivePlaybackRows(db);
  if (db && (typeof db === 'object' || typeof db === 'function')) fallbackRowsCaches.delete(db);
  const cache = cacheApi();
  if (cache) void cache.delete(FALLBACK_CACHE_URL).catch(() => {});
}

export async function readAllActivePlaybackCursorPage(db, options = {}, env = null) {
  const limit = pageLimit(options.limit);
  const orientation = normalizeVideoOrientationFilter(options.orientation);
  const snapshot = await readFeedSnapshotPage(db, {
    ...options,
    limit,
    orientation
  }, env);
  if (snapshot) return snapshot;

  const fallback = await readFallbackSnapshot(db);
  const candidates = orientation === 'both'
    ? fallback.rows
    : fallback.rows.filter((row) => matchesVideoOrientationFilter(
      row.mediaUrl, orientation, row.classification, row.firstSeenAt,
      Date.parse(fallback.generatedAt) || Date.now(), row.width, row.height, row.durationMs));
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
