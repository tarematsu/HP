const STATUS_VIDEO_COUNTS_REFRESH = `INSERT INTO status_counts (
  id, total_videos, active_videos, active_mp4_videos, feed_videos, feed_mp4_videos,
  feed_vertical_videos, feed_horizontal_videos, feed_anime_videos,
  blocked_videos, death_videos, updated_at
)
WITH video_counts AS (
  SELECT COUNT(*) AS totalVideos,
         COALESCE(SUM(status = 'active'), 0) AS activeVideos,
         COALESCE(SUM(status = 'active' AND media_type = 'mp4'), 0) AS activeMp4Videos
    FROM videos
), feed AS (
  -- Independent per-category feeds; the legacy combined period is
  -- counted in the total only until the next sync migrates it.
  SELECT COUNT(*) AS feedVideos,
         COALESCE(SUM(video.media_type = 'mp4'), 0) AS feedMp4Videos,
         COALESCE(SUM(ranking.period = '24h:vertical'), 0) AS feedVerticalVideos,
         COALESCE(SUM(ranking.period = '24h:horizontal'), 0) AS feedHorizontalVideos,
         COALESCE(SUM(ranking.period = '24h:anime'), 0) AS feedAnimeVideos
    FROM ranking_entries AS ranking
    INNER JOIN videos AS video ON video.id = ranking.video_id
   WHERE ranking.period IN ('24h', '24h:vertical', '24h:horizontal', '24h:anime')
     AND video.status = 'active'
)
SELECT 1, totalVideos, activeVideos, activeMp4Videos, feedVideos, feedMp4Videos,
       feedVerticalVideos, feedHorizontalVideos, feedAnimeVideos, 0, 0, ?
  FROM video_counts CROSS JOIN feed
 WHERE true
ON CONFLICT(id) DO UPDATE SET
  total_videos=excluded.total_videos,
  active_videos=excluded.active_videos,
  active_mp4_videos=excluded.active_mp4_videos,
  feed_videos=excluded.feed_videos,
  feed_mp4_videos=excluded.feed_mp4_videos,
  feed_vertical_videos=excluded.feed_vertical_videos,
  feed_horizontal_videos=excluded.feed_horizontal_videos,
  feed_anime_videos=excluded.feed_anime_videos,
  updated_at=excluded.updated_at`;

const STATUS_EXCLUSION_COUNTS_REFRESH = `INSERT INTO status_counts (
  id, total_videos, active_videos, active_mp4_videos, feed_videos, feed_mp4_videos,
  blocked_videos, death_videos, updated_at
)
WITH blocked AS (
  SELECT COUNT(*) AS blockedVideos FROM video_blocklist
), death AS (
  SELECT COUNT(*) AS deathVideos FROM video_death_list
)
SELECT 1, 0, 0, 0, 0, 0, blockedVideos, deathVideos, ?
  FROM blocked CROSS JOIN death
 WHERE true
ON CONFLICT(id) DO UPDATE SET
  blocked_videos=excluded.blocked_videos,
  death_videos=excluded.death_videos,
  updated_at=excluded.updated_at`;

const STATUS_COUNTS_READ = `SELECT
  total_videos AS totalVideos,
  active_videos AS activeVideos,
  active_mp4_videos AS activeMp4Videos,
  feed_videos AS feedVideos,
  feed_mp4_videos AS feedMp4Videos,
  feed_vertical_videos AS feedVerticalVideos,
  feed_horizontal_videos AS feedHorizontalVideos,
  feed_anime_videos AS feedAnimeVideos,
  blocked_videos AS blockedVideos,
  death_videos AS deathVideos,
  dirty AS countsDirty,
  updated_at AS countsUpdatedAt
FROM status_counts WHERE id = 1`;

function prepareStatusVideoCountsRefresh(db, capturedAt) {
  return db.prepare(STATUS_VIDEO_COUNTS_REFRESH).bind(capturedAt);
}

function prepareStatusExclusionCountsRefresh(db, capturedAt) {
  return db.prepare(STATUS_EXCLUSION_COUNTS_REFRESH).bind(capturedAt);
}

export function emptyStatusCounts() {
  return {
    totalVideos: 0,
    activeVideos: 0,
    activeMp4Videos: 0,
    feedVideos: 0,
    feedMp4Videos: 0,
    feedVerticalVideos: 0,
    feedHorizontalVideos: 0,
    feedAnimeVideos: 0,
    blockedVideos: 0,
    deathVideos: 0,
    countsDirty: 1,
    countsUpdatedAt: null
  };
}

export function prepareStatusCountsRead(db) {
  return db.prepare(STATUS_COUNTS_READ);
}

export async function refreshStatusVideoCounts(db, capturedAt = new Date().toISOString()) {
  await prepareStatusVideoCountsRefresh(db, capturedAt).run();
}

export async function refreshStatusExclusionCounts(db, capturedAt = new Date().toISOString()) {
  await prepareStatusExclusionCountsRefresh(db, capturedAt).run();
}

export { STATUS_COUNTS_READ };
