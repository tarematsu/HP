const ORIENTATIONS = new Set([
  'vertical', 'horizontal', 'anime', 'vertical-past', 'horizontal-past'
]);
const LEGACY_ORIENTATION_MAP = Object.freeze({
  'vertical-720': 'vertical',
  'vertical-1080': 'vertical',
  'horizontal-720': 'horizontal',
  'horizontal-1080': 'horizontal',
  both: 'vertical'
});

export function normalizeOrientation(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (ORIENTATIONS.has(normalized)) return normalized;
  return LEGACY_ORIENTATION_MAP[normalized] || 'vertical';
}

export function inferVideoDimensions(mediaUrl) {
  let pathname;
  try {
    pathname = new URL(mediaUrl).pathname;
  } catch {
    return null;
  }

  const matches = [...pathname.matchAll(/(?:^|\/)(\d{2,5})x(\d{2,5})(?=\/|$)/gi)];
  const match = matches.at(-1);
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

export function matchesOrientation(mediaUrl, category, classification = null) {
  const normalized = normalizeOrientation(category);
  if (normalized === 'anime') return classification === 'anime';
  return classification !== 'anime' && inferVideoOrientation(mediaUrl) === normalized;
}

export function orientationLockForCategory(category) {
  if (!ORIENTATIONS.has(String(category || '').trim().toLowerCase())) return null;
  const normalized = normalizeOrientation(category);
  if (normalized === 'vertical' || normalized === 'vertical-past') return 'portrait-primary';
  if (normalized === 'horizontal' || normalized === 'horizontal-past' || normalized === 'anime') return 'landscape-primary';
  return null;
}
