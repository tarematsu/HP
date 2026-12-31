const VIDEO_DIMENSION_SEGMENT = /(?:^|\/)(\d{2,5})x(\d{2,5})(?=\/|$)/gi;
const VIDEO_FILTERS = new Set([
  'vertical', 'horizontal', 'anime', 'both',
  'vertical-past', 'horizontal-past'
]);

export function normalizeVideoOrientationFilter(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (VIDEO_FILTERS.has(normalized)) return normalized;
  if (normalized === 'vertical-720' || normalized === 'vertical-1080') return 'vertical';
  if (normalized === 'horizontal-720' || normalized === 'horizontal-1080') return 'horizontal';
  return 'both';
}

function absoluteUrlPathname(value) {
  const raw = String(value || '');
  const schemeEnd = raw.indexOf('://');
  if (schemeEnd <= 0) return null;

  const authorityStart = schemeEnd + 3;
  const pathStart = raw.indexOf('/', authorityStart);
  const queryStart = raw.indexOf('?', authorityStart);
  const hashStart = raw.indexOf('#', authorityStart);
  let authorityEnd = raw.length;
  if (pathStart >= 0) authorityEnd = Math.min(authorityEnd, pathStart);
  if (queryStart >= 0) authorityEnd = Math.min(authorityEnd, queryStart);
  if (hashStart >= 0) authorityEnd = Math.min(authorityEnd, hashStart);
  if (authorityEnd <= authorityStart) return null;
  if (pathStart < 0 || pathStart > authorityEnd) return '/';

  let pathEnd = raw.length;
  if (queryStart > pathStart) pathEnd = Math.min(pathEnd, queryStart);
  if (hashStart > pathStart) pathEnd = Math.min(pathEnd, hashStart);
  return raw.slice(pathStart, pathEnd);
}

export function inferVideoDimensions(mediaUrl) {
  const pathname = absoluteUrlPathname(mediaUrl);
  if (pathname === null) return null;

  VIDEO_DIMENSION_SEGMENT.lastIndex = 0;
  let match = null;
  let candidate;
  while ((candidate = VIDEO_DIMENSION_SEGMENT.exec(pathname)) !== null) {
    match = candidate;
  }
  if (!match) return null;

  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

// HD floor for the playback feed: long edge >= 1280 and short
// edge >= 720 (1280x720 / 720x1280 pass; 854x480, 720x720 and
// 1280x544 do not). Metadata dimensions win when present, else the
// URL dimension segment; unconfirmable resolution is not HD.
export function isHdVideoDimensions(width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return false;
  }
  return Math.max(w, h) >= 1280 && Math.min(w, h) >= 720;
}

export function isHdVideo(mediaUrl, width = null, height = null) {
  if (Number(width) > 0 && Number(height) > 0) {
    return isHdVideoDimensions(width, height);
  }
  const dimensions = inferVideoDimensions(mediaUrl);
  return dimensions
    ? isHdVideoDimensions(dimensions.width, dimensions.height)
    : false;
}

// Near-Full-HD floor for the past feeds: long edge >= 1800 and
// short edge >= 1000, i.e. Full HD (1920x1080) with a small
// tolerance so slightly-off crops survive (1920x1078, 1916x1080,
// 1078x1920, 1080x1918 pass; 1280x720, 720x1280, 1080x1440 and
// 896x1920 do not). Same dimension source and unknown-resolution
// rule as the HD floor.
export const NEAR_FULL_HD_MIN_LONG_EDGE = 1800;
export const NEAR_FULL_HD_MIN_SHORT_EDGE = 1000;

export function isNearFullHdVideoDimensions(width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return false;
  }
  return Math.max(w, h) >= NEAR_FULL_HD_MIN_LONG_EDGE
    && Math.min(w, h) >= NEAR_FULL_HD_MIN_SHORT_EDGE;
}

export function isNearFullHdVideo(mediaUrl, width = null, height = null) {
  if (Number(width) > 0 && Number(height) > 0) {
    return isNearFullHdVideoDimensions(width, height);
  }
  const dimensions = inferVideoDimensions(mediaUrl);
  return dimensions
    ? isNearFullHdVideoDimensions(dimensions.width, dimensions.height)
    : false;
}

// Strict Full HD, kept for callers/tests that name it explicitly.
export function isFullHdVideoDimensions(width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return false;
  }
  return Math.max(w, h) >= 1920 && Math.min(w, h) >= 1080;
}

export function isFullHdVideo(mediaUrl, width = null, height = null) {
  if (Number(width) > 0 && Number(height) > 0) {
    return isFullHdVideoDimensions(width, height);
  }
  const dimensions = inferVideoDimensions(mediaUrl);
  return dimensions
    ? isFullHdVideoDimensions(dimensions.width, dimensions.height)
    : false;
}

export function inferVideoOrientation(mediaUrl) {
  const dimensions = inferVideoDimensions(mediaUrl);
  return dimensions && dimensions.height > dimensions.width ? 'vertical' : 'horizontal';
}

