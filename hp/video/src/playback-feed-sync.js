import { ensureDbIndexes } from './db-indexes.js';
import {
  ensureD1Compaction,
  feedRankingHash,
  maybeCleanupCollectionRuns,
  withPlaybackFeedFinalization,
  writeFeedState
} from './d1-compaction.js';
import { PLAYBACK_FEED_LIMIT, PLAYBACK_FEED_TOTAL_LIMIT } from './feed-limits.js';
import {
  FEED_CATEGORIES,
  FEED_PERIODS,
  LEGACY_FEED_PERIOD,
  feedPeriodForCategory,
  videoFeedCategory
} from './video-orientation.js';
import {
  deleteRankingEntriesByVideoIdsStatement,
  rankingEntryPayloads,
  upsertRankingEntriesByVideoIdsStatement
} from './ranking-entry-statements.js';

function positiveInteger(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export function feedRowCategory(row) {
  if (FEED_CATEGORIES.includes(row?.category)) return row.category;
  // Current ranking rows carry no media URL (see
  // currentFeedRowsStatement); their category is their period. Only
  // legacy combined-period rows and freshly resolved desired rows
  // derive the category from media URL / classification.
  const periodCategory = typeof row?.period === 'string'
    ? row.period.slice(LEGACY_FEED_PERIOD.length + 1)
    : '';
  if (row?.period?.startsWith(`${LEGACY_FEED_PERIOD}:`)
      && FEED_CATEGORIES.includes(periodCategory)) {
    return periodCategory;
  }
  return videoFeedCategory(row?.mediaUrl, row?.classification);
}

// Vertical / horizontal / anime are independent feeds: each has its
// own ranking period and its own 2,000 cap, so a burst in one
// category (e.g. anime imports) can never push another category's
// videos out, and vice versa. Retained rows keep their rank; new
// rows are ranked ahead of the category's current minimum, so
// merging fresh videos at the head costs no rank-shift rewrites.
// Legacy combined-period ('24h') rows migrate into their category
// period on the next sync and are deleted from the legacy period.
export function planPlaybackFeedChanges(desiredRows, currentRows) {
  const desired = [];
  const desiredIds = new Set();
  const categoryCounts = new Map();
  for (const row of desiredRows || []) {
    const videoId = positiveInteger(row?.videoId ?? row?.id);
    if (!videoId || desiredIds.has(videoId)) continue;
    const category = feedRowCategory(row);
    const count = categoryCounts.get(category) || 0;
    if (count >= PLAYBACK_FEED_LIMIT) continue;
    categoryCounts.set(category, count + 1);
    desiredIds.add(videoId);
    desired.push({ videoId, category, period: feedPeriodForCategory(category) });
  }
  const desiredKeys = new Set(desired.map((row) => `${row.period}:${row.videoId}`));

  const currentByKey = new Map();
  const legacyById = new Map();
  const currentEntries = [];
  for (const row of currentRows || []) {
    const videoId = positiveInteger(row?.videoId ?? row?.id);
    const rank = Number(row?.rank);
    if (!videoId || !Number.isInteger(rank)) continue;
    const period = typeof row?.period === 'string' && row.period
      ? row.period
      : feedPeriodForCategory(feedRowCategory(row));
    const key = `${period}:${videoId}`;
    if (currentByKey.has(key)) continue;
    currentByKey.set(key, rank);
    currentEntries.push({ videoId, period, rank });
    if (period === LEGACY_FEED_PERIOD && !legacyById.has(videoId)) {
      legacyById.set(videoId, rank);
    }
  }

  const stale = [];
  for (const entry of currentEntries) {
    if (!desiredKeys.has(`${entry.period}:${entry.videoId}`)) {
      stale.push({ videoId: entry.videoId, period: entry.period });
    }
  }

  // Per-category rank floor among retained rows; new rows stack
  // ahead of it in desired order (first desired = smallest rank).
  const retainedMinRank = new Map();
  const newByCategory = new Map();
  for (const row of desired) {
    const rank = currentByKey.get(`${row.period}:${row.videoId}`);
    if (rank !== undefined) {
      const min = retainedMinRank.get(row.category);
      if (min === undefined || rank < min) retainedMinRank.set(row.category, rank);
    } else if (legacyById.has(row.videoId)) {
      const legacyRank = legacyById.get(row.videoId);
      const min = retainedMinRank.get(row.category);
      if (min === undefined || legacyRank < min) {
        retainedMinRank.set(row.category, legacyRank);
      }
    } else {
      if (!newByCategory.has(row.category)) newByCategory.set(row.category, []);
      newByCategory.get(row.category).push(row);
    }
  }
  const newRankById = new Map();
  for (const [category, rows] of newByCategory) {
    const min = retainedMinRank.get(category);
    const base = min === undefined ? rows.length + 1 : min;
    rows.forEach((row, index) => {
      newRankById.set(row.videoId, base - (rows.length - index));
    });
  }

  const moved = [];
  const upserts = [];
  const entries = [];
  for (const row of desired) {
    const retainedRank = currentByKey.get(`${row.period}:${row.videoId}`);
    if (retainedRank !== undefined) {
      entries.push({ videoId: row.videoId, period: row.period, rank: retainedRank });
      continue;
    }
    const legacyRank = legacyById.get(row.videoId);
    if (legacyRank !== undefined) moved.push({ videoId: row.videoId, period: row.period });
    const rank = legacyRank !== undefined ? legacyRank : newRankById.get(row.videoId);
    upserts.push({ videoId: row.videoId, period: row.period, rank });
    entries.push({ videoId: row.videoId, period: row.period, rank });
  }
  return { desiredCount: desired.length, stale, moved, upserts, entries };
}

function stablePlaybackFeedRows(desiredRows, currentRows) {
  const desiredById = new Map();
  for (const row of desiredRows || []) {
    const videoId = positiveInteger(row?.videoId ?? row?.id);
    if (videoId && !desiredById.has(videoId)) desiredById.set(videoId, row);
  }

  const rows = [];
  const added = new Set();
  for (const current of currentRows || []) {
    const videoId = positiveInteger(current?.videoId ?? current?.id);
    const desired = desiredById.get(videoId);
    if (!desired || added.has(videoId)) continue;
    added.add(videoId);
    rows.push(desired);
  }
  for (const desired of desiredRows || []) {
    const videoId = positiveInteger(desired?.videoId ?? desired?.id);
    if (!videoId || added.has(videoId)) continue;
    added.add(videoId);
    rows.push(desired);
  }
  return rows;
}

export function currentFeedRowsStatement(db) {
  // Category periods plus the legacy combined period (migrated away
  // by the planner). Category rows read the ranking index only
  // (video_id/period/rank; category derives from the period), which
  // drops the per-row videos + metadata join probes (~12k rows read
  // per finalize at the 6,000 cap). A conditional LEFT JOIN would
  // not help: SQLite seeks the joined table before evaluating the
  // period guard, so the legacy branch is a separate UNION arm that
  // only ever touches legacy rows. Dead/blocked videos already have
  // their ranking rows deleted by the liveness/blocklist paths, and
  // any inactive category row that does linger is now visible to
  // the planner and deleted as stale on replace instead of hidden.
  // Legacy rows still join videos/metadata (active only) so the
  // planner can derive their category for migration.
  return db.prepare(
    `SELECT videoId, period, rank, mediaUrl, classification
       FROM (
         SELECT ranking.video_id AS videoId,
                ranking.period AS period,
                ranking.rank AS rank,
                NULL AS mediaUrl,
                NULL AS classification
           FROM ranking_entries AS ranking
          WHERE ranking.period IN (?, ?, ?)
         UNION ALL
         SELECT ranking.video_id,
                ranking.period,
                ranking.rank,
                video.media_url,
                metadata.classification
           FROM ranking_entries AS ranking
           INNER JOIN videos AS video ON video.id = ranking.video_id
           LEFT JOIN video_metadata AS metadata ON metadata.video_id = video.id
          WHERE ranking.period = ?
            AND video.status = 'active'
       )
      ORDER BY period, rank, videoId
      LIMIT ?`
  ).bind(
    ...FEED_PERIODS,
    LEGACY_FEED_PERIOD,
    PLAYBACK_FEED_TOTAL_LIMIT + PLAYBACK_FEED_LIMIT
  );
}

function itemPayload(items) {
  const rows = [];
  const seen = new Set();
  for (const item of items || []) {
    const key = String(item?.key || item?.canonicalKey || '').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    rows.push({ key, rank: rows.length + 1 });
    if (rows.length >= PLAYBACK_FEED_TOTAL_LIMIT) break;
  }
  return JSON.stringify(rows);
}

export function desiredFeedItemsStatement(db, items) {
  return db.prepare(
    `SELECT video.id AS videoId,
            CAST(json_extract(input.value, '$.rank') AS INTEGER) AS rank,
            video.canonical_key AS canonicalKey,
            video.media_url AS mediaUrl,
            metadata.classification AS classification
       FROM json_each(?) AS input
       CROSS JOIN videos AS video
              ON video.canonical_key = json_extract(input.value, '$.key')
       LEFT JOIN video_metadata AS metadata ON metadata.video_id = video.id
      WHERE video.status = 'active'
        AND NOT EXISTS (
          SELECT 1 FROM video_blocklist AS blocked
           WHERE blocked.canonical_key = video.canonical_key
        )
        AND NOT EXISTS (
          SELECT 1 FROM video_death_list AS dead
           WHERE dead.canonical_key = video.canonical_key
        )
      ORDER BY rank
      LIMIT ?`
  ).bind(itemPayload(items), PLAYBACK_FEED_TOTAL_LIMIT);
}

function mergedDesiredRows(currentRows, incomingRows) {
  // Fresh items enter at the head of their own category feed;
  // existing members follow in their current order and the tail
  // beyond the per-category cap is pushed out.
  const rows = [];
  const seenIds = new Set();
  const categoryCounts = new Map();
  const push = (row) => {
    // Current rows no longer carry canonicalKey; videoId is the
    // identity on both sides. Incoming rows push first, so a member
    // re-merged with a fresh category keeps the incoming category
    // and the planner moves it out of its old period.
    const videoId = positiveInteger(row?.videoId ?? row?.id);
    if (!videoId || seenIds.has(videoId)) return;
    const category = feedRowCategory(row);
    const count = categoryCounts.get(category) || 0;
    if (count >= PLAYBACK_FEED_LIMIT) return;
    categoryCounts.set(category, count + 1);
    seenIds.add(videoId);
    rows.push({ ...row, videoId, category });
  };
  for (const row of incomingRows || []) push(row);
  for (const row of currentRows || []) push(row);
  return rows;
}

async function syncPlaybackFeed(db, capturedAt, options = {}) {
  const replaceItems = Array.isArray(options.replaceItems)
    ? options.replaceItems
    : Array.isArray(options.desiredItems)
      ? options.desiredItems
      : null;
  const mergeItems = Array.isArray(options.mergeItems) ? options.mergeItems : null;
  const currentStatement = currentFeedRowsStatement(db);

  let currentRows;
  let desiredRows;
  if (replaceItems) {
    const [desiredResult, currentResult] = await db.batch([
      desiredFeedItemsStatement(db, replaceItems),
      currentStatement
    ]);
    desiredRows = desiredResult?.results || [];
    currentRows = currentResult?.results || [];
  } else if (mergeItems) {
    const [incomingResult, currentResult] = await db.batch([
      desiredFeedItemsStatement(db, mergeItems),
      currentStatement
    ]);
    currentRows = currentResult?.results || [];
    desiredRows = mergedDesiredRows(currentRows, incomingResult?.results || []);
  } else {
    const currentResult = await currentStatement.all();
    currentRows = currentResult?.results || [];
    desiredRows = currentRows;
  }

  if (!mergeItems) desiredRows = stablePlaybackFeedRows(desiredRows, currentRows);
  const plan = planPlaybackFeedChanges(desiredRows, currentRows);
  const plannedIds = new Set();
  const plannedCounts = new Map();
  desiredRows = desiredRows.filter((row) => {
    const videoId = positiveInteger(row?.videoId ?? row?.id);
    if (!videoId || plannedIds.has(videoId)) return false;
    const category = feedRowCategory(row);
    const count = plannedCounts.get(category) || 0;
    if (count >= PLAYBACK_FEED_LIMIT) return false;
    plannedCounts.set(category, count + 1);
    plannedIds.add(videoId);
    row.category = category;
    return true;
  });
  const statements = [];
  for (const payload of rankingEntryPayloads(plan.stale)) {
    statements.push(deleteRankingEntriesByVideoIdsStatement(db, payload));
  }
  // No park pass: idx_ranking_period_rank is non-unique (migration
  // 202612180700) and the planner preserves retained ranks, ranking
  // new rows ahead of the category minimum instead of shifting.
  for (const payload of rankingEntryPayloads(plan.upserts)) {
    statements.push(upsertRankingEntriesByVideoIdsStatement(db, payload, capturedAt));
  }
  if (statements.length) await db.batch(statements);
  return { count: plan.desiredCount, rows: desiredRows, entries: plan.entries };
}

export async function rebuildPlaybackFeed(
  db,
  capturedAt = new Date().toISOString(),
  options = {}
) {
  await Promise.all([ensureDbIndexes(db), ensureD1Compaction(db)]);
  const task = async () => {
    const { count, rows, entries } = await syncPlaybackFeed(db, capturedAt, options);
    const hash = await feedRankingHash(entries);
    if (typeof options.publishSnapshot === 'function') {
      await options.publishSnapshot(rows, hash, capturedAt);
    }
    return {
      value: count,
      contentHash: hash,
      rowCount: count,
      updatedAt: capturedAt
    };
  };

  if (options.lock === false) {
    const outcome = await task();
    await writeFeedState(db, outcome.contentHash, outcome.rowCount, outcome.updatedAt);
    return outcome.value;
  }
  return withPlaybackFeedFinalization(db, task);
}

export async function finalizeCollectionDatabase(env, capturedAt = new Date().toISOString()) {
  const db = env.DB || env;
  const count = await rebuildPlaybackFeed(db, capturedAt);
  await maybeCleanupCollectionRuns(db);
  return count;
}
