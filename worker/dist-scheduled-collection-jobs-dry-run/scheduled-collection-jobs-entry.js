var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../packages/sh-shared/index.mjs
function finiteNumber(value) {
  if (value === void 0 || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
__name(finiteNumber, "finiteNumber");

// src/shared-utils.js
var DAY_MS = 864e5;
var EMPTY_DEPENDENCIES = Object.freeze({});
var JSON_QUEUE_SEND_OPTIONS = Object.freeze({ contentType: "json" });
var PUBLIC_HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "x-content-type-options": "nosniff",
  vary: "accept-encoding"
});
var normalizeBearer = /* @__PURE__ */ __name((value) => String(value || "").replace(/^Bearer\s+/i, "").trim(), "normalizeBearer");
function jwtExpiryMs(token) {
  try {
    const part = String(token || "").split(".")[1];
    if (!part) return 0;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    return Number(JSON.parse(atob(padded)).exp || 0) * 1e3;
  } catch {
    return 0;
  }
}
__name(jwtExpiryMs, "jwtExpiryMs");
function integer(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}
__name(integer, "integer");
function objectValue(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
__name(objectValue, "objectValue");

// src/recent-daily-summary-publication.js
var DEFAULT_LOOKBACK_DAYS = 7;
var MAX_LOOKBACK_DAYS = 45;
var RECENT_DAILY_PROJECTION_SQL = `SELECT
  channel_id,day_at,period_start,period_end,sample_count,reliable_sample_count,
  listener_sum,listener_min,listener_max,stream_start,stream_end,updated_at
FROM sh_current_daily_summary
WHERE day_at>=? AND day_at<?
ORDER BY day_at ASC,sample_count DESC,period_end DESC,channel_id ASC`;
var RECENT_DAILY_MEMBER_SQL = `SELECT
  channel_id,day_at,last_total_member_count,last_observed_at,host_key
FROM sh_total_member_daily INDEXED BY idx_sh_total_member_daily_latest
WHERE channel_id=? AND day_at>=? AND day_at<?
ORDER BY day_at ASC,last_observed_at DESC,host_key ASC`;
var EXISTING_RECENT_DAILY_SQL = `SELECT period_key,member_start,member_end,member_growth
FROM sh_daily_summary
WHERE period_key>=? AND period_key<?
ORDER BY period_key ASC`;
var INSERT_DAILY_SUMMARY_SQL = `INSERT INTO sh_daily_summary(
  period_key,period_start,period_end,sample_count,reliable_sample_count,
  listener_avg,listener_min,listener_max,stream_start,stream_end,stream_growth,
  member_start,member_end,member_growth,likes_max,distinct_tracks,primary_host,
  quality_score,quality_flags,updated_at
) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
ON CONFLICT(period_key) DO UPDATE SET
  period_start=CASE
    WHEN sh_daily_summary.period_start IS NULL THEN excluded.period_start
    WHEN excluded.period_start IS NULL THEN sh_daily_summary.period_start
    ELSE MIN(sh_daily_summary.period_start,excluded.period_start)
  END,
  period_end=CASE
    WHEN sh_daily_summary.period_end IS NULL THEN excluded.period_end
    WHEN excluded.period_end IS NULL THEN sh_daily_summary.period_end
    ELSE MAX(sh_daily_summary.period_end,excluded.period_end)
  END,
  sample_count=COALESCE(sh_daily_summary.sample_count,excluded.sample_count),
  reliable_sample_count=COALESCE(sh_daily_summary.reliable_sample_count,excluded.reliable_sample_count),
  listener_avg=COALESCE(sh_daily_summary.listener_avg,excluded.listener_avg),
  listener_min=COALESCE(sh_daily_summary.listener_min,excluded.listener_min),
  listener_max=COALESCE(sh_daily_summary.listener_max,excluded.listener_max),
  stream_start=COALESCE(sh_daily_summary.stream_start,excluded.stream_start),
  stream_end=COALESCE(sh_daily_summary.stream_end,excluded.stream_end),
  stream_growth=COALESCE(sh_daily_summary.stream_growth,excluded.stream_growth),
  member_start=COALESCE(excluded.member_start,sh_daily_summary.member_start),
  member_end=COALESCE(excluded.member_end,sh_daily_summary.member_end),
  member_growth=CASE
    WHEN excluded.member_start IS NOT NULL AND excluded.member_end IS NOT NULL
      THEN excluded.member_end-excluded.member_start
    ELSE sh_daily_summary.member_growth
  END,
  updated_at=excluded.updated_at
WHERE
  sh_daily_summary.period_start IS NOT CASE
    WHEN sh_daily_summary.period_start IS NULL THEN excluded.period_start
    WHEN excluded.period_start IS NULL THEN sh_daily_summary.period_start
    ELSE MIN(sh_daily_summary.period_start,excluded.period_start)
  END
  OR sh_daily_summary.period_end IS NOT CASE
    WHEN sh_daily_summary.period_end IS NULL THEN excluded.period_end
    WHEN excluded.period_end IS NULL THEN sh_daily_summary.period_end
    ELSE MAX(sh_daily_summary.period_end,excluded.period_end)
  END
  OR sh_daily_summary.sample_count IS NOT COALESCE(sh_daily_summary.sample_count,excluded.sample_count)
  OR sh_daily_summary.reliable_sample_count IS NOT COALESCE(sh_daily_summary.reliable_sample_count,excluded.reliable_sample_count)
  OR sh_daily_summary.listener_avg IS NOT COALESCE(sh_daily_summary.listener_avg,excluded.listener_avg)
  OR sh_daily_summary.listener_min IS NOT COALESCE(sh_daily_summary.listener_min,excluded.listener_min)
  OR sh_daily_summary.listener_max IS NOT COALESCE(sh_daily_summary.listener_max,excluded.listener_max)
  OR sh_daily_summary.stream_start IS NOT COALESCE(sh_daily_summary.stream_start,excluded.stream_start)
  OR sh_daily_summary.stream_end IS NOT COALESCE(sh_daily_summary.stream_end,excluded.stream_end)
  OR sh_daily_summary.stream_growth IS NOT COALESCE(sh_daily_summary.stream_growth,excluded.stream_growth)
  OR sh_daily_summary.member_start IS NOT COALESCE(excluded.member_start,sh_daily_summary.member_start)
  OR sh_daily_summary.member_end IS NOT COALESCE(excluded.member_end,sh_daily_summary.member_end)
  OR sh_daily_summary.member_growth IS NOT CASE
    WHEN excluded.member_start IS NOT NULL AND excluded.member_end IS NOT NULL
      THEN excluded.member_end-excluded.member_start
    ELSE sh_daily_summary.member_growth
  END`;
function dayKey(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}
__name(dayKey, "dayKey");
function boundedLookback(value) {
  const parsed = integer(value);
  if (parsed == null || parsed < 1) return DEFAULT_LOOKBACK_DAYS;
  return Math.min(MAX_LOOKBACK_DAYS, parsed);
}
__name(boundedLookback, "boundedLookback");
function projectionByDay(rows) {
  const selected = /* @__PURE__ */ new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const dayAt = integer(row?.day_at);
    if (dayAt == null || selected.has(dayAt)) continue;
    selected.set(dayAt, row);
  }
  return selected;
}
__name(projectionByDay, "projectionByDay");
function validCounts(row) {
  const sampleCount = integer(row?.sample_count);
  const reliableSampleCount = integer(row?.reliable_sample_count);
  return sampleCount != null && sampleCount >= 1 && sampleCount <= 1440 && reliableSampleCount != null && reliableSampleCount >= 0 && reliableSampleCount <= sampleCount;
}
__name(validCounts, "validCounts");
function memberStateKey(channelId, dayAt) {
  return `${channelId}:${dayAt}`;
}
__name(memberStateKey, "memberStateKey");
async function loadDailyMemberStates(minuteDb, projections, rangeStart, currentDay) {
  const channelIds = [...new Set([...projections.values()].map((row) => integer(row?.channel_id)).filter((value) => value != null && value > 0))];
  const selected = /* @__PURE__ */ new Map();
  await Promise.all(channelIds.map(async (channelId) => {
    const result = await minuteDb.prepare(RECENT_DAILY_MEMBER_SQL).bind(channelId, rangeStart - DAY_MS, currentDay).all();
    for (const row of result?.results || []) {
      const dayAt = integer(row?.day_at);
      if (dayAt == null) continue;
      const key = memberStateKey(channelId, dayAt);
      if (!selected.has(key)) selected.set(key, row);
    }
  }));
  return selected;
}
__name(loadDailyMemberStates, "loadDailyMemberStates");
function memberBoundaryFromDailyState(memberStates, channelId, dayAt) {
  if (channelId == null || dayAt == null) return null;
  return finiteNumber(memberStates.get(memberStateKey(channelId, dayAt))?.last_total_member_count);
}
__name(memberBoundaryFromDailyState, "memberBoundaryFromDailyState");
async function publishRecentDailySummaries(minuteDb, otherDb, now = Date.now(), lookbackDays = DEFAULT_LOOKBACK_DAYS) {
  if (!minuteDb?.prepare || !otherDb?.prepare) {
    return { skipped: true, reason: "db-binding-missing", published: [], unavailable: [] };
  }
  const currentDay = Math.floor(Number(now) / DAY_MS) * DAY_MS;
  if (!Number.isFinite(currentDay)) {
    return { skipped: true, reason: "invalid-now", published: [], unavailable: [] };
  }
  const days = boundedLookback(lookbackDays);
  const rangeStart = currentDay - days * DAY_MS;
  const existingStart = rangeStart - DAY_MS;
  const [projectionResult, existingResult] = await Promise.all([
    minuteDb.prepare(RECENT_DAILY_PROJECTION_SQL).bind(rangeStart, currentDay).all(),
    otherDb.prepare(EXISTING_RECENT_DAILY_SQL).bind(dayKey(existingStart), dayKey(currentDay)).all()
  ]);
  const projections = projectionByDay(projectionResult?.results || []);
  const existing = new Map((existingResult?.results || []).map((row) => [String(row.period_key), row]));
  const memberStates = await loadDailyMemberStates(minuteDb, projections, rangeStart, currentDay);
  const published = [];
  const unavailable = [];
  const invalid = [];
  for (let dayAt = rangeStart; dayAt < currentDay; dayAt += DAY_MS) {
    const key = dayKey(dayAt);
    const existingRow = existing.get(key);
    const row = projections.get(dayAt);
    if (!row) {
      unavailable.push(key);
      continue;
    }
    if (!validCounts(row)) {
      invalid.push(key);
      continue;
    }
    const channelId = integer(row.channel_id);
    const sampleCount = integer(row.sample_count);
    const reliableSampleCount = integer(row.reliable_sample_count);
    const listenerSum = finiteNumber(row.listener_sum);
    const listenerAvg = reliableSampleCount > 0 && listenerSum != null ? listenerSum / reliableSampleCount : null;
    const streamStart = finiteNumber(row.stream_start);
    const streamEnd = finiteNumber(row.stream_end);
    const memberStart = memberBoundaryFromDailyState(memberStates, channelId, dayAt - DAY_MS);
    const memberEnd = memberBoundaryFromDailyState(memberStates, channelId, dayAt);
    const write = await otherDb.prepare(INSERT_DAILY_SUMMARY_SQL).bind(
      key,
      finiteNumber(row.period_start),
      finiteNumber(row.period_end),
      sampleCount,
      reliableSampleCount,
      listenerAvg,
      finiteNumber(row.listener_min),
      finiteNumber(row.listener_max),
      streamStart,
      streamEnd,
      streamStart != null && streamEnd != null && streamEnd >= streamStart ? streamEnd - streamStart : null,
      memberStart,
      memberEnd,
      memberStart != null && memberEnd != null ? memberEnd - memberStart : null,
      null,
      null,
      null,
      1,
      '["daily_projection_publish"]',
      Number(now)
    ).run();
    if (Number(write?.meta?.changes ?? 1) > 0) {
      published.push(key);
      const nextMemberStart = memberStart ?? finiteNumber(existingRow?.member_start);
      const nextMemberEnd = memberEnd ?? finiteNumber(existingRow?.member_end);
      const nextMemberGrowth = nextMemberStart != null && nextMemberEnd != null ? nextMemberEnd - nextMemberStart : finiteNumber(existingRow?.member_growth);
      existing.set(key, {
        period_key: key,
        member_start: nextMemberStart,
        member_end: nextMemberEnd,
        member_growth: nextMemberGrowth
      });
    }
  }
  return {
    skipped: published.length === 0,
    reason: published.length ? null : "no-recent-summary-repairs-needed",
    published,
    unavailable,
    invalid,
    range: { from: dayKey(rangeStart), to: dayKey(currentDay - DAY_MS) }
  };
}
__name(publishRecentDailySummaries, "publishRecentDailySummaries");

// src/worker-daily-summary-publication.js
var activePublication = null;
function publishRecentDailySummariesFromWorker(env, now = Date.now(), dependencies = {}) {
  const minuteDb = env?.MINUTE_DB;
  const otherDb = env?.OTHER_DB;
  if (!minuteDb?.prepare || !otherDb?.prepare) {
    return Promise.resolve({ skipped: true, reason: "db-binding-missing", published: [], unavailable: [] });
  }
  if (activePublication) return activePublication;
  const publish = dependencies.publish || publishRecentDailySummaries;
  const task = Promise.resolve().then(() => publish(minuteDb, otherDb, now, 7));
  activePublication = task.finally(() => {
    if (activePublication === task || activePublication === guarded) activePublication = null;
  });
  const guarded = activePublication;
  return guarded;
}
__name(publishRecentDailySummariesFromWorker, "publishRecentDailySummariesFromWorker");

// src/stationhead-followers-response.js
var FOLLOWER_HANDLES = Object.freeze([
  "sakuramankai",
  "sakuramankai2",
  "sakurazaka46jp",
  "nogizaka46smej"
]);
var FOLLOWER_EXCLUDED_HANDLES = /* @__PURE__ */ new Set(["46fm", "buddy46"]);
function normalizedFollowerHandle(value) {
  return String(value || "").trim().toLowerCase();
}
__name(normalizedFollowerHandle, "normalizedFollowerHandle");
function sanitizeFollowersPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return payload;
  const handles = Array.isArray(payload.handles) ? payload.handles.filter((handle) => !FOLLOWER_EXCLUDED_HANDLES.has(normalizedFollowerHandle(handle))) : payload.handles;
  const accounts = Array.isArray(payload.accounts) ? payload.accounts.filter((row) => !FOLLOWER_EXCLUDED_HANDLES.has(normalizedFollowerHandle(row?.handle))) : payload.accounts;
  const rows = Array.isArray(payload.rows) ? payload.rows.map((row) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) return row;
    if (!Object.hasOwn(row, "46fm") && !Object.hasOwn(row, "buddy46")) return row;
    const next = { ...row };
    for (const handle of FOLLOWER_EXCLUDED_HANDLES) delete next[handle];
    return next;
  }) : payload.rows;
  const memberships = objectValue(payload.memberships);
  let sanitizedMemberships = memberships ?? void 0;
  if (memberships) {
    sanitizedMemberships = { ...memberships };
    for (const handle of FOLLOWER_EXCLUDED_HANDLES) delete sanitizedMemberships[handle];
  }
  return {
    ...payload,
    ...handles === void 0 ? {} : { handles },
    ...accounts === void 0 ? {} : { accounts },
    ...rows === void 0 ? {} : { rows },
    ...sanitizedMemberships === void 0 ? {} : { memberships: sanitizedMemberships }
  };
}
__name(sanitizeFollowersPayload, "sanitizeFollowersPayload");

// src/pages-response-r2.js
var R2_RESPONSE_KEY_PREFIX = "pages-response/v1/";
var RAW_FORMAT = "raw-response-v1";
function normalizedModelKey(value) {
  const key = String(value || "").trim();
  return key && key.length <= 256 ? key : null;
}
__name(normalizedModelKey, "normalizedModelKey");
function pagesR2ResponseKey(modelKey) {
  const key = normalizedModelKey(modelKey);
  return key ? `${R2_RESPONSE_KEY_PREFIX}${encodeURIComponent(key)}.json` : null;
}
__name(pagesR2ResponseKey, "pagesR2ResponseKey");
async function saveMaterializedR2Response(r2, modelKey, body, status, headers, now, cadenceSeconds, metadata = {}) {
  const key = pagesR2ResponseKey(modelKey);
  if (!key || typeof r2?.put !== "function") return null;
  if (modelKey === "followers") {
    body = JSON.stringify(sanitizeFollowersPayload(JSON.parse(body)));
    headers = { ...headers, "x-followers-normalized": "1" };
  }
  const updatedAt = Number(now) || Date.now();
  const customMetadata = {
    version: "1",
    format: RAW_FORMAT,
    status: String(Number(status) || 200),
    headers_json: JSON.stringify(headers || {}),
    updated_at: String(updatedAt),
    cadence_seconds: String(Math.max(0, Number(cadenceSeconds) || 0))
  };
  for (const [name, value] of Object.entries(objectValue(metadata) || {})) {
    if (value != null && String(value)) customMetadata[name] = String(value);
  }
  await r2.put(key, body, {
    httpMetadata: { contentType: headers?.["content-type"] || "application/json; charset=utf-8" },
    customMetadata
  });
  return {
    bytes: typeof body?.length === "number" ? body.length : 0,
    chunks: 1,
    storage: "r2",
    object_key: key
  };
}
__name(saveMaterializedR2Response, "saveMaterializedR2Response");

