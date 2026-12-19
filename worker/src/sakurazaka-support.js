import { positiveNumber as positiveMs } from './shared-utils.js';
// One combined statement per due evaluation: the monitor-state probe and the
// scheduled/active announcement existence probes used to be two SELECTs.
// Independent indexed existence probes (matching the Nogizaka form) avoid
// scanning old announcements through the OR predicate. The next future
// scheduled_at rides along (one index row via the (status, scheduled_at)
// index) so a not-due result can be cached in-isolate until the earliest
// moment it could change instead of re-reading D1 every minute tick
// (~1,440 row reads/day for this worker alone).
const OFFICIAL_NEWS_DUE_SQL = `SELECT
    (SELECT last_check_at FROM sh_official_news_monitor_state
      WHERE id='official-news' LIMIT 1) AS last_check_at,
    (EXISTS(SELECT 1 FROM sh_official_news_announcements
        WHERE status='scheduled' AND scheduled_at>=? AND scheduled_at<=?
          AND scheduled_at<>1789958700000)
      OR EXISTS(SELECT 1 FROM sh_official_news_announcements
        WHERE status='active' AND scheduled_at IS NOT NULL
          AND scheduled_at<>1789958700000)) AS due,
    (SELECT MIN(scheduled_at) FROM sh_official_news_announcements
      WHERE status='scheduled' AND scheduled_at>?
        AND scheduled_at<>1789958700000) AS next_scheduled_at`;

const DUE_CACHE_SLOT_MS = 60_000;
// Bound the not-due cache so an announcement inserted by another isolate
// (e.g. the news-check stage) is still picked up within five minutes even
// when the computed next transition is further away.
const DUE_CACHE_MAX_MS = 5 * 60_000;
const officialNewsDueCaches = new WeakMap();

function nonNegativeMs(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

export function scheduledTimestamp(controller, fallback) {
  const value = Number(controller?.scheduledTime);
  return Number.isFinite(value) && value >= 0 ? value : fallback ?? Date.now();
}

export async function officialNewsDueState(env, now = Date.now()) {
  const db = env?.OTHER_DB;
  if (!db?.prepare) return { newsCheckDue: false, stationProbeDue: false };
  const cached = officialNewsDueCaches.get(db);
  if (cached && now < cached.validUntilMs) return cached.state;
  const intervalMs = positiveMs(env.OFFICIAL_NEWS_CHECK_INTERVAL_MS, 60 * 60_000);
  const earlyMs = nonNegativeMs(env.OFFICIAL_NEWS_EARLY_WINDOW_MS, 0);
  const lateMs = positiveMs(env.OFFICIAL_NEWS_LATE_WINDOW_MS, 90 * 60_000);
  try {
    const row = await db.prepare(OFFICIAL_NEWS_DUE_SQL)
      .bind(now - lateMs, now + earlyMs, now + earlyMs)
      .first();
    const lastCheckAt = Number(row?.last_check_at || 0);
    const state = {
      newsCheckDue: !lastCheckAt || now - lastCheckAt >= intervalMs,
      stationProbeDue: Boolean(row?.due),
    };
    let validUntilMs;
    if (state.newsCheckDue || state.stationProbeDue) {
      // Dispatched work may change the underlying state, so only coalesce
      // repeated calls within the same minute tick.
      validUntilMs = (Math.floor(now / DUE_CACHE_SLOT_MS) + 1) * DUE_CACHE_SLOT_MS;
    } else {
      // Neither due: the result cannot change before the next hourly news
      // check or the next scheduled announcement enters its early window.
      const nextScheduledAt = Number(row?.next_scheduled_at || 0);
      validUntilMs = Math.min(
        now + DUE_CACHE_MAX_MS,
        lastCheckAt + intervalMs,
        nextScheduledAt > 0 ? nextScheduledAt - earlyMs : Number.POSITIVE_INFINITY,
      );
    }
    officialNewsDueCaches.set(db, { state, validUntilMs });
    return state;
  } catch (error) {
    console.warn(JSON.stringify({
      event: 'sakurazaka_official_news_due_check_failed',
      error: String(error?.message || error).slice(0, 500),
    }));
    // Dispatch nothing on a failed due read. The stage chain needs the
    // same D1 that just failed, so dispatching only enqueues one
    // duplicated root per minute for the whole outage; those roots
    // then expand into full detail chains when delivery resumes and
    // can burn the Queue daily operation budget in minutes. The next
    // minute tick re-evaluates due state from scratch.
    return { newsCheckDue: false, stationProbeDue: false };
  }
}

export async function officialNewsCheckDue(env, now = Date.now()) {
  return (await officialNewsDueState(env, now)).newsCheckDue;
}

export async function officialNewsProbeDue(env, now = Date.now()) {
  return (await officialNewsDueState(env, now)).stationProbeDue;
}
