// NG (playback block) events go to R2 first so registration never
// depends on D1 availability (daily read/write limits). Pending
// events are batch-applied to D1 by the feed snapshot refresh and
// the hourly liveness cron; until then the client-side blocked-key
// record keeps the video out of the user's own playback.
//
// One object per canonical key (deterministic name), so re-NG of the
// same video is an idempotent overwrite and no read-modify-write
// race exists between concurrent NGs of different videos.

export const NG_PENDING_PREFIX = 'video-ng/pending/';
const APPLY_LIMIT = 50;
const APPLY_CHECK_MIN_INTERVAL_MS = 60_000;

// In-isolate gate so snapshot refresh bursts do not pay an R2 list
// per call. Keyed by bucket object like the snapshot caches.
const LAST_APPLY_CHECK_BY_BUCKET = new WeakMap();

async function pendingKeyFor(canonicalKey) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(canonicalKey)
  );
  const hex = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return `${NG_PENDING_PREFIX}${hex}.json`;
}

export async function queueVideoBlock(env, { canonicalKey, mediaUrl, blockedAt }) {
  const bucket = env?.DATA_BUCKET;
  if (!bucket || typeof bucket.put !== 'function') return false;
  await bucket.put(
    await pendingKeyFor(canonicalKey),
    JSON.stringify({ canonicalKey, mediaUrl, blockedAt }),
    { httpMetadata: { contentType: 'application/json; charset=utf-8' } }
  );
  return true;
}

function validEvent(value) {
  return value
    && typeof value.canonicalKey === 'string' && value.canonicalKey
    && typeof value.mediaUrl === 'string' && value.mediaUrl
    && typeof value.blockedAt === 'string' && value.blockedAt;
}

// Applies up to APPLY_LIMIT pending events in one D1 batch (no
// pre-reads: the blocklist insert resolves video_id by canonical
// key in SQL). Objects are deleted only after the batch commits;
// on D1 failure they stay pending for the next attempt. Poison
// objects (unparseable / invalid) are deleted so they cannot wedge
// the queue.
export async function applyPendingVideoBlocks(env, options = {}) {
  const bucket = env?.DATA_BUCKET;
  if (!bucket || typeof bucket.list !== 'function' || !env?.DB) {
    return { applied: 0, pending: 0 };
  }
  if (!options.force) {
    const last = LAST_APPLY_CHECK_BY_BUCKET.get(bucket) || 0;
    const now = Date.now();
    if (now - last < APPLY_CHECK_MIN_INTERVAL_MS) return { applied: 0, pending: 0 };
    LAST_APPLY_CHECK_BY_BUCKET.set(bucket, now);
  }

  let listed;
  try {
    listed = await bucket.list({ prefix: NG_PENDING_PREFIX, limit: APPLY_LIMIT });
  } catch (error) {
    console.error('video-ng-pending-list-failed', {
      error: String(error?.message || error)
    });
    return { applied: 0, pending: 0, failed: true };
  }
  const objects = listed?.objects || [];
  if (!objects.length) return { applied: 0, pending: 0 };

  const events = [];
  const poisonKeys = [];
  const seen = new Set();
  await Promise.all(objects.map(async (object) => {
    let event = null;
    try {
      const body = await bucket.get(object.key);
      event = body ? JSON.parse(await body.text()) : null;
    } catch { event = null; }
    if (!validEvent(event)) {
      poisonKeys.push(object.key);
      return;
    }
    if (seen.has(event.canonicalKey)) {
      poisonKeys.push(object.key);
      return;
    }
    seen.add(event.canonicalKey);
    events.push({ key: object.key, ...event });
  }));

  if (poisonKeys.length) {
    await bucket.delete(poisonKeys).catch(() => {});
  }
  if (!events.length) return { applied: 0, pending: 0 };

  const statements = [];
  for (const event of events) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO video_blocklist (canonical_key, media_url, video_id, blocked_at, reason)
         SELECT ?, ?, id, ?, 'playback-block'
           FROM videos
          WHERE canonical_key = ?
         ON CONFLICT(canonical_key) DO NOTHING`
      ).bind(event.canonicalKey, event.mediaUrl, event.blockedAt, event.canonicalKey),
      env.DB.prepare(
        `DELETE FROM ranking_entries
          WHERE video_id IN (SELECT id FROM videos WHERE canonical_key = ?)`
      ).bind(event.canonicalKey),
      env.DB.prepare(
        `UPDATE videos
            SET status = 'hidden'
          WHERE canonical_key = ?
            AND status <> 'hidden'`
      ).bind(event.canonicalKey)
    );
  }

  try {
    await env.DB.batch(statements);
  } catch (error) {
    console.error('video-ng-apply-failed', {
      pending: events.length,
      error: String(error?.message || error)
    });
    return { applied: 0, pending: events.length, failed: true };
  }

  await bucket.delete(events.map((event) => event.key)).catch((error) => {
    // Applied but not deleted: the next apply re-runs idempotently.
    console.error('video-ng-pending-delete-failed', {
      error: String(error?.message || error)
    });
  });
  console.log('video-ng-applied', { applied: events.length });
  return { applied: events.length, pending: 0 };
}
