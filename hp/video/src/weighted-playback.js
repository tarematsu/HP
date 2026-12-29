import {
  encodePlaybackCursor,
  parsePlaybackCursor
} from './playback-cursor.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const UINT32_RANGE = 4_294_967_296;
const MAX_CURSOR_KEY = 2_147_483_646;

// Simple uniform random (2026-12-29): the freshness
// point weights (5/3/2/1/0.5) are abolished. Every
// video in a category is equally likely, regardless
// of age; resolution floors already narrowed the feed.
export const FRESHNESS_WEIGHTS = Object.freeze([
  { maxAgeDays: Infinity, weight: 1 }
]);

function mix32(value) {
  let mixed = Number(value) >>> 0;
  mixed ^= mixed >>> 16;
  mixed = Math.imul(mixed, 0x7feb352d);
  mixed ^= mixed >>> 15;
  mixed = Math.imul(mixed, 0x846ca68b);
  mixed ^= mixed >>> 16;
  return mixed >>> 0;
}

function stableReferenceMs(nowMs = Date.now()) {
  const value = Number(nowMs);
  if (!Number.isFinite(value)) return Math.floor(Date.now() / DAY_MS) * DAY_MS;
  return Math.floor(value / DAY_MS) * DAY_MS;
}

export function freshnessWeight(firstSeenAt, nowMs = Date.now()) {
  const firstSeenMs = Date.parse(String(firstSeenAt || ''));
  if (!Number.isFinite(firstSeenMs)) return 1;
  const ageDays = Math.max(0, stableReferenceMs(nowMs) - firstSeenMs) / DAY_MS;
  for (const bucket of FRESHNESS_WEIGHTS) {
    if (ageDays <= bucket.maxAgeDays) return bucket.weight;
  }
  return 1;
}

export function seededPlaybackUnit(videoId, seed) {
  const id = Number(videoId) >>> 0;
  const seedValue = Number(seed) >>> 0;
  const seedMix = Math.imul(seedValue ^ 0x9e3779b9, 0x85ebca6b);
  const mixed = mix32((id + seedMix) >>> 0);
  return (mixed + 1) / (UINT32_RANGE + 1);
}

export function weightedPlaybackKey(videoId, firstSeenAt, seed, nowMs = Date.now(), exponent = null) {
  const unit = seededPlaybackUnit(videoId, seed);
  const weightedPriority = Math.pow(
    unit,
    Number.isFinite(exponent) ? exponent : 1 / freshnessWeight(firstSeenAt, nowMs),
  );
  return Math.min(
    MAX_CURSOR_KEY,
    Math.max(0, Math.floor((1 - weightedPriority) * MAX_CURSOR_KEY))
  );
}

function rowAfterCursor(row, cursor) {
  if (!cursor) return true;
  return row.shuffleKey > cursor.shuffleKey
    || (row.shuffleKey === cursor.shuffleKey && Number(row.id) > cursor.videoId);
}

export function buildWeightedPlaybackPage(rows, options = {}) {
  const limit = Math.max(0, Number(options.limit) || 0);
  if (!limit) return { rows: [], nextCursor: null };

  const cursor = parsePlaybackCursor(options.cursor);
  const referenceMs = stableReferenceMs(options.nowMs);
  // Retain only the page and one lookahead row. A max heap avoids sorting
  // and copying the entire feed for every new shuffle seed.
  const capacity = Math.floor(limit) + 1;
  const compare = (left, right) => left.shuffleKey - right.shuffleKey || left.id - right.id || left.order - right.order;
  const heap = [];
  let eligible = 0;
  let order = 0;
  for (const row of rows || []) {
    const candidate = {
      source: row,
      order: order++,
      id: Number(row.id),
      shuffleKey: weightedPlaybackKey(row.id, row.firstSeenAt, options.seed, referenceMs, row.weightExponent)
    };
    if (!rowAfterCursor(candidate, cursor)) continue;
    eligible += 1;
    if (heap.length < capacity) {
      heap.push(candidate);
      let index = heap.length - 1;
      while (index > 0) {
        const parent = Math.floor((index - 1) / 2);
        if (compare(heap[parent], heap[index]) >= 0) break;
        [heap[parent], heap[index]] = [heap[index], heap[parent]];
        index = parent;
      }
    } else if (compare(candidate, heap[0]) < 0) {
      heap[0] = candidate;
      let index = 0;
      while (index * 2 + 1 < heap.length) {
        let child = index * 2 + 1;
        if (child + 1 < heap.length && compare(heap[child + 1], heap[child]) > 0) child += 1;
        if (compare(heap[index], heap[child]) >= 0) break;
        [heap[index], heap[child]] = [heap[child], heap[index]];
        index = child;
      }
    }
  }
  const pageRows = heap.sort(compare).slice(0, limit).map(({ source, id, shuffleKey }) => ({
    ...source, id, shuffleKey
  }));
  const hasMore = eligible > limit;
  const last = pageRows.at(-1);
  return {
    rows: pageRows,
    nextCursor: hasMore && last ? encodePlaybackCursor(0, last) : null
  };
}

// Precompute per-row weight exponents once per snapshot so page builds avoid
// a Date.parse per candidate per request. Keys stay bit-identical: the
// exponent is exactly 1/freshnessWeight(firstSeenAt, referenceMs).
export function prepareWeightedRows(rows, nowMs = Date.now()) {
  const referenceMs = stableReferenceMs(nowMs);
  for (const row of rows || []) {
    if (row && typeof row === 'object') {
      row.weightExponent = 1 / freshnessWeight(row.firstSeenAt, referenceMs);
    }
  }
  return rows;
}
