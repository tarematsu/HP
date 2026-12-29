import { readFeedState } from './d1-compaction.js';
import { normalizeVideoMetadataPayload, persistPendingVideoMetadata, persistVideoMetadata } from './video-metadata.js';
import {
  enqueueManualImportJob,
  failManualImportJob,
  MANUAL_IMPORT_SYNC_LIMIT
} from './manual-import-jobs.js';
import { publishManualImportJob } from './manual-import-queue.js';
import { MANUAL_IMPORT_MAX_URLS } from './manual-import-limits.js';
import { persistMergedFeed } from './source-feed.js';
import { finalizeCompactedFeed } from './source-feed-compacted.js';
import {
  normalizeSourceFeedItems,
  sourceMediaHost
} from './source-feed-normalization.js';

const MAX_SOURCE_URL_LENGTH = 2048;
const DEFAULT_IMPORT_SOURCE_URL = 'https://example.invalid/manual-import';

function diagnosticErrorText(error) {
  return String(error?.message || error)
    .replace(/Bearer\s+[^\s,;]+/gi, 'Bearer [redacted]')
    .replace(/((?:token|secret|password|authorization)\s*[=:]\s*)[^\s,;]+/gi, '$1[redacted]')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 300);
}

function intValue(value, fallback, min, max) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function sanitizeHttpsSourceUrl(value) {
  const raw = String(value || '').trim();
  if (!raw || raw.length > MAX_SOURCE_URL_LENGTH) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return null;
    url.username = '';
    url.password = '';
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

export function normalizeImportSourceUrl(value) {
  return sanitizeHttpsSourceUrl(value || DEFAULT_IMPORT_SOURCE_URL);
}

export async function runManualImport(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return { status: 400, data: { ok: false, error: 'Invalid JSON' } };
  }

  if (!Array.isArray(body.urls)) {
    return { status: 400, data: { ok: false, error: 'urls must be an array' } };
  }
  const maxVideos = intValue(
    env.MAX_VIDEOS,
    MANUAL_IMPORT_MAX_URLS,
    1,
    MANUAL_IMPORT_MAX_URLS
  );
  if (body.urls.length > maxVideos) {
    return {
      status: 413,
      data: { ok: false, error: `At most ${maxVideos} URLs are allowed` }
    };
  }

  let metadata = body.metadata == null ? [] : normalizeVideoMetadataPayload({ items: body.metadata });
  if (body.metadata != null && (!metadata || metadata.some((item) => !body.urls.includes(item.url)))) {
    return { status: 400, data: { ok: false, error: 'Invalid native video metadata' } };
  }
  if (body.classification != null) {
    // X accounts whose whole media tab is classified anime.
    const animeSourceAccounts = ['KaiyoYagi', 'adult_witch'];
    if (body.classification !== 'anime' || !animeSourceAccounts.includes(body.sourceAccount) ||
        normalizeImportSourceUrl(body.sourceUrl) !== `https://x.com/${body.sourceAccount}/media`) {
      return { status: 400, data: { ok: false, error: 'Invalid source classification' } };
    }
    const classifiedUrls = normalizeSourceFeedItems(body.urls, sourceMediaHost(env));
    if (!classifiedUrls.length) {
      return { status: 400, data: { ok: false, error: 'X anime import contains no playable video URLs' } };
    }
    const classified = classifiedUrls.map(({ url }) => {
      const parsed = new URL(url);
      const segments = parsed.pathname.split('/').filter(Boolean);
      const marker = segments.findIndex((part) =>
        part === 'ext_tw_video' || part === 'amplify_video' || part === 'tweet_video');
      const assetId = marker >= 0 ? segments[marker + 1] : null;
      const resolution = parsed.pathname.match(/\/(\d{2,5})x(\d{2,5})(?:\/|$)/);
      return {
        url,
        width: resolution ? Number(resolution[1]) : null,
        height: resolution ? Number(resolution[2]) : null,
        variantGroupKey: assetId ? `x-media-v1-${assetId}`.slice(0, 200) : null,
        analysisState: 'complete',
        classification: 'anime',
        sourceAccount: body.sourceAccount,
        analysisVersion: `source-account:${body.sourceAccount}`
      };
    });
    const merged = new Map([...(metadata || []), ...classified].map((item) => [item.url, item]));
    metadata = [...merged.values()];
  }
  const sourceUrl = normalizeImportSourceUrl(body.sourceUrl);
  if (!sourceUrl) {
    return {
      status: 400,
      data: { ok: false, error: 'sourceUrl must be a valid HTTPS page URL of at most 2048 characters' }
    };
  }

  if (body.urls.length > MANUAL_IMPORT_SYNC_LIMIT) {
    let job = null;
    let stage = 'persist-metadata';
    try {
      if (metadata.length) await persistPendingVideoMetadata(env.DB, metadata);
      stage = 'create-job';
      job = await enqueueManualImportJob(env.DB, {
        sourceUrl,
        urls: body.urls
      });
      stage = 'publish-queue';
      await publishManualImportJob(env, job.jobId);
    } catch (error) {
      if (job?.jobId) {
        await failManualImportJob(env.DB, job.jobId, error).catch((cleanupError) => {
          console.error('manual-import-job-cleanup-failed', {
            jobId: job.jobId,
            error: String(cleanupError?.message || cleanupError)
          });
        });
      }
      const diagnosticId = request.headers.get('X-HomePanel-Diagnostic-Id') || crypto.randomUUID();
      const detail = diagnosticErrorText(error);
      console.error('manual-import-queue-failed', {
        outcome: 'error',
        event: 'twivideo_import',
        diagnosticId,
        stage,
        jobId: job?.jobId || null,
        urlCount: body.urls.length,
        sourceUrl,
        error: detail
      });
      return {
        status: 503,
        data: {
          ok: false,
          error: 'Manual import could not be queued',
          retryable: true,
          diagnosticId,
          stage,
          detail
        }
      };
    }
    return {
      status: 202,
      data: {
        ok: true,
        accepted: true,
        async: true,
        ...job
      }
    };
  }

  let stage = 'persist-feed';
  try {
    const mergeItems = normalizeSourceFeedItems(body.urls, sourceMediaHost(env));
    const result = await persistMergedFeed(env, {
      sourceUrl,
      method: 'manual-browser-import',
      collectionDurationMs: 0,
      urls: body.urls,
      deferFeedMaintenance: true,
      details: { clicks: 0, elapsedMs: 0 }
    });
    if (metadata.length) {
      stage = 'persist-metadata';
      await persistVideoMetadata(env.DB, metadata);
    }
    if (mergeItems.length && Number(result.changed || 0) > 0) {
      stage = 'finalize-feed';
      result.combinedFeedCount = await finalizeCompactedFeed(env, undefined, { mergeItems });
    } else {
      stage = 'read-feed-state';
      const feedState = await readFeedState(env.DB);
      result.combinedFeedCount = Number(feedState?.rowCount || 0);
    }
    return { status: 200, data: result };
  } catch (error) {
    if (/No valid video URLs/i.test(String(error?.message || error))) {
      return { status: 422, data: { ok: false, error: 'No valid video URLs were supplied' } };
    }
    const diagnosticId = request.headers.get('X-HomePanel-Diagnostic-Id') || crypto.randomUUID();
    const detail = diagnosticErrorText(error);
    console.error('manual-import-sync-failed', {
      outcome: 'error',
      event: 'twivideo_import',
      diagnosticId,
      stage,
      urlCount: body.urls.length,
      sourceUrl,
      error: detail
    });
    return {
      status: 503,
      data: {
        ok: false,
        error: 'Manual import could not be completed',
        retryable: true,
        diagnosticId,
        stage,
        detail
      }
    };
  }
}