// src/read-model-r2.js
function objectOrEmpty(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
__name(objectOrEmpty, "objectOrEmpty");
function stringMetadata(value) {
  if (value == null) return void 0;
  const text = String(value);
  return text || void 0;
}
__name(stringMetadata, "stringMetadata");
function readModelR2Key(modelKey) {
  return pagesR2ResponseKey(modelKey);
}
__name(readModelR2Key, "readModelR2Key");
async function headReadModelR2(bucket, modelKey) {
  const key = readModelR2Key(modelKey);
  return key && typeof bucket?.head === "function" ? bucket.head(key) : null;
}
__name(headReadModelR2, "headReadModelR2");
async function publishReadModelR2(bucket, modelKey, body, {
  status = 200,
  headers = {},
  updatedAt = Date.now(),
  cadenceSeconds = 0,
  sourceRevision = null,
  rendererRevision = null,
  metadata = {}
} = {}) {
  const source = stringMetadata(sourceRevision);
  const renderer = stringMetadata(rendererRevision);
  return saveMaterializedR2Response(
    bucket,
    modelKey,
    String(body),
    status,
    objectOrEmpty(headers),
    updatedAt,
    cadenceSeconds,
    {
      ...source ? { source_revision: source } : {},
      ...renderer ? { renderer_revision: renderer } : {},
      ...objectOrEmpty(metadata)
    }
  );
}
__name(publishReadModelR2, "publishReadModelR2");

// src/history-read-model-publication.js
async function historyPublicationIsComplete(bucket, key, revision) {
  const object = await headReadModelR2(bucket, key);
  return object?.customMetadata?.source_revision === revision;
}
__name(historyPublicationIsComplete, "historyPublicationIsComplete");
function publishHistoryReadModel(bucket, key, payload, {
  now = Date.now(),
  sourceRevision,
  rendererRevision
} = {}) {
  return publishReadModelR2(bucket, key, JSON.stringify(payload), {
    status: 200,
    updatedAt: now,
    cadenceSeconds: 0,
    sourceRevision,
    rendererRevision,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=30, s-maxage=60"
    }
  });
}
__name(publishHistoryReadModel, "publishHistoryReadModel");

// src/read-model-revision.js
async function loadReadModelRevisions(db, keys) {
  const selected = [...new Set((keys || []).map(String).filter(Boolean))];
  if (!selected.length || typeof db?.prepare !== "function") return /* @__PURE__ */ new Map();
  const placeholders = selected.map(() => "?").join(",");
  const result = await db.prepare(`SELECT model_key,revision,updated_at
    FROM sh_read_model_revision WHERE model_key IN (${placeholders})`).bind(...selected).all();
  return new Map((result?.results || []).map((row) => [
    String(row.model_key),
    { revision: Number(row.revision) || 0, updated_at: Number(row.updated_at) || 0 }
  ]));
}
__name(loadReadModelRevisions, "loadReadModelRevisions");
function readModelRevisionToken(revisions, key) {
  const row = revisions?.get?.(key);
  return `${Number(row?.revision) || 0}:${Number(row?.updated_at) || 0}`;
}
__name(readModelRevisionToken, "readModelRevisionToken");

// src/history-read-model-source.js
var HISTORY_READ_MODEL_KEYS = Object.freeze([
  "history:daily",
  "history:weekly",
  "history:broadcasts",
  "host-history:summary"
]);
var HISTORY_RENDERER_REVISION = "worker-history-v2";
var WEEKLY_LIVE_REVISION_KEY = "weekly-ranking";
var TRACK_HISTORY_REVISION_KEY = "track-history";
function sourceRevisionKeys(keys) {
  const selected = new Set(keys);
  if (selected.has("history:daily") || selected.has("history:weekly")) {
    selected.add(TRACK_HISTORY_REVISION_KEY);
  }
  if (selected.has("history:weekly")) selected.add(WEEKLY_LIVE_REVISION_KEY);
  if (selected.has("host-history:summary")) selected.add("history:broadcasts");
  return [...selected];
}
__name(sourceRevisionKeys, "sourceRevisionKeys");
function historyRendererRevision(env) {
  return String(env?.HISTORY_READ_MODEL_RENDERER_REVISION || HISTORY_RENDERER_REVISION);
}
__name(historyRendererRevision, "historyRendererRevision");
async function loadHistorySourceRevisions(env, now = Date.now(), keys = HISTORY_READ_MODEL_KEYS) {
  const selected = [...new Set(keys)];
  if (selected.some((key) => !HISTORY_READ_MODEL_KEYS.includes(key))) {
    throw new Error("invalid history source revision key");
  }
  const revisions = await loadReadModelRevisions(env?.OTHER_DB, sourceRevisionKeys(selected));
  const renderer = historyRendererRevision(env);
  const day = new Date(now).toISOString().slice(0, 10);
  const tracks = readModelRevisionToken(revisions, TRACK_HISTORY_REVISION_KEY);
  const broadcasts = readModelRevisionToken(revisions, "history:broadcasts");
  return Object.fromEntries(selected.map((key) => {
    let revision = `${renderer}:${key}:${readModelRevisionToken(revisions, key)}`;
    if (key === "history:daily" || key === "history:weekly") revision += `:tracks:${tracks}`;
    if (key === "history:weekly") revision += `:live:${readModelRevisionToken(revisions, WEEKLY_LIVE_REVISION_KEY)}`;
    if (key === "host-history:summary") revision += `:broadcasts:${broadcasts}`;
    if (key.startsWith("history:")) revision += `:day:${day}`;
    return [key, revision];
  }));
}
__name(loadHistorySourceRevisions, "loadHistorySourceRevisions");

// ../packages/sh-shared/api-utils.mjs
function isRealIsoDate(value) {
  const valueText = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valueText)) return false;
  const timestamp = Date.parse(`${valueText}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === valueText;
}
__name(isRealIsoDate, "isRealIsoDate");

// ../packages/sh-shared/rollup-summary-sql.mjs
var SUMMARY_COLUMNS = `period_key,period_start,period_end,sample_count,reliable_sample_count,
listener_avg,listener_min,listener_max,stream_start,stream_end,stream_growth,
member_start,member_end,member_growth,likes_max,distinct_tracks,primary_host,
quality_score,quality_flags`;
var MINUTE_STREAM_VALUE_SQL = `CASE
  WHEN source_code IN (3,4) THEN CASE WHEN total_listens>0 THEN total_listens END
  WHEN current_stream_count IS NOT NULL
  AND current_stream_count>0 AND current_stream_count IS NOT total_listens
  THEN current_stream_count END`;
var MINUTE_DAILY_ROWS_CTE = `WITH daily_fact_rows AS MATERIALIZED (
  SELECT
    f.id,f.minute_at AS observed_at,f.channel_id,f.listener_count,f.source_code,
    f.total_member_count,f.reported_total_listens,f.reported_current_stream_count,
    f.broadcast_session_id
  FROM sh_minute_facts AS f INDEXED BY idx_sh_minute_facts_time
  WHERE f.minute_at>=?1 AND f.minute_at<?2
), selected_channel AS (
  SELECT channel_id FROM daily_fact_rows
  GROUP BY channel_id
  ORDER BY COUNT(*) DESC,MAX(observed_at) DESC,channel_id ASC
  LIMIT 1
), selected_rows AS MATERIALIZED (
  SELECT
    f.id,f.observed_at,f.channel_id,f.listener_count,f.source_code,
    COALESCE(d.last_total_member_count,f.total_member_count) AS total_member_count,
    f.reported_total_listens AS total_listens,
    f.reported_current_stream_count AS current_stream_count,
    h.current_handle AS host_handle
  FROM daily_fact_rows AS f
  LEFT JOIN sh_minute_fact_context_v2 AS c ON c.fact_id=f.id
  LEFT JOIN sh_broadcast_sessions AS session ON session.id=f.broadcast_session_id
  LEFT JOIN sh_hosts AS h ON h.id=COALESCE(c.host_id_override,session.host_id)
  LEFT JOIN sh_total_member_daily_latest AS d
    ON d.channel_id=f.channel_id
    AND d.day_at=(f.observed_at/86400000)*86400000
  WHERE f.channel_id=(SELECT channel_id FROM selected_channel)
)`;
var MINUTE_DAILY_SUMMARY_SQL = `${MINUTE_DAILY_ROWS_CTE}
SELECT
  channel_id,MIN(observed_at) AS period_start,MAX(observed_at) AS period_end,
  COUNT(*) AS sample_count,COUNT(listener_count) AS reliable_sample_count,
  AVG(listener_count) AS listener_avg,MIN(listener_count) AS listener_min,
  MAX(listener_count) AS listener_max,NULL AS likes_max,NULL AS distinct_tracks,1 AS quality_score,
  (SELECT ${MINUTE_STREAM_VALUE_SQL} FROM selected_rows
   WHERE ${MINUTE_STREAM_VALUE_SQL} IS NOT NULL
   ORDER BY observed_at ASC,id ASC LIMIT 1) AS stream_start,
  (SELECT ${MINUTE_STREAM_VALUE_SQL} FROM selected_rows
   WHERE ${MINUTE_STREAM_VALUE_SQL} IS NOT NULL
   ORDER BY observed_at DESC,id DESC LIMIT 1) AS stream_end,
  (SELECT total_member_count FROM selected_rows
   WHERE total_member_count IS NOT NULL
   ORDER BY observed_at ASC,id ASC LIMIT 1) AS member_start,
  (SELECT total_member_count FROM selected_rows
   WHERE total_member_count IS NOT NULL
   ORDER BY observed_at DESC,id DESC LIMIT 1) AS member_end,
  (SELECT host_handle FROM selected_rows
   WHERE host_handle IS NOT NULL AND host_handle<>''
   GROUP BY host_handle ORDER BY COUNT(*) DESC,host_handle ASC LIMIT 1) AS primary_host
FROM selected_rows
GROUP BY channel_id`;

// ../packages/sh-shared/history-summary-contract.mjs
var SUMMARY_TABLES = Object.freeze({
  daily: "sh_daily_summary",
  weekly: "sh_weekly_summary",
  monthly: "sh_monthly_summary"
});
function previousSummaryPeriodKey(mode, value) {
  const key = String(value || "");
  if (mode === "monthly") {
    if (!/^\d{4}-\d{2}$/.test(key)) return null;
    const date2 = /* @__PURE__ */ new Date(`${key}-01T00:00:00Z`);
    if (Number.isNaN(date2.getTime())) return null;
    date2.setUTCMonth(date2.getUTCMonth() - 1);
    return date2.toISOString().slice(0, 7);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const date = /* @__PURE__ */ new Date(`${key}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() - (mode === "weekly" ? 7 : 1));
  return date.toISOString().slice(0, 10);
}
__name(previousSummaryPeriodKey, "previousSummaryPeriodKey");

