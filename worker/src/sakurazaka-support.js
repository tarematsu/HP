import { positiveNumber as positiveMs } from './shared-utils.js';
// One combined statement per minute tick: the monitor-state probe and the
// scheduled/active announcement existence probes used to be two SELECTs.
// Independent indexed existence probes (matching the Nogizaka form) avoid
// scanning old announcements through the OR predicate on every minute tick.
const OFFICIAL_NEWS_DUE_SQL = `SELECT
    (SELECT last_check_at FROM sh_official_news_monitor_state
      WHERE id='official-news' LIMIT 1) AS last_check_at,
    (EXISTS(SELECT 1 FROM sh_official_news_announcements
        WHERE status='scheduled' AND scheduled_at>=? AND scheduled_at<=?
          AND scheduled_at<>1789958700000)
      OR EXISTS(SELECT 1 FROM sh_official_news_announcements
        WHERE status='active' AND scheduled_at IS NOT NULL
          AND scheduled_at<>1789958700000)) AS due`;

const DUE_CACHE_SLOT_MS = 60_000;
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
  const slot = Math.floor(now / DUE_CACHE_SLOT_MS);
  const cached = officialNewsDueCaches.get(db);
  if (cached?.slot === slot) return cached.state;
  const intervalMs = positiveMs(env.OFFICIAL_NEWS_CHECK_INTERVAL_MS, 60 * 60_000);
  const earlyMs = nonNegativeMs(env.OFFICIAL_NEWS_EARLY_WINDOW_MS, 0);
  const lateMs = positiveMs(env.OFFICIAL_NEWS_LATE_WINDOW_MS, 90 * 60_000);
  try {
    const row = await db.prepare(OFFICIAL_NEWS_DUE_SQL)
      .bind(now - lateMs, now + earlyMs)
      .first();
    const lastCheckAt = Number(row?.last_check_at || 0);
    const state = {
      newsCheckDue: !lastCheckAt || now - lastCheckAt >= intervalMs,
      stationProbeDue: Boolean(row?.due),
    };
    officialNewsDueCaches.set(db, { slot, state });
    return state;
  } catch (error) {
    console.warn(JSON.stringify({
      event: 'sakurazaka_official_news_due_check_failed',
      error: String(error?.message || error).slice(0, 500),
    }));
    // Preserve the former per-probe failure defaults: a failed check-state
    // read dispatched a news check, a failed announcement probe did not
    // dispatch a station probe.
    return { newsCheckDue: true, stationProbeDue: false };
  }
}

export async function officialNewsCheckDue(env, now = Date.now()) {
  return (await officialNewsDueState(env, now)).newsCheckDue;
}

export async function officialNewsProbeDue(env, now = Date.now()) {
  return (await officialNewsDueState(env, now)).stationProbeDue;
}
