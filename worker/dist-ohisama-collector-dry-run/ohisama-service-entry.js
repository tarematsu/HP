var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../packages/sh-shared/stationhead-source.mjs
var SOURCE_ALIASES = Object.freeze({
  buddies: "buddies",
  buddy46: "buddies",
  sakurazaka: "buddies",
  ohisama: "ohisama",
  hinata: "ohisama",
  hinatazaka: "ohisama",
  nogizaka: "nogizaka",
  nogizaka46smej: "nogizaka"
});
var STATIONHEAD_SOURCE_PROFILES = Object.freeze({
  buddies: Object.freeze({
    source: "buddies",
    collectionPriority: 0,
    channelAlias: "buddies",
    dbBinding: "BUDDIES_DB",
    modelKey: "dashboard",
    publicationCadenceSeconds: 300,
    playbackHotKey: "stationhead/buddies/playback-state.json",
    readModelHotKey: "stationhead/buddies/dashboard-hot-state.json",
    collectorStateHotKey: null
  }),
  ohisama: Object.freeze({
    source: "ohisama",
    collectionPriority: 1,
    priorityRetryKey: "stationhead/ohisama/priority-retry.json",
    channelAlias: "ohisama",
    dbBinding: "OHISAMA_DB",
    modelKey: "hinata",
    publicationCadenceSeconds: 300,
    playbackHotKey: "stationhead/ohisama/playback-state.json",
    readModelHotKey: "stationhead/ohisama/read-model-hot-state.json",
    collectorStateHotKey: "stationhead/ohisama/collector-state.json"
  }),
  nogizaka: Object.freeze({
    source: "nogizaka",
    collectionPriority: 2,
    channelAlias: "nogizaka46smej",
    dbBinding: "OTHER_DB",
    modelKey: "nogizaka-listening-party",
    publicationCadenceSeconds: 60,
    playbackHotKey: "stationhead/nogizaka/playback-state.json",
    readModelHotKey: "stationhead/nogizaka/read-model-hot-state.json",
    collectorStateHotKey: null
  })
});
function normalizeStationheadSource(value) {
  const key = String(value || "").trim().toLowerCase();
  return SOURCE_ALIASES[key] || null;
}
__name(normalizeStationheadSource, "normalizeStationheadSource");
function stationheadSourceProfile(value) {
  const source = normalizeStationheadSource(value);
  return source ? STATIONHEAD_SOURCE_PROFILES[source] : null;
}
__name(stationheadSourceProfile, "stationheadSourceProfile");
function requireStationheadSourceProfile(value) {
  const profile = stationheadSourceProfile(value);
  if (!profile) throw new Error(`unsupported Stationhead source: ${String(value || "<empty>")}`);
  return profile;
}
__name(requireStationheadSourceProfile, "requireStationheadSourceProfile");