// ../packages/sh-shared/period-completeness.mjs
var DAY_MS2 = 864e5;
var MINUTE_MS = 6e4;
var DAILY_BOUNDARY_TOLERANCE_MS = 15 * MINUTE_MS;
var WEEKLY_BOUNDARY_TOLERANCE_MS = 7 * DAY_MS2 * 0.05;
var MONTHLY_BOUNDARY_TOLERANCE_MS = 30 * DAY_MS2 * 0.05;
var DAILY_EXPECTED_SAMPLE_COUNT = 1440;
var DAILY_MINIMUM_SAMPLE_COUNT = 1;
var SUMMARY_BOUNDARY_TOLERANCE_RATIO = 0.05;
var WEEKLY_MEMBER_BOUNDARY_TOLERANCE_MS = DAY_MS2;
var MONTHLY_MEMBER_BOUNDARY_TOLERANCE_MS = 3 * DAY_MS2;
var KNOWN_DAILY_STREAM_GAPS = /* @__PURE__ */ new Set(["2026-04-30"]);
var EMAIL_WEEKLY_FROM = "2026-01-01";
var EMAIL_WEEKLY_TO_EXCLUSIVE = "2026-07-01";
var SUMMARY_COLLECTION_INTERVALS_MS = [MINUTE_MS, 5 * MINUTE_MS];
function finiteNumber2(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
__name(finiteNumber2, "finiteNumber");
function validDate(value) {
  return isRealIsoDate(value);
}
__name(validDate, "validDate");
function validMonth(value) {
  const text = String(value || "");
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(text);
}
__name(validMonth, "validMonth");
function periodBoundaryToleranceMs(mode, periodKey = null) {
  if (mode === "weekly") return WEEKLY_BOUNDARY_TOLERANCE_MS;
  if (mode === "monthly") {
    const bounds = periodKey ? expectedPeriodBounds(mode, periodKey) : null;
    return bounds ? (bounds.end - bounds.start) * SUMMARY_BOUNDARY_TOLERANCE_RATIO : MONTHLY_BOUNDARY_TOLERANCE_MS;
  }
  return DAILY_BOUNDARY_TOLERANCE_MS;
}
__name(periodBoundaryToleranceMs, "periodBoundaryToleranceMs");
function memberBoundaryToleranceMs(mode) {
  if (mode === "weekly") return WEEKLY_MEMBER_BOUNDARY_TOLERANCE_MS;
  if (mode === "monthly") return MONTHLY_MEMBER_BOUNDARY_TOLERANCE_MS;
  return DAY_MS2;
}
__name(memberBoundaryToleranceMs, "memberBoundaryToleranceMs");
function parseQualityFlags(value) {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
  } catch {
  }
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}
__name(parseQualityFlags, "parseQualityFlags");
function appendFlags(value, flags) {
  const merged = new Set(parseQualityFlags(value));
  for (const flag of flags) merged.add(flag);
  return JSON.stringify([...merged]);
}
__name(appendFlags, "appendFlags");
function nextMonthKey(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const next = new Date(Date.UTC(year, month, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}
__name(nextMonthKey, "nextMonthKey");
function expectedPeriodBounds(mode, periodKey) {
  if (mode === "daily") {
    if (!validDate(periodKey)) return null;
    const start = Date.parse(`${periodKey}T00:00:00Z`);
    return Number.isFinite(start) ? { start, end: start + DAY_MS2 } : null;
  }
  if (mode === "weekly") {
    if (!validDate(periodKey)) return null;
    const start = Date.parse(`${periodKey}T00:00:00Z`);
    return Number.isFinite(start) ? { start, end: start + 7 * DAY_MS2 } : null;
  }
  if (mode === "monthly") {
    const monthKey = validMonth(periodKey) ? periodKey : validDate(periodKey) ? String(periodKey).slice(0, 7) : null;
    if (!monthKey) return null;
    const start = Date.parse(`${monthKey}-01T00:00:00Z`);
    const end = Date.parse(`${nextMonthKey(monthKey)}-01T00:00:00Z`);
    return Number.isFinite(start) && Number.isFinite(end) ? { start, end } : null;
  }
  return null;
}
__name(expectedPeriodBounds, "expectedPeriodBounds");
function currentPeriodKey(mode, now = Date.now()) {
  const current = new Date(now);
  const year = current.getUTCFullYear();
  const month = current.getUTCMonth() + 1;
  const day = current.getUTCDate();
  if (mode === "daily") return current.toISOString().slice(0, 10);
  if (mode === "monthly") return `${year}-${String(month).padStart(2, "0")}`;
  const monday = new Date(Date.UTC(year, month - 1, day));
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  return monday.toISOString().slice(0, 10);
}
__name(currentPeriodKey, "currentPeriodKey");
function isTrustedEmailWeekly(row) {
  const periodKey = String(row?.period_key || "");
  return periodKey >= EMAIL_WEEKLY_FROM && periodKey < EMAIL_WEEKLY_TO_EXCLUSIVE;
}
__name(isTrustedEmailWeekly, "isTrustedEmailWeekly");
function withinPeriodBoundaryTolerance(observedAt, boundaryAt, toleranceMs = DAILY_BOUNDARY_TOLERANCE_MS) {
  const observed = finiteNumber2(observedAt);
  const boundary = finiteNumber2(boundaryAt);
  return observed != null && boundary != null && Math.abs(observed - boundary) <= toleranceMs;
}
__name(withinPeriodBoundaryTolerance, "withinPeriodBoundaryTolerance");
function evaluatePeriodCompleteness({
  mode,
  periodKey,
  firstObservedAt,
  lastObservedAt,
  sampleCount,
  qualityFlags,
  now = Date.now(),
  toleranceMs,
  knownGap = false
}) {
  const bounds = expectedPeriodBounds(mode, periodKey);
  if (!bounds) return { complete: false, trusted: false, reasons: ["invalid_period_key"], bounds: null };
  const suppliedTolerance = finiteNumber2(toleranceMs);
  const effectiveToleranceMs = suppliedTolerance == null ? periodBoundaryToleranceMs(mode, periodKey) : Math.max(0, suppliedTolerance);
  const current = now < bounds.end + effectiveToleranceMs;
  const trusted = mode === "weekly" && isTrustedEmailWeekly({ period_key: periodKey, quality_flags: qualityFlags });
  if (trusted && !current) return { complete: true, trusted: true, reasons: [], bounds };
  const reasons = [];
  if (current) reasons.push("current_period");
  if (knownGap) reasons.push("known_collection_gap");
  const samples = finiteNumber2(sampleCount);
  if (mode === "daily" && samples != null) {
    if (samples < DAILY_MINIMUM_SAMPLE_COUNT) reasons.push("insufficient_samples");
    if (samples > DAILY_EXPECTED_SAMPLE_COUNT) reasons.push("excess_samples");
  }
  if (!withinPeriodBoundaryTolerance(firstObservedAt, bounds.start, effectiveToleranceMs)) reasons.push("missing_period_start");
  if (!withinPeriodBoundaryTolerance(lastObservedAt, bounds.end, effectiveToleranceMs)) reasons.push("missing_period_end");
  return { complete: reasons.length === 0, trusted: false, reasons, bounds };
}
__name(evaluatePeriodCompleteness, "evaluatePeriodCompleteness");
function qualityFlagsForReasons(reasons) {
  const flags = [];
  if (reasons.includes("current_period")) flags.push("incomplete_current_period");
  if (reasons.includes("known_collection_gap")) flags.push("known_collection_gap");
  if (reasons.includes("insufficient_samples")) flags.push("incomplete_sample_count");
  if (reasons.includes("excess_samples")) flags.push("excess_sample_count");
  if (reasons.includes("missing_period_start")) flags.push("incomplete_period_start");
  if (reasons.includes("missing_period_end")) flags.push("incomplete_period_end");
  if (reasons.includes("invalid_period_key")) flags.push("invalid_period_key");
  if (reasons.includes("missing_daily_coverage")) flags.push("incomplete_daily_coverage");
  if (reasons.includes("missing_daily_stream_boundary")) flags.push("incomplete_daily_stream_boundary");
  if (reasons.includes("missing_summary_stream_boundary")) flags.push("incomplete_summary_stream_boundary");
  if (reasons.includes("insufficient_daily_samples")) flags.push("incomplete_daily_samples");
  if (reasons.includes("missing_listener_average")) flags.push("missing_listener_average");
  if (reasons.includes("missing_summary_stream_start")) flags.push("incomplete_summary_stream_start");
  if (reasons.includes("missing_summary_stream_end")) flags.push("incomplete_summary_stream_end");
  if (reasons.includes("invalid_summary_stream_order")) flags.push("invalid_summary_stream_order");
  if (reasons.includes("missing_summary_member_start")) flags.push("incomplete_summary_member_start");
  if (reasons.includes("missing_summary_member_end")) flags.push("incomplete_summary_member_end");
  return flags;
}
__name(qualityFlagsForReasons, "qualityFlagsForReasons");
async function loadSummaryDailyCoverage(db, rows, mode) {
  if (mode === "daily" || !rows?.length) return null;
  const bounds = rows.map((row) => expectedPeriodBounds(mode, row?.period_key)).filter(Boolean);
  if (!bounds.length) return [];
  const margin = memberBoundaryToleranceMs(mode);
  const start = Math.min(...bounds.map((period) => period.start)) - margin;
  const end = Math.max(...bounds.map((period) => period.end)) + margin + DAY_MS2;
  const from = new Date(start).toISOString().slice(0, 10);
  const to = new Date(end).toISOString().slice(0, 10);
  const result = await db.prepare(`SELECT period_key,period_start,period_end,
      sample_count,reliable_sample_count,stream_start,stream_end,member_start,member_end
    FROM sh_daily_summary WHERE period_key>=? AND period_key<?
    ORDER BY period_key ASC LIMIT 2000`).bind(from, to).all();
  return result.results || [];
}
__name(loadSummaryDailyCoverage, "loadSummaryDailyCoverage");
function inferCollectionIntervalMs(day) {
  const samples = finiteNumber2(day?.sample_count) ?? finiteNumber2(day?.reliable_sample_count);
  if (samples == null || samples <= 0) return MINUTE_MS;
  const first = finiteNumber2(day?.period_start);
  const last = finiteNumber2(day?.period_end);
  const span = first != null && last != null && last >= first ? Math.min(DAY_MS2, last - first) : DAY_MS2;
  let best = SUMMARY_COLLECTION_INTERVALS_MS[0];
  let bestScore = Infinity;
  for (const interval of SUMMARY_COLLECTION_INTERVALS_MS) {
    const expected = Math.max(1, Math.floor(span / interval) + 1);
    const score = Math.abs(samples - expected) / expected;
    if (score < bestScore) {
      best = interval;
      bestScore = score;
    }
  }
  return best;
}
__name(inferCollectionIntervalMs, "inferCollectionIntervalMs");
function dailyListenerCoverage(day, dayAt) {
  if (!day) return 0;
  const samples = finiteNumber2(day?.reliable_sample_count) ?? finiteNumber2(day?.sample_count);
  if (samples == null || samples <= 0) return 0;
  const interval = inferCollectionIntervalMs(day);
  const first = finiteNumber2(day?.period_start);
  const last = finiteNumber2(day?.period_end);
  if (first == null || last == null || last < first) {
    return Math.min(1, samples / Math.max(1, DAY_MS2 / interval));
  }
  const start = Math.max(dayAt, Math.min(dayAt + DAY_MS2, first));
  const end = Math.max(dayAt, Math.min(dayAt + DAY_MS2, last));
  const span = Math.max(0, end - start);
  const timeCoverage = Math.min(1, span > 0 ? span / DAY_MS2 : interval / DAY_MS2);
  const expectedWithinSpan = Math.max(1, Math.floor(span / interval) + 1);
  const density = Math.min(1, samples / expectedWithinSpan);
  return Math.min(1, timeCoverage * density);
}
__name(dailyListenerCoverage, "dailyListenerCoverage");
function summaryListenerCoverage(row, mode, dailyRows) {
  if (!Array.isArray(dailyRows)) return null;
  const bounds = expectedPeriodBounds(mode, row?.period_key);
  if (!bounds) return { ratio: 0, expectedDays: 0, missingDays: 0, sparseDays: 0 };
  const byDay = new Map(dailyRows.map((day) => [String(day?.period_key || ""), day]));
  let coverage = 0;
  let expectedDays = 0;
  let missingDays = 0;
  let sparseDays = 0;
  for (let dayAt = bounds.start; dayAt < bounds.end; dayAt += DAY_MS2) {
    expectedDays += 1;
    const key = new Date(dayAt).toISOString().slice(0, 10);
    const day = byDay.get(key);
    if (!day) {
      missingDays += 1;
      continue;
    }
    const dayCoverage = dailyListenerCoverage(day, dayAt);
    coverage += dayCoverage;
    if (dayCoverage < 0.5) sparseDays += 1;
  }
  return {
    ratio: expectedDays ? coverage / expectedDays : 0,
    expectedDays,
    missingDays,
    sparseDays
  };
}
__name(summaryListenerCoverage, "summaryListenerCoverage");
function nearestDailyMemberBoundary(dailyRows, targetAt, toleranceMs) {
  if (!Array.isArray(dailyRows)) return null;
  let best = null;
  for (const day of dailyRows) {
    const key = String(day?.period_key || "");
    if (!validDate(key)) continue;
    const dayStart = Date.parse(`${key}T00:00:00Z`);
    const candidates = [
      { value: finiteNumber2(day?.member_start), observedAt: dayStart },
      { value: finiteNumber2(day?.member_end), observedAt: dayStart + DAY_MS2 }
    ];
    for (const candidate of candidates) {
      if (candidate.value == null) continue;
      const distance = Math.abs(candidate.observedAt - targetAt);
      if (distance > toleranceMs) continue;
      if (!best || distance < best.distance) best = { ...candidate, distance };
    }
  }
  return best;
}
__name(nearestDailyMemberBoundary, "nearestDailyMemberBoundary");
function resolveMemberBoundary(row, dailyRows, field, fallbackAt, targetAt, toleranceMs) {
  const fallbackValue = finiteNumber2(row?.[field]);
  if (fallbackValue != null && withinPeriodBoundaryTolerance(fallbackAt, targetAt, toleranceMs)) {
    return { value: fallbackValue, observedAt: finiteNumber2(fallbackAt) };
  }
  return nearestDailyMemberBoundary(dailyRows, targetAt, toleranceMs);
}
__name(resolveMemberBoundary, "resolveMemberBoundary");
function summaryMetricAssessment(row, mode, dailyRows) {
  const bounds = expectedPeriodBounds(mode, row?.period_key);
  if (!bounds) return null;
  const tolerance = (bounds.end - bounds.start) * SUMMARY_BOUNDARY_TOLERANCE_RATIO;
  const memberTolerance = memberBoundaryToleranceMs(mode);
  const hasBoundaryStart = Object.hasOwn(row || {}, "boundary_start_at");
  const hasBoundaryEnd = Object.hasOwn(row || {}, "boundary_end_at");
  const startAt = hasBoundaryStart ? row?.boundary_start_at : row?.period_start;
  const endAt = hasBoundaryEnd ? row?.boundary_end_at : row?.period_end;
  const startNear = withinPeriodBoundaryTolerance(startAt, bounds.start, tolerance);
  const endNear = withinPeriodBoundaryTolerance(endAt, bounds.end, tolerance);
  const listenerCoverage = summaryListenerCoverage(row, mode, dailyRows);
  const listenerAverageReady = finiteNumber2(row?.listener_avg) != null;
  const streamStart = finiteNumber2(row?.stream_start);
  const streamEnd = finiteNumber2(row?.stream_end);
  const memberStartBoundary = resolveMemberBoundary(
    row,
    dailyRows,
    "member_start",
    startAt,
    bounds.start,
    memberTolerance
  );
  const memberEndBoundary = resolveMemberBoundary(
    row,
    dailyRows,
    "member_end",
    endAt,
    bounds.end,
    memberTolerance
  );
  const streamStartReady = startNear && streamStart != null && streamStart > 0;
  const streamEndReady = endNear && streamEnd != null && streamEnd > 0;
  const memberStartReady = memberStartBoundary != null;
  const memberEndReady = memberEndBoundary != null;
  const streamOrderValid = !streamStartReady || !streamEndReady || streamEnd >= streamStart;
  const reasons = [];
  if (listenerCoverage?.missingDays) reasons.push("missing_daily_coverage");
  if (listenerCoverage?.sparseDays) reasons.push("insufficient_daily_samples");
  if (!listenerAverageReady) reasons.push("missing_listener_average");
  if (!streamStartReady) reasons.push("missing_summary_stream_start");
  if (!streamEndReady) reasons.push("missing_summary_stream_end");
  if (!streamOrderValid) reasons.push("invalid_summary_stream_order");
  if (!memberStartReady) reasons.push("missing_summary_member_start");
  if (!memberEndReady) reasons.push("missing_summary_member_end");
  return {
    listenerCoverage,
    listenerAverageReady,
    streamStartReady,
    streamEndReady,
    memberStartReady,
    memberEndReady,
    memberStart: memberStartBoundary?.value ?? null,
    memberEnd: memberEndBoundary?.value ?? null,
    memberStartAt: memberStartBoundary?.observedAt ?? null,
    memberEndAt: memberEndBoundary?.observedAt ?? null,
    streamOrderValid,
    reasons
  };
}
__name(summaryMetricAssessment, "summaryMetricAssessment");
function isBoundaryOnlyIncomplete(reasons) {
  return reasons.length > 0 && reasons.every((reason) => reason === "missing_period_start" || reason === "missing_period_end");
}
__name(isBoundaryOnlyIncomplete, "isBoundaryOnlyIncomplete");
function dailyMemberMetrics(row) {
  const memberStart = finiteNumber2(row?.member_start);
  const memberEnd = finiteNumber2(row?.member_end);
  const ready = memberStart != null && memberEnd != null;
  return {
    memberStart,
    memberEnd,
    memberGrowth: ready ? memberEnd - memberStart : null,
    ready
  };
}
__name(dailyMemberMetrics, "dailyMemberMetrics");
function applyDailyCompleteness(row, evaluation) {
  const reasons = evaluation.reasons;
  const member = dailyMemberMetrics(row);
  const normalizedRow = {
    ...row,
    member_start: member.memberStart,
    member_end: member.memberEnd,
    member_growth: member.memberGrowth,
    member_growth_excluded: !member.ready
  };
  if (!reasons.length) {
    return {
      row: {
        ...normalizedRow,
        period_complete: true,
        listener_metrics_excluded: false,
        stream_growth_excluded: false,
        exclusion_reasons: []
      },
      excluded: false
    };
  }
  const qualityFlags = appendFlags(row?.quality_flags, qualityFlagsForReasons(reasons));
  if (isBoundaryOnlyIncomplete(reasons)) {
    return {
      row: {
        ...normalizedRow,
        period_complete: false,
        listener_metrics_excluded: false,
        stream_growth_excluded: false,
        exclusion_reasons: reasons,
        quality_flags: qualityFlags
      },
      excluded: false
    };
  }
  return {
    row: {
      ...normalizedRow,
      listener_avg: null,
      listener_min: null,
      listener_max: null,
      stream_growth: null,
      member_growth: null,
      period_complete: false,
      listener_metrics_excluded: true,
      stream_growth_excluded: true,
      member_growth_excluded: true,
      exclusion_reasons: reasons,
      quality_flags: qualityFlags
    },
    excluded: true
  };
}
__name(applyDailyCompleteness, "applyDailyCompleteness");
function applySummaryCompleteness(rows, mode, now = Date.now(), dailyCoverage = null) {
  let excludedCount = 0;
  const completedRows = (Array.isArray(rows) ? rows : []).map((row) => {
    const periodKey = String(row?.period_key || "");
    const hasBoundaryStart = Object.hasOwn(row || {}, "boundary_start_at");
    const hasBoundaryEnd = Object.hasOwn(row || {}, "boundary_end_at");
    const evaluation = evaluatePeriodCompleteness({
      mode,
      periodKey,
      firstObservedAt: hasBoundaryStart ? row?.boundary_start_at : row?.period_start,
      lastObservedAt: hasBoundaryEnd ? row?.boundary_end_at : row?.period_end,
      sampleCount: row?.sample_count,
      qualityFlags: row?.quality_flags,
      now,
      knownGap: mode === "daily" && KNOWN_DAILY_STREAM_GAPS.has(periodKey)
    });
    if (mode === "daily") {
      const result = applyDailyCompleteness(row, evaluation);
      if (result.excluded) excludedCount += 1;
      return result.row;
    }
    if (evaluation.trusted && evaluation.complete) {
      return {
        ...row,
        period_complete: true,
        listener_metrics_excluded: false,
        listener_average_excluded: false,
        stream_growth_excluded: false,
        member_growth_excluded: false,
        exclusion_reasons: []
      };
    }
    const hardIncomplete = evaluation.reasons.includes("current_period") || evaluation.reasons.includes("invalid_period_key");
    const assessment = summaryMetricAssessment(row, mode, dailyCoverage);
    if (!assessment || hardIncomplete) {
      const reasons2 = [.../* @__PURE__ */ new Set([...evaluation.reasons, ...assessment?.reasons || []])];
      excludedCount += 1;
      return {
        ...row,
        listener_avg: null,
        listener_min: null,
        listener_max: null,
        stream_start: null,
        stream_end: null,
        member_start: null,
        member_end: null,
        stream_growth: null,
        member_growth: null,
        period_complete: false,
        listener_metrics_excluded: true,
        listener_average_excluded: true,
        stream_growth_excluded: true,
        member_growth_excluded: true,
        exclusion_reasons: reasons2,
        quality_flags: appendFlags(row?.quality_flags, qualityFlagsForReasons(reasons2))
      };
    }
    const streamStart = finiteNumber2(row?.stream_start);
    const streamEnd = finiteNumber2(row?.stream_end);
    const memberStart = assessment.memberStart;
    const memberEnd = assessment.memberEnd;
    const streamGrowthReady = assessment.streamStartReady && assessment.streamEndReady && assessment.streamOrderValid;
    const memberGrowthReady = assessment.memberStartReady && assessment.memberEndReady;
    const reasons = [.../* @__PURE__ */ new Set([...evaluation.reasons, ...assessment.reasons])];
    const periodComplete = reasons.length === 0;
    const listenerMin = finiteNumber2(row?.listener_min);
    const listenerMax = finiteNumber2(row?.listener_max);
    const anyExcluded = !assessment.listenerAverageReady || !streamGrowthReady || !memberGrowthReady;
    if (anyExcluded || !periodComplete) excludedCount += 1;
    return {
      ...row,
      listener_avg: assessment.listenerAverageReady ? row?.listener_avg : null,
      listener_min: listenerMin == null ? null : row?.listener_min,
      listener_max: listenerMax == null ? null : row?.listener_max,
      stream_start: assessment.streamStartReady ? row?.stream_start : null,
      stream_end: assessment.streamEndReady ? row?.stream_end : null,
      member_start: assessment.memberStartReady ? memberStart : null,
      member_end: assessment.memberEndReady ? memberEnd : null,
      stream_growth: streamGrowthReady ? streamEnd - streamStart : null,
      member_growth: memberGrowthReady ? memberEnd - memberStart : null,
      period_complete: periodComplete,
      listener_metrics_excluded: !assessment.listenerAverageReady,
      listener_average_excluded: !assessment.listenerAverageReady,
      stream_growth_excluded: !streamGrowthReady,
      member_growth_excluded: !memberGrowthReady,
      listener_coverage_ratio: assessment.listenerCoverage?.ratio ?? null,
      exclusion_reasons: reasons,
      quality_flags: appendFlags(row?.quality_flags, qualityFlagsForReasons(reasons))
    };
  });
  return { rows: completedRows, excludedCount };
}
__name(applySummaryCompleteness, "applySummaryCompleteness");

// ../packages/sh-shared/known-history-gap.mjs
var DAY_MS3 = 864e5;
var KNOWN_HISTORY_GAP_RANGES = Object.freeze([
  { start: "2025-09-13", end: "2025-09-23" },
  { start: "2026-01-14", end: "2026-06-22" }
]);
var GAP_RANGES = KNOWN_HISTORY_GAP_RANGES.map(({ start, end }) => ({
  start: Date.parse(`${start}T00:00:00Z`),
  end: Date.parse(`${end}T00:00:00Z`) + DAY_MS3
}));
var MISSING_VALUE = "-";
var MISSING_FIELDS = [
  "sample_count",
  "reliable_sample_count",
  "listener_avg",
  "listener_min",
  "listener_max",
  "stream_start",
  "stream_end",
  "stream_growth",
  "member_start",
  "member_end",
  "member_growth",
  "likes_max",
  "distinct_tracks",
  "primary_host",
  "quality_score"
];
function requestBounds(from, to) {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`) + DAY_MS3;
  return Number.isFinite(start) && Number.isFinite(end) ? { start, end } : null;
}
__name(requestBounds, "requestBounds");
function overlaps(left, right) {
  return Boolean(left && right && left.start < right.end && left.end > right.start);
}
__name(overlaps, "overlaps");
function mondayKey(dateKey) {
  const date = /* @__PURE__ */ new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}
__name(mondayKey, "mondayKey");
function addDays(dateKey, days) {
  const date = /* @__PURE__ */ new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
__name(addDays, "addDays");
function addMonth(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}
__name(addMonth, "addMonth");
function isKnownMissingPeriod(mode, periodKey) {
  const bounds = expectedPeriodBounds(mode, periodKey);
  return GAP_RANGES.some((range) => overlaps(bounds, range));
}
__name(isKnownMissingPeriod, "isKnownMissingPeriod");
function knownMissingPeriodKeys(mode) {
  const keys = [];
  if (mode === "daily") {
    for (const range of KNOWN_HISTORY_GAP_RANGES) {
      for (let key = range.start; key <= range.end; key = addDays(key, 1)) keys.push(key);
    }
    return [...new Set(keys)].sort();
  }
  if (mode === "weekly") {
    for (const range of KNOWN_HISTORY_GAP_RANGES) {
      for (let key = mondayKey(range.start); key <= range.end; key = addDays(key, 7)) keys.push(key);
    }
    return [...new Set(keys)].sort();
  }
  if (mode === "monthly") {
    for (const range of KNOWN_HISTORY_GAP_RANGES) {
      for (let key = range.start.slice(0, 7); key <= range.end.slice(0, 7); key = addMonth(key)) keys.push(key);
    }
    return [...new Set(keys)].sort();
  }
  return keys;
}
__name(knownMissingPeriodKeys, "knownMissingPeriodKeys");
function missingRow(mode, periodKey, existing) {
  const bounds = expectedPeriodBounds(mode, periodKey);
  const row = {
    ...existing || {},
    period_key: periodKey,
    period_start: existing?.period_start ?? bounds?.start ?? null,
    period_end: existing?.period_end ?? bounds?.end ?? null,
    known_missing: true,
    synthetic_missing: !existing,
    quality_flags: JSON.stringify(["known_missing_period"])
  };
  for (const field of MISSING_FIELDS) row[field] = MISSING_VALUE;
  return row;
}
__name(missingRow, "missingRow");
function materializeKnownMissingPeriods(rows, mode, from, to, now = Date.now()) {
  if (!["daily", "weekly", "monthly"].includes(mode)) return Array.isArray(rows) ? rows : [];
  const requested = requestBounds(from, to);
  if (!requested) return Array.isArray(rows) ? rows : [];
  const currentKey = currentPeriodKey(mode, now);
  const byKey = new Map((Array.isArray(rows) ? rows : []).map((row) => [String(row?.period_key || ""), row]).filter(([key]) => key));
  for (const periodKey of knownMissingPeriodKeys(mode)) {
    if (periodKey >= currentKey) continue;
    const bounds = expectedPeriodBounds(mode, periodKey);
    if (!overlaps(bounds, requested)) continue;
    byKey.set(periodKey, missingRow(mode, periodKey, byKey.get(periodKey)));
  }
  return [...byKey.values()].sort((left, right) => String(left?.period_key || "").localeCompare(String(right?.period_key || "")));
}
__name(materializeKnownMissingPeriods, "materializeKnownMissingPeriods");

// ../packages/sh-shared/materialized-history-summary.mjs
var MAX_DAILY_MINUTE_SAMPLES = 1440;
var TRACK_HISTORY_DAY_INDEX_KEY = "track-history-days/v1/index.json";
function finiteNumber3(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
__name(finiteNumber3, "finiteNumber");
function summaryLimit(mode) {
  if (mode === "daily") return 800;
  if (mode === "weekly") return 160;
  return 60;
}
__name(summaryLimit, "summaryLimit");
function validateDailySummaryRows(rows) {
  for (const row of rows) {
    const sampleCount = Number(row?.sample_count);
    const reliableSampleCount = Number(row?.reliable_sample_count);
    if (!Number.isInteger(sampleCount) || sampleCount < 1 || sampleCount > MAX_DAILY_MINUTE_SAMPLES) {
      throw new Error(`daily summary ${row?.period_key || "unknown"} has invalid sample_count: ${row?.sample_count}`);
    }
    if (!Number.isInteger(reliableSampleCount) || reliableSampleCount < 0 || reliableSampleCount > sampleCount) {
      throw new Error(`daily summary ${row?.period_key || "unknown"} has invalid reliable_sample_count: ${row?.reliable_sample_count}`);
    }
  }
  return rows;
}
__name(validateDailySummaryRows, "validateDailySummaryRows");
function trackPeriodKey(mode, day) {
  if (mode === "daily") return day;
  if (mode === "monthly") return day.slice(0, 7);
  const timestamp = Date.parse(`${day}T00:00:00Z`);
  const date = new Date(timestamp);
  const offset = (date.getUTCDay() + 6) % 7;
  return new Date(timestamp - offset * 864e5).toISOString().slice(0, 10);
}
__name(trackPeriodKey, "trackPeriodKey");
async function objectJson(object) {
  if (!object) return null;
  if (typeof object.json === "function") return object.json();
  if (typeof object.text === "function") return JSON.parse(await object.text());
  return null;
}
__name(objectJson, "objectJson");
function aggregateTrackCounts(mode, rows) {
  const totals = /* @__PURE__ */ new Map();
  for (const row of rows || []) {
    const day = String(row?.play_date || "");
    if (!isRealIsoDate(day)) continue;
    const count = finiteNumber3(row?.play_count);
    if (count == null) continue;
    const key = trackPeriodKey(mode, day);
    totals.set(key, (totals.get(key) || 0) + count);
  }
  return totals;
}
__name(aggregateTrackCounts, "aggregateTrackCounts");
async function loadTrackCountsFromR2(r2, mode, from, to) {
  const payload = await objectJson(await r2.get(TRACK_HISTORY_DAY_INDEX_KEY));
  if (!payload || Number(payload.version) !== 1 || !Array.isArray(payload.dates)) return /* @__PURE__ */ new Map();
  const counts = payload.play_counts && typeof payload.play_counts === "object" ? payload.play_counts : {};
  const rows = payload.dates.map(String).filter((day) => isRealIsoDate(day) && day >= from && day <= to).map((day) => ({ play_date: day, play_count: counts[day] })).filter((row) => finiteNumber3(row.play_count) != null);
  return aggregateTrackCounts(mode, rows);
}
__name(loadTrackCountsFromR2, "loadTrackCountsFromR2");
async function loadTrackCountsFromService(service, mode, from, to) {
  const url = new URL("https://pages-read-model.internal/_internal/pages-response");
  url.searchParams.set("key", "track-history");
  url.searchParams.set("api", "1");
  url.searchParams.set("counts_only", "1");
  url.searchParams.set("from", from);
  url.searchParams.set("to", to);
  const response = await service.fetch(new Request(url, {
    method: "GET",
    headers: { accept: "application/json" }
  }));
  if (!response?.ok) return /* @__PURE__ */ new Map();
  const payload = await response.json().catch(() => null);
  if (!payload?.ok || !Array.isArray(payload.rows)) return /* @__PURE__ */ new Map();
  return aggregateTrackCounts(mode, payload.rows);
}
__name(loadTrackCountsFromService, "loadTrackCountsFromService");
async function loadPeriodTrackCounts(env, mode, from, to) {
  if (typeof env?.PAGES_RESPONSE_R2?.get === "function") {
    return loadTrackCountsFromR2(env.PAGES_RESPONSE_R2, mode, from, to);
  }
  const service = env?.PAGES_READ_MODEL_SERVICE;
  if (typeof service?.fetch === "function") {
    return loadTrackCountsFromService(service, mode, from, to);
  }
  return /* @__PURE__ */ new Map();
}
__name(loadPeriodTrackCounts, "loadPeriodTrackCounts");
async function loadMaterializedSummary(env, mode, from, to, now = Date.now()) {
  if (!env?.OTHER_DB) throw new Error("OTHER_DB binding missing");
  const table = SUMMARY_TABLES[mode];
  if (!table) throw new Error(`unsupported summary mode: ${mode}`);
  const currentKey = currentPeriodKey(mode, now);
  const currentFilter = mode === "daily" ? " AND period_key<?" : "";
  const previousDailyKey = mode === "daily" ? previousSummaryPeriodKey("daily", from) : null;
  const queryFrom = previousDailyKey || from;
  const queryLimit = summaryLimit(mode) + (mode === "daily" && queryFrom < from ? 1 : 0);
  const statement = env.OTHER_DB.prepare(
    `SELECT ${SUMMARY_COLUMNS} FROM ${table}
     WHERE period_key>=? AND period_key<=?${currentFilter}
     ORDER BY period_key ASC LIMIT ?`
  );
  const bindings = mode === "daily" ? [queryFrom, to, currentKey, queryLimit] : [from, to, queryLimit];
  const result = await statement.bind(...bindings).all();
  const fetchedRows = result.results || [];
  if (mode === "daily") validateDailySummaryRows(fetchedRows);
  const rows = mode === "daily" ? fetchedRows.filter((row) => String(row?.period_key || "") >= from) : fetchedRows;
  const trackCountSourceAvailable = typeof env?.PAGES_RESPONSE_R2?.get === "function" || typeof env?.PAGES_READ_MODEL_SERVICE?.fetch === "function";
  const shouldLoadTrackCounts = trackCountSourceAvailable && rows.some((row) => {
    const key = String(row?.period_key || "");
    if (isKnownMissingPeriod(mode, key)) return false;
    return key === currentKey || key < currentKey && finiteNumber3(row?.distinct_tracks) == null;
  });
  const trackCounts = shouldLoadTrackCounts ? await loadPeriodTrackCounts(env, mode, from, to) : /* @__PURE__ */ new Map();
  const dailyCoverage = await loadSummaryDailyCoverage(env.OTHER_DB, rows, mode);
  const completed = applySummaryCompleteness(rows, mode, now, dailyCoverage);
  const enrichedRows = completed.rows.map((row) => {
    const key = String(row?.period_key || "");
    const calculated = finiteNumber3(trackCounts.get(key));
    if (key === currentKey && calculated != null) return { ...row, distinct_tracks: calculated };
    if (finiteNumber3(row?.distinct_tracks) == null && calculated != null) return { ...row, distinct_tracks: calculated };
    return row;
  });
  return {
    rows: materializeKnownMissingPeriods(enrichedRows, mode, from, to, now),
    excluded_stream_growth_count: completed.excludedCount,
    boundary_evidence_count: 0,
    live_overlay_count: 0,
    latest_live_observed_at: null,
    live_truncated: false,
    live_source: "summary-only",
    storage_source: shouldLoadTrackCounts ? `other.${table}+r2.track-history-days` : `other.${table}`
  };
}
__name(loadMaterializedSummary, "loadMaterializedSummary");

// ../packages/sh-shared/broadcast-history.mjs
var DAY_MS4 = 864e5;
var OFFICIAL_BROADCAST_METADATA = /* @__PURE__ */ new Map([
  ["2024.07.23\u300EYUI KOBAYASHI GRADUATION CONCERT\u300FStationhead Listening Party", {
    content: "\u5C0F\u6797\u7531\u4F9D\u5352\u696D\u30B3\u30F3\u30B5\u30FC\u30C8 DAY2\u30BB\u30C3\u30C8\u30EA\u30B9\u30C8",
    tracks: 20,
    source_url: "https://sakurazaka46.com/s/s46/news/detail/M01328"
  }],
  ["2024.11.22\u300C4th YEAR ANNIVERSARY LIVE\u300D\u958B\u50AC\u76F4\u524D\uFF01Stationhead\u30EA\u30B9\u30CB\u30F3\u30B0\u30D1\u30FC\u30C6\u30A3\u30FC", {
    content: "3rd YEAR ANNIVERSARY LIVE DAY1\u30FBDAY2\u30BB\u30C3\u30C8\u30EA\u30B9\u30C8",
    source_url: "https://sakurazaka46.com/s/s46/news/detail/M01519"
  }],
  ["2024.11.25\u300C4th YEAR ANNIVERSARY LIVE\u300DStationhead\u30EA\u30B9\u30CB\u30F3\u30B0\u30D1\u30FC\u30C6\u30A3\u30FC", {
    content: "4th YEAR ANNIVERSARY LIVE DAY2\u30BB\u30C3\u30C8\u30EA\u30B9\u30C8",
    source_url: "https://sakurazaka46.com/s/s46/news/detail/M01523"
  }],
  ["2025.04.30 2nd Album\u300EAddiction\u300FStationhead\u30EA\u30B9\u30CB\u30F3\u30B0\u30D1\u30FC\u30C6\u30A3\u30FC", {
    content: "2nd Album\u300CAddiction\u300DDISC1\u516824\u66F2",
    tracks: 24,
    source_url: "https://sakurazaka46.com/s/s46/news/detail/M01667"
  }],
  ["2025.10.29 13th Single\u300EUnhappy birthday\u69CB\u6587\u300F\u30EA\u30EA\u30FC\u30B9\u8A18\u5FF5Stationhead\u30EA\u30B9\u30CB\u30F3\u30B0\u30D1\u30FC\u30C6\u30A3\u30FC", {
    content: "13th Single\u300CUnhappy birthday\u69CB\u6587\u300DSpecial Edition\uFF08\u30C8\u30E9\u30D6\u30EB\u3067\u5B9F\u518D\u751F5\u66F2\uFF09",
    tracks: 5,
    source_url: "https://sakurazaka46.com/s/s46/news/detail/M01853"
  }],
  ["2025.12.30\u300ETHANK YOU BUDDIES!! THANK YOU 2025!! \u6AFB\u574246 YEAR-END LISTENING PARTY\u300F", {
    content: "2025\u5E74\u306B\u30EA\u30EA\u30FC\u30B9\u3057\u305F\u66F2",
    tracks: 29,
    source_url: "https://sakurazaka46.com/s/s46/news/detail/R00518"
  }],
  ["2026.09.21 \u300EROCK IN JAPAN FESTIVAL 2026 SETLIST LISTENING PARTY\u300F", {
    content: "ROCK IN JAPAN FESTIVAL 2026\u4E88\u5B9A\u30BB\u30C3\u30C8\u30EA\u30B9\u30C8",
    source_url: "https://sakurazaka46.com/s/s46/news/detail/R00621"
  }]
]);
function parseDateStart(value, fallback) {
  const text = /^\d{4}-\d{2}-\d{2}$/.test(value || "") ? value : fallback;
  return Date.parse(`${text}T00:00:00Z`);
}
__name(parseDateStart, "parseDateStart");
var todayUtcString = /* @__PURE__ */ __name(() => (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), "todayUtcString");
var BROADCAST_SUMMARY_SQL = `SELECT
  event_name,started_at,ended_at,sample_count,
  listener_avg,listener_max,likes_max,distinct_tracks,host_handle,1 AS has_data
FROM sh_official_broadcast_summary
WHERE host_handle='sakurazaka46jp' AND started_at>=? AND started_at<?
UNION ALL
SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,
  EXISTS(SELECT 1 FROM sh_official_broadcast_summary
    WHERE host_handle='sakurazaka46jp') AS has_data
WHERE NOT EXISTS (
  SELECT 1 FROM sh_official_broadcast_summary
  WHERE host_handle='sakurazaka46jp' AND started_at>=? AND started_at<?
)
ORDER BY started_at ASC`;
var BROADCAST_READ_MODEL_SQL = `SELECT
  event_name,started_at,ended_at,sample_count,
  listener_avg,listener_min,listener_max,likes_max,distinct_tracks,
  host_handle,session_id,1 AS has_data
FROM sh_official_broadcast_summary
WHERE host_handle='sakurazaka46jp' AND started_at>=?1 AND started_at<?2
UNION ALL
SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,
  EXISTS(SELECT 1 FROM sh_official_broadcast_summary
    WHERE host_handle='sakurazaka46jp') AS has_data
WHERE NOT EXISTS (
  SELECT 1 FROM sh_official_broadcast_summary
  WHERE host_handle='sakurazaka46jp' AND started_at>=?1 AND started_at<?2
)
ORDER BY started_at ASC`;
function parseBroadcastSummaryRows(resultRows) {
  const rows = [];
  let hasData = false;
  for (const source of resultRows || []) {
    if (Number(source?.has_data) === 1) hasData = true;
    if (source?.event_name == null) continue;
    const { has_data: ignored, ...row } = source;
    const metadata = OFFICIAL_BROADCAST_METADATA.get(String(row.event_name || "").trim());
    if (metadata?.content) row.broadcast_content = metadata.content;
    if (Number.isFinite(metadata?.tracks)) row.distinct_tracks = metadata.tracks;
    row.source_url = metadata?.source_url || null;
    const average = row.listener_avg == null || row.listener_avg === "" ? null : Number(row.listener_avg);
    const tracks = row.distinct_tracks == null || row.distinct_tracks === "" ? null : Number(row.distinct_tracks);
    row.estimated_streams = Number.isFinite(average) && Number.isFinite(tracks) ? Math.round(average * tracks) : null;
    rows.push(row);
  }
  return { rows, setupRequired: rows.length === 0 && !hasData };
}
__name(parseBroadcastSummaryRows, "parseBroadcastSummaryRows");
async function queryBroadcastRows(env, fromTs, toTs) {
  try {
    const result = await env.OTHER_DB.prepare(BROADCAST_READ_MODEL_SQL).bind(fromTs, toTs).all();
    return { result, storageSource: "other.official_broadcast_summary", complete: true };
  } catch (error) {
    if (!/no such table|no such view|no such column/i.test(String(error?.message || ""))) throw error;
    const result = await env.OTHER_DB.prepare(BROADCAST_SUMMARY_SQL).bind(fromTs, toTs, fromTs, toTs).all();
    return { result, storageSource: "other.official_broadcast_summary", complete: false };
  }
}
__name(queryBroadcastRows, "queryBroadcastRows");
async function loadBroadcastPayload(env, from, to) {
  const fromTs = parseDateStart(from, "2024-06-01");
  const toTs = parseDateStart(to, todayUtcString()) + DAY_MS4;
  let loaded;
  try {
    loaded = await queryBroadcastRows(env, fromTs, toTs);
  } catch (error) {
    if (!/no such table|no such view|no such column/i.test(String(error?.message || ""))) throw error;
    return {
      ok: true,
      mode: "broadcasts",
      from,
      to,
      timezone: "UTC",
      rows: [],
      setup_required: true,
      read_model_complete: false,
      storage_source: "summary-only",
      diagnostic: { imported_rows: 0, imported_events: 0, first_observed_at: null, last_observed_at: null }
    };
  }
  const parsed = parseBroadcastSummaryRows(loaded.result.results || []);
  return {
    ok: true,
    mode: "broadcasts",
    from,
    to,
    timezone: "UTC",
    rows: parsed.rows,
    setup_required: parsed.setupRequired,
    read_model_complete: loaded.complete,
    read_model: loaded.complete ? "official-listening-parties:v2" : "official-broadcast-summary:fallback",
    storage_source: loaded.storageSource,
    diagnostic: {
      imported_rows: null,
      imported_events: null,
      first_observed_at: null,
      last_observed_at: null
    }
  };
}
__name(loadBroadcastPayload, "loadBroadcastPayload");

// ../packages/sh-shared/host-history-summary.mjs
var HOST_SUMMARY_SQL = `WITH active_session AS (
  SELECT id,handle,station_id,started_at,confirmed_at,ended_at,status,
    peak_listeners,average_listeners,total_listens_start,total_listens_end,
    listener_sample_count,track_count,last_observed_at
  FROM sh_host_broadcast_sessions
  WHERE handle='sakurazaka46jp' AND status IN ('provisional','active')
  ORDER BY started_at DESC
  LIMIT 1
), recent_sessions AS (
  SELECT id,handle,station_id,started_at,confirmed_at,ended_at,status,
    peak_listeners,average_listeners,total_listens_start,total_listens_end,
    listener_sample_count,track_count,last_observed_at
  FROM sh_host_broadcast_sessions
  WHERE handle='sakurazaka46jp'
  ORDER BY started_at DESC
  LIMIT 10
), official_fallback AS (
  SELECT NULL AS id,'sakurazaka46jp' AS handle,NULL AS station_id,
    started_at,started_at AS confirmed_at,ended_at,'completed' AS status,
    listener_max AS peak_listeners,listener_avg AS average_listeners,
    NULL AS total_listens_start,NULL AS total_listens_end,
    sample_count AS listener_sample_count,distinct_tracks AS track_count,
    COALESCE(ended_at,started_at) AS last_observed_at
  FROM sh_official_broadcast_summary
  WHERE host_handle='sakurazaka46jp'
    AND NOT EXISTS (SELECT 1 FROM recent_sessions)
  ORDER BY started_at DESC
  LIMIT 10
)
SELECT 1 AS result_kind,id,handle,station_id,started_at,confirmed_at,ended_at,status,
  peak_listeners,average_listeners,total_listens_start,total_listens_end,
  listener_sample_count,track_count,last_observed_at
FROM active_session
UNION ALL
SELECT 2,id,handle,station_id,started_at,confirmed_at,ended_at,status,
  peak_listeners,average_listeners,total_listens_start,total_listens_end,
  listener_sample_count,track_count,last_observed_at
FROM recent_sessions
UNION ALL
SELECT 2,id,handle,station_id,started_at,confirmed_at,ended_at,status,
  peak_listeners,average_listeners,total_listens_start,total_listens_end,
  listener_sample_count,track_count,last_observed_at
FROM official_fallback
ORDER BY result_kind ASC,started_at DESC`;
function activeSessionFromRow(row) {
  return {
    id: row.id,
    handle: row.handle,
    station_id: row.station_id,
    started_at: row.started_at,
    confirmed_at: row.confirmed_at,
    status: row.status,
    peak_listeners: row.peak_listeners,
    listener_sample_count: row.listener_sample_count,
    track_count: row.track_count,
    last_observed_at: row.last_observed_at
  };
}
__name(activeSessionFromRow, "activeSessionFromRow");
function recentSessionFromRow(row) {
  return {
    id: row.id,
    handle: row.handle,
    station_id: row.station_id,
    started_at: row.started_at,
    ended_at: row.ended_at,
    status: row.status,
    peak_listeners: row.peak_listeners,
    average_listeners: row.average_listeners,
    total_listens_start: row.total_listens_start,
    total_listens_end: row.total_listens_end,
    track_count: row.track_count
  };
}
__name(recentSessionFromRow, "recentSessionFromRow");
function parseHostSummaryRows(rows = []) {
  let activeSession = null;
  const recentSessions = [];
  for (const row of rows) {
    const kind = Number(row?.result_kind);
    if (kind === 1 && !activeSession) activeSession = activeSessionFromRow(row);
    else if (kind === 2) recentSessions.push(recentSessionFromRow(row));
  }
  return { activeSession, recentSessions };
}
__name(parseHostSummaryRows, "parseHostSummaryRows");
async function loadHostSummary(db) {
  const result = await db.prepare(HOST_SUMMARY_SQL).all();
  return parseHostSummaryRows(result?.results || []);
}
__name(loadHostSummary, "loadHostSummary");

// src/history-read-model-renderer.js
async function renderHistoryReadModel(key, env, now = Date.now()) {
  const from = "2024-06-01";
  const to = new Date(now).toISOString().slice(0, 10);
  if (key === "history:daily" || key === "history:weekly") {
    const mode = key.slice("history:".length);
    const summary = await loadMaterializedSummary(env, mode, from, to, now);
    return { ok: true, mode, from, to, timezone: "UTC", ...summary };
  }
  if (key === "history:broadcasts") {
    const payload = await loadBroadcastPayload(env, from, to);
    if (payload.read_model_complete !== true) throw new Error("broadcast history source is incomplete");
    return payload;
  }
  if (key === "host-history:summary") {
    const summary = await loadHostSummary(env.OTHER_DB);
    return {
      ok: true,
      mode: "summary",
      sakurazaka46jp_active_session: summary.activeSession,
      sakurazaka46jp_recent_sessions: summary.recentSessions
    };
  }
  throw new Error(`unsupported history model: ${key}`);
}
__name(renderHistoryReadModel, "renderHistoryReadModel");

// src/history-read-model-refresh.js
var MESSAGE_TYPE = "pages-history-refresh";
function refreshMessage(key, sourceRevision) {
  return { version: 2, type: MESSAGE_TYPE, key, source_revision: sourceRevision };
}
__name(refreshMessage, "refreshMessage");
async function sendRefreshMessages(queue, messages) {
  if (!messages.length) return;
  if (typeof queue?.sendBatch === "function") {
    await queue.sendBatch(messages.map((body) => ({ body })));
    return;
  }
  if (typeof queue?.send !== "function") throw new Error("history read-model queue binding is missing");
  await Promise.all(messages.map((body) => queue.send(body)));
}
__name(sendRefreshMessages, "sendRefreshMessages");
async function enqueueChangedHistoryModels(env, now = Date.now(), dependencies = {}) {
  const revisions = await (dependencies.loadRevisions || loadHistorySourceRevisions)(env, now);
  const checks = await Promise.all(HISTORY_READ_MODEL_KEYS.map(async (key) => ({
    key,
    revision: revisions[key],
    complete: await historyPublicationIsComplete(env.PAGES_RESPONSE_R2, key, revisions[key])
  })));
  const changed = checks.filter(({ complete }) => !complete);
  await sendRefreshMessages(env.HISTORY_READ_MODEL_QUEUE, changed.map(({ key, revision }) => refreshMessage(key, revision)));
  return { queued: changed.length, keys: changed.map(({ key }) => key) };
}
__name(enqueueChangedHistoryModels, "enqueueChangedHistoryModels");
async function refreshHistoryReadModel(env, message, now = Date.now(), dependencies = {}) {
  if (![1, 2].includes(Number(message?.version)) || message?.type !== MESSAGE_TYPE || !HISTORY_READ_MODEL_KEYS.includes(message?.key)) {
    throw new Error("invalid history refresh message");
  }
  const key = message.key;
  const load = dependencies.loadRevisions || loadHistorySourceRevisions;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const before = await load(env, now, [key]);
    const sourceRevision = before[key];
    if (await historyPublicationIsComplete(env.PAGES_RESPONSE_R2, key, sourceRevision)) return { key, status: "unchanged" };
    const payload = await (dependencies.render || renderHistoryReadModel)(key, env, now);
    if (payload?.ok !== true) throw new Error("history model generation failed");
    if ((await load(env, now, [key]))[key] !== sourceRevision) continue;
    await publishHistoryReadModel(env.PAGES_RESPONSE_R2, key, payload, {
      now,
      sourceRevision,
      rendererRevision: historyRendererRevision(env)
    });
    return { key, status: "published" };
  }
  return { key, status: "superseded" };
}
__name(refreshHistoryReadModel, "refreshHistoryReadModel");
async function consumeHistoryRefresh(batch, env, refresh = refreshHistoryReadModel) {
  for (const message of batch.messages) {
    try {
      const result = await refresh(env, message.body);
      if (result.status !== "unchanged") console.log(JSON.stringify({ event: MESSAGE_TYPE, ...result }));
      message.ack();
    } catch (error) {
      console.error("pages-history-refresh-failed", { error: String(error?.message || error) });
      message.retry();
    }
  }
}
__name(consumeHistoryRefresh, "consumeHistoryRefresh");

// src/internal-scheduled-dispatch.js
var INTERNAL_SCHEDULED_PATH = "/__internal/scheduled";
var JSON_HEADERS = Object.freeze({ "content-type": "application/json" });
function normalizedScheduledTime(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : Date.now();
}
__name(normalizedScheduledTime, "normalizedScheduledTime");
async function handleInternalScheduled(request, env, runner, cron, allowedCrons = [cron]) {
  const url = new URL(request.url);
  if (request.method !== "POST" || url.pathname !== INTERNAL_SCHEDULED_PATH) return null;
  const payload = await request.json().catch(() => ({}));
  const requestedCron = String(payload?.cron || cron);
  const accepted = new Set((Array.isArray(allowedCrons) ? allowedCrons : [cron]).map(String));
  if (!accepted.has(requestedCron)) {
    return Response.json({ ok: false, error: "unsupported scheduled cron" }, {
      status: 400,
      headers: { "cache-control": "no-store" }
    });
  }
  const scheduledTime = normalizedScheduledTime(payload?.scheduled_time);
  const result = await runner({ cron: requestedCron, scheduledTime }, env, void 0);
  return Response.json({ ok: true, result: result ?? null }, {
    headers: { "cache-control": "no-store" }
  });
}
__name(handleInternalScheduled, "handleInternalScheduled");

// src/stationhead-follower-membership.js
var STATIONHEAD_FOLLOWER_SOURCE = Object.freeze({
  fixed: 1,
  buddies: 2,
  ohisama: 4,
  nogizaka: 8
});
function normalizedHandle(value) {
  return String(value || "").trim().toLowerCase();
}
__name(normalizedHandle, "normalizedHandle");
function stationheadFollowerMembership(handleValue, sourceMaskValue = 0) {
  const handle = normalizedHandle(handleValue);
  const sourceMask = Number(sourceMaskValue || 0);
  if (handle === "sakurazaka46jp") return { affiliation: "\u6AFB\u574246\u516C\u5F0F", group: "sakurazaka46" };
  if (handle === "nogizaka46smej") return { affiliation: "\u4E43\u6728\u574246\u516C\u5F0F", group: "nogizaka46" };
  if (handle === "nogifan1ch") return { affiliation: "Nogizaka", group: "nogizaka46" };
  if (handle === "sakuramankai" || handle === "sakuramankai2") {
    return { affiliation: "Buddies", group: "sakurazaka46" };
  }
  if (sourceMask & STATIONHEAD_FOLLOWER_SOURCE.buddies) {
    return { affiliation: "Buddies", group: "sakurazaka46" };
  }
  if (sourceMask & STATIONHEAD_FOLLOWER_SOURCE.ohisama) {
    return { affiliation: "Ohisama", group: "hinatazaka46" };
  }
  if (sourceMask & STATIONHEAD_FOLLOWER_SOURCE.nogizaka) {
    return { affiliation: "Nogizaka", group: "nogizaka46" };
  }
  return null;
}
__name(stationheadFollowerMembership, "stationheadFollowerMembership");

// src/sh-read-cache.js
var ORIGIN = "https://production1.stationhead.com";
var PREFIX = `${ORIGIN}/station/`;
var MAX = 32;
var MARK = /* @__PURE__ */ Symbol.for("sh-monitor.sh-read-cache");
var NULL_BODY_STATUS = /* @__PURE__ */ new Set([101, 204, 205, 304]);
function cacheable(input, init, now) {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input?.url;
  if (!raw || !String(raw).startsWith(PREFIX)) return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.origin !== ORIGIN) return null;
  const method = String(init?.method || input?.method || "GET").toUpperCase();
  const chat = method === "GET" && /\/station\/[^/]+\/chatHistory\/?$/i.test(url.pathname);
  const guest = method === "POST" && /\/station\/handle\/[^/]+\/guest\/?$/i.test(url.pathname);
  if (!chat && !guest) return null;
  let body = "";
  if (guest) {
    if (init?.body == null) {
      if (typeof Request === "function" && input instanceof Request) return null;
    } else if (typeof init.body === "string") body = init.body;
    else return null;
    if (body.trim() && body.trim() !== "{}") return null;
  }
  const headers = new Headers(init?.headers || input?.headers || void 0);
  return { minute: Math.floor(now / 6e4), key: [method, url.toString(), body, headers.get("sth-device-uid") || "", headers.get("authorization") || ""].join("\n") };
}
__name(cacheable, "cacheable");
function responseFromSnapshot(snapshot) {
  return new Response(snapshot.body, {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers: snapshot.headers
  });
}
__name(responseFromSnapshot, "responseFromSnapshot");
async function responseSnapshot(response) {
  return {
    body: NULL_BODY_STATUS.has(response.status) ? null : await response.clone().text(),
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers.entries()]
  };
}
__name(responseSnapshot, "responseSnapshot");
function createShReadFetch(nativeFetch, nowFn = Date.now) {
  if (typeof nativeFetch !== "function") throw new TypeError("nativeFetch must be a function");
  const cache = /* @__PURE__ */ new Map();
  let minute = null;
  const wrapped = /* @__PURE__ */ __name(async (input, init = {}) => {
    const request = cacheable(input, init, Number(nowFn()) || Date.now());
    if (!request) return nativeFetch(input, init);
    if (minute !== request.minute) {
      cache.clear();
      minute = request.minute;
    }
    const existing = cache.get(request.key);
    if (existing) return responseFromSnapshot(existing);
    const response = await nativeFetch(input, init);
    if (!response?.ok) return response;
    let snapshot;
    try {
      snapshot = await responseSnapshot(response);
    } catch {
      return response;
    }
    if (minute !== request.minute) return response;
    while (cache.size >= MAX) cache.delete(cache.keys().next().value);
    cache.set(request.key, snapshot);
    return response;
  }, "wrapped");
  Object.defineProperty(wrapped, MARK, { value: true });
  return wrapped;
}
__name(createShReadFetch, "createShReadFetch");
if (typeof globalThis.fetch === "function" && !globalThis.fetch[MARK]) globalThis.fetch = createShReadFetch(globalThis.fetch.bind(globalThis));

// src/track-metadata.js
var COMPLETE_CACHE_MS = 6 * 60 * 60 * 1e3;
var RETRY_MS = 24 * 60 * 60 * 1e3;
var FAILURE_RETRY_MS = 15 * 60 * 1e3;

// src/collector-failure.js
var FAILURE_STATE_REVALIDATE_MS = 60 * 6e4;

// src/collector-config.js
var API_BASE = "https://production1.stationhead.com";
var STATIONHEAD_AUTH_PAGE_URL = "https://www.stationhead.com/c/ilys";
var DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36";

// src/stationhead-guest-session.js
function positive(value, fallback, maximum = 3e4) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.trunc(parsed), maximum);
}
__name(positive, "positive");
function stationheadGuestHeaders({ authToken = "", deviceUid = "" } = {}, {
  appVersion = "1.0.0",
  referer = STATIONHEAD_AUTH_PAGE_URL
} = {}) {
  return {
    accept: "application/json, text/plain, */*",
    "accept-language": "ja,en-US;q=0.9,en;q=0.8",
    authorization: authToken ? `Bearer ${authToken}` : "",
    "app-platform": "web",
    "app-version": appVersion,
    "content-type": "application/json",
    origin: "https://www.stationhead.com",
    referer,
    "sth-device-uid": deviceUid,
    "user-agent": DEFAULT_USER_AGENT
  };
}
__name(stationheadGuestHeaders, "stationheadGuestHeaders");
async function acquireStationheadGuestSession({
  appVersion = "1.0.0",
  requestTimeoutMs = 8e3,
  verifyHandle = null
} = {}, fetchImpl = fetch) {
  const timeoutMs = positive(requestTimeoutMs, 8e3);
  const deviceUid = crypto.randomUUID();
  const headerConfig = { appVersion, referer: STATIONHEAD_AUTH_PAGE_URL };
  const tokenResponse = await fetchImpl(`${API_BASE}/web/token`, {
    method: "POST",
    headers: stationheadGuestHeaders({ deviceUid }, headerConfig),
    body: "",
    signal: AbortSignal.timeout(timeoutMs)
  });
  const authToken = normalizeBearer(tokenResponse.headers.get("authorization"));
  if (!tokenResponse.ok || !authToken) {
    throw new Error(`Stationhead guest token failed: ${tokenResponse.status}`);
  }
  const session = { authToken, deviceUid };
  const loginResponse = await fetchImpl(`${API_BASE}/web/guest/login`, {
    method: "POST",
    headers: stationheadGuestHeaders(session, headerConfig),
    body: "",
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!loginResponse.ok) {
    throw new Error(`Stationhead guest login failed: ${loginResponse.status}`);
  }
  const handle = String(verifyHandle || "").trim().toLowerCase();
  if (handle) {
    const verifyResponse = await fetchImpl(
      `${API_BASE}/station/handle/${encodeURIComponent(handle)}/guest`,
      {
        method: "POST",
        headers: stationheadGuestHeaders(session, headerConfig),
        body: "",
        signal: AbortSignal.timeout(timeoutMs)
      }
    );
    if (!verifyResponse.ok) {
      throw new Error(`Stationhead ${handle} auth verification failed: ${verifyResponse.status}`);
    }
    await verifyResponse.arrayBuffer().catch(() => {
    });
  }
  return {
    authToken,
    deviceUid,
    tokenExpiresAt: jwtExpiryMs(authToken) || null
  };
}
__name(acquireStationheadGuestSession, "acquireStationheadGuestSession");

// src/stationhead-followers-worker.js
var API_BASE2 = "https://production1.stationhead.com";
var WEB_BASE = "https://www.stationhead.com";
var PROFILE_BASE = `${API_BASE2}/account/handle/`;
var JST_OFFSET_MS = 9 * 60 * 6e4;
var CADENCE_SECONDS = 24 * 60 * 60;
var SOURCE_FIXED = STATIONHEAD_FOLLOWER_SOURCE.fixed;
var HANDLE_RE = /^[a-z0-9._-]{1,64}$/;
var EXCLUDED_HANDLES = /* @__PURE__ */ new Set(["46fm", "buddy46"]);
var FIXED_FOLLOWER_HANDLES = Object.freeze([
  "sakuramankai",
  "sakuramankai2",
  "sakurazaka46jp",
  "nogizaka46smej"
]);
function normalizeHandle(value) {
  const handle = String(value || "").trim().toLowerCase();
  return HANDLE_RE.test(handle) && !EXCLUDED_HANDLES.has(handle) ? handle : "";
}
__name(normalizeHandle, "normalizeHandle");
function fixedIndex(handle) {
  const index = FIXED_FOLLOWER_HANDLES.indexOf(handle);
  return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}
__name(fixedIndex, "fixedIndex");
function orderedHandles(values) {
  return [...new Set(values.map(normalizeHandle).filter(Boolean))].sort((a, b) => {
    const ai = fixedIndex(a);
    const bi = fixedIndex(b);
    return ai === bi ? a.localeCompare(b) : ai - bi;
  });
}
__name(orderedHandles, "orderedHandles");
function normalizeFollowerTargets(rows = []) {
  const byHandle = new Map(FIXED_FOLLOWER_HANDLES.map((handle) => [handle, SOURCE_FIXED]));
  let ignored = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    const handle = normalizeHandle(row?.handle);
    if (!handle) {
      ignored += 1;
      continue;
    }
    const mask = Math.max(0, Math.trunc(Number(row?.source_mask) || 0));
    byHandle.set(handle, Number(byHandle.get(handle) || 0) | mask);
  }
  return {
    targets: orderedHandles([...byHandle.keys()]).map((handle) => ({
      handle,
      source_mask: Number(byHandle.get(handle) || 0)
    })),
    ignored
  };
}
__name(normalizeFollowerTargets, "normalizeFollowerTargets");
function jstDateKey(timestamp) {
  return new Date(Number(timestamp) + JST_OFFSET_MS).toISOString().slice(0, 10);
}
__name(jstDateKey, "jstDateKey");
function offsetDateKey(day, offsetDays) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + offsetDays * 864e5).toISOString().slice(0, 10);
}
__name(offsetDateKey, "offsetDateKey");
function nonNegativeInteger(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}
__name(nonNegativeInteger, "nonNegativeInteger");
function membership(handle, sourceMask) {
  return stationheadFollowerMembership(handle, sourceMask);
}
__name(membership, "membership");
function parsedFollowerJson(value) {
  try {
    const parsed = JSON.parse(String(value || "{}"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).flatMap(([rawHandle, rawFollowers]) => {
      const handle = normalizeHandle(rawHandle);
      const followers = nonNegativeInteger(rawFollowers);
      return handle && followers != null ? [[handle, followers]] : [];
    }));
  } catch {
    return {};
  }
}
__name(parsedFollowerJson, "parsedFollowerJson");
function buildFollowerReadModel({ historyRows = [], targets = [], latestDate, updatedAt, failures = [] } = {}) {
  const sourceMasks = /* @__PURE__ */ new Map();
  for (const target of targets) {
    const handle = normalizeHandle(target?.handle);
    if (handle) sourceMasks.set(handle, Number(sourceMasks.get(handle) || 0) | Math.max(0, Number(target?.source_mask) || 0));
  }
  for (const handle of FIXED_FOLLOWER_HANDLES) sourceMasks.set(handle, Number(sourceMasks.get(handle) || 0) | SOURCE_FIXED);
  const handles = orderedHandles([...sourceMasks.keys()]);
  const allowed = new Set(handles);
  const rows = [];
  for (const row of Array.isArray(historyRows) ? historyRows : []) {
    const date = String(row?.observed_date_jst || row?.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const followers = parsedFollowerJson(row?.followers_json != null ? row.followers_json : JSON.stringify(row));
    const filtered = Object.fromEntries(Object.entries(followers).filter(([handle]) => allowed.has(handle)));
    if (Object.keys(filtered).length) rows.push({ date, ...filtered });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const latest = byDate.get(latestDate) || { date: latestDate };
  const previous = byDate.get(offsetDateKey(latestDate, -1));
  const previousWeek = byDate.get(offsetDateKey(latestDate, -7));
  const accounts = handles.map((handle) => {
    const followers = nonNegativeInteger(latest?.[handle]);
    const day = nonNegativeInteger(previous?.[handle]);
    const week = nonNegativeInteger(previousWeek?.[handle]);
    return {
      handle,
      followers,
      previous_day_delta: followers != null && day != null ? followers - day : null,
      previous_week_delta: followers != null && week != null ? followers - week : null
    };
  });
  const memberships = {};
  for (const handle of handles) {
    const value = membership(handle, Number(sourceMasks.get(handle) || 0));
    if (value) memberships[handle] = value;
  }
  return { ok: true, updated_at: Number(updatedAt), latest_date: latestDate, handles, rows, accounts, memberships, failures };
}
__name(buildFollowerReadModel, "buildFollowerReadModel");
function browserHeaders(deviceUid, token = "", appVersion = "1.0.0", referer = `${WEB_BASE}/`) {
  return {
    accept: "application/json, text/plain, */*",
    "accept-language": "ja,en-US;q=0.9,en;q=0.8",
    "app-platform": "web",
    "app-version": appVersion,
    origin: WEB_BASE,
    referer,
    "sth-device-uid": deviceUid,
    "user-agent": "Mozilla/5.0 compatible; skrzk-pages-collector/1.0",
    ...token ? { authorization: `Bearer ${token.replace(/^Bearer\s+/i, "")}` } : {}
  };
}
__name(browserHeaders, "browserHeaders");
async function checkedFetch(fetchFn, url, options, label) {
  const response = await fetchFn(url, options);
  if (!response.ok) {
    const error = new Error(`${label} failed: ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response;
}
__name(checkedFetch, "checkedFetch");
async function fetchProfile(handle, session, fetchFn, appVersion) {
  const response = await checkedFetch(fetchFn, `${PROFILE_BASE}${encodeURIComponent(handle)}`, {
    headers: browserHeaders(session.deviceUid, session.authToken, appVersion),
    signal: AbortSignal.timeout(1e4)
  }, `Stationhead profile ${handle}`);
  const followers = nonNegativeInteger((await response.json())?.followers);
  if (followers == null) throw new Error(`Stationhead profile ${handle} has no follower count`);
  return followers;
}
__name(fetchProfile, "fetchProfile");
async function collectProfiles(targets, session, fetchFn, appVersion, concurrency = 4) {
  const output = new Array(targets.length);
  let next = 0;
  async function worker() {
    while (next < targets.length) {
      const index = next++;
      const target = targets[index];
      try {
        output[index] = { ok: true, handle: target.handle, followers: await fetchProfile(target.handle, session, fetchFn, appVersion) };
      } catch (error) {
        output[index] = { ok: false, handle: target.handle, status: Number(error?.status) || null, error: String(error?.message || error).slice(0, 300) };
      }
    }
  }
  __name(worker, "worker");
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, targets.length)) }, () => worker()));
  return output;
}
__name(collectProfiles, "collectProfiles");
async function collectStationheadFollowers(env, scheduledAt = Date.now(), fetchFn = fetch) {
  if (!env?.OTHER_DB?.prepare) throw new Error("OTHER_DB binding is required");
  if (!env?.PAGES_RESPONSE_R2?.put) throw new Error("PAGES_RESPONSE_R2 binding is required");
  const now = Number(scheduledAt) || Date.now();
  const date = jstDateKey(now);
  const targetRows = await env.OTHER_DB.prepare("SELECT handle,source_mask FROM sh_stationhead_follower_targets ORDER BY handle").all();
  const { targets, ignored } = normalizeFollowerTargets(targetRows.results || []);
  const appVersion = String(env?.SH_APP_VERSION || "1.0.0");
  const session = await acquireStationheadGuestSession({
    appVersion,
    requestTimeoutMs: 1e4
  }, fetchFn);
  const collected = await collectProfiles(targets, session, fetchFn, appVersion);
  const failures = collected.filter((row) => !row.ok).map(({ handle, status, error }) => ({ handle, status, error }));
  const fixedFailures = failures.filter((row) => FIXED_FOLLOWER_HANDLES.includes(row.handle));
  const collectedAt = Date.now();
  if (fixedFailures.length) {
    const message = `Stationhead fixed follower targets failed: ${fixedFailures.map((row) => row.handle).join(",")}`;
    await env.OTHER_DB.prepare(`INSERT INTO sh_stationhead_daily_follower_failures(observed_date_jst,scheduled_at,failed_at,error,details_json) VALUES(?,?,?,?,?)`).bind(date, now, collectedAt, message, JSON.stringify(fixedFailures)).run();
    throw new Error(message);
  }
  const followers = Object.fromEntries(collected.filter((row) => row.ok).map((row) => [row.handle, row.followers]));
  await env.OTHER_DB.prepare(`INSERT INTO sh_stationhead_daily_followers_v2(observed_date_jst,scheduled_at,collected_at,followers_json,failures_json) VALUES(?,?,?,?,?) ON CONFLICT(observed_date_jst) DO UPDATE SET scheduled_at=excluded.scheduled_at,collected_at=excluded.collected_at,followers_json=excluded.followers_json,failures_json=excluded.failures_json`).bind(date, now, collectedAt, JSON.stringify(followers), JSON.stringify(failures)).run();
  const history = await env.OTHER_DB.prepare("SELECT observed_date_jst,followers_json FROM sh_stationhead_daily_followers_v2 ORDER BY observed_date_jst ASC").all();
  const payload = buildFollowerReadModel({ historyRows: history.results || [], targets, latestDate: date, updatedAt: collectedAt, failures });
  await saveMaterializedR2Response(
    env.PAGES_RESPONSE_R2,
    "followers",
    JSON.stringify(payload),
    200,
    {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=30, s-maxage=300, stale-while-revalidate=600"
    },
    collectedAt,
    CADENCE_SECONDS,
    { model_key: "followers" }
  );
  return { ok: true, observed_date_jst: date, targets: targets.length, successes: Object.keys(followers).length, failures: failures.length, ignored_targets: ignored, updated_at: collectedAt };
}
__name(collectStationheadFollowers, "collectStationheadFollowers");

