import { loadMaterializedResponse } from './pages-response-store.js';
import { loadMaterializedR2Json, pagesR2ResponseKey, saveMaterializedR2Response } from './pages-response-r2.js';
import { normalizeStationheadSource } from '../../packages/sh-shared/stationhead-source.mjs';
import { boundedText as text } from './shared-utils.js';

export const STATIONHEAD_LIKES_DEFAULT_CADENCE_MS = 6 * 60 * 60_000;

function integer(value) {
  if (value == null || (typeof value === 'string' && !value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}

export function stationheadLikesModelKey(sourceValue) {
  const source = normalizeStationheadSource(sourceValue);
  return source ? `track-likes:${source}` : null;
}

export function stationheadLikeRanking(likes) {
  const rows = Array.isArray(likes) ? likes : Object.values(likes || {});
  const normalized = rows.map((row) => ({
    track_id: integer(row?.track_id),
    track_key: text(row?.track_key),
    spotify_id: text(row?.spotify_id),
    isrc: text(row?.isrc)?.toUpperCase() || null,
    title: text(row?.title),
    artist: text(row?.artist),
    thumbnail_url: text(row?.thumbnail_url, 2_048),
    like_count: integer(row?.like_count ?? row?.latest_like_count),
    observed_at: integer(row?.observed_at ?? row?.latest_observed_at),
  })).filter((row) => row.track_id != null && row.like_count != null);
  const latest = new Map();
  for (const row of normalized) {
    const previous = latest.get(row.track_id);
    if (!previous || (row.observed_at || 0) >= (previous.observed_at || 0)) latest.set(row.track_id, row);
  }
  return [...latest.values()]
    .sort((left, right) => (right.like_count - left.like_count)
      || ((right.observed_at || 0) - (left.observed_at || 0))
      || ((left.track_id || 0) - (right.track_id || 0)));
}

export async function publishStationheadLikesReadModel(
  r2,
  source,
  likes,
  observedAt = Date.now(),
  { cadenceMs = STATIONHEAD_LIKES_DEFAULT_CADENCE_MS, changed } = {},
) {
  const modelKey = stationheadLikesModelKey(source);
  if (!modelKey || typeof r2?.put !== 'function') return { published: false, reason: 'r2-unavailable' };
  const now = integer(observedAt) ?? Date.now();

  // Callers that already diffed like counts against their hot state
  // pass changed=false on no-change runs (the common 5-minute case).
  // A head check against the published object's updated_at metadata
  // then settles the cadence gate without loading the full ranking,
  // recomputing it, and stringifying old+new just to discard it.
  // Anything unverifiable (no object, no timestamp, no head support)
  // falls through to the full load/publish path below.
  if (changed === false && typeof r2.head === 'function') {
    const existingHead = await r2.head(pagesR2ResponseKey(modelKey));
    const publishedAt = integer(existingHead?.customMetadata?.updated_at);
    if (publishedAt != null) {
      if (now < publishedAt) return { published: false, reason: 'stale-observation' };
      if (now - publishedAt < cadenceMs) return { published: false, reason: 'cadence' };
    }
  }

  // A transient R2 read failure is not an empty ranking. Fail closed so
  // retries cannot overwrite newer data without checking its timestamp.
  const existing = await loadMaterializedR2Json(r2, modelKey);
  const previousAt = integer(existing?.updated_at);
  if (previousAt != null && now < previousAt) {
    return { published: false, reason: 'stale-observation', payload: existing };
  }
  let previousRanking = existing?.ranking || [];
  if (!existing && normalizeStationheadSource(source) === 'buddies') {
    // Seed the first source-scoped publication from the migration ranking so
    // tracks not played since the cutover retain their latest known counters.
    const response = await loadMaterializedResponse(r2, 'track-history-status');
    const legacy = response?.ok ? await response.json() : null;
    if (legacy?.ok && Array.isArray(legacy.ranking)) previousRanking = legacy.ranking;
  }
  const ranking = stationheadLikeRanking([
    ...previousRanking,
    ...(Array.isArray(likes) ? likes : Object.values(likes || {})),
  ]);
  const unchanged = JSON.stringify(Array.isArray(existing?.ranking) ? existing.ranking : [])
    === JSON.stringify(ranking);
  if (unchanged && previousAt != null && now >= previousAt && now - previousAt < cadenceMs) {
    return { published: false, reason: 'cadence', payload: existing };
  }

  const latestObservedAt = ranking.reduce(
    (maximum, row) => Math.max(maximum, integer(row.observed_at) || 0),
    0,
  ) || null;
  const payload = {
    ok: true,
    mode: 'likes',
    source: normalizeStationheadSource(source),
    updated_at: now,
    ranking_scope: 'all-time-latest-counter',
    ranking,
    ranking_summary: {
      track_count: ranking.length,
      latest_observed_at: latestObservedAt,
    },
  };
  const saved = await saveMaterializedR2Response(
    r2,
    modelKey,
    JSON.stringify(payload),
    200,
    {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=30, s-maxage=300, stale-while-revalidate=600',
    },
    now,
    Math.max(1, Math.floor(cadenceMs / 1000)),
    { model_key: modelKey, source: payload.source },
  );
  return { published: Boolean(saved), reason: saved ? 'updated' : 'r2-unavailable', payload };
}