// ../packages/sh-shared/stationhead-read-models.mjs
var DAY_MS = 24 * 60 * 6e4;
var FIVE_MINUTES_MS = 5 * 6e4;
var STATIONHEAD_READ_MODEL_INCREMENTAL_GAP_MS = 11 * 6e4;
var STATIONHEAD_READ_MODEL_RECOVERY_GAP_MS = DAY_MS;
var STATIONHEAD_READ_MODEL_KEYS = Object.freeze(Object.fromEntries(
  Object.entries(STATIONHEAD_SOURCE_PROFILES).map(([source, profile]) => [source, profile.modelKey])
));
function finite(value) {
  if (value === null || value === void 0 || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
__name(finite, "finite");
function integer(value) {
  const number = finite(value);
  return number == null ? null : Math.trunc(number);
}
__name(integer, "integer");
function dayStart(timestamp) {
  return Math.floor(Number(timestamp) / DAY_MS) * DAY_MS;
}
__name(dayStart, "dayStart");
function periodKey(timestamp) {
  return new Date(dayStart(timestamp)).toISOString().slice(0, 10);
}
__name(periodKey, "periodKey");
function weekStart(timestamp) {
  const start = dayStart(timestamp);
  const date = new Date(start);
  return start - (date.getUTCDay() + 6) % 7 * DAY_MS;
}
__name(weekStart, "weekStart");
function stationheadUtcWeekKey(timestamp) {
  return new Date(weekStart(timestamp)).toISOString().slice(0, 10);
}
__name(stationheadUtcWeekKey, "stationheadUtcWeekKey");
function minDefined(previous, next) {
  if (next == null) return previous;
  if (previous == null) return next;
  return Math.min(previous, next);
}
__name(minDefined, "minDefined");
function maxDefined(previous, next) {
  if (next == null) return previous;
  if (previous == null) return next;
  return Math.max(previous, next);
}
__name(maxDefined, "maxDefined");
function streamValue(row) {
  return finite(row?.stream_count ?? row?.reported_current_stream_count ?? row?.current_stream_count);
}
__name(streamValue, "streamValue");
var MAX_STREAM_DELTA_GAP_MS = 20 * 6e4;
function fiveMinuteStreamDelta(previousCount, currentCount, elapsedMs) {
  if (previousCount == null || currentCount == null || elapsedMs <= 0 || elapsedMs > MAX_STREAM_DELTA_GAP_MS) return null;
  const delta = currentCount - previousCount;
  return delta >= 0 ? Math.round(delta * FIVE_MINUTES_MS / elapsedMs * 10) / 10 : null;
}
__name(fiveMinuteStreamDelta, "fiveMinuteStreamDelta");
function stationheadReadModelKey(sourceValue2) {
  return stationheadSourceProfile(sourceValue2)?.modelKey || null;
}
__name(stationheadReadModelKey, "stationheadReadModelKey");
function stationheadFiveMinuteBucket(timestamp) {
  const value = Number(timestamp);
  return Number.isFinite(value) ? Math.floor(value / FIVE_MINUTES_MS) * FIVE_MINUTES_MS : null;
}
__name(stationheadFiveMinuteBucket, "stationheadFiveMinuteBucket");
function stationheadReadModelGapMode(previousAt, currentAt, {
  incrementalGapMs = STATIONHEAD_READ_MODEL_INCREMENTAL_GAP_MS,
  recoveryGapMs = STATIONHEAD_READ_MODEL_RECOVERY_GAP_MS
} = {}) {
  const previous = Number(previousAt);
  const current = Number(currentAt);
  if (!Number.isFinite(previous) || !Number.isFinite(current) || current < previous) return "bootstrap";
  const gap = current - previous;
  if (gap <= incrementalGapMs) return "incremental";
  if (gap <= recoveryGapMs) return "recovery";
  return "bootstrap";
}
__name(stationheadReadModelGapMode, "stationheadReadModelGapMode");
function normalizeStationheadHistory(rows = []) {
  const normalized = (Array.isArray(rows) ? rows : []).map((row) => ({
    observed_at: integer(row?.observed_at),
    online_member_count: integer(row?.online_member_count),
    total_member_count: integer(row?.total_member_count),
    stream_count: streamValue(row)
  })).filter((row) => row.observed_at != null).sort((left, right) => left.observed_at - right.observed_at);
  return normalized.map((row, index) => {
    const previous = normalized[index - 1];
    return {
      ...row,
      stream_delta_5m: previous ? fiveMinuteStreamDelta(
        previous.stream_count,
        row.stream_count,
        row.observed_at - previous.observed_at
      ) : null
    };
  });
}
__name(normalizeStationheadHistory, "normalizeStationheadHistory");
function normalizeStationheadDaily(rows = []) {
  return (Array.isArray(rows) ? rows : []).map((row) => ({
    period_key: String(row?.period_key || ""),
    period_start: integer(row?.period_start),
    period_end: integer(row?.period_end),
    sample_count: integer(row?.sample_count) ?? 0,
    listener_avg: finite(row?.listener_avg),
    listener_min: integer(row?.listener_min),
    listener_max: integer(row?.listener_max),
    stream_start: integer(row?.stream_start),
    stream_end: integer(row?.stream_end),
    stream_growth: integer(row?.stream_growth),
    member_start: integer(row?.member_start),
    member_end: integer(row?.member_end),
    member_growth: integer(row?.member_growth)
  }));
}
__name(normalizeStationheadDaily, "normalizeStationheadDaily");
function nextStationheadDailySummary(existing, collection, observedAt) {
  const start = dayStart(observedAt);
  const end = start + DAY_MS;
  const key = periodKey(start);
  const current = existing && String(existing.period_key || "") === key ? existing : null;
  const previousSamples = integer(current?.sample_count) ?? 0;
  const online = integer(collection?.online_member_count);
  const hasOnline = online != null;
  const sampleCount = previousSamples + (hasOnline ? 1 : 0);
  const previousAverage = finite(current?.listener_avg);
  const listenerAvg = !hasOnline ? previousAverage : previousAverage == null || previousSamples < 1 ? online : (previousAverage * previousSamples + online) / (previousSamples + 1);
  const stream = integer(streamValue(collection));
  const streamStart = integer(current?.stream_start) ?? stream;
  const streamEnd = stream ?? integer(current?.stream_end);
  const members = integer(collection?.total_member_count);
  const memberStart = integer(current?.member_start) ?? members;
  const memberEnd = members ?? integer(current?.member_end);
  return {
    period_key: key,
    period_start: start,
    period_end: end,
    sample_count: sampleCount,
    listener_avg: listenerAvg,
    listener_min: minDefined(integer(current?.listener_min), online),
    listener_max: maxDefined(integer(current?.listener_max), online),
    stream_start: streamStart,
    stream_end: streamEnd,
    stream_growth: streamStart == null || streamEnd == null ? null : streamEnd - streamStart,
    member_start: memberStart,
    member_end: memberEnd,
    member_growth: memberStart == null || memberEnd == null ? null : memberEnd - memberStart,
    updated_at: integer(observedAt)
  };
}
__name(nextStationheadDailySummary, "nextStationheadDailySummary");
function rollStationheadHistory(existingRows = [], collection, observedAt) {
  const cutoff = observedAt - DAY_MS;
  const bucket = stationheadFiveMinuteBucket(observedAt);
  const rows = (Array.isArray(existingRows) ? existingRows : []).map((row) => ({
    observed_at: integer(row?.observed_at),
    online_member_count: integer(row?.online_member_count),
    total_member_count: integer(row?.total_member_count),
    stream_count: streamValue(row),
    stream_delta_5m: finite(row?.stream_delta_5m)
  })).filter((row) => row.observed_at != null && row.observed_at >= cutoff && row.observed_at < observedAt && stationheadFiveMinuteBucket(row.observed_at) !== bucket).sort((left, right) => left.observed_at - right.observed_at);
  const point = {
    observed_at: integer(collection?.observed_at ?? observedAt),
    online_member_count: integer(collection?.online_member_count),
    total_member_count: integer(collection?.total_member_count),
    stream_count: streamValue(collection),
    stream_delta_5m: null
  };
  const previous = rows.at(-1);
  if (previous) {
    point.stream_delta_5m = fiveMinuteStreamDelta(
      previous.stream_count,
      point.stream_count,
      point.observed_at - previous.observed_at
    );
  }
  return [...rows, point];
}
__name(rollStationheadHistory, "rollStationheadHistory");
function previousStationheadHistory(existingPrevious = [], currentRows = [], observedAt = Date.now()) {
  const earliest = observedAt - 2 * DAY_MS;
  const latest = observedAt - DAY_MS;
  const byBucket = /* @__PURE__ */ new Map();
  for (const row of [...Array.isArray(existingPrevious) ? existingPrevious : [], ...Array.isArray(currentRows) ? currentRows : []]) {
    const time = integer(row?.observed_at);
    const online = integer(row?.online_member_count);
    if (time == null || online == null || time < earliest || time > latest) continue;
    const bucket = stationheadFiveMinuteBucket(time);
    if (bucket != null) byBucket.set(bucket, { observed_at: time, online_member_count: online });
  }
  return [...byBucket.values()].sort((left, right) => left.observed_at - right.observed_at);
}
__name(previousStationheadHistory, "previousStationheadHistory");
function mergeStationheadDailyRows(existingRows = [], currentRow) {
  const normalizedCurrent = normalizeStationheadDaily([currentRow])[0];
  if (!normalizedCurrent?.period_key) return normalizeStationheadDaily(existingRows);
  return [
    normalizedCurrent,
    ...normalizeStationheadDaily(existingRows).filter((row) => row.period_key && row.period_key !== normalizedCurrent.period_key)
  ].sort((left, right) => right.period_key.localeCompare(left.period_key));
}
__name(mergeStationheadDailyRows, "mergeStationheadDailyRows");
function summaryBoundary(rows, key, direction) {
  const ordered = direction === "start" ? rows : [...rows].reverse();
  for (const row of ordered) {
    const value = integer(row?.[key]);
    if (value != null) return value;
  }
  return null;
}
__name(summaryBoundary, "summaryBoundary");
function rollupStationheadWeekly(dailyRows = [], updatedAt = Date.now()) {
  const groups = /* @__PURE__ */ new Map();
  for (const row of Array.isArray(dailyRows) ? dailyRows : []) {
    const start = integer(row?.period_start) ?? (/^\d{4}-\d{2}-\d{2}$/.test(String(row?.period_key || "")) ? Date.parse(`${row.period_key}T00:00:00Z`) : null);
    if (start == null) continue;
    const startOfWeek = weekStart(start);
    const key = stationheadUtcWeekKey(startOfWeek);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const weekly = [];
  for (const [key, sourceRows] of groups.entries()) {
    const rows = [...sourceRows].sort((left, right) => {
      const leftStart = integer(left?.period_start) ?? Date.parse(`${left?.period_key}T00:00:00Z`);
      const rightStart = integer(right?.period_start) ?? Date.parse(`${right?.period_key}T00:00:00Z`);
      return leftStart - rightStart;
    });
    const sampleCount = rows.reduce((sum, row) => sum + Math.max(0, integer(row?.sample_count) ?? 0), 0);
    const averageWeight = rows.reduce((sum, row) => {
      const count = Math.max(0, integer(row?.sample_count) ?? 0);
      return finite(row?.listener_avg) == null ? sum : sum + count;
    }, 0);
    const listenerAvg = averageWeight > 0 ? rows.reduce((sum, row) => {
      const value = finite(row?.listener_avg);
      const count = Math.max(0, integer(row?.sample_count) ?? 0);
      return value == null ? sum : sum + value * count;
    }, 0) / averageWeight : null;
    const listenerMins = rows.map((row) => integer(row?.listener_min)).filter((value) => value != null);
    const listenerMaxs = rows.map((row) => integer(row?.listener_max)).filter((value) => value != null);
    const streamStart = summaryBoundary(rows, "stream_start", "start");
    const streamEnd = summaryBoundary(rows, "stream_end", "end");
    const memberStart = summaryBoundary(rows, "member_start", "start");
    const memberEnd = summaryBoundary(rows, "member_end", "end");
    const startOfWeek = Date.parse(`${key}T00:00:00Z`);
    weekly.push({
      period_key: key,
      period_start: startOfWeek,
      period_end: startOfWeek + 7 * DAY_MS,
      sample_count: sampleCount,
      listener_avg: listenerAvg,
      listener_min: listenerMins.length ? Math.min(...listenerMins) : null,
      listener_max: listenerMaxs.length ? Math.max(...listenerMaxs) : null,
      stream_start: streamStart,
      stream_end: streamEnd,
      stream_growth: streamStart == null || streamEnd == null || streamEnd < streamStart ? null : streamEnd - streamStart,
      member_start: memberStart,
      member_end: memberEnd,
      member_growth: memberStart == null || memberEnd == null ? null : memberEnd - memberStart,
      updated_at: integer(updatedAt)
    });
  }
  return weekly.sort((left, right) => right.period_key.localeCompare(left.period_key));
}
__name(rollupStationheadWeekly, "rollupStationheadWeekly");
function stationheadAggregateReadModelPayload(sourceValue2, collection, historyRows = [], dailyRows = [], updatedAt = Date.now()) {
  const profile = stationheadSourceProfile(sourceValue2);
  if (!profile) throw new Error(`unsupported Stationhead source: ${String(sourceValue2 || "<empty>")}`);
  const streamCount = streamValue(collection);
  return {
    ok: true,
    model: profile.modelKey,
    channel_alias: profile.channelAlias,
    source: profile.source,
    timezone: "UTC",
    updated_at: integer(updatedAt),
    latest: {
      observed_at: integer(collection?.observed_at ?? updatedAt),
      channel_id: integer(collection?.channel_id),
      station_id: integer(collection?.station_id),
      is_broadcasting: integer(collection?.is_broadcasting),
      online_member_count: integer(collection?.online_member_count),
      total_member_count: integer(collection?.total_member_count),
      total_stream_count: streamCount == null ? null : Math.trunc(streamCount)
    },
    history_24h: normalizeStationheadHistory(historyRows),
    daily: normalizeStationheadDaily(dailyRows)
  };
}
__name(stationheadAggregateReadModelPayload, "stationheadAggregateReadModelPayload");

// src/scheduled-crons.js
var OHISAMA_CRON = "*/5 * * * *";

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

// src/stationhead-follower-target.js
function normalizedHandle2(value) {
  return String(value || "").trim().toLowerCase();
}
__name(normalizedHandle2, "normalizedHandle");
async function registerStationheadFollowerTarget(env, snapshot, observedAt, sourceMaskValue) {
  const handle = normalizedHandle2(snapshot?.host_handle);
  const sourceMask = Math.max(0, Math.trunc(Number(sourceMaskValue) || 0));
  if (snapshot?.is_broadcasting !== 1 || !handle || sourceMask <= 0) return false;
  if (typeof env?.OTHER_DB?.prepare !== "function") return false;
  const result = await env.OTHER_DB.prepare(`INSERT INTO sh_stationhead_follower_targets(
      handle,source_mask,first_seen_at,live_confirmed_at
    ) VALUES(?,?,?,?)
    ON CONFLICT(handle) DO UPDATE SET
      source_mask=(sh_stationhead_follower_targets.source_mask | excluded.source_mask),
      live_confirmed_at=COALESCE(sh_stationhead_follower_targets.live_confirmed_at,excluded.live_confirmed_at)
    WHERE (sh_stationhead_follower_targets.source_mask & excluded.source_mask)=0
       OR sh_stationhead_follower_targets.live_confirmed_at IS NULL`).bind(handle, sourceMask, observedAt, observedAt).run();
  return Number(result?.meta?.changes || 0) > 0;
}
__name(registerStationheadFollowerTarget, "registerStationheadFollowerTarget");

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

// ../packages/sh-shared/index.mjs
function finiteNumber(value) {
  if (value === void 0 || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
__name(finiteNumber, "finiteNumber");
function cleanSpotifyTitle(rawTitle) {
  const cleaned = String(rawTitle || "").replace(/\s*\|\s*Spotify\s*$/i, "").replace(/\s*-\s*song and lyrics by\s*/i, " \u2014 ").trim();
  const parts = cleaned.split(/\s+[\u2014\u2013]\s+/);
  const title = parts[0] || rawTitle || null;
  const artist = parts.length > 1 ? parts.slice(1).join(" \u2014 ") : null;
  const displayTitle = cleaned || rawTitle || null;
  return {
    title,
    artist,
    // Both casings are provided: collector call sites read `display_title`,
    // worker call sites read `displayTitle`.
    display_title: displayTitle,
    displayTitle
  };
}
__name(cleanSpotifyTitle, "cleanSpotifyTitle");

// src/shared-utils.js
var DAY_MS2 = 864e5;
var MINUTE_MS = 6e4;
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
function integer2(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}
__name(integer2, "integer");
function positiveInteger(value, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = integer2(value);
  if (parsed == null || parsed <= 0) return fallback;
  return Math.min(parsed, maximum);
}
__name(positiveInteger, "positiveInteger");
function text(value) {
  if (value === null || value === void 0) return null;
  const parsed = String(value).trim();
  return parsed || null;
}
__name(text, "text");
function chunks(values, size) {
  const result = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
}
__name(chunks, "chunks");
function objectValue(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
__name(objectValue, "objectValue");
function enabledUnlessDisabled(value, fallback = true) {
  if (value == null || value === "") return fallback;
  return !["0", "false", "no", "off"].includes(String(value).trim().toLowerCase());
}
__name(enabledUnlessDisabled, "enabledUnlessDisabled");
function boundedText(value, maximum = 500) {
  const parsed = String(value ?? "").trim();
  return parsed ? parsed.slice(0, maximum) : null;
}
__name(boundedText, "boundedText");
function integerOrNull(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}
__name(integerOrNull, "integerOrNull");
function booleanCode(value) {
  if (value === null || value === void 0) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return value === 0 ? 0 : 1;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return 1;
  if (["false", "0", "no", "off", ""].includes(normalized)) return 0;
  return null;
}
__name(booleanCode, "booleanCode");
function nonNegativeInteger(value, fallback = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = Math.trunc(Number(value));
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return Math.min(parsed, maximum);
}
__name(nonNegativeInteger, "nonNegativeInteger");

// src/request-signal.js
function combinedAbortSignal(existingSignal, timeoutMs) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!existingSignal) return timeoutSignal;
  if (typeof AbortSignal.any === "function") {
    return AbortSignal.any([existingSignal, timeoutSignal]);
  }
  return existingSignal;
}
__name(combinedAbortSignal, "combinedAbortSignal");

// src/track-metadata.js
var COMPLETE_CACHE_MS = 6 * 60 * 60 * 1e3;
var RETRY_MS = 24 * 60 * 60 * 1e3;
var FAILURE_RETRY_MS = 15 * 60 * 1e3;
function normalizedIsrc(value) {
  return String(value || "").trim().toUpperCase() || null;
}
__name(normalizedIsrc, "normalizedIsrc");
function decodeHtmlEntities(value) {
  return String(value || "").replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCodePoint(Number.parseInt(code, 16))).replace(/&#([0-9]+);/g, (_match, code) => String.fromCodePoint(Number.parseInt(code, 10))).replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">");
}
__name(decodeHtmlEntities, "decodeHtmlEntities");
function htmlAttributeContent(html, property) {
  const source = String(html || "");
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const propertyFirst = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i");
  const contentFirst = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`, "i");
  return decodeHtmlEntities(source.match(propertyFirst)?.[1] || source.match(contentFirst)?.[1] || "").trim() || null;
}
__name(htmlAttributeContent, "htmlAttributeContent");
function spotifyPageMetadata(html) {
  const source = String(html || "");
  const rawTitle = decodeHtmlEntities(source.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").trim();
  if (!rawTitle) return null;
  const parsed = cleanSpotifyTitle(rawTitle);
  if (!parsed.title || !parsed.artist) return null;
  return {
    title: parsed.title,
    artist: parsed.artist,
    displayTitle: parsed.displayTitle,
    thumbnail_url: htmlAttributeContent(source, "og:image"),
    rawTitle
  };
}
__name(spotifyPageMetadata, "spotifyPageMetadata");
async function fetchSpotifyPage(spotifyUrl, config) {
  return fetch(spotifyUrl, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "user-agent": "Mozilla/5.0 (compatible; HomePanelMetadata/1.0)"
    },
    signal: combinedAbortSignal(config.collectionSignal, config.requestTimeoutMs)
  }).then(async (response) => {
    if (!response.ok) return null;
    return spotifyPageMetadata(await response.text());
  }).catch(() => null);
}
__name(fetchSpotifyPage, "fetchSpotifyPage");
async function fetchTrackMetadata(track, config) {
  const spotifyId = String(track?.spotify_id || "").trim();
  if (!spotifyId) return null;
  const spotifyUrl = `https://open.spotify.com/track/${encodeURIComponent(spotifyId)}`;
  const spotify = await fetch(
    `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl)}`,
    {
      headers: { accept: "application/json" },
      signal: combinedAbortSignal(config.collectionSignal, config.requestTimeoutMs)
    }
  ).then((response) => response.ok ? response.json() : null).catch(() => null);
  if (spotify?.title) {
    const parsed = cleanSpotifyTitle(spotify.title);
    const title = parsed.title;
    const artist = String(spotify.author_name || spotify.author || "").trim() || parsed.artist || null;
    if (title && artist) {
      return {
        spotify_id: spotifyId,
        isrc: normalizedIsrc(track?.isrc),
        spotify_url: spotifyUrl,
        title,
        artist,
        display_title: `${title} \u2014 ${artist}`,
        thumbnail_url: spotify.thumbnail_url || null,
        source: "spotify_oembed",
        fetched_at: Date.now(),
        raw: { spotify }
      };
    }
  }
  const page = await fetchSpotifyPage(spotifyUrl, config);
  if (!page?.title || !page?.artist) return null;
  return {
    spotify_id: spotifyId,
    isrc: normalizedIsrc(track?.isrc),
    spotify_url: spotifyUrl,
    title: page.title,
    artist: page.artist,
    display_title: page.displayTitle || `${page.title} \u2014 ${page.artist}`,
    thumbnail_url: spotify?.thumbnail_url || page.thumbnail_url || null,
    // Keep the existing authoritative source class. raw.spotify_page records
    // that the public track page, rather than oEmbed, supplied the presentation.
    source: "spotify_oembed",
    fetched_at: Date.now(),
    raw: {
      spotify: spotify || null,
      spotify_page: { title: page.rawTitle, thumbnail_url: page.thumbnail_url || null }
    }
  };
}
__name(fetchTrackMetadata, "fetchTrackMetadata");

// src/collector-failure.js
var FAILURE_STATE_REVALIDATE_MS = 60 * 6e4;

// src/collector-config.js
var API_BASE = "https://production1.stationhead.com";
var STATIONHEAD_AUTH_PAGE_URL = "https://www.stationhead.com/c/ilys";
var DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36";
function firstDefined() {
  for (let index = 0; index < arguments.length; index += 1) {
    const value = arguments[index];
    if (value !== void 0 && value !== null) return value;
  }
  return void 0;
}
__name(firstDefined, "firstDefined");
function shHeaders(state, config) {
  return {
    accept: "application/json, text/plain, */*",
    "accept-language": "ja,en-US;q=0.9,en;q=0.8",
    authorization: `Bearer ${state.authToken}`,
    "app-platform": "web",
    "app-version": config.appVersion,
    "content-type": "application/json",
    origin: "https://www.stationhead.com",
    referer: "https://www.stationhead.com/",
    "sth-device-uid": state.deviceUid,
    "user-agent": DEFAULT_USER_AGENT
  };
}
__name(shHeaders, "shHeaders");

// src/track-metadata-quality.js
var TITLE_PLACEHOLDERS = /* @__PURE__ */ new Set([
  "\u66F2\u540D\u4E0D\u660E",
  "\u66F2\u540D\u2026",
  "\u66F2\u540D...",
  "unknown",
  "unknown title",
  "_",
  "-",
  "\u2014"
]);
var ARTIST_PLACEHOLDERS = /* @__PURE__ */ new Set([
  "\u30A2\u30FC\u30C6\u30A3\u30B9\u30C8\u4E0D\u660E",
  "unknown",
  "unknown artist",
  "_",
  "-",
  "\u2014"
]);
var SPOTIFY_TRACK_ID_PATTERN = /^[A-Za-z0-9]{22}$/;
function normalizedText(value) {
  return String(value ?? "").trim();
}
__name(normalizedText, "normalizedText");
function looksLikeSpotifyTrackId(value) {
  return SPOTIFY_TRACK_ID_PATTERN.test(normalizedText(value));
}
__name(looksLikeSpotifyTrackId, "looksLikeSpotifyTrackId");
function trackSpotifyIdValue(track) {
  const explicit = normalizedText(track?.spotify_id);
  if (explicit) return explicit;
  const title = normalizedText(track?.title);
  const artist = normalizedText(track?.artist);
  const displayTitle = normalizedText(track?.display_title);
  if (looksLikeSpotifyTrackId(title) && (!artist || artist === title || displayTitle === title)) return title;
  if (looksLikeSpotifyTrackId(artist) && (!title || title === artist || displayTitle === artist)) return artist;
  if (looksLikeSpotifyTrackId(displayTitle) && (!title || title === displayTitle) && (!artist || artist === displayTitle)) return displayTitle;
  return null;
}
__name(trackSpotifyIdValue, "trackSpotifyIdValue");
function isSpotifyIdPlaceholder(value, spotifyId) {
  const text5 = normalizedText(value);
  const id = normalizedText(spotifyId);
  return Boolean(text5 && id && text5 === id);
}
__name(isSpotifyIdPlaceholder, "isSpotifyIdPlaceholder");
function trackTitleValue(value) {
  const text5 = normalizedText(value);
  if (!text5) return null;
  return TITLE_PLACEHOLDERS.has(text5.normalize("NFKC").toLowerCase()) ? null : text5;
}
__name(trackTitleValue, "trackTitleValue");
function trackArtistValue(value) {
  const text5 = normalizedText(value);
  if (!text5) return null;
  return ARTIST_PLACEHOLDERS.has(text5.normalize("NFKC").toLowerCase()) ? null : text5;
}
__name(trackArtistValue, "trackArtistValue");
function trackDisplayTitleParts(value, knownTitle = null) {
  const displayTitle = trackTitleValue(value);
  const directTitle = trackTitleValue(knownTitle);
  if (!displayTitle) return { displayTitle: null, title: directTitle, artist: null };
  for (const separator of [" \u2014 ", " \u2013 ", " - ", " \xB7 ", " \u2022 "]) {
    const index = displayTitle.lastIndexOf(separator);
    if (index <= 0) continue;
    const left = displayTitle.slice(0, index).trim();
    const right = displayTitle.slice(index + separator.length).trim();
    if (!left || !right) continue;
    if (directTitle && right === directTitle) {
      return { displayTitle, title: directTitle, artist: trackArtistValue(left) };
    }
    if (!directTitle || left === directTitle) {
      return {
        displayTitle,
        title: directTitle || trackTitleValue(left),
        artist: trackArtistValue(right)
      };
    }
  }
  return { displayTitle, title: directTitle || displayTitle, artist: null };
}
__name(trackDisplayTitleParts, "trackDisplayTitleParts");
function resolvedTrackMetadata(track) {
  const spotifyId = trackSpotifyIdValue(track);
  const rawTitle = trackTitleValue(track?.title);
  const rawArtist = trackArtistValue(track?.artist);
  const directTitle = isSpotifyIdPlaceholder(rawTitle, spotifyId) ? null : rawTitle;
  const directArtist = isSpotifyIdPlaceholder(rawArtist, spotifyId) ? null : rawArtist;
  const displaySource = isSpotifyIdPlaceholder(track?.display_title, spotifyId) ? null : track?.display_title;
  const display = trackDisplayTitleParts(displaySource, directTitle);
  const displayTitle = isSpotifyIdPlaceholder(display.displayTitle, spotifyId) ? null : display.displayTitle;
  const displayResolvedTitle = isSpotifyIdPlaceholder(display.title, spotifyId) ? null : display.title;
  const displayArtist = isSpotifyIdPlaceholder(display.artist, spotifyId) ? null : display.artist;
  return {
    spotifyId,
    title: directTitle || displayResolvedTitle,
    artist: directArtist || displayArtist,
    displayTitle
  };
}
__name(resolvedTrackMetadata, "resolvedTrackMetadata");
function trackNeedsHydration(track) {
  const resolved = resolvedTrackMetadata(track);
  return !resolved.title || !resolved.artist || !normalizedText(track?.thumbnail_url);
}
__name(trackNeedsHydration, "trackNeedsHydration");
function sanitizeMetadataRow(row) {
  if (!row || typeof row !== "object") return row;
  const resolved = resolvedTrackMetadata(row);
  const hasSpotifyId = Object.prototype.hasOwnProperty.call(row, "spotify_id");
  const hasDisplayTitle = Object.prototype.hasOwnProperty.call(row, "display_title");
  return {
    ...row,
    ...resolved.spotifyId || hasSpotifyId ? { spotify_id: resolved.spotifyId || null } : {},
    title: resolved.title,
    artist: resolved.artist,
    ...resolved.displayTitle || hasDisplayTitle ? { display_title: resolved.displayTitle || null } : {}
  };
}
__name(sanitizeMetadataRow, "sanitizeMetadataRow");

// src/stationhead-queue-normalize.js
function stationheadQueueText(value, maximum = null) {
  if (value === void 0 || value === null) return null;
  const parsed = String(value).trim();
  if (!parsed) return null;
  return maximum == null ? parsed : parsed.slice(0, maximum);
}
__name(stationheadQueueText, "stationheadQueueText");
function stationheadQueueBoolean(value) {
  if (value === void 0 || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return Number.isFinite(value) ? value === 0 ? 0 : 1 : null;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return 1;
  if (["false", "0", "no", "off", ""].includes(normalized)) return 0;
  return null;
}
__name(stationheadQueueBoolean, "stationheadQueueBoolean");
function normalizeStationheadQueueTrack(item, position, { includeAppleMusic = false } = {}) {
  const track = item?.track || item || {};
  const artist = track?.artist || track?.artists?.[0] || {};
  const album = track?.album || {};
  const directTitle = stationheadQueueText(track?.title ?? track?.name, 500);
  const displayTitle = stationheadQueueText(track?.display_title ?? track?.displayTitle, 500);
  const display = trackDisplayTitleParts(displayTitle, directTitle);
  return {
    position,
    queue_track_id: finiteNumber(item?.id),
    stationhead_track_id: finiteNumber(track?.id),
    spotify_id: stationheadQueueText(track?.spotify_id),
    ...includeAppleMusic ? { apple_music_id: stationheadQueueText(track?.apple_music_id) } : {},
    deezer_id: stationheadQueueText(track?.deezer_id),
    isrc: stationheadQueueText(track?.isrc),
    duration_ms: finiteNumber(track?.duration),
    preview_url: stationheadQueueText(track?.preview),
    bite_count: finiteNumber(
      track?.bite_count ?? track?.biteCount ?? track?.likes ?? track?.like_count
    ),
    title: directTitle || display.title,
    artist: stationheadQueueText(
      typeof artist === "string" ? artist : artist?.name ?? track?.artist_name,
      500
    ) || display.artist,
    album_name: stationheadQueueText(album?.name ?? track?.album_name, 500),
    thumbnail_url: stationheadQueueText(
      track?.thumbnail_url ?? track?.image_url ?? track?.artwork_url ?? track?.album_art_url ?? album?.thumbnail_url ?? album?.image_url ?? album?.artwork_url ?? album?.images?.[0]?.url ?? item?.thumbnail_url ?? item?.image_url ?? item?.artwork_url ?? item?.album_art_url,
      2048
    ),
    ...displayTitle ? { display_title: displayTitle } : {}
  };
}
__name(normalizeStationheadQueueTrack, "normalizeStationheadQueueTrack");
function normalizeStationheadQueue(queue, stationId, observedAt, { includeAppleMusic = false, includeCurrent = false } = {}) {
  if (!queue) return null;
  const items = Array.isArray(queue?.queue_tracks) ? queue.queue_tracks : Array.isArray(queue?.tracks) ? queue.tracks : [];
  const tracks = items.map((item, position) => normalizeStationheadQueueTrack(
    item,
    position,
    { includeAppleMusic }
  ));
  const startTime = finiteNumber(queue?.start_time);
  const normalized = {
    station_id: finiteNumber(queue?.station_id ?? stationId),
    queue_id: finiteNumber(queue?.id ?? queue?.queue_id),
    start_time: startTime,
    is_paused: queue?.is_paused ?? null,
    tracks
  };
  if (!includeCurrent) return normalized;
  let currentTrack = null;
  if (startTime != null && tracks.length && Number.isFinite(Number(observedAt))) {
    let elapsed = Math.max(0, Number(observedAt) - startTime);
    for (const track of tracks) {
      const duration = finiteNumber(track.duration_ms);
      if (!duration || elapsed < duration) {
        currentTrack = track;
        break;
      }
      elapsed -= duration;
    }
    if (!currentTrack) currentTrack = tracks.at(-1);
  }
  return {
    ...normalized,
    current_track_id: currentTrack?.stationhead_track_id ?? null,
    current_spotify_id: currentTrack?.spotify_id ?? null
  };
}
__name(normalizeStationheadQueue, "normalizeStationheadQueue");
function stationheadQueueStructuralPayload(queue, { includeLikeCounts = false } = {}) {
  if (!queue) return null;
  return {
    station_id: finiteNumber(queue.station_id),
    queue_id: finiteNumber(queue.queue_id),
    start_time: finiteNumber(queue.start_time),
    is_paused: stationheadQueueBoolean(queue.is_paused),
    tracks: (Array.isArray(queue.tracks) ? queue.tracks : []).map((track) => ({
      position: finiteNumber(track.position),
      queue_track_id: finiteNumber(track.queue_track_id),
      stationhead_track_id: finiteNumber(track.stationhead_track_id),
      spotify_id: stationheadQueueText(track.spotify_id),
      deezer_id: stationheadQueueText(track.deezer_id),
      isrc: stationheadQueueText(track.isrc),
      duration_ms: finiteNumber(track.duration_ms),
      preview_url: stationheadQueueText(track.preview_url),
      ...includeLikeCounts ? { bite_count: finiteNumber(track.bite_count) } : {}
    }))
  };
}
__name(stationheadQueueStructuralPayload, "stationheadQueueStructuralPayload");

// src/collector-payload.js
var COMPACT_QUEUE_MARKER = /* @__PURE__ */ Symbol("compact-queue");
var QUEUE_STRUCTURAL_PAYLOAD = /* @__PURE__ */ Symbol.for("stationhead.queue.structural-payload");
var QUEUE_LIKE_ANALYSIS = /* @__PURE__ */ Symbol.for("stationhead.queue.like-analysis");
function validateChannelPayload(channel, expectedAlias) {
  if (!channel || typeof channel !== "object" || Array.isArray(channel)) {
    throw new Error("Stationhead channel response shape changed: root payload is not an object");
  }
  const channelId = firstDefined(channel.id, channel.channel_id);
  const channelAlias = String(channel.alias || channel.channel_alias || "").trim();
  if (channelId === void 0 || channelId === null) {
    throw new Error("Stationhead channel response shape changed: channel id is missing");
  }
  if (!channelAlias) {
    throw new Error("Stationhead channel response shape changed: channel alias is missing");
  }
  if (expectedAlias && channelAlias.toLowerCase() !== String(expectedAlias).trim().toLowerCase()) {
    throw new Error(`Stationhead channel response shape changed: expected alias=${expectedAlias}, received alias=${channelAlias}`);
  }
  if (!("current_station" in channel) && !("current_station_id" in channel)) {
    throw new Error("Stationhead channel response shape changed: current_station fields are missing");
  }
  return channel;
}
__name(validateChannelPayload, "validateChannelPayload");
function extractIds(channel, state) {
  const station = channel?.current_station || null;
  state.channelId = firstDefined(channel?.id, state.channelId);
  state.stationId = firstDefined(channel?.current_station_id, station?.id, state.stationId);
}
__name(extractIds, "extractIds");
function normalizeSnapshot(channel, state, config) {
  const station = channel?.current_station || {};
  const party = station?.streaming_party || channel?.streaming_party || {};
  const host = station?.broadcast?.broadcasters?.find((item) => item?.is_host) || station?.broadcast?.broadcasters?.[0] || null;
  const owner = station?.owner || channel?.owner || channel?.account || channel?.creator || {};
  const images = channel?.images || {};
  return {
    channel_id: firstDefined(channel?.id, state.channelId),
    channel_alias: channel?.alias || config.channelAlias,
    channel_name: channel?.channel_name ?? null,
    station_id: firstDefined(channel?.current_station_id, station?.id, state.stationId),
    is_launched: station?.is_launched ?? null,
    is_broadcasting: station?.is_broadcasting ?? null,
    chat_status: station?.chat_status ?? null,
    listener_count: firstDefined(station?.listener_count, channel?.listener_count),
    online_member_count: channel?.online_member_count ?? null,
    total_member_count: channel?.total_member_count ?? null,
    guest_count: firstDefined(station?.guest_count, channel?.guest_count),
    total_listens: station?.total_listens ?? null,
    stream_goal: party?.stream_goal ?? null,
    current_stream_count: party?.current_stream_count ?? null,
    host_account_id: firstDefined(host?.account_id, host?.account?.id),
    host_handle: host?.account?.handle ?? null,
    broadcast_start_time: station?.broadcast?.start_time ?? null,
    presentation: {
      description: boundedText(channel?.description ?? channel?.channel_description, 2e3),
      artist_name: boundedText(channel?.artist_name, 500),
      accent_color: boundedText(channel?.accent_color, 100),
      images: {
        medium: {
          url: boundedText(
            images?.medium?.url ?? channel?.image_url ?? channel?.channel_image_url ?? channel?.avatar_url,
            2048
          )
        },
        logo: { medium: { url: boundedText(images?.logo?.medium?.url, 2048) } }
      },
      current_station: {
        status: boundedText(station?.status, 2e3),
        streaming_party: {
          stream_goal: party?.stream_goal ?? null,
          current_stream_count: party?.current_stream_count ?? null
        },
        owner: {
          thumbnail: { url: boundedText(owner?.thumbnail?.url, 2048) },
          medium: { url: boundedText(owner?.medium?.url, 2048) }
        }
      }
    }
  };
}
__name(normalizeSnapshot, "normalizeSnapshot");
function normalizedText2(value) {
  return value === void 0 || value === null ? null : String(value);
}
__name(normalizedText2, "normalizedText");
function likeTrackKey(isrcValue, spotifyIdValue) {
  const isrc = normalizedText2(isrcValue)?.trim().toUpperCase();
  if (isrc) return `isrc:${isrc}`;
  const spotifyId = normalizedText2(spotifyIdValue)?.trim();
  return spotifyId ? `spotify:${spotifyId}` : null;
}
__name(likeTrackKey, "likeTrackKey");
function extractQueue(channel, stationId) {
  const station = channel?.current_station || {};
  const queue = station?.queue || channel?.queue || null;
  const compactQueue = normalizeStationheadQueue(
    queue,
    firstDefined(queue?.station_id, station?.id, stationId),
    null
  );
  if (!compactQueue) return null;
  const likeValues = /* @__PURE__ */ new Map();
  let identifiableLikes = 0;
  let completeLikes = true;
  for (const track of compactQueue.tracks) {
    const trackKey = likeTrackKey(track?.isrc, track?.spotify_id);
    if (!trackKey) continue;
    identifiableLikes += 1;
    const likeCount = finiteNumber(track?.bite_count);
    if (likeCount == null) completeLikes = false;
    else likeValues.set(trackKey, likeCount);
  }
  const likePayload = [...likeValues.entries()].map(([trackKey, likeCount]) => ({ track_key: trackKey, like_count: likeCount })).sort((left, right) => left.track_key.localeCompare(right.track_key));
  const likeAnalysis = {
    complete: identifiableLikes === 0 || completeLikes,
    payload: likePayload
  };
  Object.defineProperties(compactQueue, {
    [COMPACT_QUEUE_MARKER]: { value: true },
    [QUEUE_STRUCTURAL_PAYLOAD]: { value: stationheadQueueStructuralPayload(compactQueue) }
  });
  Object.defineProperty(compactQueue.tracks, QUEUE_LIKE_ANALYSIS, { value: likeAnalysis });
  return compactQueue;
}
__name(extractQueue, "extractQueue");

// src/stationhead-collector-core.js
function text2(value, maximum = 128) {
  const parsed = String(value ?? "").trim().toLowerCase();
  return parsed ? parsed.slice(0, maximum) : null;
}
__name(text2, "text");
function robustHostIdentity(channel) {
  const station = channel?.current_station || {};
  const broadcastHosts = Array.isArray(station?.broadcast?.broadcasters) ? station.broadcast.broadcasters.filter((value) => value && typeof value === "object" && !Array.isArray(value) && value.is_host !== false) : [];
  const sources = [
    station.host,
    channel?.host,
    station.current_host,
    channel?.current_host,
    station.broadcaster,
    station.dj,
    station.account,
    station.host_account,
    station.owner,
    channel?.owner,
    ...broadcastHosts
  ].filter((value) => value && typeof value === "object" && !Array.isArray(value));
  const identities = sources.flatMap((value) => {
    const account = value.account;
    return account && typeof account === "object" && !Array.isArray(account) ? [account, value] : [value];
  });
  const accountId = identities.flatMap((value) => [value?.account_id, value?.id]).map(finiteNumber).find((value) => value != null) ?? null;
  const handle = identities.flatMap((value) => [value?.handle, value?.username]).map((value) => text2(value)).find(Boolean) || text2(station?.host_handle) || text2(station?.host_username) || text2(channel?.host_handle);
  return { accountId, handle };
}
__name(robustHostIdentity, "robustHostIdentity");
async function fetchStationheadChannelResponse(state, config, fetchImpl = fetch) {
  const alias = String(config?.channelAlias || "").trim();
  if (!alias) throw new Error("Stationhead channel alias is missing");
  const response = await fetchImpl(
    `${API_BASE}/channels/alias/${encodeURIComponent(alias)}`,
    {
      headers: shHeaders(state, config),
      signal: AbortSignal.timeout(Math.max(1e3, Number(config?.requestTimeoutMs) || 15e3))
    }
  );
  const refreshedAuthToken = normalizeBearer(response.headers.get("authorization"));
  return {
    response,
    refreshedAuthToken,
    tokenExpiresAt: refreshedAuthToken ? jwtExpiryMs(refreshedAuthToken) : null
  };
}
__name(fetchStationheadChannelResponse, "fetchStationheadChannelResponse");
function prepareStationheadSnapshot(channel, expectedAlias, previousState = {}) {
  validateChannelPayload(channel, expectedAlias);
  const state = {
    channelId: previousState?.channelId ?? null,
    stationId: previousState?.stationId ?? null
  };
  extractIds(channel, state);
  const snapshot = normalizeSnapshot(channel, state, { channelAlias: expectedAlias });
  const host = robustHostIdentity(channel);
  if (host.accountId != null) snapshot.host_account_id = host.accountId;
  if (host.handle) snapshot.host_handle = host.handle;
  return { state, snapshot };
}
__name(prepareStationheadSnapshot, "prepareStationheadSnapshot");
function compactStationheadSnapshot(channel, expectedAlias) {
  const { snapshot } = prepareStationheadSnapshot(channel, expectedAlias);
  return {
    channel_id: finiteNumber(snapshot.channel_id),
    station_id: finiteNumber(snapshot.station_id),
    is_broadcasting: booleanCode(snapshot.is_broadcasting),
    listener_count: finiteNumber(snapshot.listener_count),
    online_member_count: finiteNumber(snapshot.online_member_count),
    total_member_count: finiteNumber(snapshot.total_member_count),
    guest_count: finiteNumber(snapshot.guest_count),
    reported_total_listens: finiteNumber(snapshot.total_listens),
    stream_goal: finiteNumber(snapshot.stream_goal),
    reported_current_stream_count: finiteNumber(snapshot.current_stream_count),
    host_account_id: finiteNumber(snapshot.host_account_id),
    host_handle: text2(snapshot.host_handle)
  };
}
__name(compactStationheadSnapshot, "compactStationheadSnapshot");

// src/ohisama-collector-shared.js
var OHISAMA_COLLECTOR_CRON = OHISAMA_CRON;
function fiveMinuteBucket(timestamp) {
  const bucket = stationheadFiveMinuteBucket(timestamp);
  if (bucket == null || Number(timestamp) < 0) throw new Error("invalid observation timestamp");
  return bucket;
}
__name(fiveMinuteBucket, "fiveMinuteBucket");
function normalizeOhisamaSnapshot(channel, expectedAlias = "ohisama") {
  return compactStationheadSnapshot(channel, expectedAlias);
}
__name(normalizeOhisamaSnapshot, "normalizeOhisamaSnapshot");
function registerOhisamaFollowerTarget(env, snapshot, observedAt) {
  return registerStationheadFollowerTarget(
    env,
    snapshot,
    observedAt,
    STATIONHEAD_FOLLOWER_SOURCE.ohisama
  );
}
__name(registerOhisamaFollowerTarget, "registerOhisamaFollowerTarget");

// src/collector-do-hot-state.js
var HOT_STATE_PREFIX = "collector:hot:";
var COLLECTOR_DO_HOT_STATE = Object.freeze({
  prefix: HOT_STATE_PREFIX,
  auth_key: "auth:stationhead"
});

// src/auth-state.js
var AUTH_CONTROL_SCHEMA_SQL = `CREATE TABLE IF NOT EXISTS sh_worker_auth_control (
  id TEXT PRIMARY KEY,
  last_attempt_at INTEGER,
  last_success_at INTEGER,
  last_error TEXT,
  lock_until INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
)`;

// src/stationhead-auth-control.js
async function claimStationheadAuthRefresh(db, {
  stateId = "stationhead",
  now = Date.now(),
  lockMs = 6e4,
  cooldownMs = 0
} = {}) {
  if (typeof db?.prepare !== "function") throw new Error("Stationhead auth database is unavailable");
  const cooldown = Math.max(0, Math.trunc(Number(cooldownMs) || 0));
  const condition = cooldown > 0 ? " AND COALESCE(last_attempt_at,0)<=?" : "";
  const statement = db.prepare(`UPDATE sh_worker_auth_control
    SET lock_until=?,last_attempt_at=?,updated_at=?
    WHERE id=? AND COALESCE(lock_until,0)<?${condition}`);
  const args = [now + lockMs, now, now, stateId, now];
  if (cooldown > 0) args.push(now - cooldown);
  const result = await statement.bind(...args).run();
  return Number(result?.meta?.changes || 0) > 0;
}
__name(claimStationheadAuthRefresh, "claimStationheadAuthRefresh");
async function finishStationheadAuthRefresh(db, {
  stateId = "stationhead",
  now = Date.now(),
  error = null
} = {}) {
  await db.prepare(`UPDATE sh_worker_auth_control SET
      last_success_at=CASE WHEN ? IS NULL THEN ? ELSE last_success_at END,
      last_error=?,lock_until=0,updated_at=? WHERE id=?`).bind(error, now, error, now, stateId).run();
}
__name(finishStationheadAuthRefresh, "finishStationheadAuthRefresh");

// src/ohisama-auth-refresh-guard.js
var AUTH_STATE_ID = "stationhead";
var DEFAULT_AUTH_LOCK_MS = 6e4;
var DEFAULT_AUTH_COOLDOWN_MS = 5 * 6e4;
var AUTH_WAIT_ATTEMPTS = 8;
var AUTH_WAIT_INTERVAL_MS = 250;
var authControlSchemaReady = false;
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
__name(sleep, "sleep");
async function ensureAuthControlSchema(env) {
  if (authControlSchemaReady) return;
  if (typeof env?.OHISAMA_DB?.prepare !== "function") {
    throw new Error("OHISAMA_DB binding is unavailable for auth refresh guard");
  }
  await env.OHISAMA_DB.prepare(AUTH_CONTROL_SCHEMA_SQL).run();
  authControlSchemaReady = true;
}
__name(ensureAuthControlSchema, "ensureAuthControlSchema");
async function ensureAuthControlRow(env, now) {
  await ensureAuthControlSchema(env);
  await env.OHISAMA_DB.prepare(`INSERT OR IGNORE INTO sh_worker_auth_control(id,updated_at)
      VALUES(?,?)`).bind(AUTH_STATE_ID, now).run();
}
__name(ensureAuthControlRow, "ensureAuthControlRow");
async function claimAuthRefresh(env, now) {
  const lockMs = positiveInteger(env?.AUTH_LOCK_MS, DEFAULT_AUTH_LOCK_MS);
  const cooldownMs = positiveInteger(env?.AUTH_REFRESH_COOLDOWN_MS, DEFAULT_AUTH_COOLDOWN_MS);
  await ensureAuthControlRow(env, now);
  return claimStationheadAuthRefresh(env.OHISAMA_DB, { stateId: AUTH_STATE_ID, now, lockMs, cooldownMs });
}
__name(claimAuthRefresh, "claimAuthRefresh");
async function finishAuthRefresh(env, error, now) {
  await finishStationheadAuthRefresh(env.OHISAMA_DB, { stateId: AUTH_STATE_ID, now, error });
}
__name(finishAuthRefresh, "finishAuthRefresh");
async function waitForPeerRefresh(readState, previousToken, dependencies = {}) {
  if (typeof readState !== "function") return null;
  const sleepFn = dependencies.sleep || sleep;
  for (let attempt = 0; attempt < AUTH_WAIT_ATTEMPTS; attempt += 1) {
    await sleepFn(AUTH_WAIT_INTERVAL_MS);
    const state = await readState();
    if (state?.authToken && state?.deviceUid && state.authToken !== previousToken) return state;
  }
  return null;
}
__name(waitForPeerRefresh, "waitForPeerRefresh");
async function guardedOhisamaAuthRefresh(env, dependencies = {}, refresh, readState, previousToken = "") {
  if (typeof refresh !== "function") throw new Error("Ohisama auth refresh callback is missing");
  const nowFn = dependencies.now || Date.now;
  const now = Number(nowFn()) || Date.now();
  if (!await claimAuthRefresh(env, now)) {
    const peerState = await waitForPeerRefresh(readState, previousToken, dependencies);
    if (peerState) return peerState;
    throw new Error("Ohisama Stationhead auth refresh deferred to protect Buddies collection");
  }
  try {
    const state = await refresh();
    const finishedAt = Number(nowFn()) || Date.now();
    await finishAuthRefresh(env, null, finishedAt);
    return state;
  } catch (error) {
    const failedAt = Number(nowFn()) || Date.now();
    const message = String(error?.message || error).slice(0, 800);
    await finishAuthRefresh(env, message, failedAt).catch(() => {
    });
    throw error;
  }
}
__name(guardedOhisamaAuthRefresh, "guardedOhisamaAuthRefresh");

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

// src/stationhead-collector-state-d1.js
var STATE_ID = "stationhead";
async function readStationheadCollectorD1State(db, stateId = STATE_ID) {
  if (typeof db?.prepare !== "function") throw new Error("Stationhead collector D1 binding is missing");
  return db.prepare(`SELECT
      auth_token,device_uid,token_expires_at,last_run_at,last_success_at,last_error,
      last_channel_id,last_station_id,updated_at
    FROM sh_worker_collector_state WHERE id=? LIMIT 1`).bind(stateId).first();
}
__name(readStationheadCollectorD1State, "readStationheadCollectorD1State");
function stationheadCollectorCheckpointStatement(db, state, now, stateId = STATE_ID) {
  if (typeof db?.prepare !== "function") throw new Error("Stationhead collector D1 binding is missing");
  return db.prepare(`INSERT INTO sh_worker_collector_state(
      id,auth_token,device_uid,token_expires_at,last_run_at,last_success_at,last_error,
      last_channel_id,last_station_id,updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      auth_token=excluded.auth_token,
      device_uid=excluded.device_uid,
      token_expires_at=excluded.token_expires_at,
      last_run_at=excluded.last_run_at,
      last_success_at=excluded.last_success_at,
      last_error=excluded.last_error,
      last_channel_id=excluded.last_channel_id,
      last_station_id=excluded.last_station_id,
      updated_at=excluded.updated_at`).bind(
    stateId,
    state.authToken || null,
    state.deviceUid || null,
    state.tokenExpiresAt || null,
    state.lastRunAt || null,
    state.lastSuccessAt || null,
    null,
    state.lastChannelId || null,
    state.lastStationId || null,
    now
  );
}
__name(stationheadCollectorCheckpointStatement, "stationheadCollectorCheckpointStatement");
async function recordStationheadCollectorD1Failure(db, observedAt, detail, stateId = STATE_ID) {
  if (typeof db?.prepare !== "function") throw new Error("Stationhead collector D1 binding is missing");
  await db.prepare(`INSERT INTO sh_worker_collector_state(
      id,last_run_at,last_error,updated_at
    ) VALUES(?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      last_run_at=excluded.last_run_at,
      last_error=excluded.last_error,
      updated_at=excluded.updated_at`).bind(stateId, observedAt, detail, observedAt).run();
}
__name(recordStationheadCollectorD1Failure, "recordStationheadCollectorD1Failure");

// ../packages/sh-shared/stationhead-operational-state.mjs
var STATIONHEAD_OPERATIONAL_SCHEMA_VERSION = 1;
function finite2(value) {
  if (value === void 0 || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
__name(finite2, "finite");
function text3(value, maximum = 800) {
  const parsed = String(value ?? "").trim();
  return parsed ? parsed.slice(0, maximum) : null;
}
__name(text3, "text");
function sourceValue(value) {
  return normalizeStationheadSource(value) || text3(value, 64) || "stationhead";
}
__name(sourceValue, "sourceValue");
function stationheadOperationalError(error, {
  source = "stationhead",
  code = null,
  stage = "unknown",
  at = Date.now(),
  retryable = null
} = {}) {
  if (!error) return null;
  const object = typeof error === "object" ? error : { message: error };
  return {
    schema_version: STATIONHEAD_OPERATIONAL_SCHEMA_VERSION,
    source: sourceValue(object.source ?? source),
    code: text3(object.code, 120) || text3(code, 120) || "UNKNOWN_ERROR",
    stage: text3(object.stage, 120) || text3(stage, 120) || "unknown",
    message: text3(object.message ?? object.detail ?? error),
    at: finite2(object.at) ?? finite2(at),
    retryable: typeof object.retryable === "boolean" ? object.retryable : typeof retryable === "boolean" ? retryable : null
  };
}
__name(stationheadOperationalError, "stationheadOperationalError");
function stationheadCheckpoint({
  source = "stationhead",
  kind = "collector",
  at = null,
  status = "unknown",
  cursor = null,
  revision = null
} = {}) {
  return {
    schema_version: STATIONHEAD_OPERATIONAL_SCHEMA_VERSION,
    source: sourceValue(source),
    kind: text3(kind, 120) || "collector",
    at: finite2(at),
    status: text3(status, 64) || "unknown",
    cursor: cursor == null ? null : text3(cursor, 500),
    revision: revision == null ? null : text3(revision, 500)
  };
}
__name(stationheadCheckpoint, "stationheadCheckpoint");
function stationheadOperationalHealth({
  source = "stationhead",
  component = "collector",
  ok = true,
  observedAt = Date.now(),
  lastRunAt = null,
  lastSuccessAt = null,
  checkpoint = null,
  error = null
} = {}) {
  const normalizedSource = sourceValue(source);
  const normalizedError = stationheadOperationalError(error, {
    source: normalizedSource,
    at: observedAt
  });
  const normalizedCheckpoint = checkpoint?.schema_version ? checkpoint : stationheadCheckpoint({
    source: normalizedSource,
    kind: checkpoint?.kind || component,
    at: checkpoint?.at ?? lastRunAt ?? observedAt,
    status: checkpoint?.status || (normalizedError ? "error" : ok ? "ok" : "degraded"),
    cursor: checkpoint?.cursor,
    revision: checkpoint?.revision
  });
  return {
    schema_version: STATIONHEAD_OPERATIONAL_SCHEMA_VERSION,
    source: normalizedSource,
    component: text3(component, 120) || "collector",
    status: normalizedError ? ok ? "degraded" : "error" : ok ? "ok" : "degraded",
    observed_at: finite2(observedAt),
    last_run_at: finite2(lastRunAt),
    last_success_at: finite2(lastSuccessAt),
    checkpoint: normalizedCheckpoint,
    error: normalizedError
  };
}
__name(stationheadOperationalHealth, "stationheadOperationalHealth");

// src/ohisama-collector.js
var STATE_ID2 = "stationhead";
var DEFAULT_AUTH_HANDLE = "ilys";
var DEFAULT_REQUEST_TIMEOUT_MS = 8e3;
var DEFAULT_REFRESH_BEFORE_MS = 60 * 6e4;
var DEFAULT_D1_STATE_CHECKPOINT_MS = 60 * 6e4;
var OHISAMA_AUTH_HOT_STATE_KEY = requireStationheadSourceProfile("ohisama").collectorStateHotKey;
function positiveNumber2(value, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.trunc(parsed), maximum);
}
__name(positiveNumber2, "positiveNumber");
function finite3(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
__name(finite3, "finite");
function normalizeState(value = {}, env = {}) {
  const authToken = normalizeBearer(
    value.authToken || value.auth_token || env.STATIONHEAD_AUTH_TOKEN || env.SH_AUTH_TOKEN
  );
  const deviceUid = String(
    value.deviceUid || value.device_uid || env.STATIONHEAD_DEVICE_UID || env.SH_DEVICE_UID || ""
  ).trim();
  return {
    authToken,
    deviceUid,
    tokenExpiresAt: finite3(value.tokenExpiresAt ?? value.token_expires_at) || jwtExpiryMs(authToken),
    lastRunAt: finite3(value.lastRunAt ?? value.last_run_at),
    lastSuccessAt: finite3(value.lastSuccessAt ?? value.last_success_at),
    lastError: String(value.lastError ?? value.last_error ?? "").trim() || null,
    lastChannelId: finite3(value.lastChannelId ?? value.last_channel_id),
    lastStationId: finite3(value.lastStationId ?? value.last_station_id),
    d1CheckpointAt: finite3(value.d1CheckpointAt ?? value.d1_checkpoint_at ?? value.updated_at)
  };
}
__name(normalizeState, "normalizeState");
async function readHotState(env) {
  const bucket = env?.PAGES_RESPONSE_R2;
  if (typeof bucket?.get !== "function") return null;
  try {
    const object = await bucket.get(OHISAMA_AUTH_HOT_STATE_KEY);
    if (!object) return null;
    const value = typeof object.json === "function" ? await object.json() : JSON.parse(await object.text());
    if (!value || Number(value.version) !== 1) return null;
    return normalizeState(value, env);
  } catch {
    return null;
  }
}
__name(readHotState, "readHotState");
async function writeHotState(env, state, now = Date.now()) {
  const bucket = env?.PAGES_RESPONSE_R2;
  if (typeof bucket?.put !== "function") return false;
  try {
    const body = {
      version: 1,
      authToken: state.authToken || null,
      deviceUid: state.deviceUid || null,
      tokenExpiresAt: state.tokenExpiresAt || null,
      lastRunAt: state.lastRunAt || null,
      lastSuccessAt: state.lastSuccessAt || null,
      lastError: state.lastError || null,
      lastChannelId: state.lastChannelId || null,
      lastStationId: state.lastStationId || null,
      d1CheckpointAt: state.d1CheckpointAt || null,
      checkpoint: stationheadCheckpoint({
        source: "ohisama",
        kind: "collector-state",
        at: state.d1CheckpointAt || state.lastRunAt || now,
        status: state.lastError ? "error" : state.lastSuccessAt ? "ok" : "unknown"
      }),
      updatedAt: now
    };
    await bucket.put(OHISAMA_AUTH_HOT_STATE_KEY, JSON.stringify(body), {
      httpMetadata: { contentType: "application/json; charset=utf-8" },
      customMetadata: { version: "1", updated_at: String(now) }
    });
    return true;
  } catch {
    return false;
  }
}
__name(writeHotState, "writeHotState");
async function readD1State(env) {
  const row = await readStationheadCollectorD1State(env.OHISAMA_DB, STATE_ID2);
  return normalizeState(row || {}, env);
}
__name(readD1State, "readD1State");
function collectorStateStatement(env, state, now) {
  return stationheadCollectorCheckpointStatement(env.OHISAMA_DB, state, now, STATE_ID2);
}
__name(collectorStateStatement, "collectorStateStatement");
async function writeD1State(env, state, now = Date.now()) {
  await collectorStateStatement(env, state, now).run();
  return { ...state, d1CheckpointAt: now };
}
__name(writeD1State, "writeD1State");
async function readAuthState(env) {
  const hot = await readHotState(env);
  if (hot?.authToken && hot?.deviceUid) return hot;
  const state = await readD1State(env);
  await writeHotState(env, state).catch(() => false);
  return state;
}
__name(readAuthState, "readAuthState");
async function persistAuthState(env, state, now = Date.now(), { forceD1 = false } = {}) {
  const hotWritten = await writeHotState(env, state, now);
  if (forceD1 || !hotWritten) return writeD1State(env, state, now);
  return state;
}
__name(persistAuthState, "persistAuthState");
async function acquireGuestSession(env, fetchImpl = fetch) {
  const now = Date.now();
  const authHandle = String(env.STATIONHEAD_AUTH_HANDLE || DEFAULT_AUTH_HANDLE).trim().toLowerCase() || DEFAULT_AUTH_HANDLE;
  const session = await acquireStationheadGuestSession({
    appVersion: env.STATIONHEAD_APP_VERSION || env.SH_APP_VERSION || "1.0.0",
    requestTimeoutMs: positiveNumber2(env.REQUEST_TIMEOUT_MS, DEFAULT_REQUEST_TIMEOUT_MS, 3e4),
    verifyHandle: authHandle
  }, fetchImpl);
  const state = normalizeState({
    ...session,
    d1CheckpointAt: now
  }, env);
  return persistAuthState(env, state, now, { forceD1: true });
}
__name(acquireGuestSession, "acquireGuestSession");
async function refreshGuestSession(env, dependencies = {}, previousToken = "") {
  const fetchImpl = dependencies.fetch || fetch;
  return guardedOhisamaAuthRefresh(
    env,
    dependencies,
    () => acquireGuestSession(env, fetchImpl),
    () => readAuthState(env),
    previousToken
  );
}
__name(refreshGuestSession, "refreshGuestSession");
async function ensureSession(env, dependencies = {}) {
  const now = Number((dependencies.now || Date.now)());
  const refreshBeforeMs = positiveNumber2(
    env.AUTH_REFRESH_BEFORE_MS,
    DEFAULT_REFRESH_BEFORE_MS,
    24 * 60 * 6e4
  );
  const state = await readAuthState(env);
  const usable = Boolean(state.authToken && state.deviceUid) && (!state.tokenExpiresAt || state.tokenExpiresAt - now > refreshBeforeMs);
  if (usable) return state;
  return refreshGuestSession(env, dependencies, state.authToken || "");
}
__name(ensureSession, "ensureSession");
async function requestChannel(env, dependencies = {}) {
  const fetchImpl = dependencies.fetch || fetch;
  const timeoutMs = positiveNumber2(env.REQUEST_TIMEOUT_MS, DEFAULT_REQUEST_TIMEOUT_MS, 3e4);
  const alias = String(env.CHANNEL_ALIAS || "ohisama").trim() || "ohisama";
  let state = await ensureSession(env, dependencies);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const request = await fetchStationheadChannelResponse(
      state,
      {
        channelAlias: alias,
        appVersion: env.STATIONHEAD_APP_VERSION || env.SH_APP_VERSION || "1.0.0",
        requestTimeoutMs: timeoutMs
      },
      fetchImpl
    );
    const { response } = request;
    if ((response.status === 401 || response.status === 403) && attempt === 0) {
      state = await refreshGuestSession(env, dependencies, state.authToken || "");
      continue;
    }
    if (!response.ok) throw new Error(`Stationhead API ${response.status}: channel`);
    const refreshed = request.refreshedAuthToken;
    if (refreshed && refreshed !== state.authToken) {
      state = normalizeState({
        ...state,
        authToken: refreshed,
        tokenExpiresAt: jwtExpiryMs(refreshed)
      }, env);
      state = await persistAuthState(env, state);
    }
    const payload = await response.json();
    return { payload, state, alias };
  }
  throw new Error("Stationhead channel request failed after auth refresh");
}
__name(requestChannel, "requestChannel");
function snapshotStatement(env, snapshot, observedAt) {
  const minuteAt = fiveMinuteBucket(observedAt);
  const statement = env.OHISAMA_DB.prepare(`INSERT INTO sh_minute_facts(
      channel_id,minute_at,observed_at,station_id,is_broadcasting,listener_count,
      online_member_count,total_member_count,guest_count,reported_total_listens,
      stream_goal,reported_current_stream_count
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(channel_id,minute_at) DO UPDATE SET
      observed_at=excluded.observed_at,
      station_id=excluded.station_id,
      is_broadcasting=excluded.is_broadcasting,
      listener_count=excluded.listener_count,
      online_member_count=excluded.online_member_count,
      total_member_count=excluded.total_member_count,
      guest_count=excluded.guest_count,
      reported_total_listens=excluded.reported_total_listens,
      stream_goal=excluded.stream_goal,
      reported_current_stream_count=excluded.reported_current_stream_count
    WHERE excluded.observed_at >= sh_minute_facts.observed_at
      AND (excluded.station_id IS NOT sh_minute_facts.station_id
       OR excluded.is_broadcasting IS NOT sh_minute_facts.is_broadcasting
       OR excluded.listener_count IS NOT sh_minute_facts.listener_count
       OR excluded.online_member_count IS NOT sh_minute_facts.online_member_count
       OR excluded.total_member_count IS NOT sh_minute_facts.total_member_count
       OR excluded.guest_count IS NOT sh_minute_facts.guest_count
       OR excluded.reported_total_listens IS NOT sh_minute_facts.reported_total_listens
       OR excluded.stream_goal IS NOT sh_minute_facts.stream_goal
       OR excluded.reported_current_stream_count IS NOT sh_minute_facts.reported_current_stream_count)`).bind(
    snapshot.channel_id,
    minuteAt,
    observedAt,
    snapshot.station_id,
    snapshot.is_broadcasting,
    snapshot.listener_count,
    snapshot.online_member_count,
    snapshot.total_member_count,
    snapshot.guest_count,
    snapshot.reported_total_listens,
    snapshot.stream_goal,
    snapshot.reported_current_stream_count
  );
  return { minuteAt, statement };
}
__name(snapshotStatement, "snapshotStatement");
async function persistSnapshot(env, snapshot, state, observedAt) {
  const { minuteAt, statement: fact } = snapshotStatement(env, snapshot, observedAt);
  const checkpointMs = positiveNumber2(
    env.OHISAMA_D1_STATE_CHECKPOINT_MS,
    DEFAULT_D1_STATE_CHECKPOINT_MS,
    24 * 60 * 6e4
  );
  const checkpointDue = !state.d1CheckpointAt || observedAt - state.d1CheckpointAt >= checkpointMs;
  let nextState = normalizeState({
    ...state,
    lastRunAt: observedAt,
    lastSuccessAt: observedAt,
    lastError: null,
    lastChannelId: snapshot.channel_id,
    lastStationId: snapshot.station_id,
    d1CheckpointAt: checkpointDue ? observedAt : state.d1CheckpointAt
  }, env);
  if (checkpointDue && typeof env.OHISAMA_DB.batch === "function") {
    await env.OHISAMA_DB.batch([fact, collectorStateStatement(env, nextState, observedAt)]);
  } else {
    await fact.run();
    if (checkpointDue) await collectorStateStatement(env, nextState, observedAt).run();
  }
  const hotWritten = await writeHotState(env, nextState, observedAt);
  if (!hotWritten && !checkpointDue) {
    nextState = await writeD1State(env, nextState, observedAt);
  }
  return { minuteAt, state: nextState, stateCheckpointed: checkpointDue || !hotWritten };
}
__name(persistSnapshot, "persistSnapshot");
async function recordFailure(env, observedAt, error) {
  if (!env?.OHISAMA_DB?.prepare) return;
  const detail = String(error?.message || error).slice(0, 800);
  const state = await readHotState(env).catch(() => null);
  if (state) {
    await writeHotState(env, { ...state, lastRunAt: observedAt, lastError: detail }, observedAt).catch(() => false);
  }
  await recordStationheadCollectorD1Failure(env.OHISAMA_DB, observedAt, detail, STATE_ID2).catch(() => {
  });
}
__name(recordFailure, "recordFailure");
async function readOhisamaCollectorHealth(env, now = Date.now()) {
  let state = await readHotState(env).catch(() => null);
  if (!state && env?.OHISAMA_DB?.prepare) {
    state = await readD1State(env).catch(() => null);
  }
  const observedAt = Number(now);
  const lastRunAt = finite3(state?.lastRunAt);
  const lastSuccessAt = finite3(state?.lastSuccessAt);
  const error = state?.lastError ? {
    code: "COLLECTOR_ERROR",
    stage: "collector",
    message: state.lastError,
    at: lastRunAt || observedAt
  } : null;
  return stationheadOperationalHealth({
    source: "ohisama",
    ok: Boolean(lastSuccessAt) && !error,
    observedAt,
    lastRunAt,
    lastSuccessAt,
    checkpoint: stationheadCheckpoint({
      source: "ohisama",
      kind: "collector-state",
      at: finite3(state?.d1CheckpointAt) ?? lastRunAt,
      status: error ? "error" : lastSuccessAt ? "ok" : "unknown"
    }),
    error
  });
}
__name(readOhisamaCollectorHealth, "readOhisamaCollectorHealth");
async function runOhisamaCollectorScheduled(controller, env, ctx, dependencies = {}) {
  const cron = String(controller?.cron || "");
  if (cron !== OHISAMA_COLLECTOR_CRON) {
    return { skipped: true, reason: "unsupported-ohisama-collector-cron", cron };
  }
  if (!env?.OHISAMA_DB?.prepare) throw new Error("OHISAMA_DB binding is missing");
  const observedAt = Number((dependencies.now || Date.now)());
  try {
    const { payload, state, alias } = await requestChannel(env, dependencies);
    const snapshot = normalizeOhisamaSnapshot(payload, alias);
    const persisted = await persistSnapshot(env, snapshot, state, observedAt);
    if (typeof dependencies.onChannelPayload === "function") {
      dependencies.onChannelPayload(payload);
    }
    const registerTarget = dependencies.registerFollowerTarget || registerOhisamaFollowerTarget;
    const followerTargetAdded = await registerTarget(env, snapshot, observedAt, state).catch((error) => {
      console.warn(JSON.stringify({
        event: "ohisama_follower_target_registration_failed",
        handle: snapshot.host_handle || null,
        error: String(error?.message || error).slice(0, 500)
      }));
      return false;
    });
    console.log(JSON.stringify({
      event: "ohisama_collection_completed",
      observed_at: observedAt,
      minute_at: persisted.minuteAt,
      channel_id: snapshot.channel_id,
      station_id: snapshot.station_id,
      is_broadcasting: snapshot.is_broadcasting,
      listener_count: snapshot.listener_count,
      online_member_count: snapshot.online_member_count,
      total_member_count: snapshot.total_member_count,
      reported_total_listens: snapshot.reported_total_listens,
      host_handle: snapshot.host_handle,
      follower_target_added: followerTargetAdded,
      d1_state_checkpointed: persisted.stateCheckpointed
    }));
    return {
      collected: true,
      observed_at: observedAt,
      minute_at: persisted.minuteAt,
      follower_target_added: followerTargetAdded,
      d1_state_checkpointed: persisted.stateCheckpointed,
      ...snapshot
    };
  } catch (error) {
    await recordFailure(env, observedAt, error);
    throw error;
  }
}
__name(runOhisamaCollectorScheduled, "runOhisamaCollectorScheduled");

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
function freshEnough(updatedAt, now, maximumAgeMs) {
  const age = Number(maximumAgeMs);
  return Number.isFinite(updatedAt) && updatedAt >= 0 && !(Number.isFinite(age) && age >= 0 && now - updatedAt > age);
}
__name(freshEnough, "freshEnough");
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
function responseFromEnvelope(envelope, now, maximumAgeMs, source) {
  if (Number(envelope?.version) !== 1 || typeof envelope?.body !== "string") return null;
  const updatedAt = Number(envelope.updated_at);
  if (!freshEnough(updatedAt, now, maximumAgeMs)) return null;
  const headers = new Headers(objectValue(envelope.headers) || {});
  headers.set("x-api-source", source);
  headers.set("x-materialized-at", String(updatedAt));
  const cadence = Number(envelope.cadence_seconds);
  if (Number.isFinite(cadence) && cadence > 0) {
    headers.set("x-materialized-cadence-seconds", String(Math.trunc(cadence)));
  }
  return new Response(envelope.body, {
    status: Number(envelope.status) || 200,
    headers
  });
}
__name(responseFromEnvelope, "responseFromEnvelope");
function directMetadata(metadata) {
  if (!metadata) return false;
  return metadata.format === RAW_FORMAT || metadata.headers_json != null || metadata.status != null || metadata.cadence_seconds != null;
}
__name(directMetadata, "directMetadata");
function pagesR2RawFallbackKey(modelKey) {
  const key = normalizedModelKey(modelKey);
  return key ? `pages-response/raw-fallback-v1/${encodeURIComponent(key)}.json` : null;
}
__name(pagesR2RawFallbackKey, "pagesR2RawFallbackKey");
async function responseFromRawReference(r2, envelope, now, maximumAgeMs) {
  if (Number(envelope.version) !== 1 || !/^pages-response\/raw-body-v1\/[a-f0-9]{64}\.json$/.test(envelope.body_key || "") || !freshEnough(Number(envelope.updated_at), now, maximumAgeMs)) return null;
  const raw = await r2.get(envelope.body_key);
  if (!raw?.body) return null;
  const headers = new Headers(objectValue(envelope.headers) || {});
  headers.set("x-api-source", "worker-r2");
  headers.set("x-materialized-at", String(envelope.updated_at));
  if (Number(envelope.cadence_seconds) > 0) {
    headers.set("x-materialized-cadence-seconds", String(Math.trunc(envelope.cadence_seconds)));
  }
  return new Response(raw.body, { status: Number(envelope.status) || 200, headers });
}
__name(responseFromRawReference, "responseFromRawReference");
async function loadMaterializedR2RawFallback(r2, modelKey, now, maximumAgeMs, canonicalMd5 = null) {
  const key = pagesR2RawFallbackKey(modelKey);
  if (!key || !r2?.get) return null;
  const object = await r2.get(key);
  if (!object?.json) return null;
  try {
    const envelope = await object.json();
    if (canonicalMd5 && envelope?.source_canonical_md5 !== canonicalMd5) return null;
    return envelope?.format === "raw-response-reference-v1" ? responseFromRawReference(r2, envelope, now, maximumAgeMs) : null;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}
__name(loadMaterializedR2RawFallback, "loadMaterializedR2RawFallback");
async function loadCanonicalResponse(r2, modelKey, now, maximumAgeMs) {
  const key = pagesR2ResponseKey(modelKey);
  if (!key || typeof r2?.get !== "function") return null;
  const object = await r2.get(key);
  if (!object?.body) return null;
  const metadata = objectValue(object.customMetadata) || {};
  if (!directMetadata(metadata)) {
    const checksum = object.checksums?.md5;
    const md5 = checksum instanceof ArrayBuffer && checksum.byteLength === 16 ? Array.from(new Uint8Array(checksum), (value) => value.toString(16).padStart(2, "0")).join("") : /^[a-f0-9]{32}$/i.test(object.etag || "") ? object.etag.toLowerCase() : null;
    if (modelKey === "music-service:kkbox" || modelKey === "amazon-music" || modelKey === "apple-music-playlists") {
      const streamed = md5 ? await loadMaterializedR2RawFallback(r2, modelKey, now, maximumAgeMs, md5) : null;
      console.info(JSON.stringify({
        event: "pages_response_raw_fallback_selection",
        model_key: modelKey,
        checksum_available: Boolean(md5),
        fallback_matched: Boolean(streamed),
        canonical_bytes: Number(object.size) || null
      }));
      if (streamed) return streamed;
    }
    try {
      const envelope = await object.json();
      if (envelope?.format === "raw-response-reference-v1") {
        return responseFromRawReference(r2, envelope, now, maximumAgeMs);
      }
      return responseFromEnvelope(
        envelope,
        now,
        maximumAgeMs,
        "worker-r2-migration"
      );
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return null;
    }
  }
  const updatedAt = Number(metadata.updated_at);
  if (!freshEnough(updatedAt, now, maximumAgeMs)) return null;
  let persistedHeaders = {};
  try {
    persistedHeaders = JSON.parse(metadata.headers_json || "{}");
  } catch {
  }
  const headers = new Headers(objectValue(persistedHeaders) || {});
  if (typeof object.writeHttpMetadata === "function") object.writeHttpMetadata(headers);
  headers.set("x-api-source", "worker-r2");
  headers.set("x-materialized-at", String(updatedAt));
  const cadence = Number(metadata.cadence_seconds);
  if (Number.isFinite(cadence) && cadence > 0) {
    headers.set("x-materialized-cadence-seconds", String(Math.trunc(cadence)));
  }
  return new Response(object.body, {
    status: Number(metadata.status) || 200,
    headers
  });
}
__name(loadCanonicalResponse, "loadCanonicalResponse");
function loadMaterializedR2Response(r2, modelKey, now = Date.now(), maximumAgeMs = Number.MAX_SAFE_INTEGER) {
  return loadCanonicalResponse(r2, modelKey, now, maximumAgeMs);
}
__name(loadMaterializedR2Response, "loadMaterializedR2Response");
async function loadMaterializedR2Json(r2, modelKey, now = Date.now(), maximumAgeMs = Number.MAX_SAFE_INTEGER) {
  const response = await loadMaterializedR2Response(r2, modelKey, now, maximumAgeMs);
  if (!response?.ok) return null;
  try {
    return await response.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}
__name(loadMaterializedR2Json, "loadMaterializedR2Json");

// src/stationhead-daily-followers.js
var PROFILE_BASE = "https://production1.stationhead.com/account/handle/";
var JST_OFFSET_MS = 9 * 60 * 6e4;
var DEFAULT_TIMEOUT_MS = 8e3;
var FOLLOWERS_READ_MODEL_KEY = "followers";
var FOLLOWERS_READ_MODEL_CADENCE_SECONDS = 24 * 60 * 60;
var JSON_HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=30, s-maxage=300, stale-while-revalidate=600"
});
var STATIONHEAD_DAILY_FOLLOWER_HANDLES = Object.freeze([
  "sakuramankai",
  "sakuramankai2",
  "sakurazaka46jp",
  "nogizaka46smej"
]);
function nonNegativeInteger2(value) {
  if (value == null || typeof value === "boolean" || String(value).trim() === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}
__name(nonNegativeInteger2, "nonNegativeInteger");
function positiveInteger2(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}
__name(positiveInteger2, "positiveInteger");
function normalizedHandle3(value) {
  const handle = String(value || "").trim().toLowerCase();
  return handle && handle.length <= 128 ? handle : "";
}
__name(normalizedHandle3, "normalizedHandle");
function fixedHandleIndex(handle) {
  const index = STATIONHEAD_DAILY_FOLLOWER_HANDLES.indexOf(handle);
  return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}
__name(fixedHandleIndex, "fixedHandleIndex");
function orderedHandles(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(normalizedHandle3).filter(Boolean))].sort((a, b) => {
    const aFixed = fixedHandleIndex(a);
    const bFixed = fixedHandleIndex(b);
    if (aFixed !== bFixed) return aFixed - bFixed;
    return a.localeCompare(b);
  });
}
__name(orderedHandles, "orderedHandles");
function followerMembership(handleValue, sourceMaskValue) {
  return stationheadFollowerMembership(handleValue, sourceMaskValue);
}
__name(followerMembership, "followerMembership");
function followerMemberships(handles, sourceMasks = {}) {
  const memberships = {};
  for (const handle of handles) {
    const membership = followerMembership(handle, sourceMasks?.[handle]);
    if (membership) memberships[handle] = membership;
  }
  return memberships;
}
__name(followerMemberships, "followerMemberships");
function findAccount(value, handle, depth = 0) {
  if (!value || typeof value !== "object" || depth > 12) return null;
  if (!Array.isArray(value)) {
    const followers = nonNegativeInteger2(value.followers);
    if (followers != null && normalizedHandle3(value.handle) === handle) return value;
  }
  for (const child of Object.values(value)) {
    const found = findAccount(child, handle, depth + 1);
    if (found) return found;
  }
  return null;
}
__name(findAccount, "findAccount");
function fallbackAccount(value, depth = 0) {
  if (!value || typeof value !== "object" || depth > 12) return null;
  if (!Array.isArray(value) && nonNegativeInteger2(value.followers) != null) return value;
  for (const child of Object.values(value)) {
    const found = fallbackAccount(child, depth + 1);
    if (found) return found;
  }
  return null;
}
__name(fallbackAccount, "fallbackAccount");
function validDateKey(value) {
  const text5 = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text5)) return false;
  const parsed = Date.parse(`${text5}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === text5;
}
__name(validDateKey, "validDateKey");
function offsetDateKey(date, days) {
  const parsed = Date.parse(`${date}T00:00:00Z`);
  return new Date(parsed + days * 864e5).toISOString().slice(0, 10);
}
__name(offsetDateKey, "offsetDateKey");
function normalizedFollowerRow(row, handles) {
  if (!validDateKey(row?.date)) return null;
  const normalized = { date: row.date };
  let values = 0;
  for (const handle of handles) {
    const followers = nonNegativeInteger2(row?.[handle]);
    if (followers == null) continue;
    normalized[handle] = followers;
    values += 1;
  }
  return values ? normalized : null;
}
__name(normalizedFollowerRow, "normalizedFollowerRow");
function normalizeFollowerRows(rows, handles) {
  const byDate = /* @__PURE__ */ new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const normalized = normalizedFollowerRow(row, handles);
    if (!normalized) continue;
    const previous = byDate.get(normalized.date) || { date: normalized.date };
    byDate.set(normalized.date, { ...previous, ...normalized });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
__name(normalizeFollowerRows, "normalizeFollowerRows");
function followerSummary(rows, handles, latestDate) {
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const latest = byDate.get(latestDate) || null;
  const previous = byDate.get(offsetDateKey(latestDate, -1));
  const previousWeek = byDate.get(offsetDateKey(latestDate, -7));
  return handles.map((handle) => {
    const followers = nonNegativeInteger2(latest?.[handle]);
    const previousFollowers = nonNegativeInteger2(previous?.[handle]);
    const previousWeekFollowers = nonNegativeInteger2(previousWeek?.[handle]);
    return {
      handle,
      followers,
      previous_day_delta: followers != null && previousFollowers != null ? followers - previousFollowers : null,
      previous_week_delta: followers != null && previousWeekFollowers != null ? followers - previousWeekFollowers : null
    };
  });
}
__name(followerSummary, "followerSummary");
async function loadFollowerModel(r2) {
  if (typeof r2?.get !== "function") throw new Error("PAGES_RESPONSE_R2 binding is unavailable");
  const key = pagesR2ResponseKey(FOLLOWERS_READ_MODEL_KEY);
  const object = key ? await r2.get(key) : null;
  if (!object) return { handles: [...STATIONHEAD_DAILY_FOLLOWER_HANDLES], rows: [] };
  try {
    const payload = await object.json();
    const handles = orderedHandles([
      ...STATIONHEAD_DAILY_FOLLOWER_HANDLES,
      ...Array.isArray(payload?.handles) ? payload.handles : []
    ]);
    return { handles, rows: normalizeFollowerRows(payload?.rows, handles), memberships: payload?.memberships || {} };
  } catch (error) {
    console.warn(JSON.stringify({
      event: "stationhead_followers_r2_history_invalid",
      error: String(error?.message || error).slice(0, 300)
    }));
    return { handles: [...STATIONHEAD_DAILY_FOLLOWER_HANDLES], rows: [] };
  }
}
__name(loadFollowerModel, "loadFollowerModel");
async function publishFollowerReadModel(r2, date, handles, followers, updatedAt, failures = [], sourceMasks = {}) {
  const existing = await loadFollowerModel(r2);
  const allHandles = orderedHandles([...existing.handles, ...handles, ...Object.keys(followers)]);
  const rows = normalizeFollowerRows(existing.rows, allHandles);
  const previousToday = rows.find((row) => row.date === date) || { date };
  const next = normalizeFollowerRows([
    ...rows.filter((row) => row.date !== date),
    { ...previousToday, ...followers, date }
  ], allHandles);
  const body = JSON.stringify({
    ok: true,
    updated_at: updatedAt,
    latest_date: date,
    handles: allHandles,
    rows: next,
    accounts: followerSummary(next, allHandles, date),
    memberships: { ...existing.memberships, ...followerMemberships(allHandles, sourceMasks) },
    failures
  });
  const saved = await saveMaterializedR2Response(
    r2,
    FOLLOWERS_READ_MODEL_KEY,
    body,
    200,
    JSON_HEADERS,
    updatedAt,
    FOLLOWERS_READ_MODEL_CADENCE_SECONDS
  );
  if (!saved) throw new Error("followers R2 read model write failed");
  return next.length;
}
__name(publishFollowerReadModel, "publishFollowerReadModel");
function bearer(value) {
  const token = String(value || "").trim();
  if (!token) return "";
  return /^Bearer\s+/i.test(token) ? token : `Bearer ${token}`;
}
__name(bearer, "bearer");
function jstDateKey(timestamp) {
  const value = Number(timestamp);
  if (!Number.isFinite(value)) throw new TypeError("timestamp must be finite");
  return new Date(value + JST_OFFSET_MS).toISOString().slice(0, 10);
}
__name(jstDateKey, "jstDateKey");
function followerProfileFromPayload(payload, expectedHandle) {
  const handle = normalizedHandle3(expectedHandle);
  const account = findAccount(payload, handle) || fallbackAccount(payload);
  const followers = nonNegativeInteger2(account?.followers);
  if (followers == null) throw new Error(`Stationhead followers missing for ${handle}`);
  const responseHandle = normalizedHandle3(account?.handle);
  if (responseHandle && responseHandle !== handle) {
    throw new Error(`Stationhead profile handle mismatch: expected=${handle}, actual=${responseHandle}`);
  }
  return {
    handle,
    account_id: positiveInteger2(account?.id ?? account?.account_id),
    followers
  };
}
__name(followerProfileFromPayload, "followerProfileFromPayload");
async function fetchStationheadFollowerProfile(handle, options = {}) {
  const normalized = normalizedHandle3(handle);
  if (!normalized) throw new Error("Stationhead handle is empty");
  const fetchFn = options.fetchFn || globalThis.fetch;
  if (typeof fetchFn !== "function") throw new Error("fetch is unavailable");
  const session = options.session;
  if (!session?.auth_token || !session?.device_uid) throw new Error("Stationhead session is unavailable");
  const timeoutMs = Math.max(1e3, Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS);
  const response = await fetchFn(`${PROFILE_BASE}${encodeURIComponent(normalized)}`, {
    headers: {
      accept: "application/json, text/plain, */*",
      "accept-language": "ja,en-US;q=0.9,en;q=0.8",
      "app-platform": "web",
      "app-version": String(options.appVersion || "1.0.0"),
      origin: "https://www.stationhead.com",
      referer: "https://www.stationhead.com/",
      "sth-device-uid": String(session.device_uid),
      authorization: bearer(session.auth_token)
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) {
    throw new Error(`Stationhead profile request failed for ${normalized}: ${response.status}`);
  }
  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw new Error(`Stationhead profile JSON failed for ${normalized}: ${String(error?.message || error)}`);
  }
  return followerProfileFromPayload(payload, normalized);
}
__name(fetchStationheadFollowerProfile, "fetchStationheadFollowerProfile");

// src/stationhead-initial-followers.js
async function collectInitialStationheadFollowers(env, handleValue, observedAt, options = {}) {
  const handle = String(handleValue || "").trim().toLowerCase();
  if (!handle || !env?.PAGES_RESPONSE_R2?.get || !env?.OTHER_DB?.prepare) return false;
  const object = await env.PAGES_RESPONSE_R2.get(pagesR2ResponseKey("followers"));
  const model = object ? await object.json() : null;
  if (model?.rows?.some((row) => Object.hasOwn(row, handle) && Number.isInteger(row[handle]) && row[handle] >= 0)) return false;
  let session = options.session;
  if (!session) {
    const hot = await env.PAGES_RESPONSE_R2.get(requireStationheadSourceProfile("ohisama").collectorStateHotKey);
    const state = hot ? await hot.json() : null;
    session = { auth_token: state?.authToken, device_uid: state?.deviceUid };
  }
  const profile = await (options.fetchProfile || fetchStationheadFollowerProfile)(handle, {
    session,
    fetchFn: options.fetchFn,
    appVersion: env.SH_APP_VERSION
  });
  await publishFollowerReadModel(
    env.PAGES_RESPONSE_R2,
    jstDateKey(observedAt),
    [handle],
    { [handle]: profile.followers },
    observedAt,
    model?.failures || [],
    { [handle]: options.sourceMask || STATIONHEAD_FOLLOWER_SOURCE.ohisama }
  );
  return true;
}
__name(collectInitialStationheadFollowers, "collectInitialStationheadFollowers");

// src/ohisama-follower-target-cache.js
var OHISAMA_FOLLOWER_TARGET_CACHE_KEY = "stationhead/ohisama/follower-targets.json";
var CACHE_VERSION = 3;
var MAX_CACHED_HANDLES = 256;
function normalizedHandle4(value) {
  const handle = String(value || "").trim().toLowerCase();
  return handle && handle.length <= 128 ? handle : null;
}
__name(normalizedHandle4, "normalizedHandle");
async function loadHandles(bucket) {
  if (typeof bucket?.get !== "function") return /* @__PURE__ */ new Set();
  try {
    const object = await bucket.get(OHISAMA_FOLLOWER_TARGET_CACHE_KEY);
    if (!object) return /* @__PURE__ */ new Set();
    const value = typeof object.json === "function" ? await object.json() : JSON.parse(await object.text());
    if (Number(value?.version) !== CACHE_VERSION || !Array.isArray(value?.handles)) return /* @__PURE__ */ new Set();
    return new Set(value.handles.map(normalizedHandle4).filter(Boolean));
  } catch {
    return /* @__PURE__ */ new Set();
  }
}
__name(loadHandles, "loadHandles");
async function saveHandles(bucket, handles, observedAt) {
  if (typeof bucket?.put !== "function") return false;
  const values = [...handles].slice(-MAX_CACHED_HANDLES);
  await bucket.put(OHISAMA_FOLLOWER_TARGET_CACHE_KEY, JSON.stringify({
    version: CACHE_VERSION,
    updated_at: observedAt,
    handles: values
  }), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
    customMetadata: { version: String(CACHE_VERSION), updated_at: String(observedAt) }
  });
  return true;
}
__name(saveHandles, "saveHandles");
function cachedOhisamaFollowerMetadataRegistrar(registerFollowerMetadata) {
  if (typeof registerFollowerMetadata !== "function") {
    throw new TypeError("registerFollowerMetadata must be a function");
  }
  return async (env, snapshot, observedAt, session) => {
    const handle = normalizedHandle4(snapshot?.host_handle);
    if (!handle) return false;
    const handles = await loadHandles(env?.PAGES_RESPONSE_R2);
    if (handles.has(handle)) return false;
    const changed = await registerFollowerMetadata(env, snapshot, observedAt, session);
    handles.add(handle);
    await saveHandles(env?.PAGES_RESPONSE_R2, handles, observedAt).catch(() => false);
    return changed;
  };
}
__name(cachedOhisamaFollowerMetadataRegistrar, "cachedOhisamaFollowerMetadataRegistrar");

// src/ohisama-follower-membership.js
var MODEL_KEY = "followers";
var CADENCE_SECONDS = 24 * 60 * 60;
var HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=30, s-maxage=300, stale-while-revalidate=600"
});
var OHISAMA_MEMBERSHIP = Object.freeze({
  affiliation: "Ohisama",
  group: "hinatazaka46"
});
function normalizedHandle5(value) {
  const handle = String(value || "").trim().toLowerCase();
  return handle && handle.length <= 128 ? handle : null;
}
__name(normalizedHandle5, "normalizedHandle");
async function loadFollowersPayload(r2) {
  const key = pagesR2ResponseKey(MODEL_KEY);
  if (!key || typeof r2?.get !== "function") return null;
  const object = await r2.get(key);
  if (!object) return null;
  try {
    const payload = typeof object.json === "function" ? await object.json() : JSON.parse(await object.text());
    return payload && typeof payload === "object" && !Array.isArray(payload) ? payload : null;
  } catch {
    return null;
  }
}
__name(loadFollowersPayload, "loadFollowersPayload");
async function publishOhisamaFollowerMembership(env, handleValue, observedAt = Date.now()) {
  const handle = normalizedHandle5(handleValue);
  const r2 = env?.PAGES_RESPONSE_R2;
  if (!handle || typeof r2?.put !== "function") return false;
  const existing = await loadFollowersPayload(r2) || {
    ok: true,
    latest_date: null,
    handles: [],
    rows: [],
    accounts: [],
    memberships: {},
    failures: []
  };
  const existingHandles = Array.isArray(existing.handles) ? existing.handles : [];
  const handles = [.../* @__PURE__ */ new Set([...existingHandles, handle])];
  const existingMemberships = existing.memberships && typeof existing.memberships === "object" && !Array.isArray(existing.memberships) ? existing.memberships : {};
  const current = existingMemberships[handle];
  if (existingHandles.includes(handle) && current?.affiliation === OHISAMA_MEMBERSHIP.affiliation && current?.group === OHISAMA_MEMBERSHIP.group) return false;
  const memberships = {
    ...existingMemberships,
    [handle]: OHISAMA_MEMBERSHIP
  };
  const updatedAt = Number(observedAt) || Date.now();
  const body = JSON.stringify({
    ...existing,
    ok: true,
    updated_at: updatedAt,
    handles,
    memberships
  });
  await saveMaterializedR2Response(
    r2,
    MODEL_KEY,
    body,
    200,
    HEADERS,
    updatedAt,
    CADENCE_SECONDS
  );
  return true;
}
__name(publishOhisamaFollowerMembership, "publishOhisamaFollowerMembership");
function withOhisamaFollowerMembership(registerFollowerTarget) {
  if (typeof registerFollowerTarget !== "function") {
    throw new TypeError("registerFollowerTarget must be a function");
  }
  return async (env, snapshot, observedAt, session) => {
    const added = await registerFollowerTarget(env, snapshot, observedAt, session);
    await publishOhisamaFollowerMembership(env, snapshot?.host_handle, observedAt).catch((error) => {
      console.warn(JSON.stringify({
        event: "ohisama_follower_membership_publish_failed",
        handle: snapshot?.host_handle || null,
        error: String(error?.message || error).slice(0, 500)
      }));
    });
    return added;
  };
}
__name(withOhisamaFollowerMembership, "withOhisamaFollowerMembership");

// ../packages/sh-shared/ingest-claim.mjs
var encoder = new TextEncoder();
var QUEUE_DUPLICATE_WINDOW_MS = 60 * 60 * 1e3;

// src/queue-materialization.js
var DEFAULT_INITIAL_TRACKS = 22;
var DEFAULT_LOW_WATER_TRACKS = 5;
var DEFAULT_EXPAND_TRACKS = 10;
var DEFAULT_PLAYBACK_TRACKS = 6;
var MAX_TRACKS = 200;
function positiveInteger3(value, fallback, maximum = MAX_TRACKS) {
  const parsed = integer2(value);
  return parsed != null && parsed > 0 ? Math.min(parsed, maximum) : fallback;
}
__name(positiveInteger3, "positiveInteger");
function materializeCurrentPlaybackWindow(queue, observedAt = Date.now(), maxTracks = DEFAULT_PLAYBACK_TRACKS) {
  if (!queue) return queue;
  const tracks = Array.isArray(queue.tracks) ? queue.tracks : [];
  if (!tracks.length) return { ...queue, tracks: [] };
  const sourceStart = integer2(queue.start_time);
  const limit = positiveInteger3(maxTracks, DEFAULT_PLAYBACK_TRACKS, 20);
  let currentIndex = 0;
  let currentStart = sourceStart;
  if (sourceStart != null) {
    const elapsed = Math.max(0, Number(observedAt) - sourceStart);
    let cursor = 0;
    for (let index = 0; index < tracks.length; index += 1) {
      const duration = Math.max(0, integer2(tracks[index]?.duration_ms) || 0);
      if (elapsed < cursor + duration || index === tracks.length - 1) {
        currentIndex = index;
        currentStart = sourceStart + cursor;
        break;
      }
      cursor += duration;
    }
  } else {
    currentStart = Number(observedAt);
  }
  let expectedStart = currentStart;
  const visible = tracks.slice(currentIndex, currentIndex + limit).map((track, offset) => {
    const result = {
      ...track,
      position: integer2(track?.position) ?? currentIndex + offset,
      expected_start_at: expectedStart
    };
    expectedStart += Math.max(0, integer2(track?.duration_ms) || 0);
    return result;
  });
  const remaining = Math.max(0, tracks.length - currentIndex);
  return {
    ...queue,
    source_start_time: sourceStart,
    source_total_track_count: tracks.length,
    start_time: currentStart,
    tracks: visible,
    total_track_count: remaining,
    materialized_track_count: visible.length,
    materialization_complete: visible.length >= remaining
  };
}
__name(materializeCurrentPlaybackWindow, "materializeCurrentPlaybackWindow");
var QUEUE_MATERIALIZATION_DEFAULTS = Object.freeze({
  initial_tracks: DEFAULT_INITIAL_TRACKS,
  low_water_tracks: DEFAULT_LOW_WATER_TRACKS,
  expand_tracks: DEFAULT_EXPAND_TRACKS
});

// src/pages-track-history-day-reader.js
var TRACK_HISTORY_DAY_MODEL_VERSION = 1;
var DAY_MODEL_PREFIX = "track-history-days/v1/";
function trackHistoryDayObjectKey(day, source = "buddies") {
  const timestamp = Date.parse(`${String(day || "")}T00:00:00Z`);
  if (!Number.isFinite(timestamp)) throw new Error("invalid track-history day");
  const normalizedDay = new Date(timestamp).toISOString().slice(0, 10);
  const normalizedSource = String(source || "buddies").trim().toLowerCase();
  if (normalizedSource === "buddies") return `${DAY_MODEL_PREFIX}${normalizedDay}.json`;
  if (normalizedSource === "ohisama") return `${DAY_MODEL_PREFIX}ohisama/${normalizedDay}.json`;
  throw new Error(`unsupported track-history source: ${source}`);
}
__name(trackHistoryDayObjectKey, "trackHistoryDayObjectKey");
async function loadTrackHistoryDayReadModel(r2, day, source = "buddies") {
  const key = trackHistoryDayObjectKey(day, source);
  const object = await r2.get(key);
  if (!object) return null;
  const payload = typeof object.json === "function" ? await object.json() : JSON.parse(await object.text());
  if (!payload) return null;
  if (Number(payload.version) !== TRACK_HISTORY_DAY_MODEL_VERSION || String(payload.day || "") !== String(day) || !Array.isArray(payload.rows)) {
    throw new Error(`track-history day read-model is invalid: ${key}`);
  }
  return { key, payload };
}
__name(loadTrackHistoryDayReadModel, "loadTrackHistoryDayReadModel");

// src/pages-track-history-day-index.js
var INDEX_VERSION = 1;
var TRACK_HISTORY_DAY_INDEX_KEY = "track-history-days/v1/index.json";
function trackHistoryDayIndexKey(source = "buddies") {
  const normalized = String(source || "buddies").trim().toLowerCase();
  if (normalized === "buddies") return TRACK_HISTORY_DAY_INDEX_KEY;
  if (normalized === "ohisama") return "track-history-days/v1/ohisama/index.json";
  throw new Error(`unsupported track-history source: ${source}`);
}
__name(trackHistoryDayIndexKey, "trackHistoryDayIndexKey");
function validDay(value) {
  const text5 = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text5)) return false;
  const timestamp = Date.parse(`${text5}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === text5;
}
__name(validDay, "validDay");
function normalizeDates(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(String).filter(validDay))].sort();
}
__name(normalizeDates, "normalizeDates");
function normalizePlayCounts(value, dates) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const allowed = new Set(dates);
  const counts = {};
  for (const [day, raw] of Object.entries(source)) {
    if (!allowed.has(day)) continue;
    const count = Number(raw);
    if (Number.isFinite(count) && count >= 0) counts[day] = Math.trunc(count);
  }
  return counts;
}
__name(normalizePlayCounts, "normalizePlayCounts");
async function objectJson(object) {
  if (!object) return null;
  if (typeof object.json === "function") return object.json();
  if (typeof object.text === "function") return JSON.parse(await object.text());
  return null;
}
__name(objectJson, "objectJson");
async function loadTrackHistoryDayIndex(r2, source = "buddies") {
  if (typeof r2?.get !== "function") return null;
  const payload = await objectJson(await r2.get(trackHistoryDayIndexKey(source)));
  if (!payload) return null;
  if (Number(payload.version) !== INDEX_VERSION) {
    throw new Error("track-history day index version is invalid");
  }
  const dates = normalizeDates(payload.dates);
  return {
    version: INDEX_VERSION,
    updated_at: Number(payload.updated_at) || 0,
    dates,
    latest_date: dates.at(-1) || null,
    play_counts: normalizePlayCounts(payload.play_counts, dates)
  };
}
__name(loadTrackHistoryDayIndex, "loadTrackHistoryDayIndex");
async function saveTrackHistoryDayIndex(r2, dates, updatedAt = Date.now(), playCounts = {}, source = "buddies") {
  if (typeof r2?.put !== "function") throw new Error("track-history R2 index binding is missing");
  const normalized = normalizeDates(dates);
  const payload = {
    version: INDEX_VERSION,
    updated_at: Number(updatedAt) || Date.now(),
    dates: normalized,
    latest_date: normalized.at(-1) || null,
    play_counts: normalizePlayCounts(playCounts, normalized)
  };
  await r2.put(trackHistoryDayIndexKey(source), JSON.stringify(payload), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
  return payload;
}
__name(saveTrackHistoryDayIndex, "saveTrackHistoryDayIndex");
async function updateTrackHistoryDayIndex(r2, day, hasRows, updatedAt = Date.now(), playCount = null, source = "buddies") {
  if (!validDay(day)) throw new Error("track-history day index update has invalid day");
  const current = await loadTrackHistoryDayIndex(r2, source);
  const dates = new Set(current?.dates || []);
  const counts = { ...current?.play_counts || {} };
  if (hasRows) {
    dates.add(day);
    const numeric = Number(playCount);
    if (Number.isFinite(numeric) && numeric >= 0) counts[day] = Math.trunc(numeric);
  } else {
    dates.delete(day);
    delete counts[day];
  }
  return saveTrackHistoryDayIndex(
    r2,
    [...dates],
    Math.max(Number(current?.updated_at) || 0, Number(updatedAt) || Date.now()),
    counts,
    source
  );
}
__name(updateTrackHistoryDayIndex, "updateTrackHistoryDayIndex");

// src/pages-track-history-r2-shards.js
function validTimestamp(value) {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) && timestamp >= 0 ? timestamp : null;
}
__name(validTimestamp, "validTimestamp");
function dayText(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}
__name(dayText, "dayText");
function trackRowKey(row) {
  const trackId = Number(row?.track_id);
  if (Number.isSafeInteger(trackId) && trackId > 0) {
    return `${row.play_date || ""}|track:${trackId}`;
  }
  return [
    row.play_date || "",
    row.stationhead_track_id ?? "",
    row.isrc || "",
    row.spotify_id || "",
    row.queue_track_id ?? "",
    row.position ?? "",
    row.first_played_at ?? row.played_at ?? ""
  ].join("|");
}
__name(trackRowKey, "trackRowKey");
async function saveTrackHistoryDayReadModel(r2, range, rows, metadata = {}) {
  const from = validTimestamp(range?.fromTs);
  const to = validTimestamp(range?.toTs);
  if (from == null || to == null || to - from !== DAY_MS2) {
    throw new Error("track-history day read-model range is invalid");
  }
  const day = dayText(from);
  const source = metadata.source || "buddies";
  const key = trackHistoryDayObjectKey(day, source);
  const sortedRows = [...rows || []].sort((left, right) => Number(left?.first_played_at ?? left?.played_at ?? 0) - Number(right?.first_played_at ?? right?.played_at ?? 0) || trackRowKey(left).localeCompare(trackRowKey(right)));
  const updatedAt = validTimestamp(metadata.updated_at) ?? Date.now();
  const sourceRowCount = Math.max(0, Number(metadata.source_row_count || 0));
  await r2.put(key, JSON.stringify({
    version: TRACK_HISTORY_DAY_MODEL_VERSION,
    day,
    updated_at: updatedAt,
    rows: sortedRows,
    source_row_count: sourceRowCount,
    excluded_dates: Array.isArray(metadata.excluded_dates) ? metadata.excluded_dates : []
  }), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
  await updateTrackHistoryDayIndex(r2, day, sortedRows.length > 0, updatedAt, sourceRowCount, source);
  return { key, day, rows: sortedRows.length, plays: sourceRowCount };
}
__name(saveTrackHistoryDayReadModel, "saveTrackHistoryDayReadModel");

// src/stationhead-playback-core.js
function stationheadPlaybackPeriodKey(timestamp) {
  return new Date(Math.floor(Number(timestamp) / DAY_MS2) * DAY_MS2).toISOString().slice(0, 10);
}
__name(stationheadPlaybackPeriodKey, "stationheadPlaybackPeriodKey");
function stationheadPlaybackTrackKey(track) {
  const isrc = boundedText(track?.isrc)?.toUpperCase();
  if (isrc) return `isrc:${isrc}`;
  const spotifyId = boundedText(track?.spotify_id);
  if (spotifyId) return `spotify:${spotifyId}`;
  const stationheadId = integerOrNull(track?.stationhead_track_id);
  if (stationheadId != null) return `stationhead:${stationheadId}`;
  const title = boundedText(track?.title || track?.display_title);
  const artist = boundedText(track?.artist);
  return title ? `title:${title}\0${artist || ""}` : null;
}
__name(stationheadPlaybackTrackKey, "stationheadPlaybackTrackKey");
function emptyPlaybackDaily(periodKey2) {
  return {
    period_key: periodKey2,
    total_plays: 0,
    unique_track_ids: [],
    tracks: {}
  };
}
__name(emptyPlaybackDaily, "emptyPlaybackDaily");
function playbackDailyPublic(daily) {
  const tracks = Object.values(daily?.tracks || {}).map((entry) => ({
    ...entry,
    track_id: integerOrNull(entry?.track_id),
    count: integerOrNull(entry?.count) || 0
  })).filter((entry) => entry.track_id != null).sort((left, right) => right.count - left.count || String(left.title || "").localeCompare(String(right.title || ""), "ja"));
  return {
    period_key: String(daily?.period_key || ""),
    total_plays: integerOrNull(daily?.total_plays) || tracks.reduce((sum, entry) => sum + entry.count, 0),
    unique_tracks: Array.isArray(daily?.unique_track_ids) ? daily.unique_track_ids.length : tracks.length,
    tracks
  };
}
__name(playbackDailyPublic, "playbackDailyPublic");
function recordPlaybackDailyTrack(daily, track, playedAt) {
  const trackId = integerOrNull(track?.track_id);
  if (trackId == null) return daily;
  const key = String(trackId);
  const targetKey = stationheadPlaybackPeriodKey(playedAt);
  const active = daily?.period_key === targetKey ? daily : emptyPlaybackDaily(targetKey);
  const unique2 = new Set(Array.isArray(active.unique_track_ids) ? active.unique_track_ids.map(String) : []);
  unique2.add(key);
  const tracks = { ...active.tracks || {} };
  const previous = tracks[key] || {};
  tracks[key] = {
    track_id: trackId,
    track_key: track?.track_key || previous.track_key || null,
    title: track?.title || previous.title || null,
    artist: track?.artist || previous.artist || null,
    spotify_id: track?.spotify_id || previous.spotify_id || null,
    count: (integerOrNull(previous.count) || 0) + 1
  };
  return {
    period_key: targetKey,
    total_plays: (integerOrNull(active.total_plays) || 0) + 1,
    unique_track_ids: [...unique2],
    tracks
  };
}
__name(recordPlaybackDailyTrack, "recordPlaybackDailyTrack");
function sameOccurrence(left, right) {
  if (!left || !right) return false;
  if (left.event_key && left.event_key === right.event_key) return true;
  const leftKey = left.track_key || stationheadPlaybackTrackKey(left);
  const rightKey = right.track_key || stationheadPlaybackTrackKey(right);
  if (!leftKey || leftKey !== rightKey) return false;
  const leftAt = integerOrNull(left.expected_start_at);
  const rightAt = integerOrNull(right.expected_start_at);
  return leftAt != null && rightAt != null && Math.abs(leftAt - rightAt) <= 3e4;
}
__name(sameOccurrence, "sameOccurrence");
function dueIntermediateTracks(previous, previousObservedAt, observedAt) {
  if (previousObservedAt == null || observedAt == null || observedAt < previousObservedAt) return [];
  return previous.slice(1).filter((track) => {
    const expectedAt = integerOrNull(track?.expected_start_at);
    return expectedAt != null && expectedAt > previousObservedAt && expectedAt <= observedAt;
  });
}
__name(dueIntermediateTracks, "dueIntermediateTracks");
function transitionedStationheadTracks(previousQueue = [], currentQueue = [], {
  previousObservedAt = null,
  observedAt = null,
  previousPaused = false,
  currentPaused = false
} = {}) {
  const current = currentQueue[0] || null;
  if (!current?.event_key) return [];
  const previous = Array.isArray(previousQueue) ? previousQueue : [];
  if (!previous.length) return [current];
  if (previous[0]?.event_key === current.event_key) return [];
  const overlapIndex = previous.findIndex((track) => track?.event_key === current.event_key);
  if (overlapIndex > 0) return previous.slice(1, overlapIndex + 1);
  if (!previousPaused && !currentPaused) {
    const due = dueIntermediateTracks(
      previous,
      integerOrNull(previousObservedAt),
      integerOrNull(observedAt)
    );
    if (due.length) {
      return sameOccurrence(due.at(-1), current) ? due : [...due, current];
    }
  }
  return [current];
}
__name(transitionedStationheadTracks, "transitionedStationheadTracks");

// src/stationhead-playback-publication.js
function trackHistoryDayRange(period) {
  const fromTs = Date.parse(`${String(period || "")}T00:00:00Z`);
  if (!Number.isFinite(fromTs)) throw new Error(`invalid Stationhead playback day: ${period}`);
  return { fromTs, toTs: fromTs + 24 * 60 * 6e4 };
}
__name(trackHistoryDayRange, "trackHistoryDayRange");
function trackHistoryRows(daily) {
  const row = Array.isArray(daily?.tracks) ? daily : playbackDailyPublic(daily);
  return (Array.isArray(row?.tracks) ? row.tracks : []).map((track) => ({
    play_date: row.period_key,
    track_id: integerOrNull(track?.track_id),
    spotify_id: boundedText(track?.spotify_id),
    title: boundedText(track?.title),
    artist: boundedText(track?.artist),
    play_count: Math.max(0, integerOrNull(track?.count) || 0)
  })).filter((track) => track.track_id != null && track.play_count > 0);
}
__name(trackHistoryRows, "trackHistoryRows");
async function publishStationheadPlaybackDay(bucket, source, daily, observedAt) {
  const row = Array.isArray(daily?.tracks) ? daily : playbackDailyPublic(daily);
  if (!row?.period_key) return null;
  const existing = await loadTrackHistoryDayReadModel(bucket, row.period_key, source);
  if (Number(existing?.payload?.source_row_count || 0) > Number(row.total_plays || 0)) {
    return { published: false, reason: "retained_more_complete_day", day: row.period_key };
  }
  return saveTrackHistoryDayReadModel(
    bucket,
    trackHistoryDayRange(row.period_key),
    trackHistoryRows(row),
    {
      source,
      updated_at: observedAt,
      source_row_count: Math.max(0, integerOrNull(row.total_plays) || 0)
    }
  );
}
__name(publishStationheadPlaybackDay, "publishStationheadPlaybackDay");

// ../packages/sh-shared/canonical-track-rows.mjs
function canonicalTrackPresentationSql(whereClause) {
  return `SELECT
  t.id AS track_id,
  COALESCE(
    d.isrc,
    NULLIF(UPPER(REPLACE(REPLACE(TRIM(t.isrc),'-',''),' ','')),''),
    NULLIF(UPPER(REPLACE(REPLACE(TRIM(m.isrc),'-',''),' ','')),'')
  ) AS isrc,
  COALESCE(
    NULLIF(TRIM(d.spotify_id),''),
    NULLIF(TRIM(t.spotify_id),''),
    NULLIF(TRIM(m.spotify_id),'')
  ) AS spotify_id,
  COALESCE(
    CASE WHEN d.title IS NULL OR TRIM(d.title)='' THEN NULL ELSE TRIM(d.title) END,
    CASE WHEN m.title IS NULL OR TRIM(m.title)='' OR TRIM(m.title)=TRIM(m.spotify_id)
      THEN NULL ELSE TRIM(m.title) END,
    CASE WHEN t.title IS NULL OR TRIM(t.title)='' OR TRIM(t.title)=TRIM(t.spotify_id)
      THEN NULL ELSE TRIM(t.title) END
  ) AS title,
  COALESCE(
    CASE WHEN d.artist IS NULL OR TRIM(d.artist)='' THEN NULL ELSE TRIM(d.artist) END,
    CASE WHEN m.artist IS NULL OR TRIM(m.artist)='' OR TRIM(m.artist)=TRIM(m.spotify_id)
        OR TRIM(m.artist) GLOB 'JP[A-Z0-9]*'
      THEN NULL ELSE TRIM(m.artist) END,
    CASE WHEN t.artist IS NULL OR TRIM(t.artist)='' OR TRIM(t.artist)=TRIM(t.spotify_id)
        OR TRIM(t.artist) GLOB 'JP[A-Z0-9]*'
      THEN NULL ELSE TRIM(t.artist) END
  ) AS artist,
  COALESCE(
    NULLIF(TRIM(d.thumbnail_url),''),
    NULLIF(TRIM(m.thumbnail_url),'')
  ) AS thumbnail_url,
  MAX(
    COALESCE(d.metadata_fetched_at,0),
    COALESCE(m.fetched_at,0),
    COALESCE(t.last_seen_at,0)
  ) AS fetched_at
FROM sh_tracks AS t
LEFT JOIN sh_track_dictionary AS d
  ON d.isrc=UPPER(REPLACE(REPLACE(TRIM(t.isrc),'-',''),' ',''))
LEFT JOIN sh_track_metadata AS m
  ON m.spotify_id=COALESCE(
    NULLIF(TRIM(d.spotify_id),''),
    NULLIF(TRIM(t.spotify_id),'')
  )
WHERE ${whereClause}`;
}
__name(canonicalTrackPresentationSql, "canonicalTrackPresentationSql");
var DEFAULT_CHUNK_SIZE = 60;
function positiveInteger4(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
__name(positiveInteger4, "positiveInteger");
function text4(value) {
  const normalized = String(value ?? "").trim();
  return normalized || null;
}
__name(text4, "text");
function normalizedIsrc2(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase() || null;
}
__name(normalizedIsrc2, "normalizedIsrc");
function placeholders(count) {
  return Array.from({ length: count }, () => "?").join(",");
}
__name(placeholders, "placeholders");
function missingCanonicalSchema(error) {
  return /no such table|no such column/i.test(String(error?.message || error));
}
__name(missingCanonicalSchema, "missingCanonicalSchema");
async function queryRows(db, sql, bindings) {
  const statement = db.prepare(sql).bind(...bindings);
  if (typeof statement?.all !== "function") return [];
  const result = await statement.all();
  return Array.isArray(result?.results) ? result.results : [];
}
__name(queryRows, "queryRows");
async function queryChunked(db, values, sqlForChunk, chunkSize) {
  const rows = [];
  for (let offset = 0; offset < values.length; offset += chunkSize) {
    const chunk = values.slice(offset, offset + chunkSize);
    rows.push(...await queryRows(db, sqlForChunk(chunk), chunk));
  }
  return rows;
}
__name(queryChunked, "queryChunked");
async function canonicalRowsByTrackIds(db, trackIds, chunkSize) {
  return queryChunked(db, trackIds, (chunk) => canonicalTrackPresentationSql(
    `t.id IN (${placeholders(chunk.length)})`
  ), chunkSize);
}
__name(canonicalRowsByTrackIds, "canonicalRowsByTrackIds");
async function canonicalRowsByIsrcs(db, isrcs, chunkSize) {
  const [direct, viaDictionary] = await Promise.all([
    queryChunked(db, isrcs, (chunk) => `SELECT id AS track_id
      FROM sh_tracks WHERE isrc IN (${placeholders(chunk.length)})`, chunkSize),
    queryChunked(db, isrcs, (chunk) => `SELECT t.id AS track_id
      FROM sh_track_dictionary AS d
      INNER JOIN sh_tracks AS t ON t.spotify_id=d.spotify_id
      WHERE d.isrc IN (${placeholders(chunk.length)})
        AND d.spotify_id IS NOT NULL AND TRIM(d.spotify_id)<>''`, chunkSize)
  ]);
  const trackIds = [...new Set([...direct, ...viaDictionary].map((row) => positiveInteger4(row?.track_id)).filter(Boolean))];
  return canonicalRowsByTrackIds(db, trackIds, chunkSize);
}
__name(canonicalRowsByIsrcs, "canonicalRowsByIsrcs");
function canonicalRow(row) {
  if (!row || typeof row !== "object") return null;
  const trackId = positiveInteger4(row.track_id);
  if (trackId == null) return null;
  return {
    track_id: trackId,
    stationhead_track_id: positiveInteger4(row.stationhead_track_id),
    isrc: normalizedIsrc2(row.isrc),
    spotify_id: text4(row.spotify_id),
    title: text4(row.title),
    artist: text4(row.artist),
    thumbnail_url: text4(row.thumbnail_url)
  };
}
__name(canonicalRow, "canonicalRow");
function canonicalIndexes(rows) {
  const byTrackId = /* @__PURE__ */ new Map();
  const byStationhead = /* @__PURE__ */ new Map();
  const byIsrc = /* @__PURE__ */ new Map();
  const bySpotify = /* @__PURE__ */ new Map();
  for (const raw of rows) {
    const row = canonicalRow(raw);
    if (!row) continue;
    byTrackId.set(row.track_id, row);
    if (row.stationhead_track_id != null) byStationhead.set(row.stationhead_track_id, row);
    if (row.isrc) byIsrc.set(row.isrc, row);
    if (row.spotify_id) bySpotify.set(row.spotify_id, row);
  }
  return { byTrackId, byStationhead, byIsrc, bySpotify };
}
__name(canonicalIndexes, "canonicalIndexes");
function preferredCanonical(row, indexes) {
  const direct = indexes.byTrackId.get(positiveInteger4(row?.track_id));
  if (direct) return direct;
  const stationhead = indexes.byStationhead.get(positiveInteger4(row?.stationhead_track_id));
  if (stationhead) return stationhead;
  const isrc = normalizedIsrc2(row?.isrc);
  if (isrc && indexes.byIsrc.has(isrc)) return indexes.byIsrc.get(isrc);
  const spotifyId = text4(row?.spotify_id);
  return spotifyId ? indexes.bySpotify.get(spotifyId) || null : null;
}
__name(preferredCanonical, "preferredCanonical");
function applyCanonical(row, canonical) {
  if (!canonical) return row;
  const nextTrackId = canonical.track_id;
  const nextTitle = canonical.title || row?.title || null;
  const nextArtist = canonical.artist || row?.artist || null;
  const nextThumbnailUrl = canonical.thumbnail_url || row?.thumbnail_url || null;
  const nextIsrc = canonical.isrc || normalizedIsrc2(row?.isrc) || null;
  const nextSpotifyId = canonical.spotify_id || text4(row?.spotify_id);
  if (positiveInteger4(row?.track_id) === nextTrackId && (row?.title || null) === nextTitle && (row?.artist || null) === nextArtist && (row?.thumbnail_url || null) === nextThumbnailUrl && normalizedIsrc2(row?.isrc) === nextIsrc && text4(row?.spotify_id) === nextSpotifyId) return row;
  return {
    ...row,
    track_id: nextTrackId,
    title: nextTitle,
    artist: nextArtist,
    thumbnail_url: nextThumbnailUrl,
    isrc: nextIsrc,
    spotify_id: nextSpotifyId
  };
}
__name(applyCanonical, "applyCanonical");
function applyCanonicalIndexes(rows, indexes) {
  let changed = false;
  const resolved = rows.map((row) => {
    const next = applyCanonical(row, preferredCanonical(row, indexes));
    if (next !== row) changed = true;
    return next;
  });
  return changed ? resolved : rows;
}
__name(applyCanonicalIndexes, "applyCanonicalIndexes");
function supportsCanonicalQueries(db) {
  return Boolean(db?.prepare && typeof db.batch === "function");
}
__name(supportsCanonicalQueries, "supportsCanonicalQueries");
function unresolvedRows(rows, indexes) {
  return rows.filter((row) => !preferredCanonical(row, indexes));
}
__name(unresolvedRows, "unresolvedRows");
async function dictionarySpotifyIdentityMappings(db, spotifyIds, chunkSize) {
  const dictionaryRows = await queryChunked(
    db,
    spotifyIds,
    (chunk) => `SELECT isrc,spotify_id AS alias_value
      FROM sh_track_dictionary
      WHERE spotify_id IN (${placeholders(chunk.length)})
        AND spotify_id IS NOT NULL AND TRIM(spotify_id)<>''`,
    chunkSize
  );
  const isrcs = [...new Set(dictionaryRows.map((row) => normalizedIsrc2(row?.isrc)).filter(Boolean))];
  if (!isrcs.length) return [];
  const aliasRows = await queryChunked(
    db,
    isrcs,
    (chunk) => `SELECT track_id,alias_value AS isrc
      FROM sh_track_aliases
      WHERE alias_type='isrc' AND alias_value IN (${placeholders(chunk.length)})`,
    chunkSize
  );
  const trackByIsrc = new Map(aliasRows.map((row) => [normalizedIsrc2(row?.isrc), positiveInteger4(row?.track_id)]).filter(([isrc, trackId]) => isrc && trackId != null));
  const unresolvedIsrcs = isrcs.filter((isrc) => !trackByIsrc.has(isrc));
  if (unresolvedIsrcs.length) {
    const directRows = await queryChunked(
      db,
      unresolvedIsrcs,
      (chunk) => `SELECT id AS track_id,isrc
        FROM sh_tracks WHERE isrc IN (${placeholders(chunk.length)})`,
      chunkSize
    );
    for (const row of directRows) {
      const isrc = normalizedIsrc2(row?.isrc);
      const trackId = positiveInteger4(row?.track_id);
      if (isrc && trackId != null) trackByIsrc.set(isrc, trackId);
    }
  }
  return dictionaryRows.flatMap((row) => {
    const aliasValue = text4(row?.alias_value);
    const trackId = trackByIsrc.get(normalizedIsrc2(row?.isrc));
    return aliasValue && trackId != null ? [{ track_id: trackId, alias_value: aliasValue }] : [];
  });
}
__name(dictionarySpotifyIdentityMappings, "dictionarySpotifyIdentityMappings");
async function spotifyIdentityMappings(db, spotifyIds, chunkSize) {
  const direct = await queryChunked(
    db,
    spotifyIds,
    (chunk) => `SELECT id AS track_id,spotify_id AS alias_value
      FROM sh_tracks WHERE spotify_id IN (${placeholders(chunk.length)})`,
    chunkSize
  );
  const directValues = new Set(direct.map((row) => text4(row?.alias_value)).filter(Boolean));
  const unresolvedAliases = spotifyIds.filter((spotifyId) => !directValues.has(spotifyId));
  if (!unresolvedAliases.length) return direct;
  const aliases = await queryChunked(
    db,
    unresolvedAliases,
    (chunk) => `SELECT track_id,alias_value
      FROM sh_track_aliases
      WHERE alias_type='spotify_id' AND alias_value IN (${placeholders(chunk.length)})`,
    chunkSize
  );
  const resolvedValues = /* @__PURE__ */ new Set([
    ...directValues,
    ...aliases.map((row) => text4(row?.alias_value)).filter(Boolean)
  ]);
  const unresolvedDictionary = spotifyIds.filter((spotifyId) => !resolvedValues.has(spotifyId));
  if (!unresolvedDictionary.length) return [...direct, ...aliases];
  const dictionary = await dictionarySpotifyIdentityMappings(db, unresolvedDictionary, chunkSize);
  return [...direct, ...aliases, ...dictionary];
}
__name(spotifyIdentityMappings, "spotifyIdentityMappings");
function applySpotifyIdentityMappings(indexes, mappings) {
  for (const mapping of mappings) {
    const aliasValue = text4(mapping?.alias_value);
    const trackId = positiveInteger4(mapping?.track_id);
    if (!aliasValue || trackId == null) continue;
    const canonical = indexes.byTrackId.get(trackId);
    if (canonical) indexes.bySpotify.set(aliasValue, canonical);
  }
}
__name(applySpotifyIdentityMappings, "applySpotifyIdentityMappings");
async function canonicalizeTrackRows(db, rows = [], { chunkSize = DEFAULT_CHUNK_SIZE, seedRows = [] } = {}) {
  if (!supportsCanonicalQueries(db) || !Array.isArray(rows) || !rows.length) return rows;
  const boundedChunkSize = Math.max(1, Math.min(80, Math.trunc(Number(chunkSize) || DEFAULT_CHUNK_SIZE)));
  try {
    const canonicalRows = Array.isArray(seedRows) ? [...seedRows] : [];
    let indexes = canonicalIndexes(canonicalRows);
    let unresolved = unresolvedRows(rows, indexes);
    const trackIds = [...new Set(unresolved.map((row) => positiveInteger4(row?.track_id)).filter(Boolean))];
    const stationheadIds = [...new Set(unresolved.filter((row) => positiveInteger4(row?.track_id) == null).map((row) => positiveInteger4(row?.stationhead_track_id)).filter(Boolean))];
    const stationheadMappings = await queryChunked(
      db,
      stationheadIds,
      (chunk) => `SELECT id AS track_id,stationhead_track_id
        FROM sh_tracks WHERE stationhead_track_id IN (${placeholders(chunk.length)})`,
      boundedChunkSize
    );
    const stationheadByTrackId = /* @__PURE__ */ new Map();
    for (const mapping of stationheadMappings) {
      const mappedTrackId = positiveInteger4(mapping?.track_id);
      const stationheadTrackId = positiveInteger4(mapping?.stationhead_track_id);
      if (mappedTrackId != null && stationheadTrackId != null) {
        stationheadByTrackId.set(mappedTrackId, stationheadTrackId);
      }
    }
    const canonicalTrackIds = [.../* @__PURE__ */ new Set([
      ...trackIds,
      ...stationheadByTrackId.keys()
    ])].filter((trackId) => !indexes.byTrackId.has(trackId));
    const byTrack = await canonicalRowsByTrackIds(db, canonicalTrackIds, boundedChunkSize);
    canonicalRows.push(...byTrack.map((row) => ({
      ...row,
      stationhead_track_id: stationheadByTrackId.get(positiveInteger4(row?.track_id)) || null
    })));
    indexes = canonicalIndexes(canonicalRows);
    unresolved = unresolvedRows(rows, indexes);
    const isrcs = [...new Set(unresolved.map((row) => normalizedIsrc2(row?.isrc)).filter(Boolean))];
    if (isrcs.length) {
      canonicalRows.push(...await canonicalRowsByIsrcs(db, isrcs, boundedChunkSize));
      indexes = canonicalIndexes(canonicalRows);
    }
    unresolved = unresolvedRows(rows, indexes);
    const spotifyIds = [...new Set(unresolved.map((row) => text4(row?.spotify_id)).filter(Boolean))];
    if (spotifyIds.length) {
      const spotifyMappings = await spotifyIdentityMappings(db, spotifyIds, boundedChunkSize);
      const mappedTrackIds = [...new Set(spotifyMappings.map((row) => positiveInteger4(row?.track_id)).filter(Boolean))].filter((trackId) => !indexes.byTrackId.has(trackId));
      if (mappedTrackIds.length) {
        canonicalRows.push(...await canonicalRowsByTrackIds(db, mappedTrackIds, boundedChunkSize));
        indexes = canonicalIndexes(canonicalRows);
      }
      applySpotifyIdentityMappings(indexes, spotifyMappings);
    }
    return applyCanonicalIndexes(rows, indexes);
  } catch (error) {
    if (missingCanonicalSchema(error)) return rows;
    throw error;
  }
}
__name(canonicalizeTrackRows, "canonicalizeTrackRows");

// src/playback-track-metadata.js
var VISIBLE_TRACK_LIMIT = 6;
var EXTERNAL_LOOKUP_LIMIT = 2;
var FAILURE_RETRY_MS2 = 15 * 6e4;
var FAILURE_CACHE_MAX = 256;
var CANONICAL_PRESENTATION_VERSION = 1;
var failedUntil = /* @__PURE__ */ new Map();
function missingPresentation(track) {
  return Boolean(text(track?.spotify_id) && (!text(track?.title) || !text(track?.artist)));
}
__name(missingPresentation, "missingPresentation");
function authoritativeSpotifyRow(row) {
  return ["spotify_oembed", "isrc_peer"].includes(text(row?.source));
}
__name(authoritativeSpotifyRow, "authoritativeSpotifyRow");
function trustedCanonicalSeed(track) {
  return Number(track?.track_id) > 0 && !trackNeedsHydration(track) && Number(track?.presentation_version) === CANONICAL_PRESENTATION_VERSION;
}
__name(trustedCanonicalSeed, "trustedCanonicalSeed");
function trustedAggregateSeed(track) {
  return Number(track?.track_id) > 0 && text(track?.title) && text(track?.artist) && Number(track?.presentation_version) === CANONICAL_PRESENTATION_VERSION;
}
__name(trustedAggregateSeed, "trustedAggregateSeed");
function markCanonicalPresentation(rows) {
  return (rows || []).map((row) => Number(row?.track_id) > 0 && !trackNeedsHydration(row) ? { ...row, presentation_version: CANONICAL_PRESENTATION_VERSION } : row);
}
__name(markCanonicalPresentation, "markCanonicalPresentation");
function pruneFailureCache(now) {
  for (const [spotifyId, retryAt] of failedUntil) {
    if (retryAt <= now) failedUntil.delete(spotifyId);
  }
  while (failedUntil.size > FAILURE_CACHE_MAX) {
    failedUntil.delete(failedUntil.keys().next().value);
  }
}
__name(pruneFailureCache, "pruneFailureCache");
function mergePresentation(tracks, rows) {
  if (!rows?.length) return tracks;
  const bySpotify = new Map(rows.map((row) => [text(row?.spotify_id), row]).filter(([id]) => id));
  let changed = false;
  const merged = tracks.map((track) => {
    const row = bySpotify.get(text(track?.spotify_id));
    if (!row) return track;
    const authoritative = authoritativeSpotifyRow(row);
    const title = authoritative ? text(row?.title) || text(track?.title) : text(track?.title) || text(row?.title);
    const artist = authoritative ? text(row?.artist) || text(track?.artist) : text(track?.artist) || text(row?.artist);
    const thumbnailUrl = authoritative ? text(row?.thumbnail_url) || text(track?.thumbnail_url) : text(track?.thumbnail_url) || text(row?.thumbnail_url);
    const isrc = text(track?.isrc) || text(row?.isrc);
    if (title === text(track?.title) && artist === text(track?.artist) && thumbnailUrl === text(track?.thumbnail_url) && isrc === text(track?.isrc)) return track;
    changed = true;
    return {
      ...track,
      title,
      artist,
      thumbnail_url: thumbnailUrl,
      isrc
    };
  });
  return changed ? merged : tracks;
}
__name(mergePresentation, "mergePresentation");
async function loadStoredPresentation(db, spotifyIds) {
  if (!spotifyIds.length) return [];
  const placeholders2 = spotifyIds.map(() => "?").join(",");
  const result = await db.prepare(`SELECT spotify_id,isrc,title,artist,thumbnail_url,source,fetched_at
    FROM sh_track_metadata WHERE spotify_id IN (${placeholders2})`).bind(...spotifyIds).all();
  return result.results || [];
}
__name(loadStoredPresentation, "loadStoredPresentation");
function metadataStatement(db, row) {
  return db.prepare(`INSERT INTO sh_track_metadata(
      spotify_id,isrc,title,artist,display_title,thumbnail_url,spotify_url,source,fetched_at,raw_json
    ) VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(spotify_id) DO UPDATE SET
      isrc=COALESCE(sh_track_metadata.isrc,excluded.isrc),
      title=CASE WHEN excluded.title IS NOT NULL AND (
          sh_track_metadata.title IS NULL OR TRIM(sh_track_metadata.title)=''
          OR sh_track_metadata.title=sh_track_metadata.spotify_id
          OR (excluded.source IN ('spotify_oembed','isrc_peer')
            AND excluded.fetched_at>=sh_track_metadata.fetched_at)
        ) THEN excluded.title ELSE sh_track_metadata.title END,
      artist=CASE WHEN excluded.artist IS NOT NULL AND (
          sh_track_metadata.artist IS NULL OR TRIM(sh_track_metadata.artist)=''
          OR sh_track_metadata.artist=sh_track_metadata.spotify_id
          OR sh_track_metadata.artist GLOB 'JP[A-Z0-9]*'
          OR (excluded.source IN ('spotify_oembed','isrc_peer')
            AND excluded.fetched_at>=sh_track_metadata.fetched_at)
        ) THEN excluded.artist ELSE sh_track_metadata.artist END,
      display_title=CASE WHEN excluded.display_title IS NOT NULL
          AND (sh_track_metadata.display_title IS NULL OR TRIM(sh_track_metadata.display_title)=''
            OR (excluded.source IN ('spotify_oembed','isrc_peer')
              AND excluded.fetched_at>=sh_track_metadata.fetched_at))
        THEN excluded.display_title ELSE sh_track_metadata.display_title END,
      thumbnail_url=CASE WHEN excluded.thumbnail_url IS NOT NULL
          AND (sh_track_metadata.thumbnail_url IS NULL OR TRIM(sh_track_metadata.thumbnail_url)=''
            OR (excluded.source IN ('spotify_oembed','isrc_peer')
              AND excluded.fetched_at>=sh_track_metadata.fetched_at))
        THEN excluded.thumbnail_url ELSE sh_track_metadata.thumbnail_url END,
      spotify_url=COALESCE(sh_track_metadata.spotify_url,excluded.spotify_url),
      source=excluded.source,
      fetched_at=MAX(sh_track_metadata.fetched_at,excluded.fetched_at),
      raw_json=excluded.raw_json`).bind(
    row.spotify_id,
    row.isrc || null,
    row.title,
    row.artist,
    row.display_title || null,
    row.thumbnail_url || null,
    row.spotify_url || null,
    row.source || "spotify_oembed",
    Number(row.fetched_at) || Date.now(),
    JSON.stringify(row.raw || {})
  );
}
__name(metadataStatement, "metadataStatement");
async function resolveMissingSpotifyPresentation(db, tracks = [], { skipStoredLookup = false, requestTimeoutMs = 8e3 } = {}) {
  if (!db?.prepare || !tracks.length) return tracks;
  let resolved = tracks.map(sanitizeMetadataRow);
  const visible = resolved.slice(0, VISIBLE_TRACK_LIMIT);
  const candidateIds = [...new Set(visible.filter(missingPresentation).map((track) => text(track.spotify_id)).filter(Boolean))];
  if (!candidateIds.length) return resolved;
  try {
    if (!skipStoredLookup) {
      resolved = mergePresentation(resolved, await loadStoredPresentation(db, candidateIds));
    }
    const now = Date.now();
    pruneFailureCache(now);
    const retryable = [...new Set(resolved.slice(0, VISIBLE_TRACK_LIMIT).filter(missingPresentation).map((track) => text(track.spotify_id)).filter((spotifyId) => spotifyId && (failedUntil.get(spotifyId) || 0) <= now))].slice(0, EXTERNAL_LOOKUP_LIMIT);
    if (!retryable.length) return resolved;
    const sourceById = new Map(resolved.map((track) => [text(track?.spotify_id), track]).filter(([id]) => id));
    const fetched = [];
    for (const spotifyId of retryable) {
      const source = sourceById.get(spotifyId) || { spotify_id: spotifyId };
      const metadata = await fetchTrackMetadata(source, {
        collectionSignal: null,
        requestTimeoutMs: Math.max(1e3, Math.min(15e3, Number(requestTimeoutMs) || 8e3))
      });
      if (!metadata?.title || !metadata?.artist) {
        failedUntil.set(spotifyId, now + FAILURE_RETRY_MS2);
        continue;
      }
      failedUntil.delete(spotifyId);
      fetched.push(metadata);
    }
    if (!fetched.length) return resolved;
    if (typeof db.batch === "function") {
      await db.batch(fetched.map((row) => metadataStatement(db, row)));
    } else {
      for (const row of fetched) await metadataStatement(db, row).run();
    }
    return mergePresentation(resolved, fetched);
  } catch (error) {
    console.warn(JSON.stringify({
      event: "playback_spotify_metadata_repair_failed",
      error: String(error?.message || error).slice(0, 500)
    }));
    return resolved;
  }
}
__name(resolveMissingSpotifyPresentation, "resolveMissingSpotifyPresentation");
async function hydratePlaybackTrackMetadata(db, tracks = [], previous = []) {
  if (!tracks.length) return tracks;
  const clean = tracks.map(sanitizeMetadataRow);
  const seedRows = previous.map(sanitizeMetadataRow).filter(trustedCanonicalSeed);
  const canonical = markCanonicalPresentation(await canonicalizeTrackRows(db, clean, { seedRows }));
  return resolveMissingSpotifyPresentation(db, canonical, { skipStoredLookup: true });
}
__name(hydratePlaybackTrackMetadata, "hydratePlaybackTrackMetadata");
async function hydratePlaybackAggregates(db, daily, likes, queue = []) {
  const dailyEntries = Object.entries(daily?.tracks || {});
  const likeEntries = Object.entries(likes || {});
  const rows = [...dailyEntries, ...likeEntries].map(([, row]) => sanitizeMetadataRow(row));
  const seedRows = [...queue, ...rows].map(sanitizeMetadataRow).filter(trustedAggregateSeed);
  const hydrated = markCanonicalPresentation(await canonicalizeTrackRows(db, rows, { seedRows }));
  const dailyRows = hydrated.slice(0, dailyEntries.length);
  const likeRows = hydrated.slice(dailyEntries.length);
  return {
    daily: { ...daily, tracks: Object.fromEntries(dailyEntries.map(([key], index) => [key, dailyRows[index]])) },
    likes: Object.fromEntries(likeEntries.map(([key], index) => [key, likeRows[index]]))
  };
}
__name(hydratePlaybackAggregates, "hydratePlaybackAggregates");

// src/minute-track-write-statements.js
var TRACK_SEEN_CHECKPOINT_MS = 24 * 60 * 6e4;
function checkpointTrackStatement(db, descriptor, observedAt) {
  const conditions = [];
  for (const column of ["isrc", "spotify_id", "stationhead_track_id", "title", "artist"]) {
    if (descriptor[column] != null) conditions.push(`${column} IS NULL`);
  }
  conditions.push("last_seen_at<=?");
  return db.prepare(`UPDATE sh_tracks SET
      isrc=COALESCE(isrc,?),spotify_id=COALESCE(spotify_id,?),
      stationhead_track_id=COALESCE(stationhead_track_id,?),
      title=COALESCE(title,?),artist=COALESCE(artist,?),last_seen_at=MAX(last_seen_at,?)
    WHERE id=? AND (
      ${conditions.join("\n      OR ")}
    )`).bind(
    descriptor.isrc,
    descriptor.spotify_id,
    descriptor.stationhead_track_id,
    descriptor.title,
    descriptor.artist,
    observedAt,
    descriptor.trackId,
    observedAt - TRACK_SEEN_CHECKPOINT_MS
  );
}
__name(checkpointTrackStatement, "checkpointTrackStatement");
function aliasObservationIsFresh(row, trackId, observedAt) {
  if (row?.last_seen_at == null || Number(row.track_id) !== trackId) return false;
  const lastSeen = Number(row.last_seen_at);
  return Number.isFinite(lastSeen) && observedAt - lastSeen < TRACK_SEEN_CHECKPOINT_MS;
}
__name(aliasObservationIsFresh, "aliasObservationIsFresh");

// src/minute-facts-track-descriptor.js
function normalizedIsrc3(value) {
  return text(value)?.toUpperCase() || null;
}
__name(normalizedIsrc3, "normalizedIsrc");
function normalizedLegacyTrack(title, artist) {
  const titleKey = text(title)?.toLowerCase() || "";
  const artistKey = text(artist)?.toLowerCase() || "";
  return titleKey || artistKey ? `${titleKey}${artistKey}` : null;
}
__name(normalizedLegacyTrack, "normalizedLegacyTrack");
var LOOKUP_CHUNK_SIZE = 70;
function chunks2(values, size = LOOKUP_CHUNK_SIZE) {
  return chunks(values, size);
}
__name(chunks2, "chunks");
function unique(values) {
  return [...new Set(values.filter((value) => value !== null && value !== void 0 && value !== ""))];
}
__name(unique, "unique");
function aliasKey(type, value) {
  return `${type}:${value}`;
}
__name(aliasKey, "aliasKey");
function trackAliases(source = {}) {
  const isrc = normalizedIsrc3(source.isrc);
  const spotifyId = text(source.spotifyId ?? source.spotify_id);
  const amazonMusicId = text(
    source.amazonMusicId ?? source.amazon_music_id ?? source.amazonTrackId ?? source.amazon_track_id
  );
  const stationheadId = integerOrNull(source.stationheadId ?? source.stationhead_track_id);
  const legacyId = integerOrNull(source.legacyId ?? source.legacy_track_id);
  const title = text(source.title);
  const artist = text(source.artist ?? source.artist_name);
  const legacyName = normalizedLegacyTrack(title, artist);
  const aliases = [
    isrc ? { type: "isrc", value: isrc } : null,
    spotifyId ? { type: "spotify_id", value: spotifyId } : null,
    stationheadId == null ? null : { type: "stationhead_track_id", value: String(stationheadId) },
    legacyId == null ? null : { type: "legacy_track_id", value: String(legacyId) },
    legacyName ? { type: "legacy_name", value: legacyName } : null,
    amazonMusicId ? { type: "amazon_music_id", value: amazonMusicId } : null
  ].filter(Boolean);
  const seen = /* @__PURE__ */ new Set();
  return aliases.filter((alias) => {
    const key = aliasKey(alias.type, alias.value);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
__name(trackAliases, "trackAliases");
function buildTrackDescriptor(track = {}, details = {}, fallbackPosition = 0) {
  const source = {
    ...track,
    title: text(track.title) || text(details.title),
    artist: text(track.artist ?? track.artist_name) || text(details.artist)
  };
  const aliases = trackAliases(source);
  const canonicalAlias = aliases.find((alias) => alias.type !== "amazon_music_id") || null;
  return {
    ...track,
    position: integerOrNull(track.position) ?? fallbackPosition,
    isrc: normalizedIsrc3(track.isrc),
    spotify_id: text(track.spotify_id),
    amazon_music_id: text(
      track.amazonMusicId ?? track.amazon_music_id ?? track.amazonTrackId ?? track.amazon_track_id
    ),
    stationhead_track_id: integerOrNull(track.stationhead_track_id),
    title: text(source.title),
    artist: text(source.artist),
    aliases,
    canonicalKey: canonicalAlias ? aliasKey(canonicalAlias.type, canonicalAlias.value) : null,
    trackId: null
  };
}
__name(buildTrackDescriptor, "buildTrackDescriptor");

// src/minute-facts-track-resolution.js
var D1_BATCH_SIZE = 35;
var SLOW_STAGE_MS = 250;
async function timedStage(stage, context, operation) {
  const startedAt = Date.now();
  let outcome = "success";
  try {
    return await operation();
  } catch (error) {
    outcome = "error";
    throw error;
  } finally {
    const durationMs = Date.now() - startedAt;
    if (outcome === "error" || durationMs >= SLOW_STAGE_MS) {
      console.log(JSON.stringify({
        event: "minute_fact_stage_timing",
        stage,
        outcome,
        duration_ms: durationMs,
        channel_id: context?.channelId ?? null,
        minute_at: context?.minuteAt ?? null,
        queue_tracks: context?.queueTracks ?? 0,
        revision_id: context?.revisionId ?? null
      }));
    }
  }
}
__name(timedStage, "timedStage");
async function batchRun(db, statements, chunkSize = D1_BATCH_SIZE) {
  for (let index = 0; index < statements.length; index += chunkSize) {
    await db.batch(statements.slice(index, index + chunkSize));
  }
}
__name(batchRun, "batchRun");
function mergeTrackMetadata(metadata, row) {
  const spotifyId = text(row?.spotify_id);
  if (!spotifyId) return;
  const existing = metadata.get(spotifyId) || {};
  metadata.set(spotifyId, {
    spotify_id: spotifyId,
    title: text(existing.title) || text(row?.title),
    artist: text(existing.artist) || text(row?.artist)
  });
}
__name(mergeTrackMetadata, "mergeTrackMetadata");
async function loadTrackMetadataFromDb(db, ids, metadata) {
  if (!db || !ids.length) return metadata;
  for (const part of chunks2(ids)) {
    const placeholders2 = part.map(() => "?").join(",");
    try {
      const result = await db.prepare(`SELECT spotify_id,title,artist FROM sh_track_metadata
        WHERE spotify_id IN (${placeholders2})`).bind(...part).all();
      for (const row of result.results || []) mergeTrackMetadata(metadata, row);
    } catch {
      return metadata;
    }
  }
  return metadata;
}
__name(loadTrackMetadataFromDb, "loadTrackMetadataFromDb");
async function loadTrackMetadata(db, fallbackDb, tracks) {
  const ids = unique((tracks || []).filter((track) => !text(track?.title) || !text(track?.artist ?? track?.artist_name)).map((track) => text(track?.spotify_id)));
  if (!ids.length) return /* @__PURE__ */ new Map();
  const metadata = await loadTrackMetadataFromDb(db, ids, /* @__PURE__ */ new Map());
  if (!fallbackDb || fallbackDb === db) return metadata;
  const incomplete = ids.filter((spotifyId) => {
    const row = metadata.get(spotifyId);
    return !text(row?.title) || !text(row?.artist);
  });
  return loadTrackMetadataFromDb(fallbackDb, incomplete, metadata);
}
__name(loadTrackMetadata, "loadTrackMetadata");
async function loadAliasMap(db, descriptors, observations) {
  const groups = /* @__PURE__ */ new Map();
  for (const descriptor of descriptors) {
    for (const alias of descriptor.aliases) {
      if (!groups.has(alias.type)) groups.set(alias.type, /* @__PURE__ */ new Set());
      groups.get(alias.type).add(alias.value);
    }
  }
  const resultMap = /* @__PURE__ */ new Map();
  for (const [type, valuesSet] of groups) {
    const values = [...valuesSet];
    for (const part of chunks2(values)) {
      const placeholders2 = part.map(() => "?").join(",");
      const result = await db.prepare(`SELECT alias_type,alias_value,track_id,last_seen_at FROM sh_track_aliases
        WHERE alias_type=? AND alias_value IN (${placeholders2})`).bind(type, ...part).all();
      for (const row of result.results || []) {
        const key = aliasKey(row.alias_type, row.alias_value);
        resultMap.set(key, Number(row.track_id));
        observations.set(key, row);
      }
    }
  }
  return resultMap;
}
__name(loadAliasMap, "loadAliasMap");
async function loadTrackColumnMap(db, column, values) {
  const allowed = /* @__PURE__ */ new Set(["canonical_key", "isrc", "spotify_id"]);
  if (!allowed.has(column)) throw new Error(`unsupported track lookup column: ${column}`);
  const resultMap = /* @__PURE__ */ new Map();
  for (const part of chunks2(unique(values))) {
    if (!part.length) continue;
    const placeholders2 = part.map(() => "?").join(",");
    const result = await db.prepare(`SELECT id,${column} AS lookup_value FROM sh_tracks
      WHERE ${column} IN (${placeholders2})`).bind(...part).all();
    for (const row of result.results || []) {
      if (row.lookup_value != null) resultMap.set(String(row.lookup_value), Number(row.id));
    }
  }
  return resultMap;
}
__name(loadTrackColumnMap, "loadTrackColumnMap");
function assignKnownTrackIds(descriptors, maps) {
  for (const descriptor of descriptors) {
    if (descriptor.trackId != null) continue;
    for (const alias of descriptor.aliases) {
      const id = maps.aliases.get(aliasKey(alias.type, alias.value));
      if (Number.isFinite(id)) {
        descriptor.trackId = id;
        break;
      }
    }
    if (descriptor.trackId == null && descriptor.isrc) {
      descriptor.trackId = maps.isrc.get(descriptor.isrc) ?? null;
    }
    if (descriptor.trackId == null && descriptor.spotify_id) {
      descriptor.trackId = maps.spotify.get(descriptor.spotify_id) ?? null;
    }
    if (descriptor.trackId == null && descriptor.canonicalKey) {
      descriptor.trackId = maps.canonical.get(descriptor.canonicalKey) ?? null;
    }
  }
}
__name(assignKnownTrackIds, "assignKnownTrackIds");
async function resolveTracksBulk(db, oldDb, tracks, observedAt, context = {}) {
  if (!Array.isArray(tracks) || !tracks.length) return [];
  const metadata = await timedStage("load_track_metadata", context, () => loadTrackMetadata(db, oldDb, tracks));
  const descriptors = (tracks || []).map((track, index) => buildTrackDescriptor(
    track,
    metadata.get(String(track?.spotify_id || "")) || {},
    index
  ));
  const observations = /* @__PURE__ */ new Map();
  const aliases = await timedStage("load_track_aliases", context, () => loadAliasMap(db, descriptors, observations));
  const emptyMap = /* @__PURE__ */ new Map();
  assignKnownTrackIds(descriptors, { aliases, isrc: emptyMap, spotify: emptyMap, canonical: emptyMap });
  const withoutAliases = descriptors.filter((track) => track.trackId == null);
  const [isrc, spotify, canonical] = await timedStage("load_track_identities", context, () => Promise.all([
    loadTrackColumnMap(db, "isrc", withoutAliases.map((track) => track.isrc)),
    loadTrackColumnMap(db, "spotify_id", withoutAliases.map((track) => track.spotify_id)),
    loadTrackColumnMap(db, "canonical_key", withoutAliases.map((track) => track.canonicalKey))
  ]));
  assignKnownTrackIds(descriptors, { aliases, isrc, spotify, canonical });
  const unresolvedByCanonical = /* @__PURE__ */ new Map();
  for (const descriptor of descriptors) {
    if (descriptor.trackId == null && descriptor.canonicalKey && !unresolvedByCanonical.has(descriptor.canonicalKey)) {
      unresolvedByCanonical.set(descriptor.canonicalKey, descriptor);
    }
  }
  const unresolved = [...unresolvedByCanonical.values()];
  if (unresolved.length) {
    await timedStage("insert_missing_tracks", context, () => batchRun(db, unresolved.map((track) => db.prepare(`INSERT OR IGNORE INTO sh_tracks(
        canonical_key,isrc,spotify_id,stationhead_track_id,title,artist,first_seen_at,last_seen_at
      ) VALUES(?,?,?,?,?,?,?,?)`).bind(
      track.canonicalKey,
      track.isrc,
      track.spotify_id,
      track.stationhead_track_id,
      track.title,
      track.artist,
      observedAt,
      observedAt
    ))));
    const [createdCanonical, createdIsrc, createdSpotify] = await timedStage(
      "reload_inserted_tracks",
      context,
      () => Promise.all([
        loadTrackColumnMap(db, "canonical_key", unresolved.map((track) => track.canonicalKey)),
        loadTrackColumnMap(db, "isrc", unresolved.map((track) => track.isrc)),
        loadTrackColumnMap(db, "spotify_id", unresolved.map((track) => track.spotify_id))
      ])
    );
    assignKnownTrackIds(descriptors, {
      aliases,
      isrc: new Map([...isrc, ...createdIsrc]),
      spotify: new Map([...spotify, ...createdSpotify]),
      canonical: new Map([...canonical, ...createdCanonical])
    });
  }
  const representativeById = /* @__PURE__ */ new Map();
  for (const descriptor of descriptors) {
    if (Number.isFinite(descriptor.trackId) && !representativeById.has(descriptor.trackId)) {
      representativeById.set(descriptor.trackId, descriptor);
    }
  }
  const updates = [...representativeById.values()].map((track) => checkpointTrackStatement(db, track, observedAt));
  const aliasStatements = [];
  const seenAliases = /* @__PURE__ */ new Set();
  for (const descriptor of descriptors) {
    if (!Number.isFinite(descriptor.trackId)) continue;
    for (const alias of descriptor.aliases) {
      const key = aliasKey(alias.type, alias.value);
      if (seenAliases.has(key)) continue;
      seenAliases.add(key);
      if (aliasObservationIsFresh(observations.get(key), descriptor.trackId, observedAt)) continue;
      aliasStatements.push(db.prepare(`INSERT INTO sh_track_aliases(
          alias_type,alias_value,track_id,first_seen_at,last_seen_at
        ) VALUES(?,?,?,?,?) ON CONFLICT(alias_type,alias_value) DO UPDATE SET
          last_seen_at=excluded.last_seen_at
        WHERE excluded.last_seen_at-sh_track_aliases.last_seen_at>=?`).bind(alias.type, alias.value, descriptor.trackId, observedAt, observedAt, TRACK_SEEN_CHECKPOINT_MS));
    }
  }
  await timedStage("update_tracks_and_aliases", context, () => batchRun(db, [...updates, ...aliasStatements]));
  return descriptors;
}
__name(resolveTracksBulk, "resolveTracksBulk");

// src/stationhead-playback-identity.js
function normalizedIdentitySource(track = {}) {
  const key = boundedText(track?.track_key) || stationheadPlaybackTrackKey(track);
  return {
    ...track,
    track_id: integerOrNull(track?.track_id ?? track?.trackId),
    track_key: key,
    isrc: boundedText(track?.isrc)?.toUpperCase() || (key?.startsWith("isrc:") ? key.slice("isrc:".length).toUpperCase() : null),
    spotify_id: boundedText(track?.spotify_id) || (key?.startsWith("spotify:") ? key.slice("spotify:".length) : null),
    stationhead_track_id: integerOrNull(track?.stationhead_track_id) ?? (key?.startsWith("stationhead:") ? integerOrNull(key.slice("stationhead:".length)) : null)
  };
}
__name(normalizedIdentitySource, "normalizedIdentitySource");
function identitySources(tracks, previous) {
  return [
    ...Array.isArray(tracks) ? tracks : [],
    ...previous?.queue || [],
    ...Object.values(previous?.daily?.tracks || {}),
    ...Object.values(previous?.likes || {})
  ].map(normalizedIdentitySource);
}
__name(identitySources, "identitySources");
function canonicalIdMap(sources) {
  const byKey = /* @__PURE__ */ new Map();
  for (const source of sources) {
    const trackId = integerOrNull(source?.track_id);
    const key = boundedText(source?.track_key) || stationheadPlaybackTrackKey(source);
    if (trackId != null && key) byKey.set(key, trackId);
  }
  return byKey;
}
__name(canonicalIdMap, "canonicalIdMap");
function withCanonicalTrackId(track, byKey) {
  const normalized = normalizedIdentitySource(track);
  const direct = integerOrNull(normalized.track_id);
  if (direct != null) return { ...normalized, track_id: direct };
  const resolved = byKey.get(normalized.track_key);
  return resolved == null ? normalized : { ...normalized, track_id: resolved };
}
__name(withCanonicalTrackId, "withCanonicalTrackId");
function canonicalizeDaily(daily, byKey) {
  if (!daily?.period_key) return emptyPlaybackDaily("");
  const tracks = {};
  const unique2 = /* @__PURE__ */ new Set();
  let totalPlays = 0;
  for (const source of Object.values(daily.tracks || {})) {
    const track = withCanonicalTrackId(source, byKey);
    const trackId = integerOrNull(track.track_id);
    const count = Math.max(0, integerOrNull(source?.count) || 0);
    if (trackId == null || count === 0) continue;
    const key = String(trackId);
    const previous = tracks[key] || {};
    tracks[key] = {
      track_id: trackId,
      track_key: track.track_key || previous.track_key || null,
      title: track.title || previous.title || null,
      artist: track.artist || previous.artist || null,
      spotify_id: track.spotify_id || previous.spotify_id || null,
      count: (integerOrNull(previous.count) || 0) + count
    };
    unique2.add(key);
    totalPlays += count;
  }
  return {
    period_key: String(daily.period_key),
    total_plays: totalPlays,
    unique_track_ids: [...unique2],
    tracks
  };
}
__name(canonicalizeDaily, "canonicalizeDaily");
function canonicalizeLikes(likes, byKey) {
  const result = {};
  for (const source of Object.values(likes || {})) {
    const track = withCanonicalTrackId(source, byKey);
    const trackId = integerOrNull(track.track_id);
    if (trackId == null) continue;
    const key = String(trackId);
    const existing = result[key];
    if (existing && (integerOrNull(existing.observed_at) || 0) > (integerOrNull(track.observed_at) || 0)) continue;
    result[key] = { ...track, track_id: trackId };
  }
  return result;
}
__name(canonicalizeLikes, "canonicalizeLikes");
async function canonicalizeStationheadPlayback(catalogDb, metadataDb, tracks, previous, observedAt, { channelId = "stationhead" } = {}) {
  if (!catalogDb?.prepare) throw new Error("MINUTE_DB binding is missing");
  const currentTracks = Array.isArray(tracks) ? tracks : [];
  const sources = identitySources(currentTracks, previous);
  const byKey = canonicalIdMap(sources);
  const unresolvedByKey = /* @__PURE__ */ new Map();
  for (const source of sources) {
    const key = boundedText(source?.track_key) || stationheadPlaybackTrackKey(source);
    if (!key || byKey.has(key) || unresolvedByKey.has(key)) continue;
    unresolvedByKey.set(key, source);
  }
  const unresolved = [...unresolvedByKey.values()];
  if (unresolved.length) {
    const resolved = await resolveTracksBulk(
      catalogDb,
      metadataDb || null,
      unresolved,
      observedAt,
      {
        channelId,
        minuteAt: Math.floor(observedAt / 6e4) * 6e4,
        queueTracks: currentTracks.length,
        revisionId: null
      }
    );
    for (const descriptor of resolved) {
      const trackId = integerOrNull(descriptor?.trackId);
      const key = boundedText(descriptor?.track_key) || stationheadPlaybackTrackKey(descriptor);
      if (trackId != null && key) byKey.set(key, trackId);
    }
  }
  const hydratedTracks = await hydratePlaybackTrackMetadata(
    catalogDb,
    currentTracks.map((track) => withCanonicalTrackId(track, byKey)),
    previous?.queue || []
  );
  const aggregates = await hydratePlaybackAggregates(
    catalogDb,
    canonicalizeDaily(previous?.daily, byKey),
    canonicalizeLikes(previous?.likes, byKey),
    hydratedTracks
  );
  return {
    tracks: hydratedTracks,
    daily: aggregates.daily,
    likes: aggregates.likes
  };
}
__name(canonicalizeStationheadPlayback, "canonicalizeStationheadPlayback");

// src/pages-response-store.js
var LEGACY_ACTIONS_RESPONSE_KEY_PREFIX = "pages-response/actions-v2/";
function normalizedModelKey2(value) {
  const key = String(value || "").trim();
  return key && key.length <= 256 ? key : null;
}
__name(normalizedModelKey2, "normalizedModelKey");
function hexModelKey(value) {
  return [...new TextEncoder().encode(value)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
__name(hexModelKey, "hexModelKey");
function legacyActionsR2ResponseKey(modelKey) {
  const key = normalizedModelKey2(modelKey);
  return key ? `${LEGACY_ACTIONS_RESPONSE_KEY_PREFIX}${hexModelKey(key)}.json` : null;
}
__name(legacyActionsR2ResponseKey, "legacyActionsR2ResponseKey");
function freshEnough2(updatedAt, now, maximumAgeMs) {
  const age = Number(maximumAgeMs);
  return Number.isFinite(updatedAt) && updatedAt >= 0 && !(Number.isFinite(age) && age >= 0 && now - updatedAt > age);
}
__name(freshEnough2, "freshEnough");
function responseFromLegacyEnvelope(envelope, now, maximumAgeMs) {
  if (Number(envelope?.version) !== 1 || typeof envelope?.body !== "string") return null;
  const updatedAt = Number(envelope.updated_at);
  if (!freshEnough2(updatedAt, now, maximumAgeMs)) return null;
  const headers = new Headers(objectValue(envelope.headers) || {});
  headers.set("x-api-source", "legacy-actions-r2");
  headers.set("x-materialized-at", String(updatedAt));
  const cadence = Number(envelope.cadence_seconds);
  if (Number.isFinite(cadence) && cadence > 0) {
    headers.set("x-materialized-cadence-seconds", String(Math.trunc(cadence)));
  }
  return new Response(envelope.body, {
    status: Number(envelope.status) || 200,
    headers
  });
}
__name(responseFromLegacyEnvelope, "responseFromLegacyEnvelope");
async function loadLegacyActionsR2Response(r2, modelKey, now, maximumAgeMs) {
  const key = legacyActionsR2ResponseKey(modelKey);
  if (!key || typeof r2?.get !== "function") return null;
  const object = await r2.get(key);
  if (!object?.body) return null;
  try {
    return responseFromLegacyEnvelope(await object.json(), now, maximumAgeMs);
  } catch {
    return null;
  }
}
__name(loadLegacyActionsR2Response, "loadLegacyActionsR2Response");
async function loadMaterializedResponse(r2, modelKey, now = Date.now(), maximumAgeMs = Number.MAX_SAFE_INTEGER) {
  const canonical = await loadMaterializedR2Response(r2, modelKey, now, maximumAgeMs);
  if (canonical) return canonical;
  if (modelKey === "music-service:kkbox" || modelKey === "amazon-music" || modelKey === "apple-music-playlists") {
    const streamed = await loadMaterializedR2RawFallback(r2, modelKey, now, maximumAgeMs);
    if (streamed) return streamed;
  }
  return loadLegacyActionsR2Response(r2, modelKey, now, maximumAgeMs);
}
__name(loadMaterializedResponse, "loadMaterializedResponse");

// src/stationhead-likes-read-model.js
var STATIONHEAD_LIKES_DEFAULT_CADENCE_MS = 6 * 60 * 6e4;
function integer3(value) {
  if (value == null || typeof value === "string" && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}
__name(integer3, "integer");
function stationheadLikesModelKey(sourceValue2) {
  const source = normalizeStationheadSource(sourceValue2);
  return source ? `track-likes:${source}` : null;
}
__name(stationheadLikesModelKey, "stationheadLikesModelKey");
function stationheadLikeRanking(likes) {
  const rows = Array.isArray(likes) ? likes : Object.values(likes || {});
  const normalized = rows.map((row) => ({
    track_id: integer3(row?.track_id),
    track_key: boundedText(row?.track_key),
    spotify_id: boundedText(row?.spotify_id),
    isrc: boundedText(row?.isrc)?.toUpperCase() || null,
    title: boundedText(row?.title),
    artist: boundedText(row?.artist),
    thumbnail_url: boundedText(row?.thumbnail_url, 2048),
    like_count: integer3(row?.like_count ?? row?.latest_like_count),
    observed_at: integer3(row?.observed_at ?? row?.latest_observed_at)
  })).filter((row) => row.track_id != null && row.like_count != null);
  const latest = /* @__PURE__ */ new Map();
  for (const row of normalized) {
    const previous = latest.get(row.track_id);
    if (!previous || (row.observed_at || 0) >= (previous.observed_at || 0)) latest.set(row.track_id, row);
  }
  return [...latest.values()].sort((left, right) => right.like_count - left.like_count || (right.observed_at || 0) - (left.observed_at || 0) || (left.track_id || 0) - (right.track_id || 0));
}
__name(stationheadLikeRanking, "stationheadLikeRanking");
async function publishStationheadLikesReadModel(r2, source, likes, observedAt = Date.now(), { cadenceMs = STATIONHEAD_LIKES_DEFAULT_CADENCE_MS } = {}) {
  const modelKey = stationheadLikesModelKey(source);
  if (!modelKey || typeof r2?.put !== "function") return { published: false, reason: "r2-unavailable" };
  const now = integer3(observedAt) ?? Date.now();
  const existing = await loadMaterializedR2Json(r2, modelKey);
  const previousAt = integer3(existing?.updated_at);
  if (previousAt != null && now < previousAt) {
    return { published: false, reason: "stale-observation", payload: existing };
  }
  let previousRanking = existing?.ranking || [];
  if (!existing && normalizeStationheadSource(source) === "buddies") {
    const response = await loadMaterializedResponse(r2, "track-history-status");
    const legacy = response?.ok ? await response.json() : null;
    if (legacy?.ok && Array.isArray(legacy.ranking)) previousRanking = legacy.ranking;
  }
  const ranking = stationheadLikeRanking([
    ...previousRanking,
    ...Array.isArray(likes) ? likes : Object.values(likes || {})
  ]);
  const unchanged = JSON.stringify(Array.isArray(existing?.ranking) ? existing.ranking : []) === JSON.stringify(ranking);
  if (unchanged && previousAt != null && now >= previousAt && now - previousAt < cadenceMs) {
    return { published: false, reason: "cadence", payload: existing };
  }
  const latestObservedAt = ranking.reduce(
    (maximum, row) => Math.max(maximum, integer3(row.observed_at) || 0),
    0
  ) || null;
  const payload = {
    ok: true,
    mode: "likes",
    source: normalizeStationheadSource(source),
    updated_at: now,
    ranking_scope: "all-time-latest-counter",
    ranking,
    ranking_summary: {
      track_count: ranking.length,
      latest_observed_at: latestObservedAt
    }
  };
  const saved = await saveMaterializedR2Response(
    r2,
    modelKey,
    JSON.stringify(payload),
    200,
    {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=30, s-maxage=300, stale-while-revalidate=600"
    },
    now,
    Math.max(1, Math.floor(cadenceMs / 1e3)),
    { model_key: modelKey, source: payload.source }
  );
  return { published: Boolean(saved), reason: saved ? "updated" : "r2-unavailable", payload };
}
__name(publishStationheadLikesReadModel, "publishStationheadLikesReadModel");

// src/stationhead-playback-store.js
async function loadStationheadPlaybackState(bucket, key) {
  if (typeof bucket?.get !== "function") return { available: false, state: null };
  try {
    const object = await bucket.get(key);
    if (!object) return { available: true, state: null };
    const value = typeof object.json === "function" ? await object.json() : JSON.parse(await object.text());
    return {
      available: true,
      state: [1, 2].includes(Number(value?.version)) ? value : null
    };
  } catch {
    return { available: false, state: null };
  }
}
__name(loadStationheadPlaybackState, "loadStationheadPlaybackState");
async function saveStationheadPlaybackState(bucket, key, state, observedAt) {
  if (typeof bucket?.put !== "function") return false;
  try {
    await bucket.put(key, JSON.stringify(state), {
      httpMetadata: { contentType: "application/json; charset=utf-8" },
      customMetadata: { version: String(Number(state?.version) || 2), updated_at: String(observedAt) }
    });
    return true;
  } catch {
    return false;
  }
}
__name(saveStationheadPlaybackState, "saveStationheadPlaybackState");
function stationheadPlaybackPlayStatement(db, stationId, track, observedAt, sourceLabel = "Stationhead") {
  const playedAt = integerOrNull(track?.expected_start_at) ?? observedAt;
  const trackId = integerOrNull(track?.track_id);
  if (trackId == null) throw new Error(`${sourceLabel} playback track_id is unresolved`);
  return db.prepare(`INSERT OR IGNORE INTO sh_track_plays(
      event_key,played_at,period_key,station_id,track_id,track_key
    ) VALUES(?,?,?,?,?,?)`).bind(
    track.event_key,
    playedAt,
    stationheadPlaybackPeriodKey(playedAt),
    integerOrNull(stationId),
    trackId,
    track.track_key
  );
}
__name(stationheadPlaybackPlayStatement, "stationheadPlaybackPlayStatement");
function stationheadCompletedDailyStatement(db, daily, observedAt) {
  const row = playbackDailyPublic(daily);
  return db.prepare(`INSERT INTO sh_track_daily_summary(
      period_key,total_plays,unique_tracks,tracks_json,updated_at
    ) VALUES(?,?,?,?,?)
    ON CONFLICT(period_key) DO UPDATE SET
      total_plays=excluded.total_plays,
      unique_tracks=excluded.unique_tracks,
      tracks_json=excluded.tracks_json,
      updated_at=excluded.updated_at
    WHERE excluded.updated_at>=sh_track_daily_summary.updated_at
      AND excluded.total_plays>=sh_track_daily_summary.total_plays`).bind(row.period_key, row.total_plays, row.unique_tracks, JSON.stringify(row.tracks), observedAt);
}
__name(stationheadCompletedDailyStatement, "stationheadCompletedDailyStatement");
async function runStationheadPlaybackStatements(db, statements) {
  if (!statements.length) return;
  if (typeof db?.batch === "function") {
    await db.batch(statements);
    return;
  }
  for (const statement of statements) await statement.run();
}
__name(runStationheadPlaybackStatements, "runStationheadPlaybackStatements");
function planStationheadPlaybackDaily(db, stationId, previousDaily, transitions, observedAt, sourceLabel) {
  const currentKey = stationheadPlaybackPeriodKey(observedAt);
  const firstAt = integerOrNull(transitions[0]?.expected_start_at) ?? observedAt;
  let daily = previousDaily?.period_key ? previousDaily : emptyPlaybackDaily(stationheadPlaybackPeriodKey(firstAt));
  let completedDay = null;
  const completedDays = [];
  const statements = [];
  const complete = /* @__PURE__ */ __name((nextKey) => {
    completedDay = playbackDailyPublic(daily);
    completedDays.push(completedDay);
    statements.push(stationheadCompletedDailyStatement(db, daily, observedAt));
    daily = emptyPlaybackDaily(nextKey);
  }, "complete");
  for (const track of transitions) {
    const playedAt = integerOrNull(track?.expected_start_at) ?? observedAt;
    const nextKey = stationheadPlaybackPeriodKey(playedAt);
    if (daily.period_key !== nextKey) complete(nextKey);
    daily = recordPlaybackDailyTrack(daily, track, playedAt);
    statements.push(stationheadPlaybackPlayStatement(db, stationId, track, observedAt, sourceLabel));
  }
  if (daily.period_key !== currentKey) complete(currentKey);
  return { daily, completedDay, completedDays, statements };
}
__name(planStationheadPlaybackDaily, "planStationheadPlaybackDaily");

// src/ohisama-playback.js
var OHISAMA_PLAYBACK_HOT_STATE_KEY = requireStationheadSourceProfile("ohisama").playbackHotKey;
function publicTrack(track, eventKey, expectedStartAt, current = false) {
  const spotifyId = boundedText(track?.spotify_id);
  return {
    event_key: eventKey,
    track_key: stationheadPlaybackTrackKey(track),
    position: integerOrNull(track?.position),
    queue_track_id: integerOrNull(track?.queue_track_id),
    stationhead_track_id: integerOrNull(track?.stationhead_track_id),
    spotify_id: spotifyId,
    isrc: boundedText(track?.isrc)?.toUpperCase() || null,
    title: boundedText(track?.title || track?.display_title),
    artist: boundedText(track?.artist),
    thumbnail_url: boundedText(track?.thumbnail_url, 2048),
    duration_ms: Math.max(0, integerOrNull(track?.duration_ms) || 0),
    bite_count: integerOrNull(track?.bite_count),
    expected_start_at: integerOrNull(expectedStartAt),
    ...spotifyId ? { spotify_url: `https://open.spotify.com/track/${spotifyId}` } : {},
    ...current ? { is_current: true } : {}
  };
}
__name(publicTrack, "publicTrack");
function resolveOhisamaPlaybackWindow(channel, stationId, observedAt) {
  const sourceQueue = extractQueue(channel, stationId);
  const tracks = Array.isArray(sourceQueue?.tracks) ? sourceQueue.tracks : [];
  if (!sourceQueue || !tracks.length) {
    return {
      queue: [],
      queue_status: null,
      queue_revision: ""
    };
  }
  const queue = materializeCurrentPlaybackWindow(sourceQueue, observedAt, 6);
  const sourceStart = integerOrNull(queue?.source_start_time ?? sourceQueue.start_time);
  const paused = Boolean(queue?.is_paused);
  const visible = (Array.isArray(queue?.tracks) ? queue.tracks : []).map((track, offset) => {
    const position = integerOrNull(track?.position) ?? offset;
    const identity = stationheadPlaybackTrackKey(track) || `position:${position}`;
    const eventKey = [
      queue.queue_id ?? "",
      sourceStart ?? "",
      position,
      track.queue_track_id ?? "",
      identity
    ].join(":");
    return publicTrack(track, eventKey, track?.expected_start_at, offset === 0);
  });
  const current = visible[0] || null;
  const duration = Math.max(0, integerOrNull(current?.duration_ms) || 0);
  const currentStart = integerOrNull(current?.expected_start_at);
  const progressMs = currentStart == null ? 0 : Math.max(0, duration ? Math.min(duration, observedAt - currentStart) : 0);
  const remainingTotal = Math.max(0, integerOrNull(queue?.total_track_count) || visible.length);
  const currentPosition = integerOrNull(current?.position) ?? 0;
  return {
    queue: visible,
    queue_status: {
      is_paused: paused,
      playing: visible.length > 0 && !paused,
      current_index: visible.length ? 0 : -1,
      progress_ms: progressMs,
      anchor_at: currentStart ?? observedAt - progressMs,
      total_items: remainingTotal,
      returned_items: visible.length,
      loaded_items: visible.length,
      has_more: remainingTotal > visible.length
    },
    queue_revision: `${queue.queue_id ?? ""}:${sourceStart ?? ""}:${currentPosition}:${visible.length}`
  };
}
__name(resolveOhisamaPlaybackWindow, "resolveOhisamaPlaybackWindow");
function likeStatements(db, stationId, track, observedAt) {
  const count = integerOrNull(track?.bite_count);
  const trackId = integerOrNull(track?.track_id);
  if (trackId == null || count == null) return [];
  const current = db.prepare(`INSERT OR REPLACE INTO sh_track_like_current(
      station_id,track_id,track_key,spotify_id,isrc,title,artist,like_count,observed_at
    ) VALUES(?,?,?,?,?,?,?,?,?)`).bind(
    stationId,
    trackId,
    track.track_key,
    track.spotify_id || null,
    track.isrc || null,
    track.title || null,
    track.artist || null,
    count,
    observedAt
  );
  const observation = db.prepare(`INSERT OR REPLACE INTO sh_track_like_observations(
      station_id,track_id,track_key,spotify_id,isrc,title,artist,like_count,observed_at
    ) VALUES(?,?,?,?,?,?,?,?,?)`).bind(
    stationId,
    trackId,
    track.track_key,
    track.spotify_id || null,
    track.isrc || null,
    track.title || null,
    track.artist || null,
    count,
    observedAt
  );
  return [current, observation];
}
__name(likeStatements, "likeStatements");
async function captureOhisamaPlayback(env, channel, collection, observedAt = Date.now()) {
  const db = env?.OHISAMA_DB;
  const catalogDb = env?.MINUTE_DB;
  const bucket = env?.PAGES_RESPONSE_R2;
  if (!db?.prepare) throw new Error("OHISAMA_DB binding is missing");
  if (!catalogDb?.prepare) throw new Error("MINUTE_DB binding is missing");
  const stationId = integerOrNull(collection?.station_id);
  const playback = resolveOhisamaPlaybackWindow(channel, stationId, observedAt);
  const loaded = await loadStationheadPlaybackState(bucket, OHISAMA_PLAYBACK_HOT_STATE_KEY);
  if (!loaded.available) {
    return {
      ...playback,
      transitions_written: 0,
      like_changes_written: 0,
      likes_published: false,
      state_saved: false,
      skipped: true,
      reason: "playback-r2-unavailable"
    };
  }
  const previous = loaded.state;
  const previousAt = integerOrNull(previous?.updated_at);
  if (previousAt != null && previousAt > observedAt) {
    return {
      ...playback,
      transitions_written: 0,
      like_changes_written: 0,
      likes_published: false,
      state_saved: false,
      skipped: true,
      reason: "stale-playback-observation"
    };
  }
  const canonicalState = await canonicalizeStationheadPlayback(
    catalogDb,
    null,
    playback.queue,
    previous,
    observedAt,
    { channelId: "ohisama" }
  );
  playback.queue = canonicalState.tracks;
  const transitions = transitionedStationheadTracks(previous?.queue, playback.queue, {
    previousObservedAt: previous?.updated_at,
    observedAt,
    previousPaused: Boolean(previous?.queue_status?.is_paused),
    currentPaused: Boolean(playback?.queue_status?.is_paused)
  });
  const { daily, completedDay, completedDays, statements } = planStationheadPlaybackDaily(
    db,
    stationId,
    canonicalState.daily,
    transitions,
    observedAt,
    "Ohisama"
  );
  const likes = canonicalState.likes;
  for (const track of playback.queue) {
    const trackId = integerOrNull(track?.track_id);
    if (trackId == null || integerOrNull(track?.bite_count) == null) continue;
    const key = String(trackId);
    const previousLike = likes[key];
    if (integerOrNull(previousLike?.like_count) === integerOrNull(track.bite_count)) continue;
    likes[key] = {
      track_id: trackId,
      track_key: track.track_key || previousLike?.track_key || null,
      spotify_id: track.spotify_id || previousLike?.spotify_id || null,
      isrc: track.isrc || previousLike?.isrc || null,
      title: track.title || previousLike?.title || null,
      artist: track.artist || previousLike?.artist || null,
      like_count: integerOrNull(track.bite_count),
      observed_at: observedAt
    };
    statements.push(...likeStatements(db, stationId, track, observedAt));
  }
  await runStationheadPlaybackStatements(db, statements);
  const likesPublication = await publishStationheadLikesReadModel(
    bucket,
    "ohisama",
    likes,
    observedAt
  ).catch((error) => {
    console.warn(JSON.stringify({
      event: "ohisama_likes_publication_failed",
      error: String(error?.message || error).slice(0, 500)
    }));
    return { published: false, reason: "error" };
  });
  for (const day of completedDays) {
    await publishStationheadPlaybackDay(bucket, "ohisama", day, observedAt);
  }
  if (transitions.length || completedDay) {
    await publishStationheadPlaybackDay(bucket, "ohisama", playbackDailyPublic(daily), observedAt);
  }
  const state = {
    version: 2,
    updated_at: observedAt,
    station_id: stationId,
    queue: playback.queue,
    queue_status: playback.queue_status,
    queue_revision: playback.queue_revision,
    daily,
    likes
  };
  await saveStationheadPlaybackState(bucket, OHISAMA_PLAYBACK_HOT_STATE_KEY, state, observedAt);
  return {
    ...playback,
    daily: playbackDailyPublic(daily),
    completed_day: completedDay,
    likes: Object.values(likes).sort((left, right) => (integerOrNull(right.like_count) || 0) - (integerOrNull(left.like_count) || 0)),
    transitions_written: transitions.length,
    like_changes_written: statements.length - transitions.length - completedDays.length,
    likes_published: Boolean(likesPublication?.published)
  };
}
__name(captureOhisamaPlayback, "captureOhisamaPlayback");

// src/stationhead-read-model-state.js
function stationheadReadModelDescriptor(sourceValue2) {
  const profile = stationheadSourceProfile(sourceValue2);
  if (!profile) return null;
  return {
    source: profile.source,
    modelKey: stationheadReadModelKey(profile.source),
    hotKey: profile.readModelHotKey
  };
}
__name(stationheadReadModelDescriptor, "stationheadReadModelDescriptor");
async function readStationheadJsonObject(bucket, key) {
  if (!key) return null;
  if (typeof bucket?.get !== "function") {
    throw new Error("Stationhead read-model R2 binding is missing");
  }
  const object = await bucket.get(key);
  if (!object) return null;
  try {
    if (typeof object.json === "function") return await object.json();
    if (typeof object.text === "function") return JSON.parse(await object.text());
    return null;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}
__name(readStationheadJsonObject, "readStationheadJsonObject");
async function loadStationheadReadModelState(bucket, {
  source = null,
  hotKey = stationheadReadModelDescriptor(source)?.hotKey,
  modelKey = stationheadReadModelDescriptor(source)?.modelKey,
  upgrade = /* @__PURE__ */ __name((value) => value, "upgrade"),
  acceptPublic = /* @__PURE__ */ __name(() => true, "acceptPublic")
} = {}) {
  const hot = await readStationheadJsonObject(bucket, hotKey);
  if (Number(hot?.version) === 1) {
    const payload = upgrade(hot?.payload);
    if (payload) return { payload, source: "hot" };
  }
  if (!modelKey) return { payload: null, source: "none" };
  const publicPayload = await loadMaterializedR2Json(bucket, modelKey);
  const upgraded = upgrade(publicPayload);
  if (!upgraded || !acceptPublic(publicPayload, upgraded)) return { payload: null, source: "none" };
  return { payload: upgraded, source: "public" };
}
__name(loadStationheadReadModelState, "loadStationheadReadModelState");
async function saveStationheadReadModelHotState(bucket, hotKey, payload, updatedAt, { modelKey = null, source = null } = {}) {
  const descriptor = stationheadReadModelDescriptor(source);
  const activeHotKey = hotKey || descriptor?.hotKey;
  const activeModelKey = modelKey || descriptor?.modelKey;
  if (!activeHotKey || typeof bucket?.put !== "function") return false;
  await bucket.put(activeHotKey, JSON.stringify({
    version: 1,
    updated_at: updatedAt,
    payload
  }), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
    customMetadata: {
      version: "1",
      updated_at: String(updatedAt),
      ...activeModelKey ? { model_key: String(activeModelKey) } : {},
      ...descriptor?.source ? { source: descriptor.source } : {}
    }
  });
  return true;
}
__name(saveStationheadReadModelHotState, "saveStationheadReadModelHotState");
async function publishStationheadReadModel(bucket, sourceValue2, payload, updatedAt, { headers = {}, metadata = {} } = {}) {
  const profile = stationheadSourceProfile(sourceValue2);
  if (!profile) throw new Error(`unsupported Stationhead source: ${String(sourceValue2 || "<empty>")}`);
  return saveMaterializedR2Response(
    bucket,
    profile.modelKey,
    JSON.stringify(payload),
    200,
    headers,
    updatedAt,
    profile.publicationCadenceSeconds,
    { ...metadata, model_key: profile.modelKey }
  );
}
__name(publishStationheadReadModel, "publishStationheadReadModel");

// src/ohisama-publication-cadence.js
var OHISAMA_PROFILE = requireStationheadSourceProfile("ohisama");
var OHISAMA_MODEL_KEY = OHISAMA_PROFILE.modelKey;
var OHISAMA_CURRENT_CADENCE_MS = 5 * MINUTE_MS;
var OHISAMA_HISTORY_CADENCE_MS = 24 * 60 * MINUTE_MS;
var DEFAULT_HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=30, s-maxage=300, stale-while-revalidate=600",
  "x-content-type-options": "nosniff",
  vary: "accept-encoding"
});
var SECTION_CADENCE_MS = Object.freeze({
  current: OHISAMA_CURRENT_CADENCE_MS,
  history: OHISAMA_HISTORY_CADENCE_MS
});
async function loadOhisamaPublicationSnapshot(r2) {
  const payload = await loadMaterializedR2Json(r2, OHISAMA_MODEL_KEY).catch(() => null);
  return payload?.model === OHISAMA_MODEL_KEY ? payload : null;
}
__name(loadOhisamaPublicationSnapshot, "loadOhisamaPublicationSnapshot");
function previousSectionTimestamp(previous, section, now) {
  const explicit = integer2(previous?.section_updated_at?.[section]);
  if (explicit != null && explicit > 0) return explicit;
  const fallback = integer2(previous?.updated_at);
  if (fallback != null && fallback > 0) return fallback;
  return integer2(now);
}
__name(previousSectionTimestamp, "previousSectionTimestamp");
function ohisamaSectionDue(previous, section, now = Date.now()) {
  if (!previous) return true;
  if (section === "current") return true;
  const cadence = SECTION_CADENCE_MS[section];
  if (!Number.isFinite(cadence) || cadence <= 0) return true;
  const timestamp = integer2(now);
  const previousAt = previousSectionTimestamp(previous, section, timestamp);
  if (timestamp == null || previousAt == null || previousAt > timestamp) return true;
  if (section === "history" && Math.floor(timestamp / cadence) !== Math.floor(previousAt / cadence)) return true;
  return timestamp - previousAt >= cadence;
}
__name(ohisamaSectionDue, "ohisamaSectionDue");
function preserved(previous, key, fallback) {
  return previous && Object.prototype.hasOwnProperty.call(previous, key) ? previous[key] : fallback;
}
__name(preserved, "preserved");
function buildOhisamaCadencedPayload(currentPayload, previousPayload, playback, collection, observedAt = Date.now()) {
  if (!currentPayload || currentPayload.model !== OHISAMA_MODEL_KEY) {
    throw new Error("ohisama current read model is missing");
  }
  const timestamp = integer2(observedAt);
  if (timestamp == null) throw new Error("ohisama publication timestamp is invalid");
  const historyDue = ohisamaSectionDue(previousPayload, "history", timestamp);
  const previousHistoryAt = previousSectionTimestamp(previousPayload, "history", timestamp);
  const next = {
    ...currentPayload,
    updated_at: timestamp,
    latest: {
      ...currentPayload.latest || {},
      host_handle: collection?.host_handle || currentPayload.latest?.host_handle || previousPayload?.latest?.host_handle || null
    },
    queue: playback?.queue || currentPayload.queue || previousPayload?.queue || [],
    queue_status: playback?.queue_status || currentPayload.queue_status || previousPayload?.queue_status || null,
    queue_revision: playback?.queue_revision || currentPayload.queue_revision || previousPayload?.queue_revision || ""
  };
  if (!historyDue && previousPayload) {
    next.daily = preserved(previousPayload, "daily", currentPayload.daily || []);
    next.weekly = preserved(previousPayload, "weekly", currentPayload.weekly || []);
  }
  const currentDay = new Date(timestamp).toISOString().slice(0, 10);
  next.daily = (next.daily || []).filter((row) => String(row.period_key || "") < currentDay);
  const monday = new Date(timestamp);
  monday.setUTCHours(0, 0, 0, 0);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const currentWeek = monday.toISOString().slice(0, 10);
  next.weekly = (next.weekly || []).filter((row) => String(row.period_key || "") < currentWeek);
  delete next.played_tracks;
  delete next.played_history;
  delete next.likes;
  next.section_updated_at = {
    ...previousPayload?.section_updated_at || {},
    current: timestamp,
    history: historyDue ? timestamp : previousHistoryAt
  };
  return {
    payload: next,
    refreshed: {
      current: true,
      history: historyDue
    }
  };
}
__name(buildOhisamaCadencedPayload, "buildOhisamaCadencedPayload");
async function mergeOhisamaPlaybackReadModelWithCadence(env, playback, collection, observedAt = Date.now(), previousPayload = null, currentPayloadOverride = null) {
  const bucket = env?.PAGES_RESPONSE_R2;
  if (typeof bucket?.get !== "function" || typeof bucket?.put !== "function") {
    return { published: false, refreshed: {} };
  }
  const currentPayload = currentPayloadOverride?.model === OHISAMA_MODEL_KEY ? currentPayloadOverride : await loadOhisamaPublicationSnapshot(bucket);
  if (!currentPayload) return { published: false, refreshed: {} };
  const publishedAt = integer2(previousPayload?.updated_at);
  const modelAt = integer2(currentPayload?.updated_at);
  if (Math.max(publishedAt ?? -Infinity, modelAt ?? -Infinity) > integer2(observedAt)) {
    return { published: false, refreshed: {}, reason: "stale-observation" };
  }
  const built = buildOhisamaCadencedPayload(
    currentPayload,
    previousPayload,
    playback,
    collection,
    observedAt
  );
  const saved = await publishStationheadReadModel(bucket, "ohisama", built.payload, integer2(observedAt), {
    headers: DEFAULT_HEADERS
  });
  if (!saved) return { published: false, refreshed: {} };
  return {
    published: true,
    refreshed: built.refreshed,
    section_updated_at: built.payload.section_updated_at
  };
}
__name(mergeOhisamaPlaybackReadModelWithCadence, "mergeOhisamaPlaybackReadModelWithCadence");

// src/stationhead-minute-facts-reader.js
var GAP_QUERIES = Object.freeze({
  buddies: `SELECT
      facts.channel_id,context.station_id,facts.minute_at,facts.observed_at,facts.is_broadcasting,
      facts.listener_count,facts.online_member_count,facts.total_member_count,facts.guest_count,
      facts.reported_total_listens,facts.reported_current_stream_count,context.broadcast_start_time
    FROM sh_minute_facts facts
    LEFT JOIN sh_minute_fact_context context ON context.fact_id=facts.id
    WHERE facts.channel_id=? AND facts.minute_at>? AND facts.minute_at<?
    ORDER BY facts.minute_at ASC,facts.id ASC`,
  ohisama: `SELECT
      channel_id,station_id,is_broadcasting,observed_at,
      online_member_count,total_member_count,reported_current_stream_count
    FROM sh_minute_facts
    WHERE channel_id=? AND observed_at>? AND observed_at<?
    ORDER BY observed_at ASC,id ASC`
});
async function loadStationheadMinuteFactGapRows(db, source, channelId, after, before) {
  const query = GAP_QUERIES[source];
  if (!query) throw new Error(`unsupported Stationhead fact source: ${String(source)}`);
  if (typeof db?.prepare !== "function") throw new Error(`D1 binding missing for ${source} fact recovery`);
  const result = await db.prepare(query).bind(channelId, after, before).all();
  return Array.isArray(result?.results) ? result.results : [];
}
__name(loadStationheadMinuteFactGapRows, "loadStationheadMinuteFactGapRows");

// src/stationhead-period-summary-store.js
var COLUMNS = Object.freeze([
  "period_key",
  "period_start",
  "period_end",
  "sample_count",
  "listener_avg",
  "listener_min",
  "listener_max",
  "stream_start",
  "stream_end",
  "stream_growth",
  "member_start",
  "member_end",
  "member_growth",
  "updated_at"
]);
var TABLES = Object.freeze({
  daily: Object.freeze({ name: "sh_daily_summary", condition: ">" }),
  weekly: Object.freeze({ name: "sh_weekly_summary", condition: ">=" })
});
async function upsertStationheadPeriodSummary(db, period, row) {
  const table = TABLES[period];
  if (!table) throw new Error(`unsupported Stationhead summary period: ${String(period)}`);
  if (!row?.period_key) return false;
  if (typeof db?.prepare !== "function") throw new Error("Stationhead summary D1 binding missing");
  const sql = `INSERT INTO ${table.name}(${COLUMNS.join(",")})
    VALUES(${COLUMNS.map(() => "?").join(",")})
    ON CONFLICT(period_key) DO UPDATE SET
      ${COLUMNS.slice(1).map((column) => `${column}=excluded.${column}`).join(",\n      ")}
    WHERE excluded.updated_at${table.condition}${table.name}.updated_at
      AND (
        ${COLUMNS.slice(1, -1).map((column) => `excluded.${column} IS NOT ${table.name}.${column}`).join("\n        OR ")}
      )`;
  const values = COLUMNS.map((column) => column === "updated_at" ? row.updated_at ?? row.period_end : row[column]);
  await db.prepare(sql).bind(...values).run();
  return true;
}
__name(upsertStationheadPeriodSummary, "upsertStationheadPeriodSummary");

// src/ohisama-read-model.js
var OHISAMA_SOURCE = "ohisama";
var OHISAMA_PROFILE2 = requireStationheadSourceProfile(OHISAMA_SOURCE);
var OHISAMA_PAGES_MODEL_KEY = OHISAMA_PROFILE2.modelKey;
var INCREMENTAL_GAP_LIMIT_MS = STATIONHEAD_READ_MODEL_INCREMENTAL_GAP_MS;
var RECOVERY_GAP_LIMIT_MS = STATIONHEAD_READ_MODEL_RECOVERY_GAP_MS;
var OHISAMA_READ_MODEL_HOT_STATE_KEY = OHISAMA_PROFILE2.readModelHotKey;
function validPayload(payload) {
  return Boolean(payload && payload.model === OHISAMA_PAGES_MODEL_KEY && Array.isArray(payload.history_24h) && Array.isArray(payload.daily));
}
__name(validPayload, "validPayload");
function upgradeLegacyPayload(payload) {
  if (!validPayload(payload)) return null;
  if (Array.isArray(payload.weekly) && (payload.weekly.length || !payload.daily.length)) return payload;
  return {
    ...payload,
    weekly: rollupStationheadWeekly(payload.daily, integerOrNull(payload.updated_at) ?? Date.now())
  };
}
__name(upgradeLegacyPayload, "upgradeLegacyPayload");
async function loadExistingPayload(r2) {
  const loaded = await loadStationheadReadModelState(r2, {
    hotKey: OHISAMA_READ_MODEL_HOT_STATE_KEY,
    modelKey: OHISAMA_PAGES_MODEL_KEY,
    upgrade: upgradeLegacyPayload,
    acceptPublic: /* @__PURE__ */ __name((payload) => !payload?.section_updated_at, "acceptPublic")
  });
  return loaded.payload;
}
__name(loadExistingPayload, "loadExistingPayload");
function saveHotPayload(r2, payload, updatedAt) {
  return saveStationheadReadModelHotState(
    r2,
    OHISAMA_READ_MODEL_HOT_STATE_KEY,
    payload,
    updatedAt,
    { modelKey: OHISAMA_PAGES_MODEL_KEY }
  );
}
__name(saveHotPayload, "saveHotPayload");
function lastHistoryObservedAt(payload) {
  const history = Array.isArray(payload?.history_24h) ? payload.history_24h : [];
  return integerOrNull(history.at(-1)?.observed_at);
}
__name(lastHistoryObservedAt, "lastHistoryObservedAt");
var persistDailySummary = /* @__PURE__ */ __name((db, row) => upsertStationheadPeriodSummary(db, "daily", row), "persistDailySummary");
var persistWeeklySummary = /* @__PURE__ */ __name((db, row) => upsertStationheadPeriodSummary(db, "weekly", row), "persistWeeklySummary");
function mergeDailyRow(existingRows, currentRow) {
  const normalizedCurrent = normalizeStationheadDaily([currentRow])[0];
  if (!normalizedCurrent?.period_key) return Array.isArray(existingRows) ? existingRows : [];
  const key = normalizedCurrent.period_key;
  const result = [];
  let inserted = false;
  for (const row of Array.isArray(existingRows) ? existingRows : []) {
    if (String(row?.period_key || "") === key) continue;
    if (!inserted && String(row?.period_key || "") < key) {
      result.push(normalizedCurrent);
      inserted = true;
    }
    result.push(row);
  }
  if (!inserted) result.push(normalizedCurrent);
  return result;
}
__name(mergeDailyRow, "mergeDailyRow");
function dailyRowsForWeek(dailyRows, key) {
  const weekStart2 = Date.parse(`${key}T00:00:00Z`);
  if (!Number.isFinite(weekStart2)) return [];
  const weekEnd = weekStart2 + 7 * DAY_MS2;
  const rows = [];
  for (const row of Array.isArray(dailyRows) ? dailyRows : []) {
    const start = integerOrNull(row?.period_start) ?? (/^\d{4}-\d{2}-\d{2}$/.test(String(row?.period_key || "")) ? Date.parse(`${row.period_key}T00:00:00Z`) : null);
    if (start == null) continue;
    if (start < weekStart2) break;
    if (start < weekEnd) rows.push(row);
  }
  return rows;
}
__name(dailyRowsForWeek, "dailyRowsForWeek");
function mergeAffectedWeeklyRows(existingWeekly, dailyRows, affectedWeekKeys, updatedAt) {
  const affected = new Set([...affectedWeekKeys].filter(Boolean));
  if (!affected.size) return Array.isArray(existingWeekly) ? existingWeekly : [];
  const replacements = [];
  for (const key of affected) {
    const rows = dailyRowsForWeek(dailyRows, key);
    if (rows.length) replacements.push(...rollupStationheadWeekly(rows, updatedAt));
  }
  replacements.sort((left2, right2) => String(right2.period_key).localeCompare(String(left2.period_key)));
  const retained = (Array.isArray(existingWeekly) ? existingWeekly : []).filter((row) => !affected.has(String(row?.period_key || "")));
  const merged = [];
  let left = 0;
  let right = 0;
  while (left < replacements.length && right < retained.length) {
    if (String(replacements[left].period_key) >= String(retained[right].period_key)) {
      merged.push(replacements[left++]);
    } else {
      merged.push(retained[right++]);
    }
  }
  return merged.concat(replacements.slice(left), retained.slice(right));
}
__name(mergeAffectedWeeklyRows, "mergeAffectedWeeklyRows");
async function rebuildDaySummary(db, channelId, start, updatedAt) {
  const end = start + DAY_MS2;
  const summary = await db.prepare(`WITH day_rows AS (
      SELECT
        id,minute_at,online_member_count,total_member_count,
        reported_current_stream_count AS stream_count,
        ROW_NUMBER() OVER (ORDER BY minute_at ASC,id ASC) AS first_rank,
        ROW_NUMBER() OVER (ORDER BY minute_at DESC,id DESC) AS last_rank
      FROM sh_minute_facts
      WHERE channel_id=? AND minute_at>=? AND minute_at<?
    )
    SELECT
      COUNT(*) AS row_count,
      COUNT(online_member_count) AS sample_count,
      AVG(online_member_count) AS listener_avg,
      MIN(online_member_count) AS listener_min,
      MAX(online_member_count) AS listener_max,
      MAX(CASE WHEN first_rank=1 THEN stream_count END) AS stream_start,
      MAX(CASE WHEN last_rank=1 THEN stream_count END) AS stream_end,
      MAX(CASE WHEN first_rank=1 THEN total_member_count END) AS member_start,
      MAX(CASE WHEN last_rank=1 THEN total_member_count END) AS member_end
    FROM day_rows`).bind(channelId, start, end).first();
  if (!summary || Number(summary.row_count || 0) < 1) return null;
  const streamStart = integerOrNull(summary.stream_start);
  const streamEnd = integerOrNull(summary.stream_end);
  const memberStart = integerOrNull(summary.member_start);
  const memberEnd = integerOrNull(summary.member_end);
  return {
    period_key: periodKey(start),
    period_start: start,
    period_end: end,
    sample_count: integerOrNull(summary.sample_count) ?? 0,
    listener_avg: finiteNumber(summary.listener_avg),
    listener_min: integerOrNull(summary.listener_min),
    listener_max: integerOrNull(summary.listener_max),
    stream_start: streamStart,
    stream_end: streamEnd,
    stream_growth: streamStart == null || streamEnd == null ? null : streamEnd - streamStart,
    member_start: memberStart,
    member_end: memberEnd,
    member_growth: memberStart == null || memberEnd == null ? null : memberEnd - memberStart,
    updated_at: integerOrNull(updatedAt)
  };
}
__name(rebuildDaySummary, "rebuildDaySummary");
async function loadHistory(db, channelId, observedAt) {
  const result = await db.prepare(`SELECT
      observed_at,online_member_count,total_member_count,reported_current_stream_count
    FROM sh_minute_facts
    WHERE channel_id=? AND observed_at>=? AND observed_at<=?
    ORDER BY observed_at ASC,id ASC`).bind(channelId, observedAt - 2 * DAY_MS2, observedAt).all();
  return result?.results || [];
}
__name(loadHistory, "loadHistory");
async function loadCompletedDaily(db, currentDayStart) {
  const result = await db.prepare(`SELECT
      period_key,period_start,period_end,sample_count,
      listener_avg,listener_min,listener_max,
      stream_start,stream_end,stream_growth,
      member_start,member_end,member_growth
    FROM sh_daily_summary
    WHERE period_start<?
    ORDER BY period_key DESC`).bind(currentDayStart).all();
  return result?.results || [];
}
__name(loadCompletedDaily, "loadCompletedDaily");
function payloadCurrentDaily(payload, observedAt) {
  const key = periodKey(observedAt);
  return (Array.isArray(payload?.daily) ? payload.daily : []).find((row) => String(row?.period_key || "") === key) || null;
}
__name(payloadCurrentDaily, "payloadCurrentDaily");
function completedRowAtRollover(payload, observedAt) {
  const currentStart = dayStart(observedAt);
  return (Array.isArray(payload?.daily) ? payload.daily : []).filter((row) => integerOrNull(row?.period_start) != null && integerOrNull(row.period_start) < currentStart).sort((left, right) => integerOrNull(right.period_start) - integerOrNull(left.period_start))[0] || null;
}
__name(completedRowAtRollover, "completedRowAtRollover");
async function applyObservation(payload, collection, observedAt, db) {
  const existingCurrent = payloadCurrentDaily(payload, observedAt);
  let dailyPersisted = false;
  let weeklyPersisted = false;
  const completed = !existingCurrent ? completedRowAtRollover(payload, observedAt) : null;
  if (completed) {
    dailyPersisted = await persistDailySummary(db, completed);
    const completedWeekKey = stationheadUtcWeekKey(integerOrNull(completed.period_start));
    const completedWeek = rollupStationheadWeekly(
      dailyRowsForWeek(payload.daily, completedWeekKey),
      observedAt
    )[0];
    if (completedWeek) weeklyPersisted = await persistWeeklySummary(db, completedWeek);
  }
  const previousAt = lastHistoryObservedAt(payload);
  const sameBucket = previousAt != null && stationheadFiveMinuteBucket(previousAt) === stationheadFiveMinuteBucket(observedAt);
  const dailyRow = sameBucket ? existingCurrent : nextStationheadDailySummary(existingCurrent, collection, observedAt);
  const daily = dailyRow ? mergeDailyRow(payload.daily, dailyRow) : payload.daily;
  const affectedWeekKeys = /* @__PURE__ */ new Set();
  if (dailyRow?.period_start != null) affectedWeekKeys.add(stationheadUtcWeekKey(integerOrNull(dailyRow.period_start)));
  if (completed?.period_start != null) affectedWeekKeys.add(stationheadUtcWeekKey(integerOrNull(completed.period_start)));
  const weekly = mergeAffectedWeeklyRows(payload.weekly, daily, affectedWeekKeys, observedAt);
  return {
    payload: {
      ...payload,
      updated_at: observedAt,
      latest: stationheadAggregateReadModelPayload(OHISAMA_SOURCE, collection, [], [], observedAt).latest,
      history_24h: rollStationheadHistory(payload.history_24h, collection, observedAt),
      previous_day_history: previousStationheadHistory(
        payload.previous_day_history,
        payload.history_24h,
        observedAt
      ),
      daily,
      weekly
    },
    dailyPersisted,
    weeklyPersisted
  };
}
__name(applyObservation, "applyObservation");
async function bootstrapPayload(db, collection, channelId, observedAt) {
  const currentStart = dayStart(observedAt);
  const previousStart = currentStart - DAY_MS2;
  const previous = await rebuildDaySummary(db, channelId, previousStart, currentStart);
  if (previous) await persistDailySummary(db, previous);
  const [historyRows, completedDaily, currentDaily] = await Promise.all([
    loadHistory(db, channelId, observedAt),
    loadCompletedDaily(db, currentStart),
    rebuildDaySummary(db, channelId, currentStart, observedAt)
  ]);
  const dailyRows = currentDaily ? mergeStationheadDailyRows(completedDaily, currentDaily) : completedDaily;
  const weeklyRows = rollupStationheadWeekly(dailyRows, observedAt);
  for (const row of weeklyRows) await persistWeeklySummary(db, row);
  return {
    ...stationheadAggregateReadModelPayload(
      OHISAMA_SOURCE,
      collection,
      historyRows.filter((row) => integerOrNull(row?.observed_at) >= observedAt - DAY_MS2),
      dailyRows,
      observedAt
    ),
    previous_day_history: previousStationheadHistory([], historyRows, observedAt),
    weekly: weeklyRows
  };
}
__name(bootstrapPayload, "bootstrapPayload");
async function refreshOhisamaReadModel(env, collection, now = Date.now()) {
  const db = env?.OHISAMA_DB;
  if (!db?.prepare) throw new Error("OHISAMA_DB binding is missing");
  const channelId = integerOrNull(collection?.channel_id);
  const observedAt = integerOrNull(collection?.observed_at ?? now);
  if (channelId == null || observedAt == null) throw new Error("ohisama collection identity is missing");
  const existingPayload = await loadExistingPayload(env?.PAGES_RESPONSE_R2);
  if (existingPayload && !Array.isArray(existingPayload.previous_day_history)) {
    const history = await loadHistory(db, channelId, observedAt);
    existingPayload.previous_day_history = previousStationheadHistory([], history, observedAt);
  }
  let payload;
  let mode = "bootstrap";
  let dailyPersisted = false;
  let weeklyPersisted = false;
  let recoveryRows = 0;
  const previousAt = lastHistoryObservedAt(existingPayload);
  const latestStateAt = integerOrNull(existingPayload?.updated_at);
  if (Math.max(previousAt ?? -Infinity, latestStateAt ?? -Infinity) > observedAt) {
    return {
      published: false,
      skipped: true,
      reason: "stale-observation",
      mode: "stale",
      model_key: OHISAMA_PAGES_MODEL_KEY,
      updated_at: Math.max(previousAt ?? -Infinity, latestStateAt ?? -Infinity),
      payload: existingPayload
    };
  }
  if (existingPayload && previousAt != null && previousAt <= observedAt) {
    const gapMode = stationheadReadModelGapMode(previousAt, observedAt, {
      incrementalGapMs: INCREMENTAL_GAP_LIMIT_MS,
      recoveryGapMs: RECOVERY_GAP_LIMIT_MS
    });
    if (gapMode === "incremental") {
      const applied = await applyObservation(existingPayload, collection, observedAt, db);
      payload = applied.payload;
      dailyPersisted = applied.dailyPersisted;
      weeklyPersisted = applied.weeklyPersisted;
      mode = "incremental";
    } else if (gapMode === "recovery") {
      let recovered = existingPayload;
      const rows = await loadStationheadMinuteFactGapRows(db, OHISAMA_SOURCE, channelId, previousAt, observedAt);
      recoveryRows = rows.length;
      for (const row of rows) {
        const rowAt = integerOrNull(row?.observed_at);
        if (rowAt == null) continue;
        const applied2 = await applyObservation(recovered, row, rowAt, db);
        recovered = applied2.payload;
        dailyPersisted = dailyPersisted || applied2.dailyPersisted;
        weeklyPersisted = weeklyPersisted || applied2.weeklyPersisted;
      }
      const applied = await applyObservation(recovered, collection, observedAt, db);
      payload = applied.payload;
      dailyPersisted = dailyPersisted || applied.dailyPersisted;
      weeklyPersisted = weeklyPersisted || applied.weeklyPersisted;
      mode = "recovery";
    }
  }
  if (!payload) {
    payload = await bootstrapPayload(db, collection, channelId, observedAt);
    weeklyPersisted = payload.weekly.length > 0;
  }
  await saveHotPayload(env?.PAGES_RESPONSE_R2, payload, observedAt);
  return {
    published: true,
    mode,
    model_key: OHISAMA_PAGES_MODEL_KEY,
    hot_state_key: OHISAMA_READ_MODEL_HOT_STATE_KEY,
    history_rows: payload.history_24h.length,
    daily_rows: payload.daily.length,
    weekly_rows: payload.weekly.length,
    daily_persisted: dailyPersisted,
    weekly_persisted: weeklyPersisted,
    recovery_rows: recoveryRows,
    updated_at: observedAt,
    payload
  };
}
__name(refreshOhisamaReadModel, "refreshOhisamaReadModel");

// src/collector-coordinator-status.js
var COORDINATOR_NAME = "scheduled-v1";
var COORDINATOR_URL = "https://buddies-collector-coordinator.internal/status";
var MAX_WAIT_MS = 2e4;
var MAX_POLL_MS = 5e3;
function coordinatorStub(namespace) {
  if (typeof namespace?.getByName === "function") return namespace.getByName(COORDINATOR_NAME);
  if (typeof namespace?.idFromName === "function" && typeof namespace?.get === "function") {
    return namespace.get(namespace.idFromName(COORDINATOR_NAME));
  }
  return null;
}
__name(coordinatorStub, "coordinatorStub");
function collectorMinuteAt(value = Date.now()) {
  const parsed = Number(value);
  const timestamp = Number.isFinite(parsed) ? parsed : Date.now();
  return Math.floor(timestamp / MINUTE_MS) * MINUTE_MS;
}
__name(collectorMinuteAt, "collectorMinuteAt");
async function waitForCollectorCoordinator(env = {}, scheduledAt = Date.now(), options = {}) {
  if (!enabledUnlessDisabled(env?.COLLECTOR_STATUS_DO_ENABLED, true)) return null;
  const stub = options.stub || coordinatorStub(env?.BUDDIES_COLLECTOR_COORDINATOR);
  if (typeof stub?.fetch !== "function") return null;
  const targetMinute = collectorMinuteAt(scheduledAt);
  const requiredSuccessAt = nonNegativeInteger(options.minimumSuccessAt, targetMinute);
  const waitMs = nonNegativeInteger(
    options.waitMs ?? env?.COLLECTOR_PRIORITY_WAIT_MS,
    0,
    MAX_WAIT_MS
  );
  const pollMs = positiveInteger(
    options.pollMs ?? env?.COLLECTOR_PRIORITY_POLL_MS,
    1e3,
    MAX_POLL_MS
  );
  try {
    const response = await stub.fetch(COORDINATOR_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "status",
        scheduledTime: Number(scheduledAt) || Date.now(),
        minimumSuccessAt: requiredSuccessAt,
        waitMs,
        pollMs
      })
    });
    if (!response?.ok) {
      const detail = typeof response?.text === "function" ? await response.text() : "";
      throw new Error(`collector coordinator status HTTP ${response?.status || 500}: ${detail.slice(0, 300)}`);
    }
    const status = await response.json();
    return {
      ready: status?.ready === true,
      reason: status?.ready === true ? void 0 : status?.reason || "collector-not-ready",
      targetMinute,
      requiredSuccessAt,
      lastSuccessAt: Number(status?.last_success_at || 0),
      minuteAt: status?.minute_at == null ? null : Number(status.minute_at),
      status: status?.status || null,
      source: "durable-object",
      checkpoint: stationheadCheckpoint({
        source: "buddies",
        kind: "collector-coordinator",
        at: Number(status?.last_success_at || status?.minute_at || targetMinute),
        status: status?.ready === true ? "ok" : "degraded",
        cursor: status?.minute_at == null ? null : String(status.minute_at)
      })
    };
  } catch (error) {
    console.warn(JSON.stringify({
      event: "collector_coordinator_status_failed",
      target_minute: targetMinute,
      error: String(error?.message || error).slice(0, 500)
    }));
    return null;
  }
}
__name(waitForCollectorCoordinator, "waitForCollectorCoordinator");

// src/stationhead-collection-priority.js
var OHISAMA = requireStationheadSourceProfile("ohisama");
var FIVE_MINUTES_MS2 = 5 * 6e4;
var ONE_MINUTE_MS = 6e4;
var WAIT_MS = 12e3;
function slot(scheduledAt) {
  const at = Number(scheduledAt);
  if (!Number.isFinite(at) || at < 0) throw new Error("invalid Ohisama schedule timestamp");
  const fiveMinuteStart = Math.floor(at / FIVE_MINUTES_MS2) * FIVE_MINUTES_MS2;
  const offset = Math.floor((at - fiveMinuteStart) / ONE_MINUTE_MS);
  return { fiveMinuteStart, offset };
}
__name(slot, "slot");
async function retryMarker(r2) {
  if (typeof r2?.get !== "function") return null;
  const object = await r2.get(OHISAMA.priorityRetryKey);
  return object ? await object.json() : null;
}
__name(retryMarker, "retryMarker");
async function deferRetry(r2, fiveMinuteStart, scheduledAt) {
  if (typeof r2?.put !== "function") return false;
  await r2.put(OHISAMA.priorityRetryKey, JSON.stringify({
    version: 1,
    slot_at: fiveMinuteStart,
    deferred_at: scheduledAt
  }), { httpMetadata: { contentType: "application/json; charset=utf-8" } });
  return true;
}
__name(deferRetry, "deferRetry");
async function clearOhisamaPriorityRetry(env, scheduledAt) {
  const { fiveMinuteStart, offset } = slot(scheduledAt);
  if (offset !== 2 || typeof env?.PAGES_RESPONSE_R2?.delete !== "function") return false;
  const marker = await retryMarker(env.PAGES_RESPONSE_R2);
  if (Number(marker?.slot_at) !== fiveMinuteStart) return false;
  await env.PAGES_RESPONSE_R2.delete(OHISAMA.priorityRetryKey);
  return true;
}
__name(clearOhisamaPriorityRetry, "clearOhisamaPriorityRetry");
async function coordinateOhisamaCollection(env, scheduledAt, options = {}) {
  const { fiveMinuteStart, offset } = slot(scheduledAt);
  if (offset !== 1 && offset !== 2) return { skipped: false, reason: "manual-or-unaligned" };
  if (offset === 2) {
    const marker = await retryMarker(env?.PAGES_RESPONSE_R2);
    if (Number(marker?.slot_at) !== fiveMinuteStart || Number(marker?.version) !== 1) {
      return { skipped: true, reason: "no-buddies-priority-retry" };
    }
  }
  if (!env?.BUDDIES_COLLECTOR_COORDINATOR) {
    return { skipped: false, reason: "buddies-coordinator-unavailable" };
  }
  const waitMs = Math.max(0, Math.min(2e4, Number(options.waitMs ?? env.STATIONHEAD_SECONDARY_PRIORITY_WAIT_MS ?? WAIT_MS) || 0));
  const status = await waitForCollectorCoordinator(env, scheduledAt, {
    minimumSuccessAt: fiveMinuteStart,
    waitMs,
    pollMs: 1e3,
    stub: options.stub
  });
  if (!status) return { skipped: false, reason: "buddies-status-unavailable" };
  if (status.ready) return { skipped: false, reason: "buddies-complete" };
  if (status.status !== "running" || Number(status.minuteAt) < fiveMinuteStart) {
    return { skipped: false, reason: "buddies-not-in-flight" };
  }
  if (offset === 1) await deferRetry(env?.PAGES_RESPONSE_R2, fiveMinuteStart, scheduledAt);
  return {
    skipped: true,
    reason: offset === 1 ? "waiting-for-buddies-priority" : "buddies-priority-retry-exhausted",
    buddies_status: status.status
  };
}
__name(coordinateOhisamaCollection, "coordinateOhisamaCollection");

// src/ohisama-pages-entry.js
var OHISAMA_FOLLOWER_EXCLUDED_HANDLES = Object.freeze(["46fm", "buddy46"]);
var OHISAMA_FOLLOWER_EXCLUDED_HANDLE_SET = new Set(OHISAMA_FOLLOWER_EXCLUDED_HANDLES);
function normalizedFollowerHandle2(value) {
  return String(value || "").trim().toLowerCase();
}
__name(normalizedFollowerHandle2, "normalizedFollowerHandle");
function activeBroadcastFollowerRegistrar(registerFollowerTarget) {
  if (typeof registerFollowerTarget !== "function") {
    throw new TypeError("registerFollowerTarget must be a function");
  }
  return async (env, snapshot, observedAt, session) => {
    if (snapshot?.is_broadcasting !== 1) return false;
    if (OHISAMA_FOLLOWER_EXCLUDED_HANDLE_SET.has(normalizedFollowerHandle2(snapshot?.host_handle))) {
      return false;
    }
    return registerFollowerTarget(env, snapshot, observedAt, session);
  };
}
__name(activeBroadcastFollowerRegistrar, "activeBroadcastFollowerRegistrar");
function ohisamaFollowerRegistrar(dependencies = {}) {
  const publishFollowerMetadata = cachedOhisamaFollowerMetadataRegistrar(
    withOhisamaFollowerMembership(
      async (targetEnv, snapshot, observedAt, session) => {
        await (dependencies.collectInitialFollowers || collectInitialStationheadFollowers)(
          targetEnv,
          snapshot.host_handle,
          observedAt,
          {
            session: session ? { auth_token: session.authToken, device_uid: session.deviceUid } : void 0,
            fetchFn: dependencies.fetch
          }
        );
        return false;
      }
    )
  );
  return activeBroadcastFollowerRegistrar(async (targetEnv, snapshot, observedAt, session) => {
    const added = await (dependencies.registerFollowerTarget || registerOhisamaFollowerTarget)(
      targetEnv,
      snapshot,
      observedAt
    );
    await publishFollowerMetadata(targetEnv, snapshot, observedAt, session);
    return added;
  });
}
__name(ohisamaFollowerRegistrar, "ohisamaFollowerRegistrar");
function requireOhisamaReadModelPublication(publication) {
  if (publication?.published !== true && publication?.reason !== "stale-observation") {
    throw new Error(`Ohisama read model publication failed: ${publication?.reason || "unavailable"}`);
  }
  return publication;
}
__name(requireOhisamaReadModelPublication, "requireOhisamaReadModelPublication");
async function runOhisamaPagesScheduled(controller, env, ctx, dependencies = {}) {
  const scheduledAt = Number(controller?.scheduledTime ?? dependencies.now?.() ?? Date.now());
  const priority = await coordinateOhisamaCollection(env, scheduledAt, dependencies.priority || {});
  if (priority.skipped) {
    console.info(JSON.stringify({ event: "ohisama_collection_yielded", scheduled_at: scheduledAt, reason: priority.reason }));
    return { ...priority, collected: false };
  }
  const registerFollowerTarget = ohisamaFollowerRegistrar(dependencies);
  let channelPayload = null;
  const result = await runOhisamaCollectorScheduled(
    controller,
    env,
    ctx,
    {
      ...dependencies,
      onChannelPayload: /* @__PURE__ */ __name((payload) => {
        channelPayload = payload;
      }, "onChannelPayload"),
      registerFollowerTarget
    }
  );
  if (!result?.collected) return result;
  await clearOhisamaPriorityRetry(env, scheduledAt).catch(() => {
  });
  const previousReadModel = await loadOhisamaPublicationSnapshot(env?.PAGES_RESPONSE_R2).catch(() => null);
  let playback = null;
  if (channelPayload) {
    try {
      const captured = await captureOhisamaPlayback(env, channelPayload, result, result.observed_at);
      if (captured?.skipped) {
        console.warn(JSON.stringify({
          event: "ohisama_playback_skipped",
          observed_at: result.observed_at,
          reason: captured.reason || "unknown"
        }));
      } else {
        playback = captured;
        console.log(JSON.stringify({
          event: "ohisama_playback_captured",
          observed_at: result.observed_at,
          queue_items: playback.queue?.length || 0,
          transitions_written: playback.transitions_written || 0
        }));
      }
    } catch (error) {
      console.error(JSON.stringify({
        event: "ohisama_playback_capture_failed",
        observed_at: result.observed_at,
        error: String(error?.message || error).slice(0, 500)
      }));
    }
  }
  try {
    const generated = await refreshOhisamaReadModel(env, result, result.observed_at);
    if (generated.skipped) {
      console.info(JSON.stringify({
        event: "ohisama_pages_read_model_skipped",
        observed_at: result.observed_at,
        reason: generated.reason
      }));
      return {
        ...result,
        read_model: {
          published: false,
          skipped: true,
          reason: generated.reason,
          updated_at: generated.updated_at
        }
      };
    }
    const { payload: currentReadModel, ...readModel } = generated;
    const publication = requireOhisamaReadModelPublication(
      await mergeOhisamaPlaybackReadModelWithCadence(
        env,
        playback,
        result,
        result.observed_at,
        previousReadModel,
        currentReadModel
      )
    );
    const playbackPublished = Boolean(playback) && publication.published === true;
    console.log(JSON.stringify({
      event: "ohisama_pages_read_model_published",
      ...readModel,
      playback_published: playbackPublished,
      section_refreshed: publication.refreshed || {}
    }));
    return {
      ...result,
      playback: playback ? {
        queue_items: playback.queue?.length || 0,
        transitions_written: playback.transitions_written || 0,
        daily_total_plays: playback.daily?.total_plays || 0,
        daily_unique_tracks: playback.daily?.unique_tracks || 0
      } : null,
      read_model: {
        ...readModel,
        playback_published: playbackPublished,
        section_refreshed: publication.refreshed || {},
        section_updated_at: publication.section_updated_at || {}
      }
    };
  } catch (error) {
    const detail = String(error?.message || error).slice(0, 500);
    console.error(JSON.stringify({
      event: "ohisama_pages_read_model_failed",
      observed_at: result.observed_at,
      error: detail
    }));
    throw error;
  }
}
__name(runOhisamaPagesScheduled, "runOhisamaPagesScheduled");
var ohisama_pages_entry_default = {
  scheduled: runOhisamaPagesScheduled
};

// src/internal-scheduled-dispatch.js
var INTERNAL_SCHEDULED_PATH = "/__internal/scheduled";
var JSON_HEADERS2 = Object.freeze({ "content-type": "application/json" });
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

// src/ohisama-service-entry.js
var ohisama_service_entry_default = {
  scheduled: ohisama_pages_entry_default.scheduled,
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      const operational = await readOhisamaCollectorHealth(env);
      return Response.json({
        ok: operational.status === "ok",
        worker: "sh-ohisama-collector",
        operational
      }, {
        status: operational.status === "ok" ? 200 : 503,
        headers: { "cache-control": "no-store" }
      });
    }
    const internal = await handleInternalScheduled(
      request,
      env,
      runOhisamaPagesScheduled,
      OHISAMA_COLLECTOR_CRON
    );
    if (internal) return internal;
    return new Response("Not found", { status: 404 });
  }
};
export {
  ohisama_service_entry_default as default
};
//# sourceMappingURL=ohisama-service-entry.js.map
