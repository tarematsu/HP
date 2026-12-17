import {
  activePlaybackRowsStatement,
  primeActivePlaybackRows,
  readPrimedActivePlaybackRows
} from './active-playback-rows.js';
import { feedContentHash } from './d1-compaction.js';
import {
  inferVideoOrientation,
  matchesVideoOrientationFilter
} from './video-orientation.js';
import { runtimeEnvForDb } from './runtime-env.js';
import { buildWeightedPlaybackPage, prepareWeightedRows } from './weighted-playback.js';

const SNAPSHOT_KEY = 'video/active-playback/v1.json';
// Throttle marker: a tiny object whose customMetadata records the last
// full scan. Content-unchanged refreshes do not rewrite the snapshot, so
// its generatedAt goes stale and cannot throttle later scans by itself.
const SNAPSHOT_REFRESH_MARKER_KEY = 'video/active-playback/v1.refresh.json';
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

export async function publishFeedSnapshot(env, rows, contentHash, generatedAt, feedVersion = null) {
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
  // Record the scan even when the snapshot body is unchanged so the
  // refresh throttle measures from the last scan, not the last change.
  await bucket.put(SNAPSHOT_REFRESH_MARKER_KEY, '{}', {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
    customMetadata: {
      generatedAt: snapshot.generatedAt,
      rowCount: String(snapshot.items.length),
      schemaVersion: String(SNAPSHOT_SCHEMA_VERSION),
      ...(feedVersion == null ? {} : { feedVersion: String(feedVersion) })
    }
  }).catch(() => {});
  const snapshotBody = encodeSnapshotBody(snapshot);
  if (!unchanged) {
    await bucket.put(SNAPSHOT_KEY, snapshotBody, {
      httpMetadata: {
        contentType: 'application/json; charset=utf-8',
        cacheControl: 'private, max-age=300'
      },
      customMetadata: {
        contentHash: snapshot.contentHash,
        rowCount: String(snapshot.items.length),
        generatedAt: snapshot.generatedAt,
        schemaVersion: String(SNAPSHOT_SCHEMA_VERSION),
        ...(feedVersion == null ? {} : { feedVersion: String(feedVersion) })
      }
    });
  }
  const generatedMs = Date.parse(snapshot.generatedAt);
  prepareWeightedRows(snapshot.items, Number.isFinite(generatedMs) ? generatedMs : Date.now());
  SNAPSHOT_CACHES.set(bucket, {
    snapshot,
    expiresAt: Date.now() + SNAPSHOT_CACHE_TTL_MS
  });
  await cacheSnapshot(snapshot, snapshotBody);
  return { written: !unchanged, rowCount: snapshot.items.length };
}

