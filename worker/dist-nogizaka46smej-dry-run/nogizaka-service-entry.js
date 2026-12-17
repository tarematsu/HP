var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// ../packages/sh-shared/index.mjs
function finiteNumber(value) {
  if (value === void 0 || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function positiveNumber(value, fallback) {
  const n = Number(value ?? fallback);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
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
function formatNogizakaBroadcastContent(event) {
  const raw = String(event?.event_name || event?.title || "").replace(/[「」]/gu, " ").replace(/\s+/gu, " ").trim();
  const underLive = raw.match(/(\d+(?:st|nd|rd|th))(?:SG)?\s*アンダーライブ/iu);
  if (underLive) return `${underLive[1]} \u30A2\u30F3\u30C0\u30FC\u30E9\u30A4\u30D6 \u30BB\u30C3\u30C8\u30EA\u30B9\u30C8`;
  const cleaned = raw.replace(/\s*Stationhead\s*(?:リスニングパーティー|Listening Party)?.*$/iu, "").replace(/\s*リスニングパーティー.*$/u, "").replace(/\s*開催決定[！!。]?\s*$/u, "").trim();
  return cleaned || "\u4E43\u6728\u574246 \u516C\u5F0F\u30EA\u30B9\u30D1";
}
var init_sh_shared = __esm({
  "../packages/sh-shared/index.mjs"() {
    __name(finiteNumber, "finiteNumber");
    __name(positiveNumber, "positiveNumber");
    __name(cleanSpotifyTitle, "cleanSpotifyTitle");
    __name(formatNogizakaBroadcastContent, "formatNogizakaBroadcastContent");
  }
});

// src/shared-utils.js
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
async function timedFetch(url, options, timeoutMs) {
  return fetch(url, { ...options || {}, signal: AbortSignal.timeout(timeoutMs) });
}
function integer(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}
function positiveInteger(value, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = integer(value);
  if (parsed == null || parsed <= 0) return fallback;
  return Math.min(parsed, maximum);
}
function text2(value) {
  if (value === null || value === void 0) return null;
  const parsed = String(value).trim();
  return parsed || null;
}
function chunks(values, size) {
  const result = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
}
function objectValue(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function enabledUnlessDisabled(value, fallback = true) {
  if (value == null || value === "") return fallback;
  return !["0", "false", "no", "off"].includes(String(value).trim().toLowerCase());
}
function boundedText(value, maximum = 500) {
  const parsed = String(value ?? "").trim();
  return parsed ? parsed.slice(0, maximum) : null;
}
function integerOrNull(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}
var EMPTY_DEPENDENCIES, JSON_QUEUE_SEND_OPTIONS, PUBLIC_HEADERS, normalizeBearer;
var init_shared_utils = __esm({
  "src/shared-utils.js"() {
    init_sh_shared();
    EMPTY_DEPENDENCIES = Object.freeze({});
    JSON_QUEUE_SEND_OPTIONS = Object.freeze({ contentType: "json" });
    PUBLIC_HEADERS = Object.freeze({
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
      vary: "accept-encoding"
    });
    normalizeBearer = /* @__PURE__ */ __name((value) => String(value || "").replace(/^Bearer\s+/i, "").trim(), "normalizeBearer");
    __name(jwtExpiryMs, "jwtExpiryMs");
    __name(timedFetch, "timedFetch");
    __name(integer, "integer");
    __name(positiveInteger, "positiveInteger");
    __name(text2, "text");
    __name(chunks, "chunks");
    __name(objectValue, "objectValue");
    __name(enabledUnlessDisabled, "enabledUnlessDisabled");
    __name(boundedText, "boundedText");
    __name(integerOrNull, "integerOrNull");
  }
});

// src/collector-do-hot-state.js
function copyValue(value) {
  if (Array.isArray(value)) return value.map(copyValue);
  if (value && typeof value === "object") return { ...value };
  return value;
}
function hotStateApi(env = {}) {
  if (!enabledUnlessDisabled(env?.COLLECTOR_DO_HOT_STATE_ENABLED, true)) return null;
  const api = env?.__COLLECTOR_DO_HOT_STATE;
  return api && typeof api === "object" ? api : null;
}
async function getCollectorHotState(env, key) {
  const api = hotStateApi(env);
  if (typeof api?.get !== "function") return null;
  try {
    return copyValue(await api.get(String(key || "")));
  } catch (error) {
    console.warn(JSON.stringify({
      event: "collector_do_hot_state_read_failed",
      key: String(key || ""),
      error: String(error?.message || error).slice(0, 300)
    }));
    return null;
  }
}
async function putCollectorHotState(env, key, value) {
  const api = hotStateApi(env);
  if (typeof api?.put !== "function") return false;
  try {
    await api.put(String(key || ""), copyValue(value));
    return true;
  } catch (error) {
    console.warn(JSON.stringify({
      event: "collector_do_hot_state_write_failed",
      key: String(key || ""),
      error: String(error?.message || error).slice(0, 300)
    }));
    return false;
  }
}
async function mergeCollectorHotState(env, key, patch) {
  const current = await getCollectorHotState(env, key);
  return putCollectorHotState(env, key, {
    ...current && typeof current === "object" ? current : {},
    ...patch && typeof patch === "object" ? patch : {}
  });
}
var HOT_STATE_PREFIX, COLLECTOR_DO_HOT_STATE;
var init_collector_do_hot_state = __esm({
  "src/collector-do-hot-state.js"() {
    init_shared_utils();
    HOT_STATE_PREFIX = "collector:hot:";
    __name(copyValue, "copyValue");
    __name(hotStateApi, "hotStateApi");
    __name(getCollectorHotState, "getCollectorHotState");
    __name(putCollectorHotState, "putCollectorHotState");
    __name(mergeCollectorHotState, "mergeCollectorHotState");
    COLLECTOR_DO_HOT_STATE = Object.freeze({
      prefix: HOT_STATE_PREFIX,
      auth_key: "auth:stationhead"
    });
  }
});

// src/sh-read-cache.js
function cacheable(input, init, now) {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input?.url;
  if (!raw || !String(raw).startsWith(PREFIX)) return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.origin !== ORIGIN2) return null;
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
  const headers2 = new Headers(init?.headers || input?.headers || void 0);
  return { minute: Math.floor(now / 6e4), key: [method, url.toString(), body, headers2.get("sth-device-uid") || "", headers2.get("authorization") || ""].join("\n") };
}
function responseFromSnapshot3(snapshot) {
  return new Response(snapshot.body, {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers: snapshot.headers
  });
}
async function responseSnapshot3(response) {
  return {
    body: NULL_BODY_STATUS.has(response.status) ? null : await response.clone().text(),
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers.entries()]
  };
}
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
    if (existing) return responseFromSnapshot3(existing);
    const response = await nativeFetch(input, init);
    if (!response?.ok) return response;
    let snapshot;
    try {
      snapshot = await responseSnapshot3(response);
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
var ORIGIN2, PREFIX, MAX, MARK, NULL_BODY_STATUS;
var init_sh_read_cache = __esm({
  "src/sh-read-cache.js"() {
    ORIGIN2 = "https://production1.stationhead.com";
    PREFIX = `${ORIGIN2}/station/`;
    MAX = 32;
    MARK = /* @__PURE__ */ Symbol.for("sh-monitor.sh-read-cache");
    NULL_BODY_STATUS = /* @__PURE__ */ new Set([101, 204, 205, 304]);
    __name(cacheable, "cacheable");
    __name(responseFromSnapshot3, "responseFromSnapshot");
    __name(responseSnapshot3, "responseSnapshot");
    __name(createShReadFetch, "createShReadFetch");
    if (typeof globalThis.fetch === "function" && !globalThis.fetch[MARK]) globalThis.fetch = createShReadFetch(globalThis.fetch.bind(globalThis));
  }
});

// src/request-signal.js
function combinedAbortSignal(existingSignal, timeoutMs) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!existingSignal) return timeoutSignal;
  if (typeof AbortSignal.any === "function") {
    return AbortSignal.any([existingSignal, timeoutSignal]);
  }
  return existingSignal;
}
var init_request_signal = __esm({
  "src/request-signal.js"() {
    __name(combinedAbortSignal, "combinedAbortSignal");
  }
});

// src/track-metadata.js
function normalizedIsrc(value) {
  return String(value || "").trim().toUpperCase() || null;
}
function decodeHtmlEntities(value) {
  return String(value || "").replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCodePoint(Number.parseInt(code, 16))).replace(/&#([0-9]+);/g, (_match, code) => String.fromCodePoint(Number.parseInt(code, 10))).replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">");
}
function htmlAttributeContent(html, property) {
  const source = String(html || "");
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const propertyFirst = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i");
  const contentFirst = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`, "i");
  return decodeHtmlEntities(source.match(propertyFirst)?.[1] || source.match(contentFirst)?.[1] || "").trim() || null;
}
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
async function fetchSpotifyPage(spotifyUrl, config2) {
  return fetch(spotifyUrl, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "user-agent": "Mozilla/5.0 (compatible; HomePanelMetadata/1.0)"
    },
    signal: combinedAbortSignal(config2.collectionSignal, config2.requestTimeoutMs)
  }).then(async (response) => {
    if (!response.ok) return null;
    return spotifyPageMetadata(await response.text());
  }).catch(() => null);
}
async function fetchTrackMetadata(track, config2) {
  const spotifyId = String(track?.spotify_id || "").trim();
  if (!spotifyId) return null;
  const spotifyUrl = `https://open.spotify.com/track/${encodeURIComponent(spotifyId)}`;
  const spotify = await fetch(
    `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl)}`,
    {
      headers: { accept: "application/json" },
      signal: combinedAbortSignal(config2.collectionSignal, config2.requestTimeoutMs)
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
  const page = await fetchSpotifyPage(spotifyUrl, config2);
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
var COMPLETE_CACHE_MS, RETRY_MS, FAILURE_RETRY_MS;
var init_track_metadata = __esm({
  "src/track-metadata.js"() {
    init_shared_utils();
    init_request_signal();
    COMPLETE_CACHE_MS = 6 * 60 * 60 * 1e3;
    RETRY_MS = 24 * 60 * 60 * 1e3;
    FAILURE_RETRY_MS = 15 * 60 * 1e3;
    __name(normalizedIsrc, "normalizedIsrc");
    __name(decodeHtmlEntities, "decodeHtmlEntities");
    __name(htmlAttributeContent, "htmlAttributeContent");
    __name(spotifyPageMetadata, "spotifyPageMetadata");
    __name(fetchSpotifyPage, "fetchSpotifyPage");
    __name(fetchTrackMetadata, "fetchTrackMetadata");
  }
});

// src/shared.js
var init_shared = __esm({
  "src/shared.js"() {
    init_sh_read_cache();
    init_shared_utils();
    init_track_metadata();
  }
});

// src/auth-state.js
function missingAuthControlTable(error) {
  return /no such table:\s*sh_worker_auth_control/i.test(String(error?.message || error));
}
function normalizedStateId(stateId = DEFAULT_AUTH_STATE_ID) {
  return String(stateId || DEFAULT_AUTH_STATE_ID).trim().toLowerCase() || DEFAULT_AUTH_STATE_ID;
}
function hotStateKey(stateId = DEFAULT_AUTH_STATE_ID) {
  const id = normalizedStateId(stateId);
  return id === DEFAULT_AUTH_STATE_ID ? COLLECTOR_DO_HOT_STATE.auth_key : `auth:${id}`;
}
function fallbackCredentials(env = {}) {
  return {
    authToken: env.STATIONHEAD_AUTH_TOKEN || env.SH_AUTH_TOKEN,
    deviceUid: env.STATIONHEAD_DEVICE_UID || env.SH_DEVICE_UID
  };
}
function refreshBeforeMs(env = {}) {
  const parsed = Number(env.AUTH_REFRESH_BEFORE_MS);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 36e5;
}
function parseAuthState(row, env = {}, stateId = DEFAULT_AUTH_STATE_ID) {
  const fallback = fallbackCredentials(env);
  const authToken = normalizeBearer(row?.auth_token || fallback.authToken);
  const deviceUid = String(row?.device_uid || fallback.deviceUid || "").trim();
  const collectorLastRunAt = Number(row?.collector_last_run_at || 0);
  return {
    id: normalizedStateId(stateId),
    authToken,
    deviceUid,
    tokenExpiresAt: Number(row?.token_expires_at || 0) || jwtExpiryMs(authToken),
    lastAttemptAt: Number(row?.last_attempt_at || 0),
    lastSuccessAt: Number(row?.last_success_at || 0),
    lastError: row?.last_error || null,
    lockUntil: Number(row?.lock_until || 0),
    controlExists: Boolean(row?.control_id),
    collectorLastRunAt,
    collectorLastSuccessAt: Number(row?.collector_last_success_at || 0),
    collectorLastError: row?.collector_last_error || null,
    collectorChannelId: Number(row?.collector_channel_id || 0) || null,
    collectorStationId: Number(row?.collector_station_id || 0) || null,
    collectorUpdatedAt: Number(row?.collector_updated_at || 0),
    collectorCheckpointAt: collectorLastRunAt
  };
}
function validHotAuthState(value, env, stateId) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const id = normalizedStateId(stateId);
  if (normalizedStateId(value.id) !== id) return null;
  const authToken = normalizeBearer(value.authToken);
  const deviceUid = String(value.deviceUid || "").trim();
  if (!authToken || !deviceUid) return null;
  const tokenExpiresAt = Number(value.tokenExpiresAt || 0) || jwtExpiryMs(authToken);
  if (tokenExpiresAt && tokenExpiresAt - Date.now() <= refreshBeforeMs(env)) return null;
  const collectorLastRunAt = Number(value.collectorLastRunAt || 0);
  return {
    ...value,
    id,
    authToken,
    deviceUid,
    tokenExpiresAt,
    lastAttemptAt: Number(value.lastAttemptAt || 0),
    lastSuccessAt: Number(value.lastSuccessAt || 0),
    lockUntil: Number(value.lockUntil || 0),
    controlExists: value.controlExists !== false,
    collectorLastRunAt,
    collectorLastSuccessAt: Number(value.collectorLastSuccessAt || 0),
    collectorChannelId: Number(value.collectorChannelId || 0) || null,
    collectorStationId: Number(value.collectorStationId || 0) || null,
    collectorUpdatedAt: Number(value.collectorUpdatedAt || 0),
    collectorCheckpointAt: Number(value.collectorCheckpointAt || collectorLastRunAt || 0)
  };
}
async function cacheAuthState(env, stateId, state) {
  if (!state?.authToken || !state?.deviceUid) return false;
  return putCollectorHotState(env, hotStateKey(stateId), state);
}
async function ensureAuthControlSchema(env) {
  if (!env?.DB) throw new Error("D1 binding is missing for auth control state");
  if (authControlSchemaReady) return false;
  await env.DB.prepare(AUTH_CONTROL_SCHEMA_SQL).run();
  authControlSchemaReady = true;
  return true;
}
async function readAuthState(env, stateId = DEFAULT_AUTH_STATE_ID) {
  const hot = validHotAuthState(
    await getCollectorHotState(env, hotStateKey(stateId)),
    env,
    stateId
  );
  if (hot) return hot;
  try {
    const row = await env.DB.prepare(AUTH_STATE_SQL).bind(stateId).first();
    const state = parseAuthState(row, env, stateId);
    await cacheAuthState(env, stateId, state);
    return state;
  } catch (error) {
    if (!missingAuthControlTable(error)) throw error;
    await ensureAuthControlSchema(env);
    const row = await env.DB.prepare(AUTH_STATE_SQL).bind(stateId).first();
    const state = parseAuthState(row, env, stateId);
    await cacheAuthState(env, stateId, state);
    return state;
  }
}
async function ensureAuthControlRow(env, stateId = DEFAULT_AUTH_STATE_ID, now = Date.now()) {
  await ensureAuthControlSchema(env);
  await env.DB.prepare(`INSERT OR IGNORE INTO sh_worker_auth_control (id,updated_at) VALUES (?,?)`).bind(stateId, now).run();
  await mergeCollectorHotState(env, hotStateKey(stateId), {
    id: normalizedStateId(stateId),
    controlExists: true
  });
}
var DEFAULT_AUTH_STATE_ID, AUTH_CONTROL_SCHEMA_SQL, AUTH_STATE_SQL, authControlSchemaReady;
var init_auth_state = __esm({
  "src/auth-state.js"() {
    init_collector_do_hot_state();
    init_shared();
    DEFAULT_AUTH_STATE_ID = "stationhead";
    AUTH_CONTROL_SCHEMA_SQL = `CREATE TABLE IF NOT EXISTS sh_worker_auth_control (
  id TEXT PRIMARY KEY,
  last_attempt_at INTEGER,
  last_success_at INTEGER,
  last_error TEXT,
  lock_until INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
)`;
    AUTH_STATE_SQL = `SELECT
  collector_state.auth_token,collector_state.device_uid,collector_state.token_expires_at,
  collector_state.last_run_at AS collector_last_run_at,
  collector_state.last_success_at AS collector_last_success_at,
  collector_state.last_error AS collector_last_error,
  collector_state.last_channel_id AS collector_channel_id,
  collector_state.last_station_id AS collector_station_id,
  collector_state.updated_at AS collector_updated_at,
  auth_control.id AS control_id,auth_control.last_attempt_at,auth_control.last_success_at,
  auth_control.last_error,auth_control.lock_until
FROM (SELECT ? AS id) requested
LEFT JOIN sh_worker_collector_state collector_state ON collector_state.id=requested.id
LEFT JOIN sh_worker_auth_control auth_control ON auth_control.id=requested.id`;
    authControlSchemaReady = false;
    __name(missingAuthControlTable, "missingAuthControlTable");
    __name(normalizedStateId, "normalizedStateId");
    __name(hotStateKey, "hotStateKey");
    __name(fallbackCredentials, "fallbackCredentials");
    __name(refreshBeforeMs, "refreshBeforeMs");
    __name(parseAuthState, "parseAuthState");
    __name(validHotAuthState, "validHotAuthState");
    __name(cacheAuthState, "cacheAuthState");
    __name(ensureAuthControlSchema, "ensureAuthControlSchema");
    __name(readAuthState, "readAuthState");
    __name(ensureAuthControlRow, "ensureAuthControlRow");
  }
});

// src/collector-failure.js
var FAILURE_STATE_REVALIDATE_MS;
var init_collector_failure = __esm({
  "src/collector-failure.js"() {
    init_shared_utils();
    FAILURE_STATE_REVALIDATE_MS = 60 * 6e4;
  }
});

// src/collector-config.js
var STATIONHEAD_AUTH_PAGE_URL;
var init_collector_config = __esm({
  "src/collector-config.js"() {
    init_shared();
    init_collector_failure();
    init_request_signal();
    init_shared_utils();
    STATIONHEAD_AUTH_PAGE_URL = "https://www.stationhead.com/c/ilys";
  }
});

// src/sakurazaka-auth.js
var sakurazaka_auth_exports = {};
__export(sakurazaka_auth_exports, {
  ensureSakurazakaSession: () => ensureSakurazakaSession,
  sakurazakaAuthStateId: () => sakurazakaAuthStateId
});
function sakurazakaAuthStateId(env = {}) {
  return String(env.SAKURAZAKA_AUTH_STATE_ID || DEFAULT_STATE_ID).trim().toLowerCase() || DEFAULT_STATE_ID;
}
function config(env = {}) {
  return {
    stateId: sakurazakaAuthStateId(env),
    authHandle: String(env.STATIONHEAD_AUTH_HANDLE || DEFAULT_AUTH_HANDLE).trim().toLowerCase() || DEFAULT_AUTH_HANDLE,
    appVersion: String(env.STATIONHEAD_APP_VERSION || env.SH_APP_VERSION || "1.0.0"),
    timeoutMs: positiveInteger(env.REQUEST_TIMEOUT_MS, DEFAULT_REQUEST_TIMEOUT_MS, 3e4)
  };
}
function scopedEnv(env) {
  if (!env?.OTHER_DB) throw new Error("OTHER_DB binding is missing for Sakurazaka authentication");
  return { ...env, DB: env.OTHER_DB };
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function usableSession(state, now = Date.now()) {
  if (!state?.authToken || !state?.deviceUid) return false;
  return !state.tokenExpiresAt || state.tokenExpiresAt - now > AUTH_REFRESH_MARGIN_MS;
}
function headers(cfg, deviceUid, authToken = "") {
  return {
    accept: "application/json, text/plain, */*",
    "accept-language": "ja,en-US;q=0.9,en;q=0.8",
    "app-platform": "web",
    "app-version": cfg.appVersion,
    "content-type": "application/json",
    origin: "https://www.stationhead.com",
    referer: STATIONHEAD_AUTH_PAGE_URL,
    "sth-device-uid": deviceUid,
    "user-agent": USER_AGENT,
    ...authToken ? { authorization: `Bearer ${authToken}` } : {}
  };
}
async function stationheadFetch(cfg, path, init = {}, request = fetch) {
  return request(`${API_ORIGIN}${path}`, {
    ...init,
    signal: AbortSignal.timeout(cfg.timeoutMs)
  });
}
async function acquireDirectSession(env, request = fetch) {
  const cfg = config(env);
  const deviceUid = crypto.randomUUID();
  const tokenResponse = await stationheadFetch(cfg, "/web/token", {
    method: "POST",
    headers: headers(cfg, deviceUid),
    body: ""
  }, request);
  const authToken = normalizeBearer(tokenResponse.headers.get("authorization"));
  if (!tokenResponse.ok || !authToken) {
    const body = await tokenResponse.text().catch(() => "");
    throw new Error(`Stationhead guest token failed: status=${tokenResponse.status}${body ? `, body=${body.slice(0, 160)}` : ""}`);
  }
  const authHeaders = headers(cfg, deviceUid, authToken);
  const loginResponse = await stationheadFetch(cfg, "/web/guest/login", {
    method: "POST",
    headers: authHeaders,
    body: ""
  }, request);
  if (!loginResponse.ok) {
    const body = await loginResponse.text().catch(() => "");
    throw new Error(`Stationhead guest login failed: status=${loginResponse.status}${body ? `, body=${body.slice(0, 160)}` : ""}`);
  }
  const verifyResponse = await stationheadFetch(
    cfg,
    `/station/handle/${encodeURIComponent(cfg.authHandle)}/guest`,
    { method: "POST", headers: authHeaders, body: "" },
    request
  );
  if (!verifyResponse.ok) {
    const body = await verifyResponse.text().catch(() => "");
    throw new Error(`Stationhead guest verification failed: status=${verifyResponse.status}${body ? `, body=${body.slice(0, 160)}` : ""}`);
  }
  await verifyResponse.arrayBuffer().catch(() => {
  });
  return { authToken, deviceUid, tokenExpiresAt: jwtExpiryMs(authToken) || null };
}
async function saveSession(env, stateId, state, now = Date.now()) {
  await env.DB.prepare(`INSERT INTO sh_worker_collector_state (
      id,auth_token,device_uid,token_expires_at,last_run_at,last_success_at,last_error,
      last_channel_id,last_station_id,updated_at
    ) VALUES (?,?,?,?,NULL,NULL,NULL,NULL,NULL,?)
    ON CONFLICT(id) DO UPDATE SET
      auth_token=excluded.auth_token,
      device_uid=excluded.device_uid,
      token_expires_at=excluded.token_expires_at,
      updated_at=excluded.updated_at`).bind(stateId, state.authToken, state.deviceUid, state.tokenExpiresAt, now).run();
}
async function finishRefresh(env, stateId, error = null, now = Date.now()) {
  await env.DB.prepare(`UPDATE sh_worker_auth_control SET
      last_success_at=CASE WHEN ? IS NULL THEN ? ELSE last_success_at END,
      last_error=?,lock_until=0,updated_at=? WHERE id=?`).bind(error, now, error, now, stateId).run();
}
async function claimRefresh(env, stateId, now = Date.now()) {
  await ensureAuthControlRow(env, stateId, now);
  const result = await env.DB.prepare(`UPDATE sh_worker_auth_control SET
      lock_until=?,last_attempt_at=?,updated_at=?
    WHERE id=? AND COALESCE(lock_until,0)<?`).bind(now + AUTH_LOCK_MS, now, now, stateId, now).run();
  return Number(result?.meta?.changes || 0) > 0;
}
async function waitForRefresh(env, stateId, previousSuccessAt, nowFn = Date.now) {
  const deadline = nowFn() + AUTH_WAIT_MS;
  while (nowFn() < deadline) {
    await sleep(1e3);
    const state = await readAuthState(env, stateId);
    if (state.lastSuccessAt > previousSuccessAt && usableSession(state, nowFn())) return state;
    if (state.lockUntil <= nowFn()) break;
  }
  return null;
}
async function ensureSakurazakaSession(env, dependencies = {}, options = {}) {
  const active = scopedEnv(env);
  const cfg = config(env);
  const nowFn = dependencies.now || Date.now;
  const now = nowFn();
  const initial = await readAuthState(active, cfg.stateId);
  if (!options.force && usableSession(initial, now)) return initial;
  if (!await claimRefresh(active, cfg.stateId, now)) {
    const waited = await waitForRefresh(active, cfg.stateId, initial.lastSuccessAt, nowFn);
    if (waited) return waited;
    throw new Error("Sakurazaka authentication refresh lock timed out");
  }
  try {
    const acquired = await (dependencies.acquireSession || acquireDirectSession)(
      env,
      dependencies.fetch
    );
    await saveSession(active, cfg.stateId, acquired, nowFn());
    await finishRefresh(active, cfg.stateId, null, nowFn());
    return readAuthState(active, cfg.stateId);
  } catch (error) {
    const message = String(error?.message || error).slice(0, 800);
    await finishRefresh(active, cfg.stateId, message, nowFn()).catch(() => {
    });
    throw error;
  }
}
var API_ORIGIN, DEFAULT_STATE_ID, DEFAULT_AUTH_HANDLE, DEFAULT_REQUEST_TIMEOUT_MS, AUTH_REFRESH_MARGIN_MS, AUTH_LOCK_MS, AUTH_WAIT_MS, USER_AGENT;
var init_sakurazaka_auth = __esm({
  "src/sakurazaka-auth.js"() {
    init_auth_state();
    init_collector_config();
    init_shared();
    init_shared_utils();
    API_ORIGIN = "https://production1.stationhead.com";
    DEFAULT_STATE_ID = "sakurazaka46jp";
    DEFAULT_AUTH_HANDLE = "ilys";
    DEFAULT_REQUEST_TIMEOUT_MS = 8e3;
    AUTH_REFRESH_MARGIN_MS = 5 * 6e4;
    AUTH_LOCK_MS = 6e4;
    AUTH_WAIT_MS = 15e3;
    USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36";
    __name(sakurazakaAuthStateId, "sakurazakaAuthStateId");
    __name(config, "config");
    __name(scopedEnv, "scopedEnv");
    __name(sleep, "sleep");
    __name(usableSession, "usableSession");
    __name(headers, "headers");
    __name(stationheadFetch, "stationheadFetch");
    __name(acquireDirectSession, "acquireDirectSession");
    __name(saveSession, "saveSession");
    __name(finishRefresh, "finishRefresh");
    __name(claimRefresh, "claimRefresh");
    __name(waitForRefresh, "waitForRefresh");
    __name(ensureSakurazakaSession, "ensureSakurazakaSession");
  }
});

// src/official-news-utils.js
var official_news_utils_exports = {};
__export(official_news_utils_exports, {
  NEWS_LIST_URL: () => NEWS_LIST_URL,
  NEWS_ORIGIN: () => NEWS_ORIGIN,
  OFFICIAL_NEWS_STATE_ID: () => OFFICIAL_NEWS_STATE_ID,
  SH_ORIGIN: () => SH_ORIGIN,
  finite: () => finite2,
  officialNewsConfig: () => officialNewsConfig,
  timedFetch: () => timedFetch
});
function nonNegative(value, fallback) {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}
function officialNewsConfig(env) {
  return {
    checkIntervalMs: positiveNumber(env.OFFICIAL_NEWS_CHECK_INTERVAL_MS, 60 * 60 * 1e3),
    earlyWindowMs: nonNegative(env.OFFICIAL_NEWS_EARLY_WINDOW_MS, 0),
    lateWindowMs: positiveNumber(env.OFFICIAL_NEWS_LATE_WINDOW_MS, 90 * 60 * 1e3),
    endConfirmPolls: positiveNumber(env.OFFICIAL_NEWS_END_CONFIRM_POLLS, 2),
    articleLimit: Math.min(positiveNumber(env.OFFICIAL_NEWS_ARTICLE_LIMIT, 20), 40),
    bodyScanCount: Math.min(positiveNumber(env.OFFICIAL_NEWS_BODY_SCAN_COUNT, 5), 10),
    handle: env.OFFICIAL_NEWS_STATIONHEAD_HANDLE || env.OFFICIAL_NEWS_SH_HANDLE || "sakurazaka46jp",
    appVersion: env.STATIONHEAD_APP_VERSION || env.SH_APP_VERSION || "1.0.0",
    requestTimeoutMs: Math.min(positiveNumber(env.REQUEST_TIMEOUT_MS, 2e4), 3e4)
  };
}
var NEWS_LIST_URL, NEWS_ORIGIN, SH_ORIGIN, OFFICIAL_NEWS_STATE_ID, finite2;
var init_official_news_utils = __esm({
  "src/official-news-utils.js"() {
    init_shared();
    NEWS_LIST_URL = "https://sakurazaka46.com/s/s46/news/list";
    NEWS_ORIGIN = "https://sakurazaka46.com";
    SH_ORIGIN = "https://production1.stationhead.com";
    OFFICIAL_NEWS_STATE_ID = "official-news";
    finite2 = finiteNumber;
    __name(nonNegative, "nonNegative");
    __name(officialNewsConfig, "officialNewsConfig");
  }
});

// src/official-news-announcements.js
async function monitorState(env) {
  return env.OTHER_DB.prepare(`SELECT last_check_at,last_success_at,last_error FROM sh_official_news_monitor_state WHERE id=?`).bind(OFFICIAL_NEWS_STATE_ID).first();
}
async function saveMonitorState(env, values) {
  const now = Date.now();
  await env.OTHER_DB.prepare(`INSERT INTO sh_official_news_monitor_state
      (id,last_check_at,last_success_at,last_error,updated_at)
      VALUES (?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        last_check_at=excluded.last_check_at,
        last_success_at=excluded.last_success_at,
        last_error=excluded.last_error,
        updated_at=excluded.updated_at`).bind(OFFICIAL_NEWS_STATE_ID, values.lastCheckAt ?? now, values.lastSuccessAt ?? null, values.lastError ?? null, now).run();
}
async function saveAnnouncement(env, article, scheduledAt, detectedAt) {
  const rawText = article.text.slice(0, 5e4);
  if (scheduledAt) {
    const row = await env.OTHER_DB.prepare(`INSERT INTO sh_official_news_announcements
        (news_id,news_url,published_date,title,event_name,scheduled_at,detected_at,updated_at,status,raw_text)
        VALUES (?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(news_id,scheduled_at) DO UPDATE SET
          news_url=excluded.news_url,published_date=excluded.published_date,
          title=excluded.title,event_name=excluded.event_name,
          updated_at=excluded.updated_at,raw_text=excluded.raw_text
        WHERE news_url IS NOT excluded.news_url
          OR published_date IS NOT excluded.published_date
          OR title IS NOT excluded.title
          OR event_name IS NOT excluded.event_name
          OR raw_text IS NOT excluded.raw_text
        RETURNING id`).bind(
      article.newsId,
      article.href,
      article.publishedDate,
      article.title,
      article.eventName,
      scheduledAt,
      detectedAt,
      detectedAt,
      "scheduled",
      rawText
    ).first();
    return Number(row?.id || 0);
  }
  const existing = await env.OTHER_DB.prepare(`SELECT id FROM sh_official_news_announcements
      WHERE news_id=? AND scheduled_at IS NULL LIMIT 1`).bind(article.newsId).first();
  if (existing?.id) {
    await env.OTHER_DB.prepare(`UPDATE sh_official_news_announcements SET
        news_url=?,published_date=?,title=?,event_name=?,updated_at=?,raw_text=?
        WHERE id=? AND (
          news_url IS NOT ? OR published_date IS NOT ? OR title IS NOT ?
          OR event_name IS NOT ? OR raw_text IS NOT ?
        )`).bind(
      article.href,
      article.publishedDate,
      article.title,
      article.eventName,
      detectedAt,
      rawText,
      existing.id,
      article.href,
      article.publishedDate,
      article.title,
      article.eventName,
      rawText
    ).run();
    return Number(existing.id);
  }
  const result = await env.OTHER_DB.prepare(`INSERT INTO sh_official_news_announcements
      (news_id,news_url,published_date,title,event_name,scheduled_at,detected_at,updated_at,status,raw_text)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(
    article.newsId,
    article.href,
    article.publishedDate,
    article.title,
    article.eventName,
    null,
    detectedAt,
    detectedAt,
    "time_unknown",
    rawText
  ).run();
  return Number(result?.meta?.last_row_id || 0);
}
async function markMissedAnnouncements(env, cfg, now) {
  await env.OTHER_DB.prepare(`UPDATE sh_official_news_announcements SET status='missed',updated_at=?
    WHERE status='scheduled' AND scheduled_at IS NOT NULL AND scheduled_at<?`).bind(now, now - cfg.lateWindowMs).run();
}
var init_official_news_announcements = __esm({
  "src/official-news-announcements.js"() {
    init_official_news_utils();
    __name(monitorState, "monitorState");
    __name(saveMonitorState, "saveMonitorState");
    __name(saveAnnouncement, "saveAnnouncement");
    __name(markMissedAnnouncements, "markMissedAnnouncements");
  }
});

// src/official-news-html.js
function decodeHtml(value) {
  return String(value || "").replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16))).replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&nbsp;", " ");
}
function stripHtml(html) {
  return decodeHtml(String(html || "").replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>|<\/div>|<\/li>|<\/h\d>/gi, "\n").replace(/<[^>]+>/g, " ")).replace(/[\t\r ]+/g, " ").replace(/\n\s+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function articleLinks(html, limit) {
  const links = [];
  const seen = /* @__PURE__ */ new Set();
  const pattern = /<a\b[^>]*href=["']([^"']*\/news\/detail\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = pattern.exec(html)) && links.length < limit) {
    const href = new URL(match[1], NEWS_ORIGIN).toString();
    const newsId = href.match(/\/news\/detail\/([^/?#]+)/i)?.[1];
    const listTitle = stripHtml(match[2]);
    if (!newsId || seen.has(newsId)) continue;
    seen.add(newsId);
    links.push({ newsId, href, listTitle });
  }
  return links;
}
function articleTitle(html, fallback) {
  const title = stripHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || fallback || "");
  return title.replace(/\s*\|\s*ニュース\s*\|\s*櫻坂46公式サイト\s*$/i, "").trim() || fallback;
}
function articleContent(html, title) {
  const text5 = stripHtml(html);
  const end = text5.indexOf("NEW ENTRY");
  const articleArea = end >= 0 ? text5.slice(0, end) : text5;
  const titleIndex = articleArea.lastIndexOf(title);
  const start = titleIndex >= 0 ? Math.max(0, titleIndex - 80) : Math.max(0, articleArea.length - 12e3);
  return articleArea.slice(start).trim();
}
function publishedDate(text5) {
  const match = String(text5 || "").match(/(20\d{2})[.年\/-](\d{1,2})[.月\/-](\d{1,2})日?/);
  return match ? `${match[1]}-${String(match[2]).padStart(2, "0")}-${String(match[3]).padStart(2, "0")}` : null;
}
function jstTimestamp(year, month, day, hour, minute) {
  const extraDays = Math.floor(hour / 24);
  const normalizedHour = hour % 24;
  return Date.UTC(year, month - 1, day + extraDays, normalizedHour - 9, minute);
}
function addJapaneseHourTimes(values, source, fallbackYear) {
  const full = /(20\d{2})年\s*(\d{1,2})月\s*(\d{1,2})日(?:\s*[（(][^）)]*[）)])?\s*(\d{1,2})時(?:\s*(\d{1,2})分)?(?:\s*頃)?/g;
  let match;
  while (match = full.exec(source)) {
    const [year, month, day, hour] = match.slice(1, 5).map(Number);
    values.add(jstTimestamp(year, month, day, hour, Number(match[5] || 0)));
  }
  const dottedFull = /(20\d{2})\.(\d{1,2})\.(\d{1,2})\s*[（(][^）)]*[）)]\s*(\d{1,2})\s*[:：]\s*(\d{2})/g;
  while (match = dottedFull.exec(source)) {
    values.add(jstTimestamp(...match.slice(1, 6).map(Number)));
  }
  const dottedPartial = /(?<![\d.])(\d{1,2})\.(\d{1,2})\s*[（(][^）)]*[）)]\s*(\d{1,2})\s*[:：]\s*(\d{2})/g;
  while (match = dottedPartial.exec(source)) {
    const [month, day, hour, minute] = match.slice(1, 5).map(Number);
    values.add(jstTimestamp(fallbackYear, month, day, hour, minute));
  }
  const partial = /(?<![年\d])(\d{1,2})月\s*(\d{1,2})日(?:\s*[（(][^）)]*[）)])?\s*(\d{1,2})時(?:\s*(\d{1,2})分)?(?:\s*頃)?/g;
  while (match = partial.exec(source)) {
    const [month, day, hour] = match.slice(1, 4).map(Number);
    values.add(jstTimestamp(fallbackYear, month, day, hour, Number(match[4] || 0)));
  }
}
function addFallbackDateTimes(values, source, fallbackDate) {
  if (values.size || !/^20\d{2}-\d{2}-\d{2}$/.test(String(fallbackDate || ""))) return;
  const [year, month, day] = fallbackDate.split("-").map(Number);
  const standalone = /(?<![\d月日])(\d{1,2})時(?:\s*(\d{1,2})分)?(?:\s*頃)?/g;
  let match;
  while (match = standalone.exec(source)) {
    values.add(jstTimestamp(year, month, day, Number(match[1]), Number(match[2] || 0)));
  }
}
function scheduleTimes(text5, fallbackYear, fallbackDate = null) {
  const source = String(text5 || "");
  const values = /* @__PURE__ */ new Set();
  const full = /(20\d{2})年\s*(\d{1,2})月\s*(\d{1,2})日(?:\s*[（(][^）)]*[）)])?\s*(\d{1,2})\s*[:：]\s*(\d{2})/g;
  let match;
  while (match = full.exec(source)) values.add(jstTimestamp(...match.slice(1, 6).map(Number)));
  const partial = /(?<!\d)(\d{1,2})月\s*(\d{1,2})日(?:\s*[（(][^）)]*[）)])?\s*(\d{1,2})\s*[:：]\s*(\d{2})/g;
  while (match = partial.exec(source)) {
    const [month, day, hour, minute] = match.slice(1, 5).map(Number);
    values.add(jstTimestamp(fallbackYear, month, day, hour, minute));
  }
  addJapaneseHourTimes(values, source, fallbackYear);
  addFallbackDateTimes(values, source, fallbackDate);
  return [...values].filter(Number.isFinite).sort((a, b) => a - b);
}
function eventName(title) {
  return String(title || "\u6AFB\u574246 Stationhead").replace(/\s*開催決定[！!。]?\s*$/u, "").replace(/\s+/g, " ").trim();
}
var init_official_news_html = __esm({
  "src/official-news-html.js"() {
    init_official_news_utils();
    __name(decodeHtml, "decodeHtml");
    __name(stripHtml, "stripHtml");
    __name(articleLinks, "articleLinks");
    __name(articleTitle, "articleTitle");
    __name(articleContent, "articleContent");
    __name(publishedDate, "publishedDate");
    __name(jstTimestamp, "jstTimestamp");
    __name(addJapaneseHourTimes, "addJapaneseHourTimes");
    __name(addFallbackDateTimes, "addFallbackDateTimes");
    __name(scheduleTimes, "scheduleTimes");
    __name(eventName, "eventName");
  }
});

// src/official-news-check-stages.js
var official_news_check_stages_exports = {};
__export(official_news_check_stages_exports, {
  completeOfficialNewsCheck: () => completeOfficialNewsCheck,
  runOfficialNewsDetailStage: () => runOfficialNewsDetailStage,
  runOfficialNewsListStage: () => runOfficialNewsListStage
});
function compactCandidate(link) {
  return {
    newsId: String(link?.newsId || "").slice(0, 100),
    href: String(link?.href || "").slice(0, 1e3),
    listTitle: String(link?.listTitle || "").slice(0, 500)
  };
}
async function recordFailure(env, now, error, dependencies, event) {
  const readState = dependencies.monitorState || monitorState;
  const writeState = dependencies.saveMonitorState || saveMonitorState;
  const state = await readState(env).catch(() => null);
  const message = String(error?.message || error).slice(0, 1e3);
  await writeState(env, {
    lastCheckAt: now,
    lastSuccessAt: state?.last_success_at,
    lastError: message
  }).catch(() => {
  });
  console.error(JSON.stringify({ event, error: message }));
  return { skipped: true, failed: true, reason: event };
}
async function runOfficialNewsListStage(env, cfg, now, dependencies = {}) {
  const readState = dependencies.monitorState || monitorState;
  const markMissed = dependencies.markMissedAnnouncements || markMissedAnnouncements;
  const fetchImpl = dependencies.fetch || timedFetch;
  const parseLinks = dependencies.articleLinks || articleLinks;
  const state = await readState(env);
  const pinned = {
    newsId: "R00641",
    href: "https://sakurazaka46.com/s/s46/news/detail/R00641?ima=0000",
    listTitle: "LIVE Blu-ray BOX \u30EA\u30EA\u30FC\u30B9\u8A18\u5FF5 Stationhead\u30EA\u30B9\u30CB\u30F3\u30B0\u30D1\u30FC\u30C6\u30A3\u30FC\u958B\u50AC\u6C7A\u5B9A\uFF01"
  };
  let pinnedIncomplete = false;
  if (env?.OTHER_DB?.prepare) {
    const saved = await env.OTHER_DB.prepare(`SELECT COUNT(DISTINCT scheduled_at) AS count
      FROM sh_official_news_announcements
      WHERE news_id=? AND scheduled_at IS NOT NULL`).bind(pinned.newsId).first();
    pinnedIncomplete = Number(saved?.count || 0) < 7;
  }
  if (!pinnedIncomplete && Number(state?.last_check_at || 0) && now - Number(state.last_check_at) < cfg.checkIntervalMs) {
    return { skipped: true, failed: false, reason: "not-due", candidates: [] };
  }
  await markMissed(env, cfg, now);
  try {
    const response = await fetchImpl(NEWS_LIST_URL, {
      headers: NEWS_HEADERS,
      cf: { cacheEverything: true, cacheTtl: Math.floor(cfg.checkIntervalMs / 1e3) }
    }, cfg.requestTimeoutMs);
    if (!response.ok) throw new Error(`official news list HTTP ${response.status}`);
    const html = await response.text();
    const links = parseLinks(html, cfg.articleLimit);
    const candidates = links.filter((link, index) => index < cfg.bodyScanCount || /station\s*head/i.test(link.listTitle)).map(compactCandidate).filter((link) => link.newsId && link.href);
    if (pinnedIncomplete && !candidates.some((link) => link.newsId === pinned.newsId)) {
      candidates.push(compactCandidate(pinned));
    }
    return { skipped: false, failed: false, reason: null, candidates };
  } catch (error) {
    return recordFailure(env, now, error, dependencies, "official_news_list_failed");
  }
}
async function runOfficialNewsDetailStage(env, cfg, now, candidate, dependencies = {}) {
  const fetchImpl = dependencies.fetch || timedFetch;
  const parseTitle = dependencies.articleTitle || articleTitle;
  const parseContent = dependencies.articleContent || articleContent;
  const parsePublishedDate = dependencies.publishedDate || publishedDate;
  const parseScheduleTimes = dependencies.scheduleTimes || scheduleTimes;
  const parseEventName = dependencies.eventName || eventName;
  const save = dependencies.saveAnnouncement || saveAnnouncement;
  try {
    const response = await fetchImpl(candidate.href, {
      headers: NEWS_HEADERS,
      cf: { cacheEverything: true, cacheTtl: Math.floor(cfg.checkIntervalMs / 1e3) }
    }, cfg.requestTimeoutMs);
    if (!response.ok) throw new Error(`official news detail ${candidate.newsId} HTTP ${response.status}`);
    const detailHtml = await response.text();
    const title = parseTitle(detailHtml, candidate.listTitle);
    const text5 = parseContent(detailHtml, title);
    if (!/station\s*head/i.test(text5)) {
      return { skipped: true, failed: false, reason: "not-stationhead", saved: 0 };
    }
    const date = parsePublishedDate(text5);
    const year = Number(date?.slice(0, 4)) || new Date(now + 9 * 36e5).getUTCFullYear();
    const times = parseScheduleTimes(text5, year, date);
    const article = {
      ...candidate,
      title,
      publishedDate: date,
      eventName: parseEventName(title),
      text: text5
    };
    if (!times.length) {
      await save(env, article, null, now);
      console.warn(JSON.stringify({
        event: "official_news_time_unknown",
        news_id: candidate.newsId,
        title
      }));
      return { skipped: false, failed: false, reason: null, saved: 1 };
    }
    for (const scheduledAt of times) {
      await save(env, article, scheduledAt, now);
      console.log(JSON.stringify({
        event: "official_news_announcement_saved",
        news_id: candidate.newsId,
        scheduled_at: scheduledAt,
        title
      }));
    }
    return { skipped: false, failed: false, reason: null, saved: times.length };
  } catch (error) {
    return recordFailure(env, now, error, dependencies, "official_news_detail_failed");
  }
}
async function completeOfficialNewsCheck(env, now, dependencies = {}) {
  const writeState = dependencies.saveMonitorState || saveMonitorState;
  await writeState(env, { lastCheckAt: now, lastSuccessAt: now, lastError: null });
  return { skipped: false, failed: false, reason: null };
}
var NEWS_HEADERS;
var init_official_news_check_stages = __esm({
  "src/official-news-check-stages.js"() {
    init_official_news_announcements();
    init_official_news_html();
    init_official_news_utils();
    NEWS_HEADERS = Object.freeze({
      accept: "text/html,application/xhtml+xml",
      "user-agent": "stationhead-monitor/1.0"
    });
    __name(compactCandidate, "compactCandidate");
    __name(recordFailure, "recordFailure");
    __name(runOfficialNewsListStage, "runOfficialNewsListStage");
    __name(runOfficialNewsDetailStage, "runOfficialNewsDetailStage");
    __name(completeOfficialNewsCheck, "completeOfficialNewsCheck");
  }
});

// ../packages/sh-shared/api-utils.mjs
function observedAtFrom(body, fallback) {
  const observedAt = num(body?.observed_at);
  if (observedAt != null) return observedAt;
  return arguments.length >= 2 ? fallback : Date.now();
}
function num(value) {
  if (value === void 0 || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function bool(value) {
  if (value === void 0 || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(normalized)) return 1;
    if (["false", "0", "no", "off", ""].includes(normalized)) return 0;
    return null;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return value === 0 ? 0 : 1;
  }
  return null;
}
function text3(value) {
  return value === void 0 || value === null ? null : String(value);
}
var init_api_utils = __esm({
  "../packages/sh-shared/api-utils.mjs"() {
    __name(observedAtFrom, "observedAtFrom");
    __name(num, "num");
    __name(bool, "bool");
    __name(text3, "text");
  }
});

// ../packages/sh-shared/ingest-claim.mjs
function sourceIdentity(body, defaults = {}) {
  const collectorId = String(body?.collector_id || defaults.collectorId || "unknown").trim().slice(0, 200) || "unknown";
  return { collectorId, collectorKind: "cloud", sourcePriority: 100 };
}
function canonical(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  return `{${Object.keys(value).filter((key) => key !== "bite_count").sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
}
function payloadFingerprint(value) {
  return canonical(value);
}
async function payloadHashFingerprint(fingerprint) {
  const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(fingerprint));
  return [...new Uint8Array(bytes)].map((part) => part.toString(16).padStart(2, "0")).join("");
}
async function payloadHash(value) {
  return payloadHashFingerprint(payloadFingerprint(value));
}
async function writeClaim(db, incoming, firstSeenAt) {
  return db.prepare(`INSERT INTO sh_ingest_claims (
      dedupe_key,data_type,collector_id,collector_kind,source_priority,
      observed_at,payload_hash,first_seen_at,updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?)
    ON CONFLICT(dedupe_key) DO UPDATE SET
      data_type=excluded.data_type,collector_id=excluded.collector_id,
      collector_kind=excluded.collector_kind,source_priority=excluded.source_priority,
      observed_at=excluded.observed_at,payload_hash=excluded.payload_hash,
      updated_at=excluded.updated_at
    WHERE excluded.source_priority>sh_ingest_claims.source_priority
       OR (excluded.source_priority=sh_ingest_claims.source_priority
           AND excluded.observed_at>=sh_ingest_claims.observed_at)`).bind(
    incoming.dedupeKey,
    incoming.dataType,
    incoming.collectorId,
    incoming.collectorKind,
    incoming.sourcePriority,
    incoming.observedAt,
    incoming.hash,
    firstSeenAt,
    Date.now()
  ).run();
}
async function logConflict(db, existing, incoming, resolution, metadata) {
  await db.prepare(`INSERT INTO sh_ingest_conflicts (
      dedupe_key,data_type,canonical_collector_id,canonical_priority,canonical_hash,
      incoming_collector_id,incoming_priority,incoming_hash,observed_at,detected_at,
      resolution,metadata_json
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
    incoming.dedupeKey,
    incoming.dataType,
    existing?.collector_id || null,
    existing?.source_priority ?? null,
    existing?.payload_hash || null,
    incoming.collectorId,
    incoming.sourcePriority,
    incoming.hash,
    incoming.observedAt,
    Date.now(),
    resolution,
    JSON.stringify(metadata || null)
  ).run();
}
async function recentEquivalentQueueClaim(db, incoming) {
  if (incoming.dataType !== "queue") return null;
  return db.prepare(`SELECT dedupe_key,collector_id,collector_kind,source_priority,
    observed_at,payload_hash,first_seen_at FROM sh_ingest_claims
    WHERE data_type='queue' AND payload_hash=? AND observed_at>=?
    ORDER BY source_priority DESC,observed_at DESC LIMIT 1`).bind(incoming.hash, incoming.observedAt - QUEUE_DUPLICATE_WINDOW_MS).first();
}
async function claimWrite(db, options) {
  const incoming = {
    dedupeKey: String(options.dedupeKey || "").slice(0, 500),
    dataType: String(options.dataType || "unknown").slice(0, 100),
    collectorId: String(options.collectorId || "unknown").slice(0, 200),
    collectorKind: String(options.collectorKind || "unknown").slice(0, 50),
    sourcePriority: Number(options.sourcePriority ?? 0),
    observedAt: Number(options.observedAt || Date.now()),
    hash: options.hash || await payloadHash(options.payload)
  };
  if (!incoming.dedupeKey) throw new Error("dedupe key is required");
  let recentQueue = null;
  let recentQueueChecked = false;
  const hashScopedQueueKey = incoming.dataType === "queue" && incoming.dedupeKey.endsWith(`:hash:${incoming.hash}`);
  if (hashScopedQueueKey) {
    recentQueueChecked = true;
    try {
      recentQueue = await recentEquivalentQueueClaim(db, incoming);
    } catch (error) {
      if (/no such table/i.test(String(error?.message || ""))) {
        return { accepted: true, duplicate: false, reason: "claims_not_installed", hash: incoming.hash };
      }
      throw error;
    }
    if (recentQueue && incoming.sourcePriority <= Number(recentQueue.source_priority || 0)) {
      return {
        accepted: false,
        duplicate: true,
        reason: recentQueue.dedupe_key === incoming.dedupeKey ? "same_payload" : "same_queue_payload_checkpoint",
        hash: incoming.hash,
        existing: recentQueue
      };
    }
  }
  let existing;
  try {
    existing = await db.prepare(`SELECT collector_id,collector_kind,source_priority,
      observed_at,payload_hash,first_seen_at FROM sh_ingest_claims WHERE dedupe_key=?`).bind(incoming.dedupeKey).first();
  } catch (error) {
    if (/no such table/i.test(String(error?.message || ""))) {
      return { accepted: true, duplicate: false, reason: "claims_not_installed", hash: incoming.hash };
    }
    throw error;
  }
  if (!existing) {
    if (!recentQueueChecked) {
      recentQueue = await recentEquivalentQueueClaim(db, incoming).catch((error) => {
        if (/no such table/i.test(String(error?.message || ""))) return null;
        throw error;
      });
    }
    if (recentQueue && incoming.sourcePriority <= Number(recentQueue.source_priority || 0)) {
      return {
        accepted: false,
        duplicate: true,
        reason: "same_queue_payload_checkpoint",
        hash: incoming.hash,
        existing: recentQueue
      };
    }
  }
  if (existing?.payload_hash === incoming.hash) {
    const promoted = incoming.sourcePriority > Number(existing.source_priority || 0);
    if (promoted) await writeClaim(db, incoming, Number(existing.first_seen_at || Date.now()));
    return {
      accepted: false,
      duplicate: true,
      reason: promoted ? "same_payload_promoted" : "same_payload",
      hash: incoming.hash,
      existing
    };
  }
  const replace = !existing || incoming.sourcePriority > Number(existing.source_priority || 0) || incoming.sourcePriority === Number(existing.source_priority || 0) && incoming.observedAt >= Number(existing.observed_at || 0);
  if (!replace) {
    await logConflict(db, existing, incoming, "kept_higher_priority", options.metadata).catch(() => {
    });
    return { accepted: false, duplicate: false, reason: "lower_priority", hash: incoming.hash, existing };
  }
  const result = await writeClaim(db, incoming, Number(existing?.first_seen_at || Date.now()));
  if (existing) await logConflict(db, existing, incoming, "replaced_by_priority", options.metadata).catch(() => {
  });
  const accepted = Number(result?.meta?.changes || 0) > 0;
  return {
    accepted,
    duplicate: false,
    reason: accepted ? existing ? "replaced" : "claimed" : "lost_race",
    hash: incoming.hash,
    existing
  };
}
var encoder, minuteBucket, QUEUE_DUPLICATE_WINDOW_MS;
var init_ingest_claim = __esm({
  "../packages/sh-shared/ingest-claim.mjs"() {
    encoder = new TextEncoder();
    minuteBucket = /* @__PURE__ */ __name((value) => Math.floor(Number(value) / 6e4) * 6e4, "minuteBucket");
    QUEUE_DUPLICATE_WINDOW_MS = 60 * 60 * 1e3;
    __name(sourceIdentity, "sourceIdentity");
    __name(canonical, "canonical");
    __name(payloadFingerprint, "payloadFingerprint");
    __name(payloadHashFingerprint, "payloadHashFingerprint");
    __name(payloadHash, "payloadHash");
    __name(writeClaim, "writeClaim");
    __name(logConflict, "logConflict");
    __name(recentEquivalentQueueClaim, "recentEquivalentQueueClaim");
    __name(claimWrite, "claimWrite");
  }
});

// ../packages/sh-shared/solo-activity-counts.mjs
async function saveSoloActivityCounts() {
  return {
    accepted: 0,
    total: 0,
    velocity: 0,
    velocityUpdated: false,
    retired: true
  };
}
var init_solo_activity_counts = __esm({
  "../packages/sh-shared/solo-activity-counts.mjs"() {
    __name(saveSoloActivityCounts, "saveSoloActivityCounts");
  }
});

// ../packages/sh-shared/host-ingest.mjs
function stationClaimPayload(data) {
  return {
    session_id: num(data.session_id),
    station_id: num(data.station_id),
    broadcast_id: num(data.broadcast_id),
    is_broadcasting: bool(data.is_broadcasting),
    status: text3(data.status),
    chat_status: text3(data.chat_status),
    listener_count: num(data.listener_count),
    guest_count: num(data.guest_count),
    total_listens: num(data.total_listens),
    channel_id: num(data.channel_id),
    channel_alias: text3(data.channel_alias),
    current_track_id: num(data.current_track_id),
    current_spotify_id: text3(data.current_spotify_id),
    queue_id: num(data.queue_id),
    queue_start_time: num(data.queue_start_time)
  };
}
function queueClaimPayload(data) {
  return {
    session_id: num(data.session_id),
    station_id: num(data.station_id),
    queue_id: num(data.queue_id),
    start_time: num(data.start_time),
    is_paused: bool(data.is_paused),
    current_track_id: num(data.current_track_id),
    current_spotify_id: text3(data.current_spotify_id),
    tracks: (Array.isArray(data.tracks) ? data.tracks : []).map((track) => ({
      position: num(track.position),
      queue_track_id: num(track.queue_track_id),
      stationhead_track_id: num(track.stationhead_track_id),
      spotify_id: text3(track.spotify_id),
      deezer_id: text3(track.deezer_id),
      isrc: text3(track.isrc),
      duration_ms: num(track.duration_ms),
      bite_count: data?.claim_bite_count_changes === true ? num(track.bite_count) : null
    }))
  };
}
async function updateSessionProfile(db, data) {
  const sessionId = num(data.session_id);
  if (sessionId == null) throw new Error("session-scoped profile requires session_id");
  await db.prepare(`UPDATE sh_host_broadcast_sessions SET
      account_id=COALESCE(account_id,?),
      followers_start=COALESCE(followers_start,?),
      total_streams_start=COALESCE(total_streams_start,?)
    WHERE id=? AND (
      (account_id IS NULL AND ? IS NOT NULL)
      OR (followers_start IS NULL AND ? IS NOT NULL)
      OR (total_streams_start IS NULL AND ? IS NOT NULL)
    )`).bind(
    num(data.account_id),
    num(data.followers),
    num(data.total_streams),
    sessionId,
    num(data.account_id),
    num(data.followers),
    num(data.total_streams)
  ).run();
}
async function openSession(db, observedAt, data) {
  const startedAt = num(data.started_at) ?? observedAt;
  const sourceScope = text3(data.source_scope) || "sakurazaka46jp_solo";
  await db.prepare(`INSERT INTO sh_host_broadcast_sessions (
      source_scope,handle,account_id,station_id,broadcast_id,broadcast_stream_id,
      started_at,confirmed_at,ended_at,status,detection_reason,end_reason,
      buddies_station_id,channel_id,channel_alias,total_listens_start,total_listens_end,
      followers_start,followers_end,total_streams_start,total_streams_end,
      peak_listeners,listener_sum,listener_sample_count,average_listeners,
      track_count,comment_count,last_observed_at
    ) VALUES (?,?,?,?,?,?,?,NULL,NULL,'provisional',?,NULL,?,?,?, ?,NULL,?,NULL,?,NULL,NULL,0,0,NULL,0,0,?)
    ON CONFLICT(source_scope,handle,station_id,started_at) DO UPDATE SET
      account_id=COALESCE(excluded.account_id,sh_host_broadcast_sessions.account_id),
      broadcast_id=COALESCE(excluded.broadcast_id,sh_host_broadcast_sessions.broadcast_id),
      broadcast_stream_id=COALESCE(excluded.broadcast_stream_id,sh_host_broadcast_sessions.broadcast_stream_id),
      detection_reason=excluded.detection_reason,
      buddies_station_id=excluded.buddies_station_id,
      channel_id=excluded.channel_id,
      channel_alias=excluded.channel_alias,
      last_observed_at=excluded.last_observed_at`).bind(
    sourceScope,
    text3(data.handle),
    num(data.account_id),
    num(data.station_id),
    num(data.broadcast_id),
    text3(data.broadcast_stream_id),
    startedAt,
    text3(data.detection_reason),
    num(data.buddies_station_id),
    num(data.channel_id),
    text3(data.channel_alias),
    num(data.total_listens_start),
    num(data.followers_start),
    num(data.total_streams_start),
    observedAt
  ).run();
  return db.prepare(`SELECT id FROM sh_host_broadcast_sessions
    WHERE source_scope=? AND handle=? AND station_id=? AND started_at=? LIMIT 1`).bind(sourceScope, text3(data.handle), num(data.station_id), startedAt).first();
}
async function confirmSession(db, observedAt, data) {
  await db.prepare(`UPDATE sh_host_broadcast_sessions
    SET status='active',confirmed_at=COALESCE(confirmed_at,?),last_observed_at=? WHERE id=?`).bind(num(data.confirmed_at) ?? observedAt, observedAt, num(data.session_id)).run();
}
function listenerAggregateDelta(oldListener, newListener) {
  const before = num(oldListener);
  const after = num(newListener);
  return {
    sum: (after ?? 0) - (before ?? 0),
    count: (after == null ? 0 : 1) - (before == null ? 0 : 1)
  };
}
function sessionAggregateStatement(db, data, observedAt, sessionId, peak, listenerSum, sampleCount) {
  return db.prepare(`UPDATE sh_host_broadcast_sessions SET
      account_id=COALESCE(?,account_id),broadcast_id=COALESCE(?,broadcast_id),
      peak_listeners=?,listener_sum=?,listener_sample_count=?,average_listeners=?,
      total_listens_end=COALESCE(?,total_listens_end),last_observed_at=?
    WHERE id=?`).bind(
    num(data.account_id),
    num(data.broadcast_id),
    peak,
    listenerSum,
    sampleCount,
    sampleCount ? listenerSum / sampleCount : null,
    num(data.total_listens),
    observedAt,
    sessionId
  );
}
async function saveStationSnapshot(db, observedAt, data) {
  const sessionId = num(data.session_id);
  const bucket = minuteBucket(observedAt);
  const state = await db.prepare(`SELECT
      sessions.listener_sum,sessions.listener_sample_count,sessions.peak_listeners,
      snapshots.id AS snapshot_id,snapshots.listener_count AS old_listener
    FROM sh_host_broadcast_sessions sessions
    LEFT JOIN sh_host_station_snapshots snapshots ON snapshots.id=(
      SELECT id FROM sh_host_station_snapshots
      WHERE session_id=sessions.id AND observed_at>=? AND observed_at<?
      ORDER BY observed_at DESC,id DESC LIMIT 1
    )
    WHERE sessions.id=?`).bind(bucket, bucket + 6e4, sessionId).first();
  const values = [
    sessionId,
    observedAt,
    text3(data.source_scope),
    text3(data.handle),
    num(data.account_id),
    num(data.station_id),
    num(data.broadcast_id),
    num(data.broadcast_start_time),
    bool(data.is_broadcasting),
    text3(data.status),
    text3(data.chat_status),
    num(data.listener_count),
    num(data.guest_count),
    num(data.total_listens),
    num(data.channel_id),
    text3(data.channel_alias),
    num(data.current_track_id),
    text3(data.current_spotify_id),
    num(data.queue_id),
    num(data.queue_start_time),
    num(data.comment_velocity)
  ];
  const snapshotStatement = state?.snapshot_id ? db.prepare(`UPDATE sh_host_station_snapshots SET
        session_id=?,observed_at=?,source_scope=?,handle=?,account_id=?,station_id=?,
        broadcast_id=?,broadcast_start_time=?,is_broadcasting=?,status=?,chat_status=?,
        listener_count=?,guest_count=?,total_listens=?,channel_id=?,channel_alias=?,
        current_track_id=?,current_spotify_id=?,queue_id=?,queue_start_time=?,
        comment_velocity=COALESCE(?,comment_velocity),raw_json=NULL
      WHERE id=?`).bind(...values, state.snapshot_id) : db.prepare(`INSERT INTO sh_host_station_snapshots (
        session_id,observed_at,source_scope,handle,account_id,station_id,
        broadcast_id,broadcast_start_time,is_broadcasting,status,chat_status,
        listener_count,guest_count,total_listens,channel_id,channel_alias,
        current_track_id,current_spotify_id,queue_id,queue_start_time,comment_velocity,raw_json
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)`).bind(...values);
  if (!state) {
    await snapshotStatement.run();
    return;
  }
  const delta = listenerAggregateDelta(state.old_listener, data.listener_count);
  const listenerSum = Math.max(0, (num(state.listener_sum) ?? 0) + delta.sum);
  const sampleCount = Math.max(0, (num(state.listener_sample_count) ?? 0) + delta.count);
  const listener = num(data.listener_count);
  let peak = Math.max(num(state.peak_listeners) ?? 0, listener ?? 0) || null;
  const correction = num(state.old_listener) != null && num(state.old_listener) >= (num(state.peak_listeners) ?? 0) && (listener == null || listener < num(state.old_listener));
  if (!correction) {
    await db.batch([
      snapshotStatement,
      sessionAggregateStatement(db, data, observedAt, sessionId, peak, listenerSum, sampleCount)
    ]);
    return;
  }
  await snapshotStatement.run();
  const peakRow = await db.prepare(`SELECT MAX(listener_count) AS peak
    FROM sh_host_station_snapshots WHERE session_id=?`).bind(sessionId).first();
  peak = num(peakRow?.peak);
  await sessionAggregateStatement(db, data, observedAt, sessionId, peak, listenerSum, sampleCount).run();
}
async function recountSessionTracks(db, sessionId) {
  const count = await db.prepare(`SELECT COUNT(DISTINCT COALESCE(
      CAST(stationhead_track_id AS TEXT),spotify_id,CAST(queue_track_id AS TEXT))) AS count
    FROM sh_host_queue_items WHERE session_id=?`).bind(sessionId).first();
  const trackCount = num(count?.count) ?? 0;
  await db.prepare(`UPDATE sh_host_broadcast_sessions SET track_count=?
    WHERE id=? AND track_count IS NOT ?`).bind(trackCount, sessionId, trackCount).run();
}
async function saveQueue(db, observedAt, data) {
  const sessionId = num(data.session_id);
  const tracks = Array.isArray(data.tracks) ? data.tracks : [];
  let previous = null;
  try {
    previous = await db.prepare(`SELECT queue_start_time
      FROM sh_host_queue_snapshots WHERE session_id=?
      ORDER BY observed_at DESC LIMIT 1`).bind(sessionId).first();
  } catch {
    previous = null;
  }
  const queueStartTime = num(data.start_time);
  const recount = !previous || num(previous.queue_start_time) !== queueStartTime;
  await db.prepare(`INSERT INTO sh_host_queue_snapshots (
      session_id,observed_at,station_id,queue_id,queue_start_time,is_paused,
      queue_hash,current_track_id,current_spotify_id,raw_json
    ) VALUES (?,?,?,?,?,?,?,?,?,NULL)`).bind(
    sessionId,
    observedAt,
    num(data.station_id),
    num(data.queue_id),
    num(data.start_time),
    bool(data.is_paused),
    text3(data.queue_hash),
    num(data.current_track_id),
    text3(data.current_spotify_id)
  ).run();
  if (tracks.length) {
    await db.batch(tracks.map((track) => db.prepare(`INSERT INTO sh_host_queue_items (
        session_id,observed_at,station_id,queue_id,queue_start_time,position,
        queue_track_id,stationhead_track_id,spotify_id,deezer_id,isrc,
        duration_ms,preview_url,bite_count,raw_json
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)
      ON CONFLICT(session_id,queue_start_time,position) DO UPDATE SET
        observed_at=excluded.observed_at,queue_id=excluded.queue_id,
        queue_track_id=excluded.queue_track_id,stationhead_track_id=excluded.stationhead_track_id,
        spotify_id=excluded.spotify_id,deezer_id=excluded.deezer_id,isrc=excluded.isrc,
        duration_ms=excluded.duration_ms,preview_url=excluded.preview_url,
        bite_count=excluded.bite_count,raw_json=NULL
      WHERE sh_host_queue_items.queue_id IS NOT excluded.queue_id
        OR sh_host_queue_items.queue_track_id IS NOT excluded.queue_track_id
        OR sh_host_queue_items.stationhead_track_id IS NOT excluded.stationhead_track_id
        OR sh_host_queue_items.spotify_id IS NOT excluded.spotify_id
        OR sh_host_queue_items.deezer_id IS NOT excluded.deezer_id
        OR sh_host_queue_items.isrc IS NOT excluded.isrc
        OR sh_host_queue_items.duration_ms IS NOT excluded.duration_ms
        OR sh_host_queue_items.preview_url IS NOT excluded.preview_url
        OR sh_host_queue_items.bite_count IS NOT excluded.bite_count`).bind(
      sessionId,
      observedAt,
      num(data.station_id),
      num(data.queue_id),
      num(data.start_time),
      num(track.position),
      num(track.queue_track_id),
      num(track.stationhead_track_id),
      text3(track.spotify_id),
      text3(track.deezer_id),
      text3(track.isrc),
      num(track.duration_ms),
      text3(track.preview_url),
      num(track.bite_count)
    )));
  }
  if (recount) await recountSessionTracks(db, sessionId);
}
async function closeSession(db, observedAt, data) {
  await recountSessionTracks(db, num(data.session_id)).catch(() => {
  });
  await db.prepare(`UPDATE sh_host_broadcast_sessions SET
      ended_at=?,status=?,end_reason=?,total_listens_end=COALESCE(?,total_listens_end),
      followers_end=COALESCE(?,followers_end),total_streams_end=COALESCE(?,total_streams_end),
      average_listeners=CASE WHEN listener_sample_count>0
        THEN CAST(listener_sum AS REAL)/listener_sample_count ELSE NULL END,
      last_observed_at=?,raw_end_json=NULL WHERE id=?`).bind(
    num(data.ended_at) ?? observedAt,
    text3(data.status) || "ended",
    text3(data.end_reason),
    num(data.total_listens_end),
    num(data.followers_end),
    num(data.total_streams_end),
    observedAt,
    num(data.session_id)
  ).run();
}
async function claimForType(db, type, observedAt, data, source) {
  if (type === "host_profile_snapshot") {
    const sessionId = num(data.session_id);
    if (sessionId == null) return null;
    return claimWrite(db, {
      dedupeKey: `profile:sakurazaka46jp:session:${sessionId}:minute:${minuteBucket(observedAt)}`,
      dataType: type,
      ...source,
      observedAt,
      payload: {
        account_id: num(data.account_id),
        followers: num(data.followers),
        total_streams: num(data.total_streams)
      }
    });
  }
  if (type === "solo_station_snapshot") {
    return claimWrite(db, {
      dedupeKey: `solo:${num(data.session_id) ?? 0}:minute:${minuteBucket(observedAt)}`,
      dataType: type,
      ...source,
      observedAt,
      payload: stationClaimPayload(data)
    });
  }
  if (type === "solo_queue") {
    const payload = queueClaimPayload(data);
    const hash = await payloadHash(payload);
    return claimWrite(db, {
      dedupeKey: `solo:${num(data.session_id) ?? 0}:queue:${num(data.start_time) ?? 0}:hash:${hash}`,
      dataType: type,
      ...source,
      observedAt,
      payload,
      hash
    });
  }
  return null;
}
async function persistHostEvent(env, body) {
  const db = env?.OTHER_DB;
  const claimDb = env?.DB || db;
  if (!db) return { ok: false, status: 500, error: "OTHER_DB binding missing" };
  if (!claimDb) return { ok: false, status: 500, error: "claim DB binding missing" };
  const type = body?.type;
  const observedAt = observedAtFrom(body);
  const data = body?.data ?? {};
  if (type === "solo_ws_event") {
    return { ok: false, status: 410, error: "raw solo event ingestion retired" };
  }
  if (type === "solo_comments") {
    const result = await saveSoloActivityCounts(db, observedAt, data);
    return { ok: true, type, accepted: result.accepted, total: result.total };
  }
  const source = sourceIdentity(body, {
    collectorId: body?.collector_id,
    collectorKind: "worker"
  });
  const claim = await claimForType(claimDb, type, observedAt, data, source);
  if (claim && !claim.accepted) {
    return {
      ok: true,
      type,
      accepted: false,
      duplicate: claim.duplicate,
      claim_reason: claim.reason
    };
  }
  switch (type) {
    case "host_profile_snapshot":
      await updateSessionProfile(db, data);
      break;
    case "solo_session_open": {
      const row = await openSession(db, observedAt, data);
      return { ok: true, type, accepted: true, session_id: row?.id ?? null };
    }
    case "solo_session_confirm":
      await confirmSession(db, observedAt, data);
      break;
    case "solo_station_snapshot":
      await saveStationSnapshot(db, observedAt, data);
      break;
    case "solo_queue":
      await saveQueue(db, observedAt, data);
      break;
    case "solo_session_close":
      await closeSession(db, observedAt, data);
      break;
    default:
      return { ok: false, status: 400, error: `unknown type: ${String(type || "")}` };
  }
  return { ok: true, type, accepted: true };
}
var init_host_ingest = __esm({
  "../packages/sh-shared/host-ingest.mjs"() {
    init_api_utils();
    init_ingest_claim();
    init_solo_activity_counts();
    __name(stationClaimPayload, "stationClaimPayload");
    __name(queueClaimPayload, "queueClaimPayload");
    __name(updateSessionProfile, "updateSessionProfile");
    __name(openSession, "openSession");
    __name(confirmSession, "confirmSession");
    __name(listenerAggregateDelta, "listenerAggregateDelta");
    __name(sessionAggregateStatement, "sessionAggregateStatement");
    __name(saveStationSnapshot, "saveStationSnapshot");
    __name(recountSessionTracks, "recountSessionTracks");
    __name(saveQueue, "saveQueue");
    __name(closeSession, "closeSession");
    __name(claimForType, "claimForType");
    __name(persistHostEvent, "persistHostEvent");
  }
});

// src/track-metadata-quality.js
function normalizedText(value) {
  return String(value ?? "").trim();
}
function looksLikeSpotifyTrackId(value) {
  return SPOTIFY_TRACK_ID_PATTERN.test(normalizedText(value));
}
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
function isSpotifyIdPlaceholder(value, spotifyId) {
  const text5 = normalizedText(value);
  const id = normalizedText(spotifyId);
  return Boolean(text5 && id && text5 === id);
}
function trackTitleValue(value) {
  const text5 = normalizedText(value);
  if (!text5) return null;
  return TITLE_PLACEHOLDERS.has(text5.normalize("NFKC").toLowerCase()) ? null : text5;
}
function trackArtistValue(value) {
  const text5 = normalizedText(value);
  if (!text5) return null;
  return ARTIST_PLACEHOLDERS.has(text5.normalize("NFKC").toLowerCase()) ? null : text5;
}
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
function trackNeedsHydration(track) {
  const resolved = resolvedTrackMetadata(track);
  return !resolved.title || !resolved.artist || !normalizedText(track?.thumbnail_url);
}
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
var TITLE_PLACEHOLDERS, ARTIST_PLACEHOLDERS, SPOTIFY_TRACK_ID_PATTERN;
var init_track_metadata_quality = __esm({
  "src/track-metadata-quality.js"() {
    TITLE_PLACEHOLDERS = /* @__PURE__ */ new Set([
      "\u66F2\u540D\u4E0D\u660E",
      "\u66F2\u540D\u2026",
      "\u66F2\u540D...",
      "unknown",
      "unknown title",
      "_",
      "-",
      "\u2014"
    ]);
    ARTIST_PLACEHOLDERS = /* @__PURE__ */ new Set([
      "\u30A2\u30FC\u30C6\u30A3\u30B9\u30C8\u4E0D\u660E",
      "unknown",
      "unknown artist",
      "_",
      "-",
      "\u2014"
    ]);
    SPOTIFY_TRACK_ID_PATTERN = /^[A-Za-z0-9]{22}$/;
    __name(normalizedText, "normalizedText");
    __name(looksLikeSpotifyTrackId, "looksLikeSpotifyTrackId");
    __name(trackSpotifyIdValue, "trackSpotifyIdValue");
    __name(isSpotifyIdPlaceholder, "isSpotifyIdPlaceholder");
    __name(trackTitleValue, "trackTitleValue");
    __name(trackArtistValue, "trackArtistValue");
    __name(trackDisplayTitleParts, "trackDisplayTitleParts");
    __name(resolvedTrackMetadata, "resolvedTrackMetadata");
    __name(trackNeedsHydration, "trackNeedsHydration");
    __name(sanitizeMetadataRow, "sanitizeMetadataRow");
  }
});

// src/stationhead-queue-normalize.js
function stationheadQueueText(value, maximum = null) {
  if (value === void 0 || value === null) return null;
  const parsed = String(value).trim();
  if (!parsed) return null;
  return maximum == null ? parsed : parsed.slice(0, maximum);
}
function stationheadQueueBoolean(value) {
  if (value === void 0 || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return Number.isFinite(value) ? value === 0 ? 0 : 1 : null;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return 1;
  if (["false", "0", "no", "off", ""].includes(normalized)) return 0;
  return null;
}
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
var init_stationhead_queue_normalize = __esm({
  "src/stationhead-queue-normalize.js"() {
    init_track_metadata_quality();
    init_shared_utils();
    __name(stationheadQueueText, "stationheadQueueText");
    __name(stationheadQueueBoolean, "stationheadQueueBoolean");
    __name(normalizeStationheadQueueTrack, "normalizeStationheadQueueTrack");
    __name(normalizeStationheadQueue, "normalizeStationheadQueue");
    __name(stationheadQueueStructuralPayload, "stationheadQueueStructuralPayload");
  }
});

// src/cloud-host-monitor-normalize.js
function identity(station) {
  const broadcast = station?.broadcast || {};
  const host = broadcast?.broadcasters?.find((item) => item?.is_host) || broadcast?.broadcasters?.[0] || null;
  return {
    stationId: finiteNumber(station?.id ?? broadcast?.station_id),
    broadcastId: finiteNumber(broadcast?.id),
    broadcastStreamId: broadcast?.stream_id ?? null,
    broadcastStartTime: finiteNumber(broadcast?.start_time),
    accountId: finiteNumber(station?.owner_id ?? host?.account_id ?? host?.account?.id),
    hostHandle: station?.owner?.handle ?? host?.account?.handle ?? null,
    channelId: finiteNumber(station?.channel?.id),
    channelAlias: station?.channel?.alias ?? null
  };
}
function normalizeProfile(account, fallbackHandle) {
  if (!account) return null;
  return {
    handle: String(account.handle || fallbackHandle || "").trim(),
    account_id: finiteNumber(account.id),
    followers: finiteNumber(account.followers),
    following: finiteNumber(account.following),
    total_streams: finiteNumber(account.total_streams),
    active_stream_days: finiteNumber(account.active_stream_days),
    emoji: account.emoji ?? null,
    thumbnail_url: account.thumbnail?.url ?? null,
    medium_url: account.medium?.url ?? null,
    main_url: account.main?.url ?? null,
    badges: Array.isArray(account.badges) ? account.badges : []
  };
}
function normalizeQueue(station, observedAt) {
  return normalizeStationheadQueue(
    station?.queue,
    station?.id ?? station?.broadcast?.station_id,
    observedAt,
    { includeAppleMusic: true, includeCurrent: true }
  );
}
async function digest(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((part) => part.toString(16).padStart(2, "0")).join("");
}
async function queueHash(queue) {
  return digest(stationheadQueueStructuralPayload(queue, { includeLikeCounts: true }));
}
var init_cloud_host_monitor_normalize = __esm({
  "src/cloud-host-monitor-normalize.js"() {
    init_stationhead_queue_normalize();
    init_shared_utils();
    __name(identity, "identity");
    __name(normalizeProfile, "normalizeProfile");
    __name(normalizeQueue, "normalizeQueue");
    __name(digest, "digest");
    __name(queueHash, "queueHash");
  }
});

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
function positiveInteger2(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
function text4(value) {
  const normalized = String(value ?? "").trim();
  return normalized || null;
}
function normalizedIsrc2(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase() || null;
}
function placeholders(count) {
  return Array.from({ length: count }, () => "?").join(",");
}
function missingCanonicalSchema(error) {
  return /no such table|no such column/i.test(String(error?.message || error));
}
async function queryRows(db, sql, bindings) {
  const statement = db.prepare(sql).bind(...bindings);
  if (typeof statement?.all !== "function") return [];
  const result = await statement.all();
  return Array.isArray(result?.results) ? result.results : [];
}
async function queryChunked(db, values, sqlForChunk, chunkSize) {
  const rows = [];
  for (let offset = 0; offset < values.length; offset += chunkSize) {
    const chunk = values.slice(offset, offset + chunkSize);
    rows.push(...await queryRows(db, sqlForChunk(chunk), chunk));
  }
  return rows;
}
async function canonicalRowsByTrackIds(db, trackIds, chunkSize) {
  return queryChunked(db, trackIds, (chunk) => canonicalTrackPresentationSql(
    `t.id IN (${placeholders(chunk.length)})`
  ), chunkSize);
}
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
  const trackIds = [...new Set([...direct, ...viaDictionary].map((row) => positiveInteger2(row?.track_id)).filter(Boolean))];
  return canonicalRowsByTrackIds(db, trackIds, chunkSize);
}
function canonicalRow(row) {
  if (!row || typeof row !== "object") return null;
  const trackId = positiveInteger2(row.track_id);
  if (trackId == null) return null;
  return {
    track_id: trackId,
    stationhead_track_id: positiveInteger2(row.stationhead_track_id),
    isrc: normalizedIsrc2(row.isrc),
    spotify_id: text4(row.spotify_id),
    title: text4(row.title),
    artist: text4(row.artist),
    thumbnail_url: text4(row.thumbnail_url)
  };
}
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
function preferredCanonical(row, indexes) {
  const direct = indexes.byTrackId.get(positiveInteger2(row?.track_id));
  if (direct) return direct;
  const stationhead = indexes.byStationhead.get(positiveInteger2(row?.stationhead_track_id));
  if (stationhead) return stationhead;
  const isrc = normalizedIsrc2(row?.isrc);
  if (isrc && indexes.byIsrc.has(isrc)) return indexes.byIsrc.get(isrc);
  const spotifyId = text4(row?.spotify_id);
  return spotifyId ? indexes.bySpotify.get(spotifyId) || null : null;
}
function applyCanonical(row, canonical2) {
  if (!canonical2) return row;
  const nextTrackId = canonical2.track_id;
  const nextTitle = canonical2.title || row?.title || null;
  const nextArtist = canonical2.artist || row?.artist || null;
  const nextThumbnailUrl = canonical2.thumbnail_url || row?.thumbnail_url || null;
  const nextIsrc = canonical2.isrc || normalizedIsrc2(row?.isrc) || null;
  const nextSpotifyId = canonical2.spotify_id || text4(row?.spotify_id);
  if (positiveInteger2(row?.track_id) === nextTrackId && (row?.title || null) === nextTitle && (row?.artist || null) === nextArtist && (row?.thumbnail_url || null) === nextThumbnailUrl && normalizedIsrc2(row?.isrc) === nextIsrc && text4(row?.spotify_id) === nextSpotifyId) return row;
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
function applyCanonicalIndexes(rows, indexes) {
  let changed = false;
  const resolved = rows.map((row) => {
    const next = applyCanonical(row, preferredCanonical(row, indexes));
    if (next !== row) changed = true;
    return next;
  });
  return changed ? resolved : rows;
}
function supportsCanonicalQueries(db) {
  return Boolean(db?.prepare && typeof db.batch === "function");
}
function unresolvedRows(rows, indexes) {
  return rows.filter((row) => !preferredCanonical(row, indexes));
}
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
  const trackByIsrc = new Map(aliasRows.map((row) => [normalizedIsrc2(row?.isrc), positiveInteger2(row?.track_id)]).filter(([isrc, trackId]) => isrc && trackId != null));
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
      const trackId = positiveInteger2(row?.track_id);
      if (isrc && trackId != null) trackByIsrc.set(isrc, trackId);
    }
  }
  return dictionaryRows.flatMap((row) => {
    const aliasValue = text4(row?.alias_value);
    const trackId = trackByIsrc.get(normalizedIsrc2(row?.isrc));
    return aliasValue && trackId != null ? [{ track_id: trackId, alias_value: aliasValue }] : [];
  });
}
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
function applySpotifyIdentityMappings(indexes, mappings) {
  for (const mapping of mappings) {
    const aliasValue = text4(mapping?.alias_value);
    const trackId = positiveInteger2(mapping?.track_id);
    if (!aliasValue || trackId == null) continue;
    const canonical2 = indexes.byTrackId.get(trackId);
    if (canonical2) indexes.bySpotify.set(aliasValue, canonical2);
  }
}
async function canonicalizeTrackRows(db, rows = [], { chunkSize = DEFAULT_CHUNK_SIZE, seedRows = [] } = {}) {
  if (!supportsCanonicalQueries(db) || !Array.isArray(rows) || !rows.length) return rows;
  const boundedChunkSize = Math.max(1, Math.min(80, Math.trunc(Number(chunkSize) || DEFAULT_CHUNK_SIZE)));
  try {
    const canonicalRows = Array.isArray(seedRows) ? [...seedRows] : [];
    let indexes = canonicalIndexes(canonicalRows);
    let unresolved = unresolvedRows(rows, indexes);
    const trackIds = [...new Set(unresolved.map((row) => positiveInteger2(row?.track_id)).filter(Boolean))];
    const stationheadIds = [...new Set(unresolved.filter((row) => positiveInteger2(row?.track_id) == null).map((row) => positiveInteger2(row?.stationhead_track_id)).filter(Boolean))];
    const stationheadMappings = await queryChunked(
      db,
      stationheadIds,
      (chunk) => `SELECT id AS track_id,stationhead_track_id
        FROM sh_tracks WHERE stationhead_track_id IN (${placeholders(chunk.length)})`,
      boundedChunkSize
    );
    const stationheadByTrackId = /* @__PURE__ */ new Map();
    for (const mapping of stationheadMappings) {
      const mappedTrackId = positiveInteger2(mapping?.track_id);
      const stationheadTrackId = positiveInteger2(mapping?.stationhead_track_id);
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
      stationhead_track_id: stationheadByTrackId.get(positiveInteger2(row?.track_id)) || null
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
      const mappedTrackIds = [...new Set(spotifyMappings.map((row) => positiveInteger2(row?.track_id)).filter(Boolean))].filter((trackId) => !indexes.byTrackId.has(trackId));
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
var DEFAULT_CHUNK_SIZE;
var init_canonical_track_rows = __esm({
  "../packages/sh-shared/canonical-track-rows.mjs"() {
    __name(canonicalTrackPresentationSql, "canonicalTrackPresentationSql");
    DEFAULT_CHUNK_SIZE = 60;
    __name(positiveInteger2, "positiveInteger");
    __name(text4, "text");
    __name(normalizedIsrc2, "normalizedIsrc");
    __name(placeholders, "placeholders");
    __name(missingCanonicalSchema, "missingCanonicalSchema");
    __name(queryRows, "queryRows");
    __name(queryChunked, "queryChunked");
    __name(canonicalRowsByTrackIds, "canonicalRowsByTrackIds");
    __name(canonicalRowsByIsrcs, "canonicalRowsByIsrcs");
    __name(canonicalRow, "canonicalRow");
    __name(canonicalIndexes, "canonicalIndexes");
    __name(preferredCanonical, "preferredCanonical");
    __name(applyCanonical, "applyCanonical");
    __name(applyCanonicalIndexes, "applyCanonicalIndexes");
    __name(supportsCanonicalQueries, "supportsCanonicalQueries");
    __name(unresolvedRows, "unresolvedRows");
    __name(dictionarySpotifyIdentityMappings, "dictionarySpotifyIdentityMappings");
    __name(spotifyIdentityMappings, "spotifyIdentityMappings");
    __name(applySpotifyIdentityMappings, "applySpotifyIdentityMappings");
    __name(canonicalizeTrackRows, "canonicalizeTrackRows");
  }
});

// src/playback-track-metadata.js
function missingPresentation(track) {
  return Boolean(text2(track?.spotify_id) && (!text2(track?.title) || !text2(track?.artist)));
}
function authoritativeSpotifyRow(row) {
  return ["spotify_oembed", "isrc_peer"].includes(text2(row?.source));
}
function trustedCanonicalSeed(track) {
  return Number(track?.track_id) > 0 && !trackNeedsHydration(track) && Number(track?.presentation_version) === CANONICAL_PRESENTATION_VERSION;
}
function trustedAggregateSeed(track) {
  return Number(track?.track_id) > 0 && text2(track?.title) && text2(track?.artist) && Number(track?.presentation_version) === CANONICAL_PRESENTATION_VERSION;
}
function markCanonicalPresentation(rows) {
  return (rows || []).map((row) => Number(row?.track_id) > 0 && !trackNeedsHydration(row) ? { ...row, presentation_version: CANONICAL_PRESENTATION_VERSION } : row);
}
function pruneFailureCache(now) {
  for (const [spotifyId, retryAt] of failedUntil) {
    if (retryAt <= now) failedUntil.delete(spotifyId);
  }
  while (failedUntil.size > FAILURE_CACHE_MAX) {
    failedUntil.delete(failedUntil.keys().next().value);
  }
}
function mergePresentation(tracks, rows) {
  if (!rows?.length) return tracks;
  const bySpotify = new Map(rows.map((row) => [text2(row?.spotify_id), row]).filter(([id]) => id));
  let changed = false;
  const merged = tracks.map((track) => {
    const row = bySpotify.get(text2(track?.spotify_id));
    if (!row) return track;
    const authoritative = authoritativeSpotifyRow(row);
    const title = authoritative ? text2(row?.title) || text2(track?.title) : text2(track?.title) || text2(row?.title);
    const artist = authoritative ? text2(row?.artist) || text2(track?.artist) : text2(track?.artist) || text2(row?.artist);
    const thumbnailUrl = authoritative ? text2(row?.thumbnail_url) || text2(track?.thumbnail_url) : text2(track?.thumbnail_url) || text2(row?.thumbnail_url);
    const isrc = text2(track?.isrc) || text2(row?.isrc);
    if (title === text2(track?.title) && artist === text2(track?.artist) && thumbnailUrl === text2(track?.thumbnail_url) && isrc === text2(track?.isrc)) return track;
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
async function loadStoredPresentation(db, spotifyIds) {
  if (!spotifyIds.length) return [];
  const placeholders2 = spotifyIds.map(() => "?").join(",");
  const result = await db.prepare(`SELECT spotify_id,isrc,title,artist,thumbnail_url,source,fetched_at
    FROM sh_track_metadata WHERE spotify_id IN (${placeholders2})`).bind(...spotifyIds).all();
  return result.results || [];
}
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
async function resolveMissingSpotifyPresentation(db, tracks = [], { skipStoredLookup = false, requestTimeoutMs = 8e3 } = {}) {
  if (!db?.prepare || !tracks.length) return tracks;
  let resolved = tracks.map(sanitizeMetadataRow);
  const visible = resolved.slice(0, VISIBLE_TRACK_LIMIT);
  const candidateIds = [...new Set(visible.filter(missingPresentation).map((track) => text2(track.spotify_id)).filter(Boolean))];
  if (!candidateIds.length) return resolved;
  try {
    if (!skipStoredLookup) {
      resolved = mergePresentation(resolved, await loadStoredPresentation(db, candidateIds));
    }
    const now = Date.now();
    pruneFailureCache(now);
    const retryable2 = [...new Set(resolved.slice(0, VISIBLE_TRACK_LIMIT).filter(missingPresentation).map((track) => text2(track.spotify_id)).filter((spotifyId) => spotifyId && (failedUntil.get(spotifyId) || 0) <= now))].slice(0, EXTERNAL_LOOKUP_LIMIT);
    if (!retryable2.length) return resolved;
    const sourceById = new Map(resolved.map((track) => [text2(track?.spotify_id), track]).filter(([id]) => id));
    const fetched = [];
    for (const spotifyId of retryable2) {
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
async function hydratePlaybackTrackMetadata(db, tracks = [], previous = []) {
  if (!tracks.length) return tracks;
  const clean = tracks.map(sanitizeMetadataRow);
  const seedRows = previous.map(sanitizeMetadataRow).filter(trustedCanonicalSeed);
  const canonical2 = markCanonicalPresentation(await canonicalizeTrackRows(db, clean, { seedRows }));
  return resolveMissingSpotifyPresentation(db, canonical2, { skipStoredLookup: true });
}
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
var VISIBLE_TRACK_LIMIT, EXTERNAL_LOOKUP_LIMIT, FAILURE_RETRY_MS2, FAILURE_CACHE_MAX, CANONICAL_PRESENTATION_VERSION, failedUntil;
var init_playback_track_metadata = __esm({
  "src/playback-track-metadata.js"() {
    init_canonical_track_rows();
    init_track_metadata();
    init_track_metadata_quality();
    init_shared_utils();
    VISIBLE_TRACK_LIMIT = 6;
    EXTERNAL_LOOKUP_LIMIT = 2;
    FAILURE_RETRY_MS2 = 15 * 6e4;
    FAILURE_CACHE_MAX = 256;
    CANONICAL_PRESENTATION_VERSION = 1;
    failedUntil = /* @__PURE__ */ new Map();
    __name(missingPresentation, "missingPresentation");
    __name(authoritativeSpotifyRow, "authoritativeSpotifyRow");
    __name(trustedCanonicalSeed, "trustedCanonicalSeed");
    __name(trustedAggregateSeed, "trustedAggregateSeed");
    __name(markCanonicalPresentation, "markCanonicalPresentation");
    __name(pruneFailureCache, "pruneFailureCache");
    __name(mergePresentation, "mergePresentation");
    __name(loadStoredPresentation, "loadStoredPresentation");
    __name(metadataStatement, "metadataStatement");
    __name(resolveMissingSpotifyPresentation, "resolveMissingSpotifyPresentation");
    __name(hydratePlaybackTrackMetadata, "hydratePlaybackTrackMetadata");
    __name(hydratePlaybackAggregates, "hydratePlaybackAggregates");
  }
});

// src/minute-track-write-statements.js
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
function aliasObservationIsFresh(row, trackId, observedAt) {
  if (row?.last_seen_at == null || Number(row.track_id) !== trackId) return false;
  const lastSeen = Number(row.last_seen_at);
  return Number.isFinite(lastSeen) && observedAt - lastSeen < TRACK_SEEN_CHECKPOINT_MS;
}
var TRACK_SEEN_CHECKPOINT_MS;
var init_minute_track_write_statements = __esm({
  "src/minute-track-write-statements.js"() {
    TRACK_SEEN_CHECKPOINT_MS = 24 * 60 * 6e4;
    __name(checkpointTrackStatement, "checkpointTrackStatement");
    __name(aliasObservationIsFresh, "aliasObservationIsFresh");
  }
});

// src/minute-facts-track-descriptor.js
function normalizedIsrc3(value) {
  return text2(value)?.toUpperCase() || null;
}
function normalizedLegacyTrack(title, artist) {
  const titleKey = text2(title)?.toLowerCase() || "";
  const artistKey = text2(artist)?.toLowerCase() || "";
  return titleKey || artistKey ? `${titleKey}${artistKey}` : null;
}
function chunks2(values, size = LOOKUP_CHUNK_SIZE) {
  return chunks(values, size);
}
function unique(values) {
  return [...new Set(values.filter((value) => value !== null && value !== void 0 && value !== ""))];
}
function aliasKey(type, value) {
  return `${type}:${value}`;
}
function trackAliases(source = {}) {
  const isrc = normalizedIsrc3(source.isrc);
  const spotifyId = text2(source.spotifyId ?? source.spotify_id);
  const amazonMusicId = text2(
    source.amazonMusicId ?? source.amazon_music_id ?? source.amazonTrackId ?? source.amazon_track_id
  );
  const stationheadId = integerOrNull(source.stationheadId ?? source.stationhead_track_id);
  const legacyId = integerOrNull(source.legacyId ?? source.legacy_track_id);
  const title = text2(source.title);
  const artist = text2(source.artist ?? source.artist_name);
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
function buildTrackDescriptor(track = {}, details = {}, fallbackPosition = 0) {
  const source = {
    ...track,
    title: text2(track.title) || text2(details.title),
    artist: text2(track.artist ?? track.artist_name) || text2(details.artist)
  };
  const aliases = trackAliases(source);
  const canonicalAlias = aliases.find((alias) => alias.type !== "amazon_music_id") || null;
  return {
    ...track,
    position: integerOrNull(track.position) ?? fallbackPosition,
    isrc: normalizedIsrc3(track.isrc),
    spotify_id: text2(track.spotify_id),
    amazon_music_id: text2(
      track.amazonMusicId ?? track.amazon_music_id ?? track.amazonTrackId ?? track.amazon_track_id
    ),
    stationhead_track_id: integerOrNull(track.stationhead_track_id),
    title: text2(source.title),
    artist: text2(source.artist),
    aliases,
    canonicalKey: canonicalAlias ? aliasKey(canonicalAlias.type, canonicalAlias.value) : null,
    trackId: null
  };
}
var LOOKUP_CHUNK_SIZE;
var init_minute_facts_track_descriptor = __esm({
  "src/minute-facts-track-descriptor.js"() {
    init_shared_utils();
    __name(normalizedIsrc3, "normalizedIsrc");
    __name(normalizedLegacyTrack, "normalizedLegacyTrack");
    LOOKUP_CHUNK_SIZE = 70;
    __name(chunks2, "chunks");
    __name(unique, "unique");
    __name(aliasKey, "aliasKey");
    __name(trackAliases, "trackAliases");
    __name(buildTrackDescriptor, "buildTrackDescriptor");
  }
});

// src/minute-facts-track-resolution.js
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
async function batchRun(db, statements, chunkSize = D1_BATCH_SIZE) {
  for (let index = 0; index < statements.length; index += chunkSize) {
    await db.batch(statements.slice(index, index + chunkSize));
  }
}
function mergeTrackMetadata(metadata, row) {
  const spotifyId = text2(row?.spotify_id);
  if (!spotifyId) return;
  const existing = metadata.get(spotifyId) || {};
  metadata.set(spotifyId, {
    spotify_id: spotifyId,
    title: text2(existing.title) || text2(row?.title),
    artist: text2(existing.artist) || text2(row?.artist)
  });
}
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
async function loadTrackMetadata(db, fallbackDb, tracks) {
  const ids = unique((tracks || []).filter((track) => !text2(track?.title) || !text2(track?.artist ?? track?.artist_name)).map((track) => text2(track?.spotify_id)));
  if (!ids.length) return /* @__PURE__ */ new Map();
  const metadata = await loadTrackMetadataFromDb(db, ids, /* @__PURE__ */ new Map());
  if (!fallbackDb || fallbackDb === db) return metadata;
  const incomplete = ids.filter((spotifyId) => {
    const row = metadata.get(spotifyId);
    return !text2(row?.title) || !text2(row?.artist);
  });
  return loadTrackMetadataFromDb(fallbackDb, incomplete, metadata);
}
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
  const [isrc, spotify, canonical2] = await timedStage("load_track_identities", context, () => Promise.all([
    loadTrackColumnMap(db, "isrc", withoutAliases.map((track) => track.isrc)),
    loadTrackColumnMap(db, "spotify_id", withoutAliases.map((track) => track.spotify_id)),
    loadTrackColumnMap(db, "canonical_key", withoutAliases.map((track) => track.canonicalKey))
  ]));
  assignKnownTrackIds(descriptors, { aliases, isrc, spotify, canonical: canonical2 });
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
      canonical: new Map([...canonical2, ...createdCanonical])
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
var D1_BATCH_SIZE, SLOW_STAGE_MS;
var init_minute_facts_track_resolution = __esm({
  "src/minute-facts-track-resolution.js"() {
    init_minute_track_write_statements();
    init_minute_facts_track_descriptor();
    D1_BATCH_SIZE = 35;
    SLOW_STAGE_MS = 250;
    __name(timedStage, "timedStage");
    __name(batchRun, "batchRun");
    __name(mergeTrackMetadata, "mergeTrackMetadata");
    __name(loadTrackMetadataFromDb, "loadTrackMetadataFromDb");
    __name(loadTrackMetadata, "loadTrackMetadata");
    __name(loadAliasMap, "loadAliasMap");
    __name(loadTrackColumnMap, "loadTrackColumnMap");
    __name(assignKnownTrackIds, "assignKnownTrackIds");
    __name(resolveTracksBulk, "resolveTracksBulk");
  }
});

// src/stationhead-playback-core.js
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
function emptyPlaybackDaily(periodKey) {
  return {
    period_key: periodKey,
    total_plays: 0,
    unique_track_ids: [],
    tracks: {}
  };
}
var init_stationhead_playback_core = __esm({
  "src/stationhead-playback-core.js"() {
    init_shared_utils();
    __name(stationheadPlaybackTrackKey, "stationheadPlaybackTrackKey");
    __name(emptyPlaybackDaily, "emptyPlaybackDaily");
  }
});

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
function identitySources(tracks, previous) {
  return [
    ...Array.isArray(tracks) ? tracks : [],
    ...previous?.queue || [],
    ...Object.values(previous?.daily?.tracks || {}),
    ...Object.values(previous?.likes || {})
  ].map(normalizedIdentitySource);
}
function canonicalIdMap(sources) {
  const byKey = /* @__PURE__ */ new Map();
  for (const source of sources) {
    const trackId = integerOrNull(source?.track_id);
    const key = boundedText(source?.track_key) || stationheadPlaybackTrackKey(source);
    if (trackId != null && key) byKey.set(key, trackId);
  }
  return byKey;
}
function withCanonicalTrackId(track, byKey) {
  const normalized = normalizedIdentitySource(track);
  const direct = integerOrNull(normalized.track_id);
  if (direct != null) return { ...normalized, track_id: direct };
  const resolved = byKey.get(normalized.track_key);
  return resolved == null ? normalized : { ...normalized, track_id: resolved };
}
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
async function canonicalizeStationheadQueueTracks(catalogDb, tracks, observedAt = Date.now(), {
  metadataDb = null,
  previousTracks = [],
  channelId = "stationhead"
} = {}) {
  const canonical2 = await canonicalizeStationheadPlayback(
    catalogDb,
    metadataDb,
    tracks,
    {
      queue: Array.isArray(previousTracks) ? previousTracks : [],
      daily: emptyPlaybackDaily(""),
      likes: {}
    },
    observedAt,
    { channelId }
  );
  return canonical2.tracks;
}
var init_stationhead_playback_identity = __esm({
  "src/stationhead-playback-identity.js"() {
    init_playback_track_metadata();
    init_minute_facts_track_resolution();
    init_stationhead_playback_core();
    __name(normalizedIdentitySource, "normalizedIdentitySource");
    __name(identitySources, "identitySources");
    __name(canonicalIdMap, "canonicalIdMap");
    __name(withCanonicalTrackId, "withCanonicalTrackId");
    __name(canonicalizeDaily, "canonicalizeDaily");
    __name(canonicalizeLikes, "canonicalizeLikes");
    __name(canonicalizeStationheadPlayback, "canonicalizeStationheadPlayback");
    __name(canonicalizeStationheadQueueTracks, "canonicalizeStationheadQueueTracks");
  }
});

// src/solo-station-collector.js
function observedMinute(now) {
  return Math.floor(Number(now) / 6e4);
}
function activeMainRow(row) {
  const stationId = finiteNumber(row?.station_id);
  const buddiesStationId = finiteNumber(row?.buddies_station_id);
  return Boolean(
    Number(row?.is_broadcasting) === 1 && finiteNumber(row?.broadcast_id) != null && stationId != null && (buddiesStationId == null || stationId !== buddiesStationId)
  );
}
function stationHeaders(cfg, session) {
  return {
    accept: "application/json, text/plain, */*",
    "accept-language": "ja,en-US;q=0.9,en;q=0.8",
    "app-platform": "web",
    "app-version": cfg.appVersion,
    "content-type": "application/json",
    origin: "https://www.stationhead.com",
    referer: "https://www.stationhead.com/",
    "sth-device-uid": session.device_uid,
    authorization: `Bearer ${session.auth_token}`
  };
}
async function stationTextRequest(path, cfg, session, options = {}) {
  const response = await timedFetch(`${SH_ORIGIN2}${path}`, {
    ...options,
    headers: { ...stationHeaders(cfg, session), ...options.headers || {} }
  }, cfg.requestTimeoutMs);
  const rawText = await response.text();
  if (!response.ok) {
    throw new Error(`Stationhead ${response.status}: ${path}${rawText ? ` | ${rawText.slice(0, 180)}` : ""}`);
  }
  return rawText;
}
function createSoloStationProbe({
  label,
  mainTable,
  announcementsTable,
  probesTable,
  authStateDefault,
  sessionError,
  probeEvent,
  // The two stations' historical SQL differs only in whitespace; keep the
  // exact statement text each station has always sent to D1.
  indentedSql = false
}) {
  const pad = indentedSql ? "      " : "";
  const contextSql = `SELECT auth_token,device_uid
${pad}FROM sh_worker_collector_state WHERE id=? LIMIT 1`;
  const buddiesSql = `SELECT station_id AS buddies_station_id
${indentedSql ? "        " : ""}FROM sh_queue_read_model_current ORDER BY observed_at DESC LIMIT 1`;
  const decodeSql = `UPDATE ${mainTable} SET
  station_id=CASE WHEN json_valid(raw_json) THEN CAST(COALESCE(
    json_extract(raw_json,'$.id'),json_extract(raw_json,'$.broadcast.station_id')) AS INTEGER) END,
  broadcast_id=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.broadcast.id') AS INTEGER) END,
  broadcast_start_time=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.broadcast.start_time') AS INTEGER) END,
  is_broadcasting=CASE WHEN json_valid(raw_json)
    THEN COALESCE(CAST(json_extract(raw_json,'$.is_broadcasting') AS INTEGER),0) ELSE 0 END,
  listener_count=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.listener_count') AS INTEGER) END,
  guest_count=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.guest_count') AS INTEGER) END,
  total_listens=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.total_listens') AS INTEGER) END,
  status=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.status') AS TEXT) END,
  chat_status=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.chat_status') AS TEXT) END,
  channel_id=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.channel.id') AS INTEGER) END,
  channel_alias=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.channel.alias') AS TEXT) END
WHERE observed_minute=?`;
  const mainRowSql = `SELECT ${MAIN_COLUMNS}
${pad}FROM ${mainTable} WHERE observed_minute=? LIMIT 1`;
  const mainValidRowSql = `SELECT ${MAIN_COLUMNS},json_valid(raw_json) AS raw_valid
${pad}FROM ${mainTable} WHERE observed_minute=? LIMIT 1`;
  function authStateId(env) {
    return String(env?.SAKURAZAKA_AUTH_STATE_ID || authStateDefault).trim().toLowerCase() || authStateDefault;
  }
  __name(authStateId, "authStateId");
  async function loadSession(env) {
    return env.OTHER_DB.prepare(contextSql).bind(authStateId(env)).first();
  }
  __name(loadSession, "loadSession");
  async function loadContext(env) {
    const stationRead = env?.MINUTE_DB?.prepare ? env.MINUTE_DB.prepare(buddiesSql).first() : Promise.resolve(null);
    const [session, station] = await Promise.all([loadSession(env), stationRead]);
    return { ...session, buddies_station_id: station?.buddies_station_id ?? null };
  }
  __name(loadContext, "loadContext");
  async function dueAnnouncements(env, cfg, now) {
    const due = indentedSql ? "(status='scheduled' AND scheduled_at>=? AND scheduled_at<=?) OR status='active'" : "(status='scheduled' AND scheduled_at>=? AND scheduled_at<=?)\n      OR status='active'";
    const result = await env.OTHER_DB.prepare(`SELECT
      id,event_name,scheduled_at,status,inactive_streak,first_broadcast_at
    FROM ${announcementsTable}
    WHERE scheduled_at IS NOT NULL AND (
      ${due}
    )
    ORDER BY scheduled_at ASC LIMIT 5`).bind(now - cfg.lateWindowMs, now + cfg.earlyWindowMs).all();
    return result.results || [];
  }
  __name(dueAnnouncements, "dueAnnouncements");
  async function collect(env, cfg, now, dependencies = {}) {
    const session = await (dependencies.loadContext || loadContext)(env);
    if (!session?.auth_token || !session?.device_uid) {
      throw new Error(sessionError);
    }
    const rawText = await (dependencies.stationTextRequest || stationTextRequest)(
      `/station/handle/${encodeURIComponent(cfg.handle)}/guest`,
      cfg,
      session,
      { method: "POST", body: "{}" }
    );
    const minute = observedMinute(now);
    const insertPad = indentedSql ? "      " : "    ";
    await env.OTHER_DB.prepare(`INSERT INTO ${mainTable}
      (observed_at,observed_minute,buddies_station_id,raw_json)
${insertPad}VALUES (?,?,?,?)
${insertPad}ON CONFLICT(observed_minute) DO UPDATE SET
${insertPad}  observed_at=excluded.observed_at,
${insertPad}  buddies_station_id=excluded.buddies_station_id,
${insertPad}  raw_json=excluded.raw_json`).bind(now, minute, finiteNumber(session.buddies_station_id), rawText).run();
    return { skipped: false, observed_minute: minute };
  }
  __name(collect, "collect");
  async function decode(env, _cfg, now) {
    const minute = observedMinute(now);
    await env.OTHER_DB.prepare(decodeSql).bind(minute).run();
    const row = await env.OTHER_DB.prepare(mainValidRowSql).bind(minute).first();
    if (!row) throw new Error(`${label} main raw row is missing`);
    if (Number(row.raw_valid) !== 1) throw new Error(`${label} main raw response is not valid JSON`);
    return {
      skipped: false,
      observed_minute: minute,
      station_id: finiteNumber(row.station_id),
      active: activeMainRow(row)
    };
  }
  __name(decode, "decode");
  function probeStatement(env, announcement, main, active, now) {
    return env.OTHER_DB.prepare(`INSERT INTO ${probesTable}
      (announcement_id,observed_at,observed_minute,station_id,broadcast_id,broadcast_start_time,
       is_broadcasting,listener_count,guest_count,total_listens,status,chat_status,
       channel_id,channel_alias,queue_json,raw_json)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL)
    ON CONFLICT(announcement_id,observed_minute) DO UPDATE SET
      observed_at=excluded.observed_at,station_id=excluded.station_id,broadcast_id=excluded.broadcast_id,
      broadcast_start_time=excluded.broadcast_start_time,is_broadcasting=excluded.is_broadcasting,
      listener_count=excluded.listener_count,guest_count=excluded.guest_count,
      total_listens=excluded.total_listens,status=excluded.status,chat_status=excluded.chat_status,
      channel_id=excluded.channel_id,channel_alias=excluded.channel_alias,
      queue_json=NULL,raw_json=NULL`).bind(
      announcement.id,
      now,
      observedMinute(now),
      finiteNumber(main.station_id),
      finiteNumber(main.broadcast_id),
      finiteNumber(main.broadcast_start_time),
      active ? 1 : 0,
      finiteNumber(main.listener_count),
      finiteNumber(main.guest_count),
      finiteNumber(main.total_listens),
      main.status || null,
      main.chat_status || null,
      finiteNumber(main.channel_id),
      main.channel_alias || null
    );
  }
  __name(probeStatement, "probeStatement");
  async function finalize(env, cfg, now) {
    const minute = observedMinute(now);
    const main = await env.OTHER_DB.prepare(mainRowSql).bind(minute).first();
    if (!main) throw new Error(`${label} main row is missing before finalization`);
    const announcements = await dueAnnouncements(env, cfg, now);
    if (!announcements.length) return { skipped: true, reason: "no-due-announcement" };
    const active = activeMainRow(main);
    const statements = announcements.map((announcement) => probeStatement(
      env,
      announcement,
      main,
      active,
      now
    ));
    if (active) {
      for (const announcement of announcements) {
        statements.push(env.OTHER_DB.prepare(`UPDATE ${announcementsTable} SET
          status='active',matched_station_id=?,first_broadcast_at=COALESCE(first_broadcast_at,?),
          last_broadcast_at=?,inactive_streak=0,updated_at=? WHERE id=?`).bind(
          finiteNumber(main.station_id),
          finiteNumber(main.broadcast_start_time) || now,
          now,
          now,
          announcement.id
        ));
      }
    } else {
      for (const announcement of announcements) {
        if (announcement.status !== "active") continue;
        const streak = Number(announcement.inactive_streak || 0) + 1;
        statements.push(env.OTHER_DB.prepare(`UPDATE ${announcementsTable} SET
          inactive_streak=?,status=CASE WHEN ?>=? THEN 'ended' ELSE status END,${indentedSql ? "\n          " : ""}updated_at=? WHERE id=?`).bind(streak, streak, cfg.endConfirmPolls, now, announcement.id));
      }
    }
    await env.OTHER_DB.batch(statements);
    console.log(JSON.stringify({
      event: probeEvent,
      observed_minute: minute,
      station_id: finiteNumber(main.station_id),
      active,
      announcements: announcements.length
    }));
    return { skipped: false, active, announcements: announcements.length };
  }
  __name(finalize, "finalize");
  return { collect, decode, finalize, loadSession, loadContext, contextSql, buddiesSql, decodeSql };
}
function createSoloRawMaterializer({
  label,
  sourceScope,
  defaultHandle,
  collectorId,
  mainTable,
  logEvent,
  sessionOpenError,
  pruneRawHistory = false,
  canonicalizeQueue = null,
  claimBiteCountChanges = false
}) {
  function positive2(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
  }
  __name(positive2, "positive");
  function handleFromEnv(env) {
    return String(env?.SOLO_BROADCAST_HANDLE || defaultHandle).trim().toLowerCase() || defaultHandle;
  }
  __name(handleFromEnv, "handleFromEnv");
  function parseRawJson(value, parseLabel, { allowArray = false } = {}) {
    let parsed;
    try {
      parsed = JSON.parse(String(value || ""));
    } catch (error) {
      throw new Error(`${parseLabel} raw JSON parse failed: ${String(error?.message || error)}`);
    }
    if (!parsed || typeof parsed !== "object" || !allowArray && Array.isArray(parsed)) {
      throw new Error(`${parseLabel} raw JSON root has an unsupported shape`);
    }
    return parsed;
  }
  __name(parseRawJson, "parseRawJson");
  async function pruneRawHistoryRows(env, minute, observedAt) {
    if (minute % RAW_PRUNE_INTERVAL_MINUTES !== 0) return 0;
    const cutoff = observedAt - RAW_RETENTION_MS;
    const result = await env.OTHER_DB.prepare(`DELETE FROM ${mainTable} WHERE id IN (
      SELECT id FROM ${mainTable}
      WHERE observed_at<?
      ORDER BY observed_at ASC
      LIMIT ?
    )`).bind(cutoff, RAW_PRUNE_BATCH).run();
    return Number(result?.meta?.changes || 0);
  }
  __name(pruneRawHistoryRows, "pruneRawHistoryRows");
  async function minuteRow(env, now) {
    const minute = observedMinute(now);
    const main = await env.OTHER_DB.prepare(`SELECT
      observed_at,observed_minute,buddies_station_id,station_id,broadcast_id,
      broadcast_start_time,is_broadcasting,listener_count,guest_count,total_listens,
      status,chat_status,channel_id,channel_alias,raw_json
    FROM ${mainTable} WHERE observed_minute=? LIMIT 1`).bind(minute).first();
    return { minute, main };
  }
  __name(minuteRow, "minuteRow");
  async function openSession2(env, handle) {
    return env.OTHER_DB.prepare(`SELECT
      id,station_id,status,started_at,confirmed_at,last_observed_at
    FROM sh_host_broadcast_sessions
    WHERE source_scope=? AND handle=? AND status IN ('provisional','active')
    ORDER BY started_at DESC,id DESC LIMIT 1`).bind(sourceScope, handle).first();
  }
  __name(openSession2, "openSession");
  function stationAccount(station) {
    const broadcasters = station?.broadcast?.broadcasters;
    const host = Array.isArray(broadcasters) ? broadcasters.find((item) => item?.is_host) || broadcasters[0] : null;
    return station?.owner || host?.account || station?.account || null;
  }
  __name(stationAccount, "stationAccount");
  function profileFromStation(station, handle) {
    const profile = normalizeProfile(stationAccount(station), handle);
    if (!profile) return null;
    if (profile.account_id == null && profile.followers == null && profile.total_streams == null) return null;
    return profile;
  }
  __name(profileFromStation, "profileFromStation");
  async function writeEvent(env, type, data, observedAt) {
    const result = await persistHostEvent({ OTHER_DB: env.OTHER_DB, DB: env.OTHER_DB }, {
      type,
      observed_at: observedAt,
      collector_id: collectorId,
      collector_kind: "cloud",
      source_priority: 100,
      data
    });
    if (!result?.ok) {
      throw new Error(`${type} materialization failed: ${String(result?.error || "unknown error")}`);
    }
    return result;
  }
  __name(writeEvent, "writeEvent");
  async function openRawSession(env, handle, station, main, observedAt) {
    const stationIdentity = identity(station);
    const result = await writeEvent(env, "solo_session_open", {
      source_scope: sourceScope,
      handle,
      account_id: stationIdentity.accountId,
      station_id: stationIdentity.stationId ?? finiteNumber(main.station_id),
      broadcast_id: stationIdentity.broadcastId ?? finiteNumber(main.broadcast_id),
      broadcast_stream_id: stationIdentity.broadcastStreamId,
      started_at: stationIdentity.broadcastStartTime || finiteNumber(main.broadcast_start_time) || observedAt,
      detection_reason: "official_news_raw",
      buddies_station_id: finiteNumber(main.buddies_station_id),
      channel_id: stationIdentity.channelId ?? finiteNumber(main.channel_id),
      channel_alias: stationIdentity.channelAlias || main.channel_alias || null,
      total_listens_start: finiteNumber(main.total_listens ?? station?.total_listens)
    }, observedAt);
    if (!result.session_id) throw new Error(sessionOpenError);
    return {
      id: Number(result.session_id),
      station_id: stationIdentity.stationId ?? finiteNumber(main.station_id),
      status: "provisional",
      started_at: stationIdentity.broadcastStartTime || finiteNumber(main.broadcast_start_time) || observedAt,
      confirmed_at: null,
      last_observed_at: observedAt
    };
  }
  __name(openRawSession, "openRawSession");
  async function closeRawSession(env, session, station, main, observedAt, reason) {
    const profile = profileFromStation(station, handleFromEnv(env));
    const status = session?.status === "provisional" ? "cancelled" : "ended";
    await writeEvent(env, "solo_session_close", {
      session_id: Number(session.id),
      ended_at: observedAt,
      status,
      end_reason: reason,
      total_listens_end: finiteNumber(main?.total_listens ?? station?.total_listens),
      followers_end: profile?.followers ?? null,
      total_streams_end: profile?.total_streams ?? null
    }, observedAt);
    return status;
  }
  __name(closeRawSession, "closeRawSession");
  async function inactiveConfirmed(env, minute, count) {
    const result = await env.OTHER_DB.prepare(`SELECT
      station_id,buddies_station_id,broadcast_id,is_broadcasting
    FROM ${mainTable}
    WHERE observed_minute<=?
    ORDER BY observed_minute DESC LIMIT ?`).bind(minute, count).all();
    const rows = result.results || [];
    if (rows.length < count) return false;
    return rows.every((row) => !activeMainRow(row));
  }
  __name(inactiveConfirmed, "inactiveConfirmed");
  async function saveProfile(env, sessionId, station, handle, observedAt) {
    const profile = profileFromStation(station, handle);
    if (!profile) return false;
    await writeEvent(env, "host_profile_snapshot", {
      ...profile,
      session_id: sessionId,
      source_scope: sourceScope
    }, observedAt);
    await env.OTHER_DB.prepare(`UPDATE sh_host_broadcast_sessions SET
      followers_end=COALESCE(?,followers_end),
      total_streams_end=COALESCE(?,total_streams_end)
    WHERE id=? AND (
      followers_end IS NOT COALESCE(?,followers_end)
      OR total_streams_end IS NOT COALESCE(?,total_streams_end)
    )`).bind(
      profile.followers,
      profile.total_streams,
      sessionId,
      profile.followers,
      profile.total_streams
    ).run();
    return true;
  }
  __name(saveProfile, "saveProfile");
  async function saveStationMinute(env, sessionId, handle, station, main, queue, observedAt) {
    const stationIdentity = identity(station);
    await writeEvent(env, "solo_station_snapshot", {
      session_id: sessionId,
      source_scope: sourceScope,
      handle,
      account_id: stationIdentity.accountId,
      station_id: stationIdentity.stationId ?? finiteNumber(main.station_id),
      broadcast_id: stationIdentity.broadcastId ?? finiteNumber(main.broadcast_id),
      broadcast_start_time: stationIdentity.broadcastStartTime ?? finiteNumber(main.broadcast_start_time),
      is_broadcasting: station?.is_broadcasting ?? Boolean(Number(main.is_broadcasting)),
      status: station?.status ?? main.status ?? null,
      chat_status: station?.chat_status ?? main.chat_status ?? null,
      listener_count: finiteNumber(station?.listener_count ?? main.listener_count),
      guest_count: finiteNumber(station?.guest_count ?? main.guest_count),
      total_listens: finiteNumber(station?.total_listens ?? main.total_listens),
      channel_id: stationIdentity.channelId ?? finiteNumber(main.channel_id),
      channel_alias: stationIdentity.channelAlias ?? main.channel_alias ?? null,
      current_track_id: queue?.current_track_id ?? null,
      current_spotify_id: queue?.current_spotify_id ?? null,
      queue_id: queue?.queue_id ?? null,
      queue_start_time: queue?.start_time ?? null
    }, observedAt);
  }
  __name(saveStationMinute, "saveStationMinute");
  async function saveQueueMinute(env, sessionId, queue, observedAt) {
    if (!queue) return { saved: false };
    const hash = await queueHash(queue);
    const result = await writeEvent(env, "solo_queue", {
      session_id: sessionId,
      queue_hash: hash,
      ...claimBiteCountChanges ? { claim_bite_count_changes: true } : {},
      ...queue
    }, observedAt);
    return { saved: claimBiteCountChanges ? result?.accepted !== false : true };
  }
  __name(saveQueueMinute, "saveQueueMinute");
  return /* @__PURE__ */ __name(async function materialize(env, now = Date.now()) {
    if (!env?.OTHER_DB?.prepare) return { skipped: true, reason: "other-db-binding-missing" };
    const handle = handleFromEnv(env);
    const { minute, main } = await minuteRow(env, now);
    if (!main?.raw_json) return { skipped: true, reason: "main-raw-missing", observed_minute: minute };
    const observedAt = finiteNumber(main.observed_at) || Number(now);
    const rawRowsPruned = pruneRawHistory ? await pruneRawHistoryRows(env, minute, observedAt) : 0;
    const prunedField = pruneRawHistory ? { raw_rows_pruned: rawRowsPruned } : {};
    const station = parseRawJson(main.raw_json, `${label} main`);
    const active = activeMainRow(main);
    let session = await openSession2(env, handle);
    let opened = false;
    if (active && session && finiteNumber(session.station_id) !== finiteNumber(main.station_id)) {
      await closeRawSession(env, session, station, main, observedAt, "station_changed");
      session = null;
    }
    if (active && !session) {
      session = await openRawSession(env, handle, station, main, observedAt);
      opened = true;
    }
    if (!session) {
      return {
        skipped: true,
        reason: "station-inactive",
        observed_minute: minute,
        active: false,
        ...prunedField
      };
    }
    let queue = normalizeQueue(station, observedAt);
    if (canonicalizeQueue && active && queue?.tracks?.length && env?.MINUTE_DB?.prepare) {
      const tracks = await canonicalizeStationheadQueueTracks(
        env.MINUTE_DB,
        queue.tracks,
        observedAt,
        { channelId: canonicalizeQueue }
      );
      if (tracks !== queue.tracks) queue = { ...queue, tracks };
    }
    await saveStationMinute(env, Number(session.id), handle, station, main, queue, observedAt);
    let queueSaved = false;
    let profileSaved = false;
    if (active) {
      const queueResult = await saveQueueMinute(env, Number(session.id), queue, observedAt);
      queueSaved = queueResult.saved;
      profileSaved = await saveProfile(env, Number(session.id), station, handle, observedAt);
      if (!opened && session.status === "provisional") {
        await writeEvent(env, "solo_session_confirm", {
          session_id: Number(session.id),
          confirmed_at: observedAt
        }, observedAt);
        session.status = "active";
      }
    } else {
      const endPolls = positive2(env.OFFICIAL_NEWS_END_CONFIRM_POLLS, 2);
      if (await inactiveConfirmed(env, minute, endPolls)) {
        session.status = await closeRawSession(env, session, station, main, observedAt, "not_broadcasting");
      }
    }
    console.log(JSON.stringify({
      event: logEvent,
      observed_minute: minute,
      session_id: Number(session.id),
      station_id: finiteNumber(main.station_id),
      active,
      session_status: session.status,
      queue_saved: queueSaved,
      ...prunedField,
      profile_saved: profileSaved
    }));
    return {
      skipped: false,
      observed_minute: minute,
      session_id: Number(session.id),
      station_id: finiteNumber(main.station_id),
      active,
      session_status: session.status,
      queue_saved: queueSaved,
      ...prunedField,
      profile_saved: profileSaved
    };
  }, "materialize");
}
var SH_ORIGIN2, RAW_RETENTION_MS, RAW_PRUNE_INTERVAL_MINUTES, RAW_PRUNE_BATCH, MAIN_COLUMNS;
var init_solo_station_collector = __esm({
  "src/solo-station-collector.js"() {
    init_host_ingest();
    init_cloud_host_monitor_normalize();
    init_shared_utils();
    init_stationhead_playback_identity();
    SH_ORIGIN2 = "https://production1.stationhead.com";
    RAW_RETENTION_MS = 7 * 24 * 60 * 6e4;
    RAW_PRUNE_INTERVAL_MINUTES = 60;
    RAW_PRUNE_BATCH = 500;
    MAIN_COLUMNS = `observed_at,observed_minute,buddies_station_id,station_id,
  broadcast_id,broadcast_start_time,is_broadcasting,listener_count,guest_count,
  total_listens,status,chat_status,channel_id,channel_alias`;
    __name(observedMinute, "observedMinute");
    __name(activeMainRow, "activeMainRow");
    __name(stationHeaders, "stationHeaders");
    __name(stationTextRequest, "stationTextRequest");
    __name(createSoloStationProbe, "createSoloStationProbe");
    __name(createSoloRawMaterializer, "createSoloRawMaterializer");
  }
});

// src/official-news-probe.js
var probe, OFFICIAL_PROBE_CONTEXT_SQL, OFFICIAL_BUDDIES_STATION_SQL, DECODE_STATION_MAIN_SQL, loadOfficialProbeContext, collectStationMain, decodeStationMain, finalizeStationProbe;
var init_official_news_probe = __esm({
  "src/official-news-probe.js"() {
    init_solo_station_collector();
    probe = createSoloStationProbe({
      label: "Sakurazaka",
      mainTable: "sh_sakurazaka46jp_main",
      announcementsTable: "sh_official_news_announcements",
      probesTable: "sh_official_news_station_probes",
      authStateDefault: "sakurazaka46jp",
      sessionError: "Stationhead worker session unavailable",
      probeEvent: "official_news_broadcast_probe"
    });
    OFFICIAL_PROBE_CONTEXT_SQL = probe.contextSql;
    OFFICIAL_BUDDIES_STATION_SQL = probe.buddiesSql;
    DECODE_STATION_MAIN_SQL = probe.decodeSql;
    loadOfficialProbeContext = probe.loadContext;
    collectStationMain = probe.collect;
    decodeStationMain = probe.decode;
    finalizeStationProbe = probe.finalize;
  }
});

// src/official-news-split-stages.js
var official_news_split_stages_exports = {};
__export(official_news_split_stages_exports, {
  runOfficialNewsDecodeOnly: () => runOfficialNewsDecodeOnly,
  runOfficialNewsFinalizeOnly: () => runOfficialNewsFinalizeOnly,
  runOfficialNewsMainOnly: () => runOfficialNewsMainOnly
});
async function runStage(env, cfg, now, dependencies, fallback) {
  const action = dependencies.action || fallback;
  return action(env, cfg, now);
}
async function runOfficialNewsMainOnly(env, cfg, now, dependencies = {}) {
  return runStage(env, cfg, now, dependencies, collectStationMain);
}
async function runOfficialNewsDecodeOnly(env, cfg, now, dependencies = {}) {
  return runStage(env, cfg, now, dependencies, decodeStationMain);
}
async function runOfficialNewsFinalizeOnly(env, cfg, now, dependencies = {}) {
  return runStage(env, cfg, now, dependencies, finalizeStationProbe);
}
var init_official_news_split_stages = __esm({
  "src/official-news-split-stages.js"() {
    init_official_news_probe();
    __name(runStage, "runStage");
    __name(runOfficialNewsMainOnly, "runOfficialNewsMainOnly");
    __name(runOfficialNewsDecodeOnly, "runOfficialNewsDecodeOnly");
    __name(runOfficialNewsFinalizeOnly, "runOfficialNewsFinalizeOnly");
  }
});

// src/official-news-japanese-time.js
function jstTimestamp2(year, month, day, hour, minute) {
  const extraDays = Math.floor(hour / 24);
  const normalizedHour = hour % 24;
  return Date.UTC(year, month - 1, day + extraDays, normalizedHour - 9, minute);
}
function japaneseHourScheduleTimes(text5, fallbackYear) {
  const source = String(text5 || "");
  const values = /* @__PURE__ */ new Set();
  const full = /(20\d{2})年\s*(\d{1,2})月\s*(\d{1,2})日(?:\s*[（(][^）)]*[）)])?\s*(\d{1,2})時(?:\s*(\d{1,2})分)?(?:\s*頃)?/g;
  let match;
  while (match = full.exec(source)) {
    const [year, month, day, hour] = match.slice(1, 5).map(Number);
    const minute = Number(match[5] || 0);
    values.add(jstTimestamp2(year, month, day, hour, minute));
  }
  const dottedFull = /(20\d{2})\.(\d{1,2})\.(\d{1,2})\s*[（(][^）)]*[）)]\s*(\d{1,2})\s*[:：]\s*(\d{2})/g;
  while (match = dottedFull.exec(source)) {
    const [year, month, day, hour, minute] = match.slice(1, 6).map(Number);
    values.add(jstTimestamp2(year, month, day, hour, minute));
  }
  const dottedPartial = /(?<![\d.])(\d{1,2})\.(\d{1,2})\s*[（(][^）)]*[）)]\s*(\d{1,2})\s*[:：]\s*(\d{2})/g;
  while (match = dottedPartial.exec(source)) {
    const [month, day, hour, minute] = match.slice(1, 5).map(Number);
    values.add(jstTimestamp2(Number(fallbackYear), month, day, hour, minute));
  }
  const partial = /(?<![年\d])(\d{1,2})月\s*(\d{1,2})日(?:\s*[（(][^）)]*[）)])?\s*(\d{1,2})時(?:\s*(\d{1,2})分)?(?:\s*頃)?/g;
  while (match = partial.exec(source)) {
    const [month, day, hour] = match.slice(1, 4).map(Number);
    const minute = Number(match[4] || 0);
    values.add(jstTimestamp2(Number(fallbackYear), month, day, hour, minute));
  }
  return [...values].filter(Number.isFinite).sort((a, b) => a - b);
}
function promotionInsert(env, row, scheduledAt, completedAt) {
  return env.OTHER_DB.prepare(`INSERT INTO sh_official_news_announcements
      (news_id,news_url,published_date,title,event_name,scheduled_at,detected_at,updated_at,status,raw_text)
    VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(news_id,scheduled_at) DO UPDATE SET
      news_url=excluded.news_url,published_date=excluded.published_date,
      title=excluded.title,event_name=excluded.event_name,
      updated_at=excluded.updated_at,raw_text=excluded.raw_text,
      status=CASE
        WHEN sh_official_news_announcements.status IN ('active','ended')
          THEN sh_official_news_announcements.status
        ELSE 'scheduled'
      END
    WHERE sh_official_news_announcements.news_url IS NOT excluded.news_url
       OR sh_official_news_announcements.published_date IS NOT excluded.published_date
       OR sh_official_news_announcements.title IS NOT excluded.title
       OR sh_official_news_announcements.event_name IS NOT excluded.event_name
       OR sh_official_news_announcements.raw_text IS NOT excluded.raw_text
       OR sh_official_news_announcements.status NOT IN ('scheduled','active','ended')`).bind(
    row.news_id,
    row.news_url,
    row.published_date,
    row.title,
    row.event_name,
    scheduledAt,
    row.detected_at || completedAt,
    completedAt,
    "scheduled",
    row.raw_text
  );
}
async function promoteJapaneseHourAnnouncements(env, runStartedAt = Date.now(), completedAt = Date.now()) {
  if (!env?.OTHER_DB) return { promoted: 0, skipped: true };
  const result = await env.OTHER_DB.prepare(PROMOTABLE_TIME_UNKNOWN_SQL).bind(runStartedAt).all();
  let promoted = 0;
  for (const row of result.results || []) {
    const fallbackYear = Number(String(row.published_date || "").slice(0, 4)) || new Date(completedAt + 9 * 36e5).getUTCFullYear();
    const times = japaneseHourScheduleTimes(row.raw_text, fallbackYear);
    if (!times.length) continue;
    const statements = times.map((scheduledAt) => promotionInsert(
      env,
      row,
      scheduledAt,
      completedAt
    ));
    const results = await env.OTHER_DB.batch(statements);
    promoted += (results || []).reduce(
      (total, item) => total + Number(item?.meta?.changes || 0),
      0
    );
  }
  return { promoted, skipped: false };
}
var PROMOTABLE_TIME_UNKNOWN_SQL;
var init_official_news_japanese_time = __esm({
  "src/official-news-japanese-time.js"() {
    PROMOTABLE_TIME_UNKNOWN_SQL = `SELECT
    announcement.id,announcement.news_id,announcement.news_url,
    announcement.published_date,announcement.title,announcement.event_name,
    announcement.detected_at,announcement.raw_text
  FROM sh_official_news_announcements AS announcement
  WHERE announcement.status='time_unknown'
    AND EXISTS (
      SELECT 1
      FROM sh_official_news_monitor_state AS monitor
      WHERE monitor.id='official-news'
        AND monitor.last_success_at IS NOT NULL
        AND monitor.last_success_at=monitor.last_check_at
        AND monitor.last_check_at>=?
    )
  ORDER BY announcement.updated_at DESC,announcement.id DESC
  LIMIT 20`;
    __name(jstTimestamp2, "jstTimestamp");
    __name(japaneseHourScheduleTimes, "japaneseHourScheduleTimes");
    __name(promotionInsert, "promotionInsert");
    __name(promoteJapaneseHourAnnouncements, "promoteJapaneseHourAnnouncements");
  }
});

// src/official-news-reconcile.js
var official_news_reconcile_exports = {};
__export(official_news_reconcile_exports, {
  ENDED_READ_MODEL_CANDIDATES_SQL: () => ENDED_READ_MODEL_CANDIDATES_SQL,
  RECONCILE_SUPERSEDED_ANNOUNCEMENTS_SQL: () => RECONCILE_SUPERSEDED_ANNOUNCEMENTS_SQL,
  UPSERT_ENDED_SERIES_SQL: () => UPSERT_ENDED_SERIES_SQL,
  UPSERT_ENDED_SUMMARY_SQL: () => UPSERT_ENDED_SUMMARY_SQL,
  materializeEndedOfficialReadModels: () => materializeEndedOfficialReadModels,
  reconcileOfficialAnnouncements: () => reconcileOfficialAnnouncements,
  reconcileSupersededAnnouncements: () => reconcileSupersededAnnouncements
});
function finite3(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}
function jstDateTime(value) {
  const timestamp = finite3(value);
  if (timestamp == null) return null;
  return new Date(timestamp + 9 * 60 * 6e4).toISOString().slice(0, 19).replace("T", " ");
}
async function materializeEndedOfficialReadModels(env, completedAt = Date.now()) {
  if (!env?.OTHER_DB?.prepare) return { materialized: 0, skipped: true };
  try {
    const result = await env.OTHER_DB.prepare(ENDED_READ_MODEL_CANDIDATES_SQL).all();
    const candidates = result.results || [];
    let materialized = 0;
    for (const announcement of candidates) {
      const start = finite3(announcement.first_broadcast_at) || finite3(announcement.scheduled_at);
      const end = finite3(announcement.last_broadcast_at);
      if (start == null || end == null || end < start) continue;
      const refreshedAt = Math.max(Number(completedAt) || Date.now(), Number(announcement.updated_at) || 0);
      await env.OTHER_DB.batch([
        env.OTHER_DB.prepare(UPSERT_ENDED_SUMMARY_SQL).bind(
          announcement.event_name,
          start,
          end,
          jstDateTime(start),
          jstDateTime(end),
          start,
          start,
          refreshedAt,
          announcement.id,
          start,
          end
        ),
        env.OTHER_DB.prepare(UPSERT_ENDED_SERIES_SQL).bind(
          announcement.event_name,
          start,
          start,
          announcement.id,
          start,
          end,
          refreshedAt
        )
      ]);
      materialized += 1;
    }
    return { materialized, skipped: false };
  } catch (error) {
    if (/no such table/i.test(String(error?.message || ""))) {
      return { materialized: 0, skipped: true };
    }
    throw error;
  }
}
async function reconcileSupersededAnnouncements(env, runStartedAt = Date.now(), completedAt = Date.now()) {
  if (!env?.OTHER_DB) return { changes: 0, skipped: true };
  try {
    const result = await env.OTHER_DB.prepare(RECONCILE_SUPERSEDED_ANNOUNCEMENTS_SQL).bind(completedAt, runStartedAt).run();
    return {
      changes: Number(result?.meta?.changes || 0),
      skipped: false
    };
  } catch (error) {
    if (/no such table/i.test(String(error?.message || ""))) {
      return { changes: 0, skipped: true };
    }
    throw error;
  }
}
async function reconcileOfficialAnnouncements(env, runStartedAt = Date.now(), completedAt = Date.now()) {
  if (!env?.OTHER_DB) return {
    promoted: 0,
    changes: 0,
    read_models: 0,
    skipped: true
  };
  try {
    const promotion = await promoteJapaneseHourAnnouncements(env, runStartedAt, completedAt);
    const reconciliation = await reconcileSupersededAnnouncements(env, runStartedAt, completedAt);
    const readModels = await materializeEndedOfficialReadModels(env, completedAt);
    return {
      promoted: Number(promotion.promoted || 0),
      changes: Number(reconciliation.changes || 0),
      read_models: Number(readModels.materialized || 0),
      skipped: Boolean(promotion.skipped && reconciliation.skipped && readModels.skipped)
    };
  } catch (error) {
    if (/no such table/i.test(String(error?.message || ""))) {
      return { promoted: 0, changes: 0, read_models: 0, skipped: true };
    }
    throw error;
  }
}
var RECONCILE_SUPERSEDED_ANNOUNCEMENTS_SQL, ENDED_READ_MODEL_CANDIDATES_SQL, UPSERT_ENDED_SUMMARY_SQL, UPSERT_ENDED_SERIES_SQL;
var init_official_news_reconcile = __esm({
  "src/official-news-reconcile.js"() {
    init_official_news_japanese_time();
    RECONCILE_SUPERSEDED_ANNOUNCEMENTS_SQL = `UPDATE sh_official_news_announcements AS stale
SET status='superseded',updated_at=?
WHERE stale.status='scheduled'
  AND stale.scheduled_at IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM sh_official_news_monitor_state AS monitor
    WHERE monitor.id='official-news'
      AND monitor.last_success_at IS NOT NULL
      AND monitor.last_success_at=monitor.last_check_at
      AND monitor.last_check_at>=?
  )
  AND EXISTS (
    SELECT 1
    FROM sh_official_news_announcements AS current
    WHERE current.news_id=stale.news_id
      AND current.id<>stale.id
      AND current.status<>'superseded'
      AND current.updated_at>stale.updated_at
  )`;
    ENDED_READ_MODEL_CANDIDATES_SQL = `SELECT
    a.id,a.event_name,a.scheduled_at,a.first_broadcast_at,a.last_broadcast_at,a.updated_at
  FROM sh_official_news_announcements AS a
  LEFT JOIN sh_official_broadcast_series AS series
    ON series.host_handle='sakurazaka46jp' AND series.event_name=a.event_name
  LEFT JOIN sh_official_broadcast_summary AS summary
    ON summary.host_handle='sakurazaka46jp' AND summary.event_name=a.event_name
  WHERE a.status='ended'
    AND COALESCE(a.first_broadcast_at,a.scheduled_at) IS NOT NULL
    AND a.last_broadcast_at IS NOT NULL
    AND (
      series.event_name IS NULL OR series.refreshed_at<a.updated_at
      OR summary.event_name IS NULL OR summary.ended_at IS NULL OR summary.refreshed_at<a.updated_at
    )
  ORDER BY a.updated_at ASC,a.id ASC
  LIMIT 5`;
    UPSERT_ENDED_SUMMARY_SQL = `INSERT INTO sh_official_broadcast_summary(
    host_handle,event_name,started_at,ended_at,started_jst,ended_jst,
    sample_count,listener_avg,listener_min,listener_max,likes_max,distinct_tracks,
    session_id,refreshed_at
  )
  SELECT 'sakurazaka46jp',?,?,?,?,?,
    COUNT(p.listener_count),AVG(p.listener_count),MIN(p.listener_count),MAX(p.listener_count),NULL,NULL,
    (
      SELECT s.id
      FROM sh_host_broadcast_sessions AS s
      WHERE s.handle='sakurazaka46jp' AND ABS(s.started_at-?)<=900000
      ORDER BY ABS(s.started_at-?),s.id DESC
      LIMIT 1
    ),
    ?
  FROM sh_official_news_station_probes AS p
  WHERE p.announcement_id=?
    AND p.is_broadcasting=1
    AND p.listener_count IS NOT NULL
    AND p.observed_at>=? AND p.observed_at<=?
  ON CONFLICT(host_handle,event_name) DO UPDATE SET
    started_at=excluded.started_at,
    ended_at=excluded.ended_at,
    started_jst=excluded.started_jst,
    ended_jst=excluded.ended_jst,
    sample_count=excluded.sample_count,
    listener_avg=excluded.listener_avg,
    listener_min=excluded.listener_min,
    listener_max=excluded.listener_max,
    likes_max=COALESCE(sh_official_broadcast_summary.likes_max,excluded.likes_max),
    distinct_tracks=COALESCE(sh_official_broadcast_summary.distinct_tracks,excluded.distinct_tracks),
    session_id=COALESCE(excluded.session_id,sh_official_broadcast_summary.session_id),
    refreshed_at=excluded.refreshed_at`;
    UPSERT_ENDED_SERIES_SQL = `INSERT INTO sh_official_broadcast_series(
    host_handle,event_name,started_at,points_json,source_ref,refreshed_at
  ) VALUES(
    'sakurazaka46jp',?,?,
    COALESCE((
      SELECT json_group_array(json_array(elapsed_minute,listener_count,source_samples))
      FROM (
        SELECT CAST((p.observed_at-?)/60000 AS INTEGER) AS elapsed_minute,
          ROUND(AVG(p.listener_count),1) AS listener_count,
          COUNT(*) AS source_samples
        FROM sh_official_news_station_probes AS p
        WHERE p.announcement_id=?
          AND p.is_broadcasting=1
          AND p.listener_count IS NOT NULL
          AND p.observed_at>=? AND p.observed_at<=?
        GROUP BY elapsed_minute
        ORDER BY elapsed_minute ASC
      )
    ),'[]'),
    'stationhead-finalized',?
  )
  ON CONFLICT(host_handle,event_name) DO UPDATE SET
    started_at=excluded.started_at,
    points_json=excluded.points_json,
    source_ref=excluded.source_ref,
    refreshed_at=excluded.refreshed_at`;
    __name(finite3, "finite");
    __name(jstDateTime, "jstDateTime");
    __name(materializeEndedOfficialReadModels, "materializeEndedOfficialReadModels");
    __name(reconcileSupersededAnnouncements, "reconcileSupersededAnnouncements");
    __name(reconcileOfficialAnnouncements, "reconcileOfficialAnnouncements");
  }
});

// src/sakurazaka-raw-materializer.js
var sakurazaka_raw_materializer_exports = {};
__export(sakurazaka_raw_materializer_exports, {
  materializeSakurazakaRawMinute: () => materializeSakurazakaRawMinute
});
var materializeSakurazakaRawMinute;
var init_sakurazaka_raw_materializer = __esm({
  "src/sakurazaka-raw-materializer.js"() {
    init_solo_station_collector();
    materializeSakurazakaRawMinute = createSoloRawMaterializer({
      label: "Sakurazaka",
      sourceScope: "sakurazaka46jp_solo",
      defaultHandle: "sakurazaka46jp",
      collectorId: "sh-sakurazaka46jp-raw",
      mainTable: "sh_sakurazaka46jp_main",
      logEvent: "sakurazaka_raw_materialized",
      sessionOpenError: "raw-derived session open returned no session ID"
    });
  }
});

// src/sh-traffic-guard.js
var ORIGIN = "https://production1.stationhead.com";
var AUTH_PAGE_URL = "https://www.stationhead.com/c/ilys";
var OFFICIAL_IDLE_PATH = "/station/handle/sakurazaka46jp/guest";
var MAX_REQUESTS_PER_MINUTE = 10;
var MAX_STATION_REQUESTS_PER_MINUTE = 2;
var MAX_AUTH_REQUESTS_PER_MINUTE = 2;
var MAX_CHAT_ITEMS = 50;
var REQUEST_TIMEOUT_MS = 8e3;
var FAILURE_BACKOFF_MS = 6e4;
var MAX_ENTRIES = 64;
function trim(map) {
  while (map.size > MAX_ENTRIES) map.delete(map.keys().next().value);
}
__name(trim, "trim");
function methodOf(input, init) {
  return String(init?.method || input?.method || "GET").toUpperCase();
}
__name(methodOf, "methodOf");
function bodyOf(input, init) {
  if (init?.body == null) return input instanceof Request ? null : "";
  return typeof init.body === "string" ? init.body.trim() : null;
}
__name(bodyOf, "bodyOf");
function headersOf(input, init) {
  return new Headers(init?.headers || input?.headers || void 0);
}
__name(headersOf, "headersOf");
function policy(url, method, body) {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (method === "GET" && /^\/channels\/alias\/[^/]+$/i.test(path)) {
    return { cache: true, name: "channel", budget: "data" };
  }
  if (method === "GET" && /^\/station\/[^/]+\/chatHistory$/i.test(path)) {
    const limit = Math.max(1, Number(url.searchParams.get("limit")) || MAX_CHAT_ITEMS);
    url.searchParams.set("limit", String(Math.min(limit, MAX_CHAT_ITEMS)));
    return { cache: true, name: "chat", budget: "data" };
  }
  if (method === "POST" && /^\/station\/handle\/[^/]+\/guest$/i.test(path)) {
    if (body !== "" && body !== "{}") return null;
    return {
      cache: true,
      name: "station",
      budget: "station",
      idleNotFound: path.toLowerCase() === OFFICIAL_IDLE_PATH
    };
  }
  if (method === "GET" && path === "/account" && url.searchParams.has("ids")) {
    return { cache: true, name: "account", budget: "data" };
  }
  if (method === "POST" && path === "/web/token" && body === "") {
    return { cache: false, name: "token", budget: "auth" };
  }
  if (method === "POST" && path === "/web/guest/login" && body === "") {
    return { cache: false, name: "login", budget: "auth" };
  }
  return null;
}
__name(policy, "policy");
function localResponse(status, reason, retryAfter = 0) {
  const headers2 = { "cache-control": "no-store", "x-sh-traffic-guard": reason };
  if (retryAfter > 0) headers2["retry-after"] = String(Math.max(1, Math.ceil(retryAfter / 1e3)));
  return new Response("", { status, headers: headers2 });
}
__name(localResponse, "localResponse");
function signalWithTimeout(signal) {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  if (!signal) return timeout;
  return typeof AbortSignal.any === "function" ? AbortSignal.any([signal, timeout]) : signal;
}
__name(signalWithTimeout, "signalWithTimeout");
function retryable(status) {
  const code = Number(status);
  return code === 408 || code === 425 || code === 429 || code >= 500;
}
__name(retryable, "retryable");
function nullBodyStatus(status) {
  const code = Number(status);
  return code === 101 || code === 204 || code === 205 || code === 304;
}
__name(nullBodyStatus, "nullBodyStatus");
async function normalizeIdleGuestResponse(response, rule) {
  if (!rule?.idleNotFound || Number(response?.status) !== 404) return response;
  const body = await response.clone().text().catch(() => "");
  let payload = null;
  try {
    payload = body ? JSON.parse(body) : null;
  } catch {
    return response;
  }
  const error = payload?.error || {};
  if (String(error.code || "") !== "1001" || !/not in database/i.test(String(error.detail || ""))) {
    return response;
  }
  const headers2 = new Headers(response.headers);
  headers2.set("content-type", "application/json; charset=utf-8");
  headers2.set("cache-control", "no-store");
  headers2.set("x-sh-broadcast-state", "idle");
  return new Response("{}", { status: 200, headers: headers2 });
}
__name(normalizeIdleGuestResponse, "normalizeIdleGuestResponse");
async function responseSnapshot(response) {
  const status = Number(response?.status || 0);
  return {
    status,
    statusText: String(response?.statusText || ""),
    headers: [...new Headers(response?.headers || void 0).entries()],
    body: nullBodyStatus(status) ? null : await response.arrayBuffer()
  };
}
__name(responseSnapshot, "responseSnapshot");
function responseFromSnapshot(snapshot) {
  return new Response(snapshot.body == null ? null : snapshot.body.slice(0), {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers: snapshot.headers
  });
}
__name(responseFromSnapshot, "responseFromSnapshot");
function requestBudget(rule) {
  if (rule.budget === "auth") return MAX_AUTH_REQUESTS_PER_MINUTE;
  if (rule.budget === "station") return MAX_STATION_REQUESTS_PER_MINUTE;
  return MAX_REQUESTS_PER_MINUTE;
}
__name(requestBudget, "requestBudget");
function budgetReason(rule) {
  if (rule.budget === "auth") return "auth-minute-budget-exhausted";
  if (rule.budget === "station") return "station-minute-budget-exhausted";
  return "minute-budget-exhausted";
}
__name(budgetReason, "budgetReason");
function createShTrafficGuard(nextFetch, nowFn = Date.now) {
  if (typeof nextFetch !== "function") throw new TypeError("nextFetch must be a function");
  const reads = /* @__PURE__ */ new Map();
  const retryAtByKey = /* @__PURE__ */ new Map();
  let activeMinute = -1;
  let dataRequestCount = 0;
  let stationRequestCount = 0;
  let authRequestCount = 0;
  return /* @__PURE__ */ __name(async function shTrafficGuard(input, init = {}) {
    let url;
    try {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input?.url;
      url = new URL(raw);
    } catch {
      return nextFetch(input, init);
    }
    if (url.origin !== ORIGIN) return nextFetch(input, init);
    const method = methodOf(input, init);
    const body = bodyOf(input, init);
    const rule = policy(url, method, body);
    if (!rule) {
      console.warn(JSON.stringify({ event: "sh_route_rejected", method, path: url.pathname }));
      return localResponse(405, "route-not-allowed");
    }
    const now = Number(nowFn()) || Date.now();
    const minute = Math.floor(now / 6e4);
    if (minute !== activeMinute) {
      activeMinute = minute;
      dataRequestCount = 0;
      stationRequestCount = 0;
      authRequestCount = 0;
      reads.clear();
    }
    const headers2 = headersOf(input, init);
    if (rule.budget === "auth") {
      headers2.set("referer", AUTH_PAGE_URL);
      headers2.set("origin", "https://www.stationhead.com");
    }
    const key = [
      method,
      url.toString(),
      body || "",
      headers2.get("sth-device-uid") || "",
      headers2.get("authorization") || ""
    ].join("\n");
    const retryAt = Number(retryAtByKey.get(key) || 0);
    if (retryAt > now) return localResponse(503, "temporary-backoff", retryAt - now);
    if (retryAt) retryAtByKey.delete(key);
    const cached = rule.cache ? reads.get(key) : null;
    if (cached) return responseFromSnapshot(cached);
    const requestLimit = requestBudget(rule);
    const requestCount = rule.budget === "auth" ? authRequestCount : rule.budget === "station" ? stationRequestCount : dataRequestCount;
    if (requestCount >= requestLimit) {
      const wait = 6e4 - now % 6e4;
      const reason = budgetReason(rule);
      console.warn(JSON.stringify({
        event: "sh_request_budget_exhausted",
        budget: rule.budget,
        limit: requestLimit,
        route: rule.name
      }));
      return localResponse(429, reason, wait);
    }
    if (rule.budget === "auth") authRequestCount += 1;
    else if (rule.budget === "station") stationRequestCount += 1;
    else dataRequestCount += 1;
    const requestInput = input instanceof Request ? new Request(url.toString(), input) : url.toString();
    const requestInit = {
      ...init,
      headers: headers2,
      signal: signalWithTimeout(init?.signal)
    };
    try {
      const response = await nextFetch(requestInput, requestInit);
      const normalized = await normalizeIdleGuestResponse(response, rule);
      const snapshot = await responseSnapshot(normalized);
      if (retryable(snapshot.status)) {
        retryAtByKey.set(key, (Number(nowFn()) || Date.now()) + FAILURE_BACKOFF_MS);
        trim(retryAtByKey);
        reads.delete(key);
      } else if (snapshot.status < 200 || snapshot.status >= 300) {
        reads.delete(key);
      } else {
        retryAtByKey.delete(key);
        if (rule.cache) {
          reads.set(key, snapshot);
          trim(reads);
        }
      }
      return responseFromSnapshot(snapshot);
    } catch (error) {
      retryAtByKey.set(key, (Number(nowFn()) || Date.now()) + FAILURE_BACKOFF_MS);
      trim(retryAtByKey);
      reads.delete(key);
      throw error;
    }
  }, "shTrafficGuard");
}
__name(createShTrafficGuard, "createShTrafficGuard");

// src/fetch-guard.js
var BLOCKED_HOSTS = /* @__PURE__ */ new Set([
  "itunes.apple.com"
]);
var OPTIONAL_HOSTS = /* @__PURE__ */ new Set([
  "open.spotify.com"
]);
var RESEND_HOST = "api.resend.com";
var RESEND_SUCCESS_TTL_MS = 60 * 6e4;
var OPTIONAL_TIMEOUT_MS = 5e3;
var OPTIONAL_FAILURE_BACKOFF_MS = 5 * 6e4;
var MAX_TRACKED_REQUESTS = 64;
var INSTALL_MARK = /* @__PURE__ */ Symbol.for("sh-monitor.optional-fetch-guard");
function requestUrl(input) {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input?.url || "";
}
__name(requestUrl, "requestUrl");
function requestMethod(input, init) {
  return String(init?.method || input?.method || "GET").toUpperCase();
}
__name(requestMethod, "requestMethod");
function requestHeaders(input, init) {
  return new Headers(init?.headers || input?.headers || void 0);
}
__name(requestHeaders, "requestHeaders");
function blockedResponse(hostname) {
  return new Response("", {
    status: 410,
    headers: {
      "cache-control": "no-store",
      "x-sh-fetch-guard": `blocked:${hostname}`
    }
  });
}
__name(blockedResponse, "blockedResponse");
function failureResponse(hostname) {
  return new Response("", {
    status: 503,
    headers: {
      "retry-after": String(Math.ceil(OPTIONAL_FAILURE_BACKOFF_MS / 1e3)),
      "x-sh-fetch-guard": `backoff:${hostname}`
    }
  });
}
__name(failureResponse, "failureResponse");
function trimMap(map) {
  while (map.size > MAX_TRACKED_REQUESTS) map.delete(map.keys().next().value);
}
__name(trimMap, "trimMap");
function combinedSignal(original, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!original) return timeout;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([original, timeout]);
  return original;
}
__name(combinedSignal, "combinedSignal");
function nullBodyStatus2(status) {
  const code = Number(status);
  return code === 101 || code === 204 || code === 205 || code === 304;
}
__name(nullBodyStatus2, "nullBodyStatus");
async function responseSnapshot2(response, method = "GET") {
  const status = Number(response.status || 0);
  return {
    status,
    statusText: response.statusText,
    headers: [...response.headers.entries()],
    body: method === "HEAD" || nullBodyStatus2(status) ? null : await response.arrayBuffer()
  };
}
__name(responseSnapshot2, "responseSnapshot");
function responseFromSnapshot2(snapshot) {
  return new Response(snapshot.body == null ? null : snapshot.body.slice(0), {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers: snapshot.headers
  });
}
__name(responseFromSnapshot2, "responseFromSnapshot");
function resendResponseFromSnapshot(snapshot, cacheStatus) {
  const headers2 = new Headers(snapshot.headers);
  headers2.set("x-sh-resend-cache", cacheStatus);
  return new Response(snapshot.body == null ? null : snapshot.body.slice(0), {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers: headers2
  });
}
__name(resendResponseFromSnapshot, "resendResponseFromSnapshot");
function responseOk(snapshot) {
  return snapshot.status >= 200 && snapshot.status < 300;
}
__name(responseOk, "responseOk");
function createOptionalFetchGuard(nativeFetch, nowFn = Date.now) {
  if (typeof nativeFetch !== "function") throw new TypeError("nativeFetch must be a function");
  const failures = /* @__PURE__ */ new Map();
  const resendSuccesses = /* @__PURE__ */ new Map();
  const guardedFetch = /* @__PURE__ */ __name(async (input, init = {}) => {
    const rawUrl = requestUrl(input);
    let url;
    try {
      url = new URL(rawUrl);
    } catch {
      return nativeFetch(input, init);
    }
    if (BLOCKED_HOSTS.has(url.hostname)) return blockedResponse(url.hostname);
    const method = requestMethod(input, init);
    const now = Number(nowFn()) || Date.now();
    if (url.hostname === RESEND_HOST && method === "POST") {
      const idempotencyKey = requestHeaders(input, init).get("idempotency-key")?.trim();
      if (!idempotencyKey) return nativeFetch(input, init);
      const successKey = `${url.toString()}
${idempotencyKey}`;
      const cached = resendSuccesses.get(successKey);
      if (cached && cached.expiresAt > now) {
        return resendResponseFromSnapshot(cached.snapshot, "hit");
      }
      if (cached) resendSuccesses.delete(successKey);
      const response = await nativeFetch(input, init);
      const snapshot = await responseSnapshot2(response, method);
      if (responseOk(snapshot)) {
        resendSuccesses.set(successKey, {
          snapshot,
          expiresAt: (Number(nowFn()) || Date.now()) + RESEND_SUCCESS_TTL_MS
        });
        trimMap(resendSuccesses);
      }
      return resendResponseFromSnapshot(snapshot, "miss");
    }
    if (!OPTIONAL_HOSTS.has(url.hostname)) return nativeFetch(input, init);
    const key = `${method}
${url.toString()}`;
    const retryAt = Number(failures.get(key) || 0);
    if (retryAt > now) return failureResponse(url.hostname);
    if (retryAt) failures.delete(key);
    const requestInit = {
      ...init,
      signal: combinedSignal(init?.signal, OPTIONAL_TIMEOUT_MS)
    };
    try {
      const response = await nativeFetch(input, requestInit);
      const snapshot = await responseSnapshot2(response, method);
      if (responseOk(snapshot)) failures.delete(key);
      else {
        failures.set(key, (Number(nowFn()) || Date.now()) + OPTIONAL_FAILURE_BACKOFF_MS);
        trimMap(failures);
      }
      return responseFromSnapshot2(snapshot);
    } catch (error) {
      failures.set(key, (Number(nowFn()) || Date.now()) + OPTIONAL_FAILURE_BACKOFF_MS);
      trimMap(failures);
      throw error;
    }
  }, "guardedFetch");
  Object.defineProperty(guardedFetch, INSTALL_MARK, { value: true });
  return guardedFetch;
}
__name(createOptionalFetchGuard, "createOptionalFetchGuard");
if (typeof globalThis.fetch === "function" && !globalThis.fetch[INSTALL_MARK]) {
  const optionalGuard = createOptionalFetchGuard(globalThis.fetch.bind(globalThis));
  const shGuard = createShTrafficGuard(optionalGuard);
  Object.defineProperty(shGuard, INSTALL_MARK, { value: true });
  globalThis.fetch = shGuard;
}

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

// ../packages/sh-shared/stationhead-operational-state.mjs
var STATIONHEAD_OPERATIONAL_SCHEMA_VERSION = 1;
function finite(value) {
  if (value === void 0 || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
__name(finite, "finite");
function text(value, maximum = 800) {
  const parsed = String(value ?? "").trim();
  return parsed ? parsed.slice(0, maximum) : null;
}
__name(text, "text");
function sourceValue(value) {
  return normalizeStationheadSource(value) || text(value, 64) || "stationhead";
}
__name(sourceValue, "sourceValue");
function stationheadOperationalError(error, {
  source = "stationhead",
  code = null,
  stage = "unknown",
  at = Date.now(),
  retryable: retryable2 = null
} = {}) {
  if (!error) return null;
  const object = typeof error === "object" ? error : { message: error };
  return {
    schema_version: STATIONHEAD_OPERATIONAL_SCHEMA_VERSION,
    source: sourceValue(object.source ?? source),
    code: text(object.code, 120) || text(code, 120) || "UNKNOWN_ERROR",
    stage: text(object.stage, 120) || text(stage, 120) || "unknown",
    message: text(object.message ?? object.detail ?? error),
    at: finite(object.at) ?? finite(at),
    retryable: typeof object.retryable === "boolean" ? object.retryable : typeof retryable2 === "boolean" ? retryable2 : null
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
    kind: text(kind, 120) || "collector",
    at: finite(at),
    status: text(status, 64) || "unknown",
    cursor: cursor == null ? null : text(cursor, 500),
    revision: revision == null ? null : text(revision, 500)
  };
}
__name(stationheadCheckpoint, "stationheadCheckpoint");
function stationheadOperationalHealth({
  source = "stationhead",
  component: component2 = "collector",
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
    kind: checkpoint?.kind || component2,
    at: checkpoint?.at ?? lastRunAt ?? observedAt,
    status: checkpoint?.status || (normalizedError ? "error" : ok ? "ok" : "degraded"),
    cursor: checkpoint?.cursor,
    revision: checkpoint?.revision
  });
  return {
    schema_version: STATIONHEAD_OPERATIONAL_SCHEMA_VERSION,
    source: normalizedSource,
    component: text(component2, 120) || "collector",
    status: normalizedError ? ok ? "degraded" : "error" : ok ? "ok" : "degraded",
    observed_at: finite(observedAt),
    last_run_at: finite(lastRunAt),
    last_success_at: finite(lastSuccessAt),
    checkpoint: normalizedCheckpoint,
    error: normalizedError
  };
}
__name(stationheadOperationalHealth, "stationheadOperationalHealth");

// src/other-official-news-stages.js
var OFFICIAL_NEWS_STAGE_MESSAGE = "other-official-news-stage";
var JSON_QUEUE_SEND_OPTIONS2 = Object.freeze({ contentType: "json" });
var authModulePromise;
var checkModulePromise;
var splitModulePromise;
var reconcileModulePromise;
var rawMaterializerModulePromise;
var utilsModulePromise;
function loadAuthModule() {
  authModulePromise ||= Promise.resolve().then(() => (init_sakurazaka_auth(), sakurazaka_auth_exports));
  return authModulePromise;
}
__name(loadAuthModule, "loadAuthModule");
function loadCheckModule() {
  checkModulePromise ||= Promise.resolve().then(() => (init_official_news_check_stages(), official_news_check_stages_exports));
  return checkModulePromise;
}
__name(loadCheckModule, "loadCheckModule");
function loadSplitModule() {
  splitModulePromise ||= Promise.resolve().then(() => (init_official_news_split_stages(), official_news_split_stages_exports));
  return splitModulePromise;
}
__name(loadSplitModule, "loadSplitModule");
function loadReconcileModule() {
  reconcileModulePromise ||= Promise.resolve().then(() => (init_official_news_reconcile(), official_news_reconcile_exports));
  return reconcileModulePromise;
}
__name(loadReconcileModule, "loadReconcileModule");
function loadRawMaterializerModule() {
  rawMaterializerModulePromise ||= Promise.resolve().then(() => (init_sakurazaka_raw_materializer(), sakurazaka_raw_materializer_exports));
  return rawMaterializerModulePromise;
}
__name(loadRawMaterializerModule, "loadRawMaterializerModule");
function loadUtilsModule() {
  utilsModulePromise ||= Promise.resolve().then(() => (init_official_news_utils(), official_news_utils_exports));
  return utilsModulePromise;
}
__name(loadUtilsModule, "loadUtilsModule");
function continuationExtra(task, extra = null) {
  const value = { ...extra || {} };
  if (task.afterNewsCheck) value.after_news_check = true;
  return Object.keys(value).length ? value : null;
}
__name(continuationExtra, "continuationExtra");
async function sendStage(env, stage, scheduledAt, dependencies, extra = null) {
  const body = {
    message_type: OFFICIAL_NEWS_STAGE_MESSAGE,
    message_version: 1,
    stage,
    scheduled_at: scheduledAt,
    ...extra || {}
  };
  if (dependencies.send) return dependencies.send(body);
  if (!env?.HOST_MONITOR_QUEUE?.send) throw new Error("HOST_MONITOR_QUEUE binding is missing");
  return env.HOST_MONITOR_QUEUE.send(body, JSON_QUEUE_SEND_OPTIONS2);
}
__name(sendStage, "sendStage");
async function stageConfig(env, dependencies) {
  const config2 = dependencies.config || (await loadUtilsModule()).officialNewsConfig;
  return config2(env);
}
__name(stageConfig, "stageConfig");
async function runList(env, task, dependencies) {
  const list = dependencies.list || (await loadCheckModule()).runOfficialNewsListStage;
  const result = await list(env, await stageConfig(env, dependencies), task.scheduledAt);
  let nextStage;
  let extra = null;
  if (result?.failed || result?.reason === "not-due") {
    nextStage = "reconcile";
  } else if (result?.candidates?.length) {
    nextStage = "news-detail";
    extra = { candidates: result.candidates, candidate_index: 0 };
  } else {
    nextStage = "news-complete";
  }
  await sendStage(env, nextStage, task.scheduledAt, dependencies, continuationExtra(task, extra));
  return {
    stage: "probe",
    pending: true,
    next_stage: nextStage,
    candidates: result?.candidates?.length || 0,
    skipped: result?.skipped === true,
    reason: result?.reason ?? null
  };
}
__name(runList, "runList");
async function runDetail(env, task, dependencies) {
  const detail = dependencies.detail || (await loadCheckModule()).runOfficialNewsDetailStage;
  const candidate = task.candidates[task.candidateIndex];
  if (!candidate) throw new Error("official news detail candidate is missing");
  const result = await detail(
    env,
    await stageConfig(env, dependencies),
    task.scheduledAt,
    candidate
  );
  let nextStage;
  let extra = null;
  if (result?.failed) {
    nextStage = "reconcile";
  } else if (task.candidateIndex + 1 < task.candidates.length) {
    nextStage = "news-detail";
    extra = { candidates: task.candidates, candidate_index: task.candidateIndex + 1 };
  } else {
    nextStage = "news-complete";
  }
  await sendStage(env, nextStage, task.scheduledAt, dependencies, continuationExtra(task, extra));
  return {
    stage: "news-detail",
    pending: true,
    next_stage: nextStage,
    candidate_index: task.candidateIndex,
    candidates: task.candidates.length,
    skipped: result?.skipped === true,
    reason: result?.reason ?? null,
    saved: Number(result?.saved || 0)
  };
}
__name(runDetail, "runDetail");
async function runComplete(env, task, dependencies) {
  const complete = dependencies.complete || (await loadCheckModule()).completeOfficialNewsCheck;
  const result = await complete(env, task.scheduledAt);
  await sendStage(env, "reconcile", task.scheduledAt, dependencies, continuationExtra(task));
  return {
    stage: "news-complete",
    pending: true,
    next_stage: "reconcile",
    skipped: result?.skipped === true,
    reason: result?.reason ?? null
  };
}
__name(runComplete, "runComplete");
async function runStationAuth(env, task, dependencies) {
  const auth = dependencies.auth || (await loadAuthModule()).ensureSakurazakaSession;
  await auth(env);
  await sendStage(env, "station-main", task.scheduledAt, dependencies, continuationExtra(task));
  return {
    stage: "station-auth",
    pending: true,
    next_stage: "station-main"
  };
}
__name(runStationAuth, "runStationAuth");
async function runStationMain(env, task, dependencies) {
  const main = dependencies.main || (await loadSplitModule()).runOfficialNewsMainOnly;
  const result = await main(env, await stageConfig(env, dependencies), task.scheduledAt);
  if (result?.skipped) {
    await sendStage(env, "reconcile", task.scheduledAt, dependencies, continuationExtra(task));
    return {
      stage: "station-main",
      pending: true,
      next_stage: "reconcile",
      skipped: true,
      reason: result.reason ?? null
    };
  }
  await sendStage(env, "station-decode", task.scheduledAt, dependencies, continuationExtra(task));
  return {
    stage: "station-main",
    pending: true,
    next_stage: "station-decode",
    skipped: false
  };
}
__name(runStationMain, "runStationMain");
async function runStationDecode(env, task, dependencies) {
  const decode = dependencies.decode || (await loadSplitModule()).runOfficialNewsDecodeOnly;
  const result = await decode(env, await stageConfig(env, dependencies), task.scheduledAt);
  await sendStage(env, "station-finalize", task.scheduledAt, dependencies, continuationExtra(task));
  return {
    stage: "station-decode",
    pending: true,
    next_stage: "station-finalize",
    active: result?.active === true,
    station_id: result?.station_id ?? null
  };
}
__name(runStationDecode, "runStationDecode");
async function runRetiredStationChat(_env, task, dependencies) {
  await sendStage(_env, "station-finalize", task.scheduledAt, dependencies, continuationExtra(task));
  return {
    stage: "station-chat",
    pending: true,
    next_stage: "station-finalize",
    skipped: true,
    reason: "comment-collection-retired"
  };
}
__name(runRetiredStationChat, "runRetiredStationChat");
async function runStationFinalize(env, task, dependencies) {
  const finalize = dependencies.finalize || (await loadSplitModule()).runOfficialNewsFinalizeOnly;
  const result = await finalize(env, await stageConfig(env, dependencies), task.scheduledAt);
  await sendStage(env, "raw-materialize", task.scheduledAt, dependencies, continuationExtra(task));
  return {
    stage: "station-finalize",
    pending: true,
    next_stage: "raw-materialize",
    skipped: result?.skipped === true,
    reason: result?.reason ?? null,
    active: result?.active === true
  };
}
__name(runStationFinalize, "runStationFinalize");
async function runReconcile(env, task, dependencies) {
  const reconcile = dependencies.reconcile || (await loadReconcileModule()).reconcileOfficialAnnouncements;
  const result = await reconcile(env, task.scheduledAt);
  return {
    stage: "reconcile",
    pending: false,
    skipped: result?.skipped === true,
    reason: result?.reason ?? null
  };
}
__name(runReconcile, "runReconcile");
async function runRawMaterialize(env, task, dependencies) {
  const materialize = dependencies.rawMaterialize || (await loadRawMaterializerModule()).materializeSakurazakaRawMinute;
  const result = await materialize(env, task.scheduledAt);
  if (!task.afterNewsCheck) {
    try {
      const reconciliation = await runReconcile(env, task, dependencies);
      return {
        stage: "raw-materialize",
        pending: false,
        next_stage: null,
        reconciled: true,
        reconcile_skipped: reconciliation.skipped,
        reconcile_reason: reconciliation.reason,
        skipped: result?.skipped === true,
        reason: result?.reason ?? null,
        active: result?.active === true,
        session_id: result?.session_id ?? null,
        station_id: result?.station_id ?? null
      };
    } catch (error) {
      await sendStage(env, "reconcile", task.scheduledAt, dependencies, continuationExtra(task));
      return {
        stage: "raw-materialize",
        pending: true,
        next_stage: "reconcile",
        reconciled: false,
        reconcile_deferred: true,
        reconcile_error: String(error?.message || error).slice(0, 300),
        skipped: result?.skipped === true,
        reason: result?.reason ?? null,
        active: result?.active === true,
        session_id: result?.session_id ?? null,
        station_id: result?.station_id ?? null
      };
    }
  }
  await sendStage(env, "probe", task.scheduledAt, dependencies);
  return {
    stage: "raw-materialize",
    pending: true,
    next_stage: "probe",
    skipped: result?.skipped === true,
    reason: result?.reason ?? null,
    active: result?.active === true,
    session_id: result?.session_id ?? null,
    station_id: result?.station_id ?? null
  };
}
__name(runRawMaterialize, "runRawMaterialize");
function compactCandidate2(candidate) {
  return {
    newsId: String(candidate?.newsId || "").slice(0, 100),
    href: String(candidate?.href || "").slice(0, 1e3),
    listTitle: String(candidate?.listTitle || "").slice(0, 500)
  };
}
__name(compactCandidate2, "compactCandidate");
function officialNewsStageTask(body) {
  if (body?.message_type !== OFFICIAL_NEWS_STAGE_MESSAGE || Number(body?.message_version) !== 1) {
    throw new Error("unsupported official news stage task");
  }
  const scheduledAt = Number(body.scheduled_at);
  if (!Number.isFinite(scheduledAt)) throw new Error("official news stage timestamp is invalid");
  let stage = "probe";
  if (body.stage === "news-detail") stage = "news-detail";
  else if (body.stage === "news-complete") stage = "news-complete";
  else if (body.stage === "station-auth") stage = "station-auth";
  else if (body.stage === "station-main" || body.stage === "station-probe") stage = "station-main";
  else if (body.stage === "station-decode") stage = "station-decode";
  else if (body.stage === "station-chat") stage = "station-chat";
  else if (body.stage === "station-finalize") stage = "station-finalize";
  else if (body.stage === "raw-materialize" || body.stage === "solo-monitor") stage = "raw-materialize";
  else if (body.stage === "reconcile") stage = "reconcile";
  const candidates = Array.isArray(body.candidates) ? body.candidates.slice(0, 40).map(compactCandidate2).filter((item) => item.newsId && item.href) : [];
  const candidateIndex = Math.max(0, Math.trunc(Number(body.candidate_index) || 0));
  const afterNewsCheck = body.after_news_check === true;
  return { stage, scheduledAt, candidates, candidateIndex, afterNewsCheck };
}
__name(officialNewsStageTask, "officialNewsStageTask");
async function processOfficialNewsStage(env, task, dependencies = {}) {
  if (task.stage === "raw-materialize") return runRawMaterialize(env, task, dependencies);
  if (task.stage === "reconcile") return runReconcile(env, task, dependencies);
  if (task.stage === "station-finalize") return runStationFinalize(env, task, dependencies);
  if (task.stage === "station-chat") return runRetiredStationChat(env, task, dependencies);
  if (task.stage === "station-decode") return runStationDecode(env, task, dependencies);
  if (task.stage === "station-main") return runStationMain(env, task, dependencies);
  if (task.stage === "station-auth") return runStationAuth(env, task, dependencies);
  if (task.stage === "news-complete") return runComplete(env, task, dependencies);
  if (task.stage === "news-detail") return runDetail(env, task, dependencies);
  return runList(env, task, dependencies);
}
__name(processOfficialNewsStage, "processOfficialNewsStage");

// src/queue-attribution.js
var QUEUE_OPERATION_BY_BINDING = Object.freeze({
  RAW_COLLECTION_QUEUE: "raw-collection",
  PERSIST_QUEUE: "buddies-persist",
  INGEST_FINALIZE_QUEUE: "ingest-finalize",
  HOST_MONITOR_QUEUE: "host-monitor",
  MINUTE_FACT_QUEUE: "minute-fact",
  MINUTE_DERIVE_QUEUE: "minute-derive",
  MINUTE_LIVE_DERIVE_QUEUE: "minute-live-derive",
  MINUTE_ENRICHMENT_QUEUE: "minute-enrichment",
  TRACK_METADATA_QUEUE: "track-metadata",
  READ_MODEL_QUEUE: "read-model",
  SAKURAZAKA_QUEUE: "sakurazaka-cycle"
});
function attributedBody(body, producerWorker, operationName) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  return {
    ...body,
    producer_worker: body.producer_worker || producerWorker,
    operation_name: body.operation_name || operationName
  };
}
__name(attributedBody, "attributedBody");
function attributedQueue(queue, producerWorker, operationName) {
  if (!queue || typeof queue !== "object" && typeof queue !== "function") return queue;
  return new Proxy(queue, {
    get(target, property) {
      if (property === "send" && typeof target.send === "function") {
        return (body, options) => target.send(
          attributedBody(body, producerWorker, operationName),
          options
        );
      }
      if (property === "sendBatch" && typeof target.sendBatch === "function") {
        return (entries) => target.sendBatch((Array.isArray(entries) ? entries : []).map((entry) => ({
          ...entry,
          body: attributedBody(entry?.body, producerWorker, operationName)
        })));
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
__name(attributedQueue, "attributedQueue");
function queueAttributedEnv(env = {}, producerWorker = "unknown") {
  const active = Object.create(env || null);
  for (const [binding, operationName] of Object.entries(QUEUE_OPERATION_BY_BINDING)) {
    const queue = env?.[binding];
    if (!queue) continue;
    Object.defineProperty(active, binding, {
      value: attributedQueue(queue, producerWorker, operationName),
      enumerable: true,
      configurable: true
    });
  }
  return active;
}
__name(queueAttributedEnv, "queueAttributedEnv");

// src/nogizaka-entry.js
init_sakurazaka_auth();

// src/nogizaka-official-news.js
init_official_news_html();
init_shared();

// src/nogizaka-news-html.js
init_official_news_html();
function classElement(html, tag, className) {
  const tags = new RegExp(`<\\/?${tag}\\b[^>]*>`, "gi");
  let start = null;
  let depth = 0;
  for (const match of html.matchAll(tags)) {
    const closing = /^<\//.test(match[0]);
    if (start === null) {
      const classes = match[0].match(/\bclass\s*=\s*["']([^"']*)["']/i)?.[1].split(/\s+/) || [];
      if (closing || !classes.includes(className)) continue;
      start = match.index + match[0].length;
      depth = 1;
    } else if (closing) {
      depth -= 1;
      if (depth === 0) return html.slice(start, match.index);
    } else {
      depth += 1;
    }
  }
  return null;
}
__name(classElement, "classElement");
function parseNogizakaNewsArticle(source) {
  const html = String(source || "").replace(/<!--[\s\S]*?-->/g, "").replace(/<script\b[\s\S]*?<\/script>/gi, "").replace(/<style\b[\s\S]*?<\/style>/gi, "");
  const header = classElement(html, "header", "post_header");
  const body = classElement(html, "div", "post_body_in");
  const title = stripHtml(header?.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const dateArea = header == null ? null : classElement(header, "div", "post_header_data");
  if (!title || body == null || !stripHtml(body)) {
    throw new Error("Nogizaka official news article structure unavailable");
  }
  return { title, text: stripHtml(body), publishedDate: publishedDate(stripHtml(dateArea)) };
}
__name(parseNogizakaNewsArticle, "parseNogizakaNewsArticle");

// src/nogizaka-official-news.js
var NOGIZAKA_NEWS_API_URL = "https://www.nogizaka46.com/s/n46/api/list/news_v2?rw=400";
var NOGIZAKA_NEWS_ORIGIN = "https://www.nogizaka46.com";
var NOGIZAKA_MONITOR_STATE_ID = "official-news:nogizaka46smej";
var NOGIZAKA_HANDLE = "nogizaka46smej";
var ANNOUNCEMENTS = "sh_nogizaka_official_news_announcements";
var PROBES = "sh_nogizaka_official_news_station_probes";
var NEWS_HEADERS2 = Object.freeze({
  accept: "text/html,application/xhtml+xml",
  "user-agent": "stationhead-monitor/1.0"
});
var NEWS_API_HEADERS = Object.freeze({
  accept: "application/json",
  "user-agent": "stationhead-monitor/1.0"
});
var DUE_CACHE_SLOT_MS = 6e4;
var DUE_CACHE_MAX_MS = 5 * 6e4;
var nogizakaDueCaches = /* @__PURE__ */ new WeakMap();
function invalidateNogizakaDueCache(env) {
  const db = env?.OTHER_DB;
  if (db && (typeof db === "object" || typeof db === "function")) {
    nogizakaDueCaches.delete(db);
  }
}
__name(invalidateNogizakaDueCache, "invalidateNogizakaDueCache");
function positive(value, fallback) {
  const parsed = Math.trunc(Number(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
__name(positive, "positive");
function nonNegative2(value, fallback) {
  const parsed = Math.trunc(Number(value));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}
__name(nonNegative2, "nonNegative");
function nogizakaOfficialNewsConfig(env = {}) {
  return {
    checkIntervalMs: positive(env.OFFICIAL_NEWS_CHECK_INTERVAL_MS, 60 * 6e4),
    earlyWindowMs: nonNegative2(env.OFFICIAL_NEWS_EARLY_WINDOW_MS, 0),
    lateWindowMs: positive(env.OFFICIAL_NEWS_LATE_WINDOW_MS, 90 * 6e4),
    endConfirmPolls: positive(env.OFFICIAL_NEWS_END_CONFIRM_POLLS, 2),
    articleLimit: Math.min(positive(env.OFFICIAL_NEWS_ARTICLE_LIMIT, 200), 200),
    bodyScanCount: Math.min(positive(env.OFFICIAL_NEWS_BODY_SCAN_COUNT, 5), 20),
    handle: String(env.SOLO_BROADCAST_HANDLE || NOGIZAKA_HANDLE).trim().toLowerCase() || NOGIZAKA_HANDLE,
    appVersion: String(env.STATIONHEAD_APP_VERSION || env.SH_APP_VERSION || "1.0.0"),
    requestTimeoutMs: Math.min(positive(env.REQUEST_TIMEOUT_MS, 8e3), 3e4)
  };
}
__name(nogizakaOfficialNewsConfig, "nogizakaOfficialNewsConfig");
function nogizakaNewsApiCandidates(payload, cfg = {}) {
  if (!payload || !Array.isArray(payload.data)) {
    throw new Error("Nogizaka official news API returned an unexpected payload");
  }
  if (!payload.data.length) {
    throw new Error("Nogizaka official news API returned no news rows");
  }
  const articleLimit = Math.min(positive(cfg.articleLimit, 200), payload.data.length);
  const bodyScanCount = Math.min(positive(cfg.bodyScanCount, 5), articleLimit);
  const candidates = [];
  const seen = /* @__PURE__ */ new Set();
  for (const [index, row] of payload.data.slice(0, articleLimit).entries()) {
    const newsId = String(row?.code || "").trim();
    const listTitle = stripHtml(row?.title || "");
    const listText = stripHtml(row?.text || "");
    if (!newsId || seen.has(newsId)) continue;
    if (index >= bodyScanCount && !/station\s*head/i.test(`${listTitle}
${listText}`)) continue;
    let href;
    try {
      href = new URL(
        row?.link_url || `/s/n46/news/detail/${encodeURIComponent(newsId)}`,
        NOGIZAKA_NEWS_ORIGIN
      );
    } catch {
      continue;
    }
    if (href.origin !== NOGIZAKA_NEWS_ORIGIN || !/\/news\/detail\//i.test(href.pathname)) continue;
    seen.add(newsId);
    candidates.push({
      newsId: newsId.slice(0, 100),
      href: href.toString().slice(0, 1e3),
      listTitle: listTitle.slice(0, 500)
    });
  }
  return candidates;
}
__name(nogizakaNewsApiCandidates, "nogizakaNewsApiCandidates");
function nogizakaEventName(newsId, title) {
  if (String(newsId || "").trim() === "102280") {
    return "\u300C42ndSG \u30A2\u30F3\u30C0\u30FC\u30E9\u30A4\u30D6\u300D\u30BB\u30C3\u30C8\u30EA\u30B9\u30C8 Stationhead \u30EA\u30B9\u30CB\u30F3\u30B0\u30D1\u30FC\u30C6\u30A3\u30FC";
  }
  return String(title || "\u4E43\u6728\u574246 Stationhead").replace(/\s*開催決定[！!。]?\s*$/u, "").replace(/\s+/g, " ").trim();
}
__name(nogizakaEventName, "nogizakaEventName");
async function nogizakaMonitorState(env) {
  return env.OTHER_DB.prepare(`SELECT last_check_at,last_success_at,last_error
      FROM sh_official_news_monitor_state WHERE id=? LIMIT 1`).bind(NOGIZAKA_MONITOR_STATE_ID).first();
}
__name(nogizakaMonitorState, "nogizakaMonitorState");
async function saveMonitorState2(env, values) {
  invalidateNogizakaDueCache(env);
  const now = Date.now();
  await env.OTHER_DB.prepare(`INSERT INTO sh_official_news_monitor_state
      (id,last_check_at,last_success_at,last_error,updated_at)
      VALUES (?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        last_check_at=excluded.last_check_at,
        last_success_at=excluded.last_success_at,
        last_error=excluded.last_error,
        updated_at=excluded.updated_at`).bind(
    NOGIZAKA_MONITOR_STATE_ID,
    values.lastCheckAt ?? now,
    values.lastSuccessAt ?? null,
    values.lastError ?? null,
    now
  ).run();
}
__name(saveMonitorState2, "saveMonitorState");
async function markMissedAnnouncements2(env, cfg, now) {
  invalidateNogizakaDueCache(env);
  await env.OTHER_DB.prepare(`UPDATE ${ANNOUNCEMENTS} SET status='missed',updated_at=?
      WHERE status='scheduled' AND scheduled_at IS NOT NULL AND scheduled_at<?`).bind(now, now - cfg.lateWindowMs).run();
}
__name(markMissedAnnouncements2, "markMissedAnnouncements");
async function saveAnnouncement2(env, article, scheduledAt, detectedAt) {
  invalidateNogizakaDueCache(env);
  const rawText = String(article.text || "").slice(0, 5e4);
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
           OR ${ANNOUNCEMENTS}.status NOT IN ('scheduled','active','ended')`).bind(
      article.newsId,
      article.href,
      article.publishedDate,
      article.title,
      article.eventName,
      scheduledAt,
      detectedAt,
      detectedAt,
      "scheduled",
      rawText
    ).run();
    return 1;
  }
  const existing = await env.OTHER_DB.prepare(`SELECT
      id,news_url,published_date,title,event_name,raw_text
      FROM ${ANNOUNCEMENTS}
      WHERE news_id=? AND scheduled_at IS NULL ORDER BY id DESC LIMIT 1`).bind(article.newsId).first();
  if (existing?.id) {
    if (existing.news_url === article.href && existing.published_date === (article.publishedDate ?? null) && existing.title === article.title && existing.event_name === article.eventName && existing.raw_text === rawText) return 1;
    await env.OTHER_DB.prepare(`UPDATE ${ANNOUNCEMENTS} SET
        news_url=?,published_date=?,title=?,event_name=?,updated_at=?,raw_text=?
        WHERE id=?`).bind(
      article.href,
      article.publishedDate,
      article.title,
      article.eventName,
      detectedAt,
      rawText,
      existing.id
    ).run();
    return 1;
  }
  await env.OTHER_DB.prepare(`INSERT INTO ${ANNOUNCEMENTS}
      (news_id,news_url,published_date,title,event_name,scheduled_at,detected_at,updated_at,status,raw_text)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(
    article.newsId,
    article.href,
    article.publishedDate,
    article.title,
    article.eventName,
    null,
    detectedAt,
    detectedAt,
    "time_unknown",
    rawText
  ).run();
  return 1;
}
__name(saveAnnouncement2, "saveAnnouncement");
async function recordFailure2(env, now, error, event) {
  const state = await nogizakaMonitorState(env).catch(() => null);
  const message = String(error?.message || error).slice(0, 1e3);
  await saveMonitorState2(env, {
    lastCheckAt: now,
    lastSuccessAt: state?.last_success_at,
    lastError: message
  }).catch(() => {
  });
  console.error(JSON.stringify({ event, source: NOGIZAKA_HANDLE, error: message }));
  return { skipped: true, failed: true, reason: event };
}
__name(recordFailure2, "recordFailure");
async function nogizakaNewsDueState(env, now = Date.now()) {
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
          WHERE status='scheduled' AND scheduled_at>?) AS next_scheduled_at`).bind(
      NOGIZAKA_MONITOR_STATE_ID,
      now - cfg.lateWindowMs,
      now + cfg.earlyWindowMs,
      now + cfg.earlyWindowMs
    ).first();
    const lastCheckAt = Number(row?.last_check_at || 0);
    const state = {
      newsCheckDue: !lastCheckAt || now - lastCheckAt >= cfg.checkIntervalMs,
      stationProbeDue: Boolean(row?.due)
    };
    let validUntilMs;
    if (state.newsCheckDue || state.stationProbeDue) {
      validUntilMs = (Math.floor(now / DUE_CACHE_SLOT_MS) + 1) * DUE_CACHE_SLOT_MS;
    } else {
      const nextScheduledAt = Number(row?.next_scheduled_at || 0);
      validUntilMs = Math.min(
        now + DUE_CACHE_MAX_MS,
        lastCheckAt + cfg.checkIntervalMs,
        nextScheduledAt > 0 ? nextScheduledAt - cfg.earlyWindowMs : Number.POSITIVE_INFINITY
      );
    }
    nogizakaDueCaches.set(db, { state, validUntilMs });
    return state;
  } catch (error) {
    if (!/no such table/i.test(String(error?.message || ""))) {
      console.warn(JSON.stringify({
        event: "nogizaka_official_news_due_check_failed",
        error: String(error?.message || error).slice(0, 500)
      }));
    }
    return { newsCheckDue: true, stationProbeDue: false };
  }
}
__name(nogizakaNewsDueState, "nogizakaNewsDueState");
async function runNogizakaNewsListStage(env, cfg, now, dependencies = {}) {
  const state = await nogizakaMonitorState(env);
  if (Number(state?.last_check_at || 0) && now - Number(state.last_check_at) < cfg.checkIntervalMs) {
    return { skipped: true, failed: false, reason: "not-due", candidates: [] };
  }
  await markMissedAnnouncements2(env, cfg, now);
  try {
    const response = await (dependencies.fetch || timedFetch)(NOGIZAKA_NEWS_API_URL, {
      headers: NEWS_API_HEADERS
    }, cfg.requestTimeoutMs);
    if (!response.ok) throw new Error(`Nogizaka official news API HTTP ${response.status}`);
    const payload = await response.json();
    const candidates = nogizakaNewsApiCandidates(payload, cfg);
    return { skipped: false, failed: false, reason: null, candidates };
  } catch (error) {
    return recordFailure2(env, now, error, "nogizaka_official_news_list_failed");
  }
}
__name(runNogizakaNewsListStage, "runNogizakaNewsListStage");
async function runNogizakaNewsDetailStage(env, cfg, now, candidate, dependencies = {}) {
  try {
    const response = await (dependencies.fetch || timedFetch)(candidate.href, {
      headers: NEWS_HEADERS2,
      cf: { cacheEverything: true, cacheTtl: Math.floor(cfg.checkIntervalMs / 1e3) }
    }, cfg.requestTimeoutMs);
    if (!response.ok) {
      throw new Error(`Nogizaka official news detail ${candidate.newsId} HTTP ${response.status}`);
    }
    const html = await response.text();
    const { title, text: text5, publishedDate: date } = parseNogizakaNewsArticle(html);
    if (!/station\s*head/i.test(`${title}
${text5}`)) {
      await env.OTHER_DB.prepare(`UPDATE ${ANNOUNCEMENTS} SET status='invalid',updated_at=?
          WHERE news_id=? AND status IN ('scheduled','time_unknown','missed')
            AND first_broadcast_at IS NULL AND last_broadcast_at IS NULL`).bind(now, candidate.newsId).run();
      return { skipped: true, failed: false, reason: "not-stationhead", saved: 0 };
    }
    const year = Number(date?.slice(0, 4)) || new Date(now + 9 * 36e5).getUTCFullYear();
    const times = scheduleTimes(text5, year, date);
    const article = {
      ...candidate,
      title,
      publishedDate: date,
      eventName: nogizakaEventName(candidate.newsId, title),
      text: text5
    };
    if (!times.length) {
      await saveAnnouncement2(env, article, null, now);
      console.warn(JSON.stringify({
        event: "nogizaka_official_news_time_unknown",
        news_id: candidate.newsId,
        title
      }));
      return { skipped: false, failed: false, reason: null, saved: 1 };
    }
    for (const scheduledAt of times) {
      await saveAnnouncement2(env, article, scheduledAt, now);
      console.log(JSON.stringify({
        event: "nogizaka_official_news_announcement_saved",
        news_id: candidate.newsId,
        scheduled_at: scheduledAt,
        title
      }));
    }
    return { skipped: false, failed: false, reason: null, saved: times.length };
  } catch (error) {
    return recordFailure2(env, now, error, "nogizaka_official_news_detail_failed");
  }
}
__name(runNogizakaNewsDetailStage, "runNogizakaNewsDetailStage");
async function completeNogizakaNewsCheck(env, now) {
  await saveMonitorState2(env, { lastCheckAt: now, lastSuccessAt: now, lastError: null });
  return { skipped: false, failed: false, reason: null };
}
__name(completeNogizakaNewsCheck, "completeNogizakaNewsCheck");
function jstDateTime2(value) {
  const timestamp = Number(value);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
  return new Date(timestamp + 9 * 36e5).toISOString().slice(0, 19).replace("T", " ");
}
__name(jstDateTime2, "jstDateTime");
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
    ORDER BY a.updated_at ASC,a.id ASC LIMIT 5`).bind(NOGIZAKA_HANDLE, NOGIZAKA_HANDLE).all();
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
          refreshed_at=excluded.refreshed_at`).bind(
        NOGIZAKA_HANDLE,
        row.event_name,
        start,
        end,
        jstDateTime2(start),
        jstDateTime2(end),
        NOGIZAKA_HANDLE,
        start,
        start,
        NOGIZAKA_HANDLE,
        start,
        start,
        refreshedAt,
        row.id,
        start,
        end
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
          source_ref=excluded.source_ref,refreshed_at=excluded.refreshed_at`).bind(
        NOGIZAKA_HANDLE,
        row.event_name,
        start,
        start,
        row.id,
        start,
        end,
        refreshedAt
      )
    ]);
    materialized += 1;
  }
  return materialized;
}
__name(materializeEndedReadModels, "materializeEndedReadModels");
async function reconcileNogizakaOfficialAnnouncements(env, _runStartedAt, completedAt = Date.now()) {
  if (!env?.OTHER_DB?.prepare) return { skipped: true, read_models: 0 };
  try {
    const materialized = await materializeEndedReadModels(env, completedAt);
    return { skipped: false, read_models: materialized };
  } catch (error) {
    if (/no such table/i.test(String(error?.message || ""))) {
      return { skipped: true, read_models: 0, reason: "schema-pending" };
    }
    throw error;
  }
}
__name(reconcileNogizakaOfficialAnnouncements, "reconcileNogizakaOfficialAnnouncements");

// src/nogizaka-official-news-probe.js
init_solo_station_collector();
var probe2 = createSoloStationProbe({
  label: "Nogizaka",
  mainTable: "sh_nogizaka46smej_main",
  announcementsTable: "sh_nogizaka_official_news_announcements",
  probesTable: "sh_nogizaka_official_news_station_probes",
  authStateDefault: "nogizaka46smej",
  sessionError: "Nogizaka Stationhead worker session unavailable",
  probeEvent: "nogizaka_official_news_broadcast_probe",
  indentedSql: true
});
var NOGIZAKA_DECODE_MAIN_SQL = probe2.decodeSql;
var collectNogizakaStationMain = probe2.collect;
var decodeNogizakaStationMain = probe2.decode;
var finalizeNogizakaStationProbe = probe2.finalize;

// src/nogizaka-raw-materializer.js
init_solo_station_collector();
var materializeNogizakaRawMinute = createSoloRawMaterializer({
  label: "Nogizaka",
  sourceScope: "nogizaka46smej_solo",
  defaultHandle: "nogizaka46smej",
  collectorId: "sh-nogizaka46smej-raw",
  mainTable: "sh_nogizaka46smej_main",
  logEvent: "nogizaka_raw_materialized",
  sessionOpenError: "Nogizaka raw-derived session open returned no session ID",
  pruneRawHistory: true,
  canonicalizeQueue: "nogizaka",
  claimBiteCountChanges: true
});

// src/nogizaka-pages-read-model.js
init_sh_shared();

// src/stationhead-followers-response.js
init_shared_utils();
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
init_shared_utils();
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
async function saveMaterializedR2Response(r2, modelKey, body, status, headers2, now, cadenceSeconds, metadata = {}) {
  const key = pagesR2ResponseKey(modelKey);
  if (!key || typeof r2?.put !== "function") return null;
  if (modelKey === "followers") {
    body = JSON.stringify(sanitizeFollowersPayload(JSON.parse(body)));
    headers2 = { ...headers2, "x-followers-normalized": "1" };
  }
  const updatedAt = Number(now) || Date.now();
  const customMetadata = {
    version: "1",
    format: RAW_FORMAT,
    status: String(Number(status) || 200),
    headers_json: JSON.stringify(headers2 || {}),
    updated_at: String(updatedAt),
    cadence_seconds: String(Math.max(0, Number(cadenceSeconds) || 0))
  };
  for (const [name, value] of Object.entries(objectValue(metadata) || {})) {
    if (value != null && String(value)) customMetadata[name] = String(value);
  }
  await r2.put(key, body, {
    httpMetadata: { contentType: headers2?.["content-type"] || "application/json; charset=utf-8" },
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

// src/nogizaka-pages-read-model.js
init_shared_utils();
var NOGIZAKA_PROFILE = requireStationheadSourceProfile("nogizaka");
var NOGIZAKA_LISTENING_PARTY_MODEL_KEY = NOGIZAKA_PROFILE.modelKey;
var NOGIZAKA_LISTENING_PARTY_CADENCE_SECONDS = NOGIZAKA_PROFILE.publicationCadenceSeconds;
var NOGIZAKA_HANDLE2 = NOGIZAKA_PROFILE.channelAlias;
var HISTORY_LIMIT = 100;
var JSON_HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=15, s-maxage=60, stale-while-revalidate=120",
  "x-content-type-options": "nosniff",
  vary: "accept-encoding"
});
function jstDayBounds(now = Date.now()) {
  const day = new Date(now + 9 * 36e5).toISOString().slice(0, 10);
  const start = Date.parse(`${day}T00:00:00+09:00`);
  return { day, start, end: start + 864e5 };
}
__name(jstDayBounds, "jstDayBounds");
function jstDayKey(value, fallbackDay) {
  const timestamp = finiteNumber(value);
  if (timestamp == null) return fallbackDay.replaceAll("-", "");
  return new Date(timestamp + 9 * 36e5).toISOString().slice(0, 10).replaceAll("-", "");
}
__name(jstDayKey, "jstDayKey");
async function loadEvent(db, start, end) {
  return db.prepare(`SELECT
      id,news_url,title,event_name,scheduled_at,first_broadcast_at,last_broadcast_at,status
    FROM sh_nogizaka_official_news_announcements
    WHERE status<>'invalid' AND (
      (scheduled_at>=?1 AND scheduled_at<?2)
       OR (first_broadcast_at>=?1 AND first_broadcast_at<?2)
       OR (last_broadcast_at>=?1 AND last_broadcast_at<?2)
    )
    ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'scheduled' THEN 1 WHEN 'ended' THEN 2 ELSE 3 END,
      COALESCE(first_broadcast_at,scheduled_at,last_broadcast_at) DESC,id DESC
    LIMIT 1`).bind(start, end).first();
}
__name(loadEvent, "loadEvent");
async function loadHistory(db) {
  const result = await db.prepare(`WITH latest_sources AS (
      SELECT event_name,MAX(id) AS id
      FROM sh_nogizaka_official_news_announcements
      WHERE status<>'invalid'
      GROUP BY event_name
    )
    SELECT
      s.event_name,s.started_at,s.ended_at,s.sample_count,s.listener_avg,s.listener_min,s.listener_max,
      s.likes_max,s.distinct_tracks,s.host_handle,s.refreshed_at,
      a.news_url AS source_url,a.title AS source_title
    FROM sh_official_broadcast_summary AS s
    INNER JOIN latest_sources AS latest ON latest.event_name=s.event_name
    INNER JOIN sh_nogizaka_official_news_announcements AS a ON a.id=latest.id
    WHERE s.host_handle=?
    ORDER BY s.started_at DESC
    LIMIT ?`).bind(NOGIZAKA_HANDLE2, HISTORY_LIMIT).all();
  return Array.isArray(result?.results) ? result.results : [];
}
__name(loadHistory, "loadHistory");
async function loadSummary(db, event) {
  if (!event?.event_name) return null;
  return db.prepare(`SELECT
      event_name,started_at,ended_at,sample_count,listener_avg,listener_min,listener_max,
      likes_max,distinct_tracks,host_handle,refreshed_at
    FROM sh_official_broadcast_summary
    WHERE host_handle=? AND event_name=?
    ORDER BY started_at DESC LIMIT 1`).bind(NOGIZAKA_HANDLE2, event.event_name).first();
}
__name(loadSummary, "loadSummary");
async function loadSeries(db, event) {
  if (!event?.event_name) return null;
  return db.prepare(`SELECT
      event_name,started_at,points_json,source_ref,refreshed_at
    FROM sh_official_broadcast_series
    WHERE host_handle=? AND event_name=?
    LIMIT 1`).bind(NOGIZAKA_HANDLE2, event.event_name).first();
}
__name(loadSeries, "loadSeries");
function materializedPoints(series) {
  if (!series?.points_json) return [];
  try {
    const parsed = JSON.parse(series.points_json);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((point) => {
      const minute = finiteNumber(point?.[0]);
      const listener = finiteNumber(point?.[1]);
      const samples = Math.max(1, Math.trunc(finiteNumber(point?.[2]) ?? 1));
      return minute == null || listener == null ? null : [minute, listener, samples];
    }).filter(Boolean).sort((left, right) => left[0] - right[0]);
  } catch {
    return [];
  }
}
__name(materializedPoints, "materializedPoints");
function pointStats(points) {
  let sampleCount = 0;
  let weightedTotal = 0;
  let listenerMin = null;
  let listenerMax = null;
  for (const point of points) {
    const listener = finiteNumber(point?.[1]);
    const samples = Math.max(1, Math.trunc(finiteNumber(point?.[2]) ?? 1));
    if (listener == null) continue;
    sampleCount += samples;
    weightedTotal += listener * samples;
    listenerMin = listenerMin == null ? listener : Math.min(listenerMin, listener);
    listenerMax = listenerMax == null ? listener : Math.max(listenerMax, listener);
  }
  return {
    sampleCount,
    listenerAvg: sampleCount ? weightedTotal / sampleCount : null,
    listenerMin,
    listenerMax
  };
}
__name(pointStats, "pointStats");
function summaryRow(summary) {
  if (!summary?.event_name) return null;
  const listenerAvg = finiteNumber(summary.listener_avg);
  const distinctTracks = finiteNumber(summary.distinct_tracks);
  return {
    event_name: String(summary.event_name),
    started_at: finiteNumber(summary.started_at),
    ended_at: finiteNumber(summary.ended_at),
    sample_count: finiteNumber(summary.sample_count),
    listener_avg: listenerAvg,
    listener_min: finiteNumber(summary.listener_min),
    listener_max: finiteNumber(summary.listener_max),
    likes_max: finiteNumber(summary.likes_max),
    distinct_tracks: distinctTracks,
    estimated_streams: listenerAvg != null && distinctTracks != null ? Math.round(listenerAvg * distinctTracks) : null,
    host_handle: NOGIZAKA_HANDLE2,
    broadcast_content: formatNogizakaBroadcastContent({
      event_name: summary.event_name,
      title: summary.source_title
    }),
    source_url: summary.source_url || null,
    status: "ended"
  };
}
__name(summaryRow, "summaryRow");
function mergeRows(currentRow, history) {
  const rows = history.map(summaryRow).filter(Boolean);
  if (currentRow) {
    const index = rows.findIndex((row) => row.event_name === currentRow.event_name);
    if (index >= 0) rows[index] = { ...rows[index], ...currentRow };
    else rows.unshift(currentRow);
  }
  return rows.sort((left, right) => (finiteNumber(right.started_at) ?? 0) - (finiteNumber(left.started_at) ?? 0));
}
__name(mergeRows, "mergeRows");
function buildPayload(event, summary, readSeries, history, generatedAt, day) {
  const live = event?.status === "active";
  const points = materializedPoints(readSeries);
  const derived = pointStats(points);
  let row = null;
  if (event || summary) {
    const start = finiteNumber(readSeries?.started_at) ?? finiteNumber(summary?.started_at) ?? finiteNumber(event?.first_broadcast_at) ?? finiteNumber(event?.scheduled_at);
    const sampleCount = finiteNumber(summary?.sample_count) ?? derived.sampleCount;
    const listenerAvg = finiteNumber(summary?.listener_avg) ?? derived.listenerAvg;
    const listenerMin = finiteNumber(summary?.listener_min) ?? derived.listenerMin;
    const listenerMax = finiteNumber(summary?.listener_max) ?? derived.listenerMax;
    const distinctTracks = finiteNumber(summary?.distinct_tracks);
    const estimatedStreams = listenerAvg != null && distinctTracks != null ? Math.round(listenerAvg * distinctTracks) : null;
    const rowEvent = event || { event_name: summary?.event_name, title: summary?.source_title };
    row = {
      event_name: rowEvent.event_name || rowEvent.title || "\u4E43\u6728\u574246 \u516C\u5F0F\u30EA\u30B9\u30D1",
      started_at: start,
      ended_at: live ? null : finiteNumber(summary?.ended_at) ?? finiteNumber(event?.last_broadcast_at),
      sample_count: sampleCount,
      listener_avg: listenerAvg,
      listener_min: listenerMin,
      listener_max: listenerMax,
      likes_max: finiteNumber(summary?.likes_max),
      distinct_tracks: distinctTracks,
      estimated_streams: estimatedStreams,
      host_handle: NOGIZAKA_HANDLE2,
      broadcast_content: formatNogizakaBroadcastContent(rowEvent),
      source_url: event?.news_url || summary?.source_url || null,
      status: event?.status || "ended"
    };
  }
  const rows = mergeRows(row, history);
  const source = readSeries ? "official_broadcast_series" : summary ? "official_broadcast_summary" : "official_read_model_pending";
  const series = row ? [{
    event_name: `${jstDayKey(row.started_at, day)} ${row.broadcast_content}`,
    started_at: row.started_at,
    points,
    source
  }] : [];
  return {
    ok: true,
    handle: NOGIZAKA_HANDLE2,
    date: day,
    generated_at: generatedAt,
    collection_active: live,
    refresh_hint_ms: NOGIZAKA_LISTENING_PARTY_CADENCE_SECONDS * 1e3,
    event: event || null,
    row,
    rows,
    series
  };
}
__name(buildPayload, "buildPayload");
async function buildNogizakaListeningPartyReadModel(env, now = Date.now()) {
  const db = env?.OTHER_DB;
  if (!db?.prepare) throw new Error("OTHER_DB binding is missing");
  const generatedAt = Number(now) || Date.now();
  const { day, start, end } = jstDayBounds(generatedAt);
  const [event, history] = await Promise.all([
    loadEvent(db, start, end),
    loadHistory(db)
  ]);
  const fallbackSummary = history[0] || null;
  const focus = event || (fallbackSummary ? { event_name: fallbackSummary.event_name } : null);
  const [summary, readSeries] = await Promise.all([
    event ? loadSummary(db, event).catch(() => null) : Promise.resolve(fallbackSummary),
    focus ? loadSeries(db, focus).catch(() => null) : Promise.resolve(null)
  ]);
  return buildPayload(event, summary, readSeries, history, generatedAt, day);
}
__name(buildNogizakaListeningPartyReadModel, "buildNogizakaListeningPartyReadModel");
async function publishNogizakaListeningPartyReadModel(env, now = Date.now()) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (typeof r2?.put !== "function") throw new Error("PAGES_RESPONSE_R2 binding is missing");
  const updatedAt = Number(now) || Date.now();
  const payload = await buildNogizakaListeningPartyReadModel(env, updatedAt);
  const saved = await saveMaterializedR2Response(
    r2,
    NOGIZAKA_LISTENING_PARTY_MODEL_KEY,
    JSON.stringify(payload),
    200,
    JSON_HEADERS,
    updatedAt,
    NOGIZAKA_LISTENING_PARTY_CADENCE_SECONDS,
    { model_key: NOGIZAKA_LISTENING_PARTY_MODEL_KEY }
  );
  if (!saved?.object_key) throw new Error("Nogizaka listening-party Pages read-model key is invalid");
  return {
    published: true,
    model_key: NOGIZAKA_LISTENING_PARTY_MODEL_KEY,
    object_key: saved.object_key,
    collection_active: payload.collection_active,
    has_event: Boolean(payload.event),
    updated_at: updatedAt
  };
}
__name(publishNogizakaListeningPartyReadModel, "publishNogizakaListeningPartyReadModel");

// src/nogizaka-read-model.js
var ANNOUNCEMENTS2 = "sh_nogizaka_official_news_announcements";
var PROBES2 = "sh_nogizaka_official_news_station_probes";
function jstDateTime3(value) {
  const timestamp = Number(value);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
  return new Date(timestamp + 9 * 36e5).toISOString().slice(0, 19).replace("T", " ");
}
__name(jstDateTime3, "jstDateTime");
async function materializeActiveReadModels(env, completedAt) {
  const result = await env.OTHER_DB.prepare(`SELECT
      a.id,a.event_name,a.scheduled_at,a.first_broadcast_at,a.last_broadcast_at,a.updated_at
    FROM ${ANNOUNCEMENTS2} AS a
    LEFT JOIN sh_official_broadcast_series AS series
      ON series.host_handle=? AND series.event_name=a.event_name
    LEFT JOIN sh_official_broadcast_summary AS summary
      ON summary.host_handle=? AND summary.event_name=a.event_name
    WHERE a.status='active'
      AND COALESCE(a.first_broadcast_at,a.scheduled_at) IS NOT NULL
      AND a.last_broadcast_at IS NOT NULL
      AND (
        series.event_name IS NULL OR series.refreshed_at<a.updated_at
        OR summary.event_name IS NULL OR summary.refreshed_at<a.updated_at
        OR summary.ended_at IS NOT NULL
      )
    ORDER BY a.updated_at ASC,a.id ASC LIMIT 5`).bind(NOGIZAKA_HANDLE, NOGIZAKA_HANDLE).all();
  let materialized = 0;
  for (const row of result.results || []) {
    const start = Number(row.first_broadcast_at || row.scheduled_at || 0);
    const sampleEnd = Number(row.last_broadcast_at || 0);
    if (!Number.isFinite(start) || !Number.isFinite(sampleEnd) || start <= 0 || sampleEnd < start) continue;
    const refreshedAt = Math.max(Number(completedAt) || Date.now(), Number(row.updated_at) || 0);
    await env.OTHER_DB.batch([
      env.OTHER_DB.prepare(`INSERT INTO sh_official_broadcast_summary(
          host_handle,event_name,started_at,ended_at,started_jst,ended_jst,
          sample_count,listener_avg,listener_min,listener_max,likes_max,distinct_tracks,
          comment_count,session_id,refreshed_at)
        SELECT ?,?,?,NULL,?,NULL,
          COUNT(p.listener_count),AVG(p.listener_count),MIN(p.listener_count),MAX(p.listener_count),NULL,NULL,
          (SELECT s.comment_count FROM sh_host_broadcast_sessions AS s
            WHERE s.handle=? AND ABS(s.started_at-?)<=900000
            ORDER BY ABS(s.started_at-?),s.id DESC LIMIT 1),
          (SELECT s.id FROM sh_host_broadcast_sessions AS s
            WHERE s.handle=? AND ABS(s.started_at-?)<=900000
            ORDER BY ABS(s.started_at-?),s.id DESC LIMIT 1),
          ?
        FROM ${PROBES2} AS p
        WHERE p.announcement_id=? AND p.is_broadcasting=1
          AND p.listener_count IS NOT NULL AND p.observed_at>=? AND p.observed_at<=?
        ON CONFLICT(host_handle,event_name) DO UPDATE SET
          started_at=excluded.started_at,ended_at=NULL,
          started_jst=excluded.started_jst,ended_jst=NULL,
          sample_count=excluded.sample_count,listener_avg=excluded.listener_avg,
          listener_min=excluded.listener_min,listener_max=excluded.listener_max,
          comment_count=COALESCE(excluded.comment_count,sh_official_broadcast_summary.comment_count),
          session_id=COALESCE(excluded.session_id,sh_official_broadcast_summary.session_id),
          refreshed_at=excluded.refreshed_at`).bind(
        NOGIZAKA_HANDLE,
        row.event_name,
        start,
        jstDateTime3(start),
        NOGIZAKA_HANDLE,
        start,
        start,
        NOGIZAKA_HANDLE,
        start,
        start,
        refreshedAt,
        row.id,
        start,
        sampleEnd
      ),
      env.OTHER_DB.prepare(`INSERT INTO sh_official_broadcast_series(
          host_handle,event_name,started_at,points_json,source_ref,refreshed_at)
        VALUES (?,?,?,COALESCE((
          SELECT json_group_array(json_array(elapsed_minute,listener_count,source_samples))
          FROM (
            SELECT CAST((p.observed_at-?)/60000 AS INTEGER) AS elapsed_minute,
              ROUND(AVG(p.listener_count),1) AS listener_count,COUNT(*) AS source_samples
            FROM ${PROBES2} AS p
            WHERE p.announcement_id=? AND p.is_broadcasting=1
              AND p.listener_count IS NOT NULL AND p.observed_at>=? AND p.observed_at<=?
            GROUP BY elapsed_minute ORDER BY elapsed_minute ASC
          )
        ),'[]'),'stationhead-live:nogizaka46smej',?)
        ON CONFLICT(host_handle,event_name) DO UPDATE SET
          started_at=excluded.started_at,points_json=excluded.points_json,
          source_ref=excluded.source_ref,refreshed_at=excluded.refreshed_at`).bind(
        NOGIZAKA_HANDLE,
        row.event_name,
        start,
        start,
        row.id,
        start,
        sampleEnd,
        refreshedAt
      )
    ]);
    materialized += 1;
  }
  return materialized;
}
__name(materializeActiveReadModels, "materializeActiveReadModels");
async function reconcileNogizakaReadModels(env, runStartedAt, completedAt = Date.now()) {
  if (!env?.OTHER_DB?.prepare) return { skipped: true, read_models: 0, live_read_models: 0 };
  try {
    const liveReadModels = await materializeActiveReadModels(env, completedAt);
    const finalized = await reconcileNogizakaOfficialAnnouncements(env, runStartedAt, completedAt);
    const pagesReadModel = await publishNogizakaListeningPartyReadModel(env, completedAt);
    return {
      skipped: finalized?.skipped === true && liveReadModels === 0,
      reason: finalized?.reason ?? null,
      read_models: liveReadModels + Number(finalized?.read_models || 0),
      live_read_models: liveReadModels,
      finalized_read_models: Number(finalized?.read_models || 0),
      pages_read_model: pagesReadModel
    };
  } catch (error) {
    if (/no such table/i.test(String(error?.message || ""))) {
      return { skipped: true, read_models: 0, live_read_models: 0, reason: "schema-pending" };
    }
    throw error;
  }
}
__name(reconcileNogizakaReadModels, "reconcileNogizakaReadModels");

// src/scheduled-crons.js
var NOGIZAKA_CRON = "* * * * *";

// src/nogizaka-entry.js
init_shared_utils();
var RETRY_60_SECONDS = Object.freeze({ delaySeconds: 60 });
function scheduledTimestamp(controller) {
  const value = Number(controller?.scheduledTime);
  return Number.isFinite(value) && value >= 0 ? value : Date.now();
}
__name(scheduledTimestamp, "scheduledTimestamp");
function stageBody(stage, scheduledAt, extra = null) {
  return {
    message_type: OFFICIAL_NEWS_STAGE_MESSAGE,
    message_version: 1,
    stage,
    scheduled_at: scheduledAt,
    ...extra || {}
  };
}
__name(stageBody, "stageBody");
async function send(queue, body) {
  if (!queue?.send) throw new Error("HOST_MONITOR_QUEUE binding is missing for Nogizaka");
  await queue.send(body, JSON_QUEUE_SEND_OPTIONS);
}
__name(send, "send");
async function runNogizakaScheduled(controller, env, dependencies = {}) {
  const cron = String(controller?.cron || "");
  if (cron !== NOGIZAKA_CRON) return { skipped: true, reason: "unsupported-cron", cron };
  const scheduledAt = scheduledTimestamp(controller);
  const activeEnv = queueAttributedEnv(env, "sh-nogizaka46smej");
  const { newsCheckDue, stationProbeDue } = !dependencies.newsCheckDue && !dependencies.stationProbeDue ? await nogizakaNewsDueState(activeEnv, scheduledAt) : await (async () => {
    const [check, probe3] = await Promise.all([
      dependencies.newsCheckDue?.(activeEnv, scheduledAt),
      dependencies.stationProbeDue?.(activeEnv, scheduledAt)
    ]);
    return { newsCheckDue: Boolean(check), stationProbeDue: Boolean(probe3) };
  })();
  if (stationProbeDue) {
    await send(activeEnv.HOST_MONITOR_QUEUE, stageBody("station-auth", scheduledAt, {
      after_news_check: newsCheckDue
    }));
    return {
      dispatched: true,
      dispatched_stages: ["station-auth"],
      scheduled_at: scheduledAt,
      news_check_due: newsCheckDue,
      station_probe_due: true,
      news_check_after_collection: newsCheckDue
    };
  }
  if (newsCheckDue) {
    await send(activeEnv.HOST_MONITOR_QUEUE, stageBody("probe", scheduledAt));
    return {
      dispatched: true,
      dispatched_stages: ["probe"],
      scheduled_at: scheduledAt,
      news_check_due: true,
      station_probe_due: false,
      news_check_after_collection: false
    };
  }
  return { skipped: true, reason: "no-due-work", scheduled_at: scheduledAt };
}
__name(runNogizakaScheduled, "runNogizakaScheduled");
function stageDependencies() {
  return {
    config: nogizakaOfficialNewsConfig,
    list: runNogizakaNewsListStage,
    detail: runNogizakaNewsDetailStage,
    complete: completeNogizakaNewsCheck,
    auth: ensureSakurazakaSession,
    main: collectNogizakaStationMain,
    decode: decodeNogizakaStationMain,
    finalize: finalizeNogizakaStationProbe,
    rawMaterialize: materializeNogizakaRawMinute,
    reconcile: reconcileNogizakaReadModels
  };
}
__name(stageDependencies, "stageDependencies");
async function processMessage(message, env, dependencies = {}) {
  const body = message?.body || {};
  if (body.message_type !== OFFICIAL_NEWS_STAGE_MESSAGE || Number(body.message_version) !== 1) {
    throw new Error(`unsupported Nogizaka task: ${String(body.message_type || "unknown")}`);
  }
  const task = officialNewsStageTask(body);
  return processOfficialNewsStage(env, task, { ...stageDependencies(), ...dependencies });
}
__name(processMessage, "processMessage");
async function runNogizakaQueue(batch, env, dependencies = {}) {
  const messages = batch?.messages || [];
  const activeEnv = queueAttributedEnv(env, "sh-nogizaka46smej");
  for (const message of messages) {
    try {
      const result = await processMessage(message, activeEnv, dependencies);
      console.log(JSON.stringify({
        event: "nogizaka_task_completed",
        message_type: message?.body?.message_type || null,
        ...result
      }));
      message.ack();
    } catch (error) {
      console.error(JSON.stringify({
        event: "nogizaka_task_failed",
        message_type: message?.body?.message_type || null,
        error: String(error?.message || error).slice(0, 800)
      }));
      message.retry(RETRY_60_SECONDS);
    }
  }
}
__name(runNogizakaQueue, "runNogizakaQueue");
async function readHealthState(db, sql, bindings = []) {
  if (typeof db?.prepare !== "function") throw new Error("OTHER_DB binding is unavailable");
  let statement = db.prepare(sql);
  if (bindings.length) statement = statement.bind(...bindings);
  return statement.first();
}
__name(readHealthState, "readHealthState");
function component(result, name, degraded) {
  if (result.status === "fulfilled") return result.value || null;
  degraded.push(name);
  console.error(JSON.stringify({
    event: "nogizaka_health_component_failed",
    component: name,
    error: String(result.reason?.message || result.reason).slice(0, 500)
  }));
  return null;
}
__name(component, "component");
async function nogizakaHealth(env) {
  const handle = String(env?.SOLO_BROADCAST_HANDLE || NOGIZAKA_HANDLE).trim().toLowerCase();
  const [rawResult, derivedResult, newsResult] = await Promise.allSettled([
    readHealthState(env?.OTHER_DB, `SELECT observed_at,station_id,is_broadcasting
      FROM sh_nogizaka46smej_main ORDER BY observed_at DESC LIMIT 1`),
    readHealthState(env?.OTHER_DB, `SELECT id,status,station_id,last_observed_at
      FROM sh_host_broadcast_sessions
      WHERE source_scope='nogizaka46smej_solo' AND handle=?
      ORDER BY started_at DESC,id DESC LIMIT 1`, [handle]),
    readHealthState(env?.OTHER_DB, `SELECT last_check_at,last_success_at,last_error,updated_at
      FROM sh_official_news_monitor_state WHERE id=? LIMIT 1`, [NOGIZAKA_MONITOR_STATE_ID])
  ]);
  const degraded = [];
  const raw = component(rawResult, "raw_collection", degraded);
  const derived = component(derivedResult, "raw_materializer", degraded);
  const news = component(newsResult, "official_news", degraded);
  const ok = degraded.length === 0;
  const lastObservedAt = Number(raw?.observed_at || derived?.last_observed_at || 0) || null;
  const lastSuccessAt = Number(news?.last_success_at || lastObservedAt || 0) || null;
  const operational = stationheadOperationalHealth({
    source: "nogizaka",
    ok,
    observedAt: Number(news?.updated_at || lastObservedAt || Date.now()),
    lastRunAt: lastObservedAt,
    lastSuccessAt,
    checkpoint: {
      kind: "official-news/raw-materializer",
      at: Number(derived?.last_observed_at || lastObservedAt || 0) || null,
      status: ok ? "ok" : "degraded"
    },
    error: news?.last_error ? { code: "OFFICIAL_NEWS_ERROR", stage: "official-news", message: news.last_error, at: news.updated_at } : degraded.length ? { code: "HEALTH_COMPONENT_ERROR", stage: degraded[0], message: degraded.join(","), at: Date.now() } : null
  });
  return Response.json({
    ok,
    worker: "sh-nogizaka46smej",
    handle,
    operational,
    raw_collection: raw,
    raw_materializer: derived,
    official_news: news,
    ...degraded.length ? { degraded_components: degraded } : {}
  }, {
    status: ok ? 200 : 503,
    headers: { "cache-control": "no-store" }
  });
}
__name(nogizakaHealth, "nogizakaHealth");
var nogizaka_entry_default = {
  scheduled: runNogizakaScheduled,
  queue: runNogizakaQueue,
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return nogizakaHealth(env);
    }
    return Response.json({ ok: false, error: "not found" }, { status: 404 });
  }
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

// src/nogizaka-service-entry.js
var nogizaka_service_entry_default = {
  scheduled: nogizaka_entry_default.scheduled,
  queue: nogizaka_entry_default.queue,
  async fetch(request, env, ctx) {
    const internal = await handleInternalScheduled(
      request,
      env,
      runNogizakaScheduled,
      NOGIZAKA_CRON
    );
    if (internal) return internal;
    return nogizaka_entry_default.fetch(request, env, ctx);
  }
};
export {
  nogizaka_service_entry_default as default
};
//# sourceMappingURL=nogizaka-service-entry.js.map
