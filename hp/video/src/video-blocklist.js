import {
  canonicalVideoKey,
  normalizeMediaHost,
  normalizeVideoUrl
} from './extractor.js';
import { mediaHostFor } from './source-locator.js';
import { refreshCompactedFeedSnapshot } from './source-feed-compacted.js';
import { queueVideoBlock } from './video-ng-queue.js';

const MAX_BODY_BYTES = 32768;
const MAX_BATCH_BLOCKS = 100;
const BLOCK_ACTION_HEADER = 'x-videoscraper-action';

export function ensurePlaybackExclusionTable() {
  return undefined;
}

export const ensureVideoBlocklistTable = ensurePlaybackExclusionTable;

export function isSameOriginPlaybackBlockRequest(request) {
  const requestUrl = new URL(request.url);
  const origin = request.headers.get('origin');
  if (!origin || origin !== requestUrl.origin) return false;

  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite && !['same-origin', 'none'].includes(fetchSite)) return false;
  return request.headers.get(BLOCK_ACTION_HEADER) === 'block';
}

export function normalizeExcludedMediaUrl(value, mediaHost = mediaHostFor()) {
  const host = normalizeMediaHost(mediaHost);
  const mediaUrl = normalizeVideoUrl(value, host);
  const canonicalKey = mediaUrl && canonicalVideoKey(mediaUrl, host);
  if (!mediaUrl || !canonicalKey) throw new Error('Invalid media URL');
  return { mediaUrl, canonicalKey };
}

async function readJsonBody(request) {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().startsWith('application/json')) {
    throw new Error('Content-Type must be application/json');
  }

  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) throw new Error('Request body is too large');

  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    throw new Error('Request body is too large');
  }
  return JSON.parse(text || '{}');
}