export async function refreshFeedSnapshot(env, generatedAt = new Date().toISOString()) {
  if (!env?.DB) return 0;
  const bucket = env?.DATA_BUCKET;
  const requestedAt = Date.parse(generatedAt);
  // Coalesce bursts in-isolate first so repeat calls in one isolate do not
  // even pay the R2 head checks.
  const last = LAST_REFRESH_BY_DB.get(env.DB);
  if (last && Number.isFinite(requestedAt)
      && requestedAt - last.at >= 0
      && requestedAt - last.at < SNAPSHOT_REFRESH_MIN_INTERVAL_MS) {
    return last.rowCount;
  }
  let existingRowCount = 0;
  let existingFeedVersion = null;
  let existingSnapshotDay = '';
  if (bucket) {
    const [existing, marker] = await Promise.all([
      bucket.head(SNAPSHOT_KEY).catch(() => null),
      bucket.head(SNAPSHOT_REFRESH_MARKER_KEY).catch(() => null)
    ]);
    // The marker tracks the last scan; the snapshot metadata tracks the
    // last content change. Throttle from whichever is newer.
    let existingAt = Number.NaN;
    for (const object of [existing, marker]) {
      if (Number(object?.customMetadata?.schemaVersion) !== SNAPSHOT_SCHEMA_VERSION) continue;
      const at = Date.parse(String(object?.customMetadata?.generatedAt || ''));
      if (Number.isFinite(at) && (!Number.isFinite(existingAt) || at > existingAt)) {
        existingAt = at;
        existingRowCount = Number(object.customMetadata.rowCount) || 0;
      }
    }
    if (Number.isFinite(existingAt) && Number.isFinite(requestedAt)
        && requestedAt - existingAt >= 0
        && requestedAt - existingAt < SNAPSHOT_REFRESH_MIN_INTERVAL_MS) {
      return existingRowCount;
    }
    if (Number(existing?.customMetadata?.schemaVersion) === SNAPSHOT_SCHEMA_VERSION) {
      existingSnapshotDay = String(existing.customMetadata.generatedAt || '').slice(0, 10);
      const markerVersion = marker?.customMetadata?.feedVersion;
      const snapshotVersion = existing.customMetadata.feedVersion;
      existingFeedVersion = markerVersion ?? snapshotVersion ?? null;
    }
  }
  // A fallback read in this cycle already paid for the full scan and
  // primed its rows; publish from them instead of scanning again. The
  // primed TTL equals the refresh throttle, so reuse cannot serve rows
  // older than the throttle already allows.
  const primed = readPrimedActivePlaybackRows(env.DB);
  if (primed && Number.isFinite(requestedAt)) {
    const primedAt = Date.parse(primed.generatedAt);
    if (Number.isFinite(primedAt)
        && requestedAt - primedAt >= 0
        && requestedAt - primedAt < SNAPSHOT_REFRESH_MIN_INTERVAL_MS) {
      const hash = await feedContentHash(primed.rows);
      await publishFeedSnapshot(env, primed.rows, hash, primed.generatedAt);
      LAST_REFRESH_BY_DB.set(env.DB, { at: primedAt, rowCount: primed.rows.length });
      return primed.rows.length;
    }
  }
  // Dirty-version gate: triggers bump feed_dirty_version only on
  // feed-relevant changes. If it matches the version recorded at the
  // last publish (same UTC day, so the daily freshness rewrite still
  // happens), the full scan would reproduce the same snapshot.
  let feedVersion = null;
  if (bucket) try {
    const statement = env.DB.prepare(
      'SELECT feed_dirty_version AS version FROM d1_maintenance_state WHERE id = 1'
    );
    if (typeof statement?.first === 'function') {
      const row = await statement.first();
      if (row && Number.isSafeInteger(Number(row.version))) feedVersion = Number(row.version);
    }
  } catch { feedVersion = null; }
  if (bucket && feedVersion != null && existingFeedVersion != null
      && String(feedVersion) === String(existingFeedVersion)
      && existingSnapshotDay
      && existingSnapshotDay === String(generatedAt).slice(0, 10)) {
    if (Number.isFinite(requestedAt)) {
      LAST_REFRESH_BY_DB.set(env.DB, { at: requestedAt, rowCount: existingRowCount });
    }
    return existingRowCount;
  }
  if (bucket && Number.isFinite(requestedAt)) {
    // Claim the scan before paying for it: the marker is otherwise only
    // written after the scan, so concurrent isolates can both pass the
    // head check and duplicate the ~42k-row full scan. Backdating the
    // claim leaves a one-minute single-flight window; if this scan fails,
    // a retry is only throttled for that minute, and publishFeedSnapshot
    // rewrites the marker with the real scan time on success.
    await bucket.put(SNAPSHOT_REFRESH_MARKER_KEY, '{}', {
      httpMetadata: { contentType: 'application/json; charset=utf-8' },
      customMetadata: {
        generatedAt: new Date(
          requestedAt - SNAPSHOT_REFRESH_MIN_INTERVAL_MS + 60_000
        ).toISOString(),
        rowCount: String(existingRowCount),
        schemaVersion: String(SNAPSHOT_SCHEMA_VERSION)
      }
    }).catch(() => {});
  }
  const result = await activePlaybackRowsStatement(env.DB).all();
  const rows = result?.results || [];
  const hash = await feedContentHash(rows);
  await publishFeedSnapshot(env, rows, hash, generatedAt, feedVersion);
  // Share this scan with the D1 fallback path so a snapshot-miss read
  // in the same cycle does not repeat the full active-video scan.
  primeActivePlaybackRows(env.DB, rows, generatedAt);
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
