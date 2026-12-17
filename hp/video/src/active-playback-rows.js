// Single source for the active-playback feed query. The R2 snapshot
// refresh (feed-snapshot.js) and the D1 fallback page
// (active-playback-feed.js) previously carried byte-identical copies of
// this SQL (differing only in the id alias) and each ran the full
// active-video + metadata join scan (~34k D1 rows read: one index row
// plus one metadata probe per active video) whenever both paths fired
// in one refresh cycle. They now share the statement, and a refresh
// scan primes the rows here so a fallback read in the same cycle
// reuses them instead of scanning again.
export const ACTIVE_PLAYBACK_ROWS_SQL = `WITH candidates AS (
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
      ORDER BY id`;

// Matches the fallback/snapshot cache TTLs: primed rows are never
// served older than the caches they replace already allowed.
const PRIMED_ROWS_TTL_MS = 5 * 60_000;
const primedRowsByDb = new WeakMap();

function usableDb(db) {
  return db && (typeof db === 'object' || typeof db === 'function');
}

export function activePlaybackRowsStatement(db) {
  return db.prepare(ACTIVE_PLAYBACK_ROWS_SQL);
}

// Called by the snapshot refresh after its (throttled) full scan.
// generatedAt anchors expiry so rows captured for an older snapshot
// cannot be served as fresh fallback data.
export function primeActivePlaybackRows(db, rows, generatedAt) {
  if (!usableDb(db) || !Array.isArray(rows)) return;
  const generatedMs = Date.parse(String(generatedAt || ''));
  const baseMs = Number.isFinite(generatedMs) ? generatedMs : Date.now();
  primedRowsByDb.set(db, {
    rows,
    generatedAt: new Date(baseMs).toISOString(),
    expiresAt: baseMs + PRIMED_ROWS_TTL_MS
  });
}

export function readPrimedActivePlaybackRows(db) {
  if (!usableDb(db)) return null;
  const primed = primedRowsByDb.get(db);
  if (!primed || primed.expiresAt <= Date.now()) return null;
  return primed;
}

export function invalidatePrimedActivePlaybackRows(db) {
  if (usableDb(db)) primedRowsByDb.delete(db);
}
