import {
  activePlaybackDirtyRowsStatement,
  activePlaybackRowsStatement,
  primeActivePlaybackRows,
  readPrimedActivePlaybackRows
} from './active-playback-rows.js';
import { feedContentHash } from './d1-compaction.js';
import {
  FEED_SNAPSHOT_CATEGORIES,
  feedSnapshotCategory,
  isFeedEligibleVideo,
  inferVideoOrientation,
  matchesVideoOrientationFilter
} from './video-orientation.js';
import { buildWeightedPlaybackPage, prepareWeightedRows } from './weighted-playback.js';
import { applyPendingVideoBlocks } from './video-ng-queue.js';

const SNAPSHOT_KEY = 'video/active-playback/v1.json';
// Throttle marker: a tiny object whose customMetadata records the last
// full scan. Content-unchanged refreshes do not rewrite the snapshot, so
// its generatedAt goes stale and cannot throttle later scans by itself.
const SNAPSHOT_REFRESH_MARKER_KEY = 'video/active-playback/v1.refresh.json';
// Schema 8 republishes the recent-window and resolution-floor rule change
// through the next liveness refresh's full scan.
const SNAPSHOT_SCHEMA_VERSION = 8;
const SNAPSHOT_READ_VERSIONS = new Set([8]);
const SNAPSHOT_CACHE_TTL_MS = 5 * 60_000;
// Full active-video scan costs ~42k rows read per refresh; coalesce bursts.
const SNAPSHOT_REFRESH_MIN_INTERVAL_MS = 5 * 60_000;
// Above this many dirty-group rows the scoped recompute stops being
// clearly cheaper than the full scan, so refresh falls back to it.
// The scoped query index-seeks each dirty group (a few rows read per
// group), while the full scan reads ~42k rows; break-even is well
// past 10k dirty rows. The old 2,000 cap made burst imports (e.g. a
// 352-video anime backfill plus metadata probes) fall back to the
// full scan on every 5-minute throttle window.
const SNAPSHOT_INCREMENTAL_MAX_DIRTY_ROWS = 12000;
const SNAPSHOT_CACHE_URL = 'https://homepanel.internal/video/active-playback/v1.json';
// Each category (vertical/horizontal/anime) also publishes its own
// snapshot object, derived in memory from the same rows (no extra
// D1 reads), so a category feed never depends on filtering the
// combined window.
function categorySnapshotKey(category) {
  return `video/active-playback/v1-${category}.json`;
}
function categorySnapshotCacheUrl(category) {
  return `https://homepanel.internal/video/active-playback/v1-${category}.json`;
}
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

// v7 items append durationMs to v6 tuples; 0 means unknown. v6 items
// are [id, mediaUrl, firstSeenMs, flag, width, height] where flag is
// 'a' (anime), 'o' (other) or '' (null) and
// width/height are the probed dimensions (0 = unknown, URL segment
// decides); orientation is re-derived from the URL. Carrying the
// dimensions keeps retention eligibility identical between the
// full scan, incremental merge and read paths. v5 tuples and v4
// object items remain readable for rollback safety.
function decodeItem(item, version) {
  if (version === 5 || version === 6 || version === 7 || version === 8) {
    const expectedLength = version >= 7 ? 7 : version === 6 ? 6 : 4;
    if (!Array.isArray(item) || item.length !== expectedLength) return null;
    const [id, mediaUrl, firstSeenMs, flag, width, height, durationMs] = item;
    if (!Number.isSafeInteger(Number(id)) || Number(id) <= 0) return null;
    if (typeof mediaUrl !== 'string' || !mediaUrl) return null;
    if (!Number.isFinite(Number(firstSeenMs))) return null;
    if (!['a', 'o', ''].includes(flag)) return null;
    return {
      id: Number(id),
      mediaUrl,
      firstSeenAt: new Date(Number(firstSeenMs)).toISOString(),
      orientation: inferVideoOrientation(mediaUrl),
      classification: flag === 'a' ? 'anime' : flag === 'o' ? 'other' : null,
      width: Number(width) > 0 ? Number(width) : null,
      height: Number(height) > 0 ? Number(height) : null,
      durationMs: Number(durationMs) > 0 ? Number(durationMs) : null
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
      item.classification === 'anime' ? 'a' : item.classification === 'other' ? 'o' : '',
      Number(item.width) > 0 ? Number(item.width) : 0,
      Number(item.height) > 0 ? Number(item.height) : 0,
      Number(item.durationMs) > 0 ? Number(item.durationMs) : 0
    ])
  });
}

