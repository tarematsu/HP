// Single source for the active-playback feed query. The R2 snapshot
// refresh (feed-snapshot.js) and the D1 fallback page
// (active-playback-feed.js) previously carried byte-identical copies of
// this SQL (differing only in the id alias) and each ran the full
// active-video + metadata join scan (~34k D1 rows read: one index row
// plus one metadata probe per active video) whenever both paths fired
// in one refresh cycle. They now share the statement, and a refresh
// scan primes the rows here so a fallback read in the same cycle
// reuses them instead of scanning again.
//
// The dirty variant below recomputes only the variant groups recorded
// in feed_dirty_groups (see migration 202612180500) up to a bound
// feed_dirty_version, so a snapshot refresh can merge those groups
// over the published snapshot instead of rescanning every active
// video. Both queries share the compatible/ranked window template so
// duration-split and winner selection cannot drift apart.

// Duration compatibility split + per-group winner ranking, shared by
// the full scan and the dirty-group scoped scan. Expects a candidates
// CTE with id/mediaUrl/firstSeenAt/classification/status/groupKey/
// durationMs/width/height/bitrateBps/sizeBytes/referenceDuration.
const COMPATIBLE_RANKED_SQL = `     compatible AS (
       SELECT *,
              CASE
                WHEN referenceDuration IS NOT NULL AND durationMs IS NOT NULL
                  AND ABS(durationMs - referenceDuration) > MAX(1000, referenceDuration * 0.02)
                THEN groupKey || ':duration:' || CAST(durationMs / 1000 AS INTEGER)
                ELSE groupKey
              END AS playbackGroupKey
         FROM candidates
        WHERE width IS NULL OR height IS NULL
           OR (MAX(width, height) >= 1280 AND MIN(width, height) >= 720)
     ),
     ranked AS (
       SELECT id, mediaUrl, firstSeenAt, classification, status, width, height,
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
`;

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
${COMPATIBLE_RANKED_SQL}     SELECT id, mediaUrl, firstSeenAt, classification, width, height
       FROM ranked
      WHERE variantRank = 1 AND status = 'active'
      ORDER BY id`;

// Scoped recompute of the groups dirtied at or before ?1 (a
// feed_dirty_version). Named groups resolve their current members
// through idx_video_metadata_variant_group; singleton groups
// ('video:<id>') resolve the subject video directly and only count
// while it still has no variant group. Returns winner rows
// (kind='winner', the groups' new feed rows) plus member rows
// (kind='member': every current member of a dirty named group and
// every dirty subject id), which is exactly the set of base-snapshot
// rows the merge must drop before adding the winners back.
// CROSS JOIN + INDEXED BY pin the join order: without them the
// planner scans videos/video_metadata and probes the materialized
// dirty set, which is the full scan this query exists to avoid.
export const ACTIVE_PLAYBACK_DIRTY_ROWS_SQL = `WITH dirty AS MATERIALIZED (
       SELECT group_key AS groupKey, video_id AS videoId
         FROM feed_dirty_groups INDEXED BY idx_feed_dirty_groups_seq
        WHERE seq <= ?1
     ),
     dirty_groups AS MATERIALIZED (
       SELECT DISTINCT groupKey FROM dirty
     ),
     members AS (
       SELECT metadata.video_id AS id
         FROM dirty_groups
         CROSS JOIN video_metadata AS metadata
           INDEXED BY idx_video_metadata_variant_group
           ON metadata.variant_group_key = dirty_groups.groupKey
       UNION
       SELECT videoId AS id FROM dirty
     ),
     scoped AS (
       SELECT video.id AS id,
              video.media_url AS mediaUrl,
              video.first_seen_at AS firstSeenAt,
              metadata.classification AS classification,
              video.status AS status,
              metadata.variant_group_key AS groupKey,
              metadata.duration_ms AS durationMs,
              metadata.width AS width,
              metadata.height AS height,
              metadata.bitrate_bps AS bitrateBps,
              metadata.size_bytes AS sizeBytes
         FROM dirty_groups
         CROSS JOIN video_metadata AS metadata
           INDEXED BY idx_video_metadata_variant_group
           ON metadata.variant_group_key = dirty_groups.groupKey
         CROSS JOIN videos AS video ON video.id = metadata.video_id
        WHERE video.status = 'active'
       UNION ALL
       SELECT video.id AS id,
              video.media_url AS mediaUrl,
              video.first_seen_at AS firstSeenAt,
              metadata.classification AS classification,
              video.status AS status,
              'video:' || video.id AS groupKey,
              metadata.duration_ms AS durationMs,
              metadata.width AS width,
              metadata.height AS height,
              metadata.bitrate_bps AS bitrateBps,
              metadata.size_bytes AS sizeBytes
         FROM dirty
         CROSS JOIN videos AS video ON video.id = dirty.videoId
         LEFT JOIN video_metadata AS metadata ON metadata.video_id = video.id
        WHERE dirty.groupKey = 'video:' || dirty.videoId
          AND video.status = 'active'
          AND metadata.variant_group_key IS NULL
     ),
     candidates AS (
       SELECT *,
              FIRST_VALUE(durationMs) OVER (
                PARTITION BY groupKey
                ORDER BY
                  COALESCE(width, 0) * COALESCE(height, 0) DESC,
                  COALESCE(height, 0) DESC,
                  COALESCE(bitrateBps, 0) DESC,
                  COALESCE(sizeBytes, 0) DESC,
                  id ASC
              ) AS referenceDuration
         FROM scoped
     ),
${COMPATIBLE_RANKED_SQL}     SELECT 'winner' AS kind, id, mediaUrl, firstSeenAt, classification, width, height
       FROM ranked
      WHERE variantRank = 1 AND status = 'active'
     UNION ALL
     SELECT 'member' AS kind, id, NULL AS mediaUrl, NULL AS firstSeenAt, NULL AS classification,
            NULL AS width, NULL AS height
       FROM members
     ORDER BY kind, id`;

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

export function activePlaybackDirtyRowsStatement(db, feedVersion) {
  return db.prepare(ACTIVE_PLAYBACK_DIRTY_ROWS_SQL).bind(feedVersion);
}

// Called by the snapshot refresh after its (throttled) full scan, and
// by the D1 fallback after its own scan. generatedAt anchors expiry
// so rows captured for an older snapshot cannot be served as fresh
// fallback data. feedVersion is the feed_dirty_version captured
// before the scan, so publishing primed rows can record exactly the
// checkpoint they reflect (and clear dirty rows up to it) instead of
// claiming changes that landed during or after the scan.
export function primeActivePlaybackRows(db, rows, generatedAt, feedVersion = null) {
  if (!usableDb(db) || !Array.isArray(rows)) return;
  const generatedMs = Date.parse(String(generatedAt || ''));
  const baseMs = Number.isFinite(generatedMs) ? generatedMs : Date.now();
  primedRowsByDb.set(db, {
    rows,
    generatedAt: new Date(baseMs).toISOString(),
    expiresAt: baseMs + PRIMED_ROWS_TTL_MS,
    feedVersion: Number.isSafeInteger(Number(feedVersion)) && feedVersion != null
      ? Number(feedVersion)
      : null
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
