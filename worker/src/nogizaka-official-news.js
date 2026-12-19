import {
  scheduleTimes,
  stripHtml,
} from './official-news-html.js';
import { timedFetch } from './shared.js';
import { parseNogizakaNewsArticle } from './nogizaka-news-html.js';

export const NOGIZAKA_NEWS_API_URL = 'https://www.nogizaka46.com/s/n46/api/list/news_v2?rw=400';
export const NOGIZAKA_NEWS_ORIGIN = 'https://www.nogizaka46.com';
export const NOGIZAKA_MONITOR_STATE_ID = 'official-news:nogizaka46smej';
export const NOGIZAKA_HANDLE = 'nogizaka46smej';

const ANNOUNCEMENTS = 'sh_nogizaka_official_news_announcements';
const PROBES = 'sh_nogizaka_official_news_station_probes';
const NEWS_HEADERS = Object.freeze({
  accept: 'text/html,application/xhtml+xml',
  'user-agent': 'stationhead-monitor/1.0',
});
const NEWS_API_HEADERS = Object.freeze({
  accept: 'application/json',
  'user-agent': 'stationhead-monitor/1.0',
});

// In-isolate due-state cache keyed by the DB binding (stable within an
// isolate). A not-due result is held until the earliest moment it could
// change, capped at five minutes so announcements inserted by another
// isolate are still picked up promptly; writers in this module invalidate
// it immediately. This replaces a D1 SELECT on every minute tick
// (~1,440 row reads/day) with at most one per five minutes while idle.
const DUE_CACHE_SLOT_MS = 60_000;
const DUE_CACHE_MAX_MS = 5 * 60_000;
const nogizakaDueCaches = new WeakMap();

function invalidateNogizakaDueCache(env) {
  const db = env?.OTHER_DB;
  if (db && (typeof db === 'object' || typeof db === 'function')) {
    nogizakaDueCaches.delete(db);
  }
}