// Recent feeds hold videos first collected within the last 7 days;
// past feeds hold everything older. first_seen_at is the collection
// time, so a video moves recent -> past exactly 7 days after it was
// first collected, regardless of later re-collection.
export const FEED_RECENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
// Anime keeps only duration > 61s; known duration <= 61000 is ineligible.
// Unknown duration is kept until metadata probing fills duration_ms.
export const ANIME_MIN_DURATION_MS = 61000;

export function isRecentFeedItem(firstSeenAt, nowMs = Date.now()) {
  const seenMs = Date.parse(firstSeenAt || '');
  return Number.isFinite(seenMs) && seenMs >= nowMs - FEED_RECENT_WINDOW_MS;
}

// Single retention rule (2026-12-29): recent vertical/horizontal
// (first collected within 7 days, or age unknown) keep every
// resolution; past vertical/horizontal keep near-Full-HD only;
// anime keeps HD or above and duration > 61s at any age. Known anime
// durations <= 61000ms are below its floor; unknown durations are kept.
// Everything below its floor
// is excluded from every feed and deleted from D1 by the
// retention purge.
export function isFeedEligibleVideo(
  mediaUrl, classification = null, firstSeenAt = null,
  nowMs = Date.now(), width = null, height = null, durationMs = null
) {
  if (classification === 'anime') {
    const duration = Number(durationMs);
    return isHdVideo(mediaUrl, width, height)
      && !(Number.isFinite(duration) && duration > 0 && duration <= ANIME_MIN_DURATION_MS);
  }
  if (firstSeenAt == null || isRecentFeedItem(firstSeenAt, nowMs)) {
    return true;
  }
  return isNearFullHdVideo(mediaUrl, width, height);
}

export function matchesVideoOrientationFilter(
  mediaUrl, filter, classification = null, firstSeenAt = null, nowMs = Date.now(),
  width = null, height = null, durationMs = null
) {
  const normalized = normalizeVideoOrientationFilter(filter);
  // Retention lives here so every read path (category snapshot,
  // combined snapshot, D1 fallback) enforces it even against
  // snapshots published before a floor change.
  if (normalized === 'both') {
    return isFeedEligibleVideo(mediaUrl, classification, firstSeenAt, nowMs, width, height, durationMs);
  }
  if (normalized === 'anime') {
    return classification === 'anime'
      && isFeedEligibleVideo(mediaUrl, classification, firstSeenAt, nowMs, width, height, durationMs);
  }
  if (classification === 'anime') return false;
  const past = normalized.endsWith('-past');
  if (past && !isNearFullHdVideo(mediaUrl)) return false;
  const orientation = past ? normalized.slice(0, -'-past'.length) : normalized;
  if (inferVideoOrientation(mediaUrl) !== orientation) return false;
  // Without a first-seen time the age split cannot be decided; treat
  // the item as recent so it never leaks into a past feed.
  return past ? !isRecentFeedItem(firstSeenAt, nowMs) && firstSeenAt != null
    : firstSeenAt == null || isRecentFeedItem(firstSeenAt, nowMs);
}

// Independent playback feeds: vertical / horizontal / anime each form
// their own feed (own ranking period and snapshot), capped separately,
// because the target videos differ per category.
export const FEED_CATEGORIES = ['vertical', 'horizontal', 'anime'];
// Snapshot-level categories: vertical/horizontal split by collection
// age. Ranking-entry periods stay on FEED_CATEGORIES (no D1 change);
// the age split lives only in R2 snapshots and read-time filtering.
export const FEED_SNAPSHOT_CATEGORIES = [
  'vertical', 'horizontal', 'vertical-past', 'horizontal-past', 'anime'
];

// Returns null when the item is below its retention floor (past
// vertical/horizontal = near-Full-HD only, anime = HD and >61s,
// recent vertical/horizontal = every resolution), so category
// snapshots never publish it. The combined snapshot is the eligible superset;
// read-time filtering enforces the same rule.
export function feedSnapshotCategory(mediaUrl, classification, firstSeenAt, nowMs, width = null, height = null, durationMs = null) {
  if (!isFeedEligibleVideo(mediaUrl, classification, firstSeenAt, nowMs, width, height, durationMs)) {
    return null;
  }
  if (classification === 'anime') return 'anime';
  const orientation = inferVideoOrientation(mediaUrl);
  return isRecentFeedItem(firstSeenAt, nowMs)
    ? orientation
    : `${orientation}-past`;
}
export const LEGACY_FEED_PERIOD = '24h';

export function videoFeedCategory(mediaUrl, classification = null) {
  if (classification === 'anime') return 'anime';
  return inferVideoOrientation(mediaUrl) === 'vertical' ? 'vertical' : 'horizontal';
}

export function feedPeriodForCategory(category) {
  return `${LEGACY_FEED_PERIOD}:${category}`;
}

export const FEED_PERIODS = FEED_CATEGORIES.map(feedPeriodForCategory);