// src/stationhead-leaderboard-worker.js
var STATIONHEAD_LEADERBOARD_LATEST_KEY = "diagnostics/stationhead-leaderboard/latest.json";
var RANKING_TYPE = "\u9031\u9593\u30EA\u30FC\u30C0\u30FC\u30DC\u30FC\u30C9";
var SOURCE_SHEET = "weekly";
var JST_OFFSET_MS2 = 9 * 60 * 60 * 1e3;
var MAX_ROWS = 100;
function compactText(value, maximum = 120) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, maximum);
}
__name(compactText, "compactText");
function normalizeLabel(value) {
  return compactText(value, 80).toLowerCase().replace(/[：:]/g, "").replace(/\s+/g, "").replace(/[()（）]/g, "");
}
__name(normalizeLabel, "normalizeLabel");
function parseMetric(value) {
  const text = compactText(value, 80).toUpperCase().replace(/,/g, "");
  const match = text.match(/(-?\d+(?:\.\d+)?)\s*([KMB])?/);
  if (!match) return null;
  const scale = match[2] === "K" ? 1e3 : match[2] === "M" ? 1e6 : match[2] === "B" ? 1e9 : 1;
  const parsed = Number(match[1]) * scale;
  return Number.isFinite(parsed) ? Math.round(parsed) : null;
}
__name(parseMetric, "parseMetric");
function parseRank(value) {
  const match = compactText(value, 30).match(/^#?\s*(\d{1,3})(?:\.|位)?$/);
  if (!match) return null;
  const rank = Number(match[1]);
  return Number.isInteger(rank) && rank >= 1 && rank <= 500 ? rank : null;
}
__name(parseRank, "parseRank");
function displayAndCanonicalName(value) {
  const display = compactText(value, 100).replace(/^@/, "");
  if (!display) return null;
  const at = display.match(/@([A-Za-z0-9_.-]{1,80})/);
  const candidate = at?.[1] || display;
  return /^[A-Za-z0-9_.-]{1,80}$/.test(candidate) ? { display, canonical: candidate.toLowerCase() } : null;
}
__name(displayAndCanonicalName, "displayAndCanonicalName");
function headerKind(value) {
  const label = normalizeLabel(value);
  if (!label) return null;
  if (label === "#" || /^(rank|ranking|順位)$/.test(label)) return "rank";
  if (/^(username|user|handle|station|channel|host|name|ユーザー|アカウント)$/.test(label)) return "name";
  if (/^(streams?|listens?|plays?|再生数?|ストリーム数?)$/.test(label)) return "streams";
  if (/^(days?|日数)$/.test(label)) return "days";
  return null;
}
__name(headerKind, "headerKind");
function normalizeRow(rank, nameValue, streamsValue, daysValue = null) {
  const name = displayAndCanonicalName(nameValue);
  const streams = streamsValue == null ? null : parseMetric(streamsValue);
  const days = daysValue == null ? null : parseMetric(daysValue);
  if (!rank || !name || streams != null && streams < 0) return null;
  return { rank, channel_name: name.canonical, channel_alias: name.display, streams, days: days != null && days >= 0 && days <= 366 ? days : null };
}
__name(normalizeRow, "normalizeRow");
function uniqueRows(rows) {
  const ranks = /* @__PURE__ */ new Set();
  const channels = /* @__PURE__ */ new Set();
  return rows.filter((row) => {
    if (!row || ranks.has(row.rank) || channels.has(row.channel_name)) return false;
    ranks.add(row.rank);
    channels.add(row.channel_name);
    return true;
  }).sort((a, b) => a.rank - b.rank).slice(0, MAX_ROWS);
}
__name(uniqueRows, "uniqueRows");
function parseDirect(snapshot) {
  if (!Array.isArray(snapshot?.ranking)) return [];
  return uniqueRows(snapshot.ranking.map((entry) => {
    const rank = Number(entry?.rank);
    return normalizeRow(
      Number.isInteger(rank) ? rank : null,
      entry?.username ?? entry?.user ?? entry?.name ?? entry?.channel ?? entry?.station ?? entry?.handle,
      entry?.streams ?? entry?.listens ?? entry?.plays ?? entry?.total_listens,
      entry?.days ?? entry?.day_count ?? entry?.active_days
    );
  }));
}
__name(parseDirect, "parseDirect");
function parseTable(snapshot) {
  const rows = Array.isArray(snapshot?.rows) ? snapshot.rows.filter(Array.isArray).map((row) => row.map((cell) => compactText(cell, 100))) : [];
  for (let header = 0; header < Math.min(rows.length, 6); header += 1) {
    const mapping = {};
    rows[header].forEach((cell, index) => {
      const kind = headerKind(cell);
      if (kind && mapping[kind] == null) mapping[kind] = index;
    });
    if (mapping.rank == null || mapping.name == null || mapping.streams == null) continue;
    const parsed = uniqueRows(rows.slice(header + 1).map((row) => normalizeRow(
      parseRank(row[mapping.rank]),
      row[mapping.name],
      row[mapping.streams],
      mapping.days == null ? null : row[mapping.days]
    )));
    if (parsed.length) return { rows: parsed, parser: "table-header" };
  }
  return { rows: [], parser: null };
}
__name(parseTable, "parseTable");
function parseLines(snapshot) {
  const lines = Array.isArray(snapshot?.lines) ? snapshot.lines.map((line) => compactText(line, 120)).filter(Boolean) : [];
  const candidates = [];
  for (let index = 0; index < lines.length; index += 1) {
    const rank = parseRank(lines[index]);
    if (!rank) continue;
    const block = [];
    for (let cursor = index + 1; cursor < Math.min(lines.length, index + 8); cursor += 1) {
      if (parseRank(lines[cursor])) break;
      block.push(lines[cursor]);
    }
    const nameIndex = block.findIndex((value) => displayAndCanonicalName(value) && headerKind(value) == null);
    if (nameIndex < 0) continue;
    const metrics = block.slice(nameIndex + 1).map(parseMetric).filter((value) => value != null);
    candidates.push(normalizeRow(rank, block[nameIndex], metrics[0], metrics[1]));
  }
  const sorted = uniqueRows(candidates);
  let best = [];
  let current = [];
  for (const row of sorted) {
    if (!current.length || row.rank === current.at(-1).rank + 1) current.push(row);
    else current = [row];
    if (current.length > best.length) best = [...current];
  }
  return best.length >= 3 ? best : [];
}
__name(parseLines, "parseLines");
function parseLeaderboardSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
  const direct = parseDirect(snapshot);
  if (direct.length) return { rows: direct, parser: "direct-ranking" };
  const table = parseTable(snapshot);
  if (table.rows.length) return table;
  const lines = parseLines(snapshot);
  return lines.length ? { rows: lines, parser: "line-sequence" } : null;
}
__name(parseLeaderboardSnapshot, "parseLeaderboardSnapshot");
function parseRecordBody(record) {
  try {
    const parsed = JSON.parse(String(record?.body ?? ""));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
__name(parseRecordBody, "parseRecordBody");
function mondayDateInJst(timestamp) {
  if (!Number.isFinite(Number(timestamp))) return null;
  const shifted = new Date(Number(timestamp) + JST_OFFSET_MS2);
  shifted.setUTCHours(0, 0, 0, 0);
  shifted.setUTCDate(shifted.getUTCDate() - (shifted.getUTCDay() + 6) % 7);
  return shifted.toISOString().slice(0, 10);
}
__name(mondayDateInJst, "mondayDateInJst");
function extractLeaderboardFromArtifact(artifact) {
  if (!artifact || artifact.version !== 1 || !Array.isArray(artifact.records)) throw new Error("invalid stationhead leaderboard artifact");
  if (artifact.available === false || artifact.records.length === 0) return { status: "skipped", reason: "r2-payload-unavailable" };
  const candidates = [...artifact.records].map((record) => ({ record, snapshot: parseRecordBody(record) })).filter(({ snapshot }) => snapshot).sort((a, b) => Number(b.record.observed_at || 0) - Number(a.record.observed_at || 0));
  let sawReady = false;
  for (const { record, snapshot } of candidates) {
    const path = compactText(snapshot.path || "", 320);
    const ready = Array.isArray(snapshot.ranking) && snapshot.ranking.length > 0 || snapshot.schema === 2 && snapshot.signed_in === true && snapshot.leaderboard_ready === true && /^\/leaderboard\/?$/i.test(path);
    if (!ready) continue;
    sawReady = true;
    const parsed = parseLeaderboardSnapshot(snapshot);
    if (!parsed?.rows?.length) continue;
    const observedAt = Number(record.observed_at) || Number(snapshot.captured_at);
    const rankingDate = mondayDateInJst(observedAt);
    if (!rankingDate) throw new Error("leaderboard snapshot has no valid observed_at timestamp");
    return {
      status: "ready",
      digest: compactText(artifact.digest, 128),
      ranking_date: rankingDate,
      observed_at: observedAt,
      captured_at: Number(snapshot.captured_at) || observedAt,
      source: compactText(record.source, 32),
      parser: parsed.parser,
      rows: parsed.rows
    };
  }
  if (sawReady) return { status: "skipped", reason: "ready-snapshot-unparseable" };
  return { status: "skipped", reason: "no-authenticated-ready-snapshot" };
}
__name(extractLeaderboardFromArtifact, "extractLeaderboardFromArtifact");
function leaderboardContent(rows) {
  return JSON.stringify(rows.map((row) => [
    Number(row.rank),
    row.channel_name,
    row.channel_alias,
    row.streams == null ? null : Number(row.streams),
    row.days == null ? null : Number(row.days)
  ]));
}
__name(leaderboardContent, "leaderboardContent");
function legacyLeaderboardContent(rows) {
  return JSON.stringify(rows.map((row) => {
    let details = {};
    try {
      details = JSON.parse(String(row.raw_json || "{}"));
    } catch {
    }
    return [
      Number(row.rank),
      row.channel_name,
      row.channel_alias,
      row.total_listens == null ? null : Number(row.total_listens),
      details.active_days == null ? null : Number(details.active_days)
    ];
  }));
}
__name(legacyLeaderboardContent, "legacyLeaderboardContent");
function completeStoredTop100(rows) {
  return Array.isArray(rows) && rows.length === MAX_ROWS && rows.every((row, index) => Number(row.rank) === index + 1);
}
__name(completeStoredTop100, "completeStoredTop100");
function leaderboardRowValues(extracted, row, now) {
  return [
    extracted.ranking_date,
    extracted.observed_at,
    RANKING_TYPE,
    row.rank,
    row.channel_name,
    row.channel_alias,
    null,
    null,
    row.streams,
    SOURCE_SHEET,
    row.rank,
    1,
    JSON.stringify(["stationhead_r2", "weekly_leaderboard", extracted.parser]),
    JSON.stringify({
      source: "stationhead_r2",
      source_digest: extracted.digest || null,
      parser: extracted.parser,
      captured_at: extracted.captured_at,
      observed_at: extracted.observed_at,
      weekly_streams: row.streams,
      active_days: row.days,
      row_count: extracted.rows.length
    }),
    now
  ];
}
__name(leaderboardRowValues, "leaderboardRowValues");
function changedRankingStatement(db, extracted, row, now) {
  const values = leaderboardRowValues(extracted, row, now);
  return db.prepare(`UPDATE sh_channel_rankings SET
      observed_at=?,channel_name=?,channel_alias=?,listener_count=?,
      member_count=?,total_listens=?,source_sheet=?,source_row=?,
      quality_score=?,quality_flags=?,raw_json=?,imported_at=?
    WHERE ranking_date=? AND ranking_type=? AND rank=?`).bind(
    values[1],
    ...values.slice(4, 15),
    values[0],
    values[2],
    values[3]
  );
}
__name(changedRankingStatement, "changedRankingStatement");
function newRankingStatement(db, extracted, row, now) {
  return db.prepare(`INSERT INTO sh_channel_rankings(
    ranking_date,observed_at,ranking_type,rank,channel_name,channel_alias,
    listener_count,member_count,total_listens,source_sheet,source_row,
    quality_score,quality_flags,raw_json,imported_at
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(...leaderboardRowValues(extracted, row, now));
}
__name(newRankingStatement, "newRankingStatement");
function completeTop100(rows) {
  return Array.isArray(rows) && rows.length === MAX_ROWS && rows.every((row, index) => row?.rank === index + 1);
}
__name(completeTop100, "completeTop100");
function importStateStatement(db, extracted, content) {
  return db.prepare(`INSERT INTO sh_weekly_leaderboard_import_state
      (ranking_date,observed_at,source_digest,content_json)
      VALUES (?,?,?,?)
      ON CONFLICT(ranking_date) DO UPDATE SET
        observed_at=excluded.observed_at,
        source_digest=excluded.source_digest,
        content_json=excluded.content_json
      WHERE excluded.observed_at>=sh_weekly_leaderboard_import_state.observed_at
        AND (sh_weekly_leaderboard_import_state.observed_at<>excluded.observed_at
          OR sh_weekly_leaderboard_import_state.source_digest IS NOT excluded.source_digest
          OR sh_weekly_leaderboard_import_state.content_json<>excluded.content_json)`).bind(extracted.ranking_date, extracted.observed_at, extracted.digest || null, content);
}
__name(importStateStatement, "importStateStatement");
async function importLeaderboardArtifact(artifact, db, now = Date.now()) {
  const extracted = extractLeaderboardFromArtifact(artifact);
  if (extracted.status !== "ready") return extracted;
  if (!completeTop100(extracted.rows)) return { status: "incomplete", reason: "expected-complete-top-100", ranking_date: extracted.ranking_date, row_count: extracted.rows.length, digest: extracted.digest, parser: extracted.parser };
  const content = leaderboardContent(extracted.rows);
  const state = await db.prepare(`SELECT observed_at,source_digest,content_json
    FROM sh_weekly_leaderboard_import_state WHERE ranking_date=?`).bind(extracted.ranking_date).first();
  let existingRows = [];
  let previousObservation = Number(state?.observed_at) || 0;
  if (!state) {
    const existing = await db.prepare(`SELECT rank,channel_name,channel_alias,total_listens,raw_json
      FROM sh_channel_rankings WHERE ranking_date=? AND ranking_type=? ORDER BY rank ASC`).bind(extracted.ranking_date, RANKING_TYPE).all();
    existingRows = existing.results || [];
    previousObservation = Math.max(0, ...existingRows.map((row) => {
      try {
        return Number(JSON.parse(row.raw_json || "{}").observed_at) || 0;
      } catch {
        return 0;
      }
    }));
  }
  if (previousObservation > extracted.observed_at) {
    return { status: "stale", reason: "older-observation", ranking_date: extracted.ranking_date, digest: extracted.digest };
  }
  const matchingContent = state ? state.content_json === content : existingRows.length === extracted.rows.length && legacyLeaderboardContent(existingRows) === content;
  if (matchingContent) {
    if (!state || previousObservation !== extracted.observed_at || (state.source_digest || "") !== (extracted.digest || "")) {
      await importStateStatement(db, extracted, content).run();
    }
    return { status: "unchanged", ranking_date: extracted.ranking_date, row_count: extracted.rows.length, digest: extracted.digest, parser: extracted.parser };
  }
  if (state) {
    const result = await db.prepare(`SELECT rank,channel_name,channel_alias,total_listens,raw_json
      FROM sh_channel_rankings WHERE ranking_date=? AND ranking_type=? ORDER BY rank ASC`).bind(extracted.ranking_date, RANKING_TYPE).all();
    existingRows = result?.results || [];
  }
  const statements = [];
  if (!completeStoredTop100(existingRows)) {
    statements.push(db.prepare("DELETE FROM sh_channel_rankings WHERE ranking_date=? AND ranking_type=?").bind(extracted.ranking_date, RANKING_TYPE));
    for (const row of extracted.rows) {
      statements.push(newRankingStatement(db, extracted, row, now));
    }
  } else {
    for (let index = 0; index < extracted.rows.length; index += 1) {
      const row = extracted.rows[index];
      if (legacyLeaderboardContent([existingRows[index]]) === leaderboardContent([row])) continue;
      statements.push(changedRankingStatement(db, extracted, row, now));
    }
  }
  statements.push(importStateStatement(db, extracted, content));
  if (typeof db.script === "function") await db.script(statements);
  else await db.batch(statements);
  return { status: "imported", ranking_date: extracted.ranking_date, row_count: extracted.rows.length, digest: extracted.digest, parser: extracted.parser };
}
__name(importLeaderboardArtifact, "importLeaderboardArtifact");

// ../packages/sh-shared/stationhead-ranking-hosts.mjs
var STATIONHEAD_CHANNEL_BY_HOST = /* @__PURE__ */ new Map([
  ["sakuramankai", "Buddies"],
  ["sakurazaka46jp", "\u6AFB\u574246"],
  ["nogizaka46smej", "\u4E43\u6728\u574246"],
  ["nogifan1ch", "Nogizaka"],
  ["sbuddies1819", "ATIN"],
  ["jo1andjam", "JAM"],
  ["vote6tones", "team SixTONES"],
  ["befirst", "BESTY"],
  ["straykids", "STAYS"],
  ["k_p_official", "Tiara"],
  ["rosehq", "numberoneHQ"]
]);
function stationheadRankingHostKey(value) {
  return String(value || "").trim().toLowerCase();
}
__name(stationheadRankingHostKey, "stationheadRankingHostKey");
function stationheadChannelNameForHost(value) {
  return STATIONHEAD_CHANNEL_BY_HOST.get(stationheadRankingHostKey(value)) || null;
}
__name(stationheadChannelNameForHost, "stationheadChannelNameForHost");

// src/weekly-ranking-materializer.js
var WEEKLY_RANKING_FEATURED_HOST_SQL = `SELECT ranking_date,observed_at,ranking_type,rank,
      channel_name AS host_name,channel_alias AS host_alias,
      source_sheet,quality_score,quality_flags
      FROM sh_channel_rankings INDEXED BY idx_other_channel_rankings_trimmed_host_date_rank
      WHERE lower(trim(channel_name)) IN ('sakuramankai','sakurazaka46jp','nogizaka46smej')
      ORDER BY ranking_date ASC,rank ASC,channel_name ASC`;
var WEEKLY_RANKING_FANDOM_HOST_SQL = `SELECT host_name,artist_name,relation_type FROM sh_channel_fandoms
      INDEXED BY idx_sh_channel_fandoms_host_normalized
      WHERE lower(trim(host_name)) IN ('sakuramankai','sakurazaka46jp','nogizaka46smej')
      ORDER BY host_name`;
var WEEKLY_RANKING_MODEL_VERSION = 4;
var MODEL_VERSION = WEEKLY_RANKING_MODEL_VERSION;
var CHUNK_STORAGE = "chunked-json-v1";
var CHUNK_MAX_BYTES = 4e4;
function validDate2(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}
__name(validDate2, "validDate");
function fandomLabel(artistName, relationType) {
  const artist = String(artistName || "").trim();
  if (!artist) return null;
  return `${artist}(${relationType === "official" ? "\u516C\u5F0F" : "\u30D5\u30A1\u30F3\u30C0\u30E0"})`;
}
__name(fandomLabel, "fandomLabel");
function expandWeeklyDates(values) {
  const sorted = [...new Set(values.filter(validDate2))].sort();
  if (sorted.length < 2) return sorted;
  const first = Date.parse(`${sorted[0]}T00:00:00Z`);
  const last = Date.parse(`${sorted.at(-1)}T00:00:00Z`);
  if (!Number.isFinite(first) || !Number.isFinite(last)) return sorted;
  const weeks = [];
  for (let ts = first; ts <= last; ts += 7 * DAY_MS) weeks.push(new Date(ts).toISOString().slice(0, 10));
  return weeks;
}
__name(expandWeeklyDates, "expandWeeklyDates");
function decorateRows(rows, fandomRows) {
  const metadata = /* @__PURE__ */ new Map();
  for (const row of fandomRows || []) {
    const key = stationheadRankingHostKey(row?.host_name);
    const correctedSbuddies = key === "sbuddies1819";
    const artistName = correctedSbuddies ? "SB19" : String(row?.artist_name || "").trim();
    if (!key || !artistName) continue;
    metadata.set(key, {
      artist_name: artistName,
      fandom_type: correctedSbuddies ? "fandom" : row.relation_type === "official" ? "official" : "fandom",
      stationhead_channel_name: stationheadChannelNameForHost(key)
    });
  }
  return (rows || []).map((row) => {
    const fandom = metadata.get(stationheadRankingHostKey(row.host_name));
    const decorated = { ...row };
    if (fandom) {
      decorated.artist_name = fandom.artist_name;
      decorated.fandom_type = fandom.fandom_type;
      decorated.fandom_label = fandomLabel(fandom.artist_name, fandom.fandom_type);
      decorated.stationhead_channel_name = fandom.stationhead_channel_name;
    } else {
      decorated.artist_name = null;
      decorated.fandom_type = null;
      decorated.fandom_label = null;
      decorated.stationhead_channel_name = stationheadChannelNameForHost(row.host_name);
    }
    return decorated;
  });
}
__name(decorateRows, "decorateRows");
function uniqueHosts(rows) {
  const hosts = [];
  const seen = /* @__PURE__ */ new Set();
  for (const row of rows || []) {
    const name = String(row?.host_name || "").trim();
    const key = stationheadRankingHostKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    hosts.push(name);
  }
  return hosts;
}
__name(uniqueHosts, "uniqueHosts");
function completeTimeline(actualRows, rankingWeeks) {
  const hosts = uniqueHosts(actualRows);
  const firstSeen = /* @__PURE__ */ new Map();
  const actualByWeekHost = /* @__PURE__ */ new Map();
  const metadataByHost = /* @__PURE__ */ new Map();
  for (const row of actualRows) {
    const key = stationheadRankingHostKey(row.host_name);
    const week = String(row.ranking_date || "");
    if (!validDate2(week) || !key) continue;
    const previous = firstSeen.get(key);
    if (!previous || week < previous) firstSeen.set(key, week);
    actualByWeekHost.set(`${week}\0${key}`, row);
    if (!metadataByHost.has(key)) {
      metadataByHost.set(key, {
        artist_name: row.artist_name || null,
        fandom_type: row.fandom_type || null,
        fandom_label: row.fandom_label || null,
        stationhead_channel_name: row.stationhead_channel_name || null
      });
    }
  }
  const completed = [];
  for (const host of hosts) {
    const key = stationheadRankingHostKey(host);
    const first = firstSeen.get(key);
    const metadata = metadataByHost.get(key) || {};
    if (!first) continue;
    for (const week of rankingWeeks) {
      if (week < first) continue;
      const actual = actualByWeekHost.get(`${week}\0${key}`);
      if (actual) {
        completed.push({ ...actual, synthetic: false, is_out_of_rank: false });
        continue;
      }
      completed.push({
        ranking_date: week,
        observed_at: Date.parse(`${week}T00:00:00Z`),
        ranking_type: "\u9031\u9593\u30EA\u30FC\u30C0\u30FC\u30DC\u30FC\u30C9",
        rank: null,
        host_name: host,
        host_alias: host,
        source_sheet: null,
        quality_score: null,
        quality_flags: "not_listed",
        artist_name: metadata.artist_name || null,
        fandom_type: metadata.fandom_type || null,
        fandom_label: metadata.fandom_label || null,
        stationhead_channel_name: metadata.stationhead_channel_name || null,
        synthetic: true,
        is_out_of_rank: true
      });
    }
  }
  return completed;
}
__name(completeTimeline, "completeTimeline");
function buildWeeklyRankingReadModel(rankingRows, fandomRows, weeklyRows, refreshedAt = Date.now(), latestImportedWeek = null) {
  const actualRows = decorateRows((rankingRows || []).map((row) => ({ ...row })), fandomRows);
  const sourceWeeks = actualRows.map((row) => row.ranking_date);
  if (validDate2(latestImportedWeek)) sourceWeeks.push(latestImportedWeek);
  const rankingWeeks = expandWeeklyDates(sourceWeeks);
  const completedRows = completeTimeline(actualRows, rankingWeeks);
  return {
    version: MODEL_VERSION,
    refreshed_at: refreshedAt,
    source_max_ranking_date: rankingWeeks.at(-1) || null,
    ranking_weeks: rankingWeeks,
    actual_rows: actualRows,
    completed_rows: completedRows,
    weekly_metrics: (weeklyRows || []).map((row) => ({ ...row }))
  };
}
__name(buildWeeklyRankingReadModel, "buildWeeklyRankingReadModel");
function splitUtf8String(value, maxBytes = CHUNK_MAX_BYTES) {
  const source = String(value || "");
  const limit = Math.max(1024, Math.trunc(Number(maxBytes)) || CHUNK_MAX_BYTES);
  if (!source) return [""];
  const chunks = [];
  let start = 0;
  let index = 0;
  let bytes = 0;
  while (index < source.length) {
    const codePoint = source.codePointAt(index);
    const width = codePoint > 65535 ? 2 : 1;
    const charBytes = codePoint <= 127 ? 1 : codePoint <= 2047 ? 2 : codePoint <= 65535 ? 3 : 4;
    if (bytes > 0 && bytes + charBytes > limit) {
      chunks.push(source.slice(start, index));
      start = index;
      bytes = 0;
    }
    bytes += charBytes;
    index += width;
  }
  chunks.push(source.slice(start));
  return chunks;
}
__name(splitUtf8String, "splitUtf8String");
function readChunkPointer(payloadJson) {
  try {
    const value = JSON.parse(String(payloadJson || ""));
    if (value?.storage !== CHUNK_STORAGE) return null;
    const generationId = String(value.generation_id || "").trim();
    const chunkCount = Number(value.chunk_count);
    const modelVersion = Number(value.model_version) || 0;
    if (!generationId || !Number.isSafeInteger(chunkCount) || chunkCount < 1) return null;
    return { generationId, chunkCount, modelVersion };
  } catch {
    return null;
  }
}
__name(readChunkPointer, "readChunkPointer");
async function ensureReadModelTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS sh_weekly_ranking_read_model (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    source_max_ranking_date TEXT,
    payload_json TEXT NOT NULL,
    refreshed_at INTEGER NOT NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS sh_weekly_ranking_read_model_chunks (
    generation_id TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    payload_chunk TEXT NOT NULL,
    refreshed_at INTEGER NOT NULL,
    PRIMARY KEY(generation_id, chunk_index)
  )`).run();
}
__name(ensureReadModelTable, "ensureReadModelTable");
async function existingModelIsComplete(db, existing, sourceMaxRankingDate) {
  if (!existing?.source_max_ranking_date || existing.source_max_ranking_date !== sourceMaxRankingDate) return false;
  const pointer = readChunkPointer(existing.payload_json);
  if (!pointer || pointer.modelVersion !== MODEL_VERSION) return false;
  const countRow = await db.prepare(`SELECT COUNT(*) AS chunk_count
    FROM sh_weekly_ranking_read_model_chunks
    WHERE generation_id=?`).bind(pointer.generationId).first();
  return Number(countRow?.chunk_count) === pointer.chunkCount;
}
__name(existingModelIsComplete, "existingModelIsComplete");
async function runWriteScript(db, statements) {
  if (typeof db.script === "function") return db.script(statements);
  if (typeof db.batch === "function") return db.batch(statements);
  for (const statement of statements) await statement.run();
  return null;
}
__name(runWriteScript, "runWriteScript");
async function materializeWeeklyRankingReadModel(db, now = Date.now(), { force = false, initialize = true, includeModel = false } = {}) {
  if (initialize) await ensureReadModelTable(db);
  const [rankingResult, fandomResult, weeklyResult, latestResult, existing] = await Promise.all([
    db.prepare(WEEKLY_RANKING_FEATURED_HOST_SQL).all(),
    db.prepare(WEEKLY_RANKING_FANDOM_HOST_SQL).all(),
    db.prepare(`SELECT ${SUMMARY_COLUMNS}
      FROM sh_weekly_summary ORDER BY period_key ASC`).all(),
    db.prepare(`SELECT MAX(ranking_date) AS latest_ranking_date
      FROM sh_channel_rankings WHERE ranking_type='\u9031\u9593\u30EA\u30FC\u30C0\u30FC\u30DC\u30FC\u30C9'`).first(),
    force ? null : db.prepare("SELECT source_max_ranking_date,payload_json,refreshed_at FROM sh_weekly_ranking_read_model WHERE id=1").first()
  ]);
  const model = buildWeeklyRankingReadModel(
    rankingResult.results || [],
    fandomResult.results || [],
    weeklyResult.results || [],
    now,
    String(latestResult?.latest_ranking_date || "")
  );
  if (!force && await existingModelIsComplete(db, existing, model.source_max_ranking_date)) {
    return {
      status: "unchanged",
      source_max_ranking_date: model.source_max_ranking_date,
      refreshed_at: Number(existing.refreshed_at) || null,
      row_count: model.actual_rows.length
    };
  }
  const serialized = JSON.stringify(model);
  const chunks = splitUtf8String(serialized);
  const generationId = `${now}-${model.source_max_ranking_date || "none"}`;
  const pointerJson = JSON.stringify({
    storage: CHUNK_STORAGE,
    generation_id: generationId,
    chunk_count: chunks.length,
    payload_bytes: new TextEncoder().encode(serialized).length,
    model_version: MODEL_VERSION
  });
  const statements = [
    db.prepare("DELETE FROM sh_weekly_ranking_read_model_chunks WHERE generation_id=?").bind(generationId)
  ];
  for (let index = 0; index < chunks.length; index += 1) {
    statements.push(db.prepare(`INSERT INTO sh_weekly_ranking_read_model_chunks(
      generation_id,chunk_index,payload_chunk,refreshed_at
    ) VALUES(?,?,?,?)`).bind(generationId, index, chunks[index], now));
  }
  statements.push(db.prepare(`INSERT INTO sh_weekly_ranking_read_model(id,source_max_ranking_date,payload_json,refreshed_at)
    VALUES(1,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      source_max_ranking_date=excluded.source_max_ranking_date,
      payload_json=excluded.payload_json,
      refreshed_at=excluded.refreshed_at`).bind(model.source_max_ranking_date, pointerJson, now));
  statements.push(db.prepare("DELETE FROM sh_weekly_ranking_read_model_chunks WHERE generation_id<>?").bind(generationId));
  await runWriteScript(db, statements);
  return {
    status: "materialized",
    source_max_ranking_date: model.source_max_ranking_date,
    refreshed_at: now,
    row_count: model.actual_rows.length,
    completed_row_count: model.completed_rows.length,
    payload_bytes: new TextEncoder().encode(serialized).length,
    chunk_count: chunks.length,
    ...includeModel ? { model } : {}
  };
}
__name(materializeWeeklyRankingReadModel, "materializeWeeklyRankingReadModel");

// src/leaderboard-publication.js
function leaderboardPublication(model, updatedAt, source = {}) {
  return {
    version: 1,
    updated_at: updatedAt,
    ...source,
    cadence_seconds: 7 * 86400,
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=900, stale-while-revalidate=3600"
    },
    body: JSON.stringify(model)
  };
}
__name(leaderboardPublication, "leaderboardPublication");

// src/leaderboard-refresh.js
async function refreshStationheadLeaderboard(env, message = {}, now = Date.now(), dependencies = {}) {
  const key = message.history_key || STATIONHEAD_LEADERBOARD_LATEST_KEY;
  if (key !== STATIONHEAD_LEADERBOARD_LATEST_KEY && !/^diagnostics\/stationhead-leaderboard\/history\/[a-f0-9]{32}\.json$/.test(key)) throw new Error("invalid leaderboard history key");
  const object = await env.PAGES_RESPONSE_R2.get(key);
  if (!object) throw new Error("leaderboard source snapshot missing");
  const artifact = await object.json();
  if (!artifact.digest || message.digest && message.digest !== artifact.digest) throw new Error("leaderboard source digest mismatch");
  const published = await headReadModelR2(env.PAGES_RESPONSE_R2, "leaderboard");
  const publishedDigest = published?.customMetadata?.source_digest;
  const publishedAt = Number(published?.customMetadata?.source_received_at || 0);
  if (publishedDigest === artifact.digest || publishedAt > Number(artifact.received_at || 0)) return { status: "unchanged" };
  const imported = await (dependencies.importArtifact || importLeaderboardArtifact)(artifact, env.OTHER_DB, now);
  if (!["imported", "unchanged"].includes(imported.status)) return imported;
  const materialized = await (dependencies.materialize || materializeWeeklyRankingReadModel)(env.OTHER_DB, now, {
    force: true,
    initialize: false,
    includeModel: true
  });
  const model = materialized?.model;
  if (!model) throw new Error("weekly leaderboard model unavailable after materialization");
  const publication = leaderboardPublication(model, now, {
    source_digest: artifact.digest,
    source_received_at: Number(artifact.received_at || 0)
  });
  await publishReadModelR2(env.PAGES_RESPONSE_R2, "leaderboard", publication.body, {
    status: publication.status,
    headers: publication.headers,
    updatedAt: publication.updated_at,
    cadenceSeconds: publication.cadence_seconds,
    metadata: {
      source_digest: artifact.digest,
      source_received_at: Number(artifact.received_at || 0)
    }
  });
  return { status: "published", imported: imported.status, digest: artifact.digest, updated_at: now };
}
__name(refreshStationheadLeaderboard, "refreshStationheadLeaderboard");
async function consumeLeaderboardRefresh(batch, env, refresh = refreshStationheadLeaderboard) {
  for (const message of batch.messages) {
    try {
      if (message.body?.version !== 1 || message.body?.type !== "stationhead-leaderboard-refresh") throw new Error("invalid leaderboard refresh message");
      const result = await refresh(env, message.body);
      console.log(JSON.stringify({ event: "stationhead-leaderboard-refresh", ...result }));
      message.ack();
    } catch (error) {
      console.error("stationhead-leaderboard-refresh-failed", { error: error.message });
      message.retry();
    }
  }
}
__name(consumeLeaderboardRefresh, "consumeLeaderboardRefresh");

// src/scheduled-crons.js
var HISTORY_READ_MODEL_RECOVERY_CRON = "*/5 * * * *";
var STATIONHEAD_FOLLOWERS_CRON = "0 15 * * *";
var STATIONHEAD_LEADERBOARD_CRON = "17 12 * * 1";
var DAILY_SUMMARY_PUBLICATION_CRON = "6 0 * * *";

// src/scheduled-collection-jobs-entry.js
var SCHEDULED_COLLECTION_JOB_CRONS = Object.freeze([
  HISTORY_READ_MODEL_RECOVERY_CRON,
  STATIONHEAD_FOLLOWERS_CRON,
  STATIONHEAD_LEADERBOARD_CRON,
  DAILY_SUMMARY_PUBLICATION_CRON
]);
async function runScheduledCollectionJob(controller, env, dependencies = {}) {
  const scheduledAt = Number(controller?.scheduledTime) || Date.now();
  const publishDaily = dependencies.publishDaily || publishRecentDailySummariesFromWorker;
  const enqueueHistory = dependencies.enqueueHistory || enqueueChangedHistoryModels;
  if (controller?.cron === DAILY_SUMMARY_PUBLICATION_CRON) {
    const result = await publishDaily(env, scheduledAt);
    const readModels = await enqueueHistory(env, scheduledAt);
    return { ...result, read_models: readModels };
  }
  const collectFollowers = dependencies.collectFollowers || collectStationheadFollowers;
  const refreshLeaderboard = dependencies.refreshLeaderboard || refreshStationheadLeaderboard;
  if (controller?.cron === HISTORY_READ_MODEL_RECOVERY_CRON) {
    return enqueueHistory(env, scheduledAt);
  }
  if (controller?.cron === STATIONHEAD_FOLLOWERS_CRON) {
    const result = await collectFollowers(env, scheduledAt);
    console.log(JSON.stringify({ event: "stationhead-followers-complete", ...result }));
    return result;
  }
  if (controller?.cron === STATIONHEAD_LEADERBOARD_CRON) {
    const result = await refreshLeaderboard(env, {}, scheduledAt);
    const readModels = await enqueueHistory(env, scheduledAt);
    console.log(JSON.stringify({ event: "stationhead-leaderboard-import-complete", ...result, read_models_queued: readModels.queued }));
    return { ...result, read_models: readModels };
  }
  throw new Error(`unsupported scheduled collection cron: ${controller?.cron || "(empty)"}`);
}
__name(runScheduledCollectionJob, "runScheduledCollectionJob");
var scheduled_collection_jobs_entry_default = {
  queue(batch, env) {
    if (batch.queue === "pages-history-refresh") return consumeHistoryRefresh(batch, env);
    if (batch.queue === "stationhead-leaderboard-refresh") return consumeLeaderboardRefresh(batch, env);
    throw new Error(`unsupported collection queue: ${batch.queue || "(empty)"}`);
  },
  async fetch(request, env) {
    const internal = await handleInternalScheduled(
      request,
      env,
      runScheduledCollectionJob,
      HISTORY_READ_MODEL_RECOVERY_CRON,
      SCHEDULED_COLLECTION_JOB_CRONS
    );
    return internal || new Response("Not found", { status: 404 });
  }
};
export {
  DAILY_SUMMARY_PUBLICATION_CRON,
  HISTORY_READ_MODEL_RECOVERY_CRON,
  SCHEDULED_COLLECTION_JOB_CRONS,
  STATIONHEAD_FOLLOWERS_CRON,
  STATIONHEAD_LEADERBOARD_CRON,
  scheduled_collection_jobs_entry_default as default,
  runScheduledCollectionJob
};
//# sourceMappingURL=scheduled-collection-jobs-entry.js.map