function positive(value, fallback) {
  const parsed = Math.trunc(Number(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function nonNegative(value, fallback) {
  const parsed = Math.trunc(Number(value));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function nogizakaOfficialNewsConfig(env = {}) {
  return {
    checkIntervalMs: positive(env.OFFICIAL_NEWS_CHECK_INTERVAL_MS, 60 * 60_000),
    earlyWindowMs: nonNegative(env.OFFICIAL_NEWS_EARLY_WINDOW_MS, 0),
    lateWindowMs: positive(env.OFFICIAL_NEWS_LATE_WINDOW_MS, 90 * 60_000),
    endConfirmPolls: positive(env.OFFICIAL_NEWS_END_CONFIRM_POLLS, 2),
    articleLimit: Math.min(positive(env.OFFICIAL_NEWS_ARTICLE_LIMIT, 200), 200),
    bodyScanCount: Math.min(positive(env.OFFICIAL_NEWS_BODY_SCAN_COUNT, 5), 20),
    handle: String(env.SOLO_BROADCAST_HANDLE || NOGIZAKA_HANDLE).trim().toLowerCase()
      || NOGIZAKA_HANDLE,
    appVersion: String(env.STATIONHEAD_APP_VERSION || env.SH_APP_VERSION || '1.0.0'),
    requestTimeoutMs: Math.min(positive(env.REQUEST_TIMEOUT_MS, 8_000), 30_000),
  };
}

export function nogizakaNewsApiCandidates(payload, cfg = {}) {
  if (!payload || !Array.isArray(payload.data)) {
    throw new Error('Nogizaka official news API returned an unexpected payload');
  }
  if (!payload.data.length) {
    throw new Error('Nogizaka official news API returned no news rows');
  }

  const articleLimit = Math.min(positive(cfg.articleLimit, 200), payload.data.length);
  const bodyScanCount = Math.min(positive(cfg.bodyScanCount, 5), articleLimit);
  const candidates = [];
  const seen = new Set();

  for (const [index, row] of payload.data.slice(0, articleLimit).entries()) {
    const newsId = String(row?.code || '').trim();
    const listTitle = stripHtml(row?.title || '');
    const listText = stripHtml(row?.text || '');
    if (!newsId || seen.has(newsId)) continue;
    if (index >= bodyScanCount && !/station\s*head/i.test(`${listTitle}\n${listText}`)) continue;

    let href;
    try {
      href = new URL(
        row?.link_url || `/s/n46/news/detail/${encodeURIComponent(newsId)}`,
        NOGIZAKA_NEWS_ORIGIN,
      );
    } catch {
      continue;
    }
    if (href.origin !== NOGIZAKA_NEWS_ORIGIN || !/\/news\/detail\//i.test(href.pathname)) continue;

    seen.add(newsId);
    candidates.push({
      newsId: newsId.slice(0, 100),
      href: href.toString().slice(0, 1_000),
      listTitle: listTitle.slice(0, 500),
    });
  }

  return candidates;
}

export function nogizakaEventName(newsId, title) {
  if (String(newsId || '').trim() === '102280') {
    return '「42ndSG アンダーライブ」セットリスト Stationhead リスニングパーティー';
  }
  return String(title || '乃木坂46 Stationhead')
    .replace(/\s*開催決定[！!。]?\s*$/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function nogizakaMonitorState(env) {
  return env.OTHER_DB.prepare(`SELECT last_check_at,last_success_at,last_error
      FROM sh_official_news_monitor_state WHERE id=? LIMIT 1`)
    .bind(NOGIZAKA_MONITOR_STATE_ID)
    .first();
}

async function saveMonitorState(env, values) {
  invalidateNogizakaDueCache(env);
  const now = Date.now();
  await env.OTHER_DB.prepare(`INSERT INTO sh_official_news_monitor_state
      (id,last_check_at,last_success_at,last_error,updated_at)
      VALUES (?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        last_check_at=excluded.last_check_at,
        last_success_at=excluded.last_success_at,
        last_error=excluded.last_error,
        updated_at=excluded.updated_at`)
    .bind(
      NOGIZAKA_MONITOR_STATE_ID,
      values.lastCheckAt ?? now,
      values.lastSuccessAt ?? null,
      values.lastError ?? null,
      now,
    )
    .run();
}

async function markMissedAnnouncements(env, cfg, now) {
  invalidateNogizakaDueCache(env);
  await env.OTHER_DB.prepare(`UPDATE ${ANNOUNCEMENTS} SET status='missed',updated_at=?
      WHERE status='scheduled' AND scheduled_at IS NOT NULL AND scheduled_at<?`)
    .bind(now, now - cfg.lateWindowMs)
    .run();
}

export async function saveAnnouncement(env, article, scheduledAt, detectedAt) {
  invalidateNogizakaDueCache(env);
  const rawText = String(article.text || '').slice(0, 50_000);
  if (scheduledAt != null) {
    await env.OTHER_DB.prepare(`INSERT INTO ${ANNOUNCEMENTS}
        (news_id,news_url,published_date,title,event_name,scheduled_at,detected_at,updated_at,status,raw_text)
        VALUES (?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(news_id,scheduled_at) DO UPDATE SET
          news_url=excluded.news_url,published_date=excluded.published_date,
          title=excluded.title,event_name=excluded.event_name,
          updated_at=excluded.updated_at,raw_text=excluded.raw_text,
          status=CASE
            WHEN ${ANNOUNCEMENTS}.status IN ('active','ended') THEN ${ANNOUNCEMENTS}.status
            ELSE 'scheduled'
          END
        WHERE ${ANNOUNCEMENTS}.news_url IS NOT excluded.news_url
           OR ${ANNOUNCEMENTS}.published_date IS NOT excluded.published_date
           OR ${ANNOUNCEMENTS}.title IS NOT excluded.title
           OR ${ANNOUNCEMENTS}.event_name IS NOT excluded.event_name
           OR ${ANNOUNCEMENTS}.raw_text IS NOT excluded.raw_text
           OR ${ANNOUNCEMENTS}.status NOT IN ('scheduled','active','ended')`)
      .bind(
        article.newsId,
        article.href,
        article.publishedDate,
        article.title,
        article.eventName,
        scheduledAt,
        detectedAt,
        detectedAt,
        'scheduled',
        rawText,
      )
      .run();
    return 1;
  }

  const existing = await env.OTHER_DB.prepare(`SELECT
      id,news_url,published_date,title,event_name,raw_text
      FROM ${ANNOUNCEMENTS}
      WHERE news_id=? AND scheduled_at IS NULL ORDER BY id DESC LIMIT 1`)
    .bind(article.newsId)
    .first();
  if (existing?.id) {
    // Hourly checks frequently rediscover the same time-unknown article.
    // Its last modification time must not advance without a content change.
    if (existing.news_url === article.href
        && existing.published_date === (article.publishedDate ?? null)
        && existing.title === article.title
        && existing.event_name === article.eventName
        && existing.raw_text === rawText) return 1;
    await env.OTHER_DB.prepare(`UPDATE ${ANNOUNCEMENTS} SET
        news_url=?,published_date=?,title=?,event_name=?,updated_at=?,raw_text=?
        WHERE id=?`)
      .bind(
        article.href,
        article.publishedDate,
        article.title,
        article.eventName,
        detectedAt,
        rawText,
        existing.id,
      )
      .run();
    return 1;
  }

  await env.OTHER_DB.prepare(`INSERT INTO ${ANNOUNCEMENTS}
      (news_id,news_url,published_date,title,event_name,scheduled_at,detected_at,updated_at,status,raw_text)
      VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .bind(
      article.newsId,
      article.href,
      article.publishedDate,
      article.title,
      article.eventName,
      null,
      detectedAt,
      detectedAt,
      'time_unknown',
      rawText,
    )
    .run();
  return 1;
}

async function recordFailure(env, now, error, event) {
  const state = await nogizakaMonitorState(env).catch(() => null);
  const message = String(error?.message || error).slice(0, 1_000);
  await saveMonitorState(env, {
    lastCheckAt: now,
    lastSuccessAt: state?.last_success_at,
    lastError: message,
  }).catch(() => {});
  console.error(JSON.stringify({ event, source: NOGIZAKA_HANDLE, error: message }));
  return { skipped: true, failed: true, reason: event };
}

// One combined statement per due evaluation: the monitor-state probe and
// the scheduled/active announcement existence probes used to be two
// SELECTs. Independent indexed existence probes avoid scanning old
// announcements through the OR predicate. The next future scheduled_at
// rides along (one index row via the (status, scheduled_at) index) so a
// not-due result can be cached until the earliest moment it could change
// instead of re-reading D1 every minute tick.
export async function nogizakaNewsDueState(env, now = Date.now()) {
  const db = env?.OTHER_DB;
  if (!db?.prepare) return { newsCheckDue: false, stationProbeDue: false };
  const cached = nogizakaDueCaches.get(db);
  if (cached && now < cached.validUntilMs) return cached.state;
  const cfg = nogizakaOfficialNewsConfig(env);
  try {
    const row = await db.prepare(`SELECT
        (SELECT last_check_at FROM sh_official_news_monitor_state
          WHERE id=? LIMIT 1) AS last_check_at,
        (EXISTS(SELECT 1 FROM ${ANNOUNCEMENTS}
            WHERE status='scheduled' AND scheduled_at>=? AND scheduled_at<=?)
          OR EXISTS(SELECT 1 FROM ${ANNOUNCEMENTS}
            WHERE status='active' AND scheduled_at IS NOT NULL)) AS due,
        (SELECT MIN(scheduled_at) FROM ${ANNOUNCEMENTS}
          WHERE status='scheduled' AND scheduled_at>?) AS next_scheduled_at`)
      .bind(
        NOGIZAKA_MONITOR_STATE_ID,
        now - cfg.lateWindowMs,
        now + cfg.earlyWindowMs,
        now + cfg.earlyWindowMs,
      )
      .first();
    const lastCheckAt = Number(row?.last_check_at || 0);
    const state = {
      newsCheckDue: !lastCheckAt || now - lastCheckAt >= cfg.checkIntervalMs,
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
        lastCheckAt + cfg.checkIntervalMs,
        nextScheduledAt > 0 ? nextScheduledAt - cfg.earlyWindowMs : Number.POSITIVE_INFINITY,
      );
    }
    nogizakaDueCaches.set(db, { state, validUntilMs });
    return state;
  } catch (error) {
    if (!/no such table/i.test(String(error?.message || ''))) {
      console.warn(JSON.stringify({
        event: 'nogizaka_official_news_due_check_failed',
        error: String(error?.message || error).slice(0, 500),
      }));
    }
    // Dispatch nothing on a failed due read. The stage chain needs the
    // same D1 that just failed, so dispatching only enqueues one
    // duplicated root per minute for the whole outage; those roots
    // then expand into full detail chains when delivery resumes and
    // can burn the Queue daily operation budget in minutes. The next
    // minute tick re-evaluates due state from scratch.
    return { newsCheckDue: false, stationProbeDue: false };
  }
}

export async function nogizakaStationProbeDue(env, now = Date.now()) {
  return (await nogizakaNewsDueState(env, now)).stationProbeDue;
}

export async function runNogizakaNewsListStage(env, cfg, now, dependencies = {}) {
  const state = await nogizakaMonitorState(env);
  if (Number(state?.last_check_at || 0)
      && now - Number(state.last_check_at) < cfg.checkIntervalMs) {
    return { skipped: true, failed: false, reason: 'not-due', candidates: [] };
  }

  await markMissedAnnouncements(env, cfg, now);
  try {
    const response = await (dependencies.fetch || timedFetch)(NOGIZAKA_NEWS_API_URL, {
      headers: NEWS_API_HEADERS,
    }, cfg.requestTimeoutMs);
    if (!response.ok) throw new Error(`Nogizaka official news API HTTP ${response.status}`);
    const payload = await response.json();
    const candidates = nogizakaNewsApiCandidates(payload, cfg);
    return { skipped: false, failed: false, reason: null, candidates };
  } catch (error) {
    return recordFailure(env, now, error, 'nogizaka_official_news_list_failed');
  }
}

export async function runNogizakaNewsDetailStage(env, cfg, now, candidate, dependencies = {}) {
  try {
    const response = await (dependencies.fetch || timedFetch)(candidate.href, {
      headers: NEWS_HEADERS,
      cf: { cacheEverything: true, cacheTtl: Math.floor(cfg.checkIntervalMs / 1_000) },
    }, cfg.requestTimeoutMs);
    if (!response.ok) {
      throw new Error(`Nogizaka official news detail ${candidate.newsId} HTTP ${response.status}`);
    }
    const html = await response.text();
    const { title, text, publishedDate: date } = parseNogizakaNewsArticle(html);
    if (!/station\s*head/i.test(`${title}\n${text}`)) {
      // Revalidate earlier false positives without removing collected history.
      await env.OTHER_DB.prepare(`UPDATE ${ANNOUNCEMENTS} SET status='invalid',updated_at=?
          WHERE news_id=? AND status IN ('scheduled','time_unknown','missed')
            AND first_broadcast_at IS NULL AND last_broadcast_at IS NULL`)
        .bind(now, candidate.newsId).run();
      return { skipped: true, failed: false, reason: 'not-stationhead', saved: 0 };
    }

    const year = Number(date?.slice(0, 4)) || new Date(now + 9 * 3_600_000).getUTCFullYear();
    const times = scheduleTimes(text, year, date);
    const article = {
      ...candidate,
      title,
      publishedDate: date,
      eventName: nogizakaEventName(candidate.newsId, title),
      text,
    };
    if (!times.length) {
      await saveAnnouncement(env, article, null, now);
      console.warn(JSON.stringify({
        event: 'nogizaka_official_news_time_unknown',
        news_id: candidate.newsId,
        title,
      }));
      return { skipped: false, failed: false, reason: null, saved: 1 };
    }

    for (const scheduledAt of times) {
      await saveAnnouncement(env, article, scheduledAt, now);
      console.log(JSON.stringify({
        event: 'nogizaka_official_news_announcement_saved',
        news_id: candidate.newsId,
        scheduled_at: scheduledAt,
        title,
      }));
    }
    return { skipped: false, failed: false, reason: null, saved: times.length };
  } catch (error) {
    return recordFailure(env, now, error, 'nogizaka_official_news_detail_failed');
  }
}

export async function completeNogizakaNewsCheck(env, now) {
  await saveMonitorState(env, { lastCheckAt: now, lastSuccessAt: now, lastError: null });
  return { skipped: false, failed: false, reason: null };
}

function jstDateTime(value) {
  const timestamp = Number(value);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
  return new Date(timestamp + 9 * 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
}

async function materializeEndedReadModels(env, completedAt) {
  const result = await env.OTHER_DB.prepare(`SELECT
      a.id,a.event_name,a.scheduled_at,a.first_broadcast_at,a.last_broadcast_at,a.updated_at
    FROM ${ANNOUNCEMENTS} AS a
    LEFT JOIN sh_official_broadcast_series AS series
      ON series.host_handle=? AND series.event_name=a.event_name
    LEFT JOIN sh_official_broadcast_summary AS summary
      ON summary.host_handle=? AND summary.event_name=a.event_name
    WHERE a.status='ended'
      AND COALESCE(a.first_broadcast_at,a.scheduled_at) IS NOT NULL
      AND a.last_broadcast_at IS NOT NULL
      AND (
        series.event_name IS NULL OR series.refreshed_at<a.updated_at
        OR summary.event_name IS NULL OR summary.ended_at IS NULL OR summary.refreshed_at<a.updated_at
      )
    ORDER BY a.updated_at ASC,a.id ASC LIMIT 5`)
    .bind(NOGIZAKA_HANDLE, NOGIZAKA_HANDLE)
    .all();

  let materialized = 0;
  for (const row of result.results || []) {
    const start = Number(row.first_broadcast_at || row.scheduled_at || 0);
    const end = Number(row.last_broadcast_at || 0);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start <= 0 || end < start) continue;
    const refreshedAt = Math.max(Number(completedAt) || Date.now(), Number(row.updated_at) || 0);
    await env.OTHER_DB.batch([
      env.OTHER_DB.prepare(`INSERT INTO sh_official_broadcast_summary(
          host_handle,event_name,started_at,ended_at,started_jst,ended_jst,
          sample_count,listener_avg,listener_min,listener_max,likes_max,distinct_tracks,
          comment_count,session_id,refreshed_at)
        SELECT ?,?,?,?,?,?,
          COUNT(p.listener_count),AVG(p.listener_count),MIN(p.listener_count),MAX(p.listener_count),NULL,NULL,
          (SELECT s.comment_count FROM sh_host_broadcast_sessions AS s
            WHERE s.handle=? AND ABS(s.started_at-?)<=900000
            ORDER BY ABS(s.started_at-?),s.id DESC LIMIT 1),
          (SELECT s.id FROM sh_host_broadcast_sessions AS s
            WHERE s.handle=? AND ABS(s.started_at-?)<=900000
            ORDER BY ABS(s.started_at-?),s.id DESC LIMIT 1),
          ?
        FROM ${PROBES} AS p
        WHERE p.announcement_id=? AND p.is_broadcasting=1
          AND p.listener_count IS NOT NULL AND p.observed_at>=? AND p.observed_at<=?
        ON CONFLICT(host_handle,event_name) DO UPDATE SET
          started_at=excluded.started_at,ended_at=excluded.ended_at,
          started_jst=excluded.started_jst,ended_jst=excluded.ended_jst,
          sample_count=excluded.sample_count,listener_avg=excluded.listener_avg,
          listener_min=excluded.listener_min,listener_max=excluded.listener_max,
          comment_count=COALESCE(excluded.comment_count,sh_official_broadcast_summary.comment_count),
          session_id=COALESCE(excluded.session_id,sh_official_broadcast_summary.session_id),
          refreshed_at=excluded.refreshed_at`)
        .bind(
          NOGIZAKA_HANDLE,
          row.event_name,
          start,
          end,
          jstDateTime(start),
          jstDateTime(end),
          NOGIZAKA_HANDLE,
          start,
          start,
          NOGIZAKA_HANDLE,
          start,
          start,
          refreshedAt,
          row.id,
          start,
          end,
        ),
      env.OTHER_DB.prepare(`INSERT INTO sh_official_broadcast_series(
          host_handle,event_name,started_at,points_json,source_ref,refreshed_at)
        VALUES (?,?,?,COALESCE((
          SELECT json_group_array(json_array(elapsed_minute,listener_count,source_samples))
          FROM (
            SELECT CAST((p.observed_at-?)/60000 AS INTEGER) AS elapsed_minute,
              ROUND(AVG(p.listener_count),1) AS listener_count,COUNT(*) AS source_samples
            FROM ${PROBES} AS p
            WHERE p.announcement_id=? AND p.is_broadcasting=1
              AND p.listener_count IS NOT NULL AND p.observed_at>=? AND p.observed_at<=?
            GROUP BY elapsed_minute ORDER BY elapsed_minute ASC
          )
        ),'[]'),'stationhead-finalized:nogizaka46smej',?)
        ON CONFLICT(host_handle,event_name) DO UPDATE SET
          started_at=excluded.started_at,points_json=excluded.points_json,
          source_ref=excluded.source_ref,refreshed_at=excluded.refreshed_at`)
        .bind(
          NOGIZAKA_HANDLE,
          row.event_name,
          start,
          start,
          row.id,
          start,
          end,
          refreshedAt,
        ),
    ]);
    materialized += 1;
  }
  return materialized;
}

export async function reconcileNogizakaOfficialAnnouncements(env, _runStartedAt, completedAt = Date.now()) {
  if (!env?.OTHER_DB?.prepare) return { skipped: true, read_models: 0 };
  try {
    const materialized = await materializeEndedReadModels(env, completedAt);
    return { skipped: false, read_models: materialized };
  } catch (error) {
    if (/no such table/i.test(String(error?.message || ''))) {
      return { skipped: true, read_models: 0, reason: 'schema-pending' };
    }
    throw error;
  }
}
