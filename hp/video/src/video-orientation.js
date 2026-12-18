const VIDEO_DIMENSION_SEGMENT = /(?:^|\/)(\d{2,5})x(\d{2,5})(?=\/|$)/gi;
const VIDEO_FILTERS = new Set(['vertical', 'horizontal', 'anime', 'both']);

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

export function inferVideoOrientation(mediaUrl) {
  const dimensions = inferVideoDimensions(mediaUrl);
  return dimensions && dimensions.height > dimensions.width ? 'vertical' : 'horizontal';
}

export function matchesVideoOrientationFilter(mediaUrl, filter, classification = null) {
  const normalized = normalizeVideoOrientationFilter(filter);
  if (normalized === 'both') return true;
  if (normalized === 'anime') return classification === 'anime';
  return classification !== 'anime' && inferVideoOrientation(mediaUrl) === normalized;
}

// Independent playback feeds: vertical / horizontal / anime each form
// their own feed (own ranking period and snapshot), capped separately,
// because the target videos differ per category.
export const FEED_CATEGORIES = ['vertical', 'horizontal', 'anime'];
export const LEGACY_FEED_PERIOD = '24h';

export function videoFeedCategory(mediaUrl, classification = null) {
  if (classification === 'anime') return 'anime';
  return inferVideoOrientation(mediaUrl) === 'vertical' ? 'vertical' : 'horizontal';
}

export function feedPeriodForCategory(category) {
  return `${LEGACY_FEED_PERIOD}:${category}`;
}

export const FEED_PERIODS = FEED_CATEGORIES.map(feedPeriodForCategory);