function cacheApi() {
  return globalThis.caches?.default || null;
}

async function cacheSnapshot(snapshot, bodyText = null, cacheUrl = SNAPSHOT_CACHE_URL) {
  const cache = cacheApi();
  if (!cache) return;
  await cache.put(cacheUrl, new Response(bodyText ?? JSON.stringify(snapshot), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=300'
    }
  })).catch(() => {});
}

function snapshotCacheMap(bucket) {
  let map = SNAPSHOT_CACHES.get(bucket);
  if (!map) {
    map = new Map();
    SNAPSHOT_CACHES.set(bucket, map);
  }
  return map;
}

async function readSnapshot(bucket, key = SNAPSHOT_KEY, cacheUrl = SNAPSHOT_CACHE_URL) {
  const caches = snapshotCacheMap(bucket);
  const cached = caches.get(key);
  const now = Date.now();
  if (cached?.expiresAt > now) return cached.snapshot;

  const cache = cacheApi();
  if (cache) {
    const response = await cache.match(cacheUrl).catch(() => null);
    if (response) {
      const snapshot = parseSnapshot(await response.json().catch(() => null));
      if (snapshot) {
        caches.set(key, { snapshot, expiresAt: now + SNAPSHOT_CACHE_TTL_MS });
        return snapshot;
      }
    }
  }

  const object = await bucket.get(key);
  if (!object) return null;
  const bodyText = await object.text();
  let parsed = null;
  try { parsed = JSON.parse(bodyText); } catch { parsed = null; }
  const snapshot = parseSnapshot(parsed);
  if (!snapshot) throw new Error('R2 active playback snapshot is invalid');
  caches.set(key, { snapshot, expiresAt: now + SNAPSHOT_CACHE_TTL_MS });
  void cacheSnapshot(snapshot, bodyText, cacheUrl);
  return snapshot;
}