// Direct-D1 fallback for one normalized item, used only when no
// bucket is bound or the R2 put fails. Returns a per-item outcome:
// 'blocked' | 'already' | 'missing' | 'failed'.
async function blockOneViaDb(env, normalized) {
  let state;
  let results;
  let blockedAt;
  try {
    state = await env.DB.prepare(
      `WITH active_video AS (
         SELECT video.id, video.media_url AS mediaUrl, video.canonical_key AS canonicalKey
           FROM videos AS video
          WHERE video.status = 'active'
            AND video.canonical_key = ?
          LIMIT 1
       )
       SELECT EXISTS(
                SELECT 1 FROM video_blocklist WHERE canonical_key = ?
              ) AS alreadyBlocked,
              active_video.id,
              active_video.mediaUrl,
              active_video.canonicalKey
         FROM (SELECT 1) AS singleton
         LEFT JOIN active_video ON 1 = 1`
    ).bind(normalized.canonicalKey, normalized.canonicalKey).first();

    if (Number(state?.alreadyBlocked || 0) > 0) return { outcome: 'already', state };

    if (!state?.id) return { outcome: 'missing', state };

    blockedAt = new Date().toISOString();
    results = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO video_blocklist (canonical_key, media_url, video_id, blocked_at, reason)
         VALUES (?, ?, ?, ?, 'playback-block')
         ON CONFLICT(canonical_key) DO NOTHING`
      ).bind(state.canonicalKey, state.mediaUrl, state.id, blockedAt),
      env.DB.prepare(
        `UPDATE videos
            SET status = 'hidden'
          WHERE canonical_key = ?
            AND status <> 'hidden'`
      ).bind(state.canonicalKey),
      env.DB.prepare(
        `DELETE FROM ranking_entries WHERE video_id = ?`
      ).bind(state.id)
    ]);

    if (Number(results[0]?.meta?.changes || 0) === 0) {
      return { outcome: 'already', state };
    }
  } catch (error) {
    // D1 daily-limit / transient DB failures must not surface as a bare
    // 503 throw: the client queues the NG locally and retries later.
    console.error('blocked-video-db-failed', {
      error: String(error?.message || error)
    });
    return { outcome: 'failed' };
  }

  await refreshCompactedFeedSnapshot(env, blockedAt).catch((error) => {
    console.error('blocked-video-feed-snapshot-refresh-failed', {
      videoId: state.id,
      error: String(error?.message || error)
    });
  });

  return { outcome: 'blocked', state, blockedAt };
}

export async function blockPlaybackMedia(env, request, options = {}) {
  const hasAdminToken = Boolean(env.ADMIN_TOKEN)
    && request.headers.get('authorization') === `Bearer ${env.ADMIN_TOKEN}`;
  if (!options.trusted && !hasAdminToken && !isSameOriginPlaybackBlockRequest(request)) {
    return { status: 403, data: { ok: false, error: 'Request rejected' } };
  }

  let body;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    return { status: 400, data: { ok: false, error: String(error?.message || error) } };
  }

  // Single { mediaUrl } (legacy) or batch { mediaUrls: [...] } from
  // the client's pending-queue flush.
  const batch = Array.isArray(body.mediaUrls);
  const requestedUrls = batch
    ? body.mediaUrls.filter((value) => typeof value === 'string' && value)
      .slice(0, MAX_BATCH_BLOCKS)
    : [body.mediaUrl];
  if (!requestedUrls.length) {
    return { status: 400, data: { ok: false, error: 'Invalid media URL' } };
  }

  const items = [];
  const rejected = [];
  for (const mediaUrl of requestedUrls) {
    try {
      items.push({ mediaUrl, ...normalizeExcludedMediaUrl(mediaUrl, mediaHostFor(env)) });
    } catch {
      rejected.push(mediaUrl);
    }
  }
  if (!batch && rejected.length) {
    return { status: 400, data: { ok: false, error: 'Invalid media URL' } };
  }

  // R2-first: registration succeeds even while D1 is over its daily
  // limit. Pending events are batch-applied to D1 by the snapshot
  // refresh (triggered right after this response, in the background)
  // and the hourly cron. All items queue in parallel, so a batch
  // costs one round trip plus parallel R2 puts.
  const queuedAt = new Date().toISOString();
  const accepted = [];
  const unqueued = [];
  await Promise.all(items.map(async (item) => {
    try {
      if (await queueVideoBlock(env, {
        canonicalKey: item.canonicalKey,
        mediaUrl: item.mediaUrl,
        blockedAt: queuedAt
      })) {
        accepted.push(item);
        return;
      }
    } catch (error) {
      console.error('blocked-video-r2-queue-failed', {
        error: String(error?.message || error)
      });
    }
    unqueued.push(item);
  }));

  // Direct D1 fallback for whatever R2 could not take.
  const failed = [];
  let singleDbResult = null;
  for (const item of unqueued) {
    const result = await blockOneViaDb(env, item);
    singleDbResult = result;
    if (result.outcome === 'blocked' || result.outcome === 'already') {
      accepted.push(item);
    } else if (result.outcome === 'missing') {
      rejected.push(item.mediaUrl);
    } else {
      failed.push(item.mediaUrl);
    }
  }

  if (!batch) {
    const item = items[0];
    if (accepted.length && unqueued.length === 0) {
      return {
        status: 200,
        data: {
          ok: true,
          blocked: true,
          queued: true,
          canonicalKey: item.canonicalKey,
          blockedAt: queuedAt
        }
      };
    }
    if (singleDbResult?.outcome === 'already') {
      return {
        status: 200,
        data: { ok: true, alreadyBlocked: true, canonicalKey: item.canonicalKey }
      };
    }
    if (singleDbResult?.outcome === 'missing') {
      return { status: 404, data: { ok: false, error: 'Video is not active' } };
    }
    if (singleDbResult?.outcome === 'blocked') {
      return {
        status: 200,
        data: {
          ok: true,
          blocked: true,
          videoId: singleDbResult.state.id,
          canonicalKey: singleDbResult.state.canonicalKey,
          blockedAt: singleDbResult.blockedAt,
          statusCountsRefreshed: true
        }
      };
    }
    return {
      status: 503,
      data: { ok: false, error: 'NG registration temporarily unavailable', retryable: true }
    };
  }

  return {
    status: failed.length && !accepted.length ? 503 : 200,
    data: {
      ok: failed.length === 0,
      blocked: accepted.length > 0,
      queued: true,
      accepted: accepted.map((item) => item.mediaUrl),
      rejected,
      failed,
      retryable: failed.length > 0,
      blockedAt: queuedAt
    }
  };
}