export async function readFeedSnapshotPage(db, options, env = null) {
  // The bucket must be threaded in explicitly: the old db->env
  // registry was never populated, so this always returned null and
  // every page read fell back to the ~44k-row D1 full scan.
  const bucket = env?.DATA_BUCKET;
  if (!bucket) return null;
  const orientation = String(options.orientation || 'both');
  let snapshot = null;
  try {
    if (FEED_SNAPSHOT_CATEGORIES.includes(orientation)) {
      snapshot = await readSnapshot(
        bucket,
        categorySnapshotKey(orientation),
        categorySnapshotCacheUrl(orientation)
      ).catch(() => null);
    }
    if (!snapshot) snapshot = await readSnapshot(bucket);
  } catch (error) {
    console.error('r2-active-playback-read-failed', {
      error: String(error?.message || error)
    });
    return null;
  }
  if (!snapshot) return null;

  const limit = Math.max(0, Number(options.limit) || 0);
  if (!limit) return { items: [], nextCursor: null };
  // Snapshots published before a retention change may still hold
  // below-floor rows; never serve them.
  const hdItems = snapshot.items.filter((item) => isFeedEligibleVideo(
    item.mediaUrl, item.classification, item.firstSeenAt,
    Date.now(), item.width, item.height, item.durationMs));
  // Age split is re-checked at read time against now, so a video
  // leaves the recent feed the moment it crosses 30 days even if the
  // snapshot was published before the boundary.
  const candidates = orientation === 'both'
    ? hdItems
    : hdItems.filter((item) => matchesVideoOrientationFilter(
      item.mediaUrl, orientation, item.classification, item.firstSeenAt,
      Date.now(), item.width, item.height, item.durationMs));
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
    if (!isFeedEligibleVideo(
      mediaUrl, row?.classification, row?.firstSeenAt,
      Date.parse(generatedAt) || Date.now(), row?.width, row?.height, row?.durationMs)) continue;
    seen.add(id);
    items.push({
      id,
      mediaUrl,
      firstSeenAt: String(row?.firstSeenAt || ''),
      orientation: inferVideoOrientation(mediaUrl),
      classification: row?.classification === 'anime' || row?.classification === 'other' ? row.classification : null,
      width: Number(row?.width) > 0 ? Number(row.width) : null,
      height: Number(row?.height) > 0 ? Number(row.height) : null,
      durationMs: Number(row?.durationMs) > 0 ? Number(row.durationMs) : null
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
  const snapshotBody = encodeSnapshotBody(snapshot);
  // Publish the body before the marker: the marker is the checkpoint
  // (feedVersion/contentHash) later refreshes merge from and clear
  // dirty rows against, so it must never claim a version whose body
  // is not yet in R2. A crash between the two leaves a body newer
  // than the marker, which the incremental base check accepts.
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
  // Record the scan even when the snapshot body is unchanged so the
  // refresh throttle measures from the last scan, not the last change.
  // contentHash lets a later incremental refresh verify that an
  // older body (unchanged content, not rewritten) still matches the
  // checkpoint the marker claims.
  await bucket.put(SNAPSHOT_REFRESH_MARKER_KEY, '{}', {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
    customMetadata: {
      generatedAt: snapshot.generatedAt,
      contentHash: snapshot.contentHash,
      rowCount: String(snapshot.items.length),
      schemaVersion: String(SNAPSHOT_SCHEMA_VERSION),
      ...(feedVersion == null ? {} : { feedVersion: String(feedVersion) })
    }
  }).catch(() => {});
  const generatedMs = Date.parse(snapshot.generatedAt);
  prepareWeightedRows(snapshot.items, Number.isFinite(generatedMs) ? generatedMs : Date.now());
  snapshotCacheMap(bucket).set(SNAPSHOT_KEY, {
    snapshot,
    expiresAt: Date.now() + SNAPSHOT_CACHE_TTL_MS
  });
  await cacheSnapshot(snapshot, snapshotBody);
  const categoryCounts = await publishCategorySnapshots(bucket, snapshot);
  return { written: !unchanged, rowCount: snapshot.items.length, categoryCounts };
}

// Publish one snapshot object per category from the combined rows
// already in memory. Unchanged categories (same content hash, row
// count and UTC day) skip the R2 put; failures leave the previous
// category object in place and reads fall back to the combined one.
async function publishCategorySnapshots(bucket, snapshot) {
  const counts = {};
  const snapshotDay = snapshot.generatedAt.slice(0, 10);
  const generatedMs = Date.parse(snapshot.generatedAt);
  for (const category of FEED_SNAPSHOT_CATEGORIES) {
    // Each category feed includes ALL its videos (no
    // cap; resolution floors already narrowed it).
    // Vertical and horizontal split into recent (<=30
    // days since first collection) and past (>30 days);
    // anime is unchanged. Order here is by id; playback
    // order is a simple uniform shuffle by seed.
    const items = snapshot.items
      .filter((item) => feedSnapshotCategory(
        item.mediaUrl, item.classification, item.firstSeenAt,
        Number.isFinite(generatedMs) ? generatedMs : Date.now(),
        item.width, item.height, item.durationMs) === category)
      .sort((a, b) => a.id - b.id);
    counts[category] = items.length;
    try {
      const hash = await feedContentHash(items);
      const key = categorySnapshotKey(category);
      const existing = await bucket.head(key).catch(() => null);
      const unchanged = existing?.customMetadata?.contentHash === hash
        && Number(existing?.customMetadata?.rowCount) === items.length
        && Number(existing?.customMetadata?.schemaVersion) === SNAPSHOT_SCHEMA_VERSION
        && String(existing?.customMetadata?.generatedAt || '').slice(0, 10) === snapshotDay;
      const categorySnapshot = {
        schemaVersion: SNAPSHOT_SCHEMA_VERSION,
        contentHash: hash,
        generatedAt: snapshot.generatedAt,
        items
      };
      const body = encodeSnapshotBody(categorySnapshot);
      if (!unchanged) {
        await bucket.put(key, body, {
          httpMetadata: {
            contentType: 'application/json; charset=utf-8',
            cacheControl: 'private, max-age=300'
          },
          customMetadata: {
            contentHash: hash,
            rowCount: String(items.length),
            generatedAt: snapshot.generatedAt,
            schemaVersion: String(SNAPSHOT_SCHEMA_VERSION),
            category
          }
        });
      }
      const generatedMs = Date.parse(snapshot.generatedAt);
      prepareWeightedRows(items, Number.isFinite(generatedMs) ? generatedMs : Date.now());
      snapshotCacheMap(bucket).set(key, {
        snapshot: categorySnapshot,
        expiresAt: Date.now() + SNAPSHOT_CACHE_TTL_MS
      });
      await cacheSnapshot(categorySnapshot, body, categorySnapshotCacheUrl(category));
    } catch (error) {
      console.error('feed-category-snapshot-publish-failed', {
        category,
        error: String(error?.message || error)
      });
    }
  }
  return counts;
}

function metadataFeedVersion(object) {
  const value = object?.customMetadata?.feedVersion;
  return value != null && Number.isSafeInteger(Number(value)) ? Number(value) : null;
}

// One-row read of the dirty counter and the epoch recording started
// at. Pre-migration databases have no feed_dirty_epoch column (or no
// feed_dirty_version at all); those fall back to the version-only
// read / no version, which disables incremental recompute and dirty
// clearing but keeps the unchanged gate working where possible.
async function readFeedDirtyState(db) {
  try {
    const statement = db.prepare(
      'SELECT feed_dirty_version AS version, feed_dirty_epoch AS epoch'
      + ' FROM d1_maintenance_state WHERE id = 1'
    );
    if (typeof statement?.first === 'function') {
      const row = await statement.first();
      if (row && Number.isSafeInteger(Number(row.version))) {
        return {
          version: Number(row.version),
          epoch: row.epoch != null && Number.isSafeInteger(Number(row.epoch))
            ? Number(row.epoch)
            : null
        };
      }
      return { version: null, epoch: null };
    }
  } catch { /* fall through to the pre-migration read */ }
  try {
    const statement = db.prepare(
      'SELECT feed_dirty_version AS version FROM d1_maintenance_state WHERE id = 1'
    );
    if (typeof statement?.first === 'function') {
      const row = await statement.first();
      if (row && Number.isSafeInteger(Number(row.version))) {
        return { version: Number(row.version), epoch: null };
      }
    }
  } catch { /* no dirty tracking at all */ }
  return { version: null, epoch: null };
}

// Dirty rows are only cleared after a publish recorded their version
// as the checkpoint; a failed delete just leaves them to be
// recomputed (idempotently) by the next refresh.
async function clearFeedDirtyGroups(db, feedVersion) {
  if (feedVersion == null) return;
  try {
    await db.prepare(
      'DELETE FROM feed_dirty_groups INDEXED BY idx_feed_dirty_groups_seq WHERE seq <= ?1'
    )
      .bind(feedVersion)
      .run();
  } catch { /* leftover dirty rows are safe */ }
}

function logFeedSnapshotRefresh(mode, dirtyRows, rowCount) {
  console.log('feed-snapshot-refresh', { mode, dirtyRows, rowCount });
}

export async function refreshFeedSnapshot(env, generatedAt = new Date().toISOString()) {
  if (!env?.DB) return 0;
  const bucket = env?.DATA_BUCKET;
  const requestedAt = Date.parse(generatedAt);
  // Batch-apply R2-queued NG events before rebuilding so the new
  // snapshot excludes them. A successful apply forces this refresh
  // past the throttles below; failures (D1 limit) leave the events
  // pending and the refresh proceeds as before. The queue module
  // gates the R2 list to once a minute per isolate.
  const ngApplied = (await applyPendingVideoBlocks(env).catch(() => null))?.applied || 0;
  // Coalesce bursts in-isolate first so repeat calls in one isolate do not
  // even pay the R2 head checks.
  const last = LAST_REFRESH_BY_DB.get(env.DB);
  if (!ngApplied && last && Number.isFinite(requestedAt)
      && requestedAt - last.at >= 0
      && requestedAt - last.at < SNAPSHOT_REFRESH_MIN_INTERVAL_MS) {
    return last.rowCount;
  }
  let existingRowCount = 0;
  // Checkpoint recorded by the last publish: the marker trio when the
  // marker carries a feedVersion, otherwise the snapshot body's own
  // metadata (marker lost, or a crash between body and marker put on
  // a first publish). Incremental merges and dirty clearing are only
  // sound against this checkpoint.
  let checkpoint = null;
  let existingSnapshotDay = '';
  let existingSnapshotHash = '';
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
    if (!ngApplied && Number.isFinite(existingAt) && Number.isFinite(requestedAt)
        && requestedAt - existingAt >= 0
        && requestedAt - existingAt < SNAPSHOT_REFRESH_MIN_INTERVAL_MS) {
      return existingRowCount;
    }
    if (Number(existing?.customMetadata?.schemaVersion) === SNAPSHOT_SCHEMA_VERSION) {
      existingSnapshotDay = String(existing.customMetadata.generatedAt || '').slice(0, 10);
      existingSnapshotHash = String(existing.customMetadata.contentHash || '');
      const markerVersion = Number(marker?.customMetadata?.schemaVersion) === SNAPSHOT_SCHEMA_VERSION
        ? metadataFeedVersion(marker)
        : null;
      const snapshotVersion = metadataFeedVersion(existing);
      if (markerVersion != null) {
        checkpoint = {
          version: markerVersion,
          contentHash: String(marker.customMetadata.contentHash || ''),
          rowCount: Number(marker.customMetadata.rowCount) || 0
        };
      } else if (snapshotVersion != null) {
        checkpoint = {
          version: snapshotVersion,
          contentHash: existingSnapshotHash,
          rowCount: Number(existing.customMetadata.rowCount) || 0
        };
      }
    }
  }
  // Dirty-version gate: triggers bump feed_dirty_version only on
  // feed-relevant changes. If it matches the version recorded at the
  // last publish (same UTC day, so the daily freshness rewrite still
  // happens), the full scan would reproduce the same snapshot. The
  // epoch bounds incremental merges to checkpoints recorded after
  // dirty-group recording started.
  let feedVersion = null;
  let feedEpoch = null;
  if (bucket) {
    const state = await readFeedDirtyState(env.DB);
    feedVersion = state.version;
    feedEpoch = state.epoch;
  }
  const snapshotDay = String(generatedAt).slice(0, 10);
  const sameSnapshotDay = Boolean(existingSnapshotDay) && existingSnapshotDay === snapshotDay;
  if (bucket && feedVersion != null && checkpoint
      && feedVersion === checkpoint.version
      && sameSnapshotDay) {
    if (Number.isFinite(requestedAt)) {
      LAST_REFRESH_BY_DB.set(env.DB, { at: requestedAt, rowCount: existingRowCount });
    }
    logFeedSnapshotRefresh('skip', null, existingRowCount);
    return existingRowCount;
  }
  // A fallback read in this cycle already paid for the full scan and
  // primed its rows; publish from them instead of scanning again. The
  // primed TTL equals the refresh throttle, so reuse cannot serve rows
  // older than the throttle already allows. Primed rows carry the
  // feed_dirty_version captured before their scan, so the publish
  // records exactly that checkpoint; rows at or behind the current
  // checkpoint (or with no version against a known checkpoint) would
  // regress or erase it, so those fall through to the merge/scan.
  const primed = readPrimedActivePlaybackRows(env.DB);
  if (!ngApplied && primed && Number.isFinite(requestedAt)) {
    const primedAt = Date.parse(primed.generatedAt);
    const primedVersion = primed.feedVersion ?? null;
    const primedUsable = !(bucket && checkpoint
        && (primedVersion == null || primedVersion <= checkpoint.version))
      && !(bucket && feedVersion != null && primedVersion != null
        && primedVersion > feedVersion);
    if (primedUsable && Number.isFinite(primedAt)
        && requestedAt - primedAt >= 0
        && requestedAt - primedAt < SNAPSHOT_REFRESH_MIN_INTERVAL_MS) {
      const hdPrimedRows = primed.rows.filter(
        (row) => isFeedEligibleVideo(
          row?.mediaUrl, row?.classification, row?.firstSeenAt,
          Date.parse(primed.generatedAt) || Date.now(),
          row?.width, row?.height, row?.durationMs));
      const hash = await feedContentHash(hdPrimedRows);
      await publishFeedSnapshot(env, hdPrimedRows, hash, primed.generatedAt, primedVersion);
      if (bucket && feedEpoch != null) {
        await clearFeedDirtyGroups(env.DB, primedVersion);
      }
      LAST_REFRESH_BY_DB.set(env.DB, { at: primedAt, rowCount: hdPrimedRows.length });
      logFeedSnapshotRefresh('primed', null, hdPrimedRows.length);
      return hdPrimedRows.length;
    }
  }
  if (bucket && Number.isFinite(requestedAt)) {
    // Claim the scan before paying for it: the marker is otherwise only
    // written after the scan, so concurrent isolates can both pass the
    // head check and duplicate the ~42k-row full scan. Backdating the
    // claim leaves a one-minute single-flight window; if this scan fails,
    // a retry is only throttled for that minute, and publishFeedSnapshot
    // rewrites the marker with the real scan time on success. The claim
    // only backdates generatedAt: it preserves the checkpoint
    // feedVersion/contentHash/rowCount so a crash or concurrent reader
    // still sees the last published checkpoint, not a blank one.
    await bucket.put(SNAPSHOT_REFRESH_MARKER_KEY, '{}', {
      httpMetadata: { contentType: 'application/json; charset=utf-8' },
      customMetadata: {
        generatedAt: new Date(
          requestedAt - SNAPSHOT_REFRESH_MIN_INTERVAL_MS + 60_000
        ).toISOString(),
        ...((checkpoint?.contentHash || existingSnapshotHash)
          ? { contentHash: checkpoint?.contentHash || existingSnapshotHash }
          : {}),
        rowCount: String(checkpoint ? checkpoint.rowCount : existingRowCount),
        schemaVersion: String(SNAPSHOT_SCHEMA_VERSION),
        ...(checkpoint ? { feedVersion: String(checkpoint.version) } : {})
      }
    }).catch(() => {});
  }
  // Incremental recompute: when the checkpoint is inside the recorded
  // epoch, the snapshot is from today, and only a bounded number of
  // dirty-group rows accumulated, recompute just those groups and
  // merge them over the published snapshot. Anything unverifiable
  // falls through to the full scan below.
  let dirtyRows = null;
  if (bucket && feedVersion != null && feedEpoch != null && checkpoint
      && feedEpoch <= checkpoint.version
      && checkpoint.version < feedVersion
      && sameSnapshotDay) {
    try {
      const statement = env.DB.prepare(
        'SELECT COUNT(*) AS count FROM ('
        + 'SELECT 1 FROM feed_dirty_groups INDEXED BY idx_feed_dirty_groups_seq'
        + ' WHERE seq <= ?1 LIMIT '
        + `${SNAPSHOT_INCREMENTAL_MAX_DIRTY_ROWS + 1})`
      ).bind(feedVersion);
      const row = typeof statement?.first === 'function' ? await statement.first() : null;
      if (row && Number.isSafeInteger(Number(row.count))) dirtyRows = Number(row.count);
    } catch { dirtyRows = null; }
    if (dirtyRows != null && dirtyRows >= 1
        && dirtyRows <= SNAPSHOT_INCREMENTAL_MAX_DIRTY_ROWS) {
      let mergedRows = null;
      try {
        // Read the base body directly from R2, bypassing the isolate
        // and Cache API copies, which may lag the checkpoint.
        const object = await bucket.get(SNAPSHOT_KEY);
        const bodyText = object ? await object.text() : null;
        let parsed = null;
        try { parsed = bodyText ? JSON.parse(bodyText) : null; } catch { parsed = null; }
        const base = parseSnapshot(parsed);
        const bodyVersion = metadataFeedVersion(object);
        // The base must reflect the checkpoint: either its body was
        // published at or after the checkpoint version (crash between
        // body and marker put), or its content hash matches the
        // checkpoint exactly (unchanged content was not rewritten, so
        // the body predates the marker). Otherwise dirty rows up to
        // the checkpoint may already be cleared and the merge would
        // silently keep stale groups.
        const baseVerified = base
          && base.generatedAt.slice(0, 10) === snapshotDay
          && ((bodyVersion != null && bodyVersion >= checkpoint.version)
            || (checkpoint.contentHash
              && base.contentHash === checkpoint.contentHash
              && base.items.length === checkpoint.rowCount));
        if (baseVerified) {
          const scoped = await activePlaybackDirtyRowsStatement(env.DB, feedVersion).all();
          const dropIds = new Set();
          const winners = [];
          let scopedValid = true;
          for (const row of scoped?.results || []) {
            const id = Number(row?.id);
            if (!Number.isSafeInteger(id) || id <= 0) { scopedValid = false; break; }
            if (row.kind === 'member') {
              dropIds.add(id);
            } else if (row.kind === 'winner') {
              winners.push(row);
            } else {
              scopedValid = false;
              break;
            }
          }
          // Every winner belongs to a dirty group, so it must also be
          // in the drop set (current member or dirty subject).
          if (scopedValid && winners.every((row) => dropIds.has(Number(row.id))
              && typeof row.mediaUrl === 'string' && row.mediaUrl)) {
            mergedRows = base.items
              .filter((item) => !dropIds.has(item.id))
              .map((item) => ({
                id: item.id,
                mediaUrl: item.mediaUrl,
                firstSeenAt: item.firstSeenAt,
                classification: item.classification ?? null,
                width: item.width ?? null,
                height: item.height ?? null,
                durationMs: item.durationMs ?? null
              }));
            const seen = new Set(mergedRows.map((row) => row.id));
            for (const row of winners) {
              const id = Number(row.id);
              if (seen.has(id)) continue;
              seen.add(id);
              mergedRows.push({
                id,
                mediaUrl: String(row.mediaUrl),
                firstSeenAt: String(row.firstSeenAt || ''),
                classification: row.classification === 'anime' || row.classification === 'other'
                  ? row.classification
                  : null,
                width: row.width ?? null,
                height: row.height ?? null,
                durationMs: row.durationMs ?? null
              });
            }
            mergedRows.sort((a, b) => a.id - b.id);
          }
        }
      } catch (error) {
        console.error('feed-snapshot-incremental-failed', {
          error: String(error?.message || error)
        });
        mergedRows = null;
      }
      if (mergedRows) {
        mergedRows = mergedRows.filter(
          (row) => isFeedEligibleVideo(
            row.mediaUrl, row.classification, row.firstSeenAt,
            Date.parse(generatedAt) || Date.now(), row.width, row.height, row.durationMs));
        const hash = await feedContentHash(mergedRows);
        await publishFeedSnapshot(env, mergedRows, hash, generatedAt, feedVersion);
        primeActivePlaybackRows(env.DB, mergedRows, generatedAt, feedVersion);
        await clearFeedDirtyGroups(env.DB, feedVersion);
        if (Number.isFinite(requestedAt)) {
          LAST_REFRESH_BY_DB.set(env.DB, { at: requestedAt, rowCount: mergedRows.length });
        }
        logFeedSnapshotRefresh('incremental', dirtyRows, mergedRows.length);
        return mergedRows.length;
      }
    }
  }
  const result = await activePlaybackRowsStatement(env.DB).all();
  const rows = (result?.results || []).filter(
    (row) => isFeedEligibleVideo(
      row?.mediaUrl, row?.classification, row?.firstSeenAt,
      Date.parse(generatedAt) || Date.now(), row?.width, row?.height, row?.durationMs));
  const hash = await feedContentHash(rows);
  await publishFeedSnapshot(env, rows, hash, generatedAt, feedVersion);
  // Share this scan with the D1 fallback path so a snapshot-miss read
  // in the same cycle does not repeat the full active-video scan.
  primeActivePlaybackRows(env.DB, rows, generatedAt, feedVersion);
  if (bucket && feedEpoch != null) {
    await clearFeedDirtyGroups(env.DB, feedVersion);
  }
  const refreshedAt = Date.parse(generatedAt);
  if (Number.isFinite(refreshedAt)) {
    LAST_REFRESH_BY_DB.set(env.DB, { at: refreshedAt, rowCount: rows.length });
  }
  logFeedSnapshotRefresh('full', dirtyRows, rows.length);
  return rows.length;
}

export function invalidateFeedSnapshotCache(db, env = null) {
  const bucket = env?.DATA_BUCKET;
  if (bucket) SNAPSHOT_CACHES.delete(bucket);
  const cache = cacheApi();
  if (cache) {
    void cache.delete(SNAPSHOT_CACHE_URL).catch(() => {});
    for (const category of FEED_SNAPSHOT_CATEGORIES) {
      void cache.delete(categorySnapshotCacheUrl(category)).catch(() => {});
    }
  }
}

export { SNAPSHOT_KEY };
