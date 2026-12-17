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
var init_sh_shared = __esm({
  "../packages/sh-shared/index.mjs"() {
    __name(finiteNumber, "finiteNumber");
    __name(positiveNumber, "positiveNumber");
    __name(cleanSpotifyTitle, "cleanSpotifyTitle");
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
function integer(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}
function positiveInteger(value, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = integer(value);
  if (parsed == null || parsed <= 0) return fallback;
  return Math.min(parsed, maximum);
}
function text(value) {
  if (value === null || value === void 0) return null;
  const parsed = String(value).trim();
  return parsed || null;
}
function enabled(value) {
  return value === true || value === 1 || /^(1|true|yes|on)$/i.test(String(value || ""));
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
function safePositiveIntegerOrNull(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
function integerOrNull(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}
function safeIntegerOrNull(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}
function booleanCode(value) {
  if (value === null || value === void 0) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return value === 0 ? 0 : 1;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return 1;
  if (["false", "0", "no", "off", ""].includes(normalized)) return 0;
  return null;
}
var DAY_MS, MINUTE_MS, EMPTY_DEPENDENCIES, JSON_QUEUE_SEND_OPTIONS, PUBLIC_HEADERS, normalizeBearer;
var init_shared_utils = __esm({
  "src/shared-utils.js"() {
    init_sh_shared();
    DAY_MS = 864e5;
    MINUTE_MS = 6e4;
    EMPTY_DEPENDENCIES = Object.freeze({});
    JSON_QUEUE_SEND_OPTIONS = Object.freeze({ contentType: "json" });
    PUBLIC_HEADERS = Object.freeze({
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
      vary: "accept-encoding"
    });
    normalizeBearer = /* @__PURE__ */ __name((value) => String(value || "").replace(/^Bearer\s+/i, "").trim(), "normalizeBearer");
    __name(jwtExpiryMs, "jwtExpiryMs");
    __name(integer, "integer");
    __name(positiveInteger, "positiveInteger");
    __name(text, "text");
    __name(enabled, "enabled");
    __name(chunks, "chunks");
    __name(objectValue, "objectValue");
    __name(enabledUnlessDisabled, "enabledUnlessDisabled");
    __name(safePositiveIntegerOrNull, "safePositiveIntegerOrNull");
    __name(integerOrNull, "integerOrNull");
    __name(safeIntegerOrNull, "safeIntegerOrNull");
    __name(booleanCode, "booleanCode");
  }
});

// src/minute-live-complete-message.js
function budgetedLiveCompleteMessage(body) {
  const jobId = integer(body?.job?.id);
  return body?.message_type === "minute-fact-derive-stage" && Number(body?.message_version) === 1 && body?.stage === "complete" && jobId != null && jobId > 0 && String(body?.job?.job_kind || "live") !== "rebuild";
}
var init_minute_live_complete_message = __esm({
  "src/minute-live-complete-message.js"() {
    init_shared_utils();
    __name(budgetedLiveCompleteMessage, "budgetedLiveCompleteMessage");
  }
});

// src/pages-query-contract.js
var PAGES_QUERY_ROUTES, PAGES_QUERY_MODEL_KEYS;
var init_pages_query_contract = __esm({
  "src/pages-query-contract.js"() {
    PAGES_QUERY_ROUTES = Object.freeze([
      "dashboard-details",
      "spotify-monthly-listeners",
      "host-history",
      "history",
      "sakurazaka46jp",
      "spotify-playcounts",
      "first-week-comparison",
      "kkbox",
      "qq-music",
      "kugou-music"
    ]);
    PAGES_QUERY_MODEL_KEYS = new Set(PAGES_QUERY_ROUTES.map((route) => `query:${route}`));
  }
});

// ../packages/sh-shared/spotify-charts.mjs
function spotifyChartModelKey(chart = "", year = "") {
  if (!chart && !year) return "spotify-charts";
  if (!SPOTIFY_CHART_SOURCES.some((item) => item.id === chart)) return null;
  if (!/^(20[1-9]\d)$/.test(String(year)) || Number(year) < 2017) return null;
  return `spotify-charts:${chart}:${year}`;
}
var SPOTIFY_JP_CHARTS, EDITORIAL_PLAYLISTS, SPOTIFY_EDITORIAL_PLAYLISTS, SPOTIFY_CHART_SOURCES, SPOTIFY_CHART_MODEL_KEYS;
var init_spotify_charts = __esm({
  "../packages/sh-shared/spotify-charts.mjs"() {
    SPOTIFY_JP_CHARTS = Object.freeze([
      ["artist", "daily"],
      ["artist", "weekly"],
      ["regional", "daily"],
      ["regional", "weekly"],
      ["album", "weekly"]
    ].map(([type, period]) => Object.freeze({
      id: `${type}-jp-${period}`,
      type,
      period,
      limit: 200,
      start: "2017-01-01"
    })));
    EDITORIAL_PLAYLISTS = [
      ["spotify-japan-rising", "37i9dQZF1DX9vYRBO9gjDe", "Spotify Japan \u6025\u4E0A\u6607\u30C1\u30E3\u30FC\u30C8"],
      ["idol-pop-japan", "37i9dQZF1DX8PLev4Ol7Ml", "\u30A2\u30A4\u30C9\u30EB\u30DD\u30C3\u30D7\uFF1A\u30B8\u30E3\u30D1\u30F3"],
      ["viral-hits", "37i9dQZF1DWZZbpkxU5t9L", "Viral Hits Japan"],
      ["tokyo-super-hits", "37i9dQZF1DXafb0IuPwJyF", "Tokyo Super Hits!"],
      ["j-pop-hits", "37i9dQZF1DXdbRLJPSmnyq", "J-Pop Hits"],
      ["teen-culture", "37i9dQZF1DX8XStIuaEA9J", "Teen Culture"],
      ["buzz-tracker", "37i9dQZF1DXdTxsEGukhp4", "Buzz Tracker #\u30D0\u30BA\u30C8\u30E9"],
      ["hot-hits-japan", "37i9dQZF1DXayDMsJG9ZBv", "Hot Hits Japan"],
      ["new-music-wednesday", "37i9dQZF1DWYBDycFJuxRt", "New Music Wednesday"],
      ["new-music-friday-japan", "37i9dQZF1DXc57cuGAMEkA", "New Music Friday Japan"],
      ["equal-japan", "37i9dQZF1DX2K2376Q0zTJ", "EQUAL Japan"],
      ["radar-early-noise", "37i9dQZF1DX4OR8pnFkwhR", "RADAR: Early Noise"],
      ["fresh-finds-japan", "37i9dQZF1DX5IW96hDMVED", "Fresh Finds Japan"],
      ["kirakira-pop-japan", "37i9dQZF1DWVlypmfyCIGr", "\u30AD\u30E9\u30AD\u30E9\u30DD\u30C3\u30D7\uFF1A\u30B8\u30E3\u30D1\u30F3"],
      ["j-rock-on", "37i9dQZF1DX6ntWKaOqGAp", "J-Rock ON!!"],
      ["k-pop-on", "37i9dQZF1DX9tPFwDMOaN1", "K-Pop ON! (\uC628)"]
    ];
    SPOTIFY_EDITORIAL_PLAYLISTS = Object.freeze(EDITORIAL_PLAYLISTS.map(([slug, playlistId, name]) => Object.freeze({
      id: slug === "viral-hits" ? "viral-hits-jp-daily" : `playlist-${slug}-daily`,
      slug,
      playlistId,
      name,
      url: `https://open.spotify.com/playlist/${playlistId}`,
      type: "playlist",
      period: "daily",
      limit: 300,
      source: "spotify-playlist-position",
      start: "2026-10-16"
    })));
    SPOTIFY_CHART_SOURCES = Object.freeze([...SPOTIFY_JP_CHARTS, ...SPOTIFY_EDITORIAL_PLAYLISTS]);
    __name(spotifyChartModelKey, "spotifyChartModelKey");
    SPOTIFY_CHART_MODEL_KEYS = Object.freeze([
      "spotify-charts",
      ...SPOTIFY_CHART_SOURCES.flatMap((chart) => Array.from({ length: 83 }, (_, i) => spotifyChartModelKey(chart.id, String(2017 + i))))
    ]);
  }
});

// ../packages/sh-shared/api-contract.mjs
function normalizedPathname(value) {
  const pathname = String(value || "/");
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}
function musicServiceModelKey(key) {
  const value = String(key || "");
  return value.startsWith("music-service:") || value.startsWith("regional-music:");
}
function apiCacheTtlSeconds(request) {
  const pathname = request?.url ? normalizedPathname(new URL(request.url).pathname) : "";
  if (pathname === "/api/history-current") return 30;
  if (pathname === "/api/history" || pathname === "/api/host-history") return 60;
  if (pathname === "/api/first-week-comparison") return 3600;
  return API_EDGE_TTL_SECONDS;
}
function materializedResponseCadenceSeconds(modelKey) {
  const key = String(modelKey || "");
  if (key === "followers" || musicServiceModelKey(key)) return 0;
  const variant = materializedVariantsByKey.get(key);
  if (variant?.event_driven === true) return 0;
  const cadenceMinutes = Number(variant?.cadence_minutes);
  if (!Number.isFinite(cadenceMinutes) || cadenceMinutes <= 0) return API_EDGE_TTL_SECONDS;
  return Math.max(API_EDGE_TTL_SECONDS, Math.trunc(cadenceMinutes * 60));
}
function materializedResponseMaximumAge(modelKey, env = {}) {
  const key = String(modelKey || "");
  if (key === "followers" || musicServiceModelKey(key)) return Number.MAX_SAFE_INTEGER;
  const variant = materializedVariantsByKey.get(key);
  if (variant?.event_driven === true || variant?.revision_driven === true) {
    return Number.MAX_SAFE_INTEGER;
  }
  const configured = Number(env.PAGES_RESPONSE_MAX_AGE_MS);
  const cadenceMs = materializedResponseCadenceSeconds(key) * 1e3;
  const graceMs = API_EDGE_TTL_SECONDS * 1e3;
  const minimum = cadenceMs + graceMs;
  const fallback = Math.max(MATERIALIZED_RESPONSE_MAX_AGE_MS, minimum);
  return Number.isFinite(configured) && configured >= minimum ? configured : fallback;
}
var MUSIC_SERVICE_API_MODELS, API_GROUPS, API_EDGE_TTL_SECONDS, MATERIALIZED_RESPONSE_MAX_AGE_MS, MATERIALIZED_API_VARIANTS, materializedVariantsByKey;
var init_api_contract = __esm({
  "../packages/sh-shared/api-contract.mjs"() {
    init_spotify_charts();
    MUSIC_SERVICE_API_MODELS = Object.freeze({
      "/api/youtube-music": "music-service:youtube_music",
      "/api/kkbox": "music-service:kkbox",
      "/api/qq-music": "music-service:qq_music",
      "/api/kugou-music": "music-service:kugou_music"
    });
    API_GROUPS = Object.freeze({
      status: Object.freeze([
        { path: "/api/health", methods: ["GET"], description: "Unified collector, minute pipeline, runtime, and Sakurazaka health" },
        { path: "/api/sakurazaka46jp-status", methods: ["GET"], description: "Latest Sakurazaka Stationhead per-minute raw collection status" },
        { path: "/api/nogizaka46smej-status", methods: ["GET"], description: "Latest Nogizaka official Stationhead per-minute collection status" }
      ]),
      dashboard: Object.freeze([
        { path: "/api/dashboard", methods: ["GET"], description: "Current state and queue optimized for first paint" },
        { path: "/api/dashboard-details", methods: ["GET"], description: "Deferred current history, chart comparison data, and completed daily summaries" },
        { path: "/api/hinata", methods: ["GET"], description: "Materialized ohisama current metrics, 24-hour chart history, and daily summaries" }
      ]),
      market: Object.freeze([
        { path: "/api/market-43bull", methods: ["GET"], description: "Legacy Nikkei and Rakuten Japan 4.3x Bull comparison data" },
        { path: "/api/market-index", methods: ["GET"], description: "Nikkei 225 hourly and daily OHLC data for the native market chart" },
        { path: "/api/market-volatility", methods: ["GET"], description: "Nikkei 225 VI, a 30-day implied-volatility index calculated from OSE Nikkei 225 option prices" },
        { path: "/api/market-open-interest", methods: ["GET"], description: "JPX Nikkei 225 option open interest aggregated by strike across the nearest three expiries" },
        { path: "/api/market-turnover", methods: ["GET"], description: "Daily Tokyo Stock Exchange Prime, Standard, and Growth market trading value in JPY trillions" }
      ]),
      history: Object.freeze([
        { path: "/api/history", methods: ["GET"], description: "Daily, weekly, monthly, ranking, and broadcast history modes" },
        { path: "/api/history-current", methods: ["GET"], description: "Current UTC daily summary from the incremental minute projection" },
        { path: "/api/track-history", methods: ["GET"], description: "Stored track history and current like ranking" },
        { path: "/api/sakurazaka46jp", methods: ["GET"], description: "Sakurazaka official broadcast listener series" },
        { path: "/api/nogizaka-listening-party", methods: ["GET"], description: "Today Nogizaka official listening-party listener series and summary" },
        { path: "/api/host-history", methods: ["GET"], description: "Sakurazaka broadcast sessions and session details" },
        { path: "/api/first-week-comparison", methods: ["GET"], description: "Title-track first-week comparison aligned to JST prerelease midnight" },
        { path: "/api/spotify-charts", methods: ["GET"], description: "Japan Spotify chart availability and year-partitioned rank history" },
        { path: "/api/spotify-playcounts", methods: ["GET"], description: "Latest finalized Spotify cumulative playcounts by Sakamichi group" },
        { path: "/api/spotify-monthly-listeners", methods: ["GET"], description: "Daily Spotify monthly-listener snapshots and SVG trend chart for tracked idols" },
        { path: "/api/spotify-playlists", methods: ["GET"], description: "Public Spotify playlist memberships discovered from open.spotify.com pages" },
        { path: "/api/amazon-music", methods: ["GET"], description: "Latest Sakurazaka Amazon Music follower and track-rank read model" },
        { path: "/api/amazon-music-playlists", methods: ["GET"], description: "Amazon Music related-playlist memberships collected from track detail pages" },
        { path: "/api/apple-music", methods: ["GET"], description: "Latest Sakurazaka Apple Music regional artist-popularity read model" },
        { path: "/api/apple-music-playlists", methods: ["GET"], description: "Public Apple Music playlist memberships discovered from music.apple.com pages" },
        { path: "/api/youtube-music", methods: ["GET"], description: "YouTube Music public artist, release, track, and playlist read model" },
        { path: "/api/kkbox", methods: ["GET"], description: "KKBOX artist and Japanese chart read model" },
        { path: "/api/qq-music", methods: ["GET"], description: "QQ Music Japan, anime, and artist-popularity read model" },
        { path: "/api/kugou-music", methods: ["GET"], description: "Kugou Music Japan and ACG chart read model" },
        { path: "/api/followers", methods: ["GET"], description: "Daily Stationhead follower history and comparison for tracked accounts" }
      ])
    });
    API_EDGE_TTL_SECONDS = 300;
    MATERIALIZED_RESPONSE_MAX_AGE_MS = 15 * 6e4;
    MATERIALIZED_API_VARIANTS = Object.freeze([
      Object.freeze({ key: "dashboard", url: "/api/dashboard?history=0", cadence_minutes: 5 }),
      Object.freeze({ key: "history:daily", url: "/api/history?mode=daily", cadence_minutes: 1440, revision_driven: true }),
      Object.freeze({ key: "history:weekly", url: "/api/history?mode=weekly", cadence_minutes: 1440, revision_driven: true }),
      Object.freeze({ key: "history:broadcasts", url: "/api/history?mode=broadcasts", cadence_minutes: 1440, revision_driven: true }),
      Object.freeze({ key: "host-history:summary", url: "/api/host-history?mode=summary", cadence_minutes: 1440, revision_driven: true }),
      Object.freeze({
        key: "spotify-playcounts",
        url: "/api/spotify-playcounts",
        cadence_minutes: 720,
        event_driven: true
      })
    ]);
    materializedVariantsByKey = new Map(MATERIALIZED_API_VARIANTS.map((variant) => [variant.key, variant]));
    __name(normalizedPathname, "normalizedPathname");
    __name(musicServiceModelKey, "musicServiceModelKey");
    __name(apiCacheTtlSeconds, "apiCacheTtlSeconds");
    __name(materializedResponseCadenceSeconds, "materializedResponseCadenceSeconds");
    __name(materializedResponseMaximumAge, "materializedResponseMaximumAge");
  }
});

// ../packages/sh-shared/stationhead-source.mjs
function normalizeStationheadSource(value) {
  const key = String(value || "").trim().toLowerCase();
  return SOURCE_ALIASES[key] || null;
}
function stationheadSourceProfile(value) {
  const source = normalizeStationheadSource(value);
  return source ? STATIONHEAD_SOURCE_PROFILES[source] : null;
}
function requireStationheadSourceProfile(value) {
  const profile = stationheadSourceProfile(value);
  if (!profile) throw new Error(`unsupported Stationhead source: ${String(value || "<empty>")}`);
  return profile;
}
var SOURCE_ALIASES, STATIONHEAD_SOURCE_PROFILES;
var init_stationhead_source = __esm({
  "../packages/sh-shared/stationhead-source.mjs"() {
    SOURCE_ALIASES = Object.freeze({
      buddies: "buddies",
      buddy46: "buddies",
      sakurazaka: "buddies",
      ohisama: "ohisama",
      hinata: "ohisama",
      hinatazaka: "ohisama",
      nogizaka: "nogizaka",
      nogizaka46smej: "nogizaka"
    });
    STATIONHEAD_SOURCE_PROFILES = Object.freeze({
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
    __name(normalizeStationheadSource, "normalizeStationheadSource");
    __name(stationheadSourceProfile, "stationheadSourceProfile");
    __name(requireStationheadSourceProfile, "requireStationheadSourceProfile");
  }
});

// ../packages/sh-shared/stationhead-read-models.mjs
function stationheadReadModelKey(sourceValue) {
  return stationheadSourceProfile(sourceValue)?.modelKey || null;
}
function stationheadFiveMinuteBucket(timestamp2) {
  const value = Number(timestamp2);
  return Number.isFinite(value) ? Math.floor(value / FIVE_MINUTES_MS) * FIVE_MINUTES_MS : null;
}
var DAY_MS2, FIVE_MINUTES_MS, STATIONHEAD_READ_MODEL_INCREMENTAL_GAP_MS, STATIONHEAD_READ_MODEL_RECOVERY_GAP_MS, STATIONHEAD_READ_MODEL_KEYS, MAX_STREAM_DELTA_GAP_MS;
var init_stationhead_read_models = __esm({
  "../packages/sh-shared/stationhead-read-models.mjs"() {
    init_stationhead_source();
    DAY_MS2 = 24 * 60 * 6e4;
    FIVE_MINUTES_MS = 5 * 6e4;
    STATIONHEAD_READ_MODEL_INCREMENTAL_GAP_MS = 11 * 6e4;
    STATIONHEAD_READ_MODEL_RECOVERY_GAP_MS = DAY_MS2;
    STATIONHEAD_READ_MODEL_KEYS = Object.freeze(Object.fromEntries(
      Object.entries(STATIONHEAD_SOURCE_PROFILES).map(([source, profile]) => [source, profile.modelKey])
    ));
    MAX_STREAM_DELTA_GAP_MS = 20 * 6e4;
    __name(stationheadReadModelKey, "stationheadReadModelKey");
    __name(stationheadFiveMinuteBucket, "stationheadFiveMinuteBucket");
  }
});

// src/pages-response-models.js
function materializedStaleMaximumAge(env, freshMaximumAge) {
  const configured = Number(env?.PAGES_RESPONSE_STALE_MAX_AGE_MS);
  const staleMaximumAge = Number.isFinite(configured) && configured >= 0 ? configured : DEFAULT_STALE_FALLBACK_MAX_AGE_MS;
  return Math.max(Number(freshMaximumAge) || 0, staleMaximumAge);
}
function responseIsStale(response, now, maximumAge) {
  const rawUpdatedAt = response?.headers?.get("x-materialized-at");
  if (rawUpdatedAt == null || rawUpdatedAt === "") return false;
  const updatedAt = Number(rawUpdatedAt);
  const age = Number(maximumAge);
  return Number.isFinite(updatedAt) && updatedAt >= 0 && Number.isFinite(age) && age >= 0 && now - updatedAt > age;
}
function staleMaterializedResponse(response) {
  if (!response) return null;
  const headers = new Headers(response.headers);
  headers.set("x-materialized-stale", "1");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
function modelMaximumAge(modelKey, env) {
  return PRODUCER_EVENT_DRIVEN_R2_MODEL_KEYS.has(modelKey) ? Number.MAX_SAFE_INTEGER : materializedResponseMaximumAge(modelKey, env);
}
var TRACK_HISTORY_MODEL_KEY, FOLLOWERS_MODEL_KEY, DEFAULT_STALE_FALLBACK_MAX_AGE_MS, PRODUCER_EVENT_DRIVEN_R2_MODEL_KEYS, PUBLIC_R2_MODEL_KEYS;
var init_pages_response_models = __esm({
  "src/pages-response-models.js"() {
    init_spotify_charts();
    init_pages_query_contract();
    init_api_contract();
    init_stationhead_read_models();
    TRACK_HISTORY_MODEL_KEY = "track-history";
    FOLLOWERS_MODEL_KEY = "followers";
    DEFAULT_STALE_FALLBACK_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1e3;
    PRODUCER_EVENT_DRIVEN_R2_MODEL_KEYS = /* @__PURE__ */ new Set([
      ...SPOTIFY_CHART_MODEL_KEYS,
      "apple-music",
      "apple-music-playlists",
      "amazon-music",
      "amazon-music-playlists",
      "spotify-playlists",
      "nogizaka-listening-party",
      "regional-music",
      FOLLOWERS_MODEL_KEY,
      "leaderboard"
    ]);
    PUBLIC_R2_MODEL_KEYS = /* @__PURE__ */ new Set([
      ...PAGES_QUERY_MODEL_KEYS,
      ...MATERIALIZED_API_VARIANTS.map(({ key }) => key),
      ...PRODUCER_EVENT_DRIVEN_R2_MODEL_KEYS,
      ...Object.values(MUSIC_SERVICE_API_MODELS),
      ...Object.values(STATIONHEAD_READ_MODEL_KEYS),
      TRACK_HISTORY_MODEL_KEY
    ]);
    __name(materializedStaleMaximumAge, "materializedStaleMaximumAge");
    __name(responseIsStale, "responseIsStale");
    __name(staleMaterializedResponse, "staleMaterializedResponse");
    __name(modelMaximumAge, "modelMaximumAge");
  }
});

// src/sh-traffic-guard.js
function trim(map) {
  while (map.size > MAX_ENTRIES) map.delete(map.keys().next().value);
}
function methodOf(input, init) {
  return String(init?.method || input?.method || "GET").toUpperCase();
}
function bodyOf(input, init) {
  if (init?.body == null) return input instanceof Request ? null : "";
  return typeof init.body === "string" ? init.body.trim() : null;
}
function headersOf(input, init) {
  return new Headers(init?.headers || input?.headers || void 0);
}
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
function localResponse(status, reason, retryAfter = 0) {
  const headers = { "cache-control": "no-store", "x-sh-traffic-guard": reason };
  if (retryAfter > 0) headers["retry-after"] = String(Math.max(1, Math.ceil(retryAfter / 1e3)));
  return new Response("", { status, headers });
}
function signalWithTimeout(signal) {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  if (!signal) return timeout;
  return typeof AbortSignal.any === "function" ? AbortSignal.any([signal, timeout]) : signal;
}
function retryable(status) {
  const code = Number(status);
  return code === 408 || code === 425 || code === 429 || code >= 500;
}
function nullBodyStatus(status) {
  const code = Number(status);
  return code === 101 || code === 204 || code === 205 || code === 304;
}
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
  const headers = new Headers(response.headers);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-sh-broadcast-state", "idle");
  return new Response("{}", { status: 200, headers });
}
async function responseSnapshot(response) {
  const status = Number(response?.status || 0);
  return {
    status,
    statusText: String(response?.statusText || ""),
    headers: [...new Headers(response?.headers || void 0).entries()],
    body: nullBodyStatus(status) ? null : await response.arrayBuffer()
  };
}
function responseFromSnapshot(snapshot) {
  return new Response(snapshot.body == null ? null : snapshot.body.slice(0), {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers: snapshot.headers
  });
}
function requestBudget(rule) {
  if (rule.budget === "auth") return MAX_AUTH_REQUESTS_PER_MINUTE;
  if (rule.budget === "station") return MAX_STATION_REQUESTS_PER_MINUTE;
  return MAX_REQUESTS_PER_MINUTE;
}
function budgetReason(rule) {
  if (rule.budget === "auth") return "auth-minute-budget-exhausted";
  if (rule.budget === "station") return "station-minute-budget-exhausted";
  return "minute-budget-exhausted";
}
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
    const headers = headersOf(input, init);
    if (rule.budget === "auth") {
      headers.set("referer", AUTH_PAGE_URL);
      headers.set("origin", "https://www.stationhead.com");
    }
    const key = [
      method,
      url.toString(),
      body || "",
      headers.get("sth-device-uid") || "",
      headers.get("authorization") || ""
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
      headers,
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
var ORIGIN, AUTH_PAGE_URL, OFFICIAL_IDLE_PATH, MAX_REQUESTS_PER_MINUTE, MAX_STATION_REQUESTS_PER_MINUTE, MAX_AUTH_REQUESTS_PER_MINUTE, MAX_CHAT_ITEMS, REQUEST_TIMEOUT_MS, FAILURE_BACKOFF_MS, MAX_ENTRIES;
var init_sh_traffic_guard = __esm({
  "src/sh-traffic-guard.js"() {
    ORIGIN = "https://production1.stationhead.com";
    AUTH_PAGE_URL = "https://www.stationhead.com/c/ilys";
    OFFICIAL_IDLE_PATH = "/station/handle/sakurazaka46jp/guest";
    MAX_REQUESTS_PER_MINUTE = 10;
    MAX_STATION_REQUESTS_PER_MINUTE = 2;
    MAX_AUTH_REQUESTS_PER_MINUTE = 2;
    MAX_CHAT_ITEMS = 50;
    REQUEST_TIMEOUT_MS = 8e3;
    FAILURE_BACKOFF_MS = 6e4;
    MAX_ENTRIES = 64;
    __name(trim, "trim");
    __name(methodOf, "methodOf");
    __name(bodyOf, "bodyOf");
    __name(headersOf, "headersOf");
    __name(policy, "policy");
    __name(localResponse, "localResponse");
    __name(signalWithTimeout, "signalWithTimeout");
    __name(retryable, "retryable");
    __name(nullBodyStatus, "nullBodyStatus");
    __name(normalizeIdleGuestResponse, "normalizeIdleGuestResponse");
    __name(responseSnapshot, "responseSnapshot");
    __name(responseFromSnapshot, "responseFromSnapshot");
    __name(requestBudget, "requestBudget");
    __name(budgetReason, "budgetReason");
    __name(createShTrafficGuard, "createShTrafficGuard");
  }
});

// src/fetch-guard.js
var fetch_guard_exports = {};
__export(fetch_guard_exports, {
  createOptionalFetchGuard: () => createOptionalFetchGuard
});
function requestUrl(input) {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input?.url || "";
}
function requestMethod(input, init) {
  return String(init?.method || input?.method || "GET").toUpperCase();
}
function requestHeaders(input, init) {
  return new Headers(init?.headers || input?.headers || void 0);
}
function blockedResponse(hostname) {
  return new Response("", {
    status: 410,
    headers: {
      "cache-control": "no-store",
      "x-sh-fetch-guard": `blocked:${hostname}`
    }
  });
}
function failureResponse(hostname) {
  return new Response("", {
    status: 503,
    headers: {
      "retry-after": String(Math.ceil(OPTIONAL_FAILURE_BACKOFF_MS / 1e3)),
      "x-sh-fetch-guard": `backoff:${hostname}`
    }
  });
}
function trimMap(map) {
  while (map.size > MAX_TRACKED_REQUESTS) map.delete(map.keys().next().value);
}
function combinedSignal(original, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!original) return timeout;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([original, timeout]);
  return original;
}
function nullBodyStatus2(status) {
  const code = Number(status);
  return code === 101 || code === 204 || code === 205 || code === 304;
}
async function responseSnapshot2(response, method = "GET") {
  const status = Number(response.status || 0);
  return {
    status,
    statusText: response.statusText,
    headers: [...response.headers.entries()],
    body: method === "HEAD" || nullBodyStatus2(status) ? null : await response.arrayBuffer()
  };
}
function responseFromSnapshot2(snapshot) {
  return new Response(snapshot.body == null ? null : snapshot.body.slice(0), {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers: snapshot.headers
  });
}
function resendResponseFromSnapshot(snapshot, cacheStatus) {
  const headers = new Headers(snapshot.headers);
  headers.set("x-sh-resend-cache", cacheStatus);
  return new Response(snapshot.body == null ? null : snapshot.body.slice(0), {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers
  });
}
function responseOk(snapshot) {
  return snapshot.status >= 200 && snapshot.status < 300;
}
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
var BLOCKED_HOSTS, OPTIONAL_HOSTS, RESEND_HOST, RESEND_SUCCESS_TTL_MS, OPTIONAL_TIMEOUT_MS, OPTIONAL_FAILURE_BACKOFF_MS, MAX_TRACKED_REQUESTS, INSTALL_MARK;
var init_fetch_guard = __esm({
  "src/fetch-guard.js"() {
    init_sh_traffic_guard();
    BLOCKED_HOSTS = /* @__PURE__ */ new Set([
      "itunes.apple.com"
    ]);
    OPTIONAL_HOSTS = /* @__PURE__ */ new Set([
      "open.spotify.com"
    ]);
    RESEND_HOST = "api.resend.com";
    RESEND_SUCCESS_TTL_MS = 60 * 6e4;
    OPTIONAL_TIMEOUT_MS = 5e3;
    OPTIONAL_FAILURE_BACKOFF_MS = 5 * 6e4;
    MAX_TRACKED_REQUESTS = 64;
    INSTALL_MARK = /* @__PURE__ */ Symbol.for("sh-monitor.optional-fetch-guard");
    __name(requestUrl, "requestUrl");
    __name(requestMethod, "requestMethod");
    __name(requestHeaders, "requestHeaders");
    __name(blockedResponse, "blockedResponse");
    __name(failureResponse, "failureResponse");
    __name(trimMap, "trimMap");
    __name(combinedSignal, "combinedSignal");
    __name(nullBodyStatus2, "nullBodyStatus");
    __name(responseSnapshot2, "responseSnapshot");
    __name(responseFromSnapshot2, "responseFromSnapshot");
    __name(resendResponseFromSnapshot, "resendResponseFromSnapshot");
    __name(responseOk, "responseOk");
    __name(createOptionalFetchGuard, "createOptionalFetchGuard");
    if (typeof globalThis.fetch === "function" && !globalThis.fetch[INSTALL_MARK]) {
      const optionalGuard = createOptionalFetchGuard(globalThis.fetch.bind(globalThis));
      const shGuard = createShTrafficGuard(optionalGuard);
      Object.defineProperty(shGuard, INSTALL_MARK, { value: true });
      globalThis.fetch = shGuard;
    }
  }
});

// ../packages/sh-shared/environment-view.mjs
function environmentView(env, overrides = {}) {
  if (!env || typeof env !== "object" && typeof env !== "function") return env;
  const entries = Object.entries(overrides).filter(([name, value]) => name && value !== void 0);
  if (!entries.length) return env;
  const view = Object.create(env);
  for (const [name, value] of entries) {
    Object.defineProperty(view, name, {
      value,
      enumerable: true,
      configurable: true,
      writable: false
    });
  }
  return view;
}
var init_environment_view = __esm({
  "../packages/sh-shared/environment-view.mjs"() {
    __name(environmentView, "environmentView");
  }
});

// src/minute-d1-write-throttle.js
var minute_d1_write_throttle_exports = {};
__export(minute_d1_write_throttle_exports, {
  resetMinuteD1WriteRewriteCacheForTests: () => resetMinuteD1WriteRewriteCacheForTests,
  rewriteHistoricalSessionSeekSql: () => rewriteHistoricalSessionSeekSql,
  rewriteMinuteD1WriteSql: () => rewriteMinuteD1WriteSql,
  withMinuteD1WriteThrottling: () => withMinuteD1WriteThrottling
});
function compact(value) {
  return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
}
function throttleAliasUpsert(sql, table) {
  const text5 = String(sql || "");
  const normalized = compact(text5);
  if (!normalized.startsWith(`insert into ${table}(`) || !normalized.includes("on conflict(alias_type,alias_value) do update set") || !normalized.includes(`last_seen_at=max(${table}.last_seen_at,excluded.last_seen_at)`) || normalized.includes("excluded.last_seen_at-coalesce")) {
    return text5;
  }
  return `${text5}
      WHERE excluded.last_seen_at-COALESCE(${table}.last_seen_at,0)>=${CHECKPOINT_MS}`;
}
function rewriteHistoricalSessionSeekSql(value) {
  const original = String(value || "");
  const normalized = compact(original);
  if (!normalized.startsWith("select id from sh_broadcast_sessions where channel_id=? and broadcast_start_time=?") || !normalized.includes("order by abs(first_observed_at-?) asc,id asc limit 1")) {
    return original;
  }
  return HISTORICAL_SESSION_SEEK;
}
function rewriteMinuteD1WriteSql(value) {
  const original = String(value || "");
  const cached = rewriteCache.get(original);
  if (cached !== void 0) return cached;
  let rewritten = original;
  if (compact(original).startsWith("insert into sh_track_aliases(")) {
    rewritten = throttleAliasUpsert(original, "sh_track_aliases");
  } else if (compact(original).startsWith("insert into sh_host_aliases(")) {
    rewritten = throttleAliasUpsert(original, "sh_host_aliases");
  }
  if (rewriteCache.size >= REWRITE_CACHE_LIMIT) {
    const oldest = rewriteCache.keys().next().value;
    if (oldest !== void 0) rewriteCache.delete(oldest);
  }
  rewriteCache.set(original, rewritten);
  return rewritten;
}
function rewriteMinuteD1Sql(value) {
  const writeOptimized = rewriteMinuteD1WriteSql(value);
  return writeOptimized === String(value || "") ? rewriteHistoricalSessionSeekSql(value) : writeOptimized;
}
function statementKind(sql) {
  const normalized = compact(sql);
  if (normalized.startsWith("select id,status,effective_at,item_count,materialized_item_count,") && normalized.includes("from sh_queue_revisions") && normalized.includes("status in ('complete','pending')")) {
    return "revision-source";
  }
  if (normalized === "select count(*) as item_count from sh_queue_revision_items where revision_id=?") {
    return "revision-count";
  }
  if (normalized.startsWith("insert into sh_queue_revision_items(")) return "revision-item-write";
  return null;
}
function progressCacheFor(db) {
  let cache2 = revisionProgressCaches.get(db);
  if (!cache2) {
    cache2 = /* @__PURE__ */ new Map();
    revisionProgressCaches.set(db, cache2);
  }
  return cache2;
}
function rememberCompleteRevision(cache2, row) {
  const revisionId = Number(row?.id);
  const rawCount = row?.materialized_item_count;
  const count = rawCount == null ? Number.NaN : Number(rawCount);
  const complete = row?.status === "complete" && Number(row?.coverage_complete) === 1;
  if (!Number.isFinite(revisionId)) return;
  if (!complete || !Number.isFinite(count) || count < 0) {
    cache2.delete(revisionId);
    return;
  }
  if (cache2.size >= REVISION_PROGRESS_CACHE_LIMIT && !cache2.has(revisionId)) {
    const oldest = cache2.keys().next().value;
    if (oldest !== void 0) cache2.delete(oldest);
  }
  cache2.set(revisionId, Math.trunc(count));
}
function invalidateRevision(cache2, meta) {
  const revisionId = Number(meta?.binds?.[0]);
  if (Number.isFinite(revisionId)) cache2.delete(revisionId);
}
function wrapStatement(statement, meta, cache2) {
  return new Proxy(statement, {
    get(target, property) {
      if (property === ORIGINAL_D1_STATEMENT) return target;
      if (property === STATEMENT_META) return meta;
      if (property === "bind") {
        return (...args) => wrapStatement(target.bind(...args), { ...meta, binds: args }, cache2);
      }
      if (property === "first") {
        return async (...args) => {
          if (meta.kind === "revision-count") {
            const revisionId = Number(meta.binds?.[0]);
            if (Number.isFinite(revisionId) && cache2.has(revisionId)) {
              return { item_count: cache2.get(revisionId), cached_revision_progress: true };
            }
          }
          const result = await target.first(...args);
          if (meta.kind === "revision-source") rememberCompleteRevision(cache2, result);
          return result;
        };
      }
      if (property === "run") {
        return async (...args) => {
          const result = await target.run(...args);
          if (meta.kind === "revision-item-write" && result?.success !== false) invalidateRevision(cache2, meta);
          return result;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
function wrapDatabase(db) {
  const cached = wrappedDatabases.get(db);
  if (cached) return cached;
  const progressCache = progressCacheFor(db);
  const wrapped = new Proxy(db, {
    get(target, property) {
      if (property === "prepare") {
        return (sql) => {
          const original = String(sql || "");
          const rewritten = rewriteMinuteD1Sql(original);
          const kind = statementKind(rewritten);
          const statement = target.prepare(rewritten);
          return rewritten === original && kind === null ? statement : wrapStatement(statement, { kind, binds: [] }, progressCache);
        };
      }
      if (property === "batch") {
        return async (statements) => {
          const list = statements || [];
          const results = await target.batch(
            list.map((statement) => statement?.[ORIGINAL_D1_STATEMENT] || statement)
          );
          for (let index = 0; index < list.length; index += 1) {
            const meta = list[index]?.[STATEMENT_META];
            if (meta?.kind === "revision-item-write" && results?.[index]?.success !== false) {
              invalidateRevision(progressCache, meta);
            }
          }
          return results;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
  wrappedDatabases.set(db, wrapped);
  return wrapped;
}
function withMinuteD1WriteThrottling(env) {
  if (!env?.MINUTE_DB) return env;
  return environmentView(env, { MINUTE_DB: wrapDatabase(env.MINUTE_DB) });
}
function resetMinuteD1WriteRewriteCacheForTests(db) {
  rewriteCache.clear();
  if (db) {
    wrappedDatabases.delete(db);
    revisionProgressCaches.delete(db);
  }
}
var ORIGINAL_D1_STATEMENT, STATEMENT_META, REWRITE_CACHE_LIMIT, REVISION_PROGRESS_CACHE_LIMIT, CHECKPOINT_MS, rewriteCache, wrappedDatabases, revisionProgressCaches, HISTORICAL_SESSION_SEEK;
var init_minute_d1_write_throttle = __esm({
  "src/minute-d1-write-throttle.js"() {
    init_environment_view();
    ORIGINAL_D1_STATEMENT = /* @__PURE__ */ Symbol("minute-original-d1-statement");
    STATEMENT_META = /* @__PURE__ */ Symbol("minute-d1-statement-meta");
    REWRITE_CACHE_LIMIT = 24;
    REVISION_PROGRESS_CACHE_LIMIT = 64;
    CHECKPOINT_MS = 20 * 6e4;
    rewriteCache = /* @__PURE__ */ new Map();
    wrappedDatabases = /* @__PURE__ */ new WeakMap();
    revisionProgressCaches = /* @__PURE__ */ new WeakMap();
    HISTORICAL_SESSION_SEEK = `WITH before_match AS (
      SELECT id,first_observed_at FROM sh_broadcast_sessions
      WHERE channel_id=?1 AND broadcast_start_time=?2 AND first_observed_at<=?3
      ORDER BY first_observed_at DESC,id ASC LIMIT 1
    ), after_match AS (
      SELECT id,first_observed_at FROM sh_broadcast_sessions
      WHERE channel_id=?1 AND broadcast_start_time=?2 AND first_observed_at>?3
      ORDER BY first_observed_at ASC,id ASC LIMIT 1
    ), candidates AS (
      SELECT id,first_observed_at FROM before_match
      UNION ALL
      SELECT id,first_observed_at FROM after_match
    )
    SELECT id FROM candidates
    ORDER BY ABS(first_observed_at-?3) ASC,id ASC LIMIT 1`;
    __name(compact, "compact");
    __name(throttleAliasUpsert, "throttleAliasUpsert");
    __name(rewriteHistoricalSessionSeekSql, "rewriteHistoricalSessionSeekSql");
    __name(rewriteMinuteD1WriteSql, "rewriteMinuteD1WriteSql");
    __name(rewriteMinuteD1Sql, "rewriteMinuteD1Sql");
    __name(statementKind, "statementKind");
    __name(progressCacheFor, "progressCacheFor");
    __name(rememberCompleteRevision, "rememberCompleteRevision");
    __name(invalidateRevision, "invalidateRevision");
    __name(wrapStatement, "wrapStatement");
    __name(wrapDatabase, "wrapDatabase");
    __name(withMinuteD1WriteThrottling, "withMinuteD1WriteThrottling");
    __name(resetMinuteD1WriteRewriteCacheForTests, "resetMinuteD1WriteRewriteCacheForTests");
  }
});

// src/minute-facts-normalize.js
function reportedStreamCount(value) {
  const parsed = integerOrNull(value);
  return parsed != null && parsed >= 0 ? parsed : null;
}
function minuteBucket(timestamp2) {
  return Math.floor(Number(timestamp2) / MINUTE_MS) * MINUTE_MS;
}
function timestampMs(value) {
  const parsed = finiteNumber(value);
  if (parsed == null) return null;
  return Math.abs(parsed) < 1e11 ? Math.trunc(parsed * 1e3) : Math.trunc(parsed);
}
function normalizedHandle(value) {
  return text(value)?.toLowerCase() || null;
}
function normalizedIsrc(value) {
  return text(value)?.toUpperCase() || null;
}
function uniqueAliases(aliases) {
  const seen = /* @__PURE__ */ new Set();
  return aliases.filter((alias) => {
    if (!alias?.type || !alias?.value) return false;
    const key = `${alias.type}:${alias.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
async function sha256(value) {
  const input = new TextEncoder().encode(value);
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", input);
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  let hash = 2166136261;
  for (const byte of input) hash = Math.imul(hash ^ byte, 16777619);
  return `fnv1a:${(hash >>> 0).toString(16).padStart(8, "0")}`;
}
function queueStructurePayload(queue) {
  return {
    queue_id: integerOrNull(queue?.queue_id),
    start_time: timestampMs(queue?.start_time),
    tracks: (Array.isArray(queue?.tracks) ? queue.tracks : []).map((track, fallbackPosition) => ({
      position: integerOrNull(track?.position) ?? fallbackPosition,
      queue_track_id: integerOrNull(track?.queue_track_id),
      stationhead_track_id: integerOrNull(track?.stationhead_track_id),
      isrc: normalizedIsrc(track?.isrc),
      spotify_id: text(track?.spotify_id),
      deezer_id: text(track?.deezer_id),
      duration_ms: integerOrNull(track?.duration_ms)
    })).sort((left, right) => left.position - right.position)
  };
}
async function queueStructuralHash(queue, payload = null) {
  return sha256(JSON.stringify(payload ?? queueStructurePayload(queue)));
}
async function batchRun(db, statements, chunkSize = 35) {
  for (let index = 0; index < statements.length; index += chunkSize) {
    await db.batch(statements.slice(index, index + chunkSize));
  }
}
function scheduleQueueTracks(tracks) {
  let offset = 0;
  let scheduleValid = true;
  return tracks.map((track) => {
    const duration = integerOrNull(track.duration_ms);
    const validItem = scheduleValid && duration != null && duration > 0;
    const scheduled = { ...track, playbackOffset: scheduleValid ? offset : null, scheduleValid: validItem };
    if (validItem) offset += duration;
    else scheduleValid = false;
    return scheduled;
  });
}
function queueRevisionItemStatement(db, revisionId, track, biteCount, { updateBite = false } = {}) {
  const revisionExpression = revisionId && typeof revisionId === "object" ? revisionId.sql : "?";
  const revisionBindings = revisionId && typeof revisionId === "object" ? revisionId.bindings : [revisionId];
  return db.prepare(`INSERT INTO sh_queue_revision_items(
      revision_id,position,track_id,queue_track_id,stationhead_track_id,isrc,spotify_id,
      deezer_id,duration_ms,playback_offset_ms,schedule_valid,bite_count
    ) VALUES(${revisionExpression},?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(revision_id,position) DO UPDATE SET
      track_id=excluded.track_id,queue_track_id=excluded.queue_track_id,
      stationhead_track_id=excluded.stationhead_track_id,isrc=excluded.isrc,
      spotify_id=excluded.spotify_id,deezer_id=excluded.deezer_id,
      duration_ms=excluded.duration_ms,playback_offset_ms=excluded.playback_offset_ms,
      schedule_valid=excluded.schedule_valid${updateBite ? ",bite_count=excluded.bite_count" : ""}
    WHERE track_id IS NOT excluded.track_id
      OR queue_track_id IS NOT excluded.queue_track_id
      OR stationhead_track_id IS NOT excluded.stationhead_track_id
      OR isrc IS NOT excluded.isrc
      OR spotify_id IS NOT excluded.spotify_id
      OR deezer_id IS NOT excluded.deezer_id
      OR duration_ms IS NOT excluded.duration_ms
      OR playback_offset_ms IS NOT excluded.playback_offset_ms
      OR schedule_valid IS NOT excluded.schedule_valid${updateBite ? "\n      OR bite_count IS NOT excluded.bite_count" : ""}`).bind(
    ...revisionBindings,
    track.position,
    track.trackId,
    track.queue_track_id,
    track.stationhead_track_id,
    track.isrc,
    track.spotify_id,
    track.deezer_id,
    track.duration_ms,
    track.playbackOffset,
    track.scheduleValid ? 1 : 0,
    biteCount
  );
}
function findScheduledPosition(items, elapsedMs) {
  const match = (items || []).find((item) => Number(item.schedule_valid) === 1 && elapsedMs >= Number(item.playback_offset_ms) && elapsedMs < Number(item.playback_offset_ms) + Number(item.duration_ms));
  return match?.position == null ? null : Number(match.position);
}
function qualityScore(flags) {
  let score = 1;
  if (flags & FACT_QUALITY_FLAGS.QUEUE_MISSING) score -= 0.2;
  if (flags & FACT_QUALITY_FLAGS.TRACK_UNKNOWN) score -= 0.3;
  if (flags & FACT_QUALITY_FLAGS.COMMENTS_DEGRADED) score -= 0.1;
  if (flags & FACT_QUALITY_FLAGS.STREAM_REJECTED) score -= 0.1;
  if (flags & FACT_QUALITY_FLAGS.DELAYED_PAYLOAD) score -= 0.1;
  return Math.max(0, Number(score.toFixed(2)));
}
function scoreCode(value, fallback = null) {
  const parsed = finiteNumber(value);
  if (parsed == null) return fallback;
  return Math.max(0, Math.min(100, Math.round(parsed * 100)));
}
function minuteFactCollectorCode(value) {
  return MINUTE_FACT_COLLECTOR_CODES[text(value)] ?? 0;
}
async function ensureMinuteFactCollectorCode(db, value) {
  const collectorId = text(value) || "cloudflare-worker";
  const knownCode = minuteFactCollectorCode(collectorId);
  if (knownCode) return knownCode;
  await db.prepare(`INSERT OR IGNORE INTO sh_minute_fact_collectors(collector_id)
    VALUES(?)`).bind(collectorId).run();
  const row = await db.prepare(`SELECT collector_code FROM sh_minute_fact_collectors
    WHERE collector_id=? LIMIT 1`).bind(collectorId).first();
  return integerOrNull(row?.collector_code) || 0;
}
function contextPresent(fact) {
  return fact.queue_revision_id != null || Number(fact.queue_available || 0) !== 0 || fact.queue_position != null || fact.broadcast_session_id == null;
}
function compactScoreCode(fact) {
  return integerOrNull(fact.quality_score_code) ?? scoreCode(fact.quality_score, 100);
}
function minuteFactContextDeleteStatement(db, fact) {
  return db.prepare(`DELETE FROM sh_minute_fact_context_v2
    WHERE fact_id=(
      SELECT f.id FROM sh_minute_facts f
      WHERE f.channel_id=? AND f.minute_at=?
        AND (${WINNER_CONDITION})
    )
    AND ?=0`).bind(
    fact.channel_id,
    fact.minute_at,
    fact.source_priority,
    fact.source_priority,
    compactScoreCode(fact),
    fact.source_priority,
    compactScoreCode(fact),
    fact.observed_at,
    contextPresent(fact) ? 1 : 0
  );
}
var FACT_QUALITY_FLAGS, MINUTE_FACT_COLLECTOR_CODES, WINNER_CONDITION;
var init_minute_facts_normalize = __esm({
  "src/minute-facts-normalize.js"() {
    init_shared_utils();
    __name(reportedStreamCount, "reportedStreamCount");
    __name(minuteBucket, "minuteBucket");
    __name(timestampMs, "timestampMs");
    __name(normalizedHandle, "normalizedHandle");
    __name(normalizedIsrc, "normalizedIsrc");
    __name(uniqueAliases, "uniqueAliases");
    __name(sha256, "sha256");
    __name(queueStructurePayload, "queueStructurePayload");
    __name(queueStructuralHash, "queueStructuralHash");
    __name(batchRun, "batchRun");
    __name(scheduleQueueTracks, "scheduleQueueTracks");
    __name(queueRevisionItemStatement, "queueRevisionItemStatement");
    __name(findScheduledPosition, "findScheduledPosition");
    FACT_QUALITY_FLAGS = Object.freeze({
      QUEUE_MISSING: 2,
      TRACK_UNKNOWN: 8,
      TRACK_INFERRED: 16,
      COMMENTS_DEGRADED: 32,
      STREAM_REJECTED: 64,
      DELAYED_PAYLOAD: 128,
      OFFLINE: 256,
      PAUSED: 512,
      LEGACY_QUALITY_REDUCED: 1024
    });
    __name(qualityScore, "qualityScore");
    __name(scoreCode, "scoreCode");
    MINUTE_FACT_COLLECTOR_CODES = Object.freeze({
      "cloudflare-worker": 1,
      "cloudflare-worker:rebuild": 2,
      "legacy-migration": 3
    });
    __name(minuteFactCollectorCode, "minuteFactCollectorCode");
    __name(ensureMinuteFactCollectorCode, "ensureMinuteFactCollectorCode");
    WINNER_CONDITION = `
  ? > f.source_priority
  OR (? = f.source_priority AND ? > f.quality_score_code)
  OR (? = f.source_priority AND ? = f.quality_score_code AND ? >= f.observed_at)`;
    __name(contextPresent, "contextPresent");
    __name(compactScoreCode, "compactScoreCode");
    __name(minuteFactContextDeleteStatement, "minuteFactContextDeleteStatement");
  }
});

// src/minute-facts-queue-cache.js
function sameInteger(value, expected) {
  return value === expected || integerOrNull(value) === expected;
}
function sameTimestamp(value, expected) {
  return value === expected || timestampMs(value) === expected;
}
function sameText(value, expected) {
  return value === expected || text(value) === expected;
}
function sameIsrc(value, expected) {
  return value === expected || normalizedIsrc(value) === expected;
}
function queueMatchesPayload(queue, payload) {
  if (!sameInteger(queue?.queue_id, payload.queue_id) || !sameTimestamp(queue?.start_time, payload.start_time)) {
    return false;
  }
  const tracks = Array.isArray(queue?.tracks) ? queue.tracks : [];
  if (tracks.length !== payload.tracks.length) return false;
  for (let index = 0; index < tracks.length; index += 1) {
    const track = tracks[index];
    const expected = payload.tracks[index];
    const position = integerOrNull(track?.position) ?? index;
    if (position !== expected.position || !sameInteger(track?.queue_track_id, expected.queue_track_id) || !sameInteger(track?.stationhead_track_id, expected.stationhead_track_id) || !sameIsrc(track?.isrc, expected.isrc) || !sameText(track?.spotify_id, expected.spotify_id) || !sameText(track?.deezer_id, expected.deezer_id) || !sameInteger(track?.duration_ms, expected.duration_ms)) {
      return false;
    }
  }
  return true;
}
function cacheKey(queue) {
  return `${integerOrNull(queue?.queue_id) ?? "null"}:${timestampMs(queue?.start_time) ?? "null"}`;
}
function remember(key, entry) {
  if (!queueStructureCache.has(key) && queueStructureCache.size >= QUEUE_STRUCTURE_CACHE_LIMIT) {
    const oldest = queueStructureCache.keys().next().value;
    if (oldest !== void 0) queueStructureCache.delete(oldest);
  }
  queueStructureCache.delete(key);
  queueStructureCache.set(key, entry);
  payloadEntries.set(entry.payload, entry);
}
function queueStructurePayload2(queue) {
  const key = cacheKey(queue);
  const cached = queueStructureCache.get(key);
  if (cached && queueMatchesPayload(queue, cached.payload)) {
    queueStructureCache.delete(key);
    queueStructureCache.set(key, cached);
    return cached.payload;
  }
  const payload = queueStructurePayload(queue);
  remember(key, { payload, hash: null });
  return payload;
}
async function queueStructuralHash2(queue, payload = null) {
  const sourceHash = text(queue?.source_structural_hash);
  if (sourceHash) return sourceHash;
  const normalized = payload ?? queueStructurePayload2(queue);
  const entry = payloadEntries.get(normalized);
  if (entry?.hash) return entry.hash;
  const hash = await queueStructuralHash(queue, normalized);
  if (entry) entry.hash = hash;
  return hash;
}
var QUEUE_STRUCTURE_CACHE_LIMIT, queueStructureCache, payloadEntries;
var init_minute_facts_queue_cache = __esm({
  "src/minute-facts-queue-cache.js"() {
    init_minute_facts_normalize();
    QUEUE_STRUCTURE_CACHE_LIMIT = 16;
    queueStructureCache = /* @__PURE__ */ new Map();
    payloadEntries = /* @__PURE__ */ new WeakMap();
    __name(sameInteger, "sameInteger");
    __name(sameTimestamp, "sameTimestamp");
    __name(sameText, "sameText");
    __name(sameIsrc, "sameIsrc");
    __name(queueMatchesPayload, "queueMatchesPayload");
    __name(cacheKey, "cacheKey");
    __name(remember, "remember");
    __name(queueStructurePayload2, "queueStructurePayload");
    __name(queueStructuralHash2, "queueStructuralHash");
  }
});

// src/minute-facts-daily-state.js
function compactScoreCode2(fact) {
  return integerOrNull(fact.quality_score_code) ?? scoreCode(fact.quality_score, 100);
}
function totalMemberDailyChangeStatement(db, fact) {
  const count = integerOrNull(fact.total_member_count);
  if (count == null || count < 0) return db.prepare("SELECT 1 WHERE 0");
  const observedAt = integerOrNull(fact.observed_at);
  const dayAt = Math.floor(observedAt / 864e5) * 864e5;
  const rawHostId = integerOrNull(fact.host_id);
  const hostId = rawHostId != null && rawHostId > 0 ? rawHostId : null;
  const hostKey = hostId ?? 0;
  return db.prepare(`INSERT INTO sh_total_member_daily(
      channel_id,day_at,host_key,host_id,first_observed_at,last_observed_at,
      first_total_member_count,last_total_member_count,min_total_member_count,
      max_total_member_count,source_code,source_priority,quality_score_code
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(channel_id,day_at,host_key) DO UPDATE SET
      first_observed_at=MIN(sh_total_member_daily.first_observed_at,excluded.first_observed_at),
      first_total_member_count=CASE WHEN excluded.first_observed_at<sh_total_member_daily.first_observed_at
        THEN excluded.first_total_member_count ELSE sh_total_member_daily.first_total_member_count END,
      last_observed_at=MAX(sh_total_member_daily.last_observed_at,excluded.last_observed_at),
      last_total_member_count=CASE WHEN excluded.last_observed_at>=sh_total_member_daily.last_observed_at
        THEN excluded.last_total_member_count ELSE sh_total_member_daily.last_total_member_count END,
      min_total_member_count=MIN(sh_total_member_daily.min_total_member_count,excluded.min_total_member_count),
      max_total_member_count=MAX(sh_total_member_daily.max_total_member_count,excluded.max_total_member_count),
      source_code=CASE WHEN excluded.last_observed_at>=sh_total_member_daily.last_observed_at
        THEN excluded.source_code ELSE sh_total_member_daily.source_code END,
      source_priority=CASE WHEN excluded.last_observed_at>=sh_total_member_daily.last_observed_at
        THEN excluded.source_priority ELSE sh_total_member_daily.source_priority END,
      quality_score_code=CASE WHEN excluded.last_observed_at>=sh_total_member_daily.last_observed_at
        THEN excluded.quality_score_code ELSE sh_total_member_daily.quality_score_code END
    WHERE excluded.first_observed_at<sh_total_member_daily.first_observed_at
      OR excluded.min_total_member_count<sh_total_member_daily.min_total_member_count
      OR excluded.max_total_member_count>sh_total_member_daily.max_total_member_count
      OR (excluded.last_observed_at>=sh_total_member_daily.last_observed_at AND (
        excluded.last_total_member_count IS NOT sh_total_member_daily.last_total_member_count
        OR excluded.source_priority>sh_total_member_daily.source_priority
        OR (excluded.source_priority=sh_total_member_daily.source_priority
          AND excluded.quality_score_code>sh_total_member_daily.quality_score_code)
      ))`).bind(
    fact.channel_id,
    dayAt,
    hostKey,
    hostId,
    observedAt,
    observedAt,
    count,
    count,
    count,
    count,
    fact.source_code,
    fact.source_priority,
    compactScoreCode2(fact)
  );
}
var init_minute_facts_daily_state = __esm({
  "src/minute-facts-daily-state.js"() {
    init_minute_facts_normalize();
    __name(compactScoreCode2, "compactScoreCode");
    __name(totalMemberDailyChangeStatement, "totalMemberDailyChangeStatement");
  }
});

// src/minute-facts-write-guards.js
function compactFactValues(fact) {
  const collectorCode = integerOrNull(fact.collector_code) ?? minuteFactCollectorCode(fact.collector_id);
  const trackConfidenceCode = integerOrNull(fact.track_confidence_code) ?? scoreCode(fact.track_confidence, 0);
  const qualityScoreCode = integerOrNull(fact.quality_score_code) ?? scoreCode(fact.quality_score, 100);
  return {
    values: [
      fact.channel_id,
      fact.minute_at,
      fact.observed_at,
      fact.received_at,
      fact.source_code,
      fact.source_priority,
      fact.source_record_id,
      collectorCode,
      fact.broadcast_session_id,
      fact.is_broadcasting,
      fact.listener_count,
      fact.online_member_count,
      fact.store_total_member_count ? fact.total_member_count : null,
      fact.guest_count,
      fact.reported_total_listens,
      fact.reported_current_stream_count,
      fact.is_paused,
      fact.track_detection_code,
      trackConfidenceCode,
      fact.schedule_valid,
      fact.comment_count,
      fact.comment_total,
      fact.comments_degraded,
      qualityScoreCode,
      fact.quality_flags
    ],
    qualityScoreCode
  };
}
function guardedMinuteFactStatement(db, fact) {
  const { values } = compactFactValues(fact);
  const assignments = FACT_COLUMNS.slice(1).map((column) => `${column}=excluded.${column}`).join(",");
  const placeholders5 = FACT_COLUMNS.map(() => "?").join(",");
  const changed = FACT_CHANGE_COLUMNS.map((column) => `excluded.${column} IS NOT sh_minute_facts.${column}`).join("\n          OR ");
  return db.prepare(`INSERT INTO sh_minute_facts(${FACT_COLUMNS.join(",")}) VALUES(${placeholders5})
    ON CONFLICT(channel_id,minute_at) DO UPDATE SET ${assignments}
    WHERE excluded.source_priority>sh_minute_facts.source_priority
      OR (excluded.source_priority=sh_minute_facts.source_priority
        AND excluded.quality_score_code>sh_minute_facts.quality_score_code)
      OR (excluded.source_priority=sh_minute_facts.source_priority
        AND excluded.quality_score_code=sh_minute_facts.quality_score_code
        AND excluded.observed_at>=sh_minute_facts.observed_at
        AND (${changed}))`).bind(...values);
}
function minuteFactContextPresent(fact) {
  const hasQueueContext = fact.queue_revision_id != null || Number(fact.queue_available || 0) !== 0 || fact.queue_position != null;
  const hasSessionOverrideSource = fact.broadcast_session_id == null && (fact.station_id != null || fact.host_id != null || fact.broadcast_start_time != null);
  return hasQueueContext || hasSessionOverrideSource;
}
function compactScoreCode3(fact) {
  return integerOrNull(fact.quality_score_code) ?? scoreCode(fact.quality_score, 100);
}
function guardedMinuteFactContextUpsertStatement(db, fact) {
  const values = [
    fact.station_id,
    fact.station_id,
    fact.host_id,
    fact.host_id,
    fact.broadcast_start_time,
    fact.broadcast_start_time,
    fact.queue_revision_id,
    fact.queue_available,
    fact.queue_position
  ];
  const changed = CONTEXT_COLUMNS.map((column) => `excluded.${column} IS NOT sh_minute_fact_context_v2.${column}`).join("\n        OR ");
  return db.prepare(`INSERT INTO sh_minute_fact_context_v2(
      fact_id,station_id_override,host_id_override,broadcast_start_time_override,
      queue_revision_id,queue_available,queue_position
    )
    SELECT f.id,
      CASE WHEN f.broadcast_session_id IS NULL OR ? IS NOT
        (SELECT station_id FROM sh_broadcast_sessions s WHERE s.id=f.broadcast_session_id)
        THEN ? END,
      CASE WHEN f.broadcast_session_id IS NULL OR ? IS NOT
        (SELECT host_id FROM sh_broadcast_sessions s WHERE s.id=f.broadcast_session_id)
        THEN ? END,
      CASE WHEN f.broadcast_session_id IS NULL OR ? IS NOT
        (SELECT broadcast_start_time FROM sh_broadcast_sessions s WHERE s.id=f.broadcast_session_id)
        THEN ? END,
      ?,?,?
    FROM sh_minute_facts f
    WHERE f.channel_id=? AND f.minute_at=?
      AND (${WINNER_CONDITION2})
      AND (?=1)
    ON CONFLICT(fact_id) DO UPDATE SET
      ${CONTEXT_COLUMNS.map((column) => `${column}=excluded.${column}`).join(",")}
    WHERE ${changed}`).bind(
    ...values,
    fact.channel_id,
    fact.minute_at,
    fact.source_priority,
    fact.source_priority,
    compactScoreCode3(fact),
    fact.source_priority,
    compactScoreCode3(fact),
    fact.observed_at,
    minuteFactContextPresent(fact) ? 1 : 0
  );
}
var FACT_COLUMNS, FACT_CHANGE_COLUMNS, CONTEXT_COLUMNS, WINNER_CONDITION2;
var init_minute_facts_write_guards = __esm({
  "src/minute-facts-write-guards.js"() {
    init_minute_facts_normalize();
    FACT_COLUMNS = [
      "channel_id",
      "minute_at",
      "observed_at",
      "received_at",
      "source_code",
      "source_priority",
      "source_record_id",
      "collector_code",
      "broadcast_session_id",
      "is_broadcasting",
      "listener_count",
      "online_member_count",
      "total_member_count",
      "guest_count",
      "reported_total_listens",
      "reported_current_stream_count",
      "is_paused",
      "track_detection_code",
      "track_confidence_code",
      "schedule_valid",
      "comment_count",
      "comment_total",
      "comments_degraded",
      "quality_score_code",
      "quality_flags"
    ];
    FACT_CHANGE_COLUMNS = FACT_COLUMNS.filter((column) => ![
      "channel_id",
      "minute_at",
      "observed_at",
      "received_at",
      "source_priority",
      "quality_score_code"
    ].includes(column));
    __name(compactFactValues, "compactFactValues");
    __name(guardedMinuteFactStatement, "guardedMinuteFactStatement");
    CONTEXT_COLUMNS = [
      "queue_revision_id",
      "queue_available",
      "queue_position"
    ];
    WINNER_CONDITION2 = `
  ? > f.source_priority
  OR (? = f.source_priority AND ? > f.quality_score_code)
  OR (? = f.source_priority AND ? = f.quality_score_code AND ? >= f.observed_at)`;
    __name(minuteFactContextPresent, "minuteFactContextPresent");
    __name(compactScoreCode3, "compactScoreCode");
    __name(guardedMinuteFactContextUpsertStatement, "guardedMinuteFactContextUpsertStatement");
  }
});

// src/minute-facts-statement-plan.js
function totalMemberDailyDue(fact) {
  const count = Number(fact?.total_member_count);
  if (!Number.isFinite(count) || count < 0) return false;
  if (Number(fact?.source_code) !== 1) return true;
  const minuteAt = Number(fact?.minute_at);
  const observedAt = Number(fact?.observed_at);
  const channelId = Number(fact?.channel_id);
  if (!Number.isFinite(minuteAt) || !Number.isFinite(observedAt) || !Number.isFinite(channelId)) {
    return true;
  }
  const dayAt = Math.floor(observedAt / 864e5) * 864e5;
  const hostId = Number.isFinite(Number(fact?.host_id)) && Number(fact.host_id) > 0 ? Number(fact.host_id) : 0;
  const key = `${channelId}:${dayAt}:${hostId}`;
  const cachedMember = totalMemberHotCache.get(key);
  const changed = !cachedMember || cachedMember.count !== count;
  totalMemberHotCache.set(key, { count, minuteAt });
  if (totalMemberHotCache.size > TOTAL_MEMBER_HOT_CACHE_MAX) {
    const oldest = totalMemberHotCache.keys().next().value;
    if (oldest !== void 0) totalMemberHotCache.delete(oldest);
  }
  const lateRepair = observedAt - minuteAt >= LATE_REPAIR_MS;
  return changed || lateRepair;
}
function minuteFactStatements(db, fact) {
  const statements = [guardedMinuteFactStatement(db, fact)];
  if (totalMemberDailyDue(fact)) {
    statements.push(totalMemberDailyChangeStatement(db, fact));
  }
  statements.push(
    minuteFactContextPresent(fact) ? guardedMinuteFactContextUpsertStatement(db, fact) : minuteFactContextDeleteStatement(db, fact)
  );
  return statements;
}
var LATE_REPAIR_MS, TOTAL_MEMBER_HOT_CACHE_MAX, totalMemberHotCache;
var init_minute_facts_statement_plan = __esm({
  "src/minute-facts-statement-plan.js"() {
    init_minute_facts_normalize();
    init_minute_facts_daily_state();
    init_minute_facts_write_guards();
    LATE_REPAIR_MS = 5 * 6e4;
    TOTAL_MEMBER_HOT_CACHE_MAX = 128;
    totalMemberHotCache = /* @__PURE__ */ new Map();
    __name(totalMemberDailyDue, "totalMemberDailyDue");
    __name(minuteFactStatements, "minuteFactStatements");
  }
});

// src/minute-facts-legacy-resolve.js
async function findExistingHost(db, aliases) {
  const requested = aliases.map((_, index) => `(?,?,${index})`).join(",");
  return db.prepare(`WITH requested(alias_type,alias_value,priority) AS (
      VALUES ${requested}
    ), known AS MATERIALIZED (
      SELECT alias.host_id,alias.last_seen_at,requested.priority
      FROM requested
      JOIN sh_host_aliases AS alias
        ON alias.alias_type=requested.alias_type AND alias.alias_value=requested.alias_value
    )
    SELECT id,stationhead_account_id,current_handle,last_seen_at,
      (SELECT COUNT(*) FROM known) AS alias_count,
      (SELECT MIN(last_seen_at) FROM known) AS alias_last_seen_at
    FROM sh_hosts WHERE id=(
      SELECT host_id FROM known ORDER BY priority LIMIT 1
    ) LIMIT 1`).bind(...aliases.flatMap((alias) => [alias.type, alias.value])).first();
}
function hostCheckpointDue(existing, accountId, handle, observedAt) {
  if (!existing?.id) return false;
  if (existing.stationhead_account_id == null && accountId != null) return true;
  if (handle != null && String(existing.current_handle ?? "") !== String(handle)) return true;
  return Number(observedAt) - Number(existing.last_seen_at || 0) >= SESSION_HEARTBEAT_MS;
}
async function checkpointExistingHost(db, existing, accountId, handle, observedAt) {
  const hostId = Number(existing?.id);
  if (!Number.isFinite(hostId) || !hostCheckpointDue(existing, accountId, handle, observedAt)) {
    return hostId;
  }
  const row = await db.prepare(`UPDATE sh_hosts SET
      stationhead_account_id=COALESCE(stationhead_account_id,?),
      current_handle=COALESCE(?,current_handle),
      last_seen_at=MAX(last_seen_at,?)
    WHERE id=? AND (
      (stationhead_account_id IS NULL AND ? IS NOT NULL)
      OR (? IS NOT NULL AND current_handle IS NOT ?)
      OR ?-COALESCE(last_seen_at,0)>=?
    )
    RETURNING id`).bind(
    accountId,
    handle,
    observedAt,
    hostId,
    accountId,
    handle,
    handle,
    observedAt,
    SESSION_HEARTBEAT_MS
  ).first();
  return Number(row?.id ?? hostId);
}
async function upsertHostAliases(db, hostId, aliases, observedAt) {
  const values = aliases.map(() => "(?,?,?,?,?)").join(",");
  const binds = aliases.flatMap((alias) => [
    alias.type,
    alias.value,
    hostId,
    observedAt,
    observedAt
  ]);
  await db.prepare(`INSERT INTO sh_host_aliases(
      alias_type,alias_value,host_id,first_seen_at,last_seen_at
    ) VALUES ${values}
    ON CONFLICT(alias_type,alias_value) DO UPDATE SET
      last_seen_at=MAX(sh_host_aliases.last_seen_at,excluded.last_seen_at)`).bind(...binds).run();
}
async function resolveHost(db, source = {}, observedAt = Date.now()) {
  const accountId = integerOrNull(source.accountId ?? source.host_account_id);
  const handle = text(source.handle ?? source.host_handle);
  const legacyId = integerOrNull(source.legacyId ?? source.legacy_host_id);
  const aliases = uniqueAliases([
    accountId == null ? null : { type: "stationhead_account_id", value: String(accountId) },
    legacyId == null ? null : { type: "legacy_host_id", value: String(legacyId) },
    normalizedHandle(handle) ? { type: "handle", value: normalizedHandle(handle) } : null
  ]);
  if (!aliases.length) return null;
  const existing = await findExistingHost(db, aliases);
  let hostId = await checkpointExistingHost(db, existing, accountId, handle, observedAt);
  const canonicalKey = `${aliases[0].type}:${aliases[0].value}`;
  if (!Number.isFinite(hostId)) {
    await db.prepare(`INSERT OR IGNORE INTO sh_hosts(
      canonical_key,stationhead_account_id,current_handle,first_seen_at,last_seen_at
    ) VALUES(?,?,?,?,?)`).bind(canonicalKey, accountId, handle, observedAt, observedAt).run();
    const row = await db.prepare(`SELECT id,stationhead_account_id,current_handle,last_seen_at
      FROM sh_hosts WHERE canonical_key=? LIMIT 1`).bind(canonicalKey).first();
    hostId = await checkpointExistingHost(db, row, accountId, handle, observedAt);
  }
  if (!Number.isFinite(hostId)) return null;
  const aliasesFresh = Number(existing?.alias_count) === aliases.length && existing?.alias_last_seen_at != null && Number(observedAt) - Number(existing.alias_last_seen_at) < SESSION_HEARTBEAT_MS;
  if (!aliasesFresh || hostCheckpointDue(existing, accountId, handle, observedAt)) {
    await upsertHostAliases(db, hostId, aliases, observedAt);
  }
  return hostId;
}
async function activeSession(db, channelId) {
  return db.prepare(`SELECT * FROM sh_broadcast_sessions
    WHERE channel_id=? AND status='active' AND source='live_collector'
    ORDER BY last_observed_at DESC,id DESC LIMIT 1`).bind(channelId).first();
}
function sessionFieldCompatible(stored, incoming) {
  return incoming == null || stored == null || Number(stored) === Number(incoming);
}
function compatibleLiveSession(active, input) {
  if (!active?.id) return false;
  const lastObservedAt = Number(active.last_observed_at || 0);
  if (Number(input.observedAt) - lastObservedAt > SESSION_GAP_MS) return false;
  return sessionFieldCompatible(active.station_id, input.stationId) && sessionFieldCompatible(active.host_id, input.hostId) && sessionFieldCompatible(active.broadcast_start_time, input.broadcastStart);
}
function liveSessionCheckpointDue(active, input) {
  if (!active?.id) return false;
  if (active.station_id == null && input.stationId != null || active.host_id == null && input.hostId != null || active.broadcast_start_time == null && input.broadcastStart != null) {
    return true;
  }
  return Number(input.observedAt) - Number(active.last_observed_at || 0) >= SESSION_HEARTBEAT_MS;
}
async function checkpointLiveSession(db, active, input) {
  return db.prepare(`UPDATE sh_broadcast_sessions SET
      station_id=COALESCE(station_id,?),host_id=COALESCE(host_id,?),
      broadcast_start_time=COALESCE(broadcast_start_time,?),
      last_observed_at=MAX(last_observed_at,?)
    WHERE id=? AND status='active' AND source='live_collector'
    RETURNING id`).bind(
    input.stationId,
    input.hostId,
    input.broadcastStart,
    input.observedAt,
    active.id
  ).first();
}
async function endSession(db, sessionId, observedAt) {
  if (sessionId == null) return;
  await db.prepare(`UPDATE sh_broadcast_sessions SET
      last_observed_at=MAX(last_observed_at,?),ended_at=COALESCE(ended_at,?),status='ended'
    WHERE id=?`).bind(observedAt, observedAt, sessionId).run();
}
async function resolveLiveSession(db, input) {
  const channelId = integerOrNull(input.channelId);
  if (channelId == null) throw new Error("minute facts require channel_id");
  const observedAt = integerOrNull(input.observedAt) ?? Date.now();
  const broadcasting = booleanCode(input.isBroadcasting);
  const stationId = integerOrNull(input.stationId);
  const hostId = integerOrNull(input.hostId);
  const broadcastStart = timestampMs(input.broadcastStartTime);
  const identity = {
    channelId,
    stationId,
    hostId,
    broadcastStart,
    observedAt
  };
  const active = await activeSession(db, channelId);
  if (broadcasting !== 0 && compatibleLiveSession(active, identity)) {
    if (liveSessionCheckpointDue(active, identity)) {
      const checkpointed = await checkpointLiveSession(db, active, identity);
      if (checkpointed?.id != null) return Number(checkpointed.id);
    } else {
      return Number(active.id);
    }
  }
  if (broadcasting === 0) {
    await endSession(db, active?.id, observedAt);
    return null;
  }
  await endSession(db, active?.id, observedAt);
  const sessionKey = `live:${channelId}:${broadcastStart ?? observedAt}:${hostId ?? 0}:${stationId ?? 0}`;
  await db.prepare(`INSERT OR IGNORE INTO sh_broadcast_sessions(
      session_key,channel_id,station_id,host_id,broadcast_start_time,
      first_observed_at,last_observed_at,ended_at,status,source
    ) VALUES(?,?,?,?,?,?,?,NULL,'active','live_collector')`).bind(
    sessionKey,
    channelId,
    stationId,
    hostId,
    broadcastStart,
    observedAt,
    observedAt
  ).run();
  const row = await db.prepare("SELECT id FROM sh_broadcast_sessions WHERE session_key=?").bind(sessionKey).first();
  return row?.id == null ? null : Number(row.id);
}
var SESSION_GAP_MS, SESSION_HEARTBEAT_MS;
var init_minute_facts_legacy_resolve = __esm({
  "src/minute-facts-legacy-resolve.js"() {
    init_minute_facts_normalize();
    SESSION_GAP_MS = 6 * 60 * 6e4;
    SESSION_HEARTBEAT_MS = 20 * 6e4;
    __name(findExistingHost, "findExistingHost");
    __name(hostCheckpointDue, "hostCheckpointDue");
    __name(checkpointExistingHost, "checkpointExistingHost");
    __name(upsertHostAliases, "upsertHostAliases");
    __name(resolveHost, "resolveHost");
    __name(activeSession, "activeSession");
    __name(sessionFieldCompatible, "sessionFieldCompatible");
    __name(compatibleLiveSession, "compatibleLiveSession");
    __name(liveSessionCheckpointDue, "liveSessionCheckpointDue");
    __name(checkpointLiveSession, "checkpointLiveSession");
    __name(endSession, "endSession");
    __name(resolveLiveSession, "resolveLiveSession");
  }
});

// src/minute-facts-store.js
async function upsertMinuteFact(db, fact) {
  const collectorCode = fact.collector_code == null ? await ensureMinuteFactCollectorCode(db, fact.collector_id) : fact.collector_code;
  return db.batch(minuteFactStatements(db, { ...fact, collector_code: collectorCode }));
}
var MINUTE_FACT_SOURCES, MINUTE_FACT_SOURCE_CODES, TRACK_DETECTION_METHODS, TRACK_DETECTION_METHOD_CODES;
var init_minute_facts_store = __esm({
  "src/minute-facts-store.js"() {
    init_minute_facts_normalize();
    init_minute_facts_queue_cache();
    init_minute_facts_statement_plan();
    init_minute_facts_legacy_resolve();
    MINUTE_FACT_SOURCES = Object.freeze({
      1: "live_collector",
      2: "live_reconstructed",
      3: "legacy_normalized",
      4: "legacy_raw"
    });
    MINUTE_FACT_SOURCE_CODES = Object.freeze(
      Object.fromEntries(Object.entries(MINUTE_FACT_SOURCES).map(([code, name]) => [name, Number(code)]))
    );
    TRACK_DETECTION_METHODS = Object.freeze({
      0: "unknown",
      1: "queue_inferred",
      2: "queue_reconstructed"
    });
    TRACK_DETECTION_METHOD_CODES = Object.freeze(
      Object.fromEntries(Object.entries(TRACK_DETECTION_METHODS).map(([code, name]) => [name, Number(code)]))
    );
    __name(upsertMinuteFact, "upsertMinuteFact");
  }
});

// src/minute-facts-track-descriptor.js
function normalizedIsrc2(value) {
  return text(value)?.toUpperCase() || null;
}
function normalizedLegacyTrack2(title, artist) {
  const titleKey = text(title)?.toLowerCase() || "";
  const artistKey = text(artist)?.toLowerCase() || "";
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
  const isrc = normalizedIsrc2(source.isrc);
  const spotifyId = text(source.spotifyId ?? source.spotify_id);
  const amazonMusicId = text(
    source.amazonMusicId ?? source.amazon_music_id ?? source.amazonTrackId ?? source.amazon_track_id
  );
  const stationheadId = integerOrNull(source.stationheadId ?? source.stationhead_track_id);
  const legacyId = integerOrNull(source.legacyId ?? source.legacy_track_id);
  const title = text(source.title);
  const artist = text(source.artist ?? source.artist_name);
  const legacyName = normalizedLegacyTrack2(title, artist);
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
    title: text(track.title) || text(details.title),
    artist: text(track.artist ?? track.artist_name) || text(details.artist)
  };
  const aliases = trackAliases(source);
  const canonicalAlias = aliases.find((alias) => alias.type !== "amazon_music_id") || null;
  return {
    ...track,
    position: integerOrNull(track.position) ?? fallbackPosition,
    isrc: normalizedIsrc2(track.isrc),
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
var LOOKUP_CHUNK_SIZE;
var init_minute_facts_track_descriptor = __esm({
  "src/minute-facts-track-descriptor.js"() {
    init_shared_utils();
    __name(normalizedIsrc2, "normalizedIsrc");
    __name(normalizedLegacyTrack2, "normalizedLegacyTrack");
    LOOKUP_CHUNK_SIZE = 70;
    __name(chunks2, "chunks");
    __name(unique, "unique");
    __name(aliasKey, "aliasKey");
    __name(trackAliases, "trackAliases");
    __name(buildTrackDescriptor, "buildTrackDescriptor");
  }
});

// src/minute-queue-revision-insert.js
function insertPendingQueueRevision(db, {
  sessionId,
  channelId,
  stationId,
  queueId,
  queueStart,
  observedAt,
  receivedAt,
  structuralHash,
  itemCount,
  source = "live_collector",
  sourcePriority = 100,
  materialization = null,
  revisionKey = null
}) {
  const extended = materialization != null;
  const columns = (revisionKey == null ? "" : ",revision_key") + (extended ? ",materialized_item_count,coverage_complete,source_job_id,source_visible_count,last_materialized_at" : "");
  const values = (revisionKey == null ? "" : ",?") + (extended ? ",0,0,?,?,NULL" : "");
  const sql = `INSERT OR IGNORE INTO sh_queue_revisions(
    session_id,channel_id,station_id,queue_id,queue_start_time,effective_at,received_at,
    structural_hash,item_count,status,source,source_priority${columns}
  ) VALUES(?,?,?,?,?,?,?,?,?,'pending',?,?${values})`;
  const bindings = [
    sessionId,
    channelId,
    stationId,
    queueId,
    queueStart,
    observedAt,
    receivedAt,
    structuralHash,
    itemCount,
    source,
    sourcePriority
  ];
  if (revisionKey != null) bindings.push(revisionKey);
  if (extended) bindings.push(materialization.sourceJobId, materialization.visibleCount);
  return db.prepare(sql).bind(...bindings).run();
}
function queueRevisionIdByUniqueKey({ channelId, observedAt, structuralHash }) {
  return {
    sql: "(SELECT id FROM sh_queue_revisions WHERE channel_id=? AND effective_at=? AND structural_hash=?)",
    bindings: [channelId, observedAt, structuralHash]
  };
}
function insertCompleteQueueRevisionStatement(db, {
  sessionId,
  channelId,
  stationId,
  queueId,
  queueStart,
  observedAt,
  receivedAt,
  structuralHash,
  itemCount,
  materializedCount,
  coverageComplete,
  source = "live_collector",
  sourcePriority = 100
}) {
  return db.prepare(`INSERT OR IGNORE INTO sh_queue_revisions(
    session_id,channel_id,station_id,queue_id,queue_start_time,effective_at,received_at,
    structural_hash,item_count,materialized_item_count,coverage_complete,status,source,source_priority
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,'complete',?,?)`).bind(
    sessionId,
    channelId,
    stationId,
    queueId,
    queueStart,
    observedAt,
    receivedAt,
    structuralHash,
    itemCount,
    materializedCount,
    coverageComplete ? 1 : 0,
    source,
    sourcePriority
  );
}
function completeQueueRevisionGuardStatement(db, {
  channelId,
  observedAt,
  structuralHash,
  itemCount,
  materializedCount,
  coverageComplete
}) {
  const revisionId = queueRevisionIdByUniqueKey({ channelId, observedAt, structuralHash });
  const coverage = coverageComplete ? 1 : 0;
  return db.prepare(`UPDATE sh_queue_revisions SET
      item_count=MAX(item_count,?),
      materialized_item_count=MAX(COALESCE(materialized_item_count,0),?),
      coverage_complete=MAX(coverage_complete,?),status='complete'
    WHERE id=${revisionId.sql} AND status IN ('pending','complete') AND (
      item_count<? OR COALESCE(materialized_item_count,0)<?
      OR coverage_complete<? OR status IS NOT 'complete'
    )`).bind(
    itemCount,
    materializedCount,
    coverage,
    ...revisionId.bindings,
    itemCount,
    materializedCount,
    coverage
  );
}
var ATOMIC_COMPLETE_REVISION_MAX_ITEMS;
var init_minute_queue_revision_insert = __esm({
  "src/minute-queue-revision-insert.js"() {
    __name(insertPendingQueueRevision, "insertPendingQueueRevision");
    ATOMIC_COMPLETE_REVISION_MAX_ITEMS = 33;
    __name(queueRevisionIdByUniqueKey, "queueRevisionIdByUniqueKey");
    __name(insertCompleteQueueRevisionStatement, "insertCompleteQueueRevisionStatement");
    __name(completeQueueRevisionGuardStatement, "completeQueueRevisionGuardStatement");
  }
});

// src/minute-facts-legacy-revision.js
async function updatePlaybackState(db, input) {
  const { channelId, sessionId, revisionId, queueStartTime, observedAt, isPaused } = input;
  const previous = Object.hasOwn(input, "previous") ? input.previous : await db.prepare("SELECT * FROM sh_playback_current WHERE channel_id=?").bind(channelId).first();
  const paused = booleanCode(isPaused) === 1;
  const delayed = previous && observedAt < Number(previous.last_observed_at || 0);
  if (delayed) return { ...previous, current_position: null, delayed: true };
  const revisionChanged = Number(previous?.revision_id || 0) !== Number(revisionId || 0);
  const sameQueueInstance = Boolean(previous) && Number(previous.session_id || 0) === Number(sessionId || 0) && Number(previous.queue_start_time || 0) === Number(queueStartTime || 0);
  const resetPauseState = revisionChanged && !sameQueueInstance;
  let pausedTotal = resetPauseState ? 0 : Number(previous?.paused_total_ms || 0);
  let pauseStartedAt = resetPauseState ? paused ? observedAt : null : integerOrNull(previous?.pause_started_at);
  const wasPaused = resetPauseState ? false : Number(previous?.is_paused || 0) === 1;
  if (!resetPauseState && !wasPaused && paused) pauseStartedAt = observedAt;
  if (!resetPauseState && wasPaused && !paused) {
    if (pauseStartedAt != null) pausedTotal += Math.max(0, observedAt - pauseStartedAt);
    pauseStartedAt = null;
  }
  const activePause = paused && pauseStartedAt != null ? Math.max(0, observedAt - pauseStartedAt) : 0;
  const elapsed = queueStartTime == null ? null : Math.max(0, observedAt - queueStartTime - pausedTotal - activePause);
  let currentItem = null;
  let currentPosition = null;
  if (elapsed != null) {
    currentItem = await db.prepare(`SELECT position,track_id,schedule_valid
      FROM sh_queue_revision_items
      WHERE revision_id=? AND schedule_valid=1
        AND playback_offset_ms<=? AND playback_offset_ms+duration_ms>?
      ORDER BY position ASC LIMIT 1`).bind(revisionId, elapsed, elapsed).first();
    currentPosition = integerOrNull(currentItem?.position);
  }
  await db.prepare(`INSERT INTO sh_playback_current(
      channel_id,session_id,revision_id,queue_start_time,is_paused,paused_total_ms,
      pause_started_at,last_observed_at,current_position
    ) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(channel_id) DO UPDATE SET
      session_id=excluded.session_id,revision_id=excluded.revision_id,
      queue_start_time=excluded.queue_start_time,is_paused=excluded.is_paused,
      paused_total_ms=excluded.paused_total_ms,pause_started_at=excluded.pause_started_at,
      last_observed_at=excluded.last_observed_at,current_position=excluded.current_position
    WHERE excluded.last_observed_at>=sh_playback_current.last_observed_at
      AND (
        excluded.session_id IS NOT sh_playback_current.session_id
        OR excluded.revision_id IS NOT sh_playback_current.revision_id
        OR excluded.queue_start_time IS NOT sh_playback_current.queue_start_time
        OR excluded.is_paused IS NOT sh_playback_current.is_paused
        OR excluded.paused_total_ms IS NOT sh_playback_current.paused_total_ms
        OR excluded.pause_started_at IS NOT sh_playback_current.pause_started_at
        OR excluded.current_position IS NOT sh_playback_current.current_position
        OR excluded.last_observed_at-sh_playback_current.last_observed_at>=?
      )`).bind(
    channelId,
    sessionId,
    revisionId,
    queueStartTime,
    paused ? 1 : 0,
    pausedTotal,
    pauseStartedAt,
    observedAt,
    currentPosition,
    PLAYBACK_STATE_HEARTBEAT_MS
  ).run();
  return {
    revision_id: revisionId,
    is_paused: paused ? 1 : 0,
    current_position: currentPosition,
    current_track_id: integerOrNull(currentItem?.track_id),
    current_schedule_valid: Number(currentItem?.schedule_valid || 0),
    delayed: false
  };
}
async function writeCurrentBite(db, input) {
  const { channelId, stationId, revisionId, position, observedAt, queue } = input;
  if (position == null) return null;
  const tracks = Array.isArray(queue?.tracks) ? queue.tracks : [];
  const indexedTrack = tracks[position];
  const sourceTrack = indexedTrack && (integerOrNull(indexedTrack.position) ?? position) === position ? indexedTrack : tracks.find((track, index) => (integerOrNull(track?.position) ?? index) === position);
  const biteCount = integerOrNull(sourceTrack?.bite_count);
  if (biteCount == null) return null;
  let trackId = integerOrNull(input.trackId);
  if (!Object.hasOwn(input, "trackId")) {
    const item = await db.prepare(`SELECT track_id FROM sh_queue_revision_items
      WHERE revision_id=? AND position=?`).bind(revisionId, position).first();
    trackId = integerOrNull(item?.track_id);
  }
  const occurrenceKey = `revision:${revisionId}:${position}`;
  const trackKey = String(
    sourceTrack?.queue_track_id ?? sourceTrack?.stationhead_track_id ?? sourceTrack?.spotify_id ?? sourceTrack?.isrc ?? `track:${revisionId}:${position}`
  );
  await db.prepare(`INSERT OR IGNORE INTO sh_track_counter_changes(
      observed_at,occurrence_key,channel_id,station_id,queue_id,queue_start_time,
      queue_position,queue_track_id,stationhead_track_id,spotify_id,isrc,
      queue_revision_id,track_id,track_key,count_value,source,source_record_id
    ) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
    WHERE ? IS NOT (
      SELECT count_value FROM sh_track_counter_current WHERE occurrence_key=?
    )
    AND NOT EXISTS (
      SELECT 1 FROM sh_queue_revision_items
      WHERE revision_id=? AND position=? AND bite_count=?
    )`).bind(
    integerOrNull(observedAt),
    occurrenceKey,
    integerOrNull(channelId),
    integerOrNull(stationId),
    integerOrNull(queue?.queue_id),
    timestampMs(queue?.start_time),
    integerOrNull(position),
    integerOrNull(sourceTrack?.queue_track_id),
    integerOrNull(sourceTrack?.stationhead_track_id),
    text(sourceTrack?.spotify_id),
    text(sourceTrack?.isrc),
    integerOrNull(revisionId),
    trackId,
    trackKey,
    biteCount,
    "live_collector",
    `live:${channelId}:${revisionId}:${position}:${observedAt}:${biteCount}`,
    biteCount,
    occurrenceKey,
    integerOrNull(revisionId),
    integerOrNull(position),
    biteCount
  ).run();
  return biteCount;
}
var PLAYBACK_STATE_HEARTBEAT_MS;
var init_minute_facts_legacy_revision = __esm({
  "src/minute-facts-legacy-revision.js"() {
    init_minute_queue_revision_insert();
    init_minute_facts_normalize();
    init_minute_facts_legacy_resolve();
    PLAYBACK_STATE_HEARTBEAT_MS = 20 * 6e4;
    __name(updatePlaybackState, "updatePlaybackState");
    __name(writeCurrentBite, "writeCurrentBite");
  }
});

// src/minute-enrichment-identity-stages.js
function inlinePipelineEnabled(env) {
  return enabled(env?.MINUTE_ENRICHMENT_INLINE_PIPELINE_ENABLED);
}
function inlineBiteEnabled(env) {
  return inlinePipelineEnabled(env) || enabled(env?.MINUTE_IDENTITY_INLINE_BITE_ENABLED);
}
function identityFrom(body, expectedStage) {
  if (body?.message_type !== "minute-fact-enrichment" || Number(body?.message_version) !== 1 || String(body?.stage || "") !== expectedStage) {
    throw new Error(`unsupported minute enrichment ${expectedStage} task`);
  }
  const channelId = integerOrNull(body.channel_id);
  const minuteAt = integerOrNull(body.minute_at);
  const observedAt = integerOrNull(body.observed_at);
  if (channelId == null || minuteAt == null || observedAt == null) {
    throw new Error("minute enrichment identity is missing");
  }
  return { channelId, minuteAt, observedAt };
}
async function loadCurrentMinute(db, identity) {
  return db.prepare(`SELECT id,observed_at FROM sh_minute_facts
    WHERE channel_id=? AND minute_at=? LIMIT 1`).bind(identity.channelId, identity.minuteAt).first();
}
function staleWinner(current, identity) {
  return integerOrNull(current?.observed_at) !== identity.observedAt;
}
async function newestActiveSession(db, channelId) {
  return db.prepare(`SELECT id,last_observed_at FROM sh_broadcast_sessions
    WHERE channel_id=? AND status='active' AND source='live_collector'
    ORDER BY last_observed_at DESC,id DESC LIMIT 1`).bind(channelId).first();
}
async function resolveOrderedSession(db, body, identity, hostId) {
  const active = await newestActiveSession(db, identity.channelId);
  if (active && Number(active.last_observed_at || 0) > identity.observedAt) {
    const provisional = integerOrNull(body.provisional_session_id);
    if (provisional != null && hostId != null) {
      await db.prepare(`UPDATE sh_broadcast_sessions SET host_id=?
        WHERE id=? AND channel_id=? AND host_id IS NULL`).bind(hostId, provisional, identity.channelId).run();
    }
    return provisional;
  }
  return resolveLiveSession(db, {
    channelId: identity.channelId,
    stationId: body.station_id,
    hostId,
    broadcastStartTime: body.broadcast_start_time,
    isBroadcasting: body.is_broadcasting,
    observedAt: identity.observedAt
  });
}
async function attachSessionAndFact(db, body, identity, sessionId) {
  const statements = [];
  if (sessionId != null) {
    statements.push(
      db.prepare(`UPDATE sh_minute_facts SET broadcast_session_id=?
        WHERE channel_id=? AND minute_at=? AND observed_at=? AND source_code=?
          AND broadcast_session_id IS NULL`).bind(
        sessionId,
        identity.channelId,
        identity.minuteAt,
        identity.observedAt,
        MINUTE_FACT_SOURCE_CODES.live_collector
      )
    );
  }
  const revisionId = integerOrNull(body.revision_id);
  if (sessionId != null && revisionId != null) {
    statements.push(
      db.prepare(`UPDATE sh_queue_revisions SET session_id=?
        WHERE id=? AND channel_id=? AND effective_at<=? AND session_id IS NOT ?`).bind(sessionId, revisionId, identity.channelId, identity.observedAt, sessionId),
      db.prepare(`UPDATE sh_playback_current SET session_id=?
        WHERE channel_id=? AND revision_id=? AND last_observed_at<=? AND session_id IS NOT ?`).bind(sessionId, identity.channelId, revisionId, identity.observedAt, sessionId)
    );
  }
  if (statements.length) await db.batch(statements);
}
function continuationMessage(body, stage, extra = {}) {
  return {
    message_type: "minute-fact-enrichment",
    message_version: 1,
    stage,
    channel_id: body.channel_id,
    station_id: body.station_id,
    minute_at: body.minute_at,
    observed_at: body.observed_at,
    revision_id: body.revision_id,
    queue: body.queue || null,
    queue_position: body.queue_position,
    track_id: body.track_id,
    ...extra
  };
}
async function sendStage(env, message) {
  if (!env?.MINUTE_ENRICHMENT_QUEUE?.send) {
    throw new Error("MINUTE_ENRICHMENT_QUEUE binding is missing");
  }
  await env.MINUTE_ENRICHMENT_QUEUE.send(message, JSON_QUEUE_OPTIONS);
}
async function processMinuteIdentitySession(env, body, dependencies = EMPTY_DEPENDENCIES) {
  const identity = identityFrom(body, "identity");
  const db = env?.MINUTE_DB;
  if (!db?.prepare && !dependencies.loadCurrentMinute) {
    throw new Error("MINUTE_DB binding is missing");
  }
  const loadCurrent = dependencies.loadCurrentMinute || loadCurrentMinute;
  const current = await loadCurrent(db, identity);
  if (staleWinner(current, identity)) {
    return { skipped: true, reason: "stale-minute-winner", stage: "identity", ...identity };
  }
  const resolveHostValue = dependencies.resolveHost || resolveHost;
  const hostId = await resolveHostValue(db, {
    accountId: body.host_account_id,
    handle: body.host_handle
  }, identity.observedAt);
  const resolveSession = dependencies.resolveSession || resolveOrderedSession;
  const sessionId = await resolveSession(db, body, identity, hostId);
  const message = continuationMessage(body, IDENTITY_ATTACH_STAGE, {
    session_id: sessionId,
    host_id: hostId
  });
  if (inlinePipelineEnabled(env)) {
    const runAttach = dependencies.processAttach || processMinuteIdentityAttach;
    const result = await runAttach(env, message, {
      ...dependencies,
      loadCurrentMinute: /* @__PURE__ */ __name(async () => current, "loadCurrentMinute")
    });
    return {
      ...result,
      identity_inlined: true,
      attach_deferred: false
    };
  }
  const send = dependencies.sendAttachStage || sendStage;
  await send(env, message);
  return {
    skipped: false,
    pending: true,
    stage: "identity",
    ...identity,
    session_id: sessionId,
    host_id: hostId,
    attach_deferred: true
  };
}
async function processMinuteIdentityAttach(env, body, dependencies = EMPTY_DEPENDENCIES) {
  const identity = identityFrom(body, IDENTITY_ATTACH_STAGE);
  const db = env?.MINUTE_DB;
  if (!db?.prepare && !dependencies.loadCurrentMinute) {
    throw new Error("MINUTE_DB binding is missing");
  }
  const loadCurrent = dependencies.loadCurrentMinute || loadCurrentMinute;
  const current = await loadCurrent(db, identity);
  if (staleWinner(current, identity)) {
    return { skipped: true, reason: "stale-minute-winner", stage: IDENTITY_ATTACH_STAGE, ...identity };
  }
  const sessionId = integerOrNull(body.session_id);
  const hostId = integerOrNull(body.host_id);
  const attach = dependencies.attachSessionAndFact || attachSessionAndFact;
  await attach(db, body, identity, sessionId);
  const message = continuationMessage(body, IDENTITY_BITE_STAGE, {
    session_id: sessionId,
    host_id: hostId
  });
  if (inlineBiteEnabled(env)) {
    const runBite = dependencies.processBite || processMinuteIdentityBite;
    const result = await runBite(env, message, {
      ...dependencies,
      loadCurrentMinute: /* @__PURE__ */ __name(async () => current, "loadCurrentMinute")
    });
    return {
      ...result,
      attach_inlined: true,
      bite_deferred: false
    };
  }
  const send = dependencies.sendBiteStage || sendStage;
  await send(env, message);
  return {
    skipped: false,
    pending: true,
    stage: IDENTITY_ATTACH_STAGE,
    ...identity,
    session_id: sessionId,
    host_id: hostId,
    bite_deferred: true
  };
}
async function processMinuteIdentityBite(env, body, dependencies = EMPTY_DEPENDENCIES) {
  const identity = identityFrom(body, IDENTITY_BITE_STAGE);
  const db = env?.MINUTE_DB;
  if (!db?.prepare && !dependencies.loadCurrentMinute) {
    throw new Error("MINUTE_DB binding is missing");
  }
  const loadCurrent = dependencies.loadCurrentMinute || loadCurrentMinute;
  const current = await loadCurrent(db, identity);
  if (staleWinner(current, identity)) {
    return { skipped: true, reason: "stale-minute-winner", stage: IDENTITY_BITE_STAGE, ...identity };
  }
  const revisionId = integerOrNull(body.revision_id);
  const writeBite = dependencies.writeCurrentBite || writeCurrentBite;
  const biteCount = revisionId == null ? null : await writeBite(db, {
    channelId: identity.channelId,
    stationId: body.station_id,
    revisionId,
    position: integerOrNull(body.queue_position),
    trackId: integerOrNull(body.track_id),
    observedAt: identity.observedAt,
    queue: body.queue
  });
  return {
    skipped: false,
    pending: false,
    stage: IDENTITY_BITE_STAGE,
    ...identity,
    session_id: integerOrNull(body.session_id),
    host_id: integerOrNull(body.host_id),
    queue_position: integerOrNull(body.queue_position),
    track_id: integerOrNull(body.track_id),
    bite_count: biteCount
  };
}
var IDENTITY_ATTACH_STAGE, IDENTITY_BITE_STAGE, JSON_QUEUE_OPTIONS;
var init_minute_enrichment_identity_stages = __esm({
  "src/minute-enrichment-identity-stages.js"() {
    init_minute_facts_store();
    init_minute_facts_track_descriptor();
    init_minute_facts_legacy_revision();
    init_shared_utils();
    IDENTITY_ATTACH_STAGE = "identity-attach";
    IDENTITY_BITE_STAGE = "identity-bite";
    JSON_QUEUE_OPTIONS = Object.freeze({ contentType: "json" });
    __name(inlinePipelineEnabled, "inlinePipelineEnabled");
    __name(inlineBiteEnabled, "inlineBiteEnabled");
    __name(identityFrom, "identityFrom");
    __name(loadCurrentMinute, "loadCurrentMinute");
    __name(staleWinner, "staleWinner");
    __name(newestActiveSession, "newestActiveSession");
    __name(resolveOrderedSession, "resolveOrderedSession");
    __name(attachSessionAndFact, "attachSessionAndFact");
    __name(continuationMessage, "continuationMessage");
    __name(sendStage, "sendStage");
    __name(processMinuteIdentitySession, "processMinuteIdentitySession");
    __name(processMinuteIdentityAttach, "processMinuteIdentityAttach");
    __name(processMinuteIdentityBite, "processMinuteIdentityBite");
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
var encoder, QUEUE_DUPLICATE_WINDOW_MS;
var init_ingest_claim = __esm({
  "../packages/sh-shared/ingest-claim.mjs"() {
    encoder = new TextEncoder();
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

// src/stationhead-playback-config.js
var init_stationhead_playback_config = __esm({
  "src/stationhead-playback-config.js"() {
    init_shared_utils();
  }
});

// src/queue-materialization.js
function positiveInteger2(value, fallback, maximum = MAX_TRACKS) {
  const parsed = integer(value);
  return parsed != null && parsed > 0 ? Math.min(parsed, maximum) : fallback;
}
function config(env = {}) {
  return {
    initialTracks: positiveInteger2(env.QUEUE_INITIAL_TRACKS, DEFAULT_INITIAL_TRACKS),
    lowWaterTracks: positiveInteger2(env.QUEUE_LOW_WATER_TRACKS, DEFAULT_LOW_WATER_TRACKS, 50),
    expandTracks: positiveInteger2(env.QUEUE_EXPAND_TRACKS, DEFAULT_EXPAND_TRACKS, 50)
  };
}
function queueIdentity(queue) {
  return {
    stationId: integer(queue?.station_id),
    queueId: integer(queue?.queue_id),
    startTime: integer(queue?.start_time)
  };
}
function sameGeneration(state, identity, sourceHash) {
  return Boolean(state) && integer(state.station_id) === identity.stationId && integer(state.queue_id) === identity.queueId && integer(state.start_time) === identity.startTime && String(state.source_structural_hash || "") === sourceHash;
}
async function installStateTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS sh_queue_materialization_state (
      station_id INTEGER PRIMARY KEY,
      queue_id INTEGER,
      start_time INTEGER,
      source_structural_hash TEXT NOT NULL,
      source_likes_hash TEXT,
      total_track_count INTEGER NOT NULL,
      materialized_count INTEGER NOT NULL,
      requested_count INTEGER NOT NULL,
      last_position INTEGER,
      observed_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`).run();
}
async function loadState(db, stationId) {
  if (!db?.prepare || stationId == null) return null;
  try {
    return await db.prepare(`SELECT station_id,queue_id,start_time,source_structural_hash,
      source_likes_hash,total_track_count,materialized_count,requested_count,last_position,
      observed_at,updated_at
      FROM sh_queue_materialization_state WHERE station_id=?`).bind(stationId).first();
  } catch (error) {
    if (!/no such table/i.test(String(error?.message || ""))) throw error;
    await installStateTable(db);
    return null;
  }
}
async function recordQueueMaterialization(db, queue, analysis, observedAt = Date.now()) {
  const identity = queueIdentity(queue);
  const sourceStructuralHash = String(
    queue?.source_structural_hash || analysis?.source_structural_hash || ""
  );
  const total = positiveInteger2(
    queue?.total_track_count ?? analysis?.total_track_count,
    Array.isArray(queue?.tracks) ? queue.tracks.length : 0
  );
  const materialized = Math.min(
    total,
    positiveInteger2(
      queue?.materialized_track_count ?? analysis?.materialized_track_count,
      Array.isArray(queue?.tracks) ? queue.tracks.length : 0
    )
  );
  if (!db?.prepare || identity.stationId == null || !sourceStructuralHash || total <= 0) return false;
  try {
    const result = await db.prepare(`INSERT INTO sh_queue_materialization_state(
        station_id,queue_id,start_time,source_structural_hash,source_likes_hash,
        total_track_count,materialized_count,requested_count,last_position,observed_at,updated_at
      ) VALUES(?,?,?,?,?,?,?,?,NULL,?,?)
      ON CONFLICT(station_id) DO UPDATE SET
        queue_id=excluded.queue_id,start_time=excluded.start_time,
        source_structural_hash=excluded.source_structural_hash,
        source_likes_hash=excluded.source_likes_hash,
        total_track_count=excluded.total_track_count,
        materialized_count=CASE
          WHEN sh_queue_materialization_state.queue_id IS excluded.queue_id
            AND sh_queue_materialization_state.start_time IS excluded.start_time
            AND sh_queue_materialization_state.source_structural_hash=excluded.source_structural_hash
          THEN MAX(sh_queue_materialization_state.materialized_count,excluded.materialized_count)
          ELSE excluded.materialized_count
        END,
        requested_count=CASE
          WHEN sh_queue_materialization_state.queue_id IS excluded.queue_id
            AND sh_queue_materialization_state.start_time IS excluded.start_time
            AND sh_queue_materialization_state.source_structural_hash=excluded.source_structural_hash
          THEN MAX(sh_queue_materialization_state.requested_count,excluded.materialized_count)
          ELSE excluded.materialized_count
        END,
        last_position=CASE
          WHEN sh_queue_materialization_state.queue_id IS excluded.queue_id
            AND sh_queue_materialization_state.start_time IS excluded.start_time
            AND sh_queue_materialization_state.source_structural_hash=excluded.source_structural_hash
          THEN sh_queue_materialization_state.last_position
          ELSE NULL
        END,
        observed_at=MAX(sh_queue_materialization_state.observed_at,excluded.observed_at),
        updated_at=excluded.updated_at
      WHERE (excluded.observed_at>=sh_queue_materialization_state.observed_at
        OR (
          sh_queue_materialization_state.queue_id IS excluded.queue_id
          AND sh_queue_materialization_state.start_time IS excluded.start_time
          AND sh_queue_materialization_state.source_structural_hash=excluded.source_structural_hash
        ))
        -- Skip the write when nothing material changed. No reader depends on
        -- observed_at/updated_at freshness (state reads use the hash and
        -- requested_count); a 20-minute checkpoint still advances them.
        AND (
          sh_queue_materialization_state.queue_id IS NOT excluded.queue_id
          OR sh_queue_materialization_state.start_time IS NOT excluded.start_time
          OR sh_queue_materialization_state.source_structural_hash
            IS NOT excluded.source_structural_hash
          OR sh_queue_materialization_state.source_likes_hash
            IS NOT excluded.source_likes_hash
          OR sh_queue_materialization_state.total_track_count
            IS NOT excluded.total_track_count
          OR sh_queue_materialization_state.materialized_count<excluded.materialized_count
          OR sh_queue_materialization_state.requested_count<excluded.materialized_count
          OR excluded.observed_at-sh_queue_materialization_state.observed_at>=1200000
        )`).bind(
      identity.stationId,
      identity.queueId,
      identity.startTime,
      sourceStructuralHash,
      queue?.source_likes_hash || analysis?.source_likes_hash || null,
      total,
      materialized,
      materialized,
      integer(observedAt) ?? Date.now(),
      Date.now()
    ).run();
    return Number(result?.meta?.changes || 0) > 0;
  } catch (error) {
    if (!/no such table/i.test(String(error?.message || ""))) throw error;
    await installStateTable(db);
    return recordQueueMaterialization(db, queue, analysis, observedAt);
  }
}
function expansionRequest(queue, currentPosition, env = {}) {
  const cfg = config(env);
  const total = positiveInteger2(queue?.total_track_count, 0);
  const materialized = positiveInteger2(
    queue?.materialized_track_count,
    Array.isArray(queue?.tracks) ? queue.tracks.length : 0
  );
  const position = integer(currentPosition);
  if (total <= 0 || materialized >= total || position == null || position < 0) return null;
  const remaining = materialized - (position + 1);
  if (remaining > cfg.lowWaterTracks) return null;
  return Math.min(total, Math.max(materialized, position + 1) + cfg.expandTracks);
}
async function updateExpansionRequest(db, queue, requested, currentPosition, observedAt) {
  const identity = queueIdentity(queue);
  const sourceHash = String(queue?.source_structural_hash || "");
  const result = await db.prepare(`UPDATE sh_queue_materialization_state SET
      requested_count=MAX(requested_count,?),last_position=?,
      observed_at=MAX(observed_at,?),updated_at=?
    WHERE station_id=? AND queue_id IS ? AND start_time IS ?
      AND source_structural_hash=?`).bind(
    requested,
    integer(currentPosition),
    integer(observedAt) ?? Date.now(),
    Date.now(),
    identity.stationId,
    identity.queueId,
    identity.startTime,
    sourceHash
  ).run();
  return Number(result?.meta?.changes || 0) > 0;
}
async function requestQueueExpansion(db, queue, currentPosition, observedAt = Date.now(), env = {}) {
  const requested = expansionRequest(queue, currentPosition, env);
  const identity = queueIdentity(queue);
  const sourceHash = String(queue?.source_structural_hash || "");
  if (!db?.prepare || requested == null || identity.stationId == null || !sourceHash) return null;
  try {
    if (await updateExpansionRequest(db, queue, requested, currentPosition, observedAt)) return requested;
    const state = await loadState(db, identity.stationId);
    if (state && !sameGeneration(state, identity, sourceHash)) return null;
    if (!state) await recordQueueMaterialization(db, queue, null, observedAt);
    return await updateExpansionRequest(db, queue, requested, currentPosition, observedAt) ? requested : null;
  } catch (error) {
    if (!/no such table/i.test(String(error?.message || ""))) throw error;
    await installStateTable(db);
    await recordQueueMaterialization(db, queue, null, observedAt);
    return await updateExpansionRequest(db, queue, requested, currentPosition, observedAt) ? requested : null;
  }
}
var DEFAULT_INITIAL_TRACKS, DEFAULT_LOW_WATER_TRACKS, DEFAULT_EXPAND_TRACKS, MAX_TRACKS, QUEUE_MATERIALIZATION_DEFAULTS;
var init_queue_materialization = __esm({
  "src/queue-materialization.js"() {
    init_ingest_claim();
    init_stationhead_playback_config();
    init_shared_utils();
    DEFAULT_INITIAL_TRACKS = 22;
    DEFAULT_LOW_WATER_TRACKS = 5;
    DEFAULT_EXPAND_TRACKS = 10;
    MAX_TRACKS = 200;
    __name(positiveInteger2, "positiveInteger");
    __name(config, "config");
    __name(queueIdentity, "queueIdentity");
    __name(sameGeneration, "sameGeneration");
    __name(installStateTable, "installStateTable");
    __name(loadState, "loadState");
    __name(recordQueueMaterialization, "recordQueueMaterialization");
    __name(expansionRequest, "expansionRequest");
    __name(updateExpansionRequest, "updateExpansionRequest");
    __name(requestQueueExpansion, "requestQueueExpansion");
    QUEUE_MATERIALIZATION_DEFAULTS = Object.freeze({
      initial_tracks: DEFAULT_INITIAL_TRACKS,
      low_water_tracks: DEFAULT_LOW_WATER_TRACKS,
      expand_tracks: DEFAULT_EXPAND_TRACKS
    });
  }
});

// src/minute-enrichment-playback-stages.js
function inlinePipelineEnabled2(env) {
  return enabled(env?.MINUTE_ENRICHMENT_INLINE_PIPELINE_ENABLED);
}
function identityFrom2(body) {
  const channelId = integerOrNull(body?.channel_id);
  const minuteAt = integerOrNull(body?.minute_at);
  const observedAt = integerOrNull(body?.observed_at);
  if (channelId == null || minuteAt == null || observedAt == null) {
    throw new Error("minute enrichment identity is missing");
  }
  return { channelId, minuteAt, observedAt };
}
async function loadPlaybackContext(db, identity) {
  return db.prepare(`SELECT f.id,f.observed_at,f.quality_flags,
      p.channel_id AS playback_channel_id,
      p.session_id AS playback_session_id,
      p.revision_id AS playback_revision_id,
      p.queue_start_time AS playback_queue_start_time,
      p.is_paused AS playback_is_paused,
      p.paused_total_ms AS playback_paused_total_ms,
      p.pause_started_at AS playback_pause_started_at,
      p.last_observed_at AS playback_last_observed_at,
      p.current_position AS playback_current_position
    FROM sh_minute_facts f
    LEFT JOIN sh_playback_current p ON p.channel_id=f.channel_id
    WHERE f.channel_id=? AND f.minute_at=? LIMIT 1`).bind(identity.channelId, identity.minuteAt).first();
}
async function loadCurrentMinute2(db, identity) {
  return db.prepare(`SELECT id,observed_at,quality_flags FROM sh_minute_facts
    WHERE channel_id=? AND minute_at=? LIMIT 1`).bind(identity.channelId, identity.minuteAt).first();
}
function preloadedPlaybackState(current) {
  if (!current || !Object.hasOwn(current, "playback_channel_id")) return void 0;
  if (current.playback_channel_id == null) return null;
  return {
    channel_id: current.playback_channel_id,
    session_id: current.playback_session_id,
    revision_id: current.playback_revision_id,
    queue_start_time: current.playback_queue_start_time,
    is_paused: current.playback_is_paused,
    paused_total_ms: current.playback_paused_total_ms,
    pause_started_at: current.playback_pause_started_at,
    last_observed_at: current.playback_last_observed_at,
    current_position: current.playback_current_position
  };
}
function staleWinner2(current, identity) {
  return integerOrNull(current?.observed_at) !== identity.observedAt;
}
function compactCurrentBiteQueue(queue, position) {
  if (!queue || position == null) return null;
  const tracks = Array.isArray(queue.tracks) ? queue.tracks : EMPTY_TRACKS;
  let sourceTrack = tracks[position];
  if (!sourceTrack || (integerOrNull(sourceTrack.position) ?? position) !== position) {
    sourceTrack = null;
    for (let index = 0; index < tracks.length; index += 1) {
      const candidate = tracks[index];
      if ((integerOrNull(candidate?.position) ?? index) === position) {
        sourceTrack = candidate;
        break;
      }
    }
  }
  return {
    station_id: queue.station_id ?? null,
    queue_id: queue.queue_id ?? null,
    start_time: queue.start_time ?? null,
    total_track_count: integerOrNull(queue.total_track_count) ?? tracks.length,
    materialized_track_count: integerOrNull(queue.materialized_track_count) ?? tracks.length,
    source_structural_hash: queue.source_structural_hash ?? null,
    source_likes_hash: queue.source_likes_hash ?? null,
    tracks: sourceTrack ? [{
      position,
      queue_track_id: sourceTrack.queue_track_id ?? null,
      stationhead_track_id: sourceTrack.stationhead_track_id ?? null,
      spotify_id: sourceTrack.spotify_id ?? null,
      isrc: sourceTrack.isrc ?? null,
      bite_count: sourceTrack.bite_count ?? null
    }] : EMPTY_TRACKS
  };
}
async function sendStage2(env, message, dependencies) {
  if (dependencies.sendStage) {
    await dependencies.sendStage(message);
    return;
  }
  if (!env?.MINUTE_ENRICHMENT_QUEUE?.send) {
    throw new Error("MINUTE_ENRICHMENT_QUEUE binding is missing");
  }
  await env.MINUTE_ENRICHMENT_QUEUE.send(message, JSON_QUEUE_OPTIONS2);
}
function baseIdentityMessage(body, stage) {
  return {
    message_type: "minute-fact-enrichment",
    message_version: 1,
    stage,
    channel_id: body.channel_id,
    station_id: body.station_id,
    minute_at: body.minute_at,
    observed_at: body.observed_at,
    provisional_session_id: body.provisional_session_id,
    revision_id: body.revision_id,
    host_account_id: body.host_account_id,
    host_handle: body.host_handle,
    broadcast_start_time: body.broadcast_start_time,
    is_broadcasting: body.is_broadcasting
  };
}
async function processMinutePlaybackResolve(env, body, dependencies = EMPTY_DEPENDENCIES) {
  const identity = identityFrom2(body);
  const db = env?.MINUTE_DB;
  if (!db?.prepare && !dependencies.loadCurrentMinute) {
    throw new Error("MINUTE_DB binding is missing");
  }
  const loadCurrent = dependencies.loadCurrentMinute || loadPlaybackContext;
  const current = await loadCurrent(db, identity);
  if (staleWinner2(current, identity)) {
    return { skipped: true, reason: "stale-minute-winner", stage: "playback", ...identity };
  }
  const revisionId = integerOrNull(body.revision_id);
  if (revisionId == null) throw new Error("minute playback revision id is missing");
  const previous = preloadedPlaybackState(current);
  const updatePlayback = dependencies.updatePlaybackState || updatePlaybackState;
  const playback = await updatePlayback(db, {
    channelId: identity.channelId,
    sessionId: body.provisional_session_id,
    revisionId,
    queueStartTime: body.queue_start_time,
    observedAt: identity.observedAt,
    isPaused: body.is_paused,
    ...previous !== void 0 ? { previous } : {}
  });
  const position = integerOrNull(playback?.current_position);
  const trackId = integerOrNull(playback?.current_track_id);
  const message = {
    ...baseIdentityMessage(body, PLAYBACK_PATCH_STAGE),
    queue: compactCurrentBiteQueue(body.queue, position),
    playback: {
      current_position: position,
      current_track_id: trackId,
      current_schedule_valid: Number(playback?.current_schedule_valid || 0),
      delayed: playback?.delayed === true
    }
  };
  if (inlinePipelineEnabled2(env)) {
    const runPatch = dependencies.processPatch || processMinutePlaybackPatch;
    const result = await runPatch(env, message, {
      ...dependencies,
      loadCurrentMinute: /* @__PURE__ */ __name(async () => current, "loadCurrentMinute")
    });
    return {
      ...result,
      playback_inlined: true,
      playback_patch_deferred: false
    };
  }
  await sendStage2(env, message, dependencies);
  return {
    skipped: false,
    pending: true,
    stage: "playback",
    ...identity,
    queue_position: position,
    track_id: trackId,
    playback_patch_deferred: true
  };
}
async function patchPlaybackResult(db, current, identity, playback) {
  const factId = integerOrNull(current?.id);
  if (factId == null) throw new Error("minute enrichment fact id is missing");
  const trackId = integerOrNull(playback?.current_track_id);
  const position = integerOrNull(playback?.current_position);
  let flags = integerOrNull(current?.quality_flags) || 0;
  if (trackId == null) {
    flags |= FACT_QUALITY_FLAGS.TRACK_UNKNOWN;
    flags &= ~FACT_QUALITY_FLAGS.TRACK_INFERRED;
  } else {
    flags &= ~FACT_QUALITY_FLAGS.TRACK_UNKNOWN;
    flags |= FACT_QUALITY_FLAGS.TRACK_INFERRED;
  }
  if (playback?.delayed) flags |= FACT_QUALITY_FLAGS.DELAYED_PAYLOAD;
  const confidenceCode = trackId == null ? 0 : playback?.delayed ? 60 : 90;
  const detectionCode = trackId == null ? TRACK_DETECTION_METHOD_CODES.unknown : TRACK_DETECTION_METHOD_CODES.queue_inferred;
  const qualityCode = Math.round(qualityScore(flags) * 100);
  await db.prepare(`UPDATE sh_minute_facts SET
      track_detection_code=?,track_confidence_code=?,schedule_valid=?,
      quality_score_code=?,quality_flags=?,queue_position_patch=?
    WHERE id=? AND observed_at=? AND source_code=?
      AND (track_detection_code IS NOT ?
        OR track_confidence_code IS NOT ?
        OR schedule_valid IS NOT ?
        OR quality_score_code IS NOT ?
        OR quality_flags IS NOT ?
        OR queue_position_patch IS NOT ?)`).bind(
    detectionCode,
    confidenceCode,
    Number(playback?.current_schedule_valid || 0),
    qualityCode,
    flags,
    position,
    factId,
    identity.observedAt,
    MINUTE_FACT_SOURCE_CODES.live_collector,
    detectionCode,
    confidenceCode,
    Number(playback?.current_schedule_valid || 0),
    qualityCode,
    flags,
    position
  ).run();
  return { trackId, position };
}
function expansionProbePosition(queue, position) {
  const current = integerOrNull(position);
  if (current != null) return current;
  const total = integerOrNull(queue?.total_track_count);
  const materialized = integerOrNull(queue?.materialized_track_count) ?? (Array.isArray(queue?.tracks) ? queue.tracks.length : null);
  if (total == null || materialized == null || materialized <= 0 || materialized >= total) return null;
  return materialized - 1;
}
async function maybeRequestExpansion(env, body, position, identity, dependencies) {
  if (!body.queue) return null;
  const probePosition = expansionProbePosition(body.queue, position);
  if (probePosition == null) return null;
  const request = dependencies.requestQueueExpansion || requestQueueExpansion;
  try {
    return await request(
      env?.BUDDIES_DB,
      body.queue,
      probePosition,
      identity.observedAt,
      env
    );
  } catch (error) {
    console.warn(JSON.stringify({
      event: "queue_materialization_expand_failed",
      revision_id: integerOrNull(body.revision_id),
      queue_position: integerOrNull(position),
      expansion_probe_position: probePosition,
      error: String(error?.message || error).slice(0, 500)
    }));
    return null;
  }
}
async function processMinutePlaybackPatch(env, body, dependencies = EMPTY_DEPENDENCIES) {
  const identity = identityFrom2(body);
  const db = env?.MINUTE_DB;
  if (!db?.prepare && !dependencies.loadCurrentMinute) {
    throw new Error("MINUTE_DB binding is missing");
  }
  const loadCurrent = dependencies.loadCurrentMinute || loadCurrentMinute2;
  const current = await loadCurrent(db, identity);
  if (staleWinner2(current, identity)) {
    return { skipped: true, reason: "stale-minute-winner", stage: PLAYBACK_PATCH_STAGE, ...identity };
  }
  const playback = body?.playback || {};
  const patch = dependencies.patchPlaybackResult || patchPlaybackResult;
  const patched = await patch(db, current, identity, playback);
  const expansionRequested = await maybeRequestExpansion(
    env,
    body,
    patched.position,
    identity,
    dependencies
  );
  const message = {
    ...baseIdentityMessage(body, "identity"),
    queue: compactCurrentBiteQueue(body.queue, patched.position),
    queue_position: patched.position,
    track_id: patched.trackId
  };
  if (inlinePipelineEnabled2(env)) {
    const runIdentity = dependencies.processIdentity || processMinuteIdentitySession;
    const result = await runIdentity(env, message, {
      ...dependencies,
      loadCurrentMinute: /* @__PURE__ */ __name(async () => current, "loadCurrentMinute")
    });
    return {
      ...result,
      playback_patch_inlined: true,
      identity_deferred: false,
      requested_materialized_tracks: expansionRequested
    };
  }
  await sendStage2(env, message, dependencies);
  return {
    skipped: false,
    pending: true,
    stage: PLAYBACK_PATCH_STAGE,
    ...identity,
    queue_position: patched.position,
    track_id: patched.trackId,
    requested_materialized_tracks: expansionRequested
  };
}
var PLAYBACK_PATCH_STAGE, EMPTY_TRACKS, JSON_QUEUE_OPTIONS2;
var init_minute_enrichment_playback_stages = __esm({
  "src/minute-enrichment-playback-stages.js"() {
    init_minute_facts_store();
    init_minute_facts_track_descriptor();
    init_minute_enrichment_identity_stages();
    init_minute_facts_legacy_revision();
    init_queue_materialization();
    init_shared_utils();
    PLAYBACK_PATCH_STAGE = "playback-patch";
    EMPTY_TRACKS = Object.freeze([]);
    JSON_QUEUE_OPTIONS2 = Object.freeze({ contentType: "json" });
    __name(inlinePipelineEnabled2, "inlinePipelineEnabled");
    __name(identityFrom2, "identityFrom");
    __name(loadPlaybackContext, "loadPlaybackContext");
    __name(loadCurrentMinute2, "loadCurrentMinute");
    __name(preloadedPlaybackState, "preloadedPlaybackState");
    __name(staleWinner2, "staleWinner");
    __name(compactCurrentBiteQueue, "compactCurrentBiteQueue");
    __name(sendStage2, "sendStage");
    __name(baseIdentityMessage, "baseIdentityMessage");
    __name(processMinutePlaybackResolve, "processMinutePlaybackResolve");
    __name(patchPlaybackResult, "patchPlaybackResult");
    __name(expansionProbePosition, "expansionProbePosition");
    __name(maybeRequestExpansion, "maybeRequestExpansion");
    __name(processMinutePlaybackPatch, "processMinutePlaybackPatch");
  }
});

// src/sampled-success-log.js
function positiveInteger3(value, fallback) {
  const parsed = Math.trunc(Number(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
function sampledSuccessDue(timestamp2, periodMinutes = DEFAULT_PERIOD_MINUTES, offsetMinutes = 0) {
  const minute = Math.floor(Number(timestamp2) / MINUTE_MS);
  if (!Number.isFinite(minute)) return false;
  const period = positiveInteger3(periodMinutes, DEFAULT_PERIOD_MINUTES);
  const offset = (Math.trunc(Number(offsetMinutes) || 0) % period + period) % period;
  return ((minute - offset) % period + period) % period === 0;
}
function logSampledSuccess(payload, timestamp2 = payload?.observed_at, periodMinutes = DEFAULT_PERIOD_MINUTES, offsetMinutes = 0) {
  if (!sampledSuccessDue(timestamp2, periodMinutes, offsetMinutes)) return false;
  console.log(JSON.stringify(payload));
  return true;
}
var DEFAULT_PERIOD_MINUTES;
var init_sampled_success_log = __esm({
  "src/sampled-success-log.js"() {
    init_shared_utils();
    DEFAULT_PERIOD_MINUTES = 60;
    __name(positiveInteger3, "positiveInteger");
    __name(sampledSuccessDue, "sampledSuccessDue");
    __name(logSampledSuccess, "logSampledSuccess");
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
function sanitizeQueueTrackMetadata(queue) {
  if (!Array.isArray(queue?.tracks) || !queue.tracks.length) return queue;
  let changed = false;
  const tracks = queue.tracks.map((track) => {
    if (!track || typeof track !== "object") return track;
    const resolved = resolvedTrackMetadata(track);
    const rawSpotifyId = normalizedText(track.spotify_id);
    const rawTitle = normalizedText(track.title);
    const rawArtist = normalizedText(track.artist);
    const spotifyId = resolved.spotifyId || null;
    const title = resolved.title || null;
    const artist = resolved.artist || null;
    const displayTitle = resolved.displayTitle || null;
    const spotifyChanged = spotifyId !== (rawSpotifyId || null);
    const titleChanged = title !== (rawTitle || null);
    const artistChanged = artist !== (rawArtist || null);
    const displayChanged = displayTitle !== (normalizedText(track.display_title) || null);
    if (!spotifyChanged && !titleChanged && !artistChanged && !displayChanged) return track;
    changed = true;
    const hasSpotifyId = Object.prototype.hasOwnProperty.call(track, "spotify_id");
    const hasDisplayTitle = Object.prototype.hasOwnProperty.call(track, "display_title");
    return {
      ...track,
      ...spotifyId || hasSpotifyId ? { spotify_id: spotifyId } : {},
      title,
      artist,
      ...displayTitle || hasDisplayTitle ? { display_title: displayTitle } : {}
    };
  });
  return changed ? { ...queue, tracks } : queue;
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
    __name(sanitizeQueueTrackMetadata, "sanitizeQueueTrackMetadata");
    __name(sanitizeMetadataRow, "sanitizeMetadataRow");
  }
});

// src/track-title-artist-identity.js
function normalizedIsrc3(value) {
  const normalized = String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(normalized) ? normalized : null;
}
function normalizedName(value, type) {
  const usable = type === "title" ? trackTitleValue(value) : trackArtistValue(value);
  if (!usable) return null;
  return usable.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}
function trackTitleArtistKey(value) {
  const title = normalizedName(value?.title, "title");
  const artist = normalizedName(value?.artist, "artist");
  return title && artist ? `${title}${artist}` : null;
}
function titleVariants(tracks, limit) {
  const result = /* @__PURE__ */ new Set();
  for (const track of tracks || []) {
    if (result.size >= limit * 2) break;
    const title = trackTitleValue(track?.title);
    const artist = trackArtistValue(track?.artist);
    if (!title || !artist) continue;
    if (text(track?.spotify_id) || normalizedIsrc3(track?.isrc)) continue;
    result.add(title);
    result.add(title.normalize("NFKC"));
  }
  return [...result].filter(Boolean).slice(0, limit * 2);
}
function placeholders(count) {
  return Array.from({ length: count }, () => "?").join(",");
}
function missingSchema(error) {
  return /no such table|no such column/i.test(String(error?.message || error));
}
async function safeRows(db, sql, bindings) {
  if (!db?.prepare || !bindings.length) return [];
  try {
    const statement = db.prepare(sql).bind(...bindings);
    if (typeof statement?.all !== "function") return [];
    const result = await statement.all();
    return result?.results || [];
  } catch (error) {
    if (missingSchema(error)) return [];
    throw error;
  }
}
async function primaryCandidateRows(db, titles) {
  const rows = [];
  for (let offset = 0; offset < titles.length; offset += QUERY_BINDING_CHUNK_SIZE) {
    const part = titles.slice(offset, offset + QUERY_BINDING_CHUNK_SIZE);
    const marks = placeholders(part.length);
    const where = `WHERE title IS NOT NULL AND artist IS NOT NULL
        AND TRIM(title) COLLATE NOCASE IN (${marks})`;
    rows.push(...await safeRows(db, `SELECT spotify_id,isrc,title,artist,
        NULL AS thumbnail_url,last_seen_at AS fetched_at
      FROM sh_tracks ${where}`, part));
    rows.push(...await safeRows(db, `SELECT spotify_id,isrc,title,artist,
        thumbnail_url,metadata_fetched_at AS fetched_at
      FROM sh_track_dictionary ${where}`, part));
  }
  return rows;
}
async function canonicalCandidateRows(db, titles) {
  return primaryCandidateRows(db, titles);
}
async function fallbackTitleCandidateRows(db, titles) {
  const rows = [];
  for (let offset = 0; offset < titles.length; offset += QUERY_BINDING_CHUNK_SIZE) {
    const part = titles.slice(offset, offset + QUERY_BINDING_CHUNK_SIZE);
    const marks = placeholders(part.length);
    const where = `WHERE title IS NOT NULL AND artist IS NOT NULL
        AND TRIM(title) COLLATE NOCASE IN (${marks})`;
    rows.push(...await safeRows(db, `SELECT spotify_id,isrc,title,artist,
        thumbnail_url,fetched_at
      FROM sh_track_metadata ${where}`, part));
    rows.push(...await safeRows(db, `SELECT NULL AS spotify_id,isrc,title,artist,
        thumbnail_url,fetched_at
      FROM sh_isrc_metadata ${where}`, part));
  }
  return rows;
}
async function metadataRowsByIdentity(db, resolvedRows) {
  const spotifyIds = [...new Set((resolvedRows || []).filter((row) => !text(row?.thumbnail_url)).map((row) => text(row?.spotify_id)).filter(Boolean))];
  const isrcs = [...new Set((resolvedRows || []).filter((row) => !text(row?.thumbnail_url)).map((row) => normalizedIsrc3(row?.isrc)).filter(Boolean))];
  const rows = [];
  for (let offset = 0; offset < spotifyIds.length; offset += QUERY_BINDING_CHUNK_SIZE) {
    const part = spotifyIds.slice(offset, offset + QUERY_BINDING_CHUNK_SIZE);
    rows.push(...await safeRows(db, `SELECT spotify_id,isrc,title,artist,
        thumbnail_url,fetched_at
      FROM sh_track_metadata
      WHERE spotify_id IN (${placeholders(part.length)})`, part));
  }
  for (let offset = 0; offset < isrcs.length; offset += QUERY_BINDING_CHUNK_SIZE) {
    const part = isrcs.slice(offset, offset + QUERY_BINDING_CHUNK_SIZE);
    rows.push(...await safeRows(db, `SELECT NULL AS spotify_id,isrc,title,artist,
        thumbnail_url,fetched_at
      FROM sh_isrc_metadata
      WHERE isrc IN (${placeholders(part.length)})`, part));
  }
  return rows;
}
function requestedKeys(tracks, limit) {
  const result = /* @__PURE__ */ new Map();
  for (const track of tracks || []) {
    if (result.size >= limit) break;
    if (text(track?.spotify_id) || normalizedIsrc3(track?.isrc)) continue;
    const key = trackTitleArtistKey(track);
    if (!key || result.has(key)) continue;
    result.set(key, {
      title: trackTitleValue(track?.title),
      artist: trackArtistValue(track?.artist)
    });
  }
  return result;
}
function resolveRows(tracks, rows, limit) {
  const requested = requestedKeys(tracks, limit);
  if (!requested.size) return [];
  const candidates = /* @__PURE__ */ new Map();
  for (const row of rows || []) {
    const key = trackTitleArtistKey(row);
    if (!key || !requested.has(key)) continue;
    if (!candidates.has(key)) candidates.set(key, []);
    candidates.get(key).push(row);
  }
  const resolved = [];
  for (const [key, request] of requested) {
    const matches = candidates.get(key) || [];
    const spotifyIds = new Set(matches.map((row) => text(row?.spotify_id)).filter(Boolean));
    const isrcs = new Set(matches.map((row) => normalizedIsrc3(row?.isrc)).filter(Boolean));
    const spotifyId = spotifyIds.size === 1 ? [...spotifyIds][0] : null;
    const isrc = isrcs.size === 1 ? [...isrcs][0] : null;
    if (!spotifyId && !isrc) continue;
    const compatible = matches.filter((row) => {
      const rowSpotify = text(row?.spotify_id);
      const rowIsrc = normalizedIsrc3(row?.isrc);
      return (!spotifyId || !rowSpotify || rowSpotify === spotifyId) && (!isrc || !rowIsrc || rowIsrc === isrc);
    }).sort((left, right) => {
      const leftScore = Number(Boolean(left?.thumbnail_url)) * 1e6 + Number(left?.fetched_at || 0);
      const rightScore = Number(Boolean(right?.thumbnail_url)) * 1e6 + Number(right?.fetched_at || 0);
      return rightScore - leftScore;
    });
    const best = compatible[0] || matches[0] || {};
    resolved.push({
      title: request.title,
      artist: request.artist,
      spotify_id: spotifyId,
      isrc,
      thumbnail_url: text(best?.thumbnail_url),
      fetched_at: Number(best?.fetched_at || 0) || null,
      title_artist_identity: key
    });
  }
  return resolved;
}
async function loadTitleArtistIdentityRows(databases, tracks, limit = 80, { canonicalOnly = false } = {}) {
  const boundedLimit = Math.max(1, Math.trunc(Number(limit) || 80));
  const titles = titleVariants(tracks, boundedLimit);
  if (!titles.length) return [];
  const sources = Array.isArray(databases) ? databases : [databases];
  const uniqueSources = [];
  const seen = /* @__PURE__ */ new Set();
  for (const db of sources) {
    if (!db || seen.has(db)) continue;
    seen.add(db);
    uniqueSources.push(db);
  }
  if (canonicalOnly) {
    const canonicalRows = [];
    for (const db of uniqueSources) canonicalRows.push(...await canonicalCandidateRows(db, titles));
    return resolveRows(tracks, canonicalRows, boundedLimit);
  }
  const primaryRows = [];
  for (const db of uniqueSources) primaryRows.push(...await primaryCandidateRows(db, titles));
  const primaryResolved = resolveRows(tracks, primaryRows, boundedLimit);
  const identityMetadataRows = [];
  for (const db of uniqueSources) {
    identityMetadataRows.push(...await metadataRowsByIdentity(db, primaryResolved));
  }
  const indexedRows = [...primaryRows, ...identityMetadataRows];
  const indexedResolved = resolveRows(tracks, indexedRows, boundedLimit);
  const identifiedTracks = attachTitleArtistIdentity(tracks, indexedResolved);
  const unresolvedTitles = titleVariants(identifiedTracks, boundedLimit);
  if (!unresolvedTitles.length) return indexedResolved;
  const fallbackRows = [];
  for (const db of uniqueSources) {
    fallbackRows.push(...await fallbackTitleCandidateRows(db, unresolvedTitles));
  }
  return resolveRows(tracks, [...indexedRows, ...fallbackRows], boundedLimit);
}
function attachTitleArtistIdentity(tracks, rows = []) {
  if (!Array.isArray(tracks) || !tracks.length || !rows.length) return tracks;
  const byKey = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const key = row?.title_artist_identity || trackTitleArtistKey(row);
    if (key) byKey.set(key, row);
  }
  let changed = false;
  const result = tracks.map((track) => {
    if (!track || typeof track !== "object") return track;
    if (text(track.spotify_id) || normalizedIsrc3(track.isrc)) return track;
    const row = byKey.get(trackTitleArtistKey(track));
    if (!row) return track;
    const spotifyId = text(row.spotify_id);
    const isrc = normalizedIsrc3(row.isrc);
    const thumbnailUrl = text(track.thumbnail_url) || text(row.thumbnail_url);
    if (!spotifyId && !isrc && thumbnailUrl === text(track.thumbnail_url)) return track;
    changed = true;
    return {
      ...track,
      ...spotifyId ? { spotify_id: spotifyId } : {},
      ...isrc ? { isrc } : {},
      ...thumbnailUrl ? { thumbnail_url: thumbnailUrl } : {}
    };
  });
  return changed ? result : tracks;
}
var QUERY_BINDING_CHUNK_SIZE;
var init_track_title_artist_identity = __esm({
  "src/track-title-artist-identity.js"() {
    init_track_metadata_quality();
    init_shared_utils();
    QUERY_BINDING_CHUNK_SIZE = 79;
    __name(normalizedIsrc3, "normalizedIsrc");
    __name(normalizedName, "normalizedName");
    __name(trackTitleArtistKey, "trackTitleArtistKey");
    __name(titleVariants, "titleVariants");
    __name(placeholders, "placeholders");
    __name(missingSchema, "missingSchema");
    __name(safeRows, "safeRows");
    __name(primaryCandidateRows, "primaryCandidateRows");
    __name(canonicalCandidateRows, "canonicalCandidateRows");
    __name(fallbackTitleCandidateRows, "fallbackTitleCandidateRows");
    __name(metadataRowsByIdentity, "metadataRowsByIdentity");
    __name(requestedKeys, "requestedKeys");
    __name(resolveRows, "resolveRows");
    __name(loadTitleArtistIdentityRows, "loadTitleArtistIdentityRows");
    __name(attachTitleArtistIdentity, "attachTitleArtistIdentity");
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
  const headers = new Headers(init?.headers || input?.headers || void 0);
  return { minute: Math.floor(now / 6e4), key: [method, url.toString(), body, headers.get("sth-device-uid") || "", headers.get("authorization") || ""].join("\n") };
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
  const cache2 = /* @__PURE__ */ new Map();
  let minute = null;
  const wrapped = /* @__PURE__ */ __name(async (input, init = {}) => {
    const request = cacheable(input, init, Number(nowFn()) || Date.now());
    if (!request) return nativeFetch(input, init);
    if (minute !== request.minute) {
      cache2.clear();
      minute = request.minute;
    }
    const existing = cache2.get(request.key);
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
    while (cache2.size >= MAX) cache2.delete(cache2.keys().next().value);
    cache2.set(request.key, snapshot);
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
var track_metadata_exports = {};
__export(track_metadata_exports, {
  enrichTracks: () => enrichTracks,
  fetchTrackMetadata: () => fetchTrackMetadata,
  isrcMetadataRepairRows: () => isrcMetadataRepairRows,
  metadataNeedsRefresh: () => metadataNeedsRefresh,
  metadataRepairCandidates: () => metadataRepairCandidates,
  resetTrackMetadataQueueCache: () => resetTrackMetadataQueueCache
});
function pruneCache() {
  while (metadataCache.size > CACHE_MAX) {
    metadataCache.delete(metadataCache.keys().next().value);
  }
}
function normalizedIsrc4(value) {
  return String(value || "").trim().toUpperCase() || null;
}
function cacheMetadataState(spotifyId, expiresAt, row = null) {
  const previous = metadataCache.get(spotifyId);
  metadataCache.delete(spotifyId);
  metadataCache.set(spotifyId, { expiresAt, row: row || previous?.row || null });
  pruneCache();
}
function metadataStateCached(spotifyId, now = Date.now()) {
  const cached = metadataCache.get(spotifyId);
  if (!cached || cached.expiresAt <= now) {
    if (cached) metadataCache.delete(spotifyId);
    return false;
  }
  metadataCache.delete(spotifyId);
  metadataCache.set(spotifyId, cached);
  return cached;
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
        isrc: normalizedIsrc4(track?.isrc),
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
    isrc: normalizedIsrc4(track?.isrc),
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
function presentationComplete(value, spotifyId = "") {
  const title = String(value?.title || "").trim();
  const artist = String(value?.artist || "").trim();
  return Boolean(
    title && artist && title !== spotifyId && artist !== spotifyId && !/^JP[A-Z0-9]{8,}$/i.test(artist)
  );
}
function completeMetadata(value, spotifyId = "") {
  const thumbnailUrl = String(value?.thumbnail_url || "").trim();
  return presentationComplete(value, spotifyId) && Boolean(thumbnailUrl);
}
function metadataNeedsRefresh(value, spotifyId = "", now = Date.now()) {
  if (completeMetadata(value, spotifyId)) return false;
  const fetchedAt = Number(value?.fetched_at || 0);
  if (!Number.isFinite(fetchedAt) || fetchedAt <= 0) return true;
  const retryMs = presentationComplete(value, spotifyId) ? RETRY_MS : FAILURE_RETRY_MS;
  return now - fetchedAt >= retryMs;
}
function isrcMetadataRepairRows(rows, now = Date.now()) {
  return (rows || []).filter((row) => completeMetadata(row, row?.spotify_id)).map((row) => ({
    spotify_id: String(row.spotify_id),
    isrc: normalizedIsrc4(row.isrc),
    title: String(row.title).trim(),
    artist: String(row.artist).trim(),
    display_title: `${String(row.title).trim()} \u2014 ${String(row.artist).trim()}`,
    thumbnail_url: row.thumbnail_url || null,
    spotify_url: `https://open.spotify.com/track/${encodeURIComponent(row.spotify_id)}`,
    source: "isrc_peer",
    fetched_at: now,
    raw: {
      resolved_from_spotify_id: row.peer_spotify_id || null,
      isrc: row.isrc || null
    }
  }));
}
function isrcCandidates(tracks) {
  const unique2 = /* @__PURE__ */ new Map();
  for (const track of tracks) {
    const spotifyId = String(track?.spotify_id || "").trim();
    const isrc = String(track?.isrc || "").trim().toUpperCase();
    if (spotifyId && isrc) unique2.set(spotifyId, { spotifyId, isrc });
  }
  return [...unique2.values()];
}
function metadataRepairCandidates(tracks, configuredLimit) {
  const limit = Math.max(0, Math.floor(Number(configuredLimit) || 0));
  return limit > 0 ? (tracks || []).slice(0, limit) : [];
}
async function repairMetadataFromIsrc(db, tracks, now) {
  const candidates = isrcCandidates(tracks);
  if (!candidates.length) return /* @__PURE__ */ new Set();
  const valuesSql = candidates.map(() => "(?, ?)").join(",");
  const bindings = candidates.flatMap((candidate) => [candidate.spotifyId, candidate.isrc]);
  const result = await db.prepare(`WITH candidates(spotify_id,isrc) AS (
      VALUES ${valuesSql}
    ), ranked AS (
      SELECT candidates.spotify_id,candidates.isrc,
        peer.spotify_id AS peer_spotify_id,
        metadata.title,metadata.artist,metadata.thumbnail_url,
        ROW_NUMBER() OVER (
          PARTITION BY candidates.spotify_id
          ORDER BY peer.observed_at DESC,metadata.fetched_at DESC
        ) AS row_rank
      FROM candidates
      JOIN sh_queue_items peer
        ON peer.isrc=candidates.isrc
       AND peer.spotify_id IS NOT NULL
       AND peer.spotify_id<>''
       AND peer.spotify_id<>candidates.spotify_id
      JOIN sh_track_metadata metadata ON metadata.spotify_id=peer.spotify_id
      WHERE metadata.title IS NOT NULL AND metadata.title<>''
        AND metadata.artist IS NOT NULL AND metadata.artist<>''
        AND metadata.title<>metadata.spotify_id
        AND metadata.artist<>metadata.spotify_id
        AND metadata.artist NOT GLOB 'JP[A-Z0-9]*'
    )
    SELECT spotify_id,isrc,peer_spotify_id,title,artist,thumbnail_url
    FROM ranked WHERE row_rank=1`).bind(...bindings).all();
  const repairs = isrcMetadataRepairRows(result.results || [], now);
  if (repairs.length) {
    await db.batch(repairs.map((row) => db.prepare(`INSERT INTO sh_track_metadata(
        spotify_id,isrc,title,artist,display_title,thumbnail_url,spotify_url,
        source,fetched_at,raw_json
      ) VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(spotify_id) DO UPDATE SET
        isrc=COALESCE(excluded.isrc,sh_track_metadata.isrc),
        title=excluded.title,
        artist=excluded.artist,
        display_title=excluded.display_title,
        thumbnail_url=COALESCE(excluded.thumbnail_url,sh_track_metadata.thumbnail_url),
        spotify_url=excluded.spotify_url,
        source=excluded.source,
        fetched_at=MAX(excluded.fetched_at,sh_track_metadata.fetched_at),
        raw_json=excluded.raw_json
      WHERE sh_track_metadata.title IS NULL
         OR sh_track_metadata.title=''
         OR sh_track_metadata.artist IS NULL
         OR sh_track_metadata.artist=''
         OR sh_track_metadata.title=sh_track_metadata.spotify_id
         OR sh_track_metadata.artist=sh_track_metadata.spotify_id
         OR sh_track_metadata.artist GLOB 'JP[A-Z0-9]*'`).bind(
      row.spotify_id,
      row.isrc,
      row.title,
      row.artist,
      row.display_title,
      row.thumbnail_url,
      row.spotify_url,
      row.source,
      row.fetched_at,
      JSON.stringify(row.raw)
    )));
  }
  return repairs;
}
function resetTrackMetadataQueueCache() {
  metadataCache.clear();
}
async function enrichTracks(env, ingestFn, queue, observedAt, config2) {
  const unique2 = /* @__PURE__ */ new Map();
  for (const track of queue?.tracks || []) {
    if (track?.spotify_id) unique2.set(String(track.spotify_id), track);
  }
  const candidates = [...unique2.values()];
  const withDetails = config2?.returnDetails === true;
  if (!candidates.length) return withDetails ? { saved: 0, rows: [] } : 0;
  const now = Date.now();
  const cachedRows = [];
  const uncached = [];
  for (const track of candidates) {
    const cached = metadataStateCached(String(track.spotify_id), now);
    if (cached) {
      if (cached.row) cachedRows.push(cached.row);
    } else {
      uncached.push(track);
    }
  }
  if (!uncached.length) return withDetails ? { saved: 0, rows: cachedRows } : 0;
  const spotifyIds = uncached.map((track) => String(track.spotify_id));
  const placeholders5 = spotifyIds.map(() => "?").join(",");
  const stored = await env.DB.prepare(`SELECT spotify_id,isrc,title,artist,thumbnail_url,fetched_at
    FROM sh_track_metadata WHERE spotify_id IN (${placeholders5})`).bind(...spotifyIds).all();
  const storedById = new Map((stored.results || []).map((item) => [String(item.spotify_id), item]));
  const detailRows = new Map(cachedRows.map((row) => [String(row.spotify_id), row]));
  for (const row of stored.results || []) detailRows.set(String(row.spotify_id), row);
  const complete = /* @__PURE__ */ new Set();
  for (const item of stored.results || []) {
    const spotifyId = String(item.spotify_id);
    if (completeMetadata(item, spotifyId)) {
      complete.add(spotifyId);
      cacheMetadataState(spotifyId, now + COMPLETE_CACHE_MS, item);
    }
  }
  const unresolved = uncached.filter((track) => !complete.has(String(track.spotify_id)));
  const metadataLimit = Math.max(0, Math.floor(Number(config2.metadataLimit ?? 3) || 0));
  const repairLimit = config2.metadataRepairLimit == null ? metadataLimit : Math.max(0, Math.floor(Number(config2.metadataRepairLimit) || 0));
  const repairCandidates = metadataRepairCandidates(unresolved, repairLimit);
  if (repairCandidates.length) {
    const repaired = await repairMetadataFromIsrc(env.DB, repairCandidates, now);
    for (const item of repaired) {
      const spotifyId = String(item.spotify_id);
      complete.add(spotifyId);
      detailRows.set(spotifyId, item);
      cacheMetadataState(spotifyId, now + COMPLETE_CACHE_MS, item);
    }
  }
  const retryable2 = unresolved.filter((track) => {
    const spotifyId = String(track.spotify_id);
    if (complete.has(spotifyId)) return false;
    const storedItem = storedById.get(spotifyId);
    if (!metadataNeedsRefresh(storedItem, spotifyId, now)) {
      const fetchedAt = Number(storedItem?.fetched_at || now);
      const retryMs = presentationComplete(storedItem, spotifyId) ? RETRY_MS : FAILURE_RETRY_MS;
      cacheMetadataState(spotifyId, Math.max(now + 6e4, fetchedAt + retryMs), storedItem);
      return false;
    }
    return true;
  });
  if (!retryable2.length || metadataLimit <= 0) {
    return withDetails ? { saved: 0, rows: [...detailRows.values()] } : 0;
  }
  const missing = retryable2.slice(0, metadataLimit);
  const metadata = [];
  const failedIds = [];
  for (const track of missing) {
    const item = await fetchTrackMetadata(track, config2);
    if (!item) {
      failedIds.push(String(track.spotify_id));
      continue;
    }
    metadata.push(item);
  }
  if (metadata.length) {
    await ingestFn(env, "track_metadata", { tracks: metadata }, observedAt);
    for (const item of metadata) {
      const spotifyId = String(item.spotify_id);
      cacheMetadataState(
        spotifyId,
        completeMetadata(item, spotifyId) ? now + COMPLETE_CACHE_MS : presentationComplete(item, spotifyId) ? now + RETRY_MS : now + FAILURE_RETRY_MS,
        item
      );
      detailRows.set(spotifyId, item);
    }
  }
  for (const spotifyId of failedIds) {
    cacheMetadataState(spotifyId, now + FAILURE_RETRY_MS, storedById.get(spotifyId));
  }
  return withDetails ? { saved: metadata.length, rows: [...detailRows.values()] } : metadata.length;
}
var COMPLETE_CACHE_MS, RETRY_MS, FAILURE_RETRY_MS, CACHE_MAX, metadataCache;
var init_track_metadata = __esm({
  "src/track-metadata.js"() {
    init_shared_utils();
    init_request_signal();
    COMPLETE_CACHE_MS = 6 * 60 * 60 * 1e3;
    RETRY_MS = 24 * 60 * 60 * 1e3;
    FAILURE_RETRY_MS = 15 * 60 * 1e3;
    CACHE_MAX = 512;
    metadataCache = /* @__PURE__ */ new Map();
    __name(pruneCache, "pruneCache");
    __name(normalizedIsrc4, "normalizedIsrc");
    __name(cacheMetadataState, "cacheMetadataState");
    __name(metadataStateCached, "metadataStateCached");
    __name(decodeHtmlEntities, "decodeHtmlEntities");
    __name(htmlAttributeContent, "htmlAttributeContent");
    __name(spotifyPageMetadata, "spotifyPageMetadata");
    __name(fetchSpotifyPage, "fetchSpotifyPage");
    __name(fetchTrackMetadata, "fetchTrackMetadata");
    __name(presentationComplete, "presentationComplete");
    __name(completeMetadata, "completeMetadata");
    __name(metadataNeedsRefresh, "metadataNeedsRefresh");
    __name(isrcMetadataRepairRows, "isrcMetadataRepairRows");
    __name(isrcCandidates, "isrcCandidates");
    __name(metadataRepairCandidates, "metadataRepairCandidates");
    __name(repairMetadataFromIsrc, "repairMetadataFromIsrc");
    __name(resetTrackMetadataQueueCache, "resetTrackMetadataQueueCache");
    __name(enrichTracks, "enrichTracks");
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

// src/collector-failure.js
function text2(value) {
  return String(value ?? "").trim();
}
function sanitizeFailureDetail(value) {
  return text2(value).replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]").replace(/authorization["'=:\s]+[A-Za-z0-9._~+/=-]+/gi, "authorization=[redacted]").replace(/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[jwt-redacted]").replace(/\bre_[A-Za-z0-9_-]{12,}\b/g, "[api-key-redacted]").slice(0, 800);
}
var FAILURE_STATE_REVALIDATE_MS;
var init_collector_failure = __esm({
  "src/collector-failure.js"() {
    init_shared_utils();
    FAILURE_STATE_REVALIDATE_MS = 60 * 6e4;
    __name(text2, "text");
    __name(sanitizeFailureDetail, "sanitizeFailureDetail");
  }
});

// src/collector-config.js
var collector_config_exports = {};
__export(collector_config_exports, {
  API_BASE: () => API_BASE,
  DEFAULT_USER_AGENT: () => DEFAULT_USER_AGENT,
  STATIONHEAD_AUTH_PAGE_URL: () => STATIONHEAD_AUTH_PAGE_URL,
  configFromEnv: () => configFromEnv,
  firstDefined: () => firstDefined,
  shHeaders: () => shHeaders,
  shJson: () => shJson,
  snapshotPersistenceDue: () => snapshotPersistenceDue
});
function snapshotPersistenceIntervalMs(env) {
  const parsed = Number(env?.SNAPSHOT_PERSIST_INTERVAL_MS);
  if (!Number.isFinite(parsed) || parsed < MINUTE_MS) return MINUTE_MS;
  return Math.min(Math.trunc(parsed), 60 * MINUTE_MS);
}
function snapshotPersistenceDue(env, observedAt) {
  const interval = snapshotPersistenceIntervalMs(env);
  if (interval <= MINUTE_MS) return true;
  const timestamp2 = Number(observedAt);
  if (!Number.isFinite(timestamp2) || timestamp2 < 0) return true;
  return Math.floor(timestamp2 / interval) !== Math.floor((timestamp2 - MINUTE_MS) / interval);
}
function firstDefined() {
  for (let index = 0; index < arguments.length; index += 1) {
    const value = arguments[index];
    if (value !== void 0 && value !== null) return value;
  }
  return void 0;
}
function boundedNonNegativeInteger(value, fallback, maximum) {
  if (value == null || typeof value === "string" && value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return Math.min(Math.trunc(parsed), maximum);
}
function configFromEnv(env) {
  return {
    channelAlias: env.CHANNEL_ALIAS || "buddies",
    chatLimit: boundedNonNegativeInteger(env.CHAT_LIMIT, 100, 100),
    appVersion: env.STATIONHEAD_APP_VERSION || env.SH_APP_VERSION || "1.0.0",
    collectorId: env.COLLECTOR_ID || "cloudflare-worker",
    metadataLimit: Math.min(positiveNumber(env.METADATA_LIMIT, 3), 10),
    metadataRefreshIntervalMs: Math.max(
      15 * 6e4,
      Math.min(positiveNumber(env.METADATA_REFRESH_INTERVAL_MS, 15 * 6e4), 7 * 24 * 60 * 6e4)
    ),
    requestTimeoutMs: Math.min(positiveNumber(env.REQUEST_TIMEOUT_MS, 15e3), 3e4),
    collectionSignal: env.__COLLECTION_ABORT_SIGNAL || env.__COLLECTION_FETCH_ABORT_SIGNAL || null,
    rawChannelPayload: env.__RAW_CHANNEL_PAYLOAD || null
  };
}
function shHeaders(state, config2) {
  return {
    accept: "application/json, text/plain, */*",
    "accept-language": "ja,en-US;q=0.9,en;q=0.8",
    authorization: `Bearer ${state.authToken}`,
    "app-platform": "web",
    "app-version": config2.appVersion,
    "content-type": "application/json",
    origin: "https://www.stationhead.com",
    referer: "https://www.stationhead.com/",
    "sth-device-uid": state.deviceUid,
    "user-agent": DEFAULT_USER_AGENT
  };
}
async function shJson(state, config2, path) {
  if (config2.rawChannelPayload && String(path).startsWith("/channels/alias/")) {
    return config2.rawChannelPayload;
  }
  const response = await fetch(`${API_BASE}${path}`, {
    headers: shHeaders(state, config2),
    signal: combinedAbortSignal(config2.collectionSignal, config2.requestTimeoutMs)
  });
  const refreshed = normalizeBearer(response.headers.get("authorization"));
  if (refreshed && refreshed !== state.authToken) {
    state.authToken = refreshed;
    state.tokenExpiresAt = jwtExpiryMs(refreshed);
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    if (response.status === 401) {
      throw new Error(`Stationhead session expired (401). Refresh the Worker secrets. ${body.slice(0, 200)}`);
    }
    throw new Error(`Stationhead API ${response.status}: ${path}${body ? ` | ${body.slice(0, 300)}` : ""}`);
  }
  try {
    return await response.json();
  } catch (error) {
    throw new Error(`Stationhead API invalid JSON: ${path} | ${sanitizeFailureDetail(error?.message || error)}`);
  }
}
var API_BASE, STATIONHEAD_AUTH_PAGE_URL, DEFAULT_USER_AGENT;
var init_collector_config = __esm({
  "src/collector-config.js"() {
    init_shared();
    init_collector_failure();
    init_request_signal();
    init_shared_utils();
    __name(snapshotPersistenceIntervalMs, "snapshotPersistenceIntervalMs");
    __name(snapshotPersistenceDue, "snapshotPersistenceDue");
    API_BASE = "https://production1.stationhead.com";
    STATIONHEAD_AUTH_PAGE_URL = "https://www.stationhead.com/c/ilys";
    DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36";
    __name(firstDefined, "firstDefined");
    __name(boundedNonNegativeInteger, "boundedNonNegativeInteger");
    __name(configFromEnv, "configFromEnv");
    __name(shHeaders, "shHeaders");
    __name(shJson, "shJson");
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
function isRealIsoDate(value) {
  const valueText = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valueText)) return false;
  const timestamp2 = Date.parse(`${valueText}T00:00:00Z`);
  return Number.isFinite(timestamp2) && new Date(timestamp2).toISOString().slice(0, 10) === valueText;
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
function rawJson(value) {
  return JSON.stringify(value ?? null);
}
var init_api_utils = __esm({
  "../packages/sh-shared/api-utils.mjs"() {
    __name(observedAtFrom, "observedAtFrom");
    __name(num, "num");
    __name(isRealIsoDate, "isRealIsoDate");
    __name(bool, "bool");
    __name(text3, "text");
    __name(rawJson, "rawJson");
  }
});

// ../packages/sh-shared/d1-batch.mjs
function prepared(statement, bindCount) {
  return { statement, bindCount };
}
function unwrapPreparedStatement(entry) {
  return entry?.statement || entry;
}
function preparedStatementBindCount(entry, fallback = DEFAULT_D1_BATCH_VARIABLE_LIMIT) {
  if (Number.isFinite(entry?.bindCount)) return entry.bindCount;
  if (Array.isArray(entry?.params)) return entry.params.length;
  if (Array.isArray(entry?.statement?.params)) return entry.statement.params.length;
  return fallback;
}
function splitD1Batches(statements, options = {}) {
  const variableLimit = Number.isFinite(options.variableLimit) ? options.variableLimit : DEFAULT_D1_BATCH_VARIABLE_LIMIT;
  const statementLimit = Number.isFinite(options.statementLimit) ? options.statementLimit : DEFAULT_D1_BATCH_STATEMENT_LIMIT;
  const groups = [];
  let current = [];
  let bindCount = 0;
  for (const statement of Array.isArray(statements) ? statements : []) {
    const nextBindCount = preparedStatementBindCount(statement, variableLimit);
    if (current.length > 0 && (current.length >= statementLimit || bindCount + nextBindCount > variableLimit)) {
      groups.push(current);
      current = [];
      bindCount = 0;
    }
    current.push(statement);
    bindCount += nextBindCount;
  }
  if (current.length) groups.push(current);
  return groups;
}
async function runPreparedD1Batches(db, statements, options = {}) {
  const fallbackMethod = options.fallbackMethod || "run";
  const results = [];
  for (const group of splitD1Batches(statements, options)) {
    if (!group.length) continue;
    const unwrapped = group.map(unwrapPreparedStatement);
    const batchResults = typeof db.batch === "function" ? await db.batch(unwrapped) : await Promise.all(unwrapped.map((statement) => statement[fallbackMethod]()));
    results.push(...batchResults);
  }
  return results;
}
var DEFAULT_D1_BATCH_VARIABLE_LIMIT, DEFAULT_D1_BATCH_STATEMENT_LIMIT;
var init_d1_batch = __esm({
  "../packages/sh-shared/d1-batch.mjs"() {
    DEFAULT_D1_BATCH_VARIABLE_LIMIT = 90;
    DEFAULT_D1_BATCH_STATEMENT_LIMIT = 40;
    __name(prepared, "prepared");
    __name(unwrapPreparedStatement, "unwrapPreparedStatement");
    __name(preparedStatementBindCount, "preparedStatementBindCount");
    __name(splitD1Batches, "splitD1Batches");
    __name(runPreparedD1Batches, "runPreparedD1Batches");
  }
});

// ../packages/sh-shared/d1-lean-ingest.mjs
var d1_lean_ingest_exports = {};
__export(d1_lean_ingest_exports, {
  normalizedTrackIsrc: () => normalizedTrackIsrc,
  normalizedTrackSpotifyId: () => normalizedTrackSpotifyId,
  observationTrackKey: () => observationTrackKey,
  planLikeChanges: () => planLikeChanges,
  planLikeCurrentMigrations: () => planLikeCurrentMigrations,
  planLikeObservations: () => planLikeObservations,
  queueItemsToWriteLean: () => queueItemsToWriteLean,
  queueStructuralPayload: () => queueStructuralPayload,
  reportedStreamCount: () => reportedStreamCount2,
  resetSnapshotHashCacheForTests: () => resetSnapshotHashCacheForTests,
  saveLeanSnapshot: () => saveLeanSnapshot
});
function resetSnapshotHashCacheForTests() {
  snapshotHashCache.clear();
}
function snapshotHashCacheFor(channelKey) {
  const existing = snapshotHashCache.get(channelKey);
  if (existing) return existing;
  if (snapshotHashCache.size >= SNAPSHOT_HASH_CACHE_LIMIT) {
    const oldest = snapshotHashCache.keys().next().value;
    if (oldest !== void 0) snapshotHashCache.delete(oldest);
  }
  const value = {};
  snapshotHashCache.set(channelKey, value);
  return value;
}
function snapshotRawPayload(data) {
  const presentation = data?.presentation;
  if (presentation && typeof presentation === "object") {
    const currentStation = presentation.current_station || {};
    const owner2 = currentStation.owner || {};
    return {
      description: text3(presentation.description || currentStation.status),
      artist_name: text3(presentation.artist_name),
      accent_color: text3(presentation.accent_color),
      images: {
        medium: { url: text3(presentation.images?.medium?.url) },
        logo: { medium: { url: text3(presentation.images?.logo?.medium?.url) } }
      },
      current_station: {
        status: text3(currentStation.status),
        owner: {
          thumbnail: { url: text3(owner2.thumbnail?.url) },
          medium: { url: text3(owner2.medium?.url) }
        }
      }
    };
  }
  const raw = data?.raw || {};
  const station = raw.current_station || {};
  const owner = station.owner || {};
  return {
    description: text3(raw.description || station.status),
    artist_name: text3(raw.artist_name),
    accent_color: text3(raw.accent_color),
    images: {
      medium: { url: text3(raw.images?.medium?.url) },
      logo: { medium: { url: text3(raw.images?.logo?.medium?.url) } }
    },
    current_station: {
      status: text3(station.status),
      owner: {
        thumbnail: { url: text3(owner.thumbnail?.url) },
        medium: { url: text3(owner.medium?.url) }
      }
    }
  };
}
function snapshotFrame(data, streamCount) {
  return {
    channelId: num(data?.channel_id),
    channelAlias: text3(data?.channel_alias),
    channelName: text3(data?.channel_name),
    stationId: num(data?.station_id),
    isLaunched: bool(data?.is_launched),
    isBroadcasting: bool(data?.is_broadcasting),
    chatStatus: text3(data?.chat_status),
    listenerCount: num(data?.listener_count),
    onlineMemberCount: num(data?.online_member_count),
    totalMemberCount: num(data?.total_member_count),
    guestCount: num(data?.guest_count),
    cumulativeListenerCount: num(data?.total_listens),
    streamGoal: num(data?.stream_goal),
    streamCount,
    hostAccountId: num(data?.host_account_id),
    hostHandle: text3(data?.host_handle),
    broadcastStartTime: num(data?.broadcast_start_time),
    metadata: snapshotRawPayload(data)
  };
}
function snapshotHashPayload(frame) {
  return {
    channel_id: frame.channelId,
    station_id: frame.stationId,
    is_launched: frame.isLaunched,
    is_broadcasting: frame.isBroadcasting,
    chat_status: frame.chatStatus,
    listener_count: frame.listenerCount,
    online_member_count: frame.onlineMemberCount,
    total_member_count: frame.totalMemberCount,
    guest_count: frame.guestCount,
    cumulative_listener_count: frame.cumulativeListenerCount,
    reported_stream_count: frame.streamCount,
    stream_goal: frame.streamGoal,
    host_account_id: frame.hostAccountId,
    host_handle: frame.hostHandle,
    broadcast_start_time: frame.broadcastStartTime,
    metadata: frame.metadata
  };
}
function snapshotSignatureMatchesData(signature, data, streamCount) {
  if (!signature || signature.length !== SNAPSHOT_SIGNATURE_LENGTH) return false;
  const presentation = data?.presentation;
  const metadata = presentation && typeof presentation === "object" ? presentation : data?.raw || {};
  const currentStation = metadata.current_station || {};
  const owner = currentStation.owner || {};
  const images = metadata.images || {};
  return signature[0] === num(data?.channel_id) && signature[1] === num(data?.station_id) && signature[2] === bool(data?.is_launched) && signature[3] === bool(data?.is_broadcasting) && signature[4] === text3(data?.chat_status) && signature[5] === num(data?.listener_count) && signature[6] === num(data?.online_member_count) && signature[7] === num(data?.total_member_count) && signature[8] === num(data?.guest_count) && signature[9] === num(data?.total_listens) && signature[10] === streamCount && signature[11] === num(data?.stream_goal) && signature[12] === num(data?.host_account_id) && signature[13] === text3(data?.host_handle) && signature[14] === num(data?.broadcast_start_time) && signature[15] === text3(metadata.description || currentStation.status) && signature[16] === text3(metadata.artist_name) && signature[17] === text3(metadata.accent_color) && signature[18] === text3(images.medium?.url) && signature[19] === text3(images.logo?.medium?.url) && signature[20] === text3(currentStation.status) && signature[21] === text3(owner.thumbnail?.url) && signature[22] === text3(owner.medium?.url);
}
function captureSnapshotSignature(frame) {
  const metadata = frame.metadata || {};
  const images = metadata.images || {};
  const currentStation = metadata.current_station || {};
  const owner = currentStation.owner || {};
  return [
    frame.channelId,
    frame.stationId,
    frame.isLaunched,
    frame.isBroadcasting,
    frame.chatStatus,
    frame.listenerCount,
    frame.onlineMemberCount,
    frame.totalMemberCount,
    frame.guestCount,
    frame.cumulativeListenerCount,
    frame.streamCount,
    frame.streamGoal,
    frame.hostAccountId,
    frame.hostHandle,
    frame.broadcastStartTime,
    metadata.description,
    metadata.artist_name,
    metadata.accent_color,
    images.medium?.url,
    images.logo?.medium?.url,
    currentStation.status,
    owner.thumbnail?.url,
    owner.medium?.url
  ];
}
function reportedStreamCount2(data) {
  const value = num(data?.current_stream_count);
  return value != null && value >= 0 ? value : null;
}
async function saveLeanSnapshot(db, observedAt, data) {
  const channelId = num(data?.channel_id);
  const stationId = num(data?.station_id);
  const channelKey = String(channelId ?? `station:${stationId ?? 0}`);
  const current = await db.prepare(`SELECT payload_hash,last_snapshot_at
    FROM sh_snapshot_current WHERE channel_key=?`).bind(channelKey).first();
  const streamCount = reportedStreamCount2(data);
  const hashCache = snapshotHashCacheFor(channelKey);
  const cacheHit = snapshotSignatureMatchesData(hashCache.signature, data, streamCount);
  let frame = null;
  let hash = hashCache.hash;
  if (!cacheHit) {
    frame = snapshotFrame(data, streamCount);
    hash = await payloadHash(snapshotHashPayload(frame));
    hashCache.signature = captureSnapshotSignature(frame);
    hashCache.hash = hash;
  }
  if (current?.payload_hash === hash && observedAt - Number(current.last_snapshot_at || 0) < SNAPSHOT_CHECKPOINT_MS) {
    return {
      inserted: false,
      skipped: true,
      reportedStreamCount: streamCount,
      reported_stream_count: streamCount
    };
  }
  frame ||= snapshotFrame(data, streamCount);
  const common = [
    observedAt,
    frame.channelId,
    frame.channelAlias,
    frame.channelName,
    frame.stationId,
    frame.isLaunched,
    frame.isBroadcasting,
    frame.chatStatus,
    frame.listenerCount,
    frame.onlineMemberCount,
    frame.totalMemberCount,
    frame.guestCount,
    frame.cumulativeListenerCount,
    frame.streamGoal,
    frame.streamCount,
    null,
    frame.hostAccountId,
    frame.hostHandle,
    frame.broadcastStartTime
  ];
  const compactRaw = rawJson(frame.metadata);
  await db.batch([
    db.prepare(`INSERT INTO sh_channel_snapshots (
      observed_at,channel_id,channel_alias,channel_name,station_id,
      is_launched,is_broadcasting,chat_status,listener_count,online_member_count,
      total_member_count,guest_count,total_listens,stream_goal,current_stream_count,
      validated_stream_count,host_account_id,host_handle,broadcast_start_time,comment_velocity,raw_json
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,?)`).bind(...common, compactRaw),
    db.prepare(`INSERT INTO sh_snapshot_current(
        channel_key,payload_hash,last_snapshot_at,last_stream_count,last_stream_at,updated_at
      ) VALUES(?,?,?,?,?,?) ON CONFLICT(channel_key) DO UPDATE SET
      payload_hash=excluded.payload_hash,last_snapshot_at=excluded.last_snapshot_at,
      last_stream_count=NULL,last_stream_at=NULL,
      updated_at=excluded.updated_at
      WHERE excluded.last_snapshot_at>=COALESCE(sh_snapshot_current.last_snapshot_at,0)`).bind(
      channelKey,
      hash,
      observedAt,
      null,
      null,
      Date.now()
    )
  ]);
  return {
    inserted: true,
    skipped: false,
    reportedStreamCount: streamCount,
    reported_stream_count: streamCount
  };
}
function normalizedTrackIsrc(track) {
  const isrc = text3(track?.isrc)?.trim().toUpperCase();
  return isrc || null;
}
function normalizedTrackSpotifyId(track) {
  const spotifyId = text3(track?.spotify_id)?.trim();
  return spotifyId || null;
}
function canonicalizeStructuralTracks(payload) {
  for (const track of Array.isArray(payload?.tracks) ? payload.tracks : []) {
    track.spotify_id = normalizedTrackSpotifyId(track);
    track.isrc = normalizedTrackIsrc(track);
  }
  return payload;
}
function queueStructuralPayload(data) {
  const cached = data?.[QUEUE_STRUCTURAL_PAYLOAD];
  if (cached) return canonicalizeStructuralTracks(cached);
  return {
    station_id: num(data?.station_id),
    queue_id: num(data?.queue_id),
    start_time: num(data?.start_time),
    is_paused: bool(data?.is_paused),
    tracks: (Array.isArray(data?.tracks) ? data.tracks : []).map((track) => ({
      position: num(track?.position),
      queue_track_id: num(track?.queue_track_id),
      stationhead_track_id: num(track?.stationhead_track_id),
      spotify_id: normalizedTrackSpotifyId(track),
      deezer_id: text3(track?.deezer_id),
      isrc: normalizedTrackIsrc(track),
      duration_ms: num(track?.duration_ms),
      preview_url: text3(track?.preview_url)
    }))
  };
}
function observationTrackKey(track) {
  const isrc = normalizedTrackIsrc(track);
  if (isrc) return `isrc:${isrc}`;
  const spotifyId = normalizedTrackSpotifyId(track);
  return spotifyId ? `spotify:${spotifyId}` : null;
}
function latestRowsByIdentity(latestRows) {
  const rows = /* @__PURE__ */ new Map();
  for (const row of latestRows || []) {
    const identity = observationTrackKey(row);
    if (!identity) continue;
    const previous = rows.get(identity);
    if (!previous || Number(row?.observed_at || 0) >= Number(previous?.observed_at || 0)) {
      rows.set(identity, row);
    }
  }
  return rows;
}
function structuralItemState(track, queueId = null) {
  return {
    queue_id: num(queueId ?? track?.queue_id),
    queue_track_id: num(track?.queue_track_id),
    stationhead_track_id: num(track?.stationhead_track_id),
    spotify_id: normalizedTrackSpotifyId(track),
    deezer_id: text3(track?.deezer_id),
    isrc: normalizedTrackIsrc(track),
    duration_ms: num(track?.duration_ms),
    preview_url: text3(track?.preview_url)
  };
}
function sameValue(left, right) {
  return (left ?? null) === (right ?? null);
}
function queueItemsToWriteLean(tracks, existingRows, queueId = null) {
  const existing = new Map((existingRows || []).map((row) => [Number(row.position), row]));
  const unique2 = /* @__PURE__ */ new Map();
  for (const track of Array.isArray(tracks) ? tracks : []) {
    const position = num(track?.position);
    if (position != null) unique2.set(position, track);
  }
  const changed = [];
  for (const track of unique2.values()) {
    const previous = existing.get(num(track.position));
    if (!previous) {
      changed.push(track);
      continue;
    }
    const current = structuralItemState(track, queueId);
    if (Object.entries(current).some(([key, value]) => !sameValue(previous[key], value))) changed.push(track);
  }
  return changed;
}
function planLikeObservations(tracks, latestRows) {
  return planLikeChanges(tracks, latestRows).observations;
}
function planLikeCurrentMigrations(tracks, latestRows) {
  return planLikeChanges(tracks, latestRows).currentLikeMigrations;
}
function planLikeChanges(tracks, latestRows) {
  const latest = latestRowsByIdentity(latestRows);
  const unique2 = /* @__PURE__ */ new Map();
  const migrations = [];
  const seen = /* @__PURE__ */ new Set();
  for (const track of Array.isArray(tracks) ? tracks : []) {
    const canonical2 = observationTrackKey(track);
    const likeCount = num(track?.bite_count);
    if (!canonical2 || likeCount == null) continue;
    unique2.set(canonical2, track);
    if (seen.has(canonical2)) continue;
    seen.add(canonical2);
    const row = latest.get(canonical2);
    if (row && String(row.track_key || "") !== canonical2 && num(row.like_count) === likeCount) {
      migrations.push({ trackKey: canonical2, track });
    }
  }
  const observations = [...unique2.entries()].filter(([identity, track]) => num(latest.get(identity)?.like_count) !== num(track.bite_count)).map(([trackKey, track]) => ({ trackKey, track }));
  return { observations, currentLikeMigrations: migrations };
}
var SNAPSHOT_CHECKPOINT_MS, QUEUE_STRUCTURAL_PAYLOAD, SNAPSHOT_HASH_CACHE_LIMIT, SNAPSHOT_SIGNATURE_LENGTH, snapshotHashCache;
var init_d1_lean_ingest = __esm({
  "../packages/sh-shared/d1-lean-ingest.mjs"() {
    init_ingest_claim();
    init_api_utils();
    SNAPSHOT_CHECKPOINT_MS = 5 * 6e4;
    QUEUE_STRUCTURAL_PAYLOAD = /* @__PURE__ */ Symbol.for("stationhead.queue.structural-payload");
    SNAPSHOT_HASH_CACHE_LIMIT = 16;
    SNAPSHOT_SIGNATURE_LENGTH = 23;
    snapshotHashCache = /* @__PURE__ */ new Map();
    __name(resetSnapshotHashCacheForTests, "resetSnapshotHashCacheForTests");
    __name(snapshotHashCacheFor, "snapshotHashCacheFor");
    __name(snapshotRawPayload, "snapshotRawPayload");
    __name(snapshotFrame, "snapshotFrame");
    __name(snapshotHashPayload, "snapshotHashPayload");
    __name(snapshotSignatureMatchesData, "snapshotSignatureMatchesData");
    __name(captureSnapshotSignature, "captureSnapshotSignature");
    __name(reportedStreamCount2, "reportedStreamCount");
    __name(saveLeanSnapshot, "saveLeanSnapshot");
    __name(normalizedTrackIsrc, "normalizedTrackIsrc");
    __name(normalizedTrackSpotifyId, "normalizedTrackSpotifyId");
    __name(canonicalizeStructuralTracks, "canonicalizeStructuralTracks");
    __name(queueStructuralPayload, "queueStructuralPayload");
    __name(observationTrackKey, "observationTrackKey");
    __name(latestRowsByIdentity, "latestRowsByIdentity");
    __name(structuralItemState, "structuralItemState");
    __name(sameValue, "sameValue");
    __name(queueItemsToWriteLean, "queueItemsToWriteLean");
    __name(planLikeObservations, "planLikeObservations");
    __name(planLikeCurrentMigrations, "planLikeCurrentMigrations");
    __name(planLikeChanges, "planLikeChanges");
  }
});

// ../packages/sh-shared/d1-optimized-ingest.mjs
function queueHashCacheFor(stationId) {
  const key = String(stationId ?? 0);
  const existing = queueHashCache.get(key);
  if (existing) return existing;
  if (queueHashCache.size >= QUEUE_HASH_CACHE_LIMIT) {
    const oldest = queueHashCache.keys().next().value;
    if (oldest !== void 0) queueHashCache.delete(oldest);
  }
  const value = {};
  queueHashCache.set(key, value);
  return value;
}
function structuralSignatureMatches(signature, payload) {
  const tracks = Array.isArray(payload?.tracks) ? payload.tracks : [];
  const expectedLength = 5 + tracks.length * 8;
  if (!signature || signature.length !== expectedLength) return false;
  let offset = 0;
  if (signature[offset++] !== payload.station_id || signature[offset++] !== payload.queue_id || signature[offset++] !== payload.start_time || signature[offset++] !== payload.is_paused || signature[offset++] !== tracks.length) return false;
  for (const track of tracks) {
    if (signature[offset++] !== track.position || signature[offset++] !== track.queue_track_id || signature[offset++] !== track.stationhead_track_id || signature[offset++] !== track.spotify_id || signature[offset++] !== track.deezer_id || signature[offset++] !== track.isrc || signature[offset++] !== track.duration_ms || signature[offset++] !== track.preview_url) return false;
  }
  return true;
}
function captureStructuralSignature(payload) {
  const tracks = Array.isArray(payload?.tracks) ? payload.tracks : [];
  const signature = new Array(5 + tracks.length * 8);
  let offset = 0;
  signature[offset++] = payload.station_id;
  signature[offset++] = payload.queue_id;
  signature[offset++] = payload.start_time;
  signature[offset++] = payload.is_paused;
  signature[offset++] = tracks.length;
  for (const track of tracks) {
    signature[offset++] = track.position;
    signature[offset++] = track.queue_track_id;
    signature[offset++] = track.stationhead_track_id;
    signature[offset++] = track.spotify_id;
    signature[offset++] = track.deezer_id;
    signature[offset++] = track.isrc;
    signature[offset++] = track.duration_ms;
    signature[offset++] = track.preview_url;
  }
  return signature;
}
function likesSignatureMatches(signature, payload) {
  if (!signature || signature.length !== payload.length * 2) return false;
  let offset = 0;
  for (const like of payload) {
    if (signature[offset++] !== like.track_key || signature[offset++] !== like.like_count) return false;
  }
  return true;
}
function captureLikesSignature(payload) {
  const signature = new Array(payload.length * 2);
  let offset = 0;
  for (const like of payload) {
    signature[offset++] = like.track_key;
    signature[offset++] = like.like_count;
  }
  return signature;
}
function chunks3(values, size) {
  const result = [];
  for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size));
  return result;
}
function canBindInSingleStatement(baseBindCount, values) {
  return baseBindCount + (Array.isArray(values) ? values.length : 0) <= D1_SINGLE_STATEMENT_VARIABLE_LIMIT;
}
async function runPreparedBatches(db, statements, fallbackMethod = "run") {
  return runPreparedD1Batches(db, statements, {
    variableLimit: D1_BATCH_VARIABLE_LIMIT,
    statementLimit: D1_BATCH_STATEMENT_LIMIT,
    fallbackMethod
  });
}
async function runBatches(db, statements) {
  await runPreparedBatches(db, statements, "run");
}
function analyzeQueueLikes(tracks) {
  if (tracks?.[QUEUE_LIKE_ANALYSIS]) return tracks[QUEUE_LIKE_ANALYSIS];
  const unique2 = /* @__PURE__ */ new Map();
  let identifiable = 0;
  let complete = true;
  for (const track of Array.isArray(tracks) ? tracks : []) {
    const trackKey = observationTrackKey(track);
    if (!trackKey) continue;
    identifiable += 1;
    const likeCount = num(track?.bite_count);
    if (likeCount == null) {
      complete = false;
      continue;
    }
    unique2.set(trackKey, likeCount);
  }
  return {
    complete: identifiable === 0 || complete,
    payload: [...unique2.entries()].map(([trackKey, likeCount]) => ({ track_key: trackKey, like_count: likeCount })).sort((left, right) => left.track_key.localeCompare(right.track_key))
  };
}
function analyzeQueueIdentity(tracks) {
  const trackKeys = /* @__PURE__ */ new Set();
  const isrcs = /* @__PURE__ */ new Set();
  const spotifyIds = /* @__PURE__ */ new Set();
  const positions = [];
  const positionSet = /* @__PURE__ */ new Set();
  for (const track of Array.isArray(tracks) ? tracks : []) {
    const position = num(track?.position);
    if (position != null && !positionSet.has(position)) {
      positionSet.add(position);
      positions.push(position);
    }
    const isrc = normalizedTrackIsrc(track);
    if (isrc) isrcs.add(isrc);
    const spotifyId = normalizedTrackSpotifyId(track);
    if (!isrc && spotifyId) spotifyIds.add(spotifyId);
    const trackKey = observationTrackKey(track);
    if (trackKey) trackKeys.add(trackKey);
  }
  return { trackKeys: [...trackKeys], isrcs: [...isrcs], spotifyIds: [...spotifyIds], positions };
}
function compactQueueItemRaw(track, queueId) {
  return rawJson({
    queue_id: num(queueId ?? track?.queue_id),
    queue_track_id: num(track?.queue_track_id),
    stationhead_track_id: num(track?.stationhead_track_id),
    spotify_id: text3(track?.spotify_id),
    deezer_id: text3(track?.deezer_id),
    isrc: text3(track?.isrc),
    duration_ms: num(track?.duration_ms),
    preview_url: text3(track?.preview_url)
  });
}
function queueItemLookupStatements(db, stationId, startTime, positions) {
  return chunks3(positions, QUERY_CHUNK).filter((group) => group.length).map((group) => {
    const placeholders5 = group.map(() => "?").join(",");
    return prepared(db.prepare(`SELECT position,queue_id,queue_track_id,stationhead_track_id,
      spotify_id,deezer_id,isrc,duration_ms,preview_url,observed_at
      FROM sh_queue_items
      WHERE station_id IS ? AND start_time IS ? AND position IN (${placeholders5})`).bind(stationId, startTime, ...group), 2 + group.length);
  });
}
function latestLikeLookupStatements(db, stationId, analysis) {
  const statements = [];
  for (const group of chunks3(analysis.trackKeys, QUERY_CHUNK)) {
    if (!group.length) continue;
    const placeholders5 = group.map(() => "?").join(",");
    statements.push(prepared(db.prepare(`SELECT track_key,observed_at,like_count,
      queue_track_id,stationhead_track_id,spotify_id,isrc
      FROM sh_track_like_current
      WHERE station_id IS ? AND track_key IN (${placeholders5})`).bind(stationId, ...group), 1 + group.length));
  }
  for (const group of chunks3(analysis.isrcs, QUERY_CHUNK)) {
    if (!group.length) continue;
    const placeholders5 = group.map(() => "?").join(",");
    statements.push(prepared(db.prepare(`SELECT track_key,observed_at,like_count,
      queue_track_id,stationhead_track_id,spotify_id,isrc
      FROM sh_track_like_current
      WHERE station_id IS ? AND UPPER(TRIM(isrc)) IN (${placeholders5})`).bind(stationId, ...group), 1 + group.length));
  }
  for (const group of chunks3(analysis.spotifyIds, QUERY_CHUNK)) {
    if (!group.length) continue;
    const placeholders5 = group.map(() => "?").join(",");
    statements.push(prepared(db.prepare(`SELECT track_key,observed_at,like_count,
      queue_track_id,stationhead_track_id,spotify_id,isrc
      FROM sh_track_like_current
      WHERE station_id IS ?
        AND (isrc IS NULL OR TRIM(isrc)='')
        AND spotify_id IN (${placeholders5})`).bind(stationId, ...group), 1 + group.length));
  }
  return statements;
}
async function loadComparisonState(db, stationId, startTime, positions, likeAnalysis, options) {
  const itemStatements = options.includeItems ? queueItemLookupStatements(db, stationId, startTime, positions) : [];
  const likeStatements = options.includeLikes ? latestLikeLookupStatements(db, stationId, likeAnalysis) : [];
  const statements = itemStatements.concat(likeStatements);
  if (!statements.length) return { existingRows: [], latestRows: [] };
  const results = await runPreparedBatches(db, statements, "all");
  return {
    existingRows: results.slice(0, itemStatements.length).flatMap((result) => result?.results || []),
    latestRows: results.slice(itemStatements.length).flatMap((result) => result?.results || [])
  };
}
function queueItemWriteValues(track, observedAt, stationId, queueId, startTime) {
  return [
    observedAt,
    stationId,
    queueId,
    startTime,
    num(track?.position),
    num(track?.queue_track_id),
    num(track?.stationhead_track_id),
    normalizedTrackSpotifyId(track),
    text3(track?.deezer_id),
    normalizedTrackIsrc(track),
    num(track?.duration_ms),
    text3(track?.preview_url),
    num(track?.bite_count),
    compactQueueItemRaw(track, queueId)
  ];
}
function queueItemWriteStatements(db, tracks, observedAt, stationId, queueId, startTime) {
  if (!tracks.length) return [];
  return chunks3(tracks, QUEUE_ITEM_WRITE_CHUNK).map((group) => {
    const valuesSql = group.map(() => "(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").join(",");
    const binds = group.flatMap((track) => queueItemWriteValues(track, observedAt, stationId, queueId, startTime));
    return prepared(db.prepare(`INSERT INTO sh_queue_items (
        observed_at,station_id,queue_id,start_time,position,
        queue_track_id,stationhead_track_id,spotify_id,
        deezer_id,isrc,duration_ms,preview_url,bite_count,raw_json
      ) VALUES ${valuesSql}
      ON CONFLICT(station_id,start_time,position) DO UPDATE SET
        observed_at=excluded.observed_at,queue_id=excluded.queue_id,
        queue_track_id=excluded.queue_track_id,stationhead_track_id=excluded.stationhead_track_id,
        spotify_id=excluded.spotify_id,deezer_id=excluded.deezer_id,isrc=excluded.isrc,
        duration_ms=excluded.duration_ms,preview_url=excluded.preview_url,raw_json=excluded.raw_json
      WHERE excluded.observed_at>=COALESCE((
        SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
        WHERE snapshot.station_id IS excluded.station_id
          AND snapshot.start_time IS excluded.start_time
      ),sh_queue_items.observed_at)`).bind(...binds), binds.length);
  });
}
function queueItemLikeUpdateStatements(db, tracks, observedAt, stationId, startTime, insertedPositions = null) {
  const inserted = insertedPositions instanceof Set ? insertedPositions : /* @__PURE__ */ new Set();
  const eligible = (Array.isArray(tracks) ? tracks : []).filter((track) => {
    const position = num(track?.position);
    return position != null && num(track?.bite_count) != null && !inserted.has(position);
  });
  if (!eligible.length) return [];
  const statement = db.prepare(`UPDATE sh_queue_items
    SET bite_count=?
    WHERE station_id IS ? AND start_time IS ? AND position IS ?
      AND bite_count IS NOT ?
      AND ?>=COALESCE((
        SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
        WHERE snapshot.station_id IS ? AND snapshot.start_time IS ?
      ),0)`);
  return eligible.map((track) => prepared(statement.bind(
    num(track?.bite_count),
    stationId,
    startTime,
    num(track?.position),
    num(track?.bite_count),
    observedAt,
    stationId,
    startTime
  ), 8));
}
function likeCurrentStatement(db, entry, observedAt, stationId, queueId, startTime, statement = null) {
  const { trackKey, track } = entry;
  const base = statement || db.prepare(LIKE_CURRENT_SQL);
  return prepared(base.bind(
    stationId,
    trackKey,
    queueId,
    startTime,
    num(track?.position),
    num(track?.queue_track_id),
    num(track?.stationhead_track_id),
    normalizedTrackSpotifyId(track),
    normalizedTrackIsrc(track),
    num(track?.bite_count),
    observedAt,
    observedAt,
    stationId
  ), 13);
}
function likeCurrentMigrationStatements(db, migrations, observedAt, stationId, queueId, startTime) {
  if (!migrations.length) return [];
  const statement = db.prepare(LIKE_CURRENT_SQL);
  return migrations.map((entry) => likeCurrentStatement(
    db,
    entry,
    observedAt,
    stationId,
    queueId,
    startTime,
    statement
  ));
}
function likeWriteStatements(db, observations, observedAt, stationId, queueId, startTime) {
  if (!observations.length) return [];
  const currentStatement = db.prepare(LIKE_CURRENT_SQL);
  const observationStatement = db.prepare(LIKE_OBSERVATION_SQL);
  return observations.flatMap((entry) => {
    const { trackKey, track } = entry;
    return [
      likeCurrentStatement(db, entry, observedAt, stationId, queueId, startTime, currentStatement),
      prepared(observationStatement.bind(
        observedAt,
        stationId,
        queueId,
        startTime,
        num(track?.position),
        num(track?.queue_track_id),
        num(track?.stationhead_track_id),
        normalizedTrackSpotifyId(track),
        normalizedTrackIsrc(track),
        trackKey,
        num(track?.bite_count),
        "collector",
        rawJson({ bite_count: num(track?.bite_count) })
      ), 13)
    ];
  });
}
function queueCurrentStatement(db, values) {
  return prepared(db.prepare(`INSERT INTO sh_queue_current(
      station_id,queue_id,start_time,structural_hash,likes_hash,is_paused,observed_at,updated_at
    ) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(station_id) DO UPDATE SET
      queue_id=excluded.queue_id,start_time=excluded.start_time,
      structural_hash=excluded.structural_hash,likes_hash=excluded.likes_hash,
      is_paused=excluded.is_paused,observed_at=excluded.observed_at,updated_at=excluded.updated_at
    WHERE excluded.observed_at>=COALESCE((
      SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
      WHERE snapshot.station_id IS excluded.station_id
    ),sh_queue_current.observed_at)
      AND (
        excluded.structural_hash IS NOT sh_queue_current.structural_hash
        OR excluded.likes_hash IS NOT sh_queue_current.likes_hash
        OR excluded.queue_id IS NOT sh_queue_current.queue_id
        OR excluded.start_time IS NOT sh_queue_current.start_time
        OR excluded.is_paused IS NOT sh_queue_current.is_paused
      )`).bind(...values), values.length);
}
function deleteMissingQueueItemsStatements(db, stationId, startTime, positions, observedAt) {
  if (!positions.length) {
    return [prepared(db.prepare(`DELETE FROM sh_queue_items
      WHERE station_id IS ? AND start_time IS ?
        AND ?>=COALESCE((
          SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
          WHERE snapshot.station_id IS ? AND snapshot.start_time IS ?
        ),0)`).bind(stationId, startTime, observedAt, stationId, startTime), 5)];
  }
  if (!canBindInSingleStatement(5, positions)) return [];
  const placeholders5 = positions.map(() => "?").join(",");
  return [prepared(db.prepare(`DELETE FROM sh_queue_items
    WHERE station_id IS ? AND start_time IS ? AND position NOT IN (${placeholders5})
      AND ?>=COALESCE((
        SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
        WHERE snapshot.station_id IS ? AND snapshot.start_time IS ?
      ),0)`).bind(stationId, startTime, ...positions, observedAt, stationId, startTime), 5 + positions.length)];
}
function deleteMissingCurrentLikesStatements(db, stationId, trackKeys, observedAt) {
  if (!trackKeys.length) {
    return [prepared(db.prepare(`DELETE FROM sh_track_like_current
      WHERE station_id IS ?
        AND ?>=COALESCE((
          SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
          WHERE snapshot.station_id IS ?
        ),0)`).bind(stationId, observedAt, stationId), 3)];
  }
  if (!canBindInSingleStatement(3, trackKeys)) return [];
  const placeholders5 = trackKeys.map(() => "?").join(",");
  return [prepared(db.prepare(`DELETE FROM sh_track_like_current
    WHERE station_id IS ? AND track_key NOT IN (${placeholders5})
      AND ?>=COALESCE((
        SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
        WHERE snapshot.station_id IS ?
      ),0)`).bind(stationId, ...trackKeys, observedAt, stationId), 3 + trackKeys.length)];
}
async function saveLeanQueue(db, observedAt, body) {
  const data = body?.data ?? {};
  const structuralPayload = queueStructuralPayload(data);
  const tracks = Array.isArray(data?.tracks) ? data.tracks : [];
  const likeAnalysis = analyzeQueueLikes(tracks);
  const completeLikes = likeAnalysis.complete;
  const stationId = num(data?.station_id);
  const startTime = num(data?.start_time);
  const queueId = num(data?.queue_id);
  const current = await db.prepare(`SELECT current.structural_hash,current.likes_hash,
      current.start_time,current.observed_at,
      COALESCE((
        SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
        WHERE snapshot.station_id IS current.station_id
      ),0) AS latest_reachability_at
      FROM sh_queue_current current WHERE current.station_id IS ?`).bind(stationId).first();
  const cache2 = queueHashCacheFor(stationId);
  const structuralCacheHit = cache2.structuralHash === current?.structural_hash && structuralSignatureMatches(cache2.structuralSignature, structuralPayload);
  const structuralHash = structuralCacheHit ? cache2.structuralHash : await payloadHash(structuralPayload);
  const currentWatermark = Math.max(num(current?.observed_at) ?? 0, num(current?.latest_reachability_at) ?? 0);
  const staleCurrent = currentWatermark > 0 && observedAt < currentWatermark;
  const likesCacheHit = completeLikes && cache2.likesHash === current?.likes_hash && likesSignatureMatches(cache2.likesSignature, likeAnalysis.payload);
  const likesHash = completeLikes ? likesCacheHit ? cache2.likesHash : await payloadHash(likeAnalysis.payload) : text3(current?.likes_hash);
  if (!structuralCacheHit) {
    cache2.structuralHash = structuralHash;
    cache2.structuralSignature = captureStructuralSignature(structuralPayload);
  }
  if (completeLikes && !likesCacheHit) {
    cache2.likesHash = likesHash;
    cache2.likesSignature = captureLikesSignature(likeAnalysis.payload);
  }
  const structureChanged = current?.structural_hash !== structuralHash;
  const likesChanged = completeLikes && current?.likes_hash !== likesHash;
  if (!structureChanged && !likesChanged) {
    return {
      claim: { accepted: false, duplicate: true, reason: "same_queue_current", hash: structuralHash },
      inspected: false,
      itemsWritten: 0,
      observationsWritten: 0,
      currentLikeMigrationsWritten: 0,
      structureChanged: false,
      likesChanged: false,
      staleCurrent,
      completeLikes
    };
  }
  let claim = { accepted: false, duplicate: true, reason: "same_queue_current", hash: structuralHash };
  if (structureChanged) {
    const source = sourceIdentity(body, {
      collectorId: body?.collector_id,
      collectorKind: "external",
      sourcePriority: 50
    });
    claim = await claimWrite(db, {
      dedupeKey: `station:${stationId ?? 0}:queue:${startTime ?? 0}:hash:${structuralHash}`,
      dataType: "queue",
      ...source,
      observedAt,
      hash: structuralHash,
      payload: structuralPayload,
      metadata: { station_id: stationId, start_time: startTime }
    });
    if (!claim.accepted && !claim.duplicate) {
      return {
        claim,
        inspected: false,
        itemsWritten: 0,
        observationsWritten: 0,
        currentLikeMigrationsWritten: 0,
        staleCurrent
      };
    }
  }
  const queueIdentity2 = analyzeQueueIdentity(tracks);
  const positions = queueIdentity2.positions;
  const currentTrackKeys = completeLikes ? queueIdentity2.trackKeys : [];
  const { existingRows, latestRows } = await loadComparisonState(
    db,
    stationId,
    startTime,
    positions,
    queueIdentity2,
    { includeItems: structureChanged, includeLikes: likesChanged }
  );
  const changedTracks = structureChanged ? queueItemsToWriteLean(tracks, existingRows, queueId) : [];
  const existingPositions = new Set(existingRows.map((row) => num(row?.position)).filter((position) => position != null));
  const insertedPositions = new Set(changedTracks.map((track) => num(track?.position)).filter((position) => position != null && !existingPositions.has(position)));
  const likeChanges = likesChanged ? planLikeChanges(tracks, latestRows) : null;
  const observations = likeChanges?.observations || [];
  const currentLikeMigrations = likeChanges?.currentLikeMigrations || [];
  const statements = [];
  if (structureChanged && !staleCurrent) {
    statements.push(...deleteMissingQueueItemsStatements(db, stationId, startTime, positions, observedAt));
  }
  if (likesChanged && !staleCurrent) {
    statements.push(...deleteMissingCurrentLikesStatements(db, stationId, currentTrackKeys, observedAt));
    statements.push(...queueItemLikeUpdateStatements(
      db,
      tracks,
      observedAt,
      stationId,
      startTime,
      insertedPositions
    ));
    statements.push(...likeCurrentMigrationStatements(
      db,
      currentLikeMigrations,
      observedAt,
      stationId,
      queueId,
      startTime
    ));
  }
  statements.push(
    ...queueItemWriteStatements(db, changedTracks, observedAt, stationId, queueId, startTime),
    ...likeWriteStatements(db, observations, observedAt, stationId, queueId, startTime)
  );
  if (!staleCurrent) {
    statements.push(queueCurrentStatement(db, [
      stationId,
      queueId,
      startTime,
      structuralHash,
      likesHash,
      bool(data?.is_paused),
      observedAt,
      Date.now()
    ]));
  }
  if (structureChanged && claim.accepted) {
    statements.unshift(prepared(db.prepare(`INSERT INTO sh_queue_snapshots (
      observed_at,station_id,queue_id,start_time,is_paused,raw_json
    ) VALUES (?,?,?,?,?,?)`).bind(
      observedAt,
      stationId,
      queueId,
      startTime,
      bool(data?.is_paused),
      rawJson(structuralPayload)
    ), 6));
  }
  await runBatches(db, statements);
  return {
    claim,
    inspected: true,
    itemsWritten: changedTracks.length,
    observationsWritten: observations.length,
    currentLikeMigrationsWritten: staleCurrent ? 0 : currentLikeMigrations.length,
    structureChanged,
    likesChanged,
    staleCurrent,
    completeLikes
  };
}
function stableHeartbeatMetadata(data) {
  const metadata = { ...data || {} };
  for (const key of [
    "collector_id",
    "hostname",
    "version",
    "observed_at",
    "last_seen_at",
    "heartbeat_at",
    "timestamp",
    "sent_at",
    "now"
  ]) delete metadata[key];
  return metadata;
}
async function saveLeanHeartbeat(db, observedAt, data) {
  const result = await db.prepare(`INSERT INTO sh_collector_heartbeats (
      collector_id,first_seen_at,last_seen_at,hostname,version,metadata_json
    ) VALUES (?,?,?,?,?,?)
    ON CONFLICT(collector_id) DO UPDATE SET
      last_seen_at=excluded.last_seen_at,hostname=excluded.hostname,
      version=excluded.version,metadata_json=excluded.metadata_json
    WHERE excluded.last_seen_at>=sh_collector_heartbeats.last_seen_at
      AND (
        excluded.last_seen_at-sh_collector_heartbeats.last_seen_at>=600000
        OR excluded.hostname IS NOT sh_collector_heartbeats.hostname
        OR excluded.version IS NOT sh_collector_heartbeats.version
        OR excluded.metadata_json IS NOT sh_collector_heartbeats.metadata_json
      )`).bind(
    text3(data?.collector_id),
    observedAt,
    observedAt,
    text3(data?.hostname),
    text3(data?.version),
    rawJson(stableHeartbeatMetadata(data))
  ).run();
  return { accepted: Number(result?.meta?.changes || 0) > 0 };
}
var QUERY_CHUNK, QUEUE_LIKE_ANALYSIS, D1_BATCH_STATEMENT_LIMIT, D1_BATCH_VARIABLE_LIMIT, D1_SINGLE_STATEMENT_VARIABLE_LIMIT, QUEUE_ITEM_BIND_COUNT, QUEUE_ITEM_WRITE_CHUNK, QUEUE_HASH_CACHE_LIMIT, queueHashCache, LIKE_CURRENT_SQL, LIKE_OBSERVATION_SQL;
var init_d1_optimized_ingest = __esm({
  "../packages/sh-shared/d1-optimized-ingest.mjs"() {
    init_api_utils();
    init_d1_batch();
    init_d1_lean_ingest();
    init_ingest_claim();
    init_d1_batch();
    QUERY_CHUNK = 80;
    QUEUE_LIKE_ANALYSIS = /* @__PURE__ */ Symbol.for("stationhead.queue.like-analysis");
    D1_BATCH_STATEMENT_LIMIT = 40;
    D1_BATCH_VARIABLE_LIMIT = 90;
    D1_SINGLE_STATEMENT_VARIABLE_LIMIT = 90;
    QUEUE_ITEM_BIND_COUNT = 14;
    QUEUE_ITEM_WRITE_CHUNK = Math.max(
      1,
      Math.floor(D1_SINGLE_STATEMENT_VARIABLE_LIMIT / QUEUE_ITEM_BIND_COUNT)
    );
    QUEUE_HASH_CACHE_LIMIT = 16;
    queueHashCache = /* @__PURE__ */ new Map();
    __name(queueHashCacheFor, "queueHashCacheFor");
    __name(structuralSignatureMatches, "structuralSignatureMatches");
    __name(captureStructuralSignature, "captureStructuralSignature");
    __name(likesSignatureMatches, "likesSignatureMatches");
    __name(captureLikesSignature, "captureLikesSignature");
    __name(chunks3, "chunks");
    __name(canBindInSingleStatement, "canBindInSingleStatement");
    __name(runPreparedBatches, "runPreparedBatches");
    __name(runBatches, "runBatches");
    __name(analyzeQueueLikes, "analyzeQueueLikes");
    __name(analyzeQueueIdentity, "analyzeQueueIdentity");
    __name(compactQueueItemRaw, "compactQueueItemRaw");
    __name(queueItemLookupStatements, "queueItemLookupStatements");
    __name(latestLikeLookupStatements, "latestLikeLookupStatements");
    __name(loadComparisonState, "loadComparisonState");
    __name(queueItemWriteValues, "queueItemWriteValues");
    __name(queueItemWriteStatements, "queueItemWriteStatements");
    __name(queueItemLikeUpdateStatements, "queueItemLikeUpdateStatements");
    LIKE_CURRENT_SQL = `INSERT INTO sh_track_like_current (
    station_id,track_key,queue_id,start_time,position,queue_track_id,
    stationhead_track_id,spotify_id,isrc,like_count,observed_at
  ) SELECT ?,?,?,?,?,?,?,?,?,?,?
  WHERE ?>=COALESCE((
    SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
    WHERE snapshot.station_id IS ?
  ),0)
  ON CONFLICT(station_id,track_key) DO UPDATE SET
    queue_id=excluded.queue_id,start_time=excluded.start_time,position=excluded.position,
    queue_track_id=excluded.queue_track_id,stationhead_track_id=excluded.stationhead_track_id,
    spotify_id=excluded.spotify_id,isrc=excluded.isrc,
    like_count=excluded.like_count,observed_at=excluded.observed_at
  WHERE excluded.observed_at>=sh_track_like_current.observed_at
    AND excluded.like_count IS NOT sh_track_like_current.like_count`;
    LIKE_OBSERVATION_SQL = `INSERT INTO sh_track_like_observations (
    observed_at,station_id,queue_id,start_time,position,
    queue_track_id,stationhead_track_id,spotify_id,isrc,
    track_key,like_count,source,raw_json
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`;
    __name(likeCurrentStatement, "likeCurrentStatement");
    __name(likeCurrentMigrationStatements, "likeCurrentMigrationStatements");
    __name(likeWriteStatements, "likeWriteStatements");
    __name(queueCurrentStatement, "queueCurrentStatement");
    __name(deleteMissingQueueItemsStatements, "deleteMissingQueueItemsStatements");
    __name(deleteMissingCurrentLikesStatements, "deleteMissingCurrentLikesStatements");
    __name(saveLeanQueue, "saveLeanQueue");
    __name(stableHeartbeatMetadata, "stableHeartbeatMetadata");
    __name(saveLeanHeartbeat, "saveLeanHeartbeat");
  }
});

// ../packages/sh-shared/d1-queue-like-write-filter.mjs
function skippedStatement(statement) {
  return new Proxy(statement, {
    get(target, property) {
      if (property === SKIP_QUEUE_ITEM_LIKE_MIRROR) return true;
      if (property === "bind") {
        return (...args) => skippedStatement(target.bind(...args));
      }
      if (property === "run") {
        return async () => ({ success: true, meta: { changes: 0 } });
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
function withoutQueueItemLikeMirrors(db) {
  if (!db?.prepare) return db;
  return new Proxy(db, {
    get(target, property) {
      if (property === "prepare") {
        return (sql) => {
          const statement = target.prepare(sql);
          return QUEUE_ITEM_LIKE_UPDATE.test(String(sql)) ? skippedStatement(statement) : statement;
        };
      }
      if (property === "batch") {
        return async (statements) => {
          const source = Array.isArray(statements) ? statements : [];
          const active = [];
          const activeIndexes = [];
          const results = source.map((statement, index) => {
            if (statement?.[SKIP_QUEUE_ITEM_LIKE_MIRROR]) {
              return { success: true, meta: { changes: 0 } };
            }
            active.push(statement);
            activeIndexes.push(index);
            return null;
          });
          const activeResults = active.length ? await target.batch(active) : [];
          for (let index = 0; index < activeIndexes.length; index += 1) {
            results[activeIndexes[index]] = activeResults[index];
          }
          return results;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
var SKIP_QUEUE_ITEM_LIKE_MIRROR, QUEUE_ITEM_LIKE_UPDATE;
var init_d1_queue_like_write_filter = __esm({
  "../packages/sh-shared/d1-queue-like-write-filter.mjs"() {
    SKIP_QUEUE_ITEM_LIKE_MIRROR = /* @__PURE__ */ Symbol("skip-queue-item-like-mirror");
    QUEUE_ITEM_LIKE_UPDATE = /UPDATE\s+sh_queue_items\s+SET\s+bite_count\s*=\s*\?/i;
    __name(skippedStatement, "skippedStatement");
    __name(withoutQueueItemLikeMirrors, "withoutQueueItemLikeMirrors");
  }
});

// ../packages/sh-shared/period-completeness.mjs
function finiteNumber2(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
function validDate(value) {
  return isRealIsoDate(value);
}
function validMonth(value) {
  const text5 = String(value || "");
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(text5);
}
function periodBoundaryToleranceMs(mode, periodKey = null) {
  if (mode === "weekly") return WEEKLY_BOUNDARY_TOLERANCE_MS;
  if (mode === "monthly") {
    const bounds = periodKey ? expectedPeriodBounds(mode, periodKey) : null;
    return bounds ? (bounds.end - bounds.start) * SUMMARY_BOUNDARY_TOLERANCE_RATIO : MONTHLY_BOUNDARY_TOLERANCE_MS;
  }
  return DAILY_BOUNDARY_TOLERANCE_MS;
}
function memberBoundaryToleranceMs(mode) {
  if (mode === "weekly") return WEEKLY_MEMBER_BOUNDARY_TOLERANCE_MS;
  if (mode === "monthly") return MONTHLY_MEMBER_BOUNDARY_TOLERANCE_MS;
  return DAY_MS3;
}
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
function appendFlags(value, flags) {
  const merged = new Set(parseQualityFlags(value));
  for (const flag of flags) merged.add(flag);
  return JSON.stringify([...merged]);
}
function nextMonthKey(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const next = new Date(Date.UTC(year, month, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}
function expectedPeriodBounds(mode, periodKey) {
  if (mode === "daily") {
    if (!validDate(periodKey)) return null;
    const start = Date.parse(`${periodKey}T00:00:00Z`);
    return Number.isFinite(start) ? { start, end: start + DAY_MS3 } : null;
  }
  if (mode === "weekly") {
    if (!validDate(periodKey)) return null;
    const start = Date.parse(`${periodKey}T00:00:00Z`);
    return Number.isFinite(start) ? { start, end: start + 7 * DAY_MS3 } : null;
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
function isTrustedEmailWeekly(row) {
  const periodKey = String(row?.period_key || "");
  return periodKey >= EMAIL_WEEKLY_FROM && periodKey < EMAIL_WEEKLY_TO_EXCLUSIVE;
}
function withinPeriodBoundaryTolerance(observedAt, boundaryAt, toleranceMs = DAILY_BOUNDARY_TOLERANCE_MS) {
  const observed = finiteNumber2(observedAt);
  const boundary = finiteNumber2(boundaryAt);
  return observed != null && boundary != null && Math.abs(observed - boundary) <= toleranceMs;
}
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
async function loadSummaryDailyCoverage(db, rows, mode) {
  if (mode === "daily" || !rows?.length) return null;
  const bounds = rows.map((row) => expectedPeriodBounds(mode, row?.period_key)).filter(Boolean);
  if (!bounds.length) return [];
  const margin = memberBoundaryToleranceMs(mode);
  const start = Math.min(...bounds.map((period) => period.start)) - margin;
  const end = Math.max(...bounds.map((period) => period.end)) + margin + DAY_MS3;
  const from = new Date(start).toISOString().slice(0, 10);
  const to = new Date(end).toISOString().slice(0, 10);
  const result = await db.prepare(`SELECT period_key,period_start,period_end,
      sample_count,reliable_sample_count,stream_start,stream_end,member_start,member_end
    FROM sh_daily_summary WHERE period_key>=? AND period_key<?
    ORDER BY period_key ASC LIMIT 2000`).bind(from, to).all();
  return result.results || [];
}
function inferCollectionIntervalMs(day) {
  const samples = finiteNumber2(day?.sample_count) ?? finiteNumber2(day?.reliable_sample_count);
  if (samples == null || samples <= 0) return MINUTE_MS2;
  const first = finiteNumber2(day?.period_start);
  const last = finiteNumber2(day?.period_end);
  const span = first != null && last != null && last >= first ? Math.min(DAY_MS3, last - first) : DAY_MS3;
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
function dailyListenerCoverage(day, dayAt) {
  if (!day) return 0;
  const samples = finiteNumber2(day?.reliable_sample_count) ?? finiteNumber2(day?.sample_count);
  if (samples == null || samples <= 0) return 0;
  const interval = inferCollectionIntervalMs(day);
  const first = finiteNumber2(day?.period_start);
  const last = finiteNumber2(day?.period_end);
  if (first == null || last == null || last < first) {
    return Math.min(1, samples / Math.max(1, DAY_MS3 / interval));
  }
  const start = Math.max(dayAt, Math.min(dayAt + DAY_MS3, first));
  const end = Math.max(dayAt, Math.min(dayAt + DAY_MS3, last));
  const span = Math.max(0, end - start);
  const timeCoverage = Math.min(1, span > 0 ? span / DAY_MS3 : interval / DAY_MS3);
  const expectedWithinSpan = Math.max(1, Math.floor(span / interval) + 1);
  const density = Math.min(1, samples / expectedWithinSpan);
  return Math.min(1, timeCoverage * density);
}
function summaryListenerCoverage(row, mode, dailyRows) {
  if (!Array.isArray(dailyRows)) return null;
  const bounds = expectedPeriodBounds(mode, row?.period_key);
  if (!bounds) return { ratio: 0, expectedDays: 0, missingDays: 0, sparseDays: 0 };
  const byDay = new Map(dailyRows.map((day) => [String(day?.period_key || ""), day]));
  let coverage = 0;
  let expectedDays = 0;
  let missingDays = 0;
  let sparseDays = 0;
  for (let dayAt = bounds.start; dayAt < bounds.end; dayAt += DAY_MS3) {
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
function nearestDailyMemberBoundary(dailyRows, targetAt, toleranceMs) {
  if (!Array.isArray(dailyRows)) return null;
  let best = null;
  for (const day of dailyRows) {
    const key = String(day?.period_key || "");
    if (!validDate(key)) continue;
    const dayStart = Date.parse(`${key}T00:00:00Z`);
    const candidates = [
      { value: finiteNumber2(day?.member_start), observedAt: dayStart },
      { value: finiteNumber2(day?.member_end), observedAt: dayStart + DAY_MS3 }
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
function resolveMemberBoundary(row, dailyRows, field, fallbackAt, targetAt, toleranceMs) {
  const fallbackValue = finiteNumber2(row?.[field]);
  if (fallbackValue != null && withinPeriodBoundaryTolerance(fallbackAt, targetAt, toleranceMs)) {
    return { value: fallbackValue, observedAt: finiteNumber2(fallbackAt) };
  }
  return nearestDailyMemberBoundary(dailyRows, targetAt, toleranceMs);
}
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
function isBoundaryOnlyIncomplete(reasons) {
  return reasons.length > 0 && reasons.every((reason) => reason === "missing_period_start" || reason === "missing_period_end");
}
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
var DAY_MS3, MINUTE_MS2, DAILY_BOUNDARY_TOLERANCE_MS, WEEKLY_BOUNDARY_TOLERANCE_MS, MONTHLY_BOUNDARY_TOLERANCE_MS, DAILY_EXPECTED_SAMPLE_COUNT, DAILY_MINIMUM_SAMPLE_COUNT, SUMMARY_BOUNDARY_TOLERANCE_RATIO, WEEKLY_MEMBER_BOUNDARY_TOLERANCE_MS, MONTHLY_MEMBER_BOUNDARY_TOLERANCE_MS, KNOWN_DAILY_STREAM_GAPS, EMAIL_WEEKLY_FROM, EMAIL_WEEKLY_TO_EXCLUSIVE, SUMMARY_COLLECTION_INTERVALS_MS;
var init_period_completeness = __esm({
  "../packages/sh-shared/period-completeness.mjs"() {
    init_api_utils();
    DAY_MS3 = 864e5;
    MINUTE_MS2 = 6e4;
    DAILY_BOUNDARY_TOLERANCE_MS = 15 * MINUTE_MS2;
    WEEKLY_BOUNDARY_TOLERANCE_MS = 7 * DAY_MS3 * 0.05;
    MONTHLY_BOUNDARY_TOLERANCE_MS = 30 * DAY_MS3 * 0.05;
    DAILY_EXPECTED_SAMPLE_COUNT = 1440;
    DAILY_MINIMUM_SAMPLE_COUNT = 1;
    SUMMARY_BOUNDARY_TOLERANCE_RATIO = 0.05;
    WEEKLY_MEMBER_BOUNDARY_TOLERANCE_MS = DAY_MS3;
    MONTHLY_MEMBER_BOUNDARY_TOLERANCE_MS = 3 * DAY_MS3;
    KNOWN_DAILY_STREAM_GAPS = /* @__PURE__ */ new Set(["2026-04-30"]);
    EMAIL_WEEKLY_FROM = "2026-01-01";
    EMAIL_WEEKLY_TO_EXCLUSIVE = "2026-07-01";
    SUMMARY_COLLECTION_INTERVALS_MS = [MINUTE_MS2, 5 * MINUTE_MS2];
    __name(finiteNumber2, "finiteNumber");
    __name(validDate, "validDate");
    __name(validMonth, "validMonth");
    __name(periodBoundaryToleranceMs, "periodBoundaryToleranceMs");
    __name(memberBoundaryToleranceMs, "memberBoundaryToleranceMs");
    __name(parseQualityFlags, "parseQualityFlags");
    __name(appendFlags, "appendFlags");
    __name(nextMonthKey, "nextMonthKey");
    __name(expectedPeriodBounds, "expectedPeriodBounds");
    __name(currentPeriodKey, "currentPeriodKey");
    __name(isTrustedEmailWeekly, "isTrustedEmailWeekly");
    __name(withinPeriodBoundaryTolerance, "withinPeriodBoundaryTolerance");
    __name(evaluatePeriodCompleteness, "evaluatePeriodCompleteness");
    __name(qualityFlagsForReasons, "qualityFlagsForReasons");
    __name(loadSummaryDailyCoverage, "loadSummaryDailyCoverage");
    __name(inferCollectionIntervalMs, "inferCollectionIntervalMs");
    __name(dailyListenerCoverage, "dailyListenerCoverage");
    __name(summaryListenerCoverage, "summaryListenerCoverage");
    __name(nearestDailyMemberBoundary, "nearestDailyMemberBoundary");
    __name(resolveMemberBoundary, "resolveMemberBoundary");
    __name(summaryMetricAssessment, "summaryMetricAssessment");
    __name(isBoundaryOnlyIncomplete, "isBoundaryOnlyIncomplete");
    __name(dailyMemberMetrics, "dailyMemberMetrics");
    __name(applyDailyCompleteness, "applyDailyCompleteness");
    __name(applySummaryCompleteness, "applySummaryCompleteness");
  }
});

// ../packages/sh-shared/period-boundary-preaggregate.mjs
function finite(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function previousPeriodKey(mode, key) {
  const bounds = expectedPeriodBounds(mode, key);
  if (!bounds) return null;
  const before = bounds.start - 1;
  return currentPeriodKey(mode, before);
}
function periodBoundaryCandidates(observedAt) {
  const observed = finite(observedAt);
  if (observed == null || observed < 0) return [];
  const candidates = [];
  for (const mode of MODES) {
    const current = currentPeriodKey(mode, observed);
    const keys = /* @__PURE__ */ new Set([current, previousPeriodKey(mode, current)]);
    const tolerance = periodBoundaryToleranceMs(mode);
    for (const periodKey of keys) {
      const bounds = expectedPeriodBounds(mode, periodKey);
      if (!bounds) continue;
      for (const [boundaryName, targetAt] of [["start", bounds.start], ["end", bounds.end]]) {
        const distance = Math.abs(observed - targetAt);
        const aligned = Math.floor(observed / MINUTE_MS3) % PREAGGREGATE_STEP_MINUTES === 0;
        if (distance <= tolerance && (distance === 0 || aligned)) {
          candidates.push({ mode, period_key: periodKey, boundary_name: boundaryName, target_at: targetAt });
        }
      }
    }
  }
  return candidates;
}
async function savePeriodBoundaryEvidence(db, observedAt, data = {}) {
  if (!db?.prepare) return { written: 0, skipped: true, reason: "db-missing" };
  const observed = finite(observedAt);
  const candidates = periodBoundaryCandidates(observed);
  if (!candidates.length) return { written: 0, skipped: true, reason: "outside-boundary-window" };
  const streamValue = finite(data?.current_stream_count) ?? finite(data?.total_listens);
  const memberValue = finite(data?.total_member_count);
  const sourceId = finite(data?.id) ?? finite(data?.snapshot_id);
  const statements = candidates.map((candidate) => db.prepare(UPSERT_SQL).bind(
    candidate.mode,
    candidate.period_key,
    candidate.boundary_name,
    candidate.target_at,
    observed,
    streamValue == null ? null : observed,
    streamValue,
    memberValue == null ? null : observed,
    memberValue,
    sourceId,
    Date.now()
  ));
  try {
    const results = typeof db.batch === "function" ? await db.batch(statements) : await Promise.all(statements.map((statement) => statement.run()));
    return {
      written: results.reduce((total, result) => total + Number(result?.meta?.changes || 0), 0),
      candidates: candidates.length,
      skipped: false
    };
  } catch (error) {
    if (/no such table:\s*sh_period_boundary_evidence/i.test(String(error?.message || error))) {
      return { written: 0, skipped: true, reason: "migration-pending" };
    }
    throw error;
  }
}
var MODES, PREAGGREGATE_STEP_MINUTES, MINUTE_MS3, UPSERT_SQL;
var init_period_boundary_preaggregate = __esm({
  "../packages/sh-shared/period-boundary-preaggregate.mjs"() {
    init_period_completeness();
    MODES = Object.freeze(["daily", "weekly", "monthly"]);
    PREAGGREGATE_STEP_MINUTES = 15;
    MINUTE_MS3 = 6e4;
    UPSERT_SQL = `INSERT INTO sh_period_boundary_evidence (
    mode,period_key,boundary_name,target_at,observed_at,
    stream_observed_at,stream_value,member_observed_at,member_value,
    source_id,updated_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
  ON CONFLICT(mode,period_key,boundary_name) DO UPDATE SET
    target_at=excluded.target_at,
    observed_at=CASE WHEN
      ABS(excluded.observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.observed_at>sh_period_boundary_evidence.observed_at)
          OR (excluded.boundary_name='end' AND excluded.observed_at<sh_period_boundary_evidence.observed_at)
        )
      ) THEN excluded.observed_at ELSE sh_period_boundary_evidence.observed_at END,
    stream_observed_at=CASE WHEN excluded.stream_value IS NOT NULL AND (
      sh_period_boundary_evidence.stream_value IS NULL
      OR ABS(excluded.stream_observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.stream_observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.stream_observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.stream_observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.stream_observed_at>sh_period_boundary_evidence.stream_observed_at)
          OR (excluded.boundary_name='end' AND excluded.stream_observed_at<sh_period_boundary_evidence.stream_observed_at)
        )
      )
    ) THEN excluded.stream_observed_at ELSE sh_period_boundary_evidence.stream_observed_at END,
    stream_value=CASE WHEN excluded.stream_value IS NOT NULL AND (
      sh_period_boundary_evidence.stream_value IS NULL
      OR ABS(excluded.stream_observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.stream_observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.stream_observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.stream_observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.stream_observed_at>sh_period_boundary_evidence.stream_observed_at)
          OR (excluded.boundary_name='end' AND excluded.stream_observed_at<sh_period_boundary_evidence.stream_observed_at)
        )
      )
    ) THEN excluded.stream_value ELSE sh_period_boundary_evidence.stream_value END,
    member_observed_at=CASE WHEN excluded.member_value IS NOT NULL AND (
      sh_period_boundary_evidence.member_value IS NULL
      OR ABS(excluded.member_observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.member_observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.member_observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.member_observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.member_observed_at>sh_period_boundary_evidence.member_observed_at)
          OR (excluded.boundary_name='end' AND excluded.member_observed_at<sh_period_boundary_evidence.member_observed_at)
        )
      )
    ) THEN excluded.member_observed_at ELSE sh_period_boundary_evidence.member_observed_at END,
    member_value=CASE WHEN excluded.member_value IS NOT NULL AND (
      sh_period_boundary_evidence.member_value IS NULL
      OR ABS(excluded.member_observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.member_observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.member_observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.member_observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.member_observed_at>sh_period_boundary_evidence.member_observed_at)
          OR (excluded.boundary_name='end' AND excluded.member_observed_at<sh_period_boundary_evidence.member_observed_at)
        )
      )
    ) THEN excluded.member_value ELSE sh_period_boundary_evidence.member_value END,
    source_id=CASE WHEN excluded.observed_at=sh_period_boundary_evidence.observed_at THEN excluded.source_id ELSE sh_period_boundary_evidence.source_id END,
    updated_at=excluded.updated_at
  WHERE
    ABS(excluded.observed_at-sh_period_boundary_evidence.target_at)
      < ABS(sh_period_boundary_evidence.observed_at-sh_period_boundary_evidence.target_at)
    OR (
      ABS(excluded.observed_at-sh_period_boundary_evidence.target_at)
        = ABS(sh_period_boundary_evidence.observed_at-sh_period_boundary_evidence.target_at)
      AND (
        (excluded.boundary_name='start' AND excluded.observed_at>sh_period_boundary_evidence.observed_at)
        OR (excluded.boundary_name='end' AND excluded.observed_at<sh_period_boundary_evidence.observed_at)
      )
    )
    OR (excluded.stream_value IS NOT NULL AND (
      sh_period_boundary_evidence.stream_value IS NULL
      OR ABS(excluded.stream_observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.stream_observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.stream_observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.stream_observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.stream_observed_at>sh_period_boundary_evidence.stream_observed_at)
          OR (excluded.boundary_name='end' AND excluded.stream_observed_at<sh_period_boundary_evidence.stream_observed_at)
        )
      )
    ))
    OR (excluded.member_value IS NOT NULL AND (
      sh_period_boundary_evidence.member_value IS NULL
      OR ABS(excluded.member_observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.member_observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.member_observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.member_observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.member_observed_at>sh_period_boundary_evidence.member_observed_at)
          OR (excluded.boundary_name='end' AND excluded.member_observed_at<sh_period_boundary_evidence.member_observed_at)
        )
      )
    ))`;
    __name(finite, "finite");
    __name(previousPeriodKey, "previousPeriodKey");
    __name(periodBoundaryCandidates, "periodBoundaryCandidates");
    __name(savePeriodBoundaryEvidence, "savePeriodBoundaryEvidence");
  }
});

// ../packages/sh-shared/queue-reachability.mjs
function numberOrNull(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
function checkpointMs(env = {}) {
  const parsed = Math.trunc(Number(env.QUEUE_STABLE_CHECKPOINT_MINUTES));
  const minutes = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, MAX_CHECKPOINT_MINUTES) : QUEUE_REACHABILITY_CHECKPOINT_MS / MINUTE_MS4;
  return minutes * MINUTE_MS4;
}
function cacheFor(db) {
  if (!db || typeof db !== "object" && typeof db !== "function") return null;
  let cache2 = reachabilityCache.get(db);
  if (!cache2) {
    cache2 = /* @__PURE__ */ new Map();
    reachabilityCache.set(db, cache2);
  }
  return cache2;
}
function cacheKey2(data) {
  const stationId = numberOrNull(data?.station_id);
  const startTime = numberOrNull(data?.start_time);
  return stationId == null || startTime == null ? null : `${stationId}:${startTime}`;
}
function markQueueReachability(db, observedAt, data) {
  const key = cacheKey2(data);
  const observed = numberOrNull(observedAt);
  const cache2 = cacheFor(db);
  if (!cache2 || !key || observed == null) return false;
  cache2.set(key, { observed_at: observed, is_paused: bool(data?.is_paused) });
  return true;
}
function cachedCheckpointStillFresh(db, observedAt, data, env) {
  const key = cacheKey2(data);
  const observed = numberOrNull(observedAt);
  const cache2 = cacheFor(db);
  if (!cache2 || !key || observed == null) return false;
  const previous = cache2.get(key);
  if (!previous || previous.is_paused !== bool(data?.is_paused)) return false;
  const previousAt = Number(previous.observed_at);
  return observed >= previousAt && observed - previousAt < checkpointMs(env);
}
function queueReachabilityStatement(db, observedAt, data, env = {}) {
  const stationId = numberOrNull(data?.station_id);
  const queueId = numberOrNull(data?.queue_id);
  const startTime = numberOrNull(data?.start_time);
  const paused = bool(data?.is_paused);
  const observed = numberOrNull(observedAt);
  const interval = checkpointMs(env);
  return db.prepare(`INSERT INTO sh_queue_snapshots (
      observed_at,station_id,queue_id,start_time,is_paused,raw_json
    )
    SELECT ?,?,?,?,?,?
    WHERE ? IS NOT NULL AND ? IS NOT NULL AND ? IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM sh_queue_snapshots latest
        WHERE latest.id=(
          SELECT prior.id
          FROM sh_queue_snapshots prior
          WHERE prior.station_id IS ? AND prior.start_time IS ?
            AND prior.observed_at<=?
          ORDER BY prior.observed_at DESC,prior.id DESC
          LIMIT 1
        )
          AND latest.observed_at>?
          AND COALESCE(latest.is_paused,0)=COALESCE(?,0)
      )`).bind(
    observed,
    stationId,
    queueId,
    startTime,
    paused,
    checkpointRaw,
    observed,
    stationId,
    startTime,
    stationId,
    startTime,
    observed,
    observed == null ? null : observed - interval,
    paused
  );
}
async function saveQueueReachability(db, observedAt, data, env = {}) {
  if (cachedCheckpointStillFresh(db, observedAt, data, env)) {
    return { inserted: false, skipped: true, reason: "checkpoint-cache-hit" };
  }
  const result = await queueReachabilityStatement(db, observedAt, data, env).run();
  markQueueReachability(db, observedAt, data);
  return { inserted: Number(result?.meta?.changes || 0) > 0, skipped: false };
}
var checkpointRaw, MINUTE_MS4, MAX_CHECKPOINT_MINUTES, reachabilityCache, QUEUE_REACHABILITY_CHECKPOINT_MS;
var init_queue_reachability = __esm({
  "../packages/sh-shared/queue-reachability.mjs"() {
    init_api_utils();
    checkpointRaw = JSON.stringify({ checkpoint: true });
    MINUTE_MS4 = 6e4;
    MAX_CHECKPOINT_MINUTES = 60;
    reachabilityCache = /* @__PURE__ */ new WeakMap();
    QUEUE_REACHABILITY_CHECKPOINT_MS = 60 * MINUTE_MS4;
    __name(numberOrNull, "numberOrNull");
    __name(checkpointMs, "checkpointMs");
    __name(cacheFor, "cacheFor");
    __name(cacheKey2, "cacheKey");
    __name(markQueueReachability, "markQueueReachability");
    __name(cachedCheckpointStillFresh, "cachedCheckpointStillFresh");
    __name(queueReachabilityStatement, "queueReachabilityStatement");
    __name(saveQueueReachability, "saveQueueReachability");
  }
});

// ../packages/sh-shared/queue-ingest-state.mjs
var CHECKPOINT_MS2;
var init_queue_ingest_state = __esm({
  "../packages/sh-shared/queue-ingest-state.mjs"() {
    init_api_utils();
    CHECKPOINT_MS2 = 60 * 60 * 1e3;
  }
});

// ../packages/sh-shared/ingest.mjs
function normalizeMetadataArtist(value) {
  const original = text3(value);
  if (!original) return null;
  const key = original.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
  return SAKAMICHI_ARTIST_NAMES.get(key) || original;
}
function normalizeMetadataDisplayTitle(track, artist) {
  const title = text3(track?.title);
  const originalArtist = text3(track?.artist);
  const originalDisplayTitle = text3(track?.display_title);
  if (!title || !originalArtist || !artist || artist === originalArtist) return originalDisplayTitle;
  if (!originalDisplayTitle || originalDisplayTitle === `${title} \u2014 ${originalArtist}`) {
    return `${title} \u2014 ${artist}`;
  }
  return originalDisplayTitle;
}
function ingestOptimizedBody(env, body) {
  if (!env?.DB) return NO_OPTIMIZED_INGEST;
  const handler = INGEST_HANDLERS[body?.type];
  if (!handler) return NO_OPTIMIZED_INGEST;
  return handler(env, body, observedAtFrom(body), body?.data ?? {});
}
var SAKAMICHI_ARTIST_NAMES, INGEST_HANDLERS, NO_OPTIMIZED_INGEST;
var init_ingest = __esm({
  "../packages/sh-shared/ingest.mjs"() {
    init_api_utils();
    init_d1_optimized_ingest();
    init_d1_queue_like_write_filter();
    init_period_boundary_preaggregate();
    init_queue_reachability();
    init_queue_ingest_state();
    SAKAMICHI_ARTIST_NAMES = /* @__PURE__ */ new Map([
      ["sakurazaka46", "\u6AFB\u574246"],
      ["hinatazaka46", "\u65E5\u5411\u574246"],
      ["nogizaka46", "\u4E43\u6728\u574246"]
    ]);
    __name(normalizeMetadataArtist, "normalizeMetadataArtist");
    __name(normalizeMetadataDisplayTitle, "normalizeMetadataDisplayTitle");
    INGEST_HANDLERS = {
      snapshot: /* @__PURE__ */ __name(async (env, body, observedAt, data) => {
        const snapshot = await saveLeanSnapshot(env.DB, observedAt, data);
        const boundary = await savePeriodBoundaryEvidence(env.DB, observedAt, data);
        return {
          ok: true,
          type: body.type,
          accepted: true,
          ...snapshot,
          period_boundary_rows_written: boundary.written,
          period_boundary_candidates: boundary.candidates || 0,
          period_boundary_skipped: boundary.skipped === true
        };
      }, "snapshot"),
      queue: /* @__PURE__ */ __name(async (env, body, observedAt, data) => {
        const result = await saveLeanQueue(withoutQueueItemLikeMirrors(env.DB), observedAt, body);
        const structuralSnapshotWritten = result.structureChanged === true && result.claim.accepted === true;
        if (structuralSnapshotWritten) markQueueReachability(env.DB, observedAt, data);
        const reachability = structuralSnapshotWritten ? { inserted: false, skipped: true } : await saveQueueReachability(env.DB, observedAt, data, env);
        return {
          ok: true,
          type: body.type,
          accepted: result.claim.accepted,
          duplicate: result.claim.duplicate || false,
          claim_reason: result.claim.reason || null,
          queue_inspected: result.inspected,
          structure_changed: result.structureChanged === true,
          likes_changed: result.likesChanged === true,
          complete_likes: result.completeLikes !== false,
          queue_items_written: result.itemsWritten,
          like_observations_written: result.observationsWritten,
          reachability_checkpoint_written: reachability.inserted,
          reachability_checkpoint_skipped: reachability.skipped === true,
          reachability_recorded: structuralSnapshotWritten || reachability.inserted
        };
      }, "queue"),
      collector_heartbeat: /* @__PURE__ */ __name(async (env, body, observedAt, data) => {
        const result = await saveLeanHeartbeat(env.DB, observedAt, {
          ...data,
          collector_id: data?.collector_id || body?.collector_id
        });
        return { ok: true, type: body.type, accepted: result.accepted };
      }, "collector_heartbeat"),
      track_metadata: /* @__PURE__ */ __name(async (env, body, observedAt, data) => {
        const tracks = Array.isArray(data?.tracks) ? data.tracks : [];
        const statements = tracks.filter((track) => track?.spotify_id).map((track) => {
          const artist = normalizeMetadataArtist(track.artist);
          const displayTitle = normalizeMetadataDisplayTitle(track, artist);
          return env.DB.prepare(`INSERT INTO sh_track_metadata (
        spotify_id,isrc,title,artist,display_title,thumbnail_url,
        spotify_url,source,fetched_at,raw_json
      ) VALUES (?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(spotify_id) DO UPDATE SET
        isrc=COALESCE(excluded.isrc,sh_track_metadata.isrc),
        title=COALESCE(excluded.title,sh_track_metadata.title),
        artist=COALESCE(excluded.artist,sh_track_metadata.artist),
        display_title=COALESCE(excluded.display_title,sh_track_metadata.display_title),
        thumbnail_url=COALESCE(excluded.thumbnail_url,sh_track_metadata.thumbnail_url),
        spotify_url=COALESCE(excluded.spotify_url,sh_track_metadata.spotify_url),
        source=excluded.source,
        fetched_at=excluded.fetched_at,
        raw_json=COALESCE(excluded.raw_json,sh_track_metadata.raw_json)
      WHERE
        (excluded.isrc IS NOT NULL AND excluded.isrc IS NOT sh_track_metadata.isrc)
        OR (excluded.title IS NOT NULL AND excluded.title IS NOT sh_track_metadata.title)
        OR (excluded.artist IS NOT NULL AND excluded.artist IS NOT sh_track_metadata.artist)
        OR (excluded.display_title IS NOT NULL AND excluded.display_title IS NOT sh_track_metadata.display_title)
        OR (excluded.thumbnail_url IS NOT NULL AND excluded.thumbnail_url IS NOT sh_track_metadata.thumbnail_url)
        OR (excluded.spotify_url IS NOT NULL AND excluded.spotify_url IS NOT sh_track_metadata.spotify_url)
        OR excluded.source IS NOT sh_track_metadata.source
        OR (excluded.raw_json IS NOT NULL AND excluded.raw_json IS NOT sh_track_metadata.raw_json)`).bind(
            text3(track.spotify_id),
            text3(track.isrc)?.trim().toUpperCase() || null,
            text3(track.title),
            artist,
            displayTitle,
            text3(track.thumbnail_url),
            text3(track.spotify_url),
            text3(track.source || "spotify_oembed"),
            num(track.fetched_at) ?? observedAt,
            rawJson(track.raw)
          );
        });
        const batchResult = statements.length ? await env.DB.batch(statements) : [];
        const written = Array.isArray(batchResult) ? batchResult.reduce(
          (total, result) => total + Number(result?.meta?.changes || 0),
          0
        ) : statements.length;
        return {
          ok: true,
          type: body.type,
          accepted: true,
          tracks_written: written
        };
      }, "track_metadata")
    };
    NO_OPTIMIZED_INGEST = Promise.resolve(null);
    __name(ingestOptimizedBody, "ingestOptimizedBody");
  }
});

// src/queue-analysis-transfer.js
function transferMetadata(transfer = {}) {
  return {
    source_structural_hash: typeof transfer.source_structural_hash === "string" ? transfer.source_structural_hash : null,
    source_likes_hash: typeof transfer.source_likes_hash === "string" ? transfer.source_likes_hash : null,
    total_track_count: Number.isFinite(Number(transfer.total_track_count)) ? Number(transfer.total_track_count) : null,
    materialized_track_count: Number.isFinite(Number(transfer.materialized_track_count)) ? Number(transfer.materialized_track_count) : null
  };
}
function serializedQueueAnalysis(queue) {
  if (!queue) return null;
  const transfer = objectValue(queue[QUEUE_TRANSFER_ANALYSIS]);
  const structural = objectValue(queue[QUEUE_STRUCTURAL_PAYLOAD2]);
  const likes = objectValue(queue?.tracks?.[QUEUE_LIKE_ANALYSIS2]);
  if (!structural && !likes && !transfer) return null;
  return {
    structural: structural || transfer?.structural || null,
    likes: likes || transfer?.likes || null,
    structural_hash: transfer?.structural_hash || null,
    likes_hash: transfer?.likes_hash || null,
    ...transferMetadata({
      ...transfer,
      source_structural_hash: queue.source_structural_hash ?? transfer?.source_structural_hash,
      source_likes_hash: queue.source_likes_hash ?? transfer?.source_likes_hash,
      total_track_count: queue.total_track_count ?? transfer?.total_track_count,
      materialized_track_count: queue.materialized_track_count ?? transfer?.materialized_track_count
    })
  };
}
var QUEUE_STRUCTURAL_PAYLOAD2, QUEUE_LIKE_ANALYSIS2, QUEUE_TRANSFER_ANALYSIS;
var init_queue_analysis_transfer = __esm({
  "src/queue-analysis-transfer.js"() {
    init_ingest_claim();
    init_shared_utils();
    QUEUE_STRUCTURAL_PAYLOAD2 = /* @__PURE__ */ Symbol.for("stationhead.queue.structural-payload");
    QUEUE_LIKE_ANALYSIS2 = /* @__PURE__ */ Symbol.for("stationhead.queue.like-analysis");
    QUEUE_TRANSFER_ANALYSIS = /* @__PURE__ */ Symbol.for("stationhead.queue.transfer-analysis");
    __name(transferMetadata, "transferMetadata");
    __name(serializedQueueAnalysis, "serializedQueueAnalysis");
  }
});

// src/snapshot-analysis-transfer.js
async function fallbackSnapshot(db, observedAt, data) {
  const { saveLeanSnapshot: saveLeanSnapshot2 } = await Promise.resolve().then(() => (init_d1_lean_ingest(), d1_lean_ingest_exports));
  return saveLeanSnapshot2(db, observedAt, data);
}
async function savePreparedSnapshot(db, observedAt, data) {
  const analysis = data?.[SNAPSHOT_ANALYSIS];
  if (!analysis?.frame || typeof analysis.hash !== "string") {
    return fallbackSnapshot(db, observedAt, data);
  }
  const frame = analysis.frame;
  const channelKey = String(frame.channelId ?? `station:${frame.stationId ?? 0}`);
  const current = await db.prepare(`SELECT payload_hash,last_snapshot_at
    FROM sh_snapshot_current WHERE channel_key=?`).bind(channelKey).first();
  if (current?.payload_hash === analysis.hash && observedAt - Number(current.last_snapshot_at || 0) < SNAPSHOT_CHECKPOINT_MS2) {
    return {
      inserted: false,
      skipped: true,
      reportedStreamCount: frame.streamCount,
      reported_stream_count: frame.streamCount
    };
  }
  const common = [
    observedAt,
    frame.channelId,
    frame.channelAlias,
    frame.channelName,
    frame.stationId,
    frame.isLaunched,
    frame.isBroadcasting,
    frame.chatStatus,
    frame.listenerCount,
    frame.onlineMemberCount,
    frame.totalMemberCount,
    frame.guestCount,
    frame.cumulativeListenerCount,
    frame.streamGoal,
    frame.streamCount,
    null,
    frame.hostAccountId,
    frame.hostHandle,
    frame.broadcastStartTime
  ];
  await db.batch([
    db.prepare(`INSERT INTO sh_channel_snapshots (
      observed_at,channel_id,channel_alias,channel_name,station_id,
      is_launched,is_broadcasting,chat_status,listener_count,online_member_count,
      total_member_count,guest_count,total_listens,stream_goal,current_stream_count,
      validated_stream_count,host_account_id,host_handle,broadcast_start_time,comment_velocity,raw_json
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,?)`).bind(...common, rawJson(frame.metadata)),
    db.prepare(`INSERT INTO sh_snapshot_current(
        channel_key,payload_hash,last_snapshot_at,last_stream_count,last_stream_at,updated_at
      ) VALUES(?,?,?,?,?,?) ON CONFLICT(channel_key) DO UPDATE SET
      payload_hash=excluded.payload_hash,last_snapshot_at=excluded.last_snapshot_at,
      last_stream_count=NULL,last_stream_at=NULL,
      updated_at=excluded.updated_at
      WHERE excluded.last_snapshot_at>=COALESCE(sh_snapshot_current.last_snapshot_at,0)`).bind(channelKey, analysis.hash, observedAt, null, null, Date.now())
  ]);
  return {
    inserted: true,
    skipped: false,
    reportedStreamCount: frame.streamCount,
    reported_stream_count: frame.streamCount
  };
}
var SNAPSHOT_ANALYSIS, SNAPSHOT_CHECKPOINT_MS2;
var init_snapshot_analysis_transfer = __esm({
  "src/snapshot-analysis-transfer.js"() {
    init_ingest_claim();
    init_api_utils();
    SNAPSHOT_ANALYSIS = /* @__PURE__ */ Symbol.for("stationhead.snapshot.analysis");
    SNAPSHOT_CHECKPOINT_MS2 = 5 * 6e4;
    __name(fallbackSnapshot, "fallbackSnapshot");
    __name(savePreparedSnapshot, "savePreparedSnapshot");
  }
});

// src/collector-ingest.js
var collector_ingest_exports = {};
__export(collector_ingest_exports, {
  ingest: () => ingest,
  snapshotPersistenceDue: () => snapshotPersistenceDue
});
function skippedSnapshotPersistence(type) {
  return {
    ok: true,
    type,
    accepted: true,
    deferred: false,
    inserted: false,
    skipped: true,
    reason: "snapshot-persistence-not-due"
  };
}
async function resolveIngestResult(result, type, options) {
  const directResult = await result;
  if (!directResult) throw new Error(`Direct D1 ingest is unavailable for type=${type}`);
  return options?.returnDetails === true ? directResult : null;
}
async function deferPersistence(env, type, data, observedAt, options = null) {
  if (!env?.PERSIST_QUEUE?.send || !["snapshot", "queue"].includes(type)) return null;
  if (type === "snapshot" && !snapshotPersistenceDue(env, observedAt)) {
    return skippedSnapshotPersistence(type);
  }
  const collectorId = env?.COLLECTOR_ID || "cloudflare-worker";
  let analysis = null;
  if (type === "snapshot") analysis = data?.[SNAPSHOT_ANALYSIS2] || null;
  if (type === "queue") analysis = serializedQueueAnalysis(data);
  await env.PERSIST_QUEUE.send({
    message_type: "stationhead-persistence-task",
    message_version: 1,
    task: type,
    observed_at: observedAt,
    collector_id: collectorId,
    data,
    analysis,
    metadata_requested: type === "queue" && options?.metadataRequested === true
  }, { contentType: "json" });
  if (type === "snapshot") {
    return { ok: true, type, accepted: true, deferred: true, inserted: false, skipped: false };
  }
  return {
    ok: true,
    type,
    accepted: true,
    deferred: true,
    queue_inspected: false,
    structure_changed: false,
    likes_changed: false,
    queue_items_written: 0,
    like_observations_written: 0
  };
}
async function optimizedIngest(env, type, data, observedAt, options = null) {
  if (type === "snapshot" && !snapshotPersistenceDue(env, observedAt)) {
    return skippedSnapshotPersistence(type);
  }
  const deferred = await deferPersistence(env, type, data, observedAt, options);
  if (deferred) return deferred;
  if (type === "snapshot" && env?.DB) {
    return savePreparedSnapshot(env.DB, observedAt, data).then((details) => ({
      ok: true,
      type,
      accepted: true,
      ...details
    }));
  }
  return ingestOptimizedBody(env, {
    type,
    observed_at: observedAt,
    collector_id: env?.COLLECTOR_ID || "cloudflare-worker",
    data
  });
}
function ingest(env, type, data, observedAt, options = null) {
  const result = optimizedIngest(env, type, data, observedAt, options);
  if (env?.DB && (type === "queue" || type === "comments")) return result;
  return resolveIngestResult(result, type, options);
}
var SNAPSHOT_ANALYSIS2;
var init_collector_ingest = __esm({
  "src/collector-ingest.js"() {
    init_collector_config();
    init_collector_config();
    init_ingest();
    init_queue_analysis_transfer();
    init_snapshot_analysis_transfer();
    SNAPSHOT_ANALYSIS2 = /* @__PURE__ */ Symbol.for("stationhead.snapshot.analysis");
    __name(skippedSnapshotPersistence, "skippedSnapshotPersistence");
    __name(resolveIngestResult, "resolveIngestResult");
    __name(deferPersistence, "deferPersistence");
    __name(optimizedIngest, "optimizedIngest");
    __name(ingest, "ingest");
  }
});

// src/isrc-metadata.js
var isrc_metadata_exports = {};
__export(isrc_metadata_exports, {
  deezerTrackMetadata: () => deezerTrackMetadata,
  enrichIsrcTracks: () => enrichIsrcTracks,
  fetchIsrcMetadata: () => fetchIsrcMetadata,
  musicBrainzRecordingMetadata: () => musicBrainzRecordingMetadata,
  normalizeIsrc: () => normalizeIsrc
});
function normalizeIsrc(value) {
  const normalized = String(value ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(normalized) ? normalized : null;
}
function musicBrainzRecordingMetadata(payload, isrc, fetchedAt = Date.now()) {
  const recordings = Array.isArray(payload?.recordings) ? payload.recordings : [];
  const recording = recordings.find((item) => text(item?.title)) || null;
  if (!recording) return null;
  const artists = (Array.isArray(recording["artist-credit"]) ? recording["artist-credit"] : []).map((credit) => text(credit?.name || credit?.artist?.name)).filter(Boolean);
  const title = text(recording.title);
  const artist = artists.join(" & ") || null;
  if (!title || !artist) return null;
  return {
    isrc,
    title,
    artist,
    thumbnail_url: null,
    source: "musicbrainz",
    fetched_at: fetchedAt,
    raw_json: JSON.stringify({ recording_id: recording.id || null })
  };
}
function deezerTrackMetadata(payload, isrc, fetchedAt = Date.now()) {
  if (!payload || payload.error) return null;
  const requestedIsrc = normalizeIsrc(isrc);
  const responseIsrc = normalizeIsrc(payload?.isrc);
  if (!requestedIsrc || responseIsrc && responseIsrc !== requestedIsrc) return null;
  const title = text(payload?.title || payload?.title_short);
  const artist = text(payload?.artist?.name);
  if (!title || !artist) return null;
  return {
    isrc: requestedIsrc,
    title,
    artist,
    thumbnail_url: text(
      payload?.album?.cover_xl || payload?.album?.cover_big || payload?.album?.cover_medium || payload?.album?.cover
    ),
    source: "deezer",
    fetched_at: fetchedAt,
    raw_json: JSON.stringify({ track_id: payload?.id || null })
  };
}
async function fetchMusicBrainzMetadata(normalized, config2) {
  const url = `https://musicbrainz.org/ws/2/isrc/${encodeURIComponent(normalized)}?inc=artist-credits&fmt=json`;
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
      "user-agent": USER_AGENT
    },
    signal: combinedAbortSignal(config2.collectionSignal, config2.requestTimeoutMs)
  }).catch(() => null);
  if (!response?.ok) return null;
  const payload = await response.json().catch(() => null);
  return musicBrainzRecordingMetadata(payload, normalized);
}
async function fetchDeezerMetadata(normalized, config2) {
  const url = `https://api.deezer.com/track/isrc:${encodeURIComponent(normalized)}`;
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
      "user-agent": USER_AGENT
    },
    signal: combinedAbortSignal(config2.collectionSignal, config2.requestTimeoutMs)
  }).catch(() => null);
  if (!response?.ok) return null;
  const payload = await response.json().catch(() => null);
  return deezerTrackMetadata(payload, normalized);
}
async function fetchIsrcMetadata(isrc, config2 = {}) {
  const normalized = normalizeIsrc(isrc);
  if (!normalized) return null;
  const deezer = await fetchDeezerMetadata(normalized, config2);
  if (deezer) return deezer;
  return fetchMusicBrainzMetadata(normalized, config2);
}
async function persistIsrcMetadata(db, row) {
  await db.prepare(`INSERT INTO sh_isrc_metadata(
      isrc,title,artist,thumbnail_url,source,fetched_at,raw_json
    ) VALUES(?,?,?,?,?,?,?) ON CONFLICT(isrc) DO UPDATE SET
      title=COALESCE(excluded.title,sh_isrc_metadata.title),
      artist=COALESCE(excluded.artist,sh_isrc_metadata.artist),
      thumbnail_url=COALESCE(excluded.thumbnail_url,sh_isrc_metadata.thumbnail_url),
      source=excluded.source,
      fetched_at=MAX(excluded.fetched_at,sh_isrc_metadata.fetched_at),
      raw_json=COALESCE(excluded.raw_json,sh_isrc_metadata.raw_json)`).bind(
    row.isrc,
    row.title,
    row.artist,
    row.thumbnail_url || null,
    row.source,
    row.fetched_at,
    row.raw_json
  ).run();
}
async function enrichIsrcTracks(env, queue, config2 = {}, dependencies = {}) {
  const db = env?.MINUTE_DB || env?.DB;
  if (!db) return { saved: 0, attempted: 0 };
  const configuredLimit = config2.isrcMetadataLimit ?? env?.ISRC_METADATA_LIMIT ?? 0;
  const limit = Math.max(0, Math.min(1, Math.floor(Number(configuredLimit) || 0)));
  if (!limit) return { saved: 0, attempted: 0 };
  const candidates = [...new Set((queue?.tracks || []).map((track) => normalizeIsrc(track?.isrc)).filter(Boolean))];
  if (!candidates.length) return { saved: 0, attempted: 0 };
  const now = Date.now();
  const placeholders5 = candidates.map(() => "?").join(",");
  let stored;
  try {
    stored = await db.prepare(`SELECT isrc,title,artist,thumbnail_url,fetched_at FROM sh_isrc_metadata
      WHERE isrc IN (${placeholders5})`).bind(...candidates).all();
  } catch {
    return { saved: 0, attempted: 0, skipped: "isrc-metadata-table-missing" };
  }
  const storedByIsrc = new Map((stored.results || []).map((row) => [String(row.isrc), row]));
  const retryable2 = candidates.filter((isrc) => {
    const row = storedByIsrc.get(isrc);
    if (text(row?.title) && text(row?.artist) && text(row?.thumbnail_url)) return false;
    return now - Number(row?.fetched_at || 0) >= RETRY_MS2;
  }).slice(0, limit);
  if (!retryable2.length) return { saved: 0, attempted: 0 };
  const fetchMetadata = dependencies.fetchMetadata || fetchIsrcMetadata;
  let saved = 0;
  for (const isrc of retryable2) {
    const metadata = await fetchMetadata(isrc, config2);
    const row = metadata || {
      isrc,
      title: null,
      artist: null,
      thumbnail_url: null,
      source: "isrc_not_found",
      fetched_at: now,
      raw_json: null
    };
    await persistIsrcMetadata(db, row);
    if (metadata) saved += 1;
  }
  return { saved, attempted: retryable2.length };
}
var RETRY_MS2, USER_AGENT;
var init_isrc_metadata = __esm({
  "src/isrc-metadata.js"() {
    init_request_signal();
    init_shared_utils();
    RETRY_MS2 = 7 * 24 * 60 * 60 * 1e3;
    USER_AGENT = "stationhead-monitor/1.0 (https://github.com/tarematsu/SH)";
    __name(normalizeIsrc, "normalizeIsrc");
    __name(musicBrainzRecordingMetadata, "musicBrainzRecordingMetadata");
    __name(deezerTrackMetadata, "deezerTrackMetadata");
    __name(fetchMusicBrainzMetadata, "fetchMusicBrainzMetadata");
    __name(fetchDeezerMetadata, "fetchDeezerMetadata");
    __name(fetchIsrcMetadata, "fetchIsrcMetadata");
    __name(persistIsrcMetadata, "persistIsrcMetadata");
    __name(enrichIsrcTracks, "enrichIsrcTracks");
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
function positiveInteger4(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
function text4(value) {
  const normalized = String(value ?? "").trim();
  return normalized || null;
}
function normalizedIsrc5(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase() || null;
}
function placeholders2(count) {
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
    `t.id IN (${placeholders2(chunk.length)})`
  ), chunkSize);
}
async function canonicalRowsByIsrcs(db, isrcs, chunkSize) {
  const [direct, viaDictionary] = await Promise.all([
    queryChunked(db, isrcs, (chunk) => `SELECT id AS track_id
      FROM sh_tracks WHERE isrc IN (${placeholders2(chunk.length)})`, chunkSize),
    queryChunked(db, isrcs, (chunk) => `SELECT t.id AS track_id
      FROM sh_track_dictionary AS d
      INNER JOIN sh_tracks AS t ON t.spotify_id=d.spotify_id
      WHERE d.isrc IN (${placeholders2(chunk.length)})
        AND d.spotify_id IS NOT NULL AND TRIM(d.spotify_id)<>''`, chunkSize)
  ]);
  const trackIds = [...new Set([...direct, ...viaDictionary].map((row) => positiveInteger4(row?.track_id)).filter(Boolean))];
  return canonicalRowsByTrackIds(db, trackIds, chunkSize);
}
function canonicalRow(row) {
  if (!row || typeof row !== "object") return null;
  const trackId = positiveInteger4(row.track_id);
  if (trackId == null) return null;
  return {
    track_id: trackId,
    stationhead_track_id: positiveInteger4(row.stationhead_track_id),
    isrc: normalizedIsrc5(row.isrc),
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
  const direct = indexes.byTrackId.get(positiveInteger4(row?.track_id));
  if (direct) return direct;
  const stationhead = indexes.byStationhead.get(positiveInteger4(row?.stationhead_track_id));
  if (stationhead) return stationhead;
  const isrc = normalizedIsrc5(row?.isrc);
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
  const nextIsrc = canonical2.isrc || normalizedIsrc5(row?.isrc) || null;
  const nextSpotifyId = canonical2.spotify_id || text4(row?.spotify_id);
  if (positiveInteger4(row?.track_id) === nextTrackId && (row?.title || null) === nextTitle && (row?.artist || null) === nextArtist && (row?.thumbnail_url || null) === nextThumbnailUrl && normalizedIsrc5(row?.isrc) === nextIsrc && text4(row?.spotify_id) === nextSpotifyId) return row;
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
  const dictionaryRows2 = await queryChunked(
    db,
    spotifyIds,
    (chunk) => `SELECT isrc,spotify_id AS alias_value
      FROM sh_track_dictionary
      WHERE spotify_id IN (${placeholders2(chunk.length)})
        AND spotify_id IS NOT NULL AND TRIM(spotify_id)<>''`,
    chunkSize
  );
  const isrcs = [...new Set(dictionaryRows2.map((row) => normalizedIsrc5(row?.isrc)).filter(Boolean))];
  if (!isrcs.length) return [];
  const aliasRows = await queryChunked(
    db,
    isrcs,
    (chunk) => `SELECT track_id,alias_value AS isrc
      FROM sh_track_aliases
      WHERE alias_type='isrc' AND alias_value IN (${placeholders2(chunk.length)})`,
    chunkSize
  );
  const trackByIsrc = new Map(aliasRows.map((row) => [normalizedIsrc5(row?.isrc), positiveInteger4(row?.track_id)]).filter(([isrc, trackId]) => isrc && trackId != null));
  const unresolvedIsrcs = isrcs.filter((isrc) => !trackByIsrc.has(isrc));
  if (unresolvedIsrcs.length) {
    const directRows = await queryChunked(
      db,
      unresolvedIsrcs,
      (chunk) => `SELECT id AS track_id,isrc
        FROM sh_tracks WHERE isrc IN (${placeholders2(chunk.length)})`,
      chunkSize
    );
    for (const row of directRows) {
      const isrc = normalizedIsrc5(row?.isrc);
      const trackId = positiveInteger4(row?.track_id);
      if (isrc && trackId != null) trackByIsrc.set(isrc, trackId);
    }
  }
  return dictionaryRows2.flatMap((row) => {
    const aliasValue = text4(row?.alias_value);
    const trackId = trackByIsrc.get(normalizedIsrc5(row?.isrc));
    return aliasValue && trackId != null ? [{ track_id: trackId, alias_value: aliasValue }] : [];
  });
}
async function spotifyIdentityMappings(db, spotifyIds, chunkSize) {
  const direct = await queryChunked(
    db,
    spotifyIds,
    (chunk) => `SELECT id AS track_id,spotify_id AS alias_value
      FROM sh_tracks WHERE spotify_id IN (${placeholders2(chunk.length)})`,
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
      WHERE alias_type='spotify_id' AND alias_value IN (${placeholders2(chunk.length)})`,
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
    const trackId = positiveInteger4(mapping?.track_id);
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
    const trackIds = [...new Set(unresolved.map((row) => positiveInteger4(row?.track_id)).filter(Boolean))];
    const stationheadIds = [...new Set(unresolved.filter((row) => positiveInteger4(row?.track_id) == null).map((row) => positiveInteger4(row?.stationhead_track_id)).filter(Boolean))];
    const stationheadMappings = await queryChunked(
      db,
      stationheadIds,
      (chunk) => `SELECT id AS track_id,stationhead_track_id
        FROM sh_tracks WHERE stationhead_track_id IN (${placeholders2(chunk.length)})`,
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
    const isrcs = [...new Set(unresolved.map((row) => normalizedIsrc5(row?.isrc)).filter(Boolean))];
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
var DEFAULT_CHUNK_SIZE;
var init_canonical_track_rows = __esm({
  "../packages/sh-shared/canonical-track-rows.mjs"() {
    __name(canonicalTrackPresentationSql, "canonicalTrackPresentationSql");
    DEFAULT_CHUNK_SIZE = 60;
    __name(positiveInteger4, "positiveInteger");
    __name(text4, "text");
    __name(normalizedIsrc5, "normalizedIsrc");
    __name(placeholders2, "placeholders");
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

// src/stationhead-followers-response.js
function normalizedFollowerHandle(value) {
  return String(value || "").trim().toLowerCase();
}
function emptyFollowersResponse(now) {
  const updatedAt = Number(now) || Date.now();
  return new Response(JSON.stringify({
    ok: true,
    updated_at: updatedAt,
    latest_date: null,
    handles: FOLLOWER_HANDLES,
    rows: [],
    accounts: FOLLOWER_HANDLES.map((handle) => ({
      handle,
      followers: null,
      previous_day_delta: null,
      previous_week_delta: null
    }))
  }), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=30, s-maxage=60",
      "x-api-source": "worker-r2-empty",
      "x-materialized-at": String(updatedAt),
      "x-materialized-cadence-seconds": "60"
    }
  });
}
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
async function normalizeFollowersResponse(response, now = Date.now()) {
  if (!response) return emptyFollowersResponse(now);
  if (response.headers.get("x-followers-normalized") === "1") return response;
  try {
    const payload = await response.clone().json();
    return new Response(JSON.stringify(sanitizeFollowersPayload(payload)), {
      status: response.status,
      headers: response.headers
    });
  } catch {
    return response;
  }
}
var FOLLOWER_HANDLES, FOLLOWER_EXCLUDED_HANDLES;
var init_stationhead_followers_response = __esm({
  "src/stationhead-followers-response.js"() {
    init_shared_utils();
    FOLLOWER_HANDLES = Object.freeze([
      "sakuramankai",
      "sakuramankai2",
      "sakurazaka46jp",
      "nogizaka46smej"
    ]);
    FOLLOWER_EXCLUDED_HANDLES = /* @__PURE__ */ new Set(["46fm", "buddy46"]);
    __name(normalizedFollowerHandle, "normalizedFollowerHandle");
    __name(emptyFollowersResponse, "emptyFollowersResponse");
    __name(sanitizeFollowersPayload, "sanitizeFollowersPayload");
    __name(normalizeFollowersResponse, "normalizeFollowersResponse");
  }
});

// src/pages-response-r2.js
function normalizedModelKey(value) {
  const key = String(value || "").trim();
  return key && key.length <= 256 ? key : null;
}
function freshEnough(updatedAt, now, maximumAgeMs) {
  const age = Number(maximumAgeMs);
  return Number.isFinite(updatedAt) && updatedAt >= 0 && !(Number.isFinite(age) && age >= 0 && now - updatedAt > age);
}
function pagesR2ResponseKey(modelKey) {
  const key = normalizedModelKey(modelKey);
  return key ? `${R2_RESPONSE_KEY_PREFIX}${encodeURIComponent(key)}.json` : null;
}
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
function directMetadata(metadata) {
  if (!metadata) return false;
  return metadata.format === RAW_FORMAT || metadata.headers_json != null || metadata.status != null || metadata.cadence_seconds != null;
}
function pagesR2RawFallbackKey(modelKey) {
  const key = normalizedModelKey(modelKey);
  return key ? `pages-response/raw-fallback-v1/${encodeURIComponent(key)}.json` : null;
}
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
function loadMaterializedR2Response(r2, modelKey, now = Date.now(), maximumAgeMs = Number.MAX_SAFE_INTEGER) {
  return loadCanonicalResponse(r2, modelKey, now, maximumAgeMs);
}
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
var R2_RESPONSE_KEY_PREFIX, RAW_FORMAT;
var init_pages_response_r2 = __esm({
  "src/pages-response-r2.js"() {
    init_stationhead_followers_response();
    init_shared_utils();
    R2_RESPONSE_KEY_PREFIX = "pages-response/v1/";
    RAW_FORMAT = "raw-response-v1";
    __name(normalizedModelKey, "normalizedModelKey");
    __name(freshEnough, "freshEnough");
    __name(pagesR2ResponseKey, "pagesR2ResponseKey");
    __name(saveMaterializedR2Response, "saveMaterializedR2Response");
    __name(responseFromEnvelope, "responseFromEnvelope");
    __name(directMetadata, "directMetadata");
    __name(pagesR2RawFallbackKey, "pagesR2RawFallbackKey");
    __name(responseFromRawReference, "responseFromRawReference");
    __name(loadMaterializedR2RawFallback, "loadMaterializedR2RawFallback");
    __name(loadCanonicalResponse, "loadCanonicalResponse");
    __name(loadMaterializedR2Response, "loadMaterializedR2Response");
    __name(loadMaterializedR2Json, "loadMaterializedR2Json");
  }
});

// src/canonical-track-presentation.js
var init_canonical_track_presentation = __esm({
  "src/canonical-track-presentation.js"() {
    init_canonical_track_rows();
  }
});

// src/read-model-metadata-indexed.js
function normalizedIsrc6(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}
function placeholders3(count) {
  return Array.from({ length: count }, () => "?").join(",");
}
function missingSchema2(error) {
  return /no such table|no such column/i.test(String(error?.message || error));
}
function canonicalUnavailable(error) {
  return missingSchema2(error) || String(error?.message || error).includes(CANONICAL_QUERY_UNAVAILABLE);
}
async function runRows(db, sql, bindings) {
  if (!db?.prepare || !bindings.length) return [];
  const statement = db.prepare(sql).bind(...bindings);
  if (typeof statement?.all !== "function") throw new Error(CANONICAL_QUERY_UNAVAILABLE);
  const result = await statement.all();
  return result?.results || [];
}
function mergeRow(current, rawRow) {
  const row = sanitizeMetadataRow(rawRow);
  if (!current) return row;
  return {
    ...row,
    ...current,
    track_id: safePositiveIntegerOrNull(current.track_id) ?? safePositiveIntegerOrNull(row.track_id),
    title: trackTitleValue(current.title) || trackTitleValue(row.title),
    artist: trackArtistValue(current.artist) || trackArtistValue(row.artist),
    thumbnail_url: current.thumbnail_url || row.thumbnail_url || null,
    fetched_at: Math.max(Number(current.fetched_at || 0), Number(row.fetched_at || 0)) || null
  };
}
function uniqueRows(rows) {
  const byIdentity = /* @__PURE__ */ new Map();
  for (const rawRow of rows || []) {
    const row = sanitizeMetadataRow(rawRow);
    const trackId = safePositiveIntegerOrNull(row?.track_id);
    const spotifyId = text(row?.spotify_id);
    const isrc = normalizedIsrc6(row?.isrc);
    if (trackId == null && !spotifyId && !isrc) continue;
    const key = trackId != null ? `track:${trackId}` : isrc ? `isrc:${isrc}` : `spotify:${spotifyId}`;
    byIdentity.set(key, mergeRow(byIdentity.get(key), {
      ...row,
      track_id: trackId,
      isrc: isrc || row?.isrc || null
    }));
  }
  return [...byIdentity.values()];
}
async function canonicalRowsByTrackId(db, trackIds) {
  if (!trackIds.length) return [];
  return runRows(db, canonicalTrackPresentationSql(`t.id IN (${placeholders3(trackIds.length)})`), trackIds);
}
async function canonicalRowsByIsrc(db, isrcs) {
  if (!isrcs.length) return [];
  const marks = placeholders3(isrcs.length);
  const [trackRows, dictionaryRows2] = await Promise.all([
    runRows(db, `SELECT id AS track_id,isrc FROM sh_tracks WHERE isrc IN (${marks})`, isrcs),
    runRows(db, `SELECT NULL AS track_id,spotify_id,isrc,title,artist,thumbnail_url,
        metadata_fetched_at AS fetched_at
      FROM sh_track_dictionary WHERE isrc IN (${marks})`, isrcs)
  ]);
  const trackIds = [...new Set(trackRows.map((row) => safePositiveIntegerOrNull(row?.track_id)).filter(Boolean))];
  const canonical2 = await canonicalRowsByTrackId(db, trackIds);
  const coveredIsrcs = new Set(canonical2.map((row) => normalizedIsrc6(row?.isrc)).filter(Boolean));
  const dictionaryOnly = dictionaryRows2.filter(
    (row) => !coveredIsrcs.has(normalizedIsrc6(row?.isrc))
  );
  return [...canonical2, ...dictionaryOnly];
}
async function trackIdsBySpotify(db, spotifyIds) {
  if (!spotifyIds.length) return [];
  return runRows(db, `SELECT id AS track_id,spotify_id
    FROM sh_tracks
    WHERE spotify_id IN (${placeholders3(spotifyIds.length)})`, spotifyIds);
}
async function dictionaryRowsBySpotify(db, spotifyIds) {
  if (!spotifyIds.length) return [];
  return runRows(db, `SELECT NULL AS track_id,spotify_id,isrc,title,artist,thumbnail_url,
      metadata_fetched_at AS fetched_at
    FROM sh_track_dictionary
    WHERE spotify_id IS NOT NULL AND TRIM(spotify_id)<>''
      AND spotify_id IN (${placeholders3(spotifyIds.length)})`, spotifyIds);
}
function coveredKeys(rows) {
  return {
    isrcs: new Set((rows || []).map((row) => normalizedIsrc6(row?.isrc)).filter(Boolean)),
    spotifyIds: new Set((rows || []).map((row) => text(row?.spotify_id)).filter(Boolean))
  };
}
async function loadReadModelTrackMetadata(env, spotifyIds, isrcs, trackIds = []) {
  const requestedTrackIds = [...new Set(
    (trackIds || []).map(safePositiveIntegerOrNull).filter(Boolean)
  )].slice(0, MAX_KEYS_PER_TYPE);
  const requestedSpotifyIds = [...new Set(
    (spotifyIds || []).map(text).filter(Boolean)
  )].slice(0, MAX_KEYS_PER_TYPE);
  const requestedIsrcs = [...new Set(
    (isrcs || []).map(normalizedIsrc6).filter(Boolean)
  )].slice(0, MAX_KEYS_PER_TYPE);
  if (!requestedTrackIds.length && !requestedSpotifyIds.length && !requestedIsrcs.length) return [];
  const db = env?.MINUTE_DB;
  if (!db?.prepare) return [];
  try {
    const byTrackId = await canonicalRowsByTrackId(db, requestedTrackIds);
    let resolved = uniqueRows(byTrackId);
    let covered = coveredKeys(resolved);
    const remainingIsrcs = requestedIsrcs.filter((isrc) => !covered.isrcs.has(isrc));
    const byIsrc = await canonicalRowsByIsrc(db, remainingIsrcs);
    if (byIsrc.length) {
      resolved = uniqueRows([...resolved, ...byIsrc]);
      covered = coveredKeys(resolved);
    }
    let remainingSpotifyIds = requestedSpotifyIds.filter((spotifyId) => !covered.spotifyIds.has(spotifyId));
    if (remainingSpotifyIds.length) {
      const spotifyMappings = await trackIdsBySpotify(db, remainingSpotifyIds);
      const mappedTrackIds = [...new Set(spotifyMappings.map((row) => safePositiveIntegerOrNull(row?.track_id)).filter(Boolean))].filter((trackId) => !requestedTrackIds.includes(trackId));
      if (mappedTrackIds.length) {
        const mappedCanonicalRows = await canonicalRowsByTrackId(db, mappedTrackIds);
        if (mappedCanonicalRows.length) {
          resolved = uniqueRows([...resolved, ...mappedCanonicalRows]);
          covered = coveredKeys(resolved);
          remainingSpotifyIds = remainingSpotifyIds.filter((spotifyId) => !covered.spotifyIds.has(spotifyId));
        }
      }
    }
    const bySpotify = await dictionaryRowsBySpotify(db, remainingSpotifyIds);
    return uniqueRows([...resolved, ...bySpotify]);
  } catch (error) {
    if (!canonicalUnavailable(error)) throw error;
    return [];
  }
}
var MAX_KEYS_PER_TYPE, CANONICAL_QUERY_UNAVAILABLE;
var init_read_model_metadata_indexed = __esm({
  "src/read-model-metadata-indexed.js"() {
    init_track_metadata_quality();
    init_shared_utils();
    init_canonical_track_presentation();
    MAX_KEYS_PER_TYPE = 80;
    CANONICAL_QUERY_UNAVAILABLE = "canonical metadata query unavailable";
    __name(normalizedIsrc6, "normalizedIsrc");
    __name(placeholders3, "placeholders");
    __name(missingSchema2, "missingSchema");
    __name(canonicalUnavailable, "canonicalUnavailable");
    __name(runRows, "runRows");
    __name(mergeRow, "mergeRow");
    __name(uniqueRows, "uniqueRows");
    __name(canonicalRowsByTrackId, "canonicalRowsByTrackId");
    __name(canonicalRowsByIsrc, "canonicalRowsByIsrc");
    __name(trackIdsBySpotify, "trackIdsBySpotify");
    __name(dictionaryRowsBySpotify, "dictionaryRowsBySpotify");
    __name(coveredKeys, "coveredKeys");
    __name(loadReadModelTrackMetadata, "loadReadModelTrackMetadata");
  }
});

// src/read-model-stationhead-metadata.js
function positiveInteger5(value) {
  const parsed = integerOrNull(value);
  return parsed != null && parsed > 0 ? parsed : null;
}
function normalizedIsrc7(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}
function placeholders4(count) {
  return Array.from({ length: count }, () => "?").join(",");
}
function missingSchema3(error) {
  return /no such table|no such column/i.test(String(error?.message || error));
}
function mergeRow2(current, rawRow) {
  const row = sanitizeMetadataRow(rawRow);
  if (!row) return current;
  if (!current) return { ...row };
  return {
    ...row,
    ...current,
    track_id: positiveInteger5(current.track_id) ?? positiveInteger5(row.track_id),
    position: integerOrNull(current.position) ?? integerOrNull(row.position),
    queue_track_id: integerOrNull(current.queue_track_id) ?? integerOrNull(row.queue_track_id),
    stationhead_track_id: integerOrNull(current.stationhead_track_id) ?? integerOrNull(row.stationhead_track_id),
    spotify_id: text(current.spotify_id) || text(row.spotify_id),
    isrc: normalizedIsrc7(current.isrc) || normalizedIsrc7(row.isrc) || null,
    title: trackTitleValue(current.title) || trackTitleValue(row.title),
    artist: trackArtistValue(current.artist) || trackArtistValue(row.artist),
    album_name: text(current.album_name) || text(row.album_name),
    thumbnail_url: text(current.thumbnail_url) || text(row.thumbnail_url),
    fetched_at: Math.max(Number(current.fetched_at || 0), Number(row.fetched_at || 0)) || null
  };
}
async function stationheadRows(db, stationheadTrackIds, includeTrackId = true) {
  if (!db?.prepare || !stationheadTrackIds.length) return [];
  try {
    const statement = db.prepare(`SELECT ${includeTrackId ? "id" : "NULL"} AS track_id,
        stationhead_track_id,spotify_id,isrc,
        NULL AS title,NULL AS artist,NULL AS album_name,NULL AS thumbnail_url,
        last_seen_at AS fetched_at
      FROM sh_tracks
      WHERE stationhead_track_id IN (${placeholders4(stationheadTrackIds.length)})
      ORDER BY last_seen_at DESC`).bind(...stationheadTrackIds);
    if (typeof statement?.all !== "function") return [];
    const result = await statement.all();
    return result?.results || [];
  } catch (error) {
    if (missingSchema3(error)) return [];
    throw error;
  }
}
async function latestQueueIdentityRows(db, positions, { source, includeTrackId = true } = {}) {
  if (!db?.prepare || !positions.length) return [];
  if (source !== "minute" && source !== "buddies") {
    throw new TypeError(`latestQueueIdentityRows: unknown source ${String(source)}`);
  }
  const latestQueue = `latest_queue AS (
        SELECT station_id,start_time
        FROM sh_queue_current
        WHERE station_id IS NOT NULL AND start_time IS NOT NULL
        ORDER BY observed_at DESC
        LIMIT 1
      )`;
  const sql = source === "minute" ? `WITH ${latestQueue},
      ranked AS (
        SELECT r.id,r.effective_at,
          ROW_NUMBER() OVER (
            PARTITION BY r.channel_id,COALESCE(r.station_id,-1),r.queue_start_time
            ORDER BY r.effective_at DESC,r.id DESC
          ) AS rn
        FROM latest_queue l
        JOIN sh_queue_revisions r
          ON r.queue_start_time=l.start_time AND r.station_id=l.station_id
          AND r.status='complete'
      )
      SELECT ${includeTrackId ? "i.track_id" : "NULL"} AS track_id,
        i.position,i.queue_track_id,i.stationhead_track_id,i.spotify_id,i.isrc,
        NULL AS title,NULL AS artist,NULL AS album_name,NULL AS thumbnail_url,
        r.effective_at AS fetched_at
      FROM ranked r
      JOIN sh_queue_revision_items i ON i.revision_id=r.id
      WHERE r.rn=1 AND i.position IN (${placeholders4(positions.length)})
      ORDER BY r.effective_at DESC` : `WITH ${latestQueue}
      SELECT ${includeTrackId ? "q.track_id" : "NULL"} AS track_id,
        q.position,q.queue_track_id,q.stationhead_track_id,q.spotify_id,q.isrc,
        NULL AS title,NULL AS artist,NULL AS album_name,NULL AS thumbnail_url,
        q.observed_at AS fetched_at
      FROM latest_queue l
      JOIN sh_queue_items q
        ON q.station_id=l.station_id AND q.start_time=l.start_time
      WHERE q.position IN (${placeholders4(positions.length)})
      ORDER BY q.observed_at DESC`;
  try {
    const statement = db.prepare(sql).bind(...positions);
    if (typeof statement?.all !== "function") return [];
    const result = await statement.all();
    return result?.results || [];
  } catch (error) {
    if (missingSchema3(error)) return [];
    throw error;
  }
}
function collectKeys(tracks, limit) {
  const trackIds = /* @__PURE__ */ new Set();
  const spotifyIds = /* @__PURE__ */ new Set();
  const isrcs = /* @__PURE__ */ new Set();
  const stationheadTrackIds = /* @__PURE__ */ new Set();
  const positions = /* @__PURE__ */ new Set();
  for (let index = 0; index < (tracks || []).length; index += 1) {
    const track = tracks[index];
    if (!track || !trackNeedsHydration(track)) continue;
    const trackId = positiveInteger5(track.track_id);
    const spotifyId = text(track.spotify_id);
    const isrc = normalizedIsrc7(track.isrc);
    const stationheadTrackId = positiveInteger5(track.stationhead_track_id);
    if (trackIds.size < limit && trackId != null) trackIds.add(trackId);
    if (spotifyIds.size < limit && spotifyId) spotifyIds.add(spotifyId);
    if (isrcs.size < limit && isrc) isrcs.add(isrc);
    if (stationheadTrackIds.size < limit && stationheadTrackId != null) {
      stationheadTrackIds.add(stationheadTrackId);
    }
    if (trackId == null && !spotifyId && !isrc && stationheadTrackId == null && positions.size < limit) {
      positions.add(integerOrNull(track.position) ?? index);
    }
    if (trackIds.size === limit && spotifyIds.size === limit && isrcs.size === limit && stationheadTrackIds.size === limit && positions.size === limit) break;
  }
  return { trackIds, spotifyIds, isrcs, stationheadTrackIds, positions };
}
function mergeIdentityRows(rows) {
  const byStationhead = /* @__PURE__ */ new Map();
  for (const rawRow of rows || []) {
    const id = positiveInteger5(rawRow?.stationhead_track_id);
    if (id == null) continue;
    byStationhead.set(id, mergeRow2(byStationhead.get(id), rawRow));
  }
  return [...byStationhead.values()];
}
function mergeQueueIdentityRows(rows) {
  const byPosition = /* @__PURE__ */ new Map();
  for (const rawRow of rows || []) {
    const position = integerOrNull(rawRow?.position);
    if (position == null) continue;
    byPosition.set(position, mergeRow2(byPosition.get(position), rawRow));
  }
  return [...byPosition.values()];
}
function enrichIdentityRows(identityRows, metadataRows2) {
  const byTrackId = /* @__PURE__ */ new Map();
  const bySpotify = /* @__PURE__ */ new Map();
  const byIsrc = /* @__PURE__ */ new Map();
  for (const row of metadataRows2 || []) {
    const trackId = positiveInteger5(row?.track_id);
    const spotifyId = text(row?.spotify_id);
    const isrc = normalizedIsrc7(row?.isrc);
    if (trackId != null) byTrackId.set(trackId, mergeRow2(byTrackId.get(trackId), row));
    if (spotifyId) bySpotify.set(spotifyId, mergeRow2(bySpotify.get(spotifyId), row));
    if (isrc) byIsrc.set(isrc, mergeRow2(byIsrc.get(isrc), row));
  }
  return identityRows.map((row) => {
    const byTrackRow = byTrackId.get(positiveInteger5(row?.track_id));
    const byIsrcRow = byIsrc.get(normalizedIsrc7(row?.isrc));
    const bySpotifyRow = bySpotify.get(text(row?.spotify_id));
    let enriched = row;
    if (byTrackRow) enriched = mergeRow2(enriched, byTrackRow);
    if (bySpotifyRow) enriched = mergeRow2(enriched, bySpotifyRow);
    if (byIsrcRow) enriched = mergeRow2(enriched, byIsrcRow);
    return enriched;
  });
}
async function loadPlaybackReadModelTrackMetadata(env, tracks, limit = 80) {
  const boundedLimit = Math.max(1, Math.trunc(Number(limit) || 80));
  const keys = collectKeys(tracks, boundedLimit);
  if (!keys.trackIds.size && !keys.spotifyIds.size && !keys.isrcs.size && !keys.stationheadTrackIds.size && !keys.positions.size) return [];
  const positions = [...keys.positions];
  const localQueueRows = await latestQueueIdentityRows(
    env?.MINUTE_DB,
    positions,
    { source: "minute", includeTrackId: true }
  );
  const sourceQueueRows = env?.BUDDIES_DB && env.BUDDIES_DB !== env.MINUTE_DB ? await latestQueueIdentityRows(
    env.BUDDIES_DB,
    positions,
    { source: "buddies", includeTrackId: false }
  ) : [];
  const queueIdentityRows = mergeQueueIdentityRows([...localQueueRows, ...sourceQueueRows]);
  for (const row of queueIdentityRows) {
    const trackId = positiveInteger5(row.track_id);
    const stationheadTrackId = positiveInteger5(row.stationhead_track_id);
    const spotifyId = text(row.spotify_id);
    const isrc = normalizedIsrc7(row.isrc);
    if (trackId != null && keys.trackIds.size < boundedLimit) keys.trackIds.add(trackId);
    if (stationheadTrackId != null && keys.stationheadTrackIds.size < boundedLimit) {
      keys.stationheadTrackIds.add(stationheadTrackId);
    }
    if (spotifyId && keys.spotifyIds.size < boundedLimit) keys.spotifyIds.add(spotifyId);
    if (isrc && keys.isrcs.size < boundedLimit) keys.isrcs.add(isrc);
  }
  const stationheadIds = [...keys.stationheadTrackIds];
  const localIdentityRows = await stationheadRows(env?.MINUTE_DB, stationheadIds, true);
  const sourceIdentityRows = env?.BUDDIES_DB && env.BUDDIES_DB !== env.MINUTE_DB ? await stationheadRows(env.BUDDIES_DB, stationheadIds, false) : [];
  const stationheadIdentityRows = mergeIdentityRows([...localIdentityRows, ...sourceIdentityRows]);
  for (const row of stationheadIdentityRows) {
    const trackId = positiveInteger5(row.track_id);
    const spotifyId = text(row.spotify_id);
    const isrc = normalizedIsrc7(row.isrc);
    if (trackId != null && keys.trackIds.size < boundedLimit) keys.trackIds.add(trackId);
    if (spotifyId && keys.spotifyIds.size < boundedLimit) keys.spotifyIds.add(spotifyId);
    if (isrc && keys.isrcs.size < boundedLimit) keys.isrcs.add(isrc);
  }
  const metadataRows2 = keys.trackIds.size || keys.spotifyIds.size || keys.isrcs.size ? await loadReadModelTrackMetadata(
    env,
    [...keys.spotifyIds],
    [...keys.isrcs],
    [...keys.trackIds]
  ) : [];
  const identityRows = [...queueIdentityRows, ...stationheadIdentityRows];
  const enrichedIdentityRows = enrichIdentityRows(identityRows, metadataRows2);
  return [...enrichedIdentityRows, ...metadataRows2];
}
function attachPlaybackReadModelTrackMetadata(queue, rows = []) {
  if (!queue?.tracks?.length || !rows?.length) return queue;
  const byTrackId = /* @__PURE__ */ new Map();
  const byPosition = /* @__PURE__ */ new Map();
  const byQueueTrack = /* @__PURE__ */ new Map();
  const byStationhead = /* @__PURE__ */ new Map();
  const bySpotify = /* @__PURE__ */ new Map();
  const byIsrc = /* @__PURE__ */ new Map();
  for (const rawRow of rows) {
    const row = sanitizeMetadataRow(rawRow);
    const trackId = positiveInteger5(row?.track_id);
    const position = integerOrNull(row?.position);
    const queueTrackId = integerOrNull(row?.queue_track_id);
    const stationheadTrackId = positiveInteger5(row?.stationhead_track_id);
    const spotifyId = text(row?.spotify_id);
    const isrc = normalizedIsrc7(row?.isrc);
    if (trackId != null) byTrackId.set(trackId, mergeRow2(byTrackId.get(trackId), row));
    if (position != null) byPosition.set(position, mergeRow2(byPosition.get(position), row));
    if (queueTrackId != null) byQueueTrack.set(queueTrackId, mergeRow2(byQueueTrack.get(queueTrackId), row));
    if (stationheadTrackId != null) {
      byStationhead.set(stationheadTrackId, mergeRow2(byStationhead.get(stationheadTrackId), row));
    }
    if (spotifyId) bySpotify.set(spotifyId, mergeRow2(bySpotify.get(spotifyId), row));
    if (isrc) byIsrc.set(isrc, mergeRow2(byIsrc.get(isrc), row));
  }
  let changed = false;
  const tracks = queue.tracks.map((track, index) => {
    if (!track || typeof track !== "object") return track;
    const trackId = positiveInteger5(track.track_id);
    const position = integerOrNull(track.position) ?? index;
    const queueTrackId = integerOrNull(track.queue_track_id);
    const stationheadTrackId = positiveInteger5(track.stationhead_track_id);
    const spotifyId = text(track.spotify_id);
    const isrc = normalizedIsrc7(track.isrc);
    let metadata = mergeRow2(null, trackId == null ? null : byTrackId.get(trackId));
    metadata = mergeRow2(metadata, byPosition.get(position));
    const lookupQueueTrackId = queueTrackId ?? integerOrNull(metadata?.queue_track_id);
    if (lookupQueueTrackId != null) metadata = mergeRow2(metadata, byQueueTrack.get(lookupQueueTrackId));
    const lookupStationheadTrackId = stationheadTrackId ?? positiveInteger5(metadata?.stationhead_track_id);
    if (lookupStationheadTrackId != null) {
      metadata = mergeRow2(metadata, byStationhead.get(lookupStationheadTrackId));
    }
    const lookupIsrc = isrc || normalizedIsrc7(metadata?.isrc);
    if (lookupIsrc) metadata = mergeRow2(metadata, byIsrc.get(lookupIsrc));
    const lookupSpotifyId = spotifyId || text(metadata?.spotify_id);
    if (lookupSpotifyId) metadata = mergeRow2(metadata, bySpotify.get(lookupSpotifyId));
    if (!metadata) return track;
    const title = trackTitleValue(track.title) || trackTitleValue(metadata.title);
    const artist = trackArtistValue(track.artist) || trackArtistValue(metadata.artist);
    const albumName = text(track.album_name) || text(metadata.album_name);
    const thumbnailUrl = text(track.thumbnail_url) || text(metadata.thumbnail_url);
    const resolvedTrackId = trackId ?? positiveInteger5(metadata.track_id);
    const resolvedQueueTrackId = queueTrackId ?? integerOrNull(metadata.queue_track_id);
    const resolvedStationheadTrackId = stationheadTrackId ?? positiveInteger5(metadata.stationhead_track_id);
    const resolvedSpotifyId = spotifyId || text(metadata.spotify_id);
    const resolvedIsrc = isrc || normalizedIsrc7(metadata.isrc) || null;
    const identityChanged = resolvedTrackId != null && resolvedTrackId !== trackId || resolvedQueueTrackId != null && resolvedQueueTrackId !== queueTrackId || resolvedStationheadTrackId != null && resolvedStationheadTrackId !== stationheadTrackId || resolvedSpotifyId != null && resolvedSpotifyId !== spotifyId || resolvedIsrc != null && resolvedIsrc !== isrc;
    if (title === track.title && artist === track.artist && albumName === track.album_name && thumbnailUrl === track.thumbnail_url && !identityChanged) return track;
    changed = true;
    const result = {
      ...track,
      title,
      artist,
      album_name: albumName,
      thumbnail_url: thumbnailUrl
    };
    if (resolvedTrackId != null) result.track_id = resolvedTrackId;
    if (resolvedQueueTrackId != null) result.queue_track_id = resolvedQueueTrackId;
    if (resolvedStationheadTrackId != null) result.stationhead_track_id = resolvedStationheadTrackId;
    if (resolvedSpotifyId != null) result.spotify_id = resolvedSpotifyId;
    if (resolvedIsrc != null) result.isrc = resolvedIsrc;
    return result;
  });
  return changed ? { ...queue, tracks } : queue;
}
var init_read_model_stationhead_metadata = __esm({
  "src/read-model-stationhead-metadata.js"() {
    init_read_model_metadata_indexed();
    init_track_metadata_quality();
    init_shared_utils();
    __name(positiveInteger5, "positiveInteger");
    __name(normalizedIsrc7, "normalizedIsrc");
    __name(placeholders4, "placeholders");
    __name(missingSchema3, "missingSchema");
    __name(mergeRow2, "mergeRow");
    __name(stationheadRows, "stationheadRows");
    __name(latestQueueIdentityRows, "latestQueueIdentityRows");
    __name(collectKeys, "collectKeys");
    __name(mergeIdentityRows, "mergeIdentityRows");
    __name(mergeQueueIdentityRows, "mergeQueueIdentityRows");
    __name(enrichIdentityRows, "enrichIdentityRows");
    __name(loadPlaybackReadModelTrackMetadata, "loadPlaybackReadModelTrackMetadata");
    __name(attachPlaybackReadModelTrackMetadata, "attachPlaybackReadModelTrackMetadata");
  }
});

// src/playback-read-model-repair.js
var playback_read_model_repair_exports = {};
__export(playback_read_model_repair_exports, {
  repairPlaybackReadModels: () => repairPlaybackReadModels
});
function safeQueue(value) {
  try {
    const parsed = JSON.parse(String(value || "null"));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}
function compactTrackHistoryStatus(status, now) {
  return {
    ok: true,
    ranking: Array.isArray(status?.ranking) ? status.ranking : [],
    ranking_summary: status?.ranking_summary && typeof status.ranking_summary === "object" ? status.ranking_summary : {},
    ranking_scope: status?.ranking_scope || "all-time-latest-counter",
    source_row_count: Number(status?.source_row_count || 0),
    excluded_play_count_dates: Array.isArray(status?.excluded_play_count_dates) ? status.excluded_play_count_dates : [],
    generated_at: Number(status?.generated_at || 0) || now
  };
}
async function publishTrackHistoryStatus(env, status) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (typeof r2?.put !== "function") return 0;
  const now = Date.now();
  const payload = compactTrackHistoryStatus(status, now);
  const body = JSON.stringify(payload);
  const cadenceSeconds = materializedResponseCadenceSeconds(TRACK_HISTORY_MODEL_KEY2);
  try {
    await saveMaterializedR2Response(
      r2,
      TRACK_HISTORY_STATUS_KEY,
      body,
      200,
      STATUS_HEADERS,
      now,
      cadenceSeconds
    );
    return 1;
  } catch (error) {
    console.warn(JSON.stringify({
      event: "track_history_status_metadata_republish_failed",
      error: String(error?.message || error || "").slice(0, 500)
    }));
    return 0;
  }
}
function rowCompleteCanonical(row) {
  const trackId = Number(row?.track_id);
  return Number.isSafeInteger(trackId) && trackId > 0 && !trackNeedsHydration(row);
}
async function canonicalizeIncompleteSubset(db, rows, options) {
  const indexes = [];
  const subset = [];
  rows.forEach((row, index) => {
    if (!rowCompleteCanonical(row)) {
      indexes.push(index);
      subset.push(row);
    }
  });
  if (!subset.length) return rows;
  const resolved = await canonicalizeTrackRows(db, subset, options);
  if (resolved === subset) return rows;
  const next = [...rows];
  indexes.forEach((index, position) => {
    next[index] = resolved[position];
  });
  return next;
}
async function repairTrackHistoryStatusRanking(env, db, fullCanonicalize = true) {
  let row;
  try {
    const statement = db.prepare(`SELECT payload_json
      FROM sh_pages_payload_read_model
      WHERE model_key='track-history-status'
      LIMIT 1`);
    if (typeof statement?.first !== "function") return 0;
    row = await statement.first();
  } catch (error) {
    if (/no such table|no such column/i.test(String(error?.message || error))) return 0;
    throw error;
  }
  const status = safeQueue(row?.payload_json);
  if (!status || !Array.isArray(status.ranking) || !status.ranking.length) return 0;
  if (!fullCanonicalize && status.ranking.every(rowCompleteCanonical)) {
    await publishTrackHistoryStatus(env, status);
    return 0;
  }
  const canonicalRanking = fullCanonicalize ? await canonicalizeTrackRows(db, status.ranking) : await canonicalizeIncompleteSubset(db, status.ranking);
  const changed = canonicalRanking !== status.ranking;
  const nextStatus = changed ? { ...status, ranking: canonicalRanking } : status;
  if (changed) {
    await db.prepare(`UPDATE sh_pages_payload_read_model
      SET payload_json=?
      WHERE model_key='track-history-status'`).bind(JSON.stringify(nextStatus)).run();
  }
  await publishTrackHistoryStatus(env, nextStatus);
  return changed ? 1 : 0;
}
async function repairPlaybackReadModels(env, options = {}) {
  const db = env?.MINUTE_DB;
  if (!db) return { repaired: 0, skipped: true, reason: "db-binding-missing" };
  const fullCanonicalize = options?.fullCanonicalize !== false;
  const current = await db.prepare(`SELECT channel_id,queue_json
    FROM sh_queue_read_model_current WHERE queue_json IS NOT NULL`).all();
  let repaired = 0;
  for (const row of current.results || []) {
    const originalQueue = safeQueue(row.queue_json);
    const queue = sanitizeQueueTrackMetadata(originalQueue);
    if (!queue?.tracks?.length) continue;
    if (!fullCanonicalize && queue === originalQueue && queue.tracks.every(rowCompleteCanonical)) continue;
    const metadataRows2 = await loadPlaybackReadModelTrackMetadata(env, queue.tracks);
    const hydrated = metadataRows2.length ? attachPlaybackReadModelTrackMetadata(queue, metadataRows2) : queue;
    const canonicalSeeds = metadataRows2.filter((metadata) => Number.isSafeInteger(Number(metadata?.track_id)) && Number(metadata.track_id) > 0 && !trackNeedsHydration(metadata));
    const canonicalTracks = fullCanonicalize ? await canonicalizeTrackRows(db, hydrated.tracks, { seedRows: canonicalSeeds }) : await canonicalizeIncompleteSubset(
      db,
      hydrated.tracks,
      { seedRows: canonicalSeeds }
    );
    const canonicalQueue = canonicalTracks === hydrated.tracks ? hydrated : { ...hydrated, tracks: canonicalTracks };
    if (canonicalQueue === originalQueue) continue;
    await db.prepare(`UPDATE sh_queue_read_model_current SET queue_json=? WHERE channel_id=?`).bind(JSON.stringify(canonicalQueue), row.channel_id).run();
    repaired += 1;
  }
  await repairTrackHistoryStatusRanking(env, db, fullCanonicalize);
  return { repaired, skipped: false };
}
var TRACK_HISTORY_MODEL_KEY2, TRACK_HISTORY_STATUS_KEY, STATUS_HEADERS;
var init_playback_read_model_repair = __esm({
  "src/playback-read-model-repair.js"() {
    init_api_contract();
    init_canonical_track_rows();
    init_pages_response_r2();
    init_read_model_stationhead_metadata();
    init_track_metadata_quality();
    TRACK_HISTORY_MODEL_KEY2 = "track-history";
    TRACK_HISTORY_STATUS_KEY = "track-history-status";
    STATUS_HEADERS = Object.freeze({ "content-type": "application/json; charset=utf-8" });
    __name(safeQueue, "safeQueue");
    __name(compactTrackHistoryStatus, "compactTrackHistoryStatus");
    __name(publishTrackHistoryStatus, "publishTrackHistoryStatus");
    __name(rowCompleteCanonical, "rowCompleteCanonical");
    __name(canonicalizeIncompleteSubset, "canonicalizeIncompleteSubset");
    __name(repairTrackHistoryStatusRanking, "repairTrackHistoryStatusRanking");
    __name(repairPlaybackReadModels, "repairPlaybackReadModels");
  }
});

// src/committed-metadata-enrichment.js
function sourceDatabaseEnv(env) {
  const source = env?.MINUTE_DB;
  return source ? environmentView(env, { DB: source }) : env;
}
function failureDetail(error) {
  return String(error?.message || error || "").replace(/\s+/g, " ").trim().slice(0, 1e3);
}
function normalizeIsrc2(value) {
  const normalized = String(value ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(normalized) ? normalized : null;
}
function completePresentation(row) {
  return Boolean(text(row?.title) && text(row?.artist) && text(row?.thumbnail_url));
}
function spotifyAuthoritative(row) {
  return SPOTIFY_AUTHORITATIVE_SOURCES.has(text(row?.metadata_source));
}
function provisionalPresentation(row) {
  return !row || PROVISIONAL_SOURCES.has(text(row?.metadata_source));
}
function loadConfigModule() {
  configModulePromise ||= Promise.resolve().then(() => (init_collector_config(), collector_config_exports));
  return configModulePromise;
}
function loadIngestModule() {
  ingestModulePromise ||= Promise.resolve().then(() => (init_collector_ingest(), collector_ingest_exports));
  return ingestModulePromise;
}
function loadSpotifyModule() {
  spotifyModulePromise ||= Promise.resolve().then(() => (init_track_metadata(), track_metadata_exports));
  return spotifyModulePromise;
}
function loadIsrcModule() {
  isrcModulePromise ||= Promise.resolve().then(() => (init_isrc_metadata(), isrc_metadata_exports));
  return isrcModulePromise;
}
async function enrichmentConfig(sourceEnv, dependencies) {
  if (dependencies.config) return dependencies.config;
  return (await loadConfigModule()).configFromEnv(sourceEnv);
}
function validEnvironment(env, sourceEnv, jobs) {
  if (env?.MINUTE_DB && sourceEnv?.DB) return true;
  console.warn(JSON.stringify({
    event: "minute_track_metadata_enrichment_skipped",
    reason: "minute-db-binding-missing",
    jobs: jobs.length
  }));
  return false;
}
async function dictionaryRows(db, queue) {
  const isrcs = [...new Set((queue?.tracks || []).map((track) => normalizeIsrc2(track?.isrc)).filter(Boolean))];
  if (!db?.prepare || !isrcs.length) return /* @__PURE__ */ new Map();
  const placeholders5 = isrcs.map(() => "?").join(",");
  try {
    const result = await db.prepare(`SELECT
        isrc,spotify_id,title,artist,thumbnail_url,metadata_source
      FROM sh_track_dictionary WHERE isrc IN (${placeholders5})`).bind(...isrcs).all();
    return new Map((result.results || []).map((row) => [normalizeIsrc2(row?.isrc), row]));
  } catch (error) {
    if (/no such table|no such column/i.test(String(error?.message || ""))) return null;
    throw error;
  }
}
function filteredQueue(queue, rows, stage) {
  if (!queue?.tracks?.length || rows == null) return queue;
  let changed = false;
  const tracks = queue.tracks.flatMap((track) => {
    const isrc = normalizeIsrc2(track?.isrc);
    const row = isrc ? rows.get(isrc) : null;
    const originalSpotifyId = text(track?.spotify_id);
    const spotifyId = originalSpotifyId || text(row?.spotify_id);
    if (stage === "isrc") {
      if (!isrc || spotifyId) {
        changed = true;
        return [];
      }
      if (!completePresentation(row) || provisionalPresentation(row) || text(row?.metadata_source) === "musicbrainz") {
        return [track];
      }
      changed = true;
      return [];
    }
    if (!spotifyId) {
      changed = true;
      return [];
    }
    if (completePresentation(row) && spotifyAuthoritative(row)) {
      changed = true;
      return [];
    }
    if (originalSpotifyId) return [track];
    changed = true;
    return [{ ...track, spotify_id: spotifyId }];
  });
  return changed ? { ...queue, tracks } : queue;
}
async function enrichmentQueue(sourceEnv, queue, stage) {
  if (!queue?.tracks?.length) return queue;
  const identityRows = await loadTitleArtistIdentityRows(sourceEnv?.DB, queue.tracks, 80);
  const identifiedTracks = attachTitleArtistIdentity(queue.tracks, identityRows);
  const identifiedQueue = identifiedTracks === queue.tracks ? queue : { ...queue, tracks: identifiedTracks };
  const rows = await dictionaryRows(sourceEnv?.DB, identifiedQueue);
  return filteredQueue(identifiedQueue, rows, stage);
}
function spotifyEnrichmentConfig(config2) {
  if (Number(config2?.metadataRepairLimit) === 0) return config2;
  return { ...config2, metadataRepairLimit: 0 };
}
async function runCommittedSpotifyMetadataEnrichment(env, jobs, dependencies = {}) {
  const sourceEnv = sourceDatabaseEnv(env);
  if (!validEnvironment(env, sourceEnv, jobs)) return;
  const config2 = spotifyEnrichmentConfig(await enrichmentConfig(sourceEnv, dependencies));
  const ingest2 = dependencies.ingest || (await loadIngestModule()).ingest;
  const enrichTracks2 = dependencies.enrichSpotifyTracks || dependencies.enrichTracks || (await loadSpotifyModule()).enrichTracks;
  let savedTotal = 0;
  for (const job of jobs) {
    try {
      const queue = await enrichmentQueue(sourceEnv, job.payload.queue, "spotify");
      const candidates = Number(queue?.tracks?.length || 0);
      const savedResult = candidates > 0 ? await enrichTracks2(sourceEnv, ingest2, queue, job.payload.observedAt, config2) : 0;
      const saved = Number(savedResult?.saved ?? savedResult ?? 0);
      savedTotal += Number.isFinite(saved) ? saved : 0;
      logSampledSuccess({
        event: "minute_track_metadata_enriched",
        stage: "spotify",
        job_id: job.jobId,
        candidates,
        saved: Number(saved || 0)
      }, job.payload.observedAt, 60, 10);
    } catch (error) {
      console.warn(JSON.stringify({
        event: "minute_track_metadata_enrichment_failed",
        stage: "spotify",
        job_id: job.jobId,
        error: failureDetail(error)
      }));
    }
  }
  return savedTotal;
}
async function runCommittedIsrcMetadataEnrichment(env, jobs, dependencies = {}) {
  const sourceEnv = sourceDatabaseEnv(env);
  if (!validEnvironment(env, sourceEnv, jobs)) return;
  const config2 = await enrichmentConfig(sourceEnv, dependencies);
  const enrichIsrcTracks2 = dependencies.enrichIsrcTracks || (await loadIsrcModule()).enrichIsrcTracks;
  let savedTotal = 0;
  for (const job of jobs) {
    try {
      const queue = await enrichmentQueue(sourceEnv, job.payload.queue, "isrc");
      const candidates = Number(queue?.tracks?.length || 0);
      const result = candidates > 0 ? await enrichIsrcTracks2(sourceEnv, queue, config2) : { attempted: 0, saved: 0 };
      savedTotal += Number(result?.saved || 0);
      logSampledSuccess({
        event: "isrc_track_metadata_enriched",
        stage: "isrc",
        job_id: job.jobId,
        candidates,
        attempted: Number(result?.attempted || 0),
        saved: Number(result?.saved || 0)
      }, job.payload.observedAt, 60, 20);
    } catch (error) {
      console.warn(JSON.stringify({
        event: "minute_track_metadata_enrichment_failed",
        stage: "isrc",
        job_id: job.jobId,
        error: failureDetail(error)
      }));
    }
  }
  return savedTotal;
}
async function repairCommittedPlaybackReadModels(env, saved, dependencies = {}) {
  const repair = dependencies.repairPlaybackReadModels || (await Promise.resolve().then(() => (init_playback_read_model_repair(), playback_read_model_repair_exports))).repairPlaybackReadModels;
  try {
    return await repair(env, { fullCanonicalize: Number(saved) > 0 });
  } catch (error) {
    console.warn(JSON.stringify({
      event: "minute_playback_read_model_repair_failed",
      error: failureDetail(error)
    }));
    return { repaired: 0, skipped: true, reason: "repair-error" };
  }
}
var configModulePromise, ingestModulePromise, spotifyModulePromise, isrcModulePromise, SPOTIFY_AUTHORITATIVE_SOURCES, PROVISIONAL_SOURCES;
var init_committed_metadata_enrichment = __esm({
  "src/committed-metadata-enrichment.js"() {
    init_environment_view();
    init_sampled_success_log();
    init_track_title_artist_identity();
    init_shared_utils();
    SPOTIFY_AUTHORITATIVE_SOURCES = /* @__PURE__ */ new Set(["spotify_oembed", "isrc_peer"]);
    PROVISIONAL_SOURCES = /* @__PURE__ */ new Set(["unknown", "track_identity", "stationhead_queue", "isrc_not_found"]);
    __name(sourceDatabaseEnv, "sourceDatabaseEnv");
    __name(failureDetail, "failureDetail");
    __name(normalizeIsrc2, "normalizeIsrc");
    __name(completePresentation, "completePresentation");
    __name(spotifyAuthoritative, "spotifyAuthoritative");
    __name(provisionalPresentation, "provisionalPresentation");
    __name(loadConfigModule, "loadConfigModule");
    __name(loadIngestModule, "loadIngestModule");
    __name(loadSpotifyModule, "loadSpotifyModule");
    __name(loadIsrcModule, "loadIsrcModule");
    __name(enrichmentConfig, "enrichmentConfig");
    __name(validEnvironment, "validEnvironment");
    __name(dictionaryRows, "dictionaryRows");
    __name(filteredQueue, "filteredQueue");
    __name(enrichmentQueue, "enrichmentQueue");
    __name(spotifyEnrichmentConfig, "spotifyEnrichmentConfig");
    __name(runCommittedSpotifyMetadataEnrichment, "runCommittedSpotifyMetadataEnrichment");
    __name(runCommittedIsrcMetadataEnrichment, "runCommittedIsrcMetadataEnrichment");
    __name(repairCommittedPlaybackReadModels, "repairCommittedPlaybackReadModels");
  }
});

// src/read-model-metadata-plan.js
function normalizedIdentity(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}
function canonicalIdentity(track) {
  const trackId = Number(track?.track_id);
  return Number.isSafeInteger(trackId) && trackId > 0;
}
function providerIdentity(track) {
  return Boolean(
    trackSpotifyIdValue(track) || normalizedIdentity(track?.isrc)
  );
}
function stationheadIdentity(track) {
  const stationheadTrackId = Number(track?.stationhead_track_id);
  return Number.isFinite(stationheadTrackId) && stationheadTrackId > 0;
}
function identityState(track) {
  const hasProviderIdentity = providerIdentity(track);
  if (canonicalIdentity(track)) {
    return {
      hasProviderIdentity,
      hasLookup: true,
      needsProviderIdentity: false
    };
  }
  if (hasProviderIdentity) {
    return {
      hasProviderIdentity: true,
      hasLookup: true,
      needsProviderIdentity: false
    };
  }
  const hasTitleArtist = Boolean(trackTitleArtistKey(track));
  return {
    hasProviderIdentity: false,
    hasLookup: stationheadIdentity(track) || hasTitleArtist,
    needsProviderIdentity: hasTitleArtist
  };
}
function tracksFromQueue(queue) {
  return Array.isArray(queue?.tracks) ? queue.tracks : null;
}
function queueNeedsHydration(queue) {
  const tracks = tracksFromQueue(queue);
  if (!tracks) return false;
  const trackCount = tracks.length;
  for (let index = 0; index < trackCount; index += 1) {
    const track = tracks[index];
    if (!track || typeof track !== "object") continue;
    const metadataIncomplete = trackNeedsHydration(track);
    const identity = identityState(track);
    if (!identity.hasLookup) continue;
    if (metadataIncomplete || identity.needsProviderIdentity) return true;
  }
  return false;
}
function queueNeedsPreservation(queue) {
  const tracks = tracksFromQueue(queue);
  if (!tracks) return false;
  const trackCount = tracks.length;
  for (let index = 0; index < trackCount; index += 1) {
    const track = tracks[index];
    if (!track || typeof track !== "object") continue;
    const metadataIncomplete = trackNeedsHydration(track);
    const identity = identityState(track);
    if (metadataIncomplete || identity.needsProviderIdentity || !track.album_name) return true;
  }
  return false;
}
function readModelNeedsHydration(readModel) {
  return queueNeedsHydration(readModel?.queue?.value);
}
var init_read_model_metadata_plan = __esm({
  "src/read-model-metadata-plan.js"() {
    init_track_metadata_quality();
    init_track_title_artist_identity();
    __name(normalizedIdentity, "normalizedIdentity");
    __name(canonicalIdentity, "canonicalIdentity");
    __name(providerIdentity, "providerIdentity");
    __name(stationheadIdentity, "stationheadIdentity");
    __name(identityState, "identityState");
    __name(tracksFromQueue, "tracksFromQueue");
    __name(queueNeedsHydration, "queueNeedsHydration");
    __name(queueNeedsPreservation, "queueNeedsPreservation");
    __name(readModelNeedsHydration, "readModelNeedsHydration");
  }
});

// src/minute-facts-read-model.js
function normalizedIsrc8(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}
function sameTrackIdentity(left, right) {
  const leftTrackId = safePositiveIntegerOrNull(left?.track_id);
  const rightTrackId = safePositiveIntegerOrNull(right?.track_id);
  if (leftTrackId != null && rightTrackId != null) return leftTrackId === rightTrackId;
  const leftIsrc = normalizedIsrc8(left?.isrc);
  const rightIsrc = normalizedIsrc8(right?.isrc);
  if (leftIsrc && rightIsrc) return leftIsrc === rightIsrc;
  const leftSpotifyId = String(left?.spotify_id || "").trim();
  const rightSpotifyId = String(right?.spotify_id || "").trim();
  return Boolean(leftSpotifyId && rightSpotifyId && leftSpotifyId === rightSpotifyId);
}
function preserveReadModelTrackMetadata(queue, previousQueue) {
  if (!queue?.tracks?.length || !previousQueue?.tracks?.length) return queue;
  const previousByPosition = new Map(previousQueue.tracks.map((track, index) => [
    integer(track?.position) ?? index,
    track
  ]));
  let changed = false;
  const tracks = queue.tracks.map((track, index) => {
    const position = integer(track?.position) ?? index;
    const previous = previousByPosition.get(position);
    if (!previous || !sameTrackIdentity(track, previous)) return track;
    const trackId = safePositiveIntegerOrNull(track.track_id) ?? safePositiveIntegerOrNull(previous.track_id);
    const title = track.title || previous.title || null;
    const artist = track.artist || previous.artist || null;
    const albumName = track.album_name || previous.album_name || null;
    const thumbnailUrl = track.thumbnail_url || previous.thumbnail_url || null;
    if (trackId === safePositiveIntegerOrNull(track.track_id) && title === track.title && artist === track.artist && albumName === track.album_name && thumbnailUrl === track.thumbnail_url) return track;
    changed = true;
    return {
      ...track,
      ...trackId != null ? { track_id: trackId } : {},
      title,
      artist,
      album_name: albumName,
      thumbnail_url: thumbnailUrl
    };
  });
  return changed ? { ...queue, tracks } : queue;
}
var init_minute_facts_read_model = __esm({
  "src/minute-facts-read-model.js"() {
    init_shared_utils();
    __name(normalizedIsrc8, "normalizedIsrc");
    __name(sameTrackIdentity, "sameTrackIdentity");
    __name(preserveReadModelTrackMetadata, "preserveReadModelTrackMetadata");
  }
});

// src/read-model-stages.js
var read_model_stages_exports = {};
__export(read_model_stages_exports, {
  hydrateReadModelMetadata: () => hydrateReadModelMetadata,
  prepareReadModelForWrite: () => prepareReadModelForWrite,
  preserveReadModelForWrite: () => preserveReadModelForWrite,
  stableChannelPresentation: () => stableChannelPresentation,
  writePreparedReadModel: () => writePreparedReadModel
});
function positiveInteger6(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
}
function timestamp(value) {
  const numeric = integer(value);
  if (numeric != null) return numeric;
  const parsed = Date.parse(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : null;
}
function booleanCode2(value) {
  if (value == null) return null;
  if (value === false || value === 0 || String(value).toLowerCase() === "false") return 0;
  return 1;
}
function normalizedIsrc9(value) {
  return String(value || "").trim().toUpperCase();
}
function queueValueFromJson(value) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}
function sameStableQueueTrack(current, previous) {
  const currentTrackId = positiveInteger6(current?.track_id);
  const previousTrackId = positiveInteger6(previous?.track_id);
  if (currentTrackId != null && previousTrackId != null) return currentTrackId === previousTrackId;
  const currentQueueTrackId = positiveInteger6(current?.queue_track_id);
  const previousQueueTrackId = positiveInteger6(previous?.queue_track_id);
  if (currentQueueTrackId != null && previousQueueTrackId != null) {
    return currentQueueTrackId === previousQueueTrackId;
  }
  const currentStationheadTrackId = positiveInteger6(current?.stationhead_track_id);
  const previousStationheadTrackId = positiveInteger6(previous?.stationhead_track_id);
  if (currentStationheadTrackId != null && previousStationheadTrackId != null) {
    return currentStationheadTrackId === previousStationheadTrackId;
  }
  const currentIsrc = normalizedIsrc9(current?.isrc);
  const previousIsrc = normalizedIsrc9(previous?.isrc);
  if (currentIsrc && previousIsrc) return currentIsrc === previousIsrc;
  const currentSpotifyId = String(current?.spotify_id || "").trim();
  const previousSpotifyId = String(previous?.spotify_id || "").trim();
  if (currentSpotifyId && previousSpotifyId) return currentSpotifyId === previousSpotifyId;
  const currentDuration = positiveInteger6(current?.duration_ms);
  const previousDuration = positiveInteger6(previous?.duration_ms);
  return currentDuration != null && currentDuration === previousDuration;
}
function preserveStablePositionMetadata(queue, previousQueue) {
  if (!queue?.tracks?.length || !previousQueue?.tracks?.length) return queue;
  const previousByPosition = new Map(previousQueue.tracks.map((track, index) => [
    integer(track?.position) ?? index,
    track
  ]));
  let changed = false;
  const tracks = queue.tracks.map((track, index) => {
    if (!track || typeof track !== "object") return track;
    const position = integer(track.position) ?? index;
    const previous = previousByPosition.get(position);
    if (!previous || !sameStableQueueTrack(track, previous)) return track;
    const trackId = positiveInteger6(track.track_id) ?? positiveInteger6(previous.track_id);
    const title = track.title || previous.title || null;
    const artist = track.artist || previous.artist || null;
    const albumName = track.album_name || previous.album_name || null;
    const thumbnailUrl = track.thumbnail_url || previous.thumbnail_url || null;
    if (trackId === positiveInteger6(track.track_id) && title === track.title && artist === track.artist && albumName === track.album_name && thumbnailUrl === track.thumbnail_url) return track;
    changed = true;
    return {
      ...track,
      ...trackId != null ? { track_id: trackId } : {},
      title,
      artist,
      album_name: albumName,
      thumbnail_url: thumbnailUrl
    };
  });
  return changed ? { ...queue, tracks } : queue;
}
function stableChannelPresentation(value) {
  const presentation = objectValue(value) || {};
  let changed = false;
  let result = presentation;
  const stripStreaming = /* @__PURE__ */ __name((container, key) => {
    const owner = objectValue(container);
    const streaming = objectValue(owner?.[key]);
    if (!owner || !streaming || !Object.hasOwn(streaming, "current_stream_count")) return owner;
    const { current_stream_count: _ignored, ...stable } = streaming;
    changed = true;
    return { ...owner, [key]: stable };
  }, "stripStreaming");
  const topLevel = stripStreaming(result, "streaming_party");
  if (topLevel !== result) result = topLevel;
  const currentStation = stripStreaming(result.current_station, "streaming_party");
  if (currentStation !== result.current_station) {
    result = { ...result, current_station: currentStation };
  }
  return changed ? result : presentation;
}
async function hydrateReadModelMetadata(env, readModel) {
  if (!readModel || typeof readModel !== "object") throw new Error("minute fact read model payload is missing");
  const originalQueue = readModel?.queue?.value;
  const queue = sanitizeQueueTrackMetadata(originalQueue);
  if (!queue?.tracks?.length) return readModel;
  const baseReadModel = queue === originalQueue ? readModel : { ...readModel, queue: { ...readModel.queue, value: queue } };
  const rows = await loadPlaybackReadModelTrackMetadata(env, queue.tracks, TRACK_METADATA_KEY_LIMIT);
  const metadataHydrated = rows.length ? attachPlaybackReadModelTrackMetadata(queue, rows) : queue;
  const canonicalSeeds = rows.filter((row) => positiveInteger6(row?.track_id) != null && !trackNeedsHydration(row));
  const canonicalTracks = await canonicalizeTrackRows(
    env?.MINUTE_DB,
    metadataHydrated.tracks,
    { seedRows: canonicalSeeds }
  );
  const canonicalQueue = canonicalTracks === metadataHydrated.tracks ? metadataHydrated : { ...metadataHydrated, tracks: canonicalTracks };
  return canonicalQueue === queue ? baseReadModel : { ...baseReadModel, queue: { ...baseReadModel.queue, value: canonicalQueue } };
}
async function preserveReadModelForWrite(env, readModel) {
  if (!readModel || typeof readModel !== "object") throw new Error("minute fact read model payload is missing");
  const originalQueue = readModel?.queue?.value;
  const queue = sanitizeQueueTrackMetadata(originalQueue);
  const baseReadModel = queue === originalQueue ? readModel : { ...readModel, queue: { ...readModel.queue, value: queue } };
  const channelId = integer(readModel?.channel?.channel_id);
  if (!env?.MINUTE_DB || channelId == null || !queue?.tracks?.length || !queueNeedsPreservation(queue)) return baseReadModel;
  const previous = await env.MINUTE_DB.prepare(`SELECT queue_id,start_time,queue_json
    FROM sh_queue_read_model_current WHERE channel_id=? LIMIT 1`).bind(channelId).first();
  if (!previous || integer(previous.queue_id) !== integer(readModel.queue.queue_id) || timestamp(previous.start_time) !== timestamp(readModel.queue.start_time)) return baseReadModel;
  const previousQueue = sanitizeQueueTrackMetadata(queueValueFromJson(previous.queue_json));
  const identityPreserved = preserveReadModelTrackMetadata(queue, previousQueue);
  const preserved = preserveStablePositionMetadata(identityPreserved, previousQueue);
  return preserved === queue ? baseReadModel : { ...baseReadModel, queue: { ...baseReadModel.queue, value: preserved } };
}
async function prepareReadModelForWrite(env, readModel) {
  const preserved = await preserveReadModelForWrite(env, readModel);
  return hydrateReadModelMetadata(env, preserved);
}
async function writePreparedReadModel(env, readModel) {
  if (!env?.MINUTE_DB) throw new Error("minute fact read model MINUTE_DB binding is missing");
  if (!readModel || typeof readModel !== "object") throw new Error("minute fact read model payload is missing");
  const channel = readModel.channel || {};
  const queue = readModel.queue || {};
  const collector = readModel.collector || {};
  const channelId = integer(channel.channel_id);
  const observedAt = integer(channel.observed_at);
  if (channelId == null || observedAt == null) throw new Error("channel read model identity is missing");
  const collectorId = String(collector.collector_id || "").trim();
  if (!collectorId) throw new Error("collector read model identity is missing");
  const presentationJson = JSON.stringify(stableChannelPresentation(channel.presentation));
  const queueValue = sanitizeQueueTrackMetadata(queue.value);
  await env.MINUTE_DB.batch([
    env.MINUTE_DB.prepare(`INSERT INTO sh_channel_read_model(channel_id,observed_at,presentation_json)
      VALUES(?,?,?) ON CONFLICT(channel_id) DO UPDATE SET
        observed_at=excluded.observed_at,presentation_json=excluded.presentation_json
      WHERE excluded.observed_at>=sh_channel_read_model.observed_at
        AND excluded.presentation_json IS NOT sh_channel_read_model.presentation_json`).bind(channelId, observedAt, presentationJson),
    env.MINUTE_DB.prepare(`INSERT INTO sh_queue_read_model_current(
        channel_id,observed_at,station_id,queue_id,start_time,is_paused,queue_json
      ) VALUES(?,?,?,?,?,?,?) ON CONFLICT(channel_id) DO UPDATE SET
        observed_at=excluded.observed_at,station_id=excluded.station_id,queue_id=excluded.queue_id,
        start_time=excluded.start_time,is_paused=excluded.is_paused,queue_json=excluded.queue_json
      WHERE excluded.observed_at>=sh_queue_read_model_current.observed_at AND (
        excluded.station_id IS NOT sh_queue_read_model_current.station_id
        OR excluded.queue_id IS NOT sh_queue_read_model_current.queue_id
        OR excluded.start_time IS NOT sh_queue_read_model_current.start_time
        OR excluded.is_paused IS NOT sh_queue_read_model_current.is_paused
        OR excluded.queue_json IS NOT sh_queue_read_model_current.queue_json
        OR excluded.observed_at-sh_queue_read_model_current.observed_at>=${READ_MODEL_CHECKPOINT_MS}
      )`).bind(
      channelId,
      observedAt,
      integer(queue.station_id),
      integer(queue.queue_id),
      timestamp(queue.start_time),
      booleanCode2(queue.is_paused),
      JSON.stringify(queueValue || null)
    ),
    env.MINUTE_DB.prepare(`INSERT INTO sh_collector_read_model(
        collector_id,last_run_at,last_success_at,last_error_present,updated_at
      ) VALUES(?,?,?,?,?) ON CONFLICT(collector_id) DO UPDATE SET
        last_run_at=excluded.last_run_at,last_success_at=excluded.last_success_at,
        last_error_present=excluded.last_error_present,updated_at=excluded.updated_at
      WHERE excluded.updated_at>=sh_collector_read_model.updated_at AND (
        excluded.last_error_present IS NOT sh_collector_read_model.last_error_present
        OR (sh_collector_read_model.last_success_at IS NULL AND excluded.last_success_at IS NOT NULL)
        OR excluded.updated_at-sh_collector_read_model.updated_at>=${READ_MODEL_CHECKPOINT_MS}
      )`).bind(
      collectorId,
      integer(collector.last_run_at),
      integer(collector.last_success_at),
      Number(Boolean(collector.last_error_present)),
      integer(collector.updated_at) ?? observedAt
    )
  ]);
}
var READ_MODEL_CHECKPOINT_MS, TRACK_METADATA_KEY_LIMIT;
var init_read_model_stages = __esm({
  "src/read-model-stages.js"() {
    init_minute_facts_read_model();
    init_read_model_stationhead_metadata();
    init_canonical_track_rows();
    init_read_model_metadata_plan();
    init_track_metadata_quality();
    init_shared_utils();
    READ_MODEL_CHECKPOINT_MS = 20 * 6e4;
    __name(positiveInteger6, "positiveInteger");
    __name(timestamp, "timestamp");
    __name(booleanCode2, "booleanCode");
    __name(normalizedIsrc9, "normalizedIsrc");
    __name(queueValueFromJson, "queueValueFromJson");
    __name(sameStableQueueTrack, "sameStableQueueTrack");
    __name(preserveStablePositionMetadata, "preserveStablePositionMetadata");
    __name(stableChannelPresentation, "stableChannelPresentation");
    TRACK_METADATA_KEY_LIMIT = 80;
    __name(hydrateReadModelMetadata, "hydrateReadModelMetadata");
    __name(preserveReadModelForWrite, "preserveReadModelForWrite");
    __name(prepareReadModelForWrite, "prepareReadModelForWrite");
    __name(writePreparedReadModel, "writePreparedReadModel");
  }
});

// src/read-model-title-artist-identity.js
async function resolveReadModelTitleArtistIdentity(env, readModel, limit = 80) {
  const queue = readModel?.queue?.value;
  if (!queue?.tracks?.length) return readModel;
  const rows = await loadTitleArtistIdentityRows(
    env?.MINUTE_DB,
    queue.tracks,
    limit,
    { canonicalOnly: true }
  );
  if (!rows.length) return readModel;
  const tracks = attachTitleArtistIdentity(queue.tracks, rows);
  if (tracks === queue.tracks) return readModel;
  return {
    ...readModel,
    queue: {
      ...readModel.queue,
      value: { ...queue, tracks }
    }
  };
}
var init_read_model_title_artist_identity = __esm({
  "src/read-model-title-artist-identity.js"() {
    init_track_title_artist_identity();
    __name(resolveReadModelTitleArtistIdentity, "resolveReadModelTitleArtistIdentity");
  }
});

// src/track-metadata-entry.js
function taskKind(body) {
  if (body?.message_type !== "stationhead-track-metadata" || Number(body?.message_version) !== 1) {
    throw new Error("unsupported track metadata task");
  }
  return String(body.task || "");
}
function hydrationAttempt(body) {
  const value = Number(body?.hydration_attempt);
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
}
async function sendTrackMetadataTask(env, body, task, fields, dependencies, sendOptions = JSON_QUEUE_SEND_OPTIONS) {
  if (dependencies.enqueueTask) {
    await dependencies.enqueueTask(task, fields, body, sendOptions);
    return;
  }
  if (!env?.TRACK_METADATA_QUEUE?.send) throw new Error("TRACK_METADATA_QUEUE binding is missing");
  await env.TRACK_METADATA_QUEUE.send({
    message_type: "stationhead-track-metadata",
    message_version: 1,
    task,
    ...fields
  }, sendOptions);
}
async function enqueueReadModelStage(env, body, readModel, task, dependencies, stageOptions = {}) {
  if (dependencies.enqueueReadModelStage) {
    await dependencies.enqueueReadModelStage(task, readModel, body, stageOptions);
    return;
  }
  if (task === "read-model-write" && dependencies.enqueueReadModelWrite) {
    await dependencies.enqueueReadModelWrite(readModel, body);
    return;
  }
  const attempt = stageOptions.hydrationAttempt ?? hydrationAttempt(body);
  const fields = {
    job_id: body.job_id,
    observed_at: body.observed_at ?? null,
    read_model: readModel,
    ...attempt > 0 ? { hydration_attempt: attempt } : {}
  };
  const delaySeconds = Number(stageOptions.delaySeconds);
  const sendOptions = Number.isFinite(delaySeconds) && delaySeconds > 0 ? { contentType: "json", delaySeconds: Math.trunc(delaySeconds) } : JSON_QUEUE_SEND_OPTIONS;
  await sendTrackMetadataTask(env, body, task, fields, dependencies, sendOptions);
}
async function enqueueCommittedIsrcStage(env, body, job, dependencies) {
  if (dependencies.enqueueCommittedIsrcStage) {
    await dependencies.enqueueCommittedIsrcStage(job, body);
    return;
  }
  await sendTrackMetadataTask(env, body, "committed-enrichment-isrc", { job }, dependencies);
}
async function processTrackMetadataTask(env, body, dependencies = EMPTY_DEPENDENCIES) {
  const kind = taskKind(body);
  if (kind === "committed-enrichment") {
    const job = body.job;
    if (!job?.jobId || !job?.payload) throw new Error("committed metadata job is invalid");
    const runner = dependencies.runCommittedSpotifyMetadataEnrichment || runCommittedSpotifyMetadataEnrichment;
    const saved = await runner(env, [job], dependencies.enrichment || EMPTY_DEPENDENCIES);
    const repair = dependencies.repairCommittedPlaybackReadModels || repairCommittedPlaybackReadModels;
    await repair(env, saved, dependencies.enrichment || EMPTY_DEPENDENCIES);
    await enqueueCommittedIsrcStage(env, body, job, dependencies);
    return {
      task: kind,
      job_id: job.jobId,
      pending: true,
      next_task: "committed-enrichment-isrc"
    };
  }
  if (kind === "committed-enrichment-isrc") {
    const job = body.job;
    if (!job?.jobId || !job?.payload) throw new Error("committed ISRC metadata job is invalid");
    const runner = dependencies.runCommittedIsrcMetadataEnrichment || runCommittedIsrcMetadataEnrichment;
    const saved = await runner(env, [job], dependencies.enrichment || EMPTY_DEPENDENCIES);
    const repair = dependencies.repairCommittedPlaybackReadModels || repairCommittedPlaybackReadModels;
    await repair(env, saved, dependencies.enrichment || EMPTY_DEPENDENCIES);
    return { task: kind, job_id: job.jobId, pending: false };
  }
  if (kind === "read-model-hydration") {
    if (!body.read_model || !body.job_id) throw new Error("read-model hydration task is invalid");
    const resolveIdentity = dependencies.resolveReadModelTitleArtistIdentity || resolveReadModelTitleArtistIdentity;
    const identifiedReadModel = await resolveIdentity(env, body.read_model);
    if (dependencies.prepareReadModelForWrite) {
      const readModel2 = await dependencies.prepareReadModelForWrite(env, identifiedReadModel);
      await enqueueReadModelStage(env, body, readModel2, "read-model-write", dependencies);
      return { task: kind, job_id: body.job_id, pending: true, next_task: "read-model-write" };
    }
    const hydrate = dependencies.hydrateReadModelMetadata || hydrateReadModelMetadata;
    const readModel = await hydrate(env, identifiedReadModel);
    const nextTask = queueNeedsPreservation(readModel?.queue?.value) ? "read-model-preserve" : "read-model-write";
    await enqueueReadModelStage(env, body, readModel, nextTask, dependencies);
    return { task: kind, job_id: body.job_id, pending: true, next_task: nextTask };
  }
  if (kind === "read-model-preserve") {
    if (!body.read_model || !body.job_id) throw new Error("read-model preserve task is invalid");
    const preserve = dependencies.preserveReadModelForWrite || preserveReadModelForWrite;
    const readModel = await preserve(env, body.read_model);
    const attempt = hydrationAttempt(body);
    const retryDelay = READ_MODEL_HYDRATION_RETRY_DELAYS_SECONDS[attempt];
    if (readModelNeedsHydration(readModel) && retryDelay != null) {
      const nextAttempt = attempt + 1;
      await enqueueReadModelStage(
        env,
        body,
        readModel,
        "read-model-hydration",
        dependencies,
        { hydrationAttempt: nextAttempt, delaySeconds: retryDelay }
      );
      return {
        task: kind,
        job_id: body.job_id,
        pending: true,
        next_task: "read-model-hydration",
        hydration_attempt: nextAttempt,
        retry_after_seconds: retryDelay
      };
    }
    await enqueueReadModelStage(env, body, readModel, "read-model-write", dependencies);
    return { task: kind, job_id: body.job_id, pending: true, next_task: "read-model-write" };
  }
  if (kind === "read-model-write") {
    if (!body.read_model || !body.job_id) throw new Error("read-model write task is invalid");
    const write = dependencies.writePreparedReadModel || writePreparedReadModel;
    await write(env, body.read_model);
    return { task: kind, job_id: body.job_id, pending: false };
  }
  throw new Error(`unsupported track metadata task: ${kind || "missing"}`);
}
var READ_MODEL_HYDRATION_RETRY_DELAYS_SECONDS;
var init_track_metadata_entry = __esm({
  "src/track-metadata-entry.js"() {
    init_committed_metadata_enrichment();
    init_read_model_metadata_plan();
    init_read_model_stages();
    init_read_model_title_artist_identity();
    init_shared_utils();
    READ_MODEL_HYDRATION_RETRY_DELAYS_SECONDS = Object.freeze([2, 5, 10]);
    __name(taskKind, "taskKind");
    __name(hydrationAttempt, "hydrationAttempt");
    __name(sendTrackMetadataTask, "sendTrackMetadataTask");
    __name(enqueueReadModelStage, "enqueueReadModelStage");
    __name(enqueueCommittedIsrcStage, "enqueueCommittedIsrcStage");
    __name(processTrackMetadataTask, "processTrackMetadataTask");
  }
});

// src/minute-enrichment-optimized-entry.js
var minute_enrichment_optimized_entry_exports = {};
__export(minute_enrichment_optimized_entry_exports, {
  TRACK_METADATA_QUEUE_NAME: () => TRACK_METADATA_QUEUE_NAME,
  default: () => minute_enrichment_optimized_entry_default,
  isTrackMetadataDelivery: () => isTrackMetadataDelivery,
  processMinuteEnrichmentBatch: () => processMinuteEnrichmentBatch,
  processMinuteEnrichmentMessage: () => processMinuteEnrichmentMessage,
  processOptimizedMinuteEnrichment: () => processOptimizedMinuteEnrichment,
  productionEnrichmentEnv: () => productionEnrichmentEnv,
  shouldLogMinuteEnrichmentResult: () => shouldLogMinuteEnrichmentResult,
  shouldLogTrackMetadataResult: () => shouldLogTrackMetadataResult
});
function shouldLogMinuteEnrichmentResult(result) {
  if (result?.skipped === true || result?.reason) return true;
  const minuteAt = Number(result?.minuteAt);
  if (!Number.isFinite(minuteAt)) return false;
  return Math.abs(Math.floor(minuteAt / 6e4)) % SUCCESS_LOG_SAMPLE_MODULUS === 0;
}
function logMinuteEnrichmentResult(result) {
  if (!shouldLogMinuteEnrichmentResult(result)) return;
  console.log(JSON.stringify({
    event: "minute_enrichment_completed",
    skipped: result?.skipped === true,
    reason: result?.reason,
    pending: result?.pending === true,
    stage: result?.stage,
    channelId: result?.channelId,
    minuteAt: result?.minuteAt,
    observedAt: result?.observedAt,
    queue_position: result?.queue_position,
    track_id: result?.track_id,
    requested_materialized_tracks: result?.requested_materialized_tracks,
    playback_patch_deferred: result?.playback_patch_deferred === true,
    attach_deferred: result?.attach_deferred === true,
    bite_deferred: result?.bite_deferred === true,
    session_id: result?.session_id,
    host_id: result?.host_id,
    bite_count: result?.bite_count
  }));
}
function stableSampleIdentity(value) {
  const text5 = String(value ?? "");
  const trailingNumber = text5.match(/(\d+)(?!.*\d)/)?.[1];
  if (trailingNumber) return Number(trailingNumber);
  return text5.length ? text5.charCodeAt(text5.length - 1) : 0;
}
function shouldLogTrackMetadataResult(result) {
  if (result?.reason || result?.skipped === true) return true;
  const identity = result?.job_id;
  if (identity == null || identity === "") return false;
  return stableSampleIdentity(identity) % TRACK_METADATA_LOG_SAMPLE_MODULUS === 0;
}
function productionEnrichmentEnv(env) {
  const cached = activeEnrichmentEnvs.get(env);
  if (cached) return cached;
  const active = withMinuteD1WriteThrottling(env);
  activeEnrichmentEnvs.set(env, active);
  return active;
}
async function processOptimizedMinuteEnrichment(env, body, dependencies = EMPTY_DEPENDENCIES) {
  const activeBody = body;
  if (activeBody?.stage === "playback") {
    const run = dependencies.processMinutePlaybackResolve || processMinutePlaybackResolve;
    return run(env, activeBody, dependencies.playback || EMPTY_DEPENDENCIES);
  }
  if (activeBody?.stage === PLAYBACK_PATCH_STAGE) {
    const run = dependencies.processMinutePlaybackPatch || processMinutePlaybackPatch;
    return run(env, activeBody, dependencies.playback || EMPTY_DEPENDENCIES);
  }
  if (activeBody?.stage === IDENTITY_ATTACH_STAGE) {
    const run = dependencies.processMinuteIdentityAttach || processMinuteIdentityAttach;
    return run(env, activeBody, dependencies.identity || EMPTY_DEPENDENCIES);
  }
  if (activeBody?.stage === IDENTITY_BITE_STAGE) {
    const run = dependencies.processMinuteIdentityBite || processMinuteIdentityBite;
    return run(env, activeBody, dependencies.identity || EMPTY_DEPENDENCIES);
  }
  if (activeBody?.stage === "identity") {
    const run = dependencies.processMinuteIdentitySession || processMinuteIdentitySession;
    return run(env, activeBody, dependencies.identity || EMPTY_DEPENDENCIES);
  }
  if (dependencies.processMinuteEnrichment) {
    return dependencies.processMinuteEnrichment(env, activeBody, dependencies.core || EMPTY_DEPENDENCIES);
  }
  throw new Error(`unsupported minute enrichment stage: ${String(activeBody?.stage || "")}`);
}
function isTrackMetadataDelivery(batch, body) {
  return String(batch?.queue || "") === TRACK_METADATA_QUEUE_NAME || body?.message_type === TRACK_METADATA_MESSAGE_TYPE;
}
async function processMinuteEnrichmentMessage(batch, message, env, dependencies) {
  const metadata = isTrackMetadataDelivery(batch, message?.body);
  const activeEnv = metadata ? env : dependencies === EMPTY_DEPENDENCIES ? productionEnrichmentEnv(env) : env;
  try {
    if (metadata) {
      const run = dependencies.processTrackMetadataTask || processTrackMetadataTask;
      const result = await run(activeEnv, message?.body, dependencies.metadata || EMPTY_DEPENDENCIES);
      if (shouldLogTrackMetadataResult(result)) {
        console.log(JSON.stringify({ event: "track_metadata_task_completed", ...result }));
      }
    } else {
      const result = await processOptimizedMinuteEnrichment(activeEnv, message?.body, dependencies);
      logMinuteEnrichmentResult(result);
    }
    message.ack();
    return { acknowledged: true, retried: false };
  } catch (error) {
    console.error(JSON.stringify({
      event: metadata ? "track_metadata_task_failed" : "minute_enrichment_failed",
      error: String(error?.message || error).slice(0, 800)
    }));
    message.retry(RETRY_30_SECONDS);
    return { acknowledged: false, retried: true };
  }
}
async function processMinuteEnrichmentBatch(batch, env, dependencies = EMPTY_DEPENDENCIES) {
  const messages = Array.from(batch?.messages || []);
  if (!messages.length) return;
  if (messages.length > 1) {
    console.warn(JSON.stringify({
      event: "minute_enrichment_batch_split",
      queue: String(batch?.queue || "unknown"),
      messages: messages.length
    }));
  }
  let acknowledged = 0;
  let retried = 0;
  for (const message of messages) {
    const result = await processMinuteEnrichmentMessage(batch, message, env, dependencies);
    acknowledged += result.acknowledged ? 1 : 0;
    retried += result.retried ? 1 : 0;
  }
  return {
    messages: messages.length,
    acknowledged,
    retried
  };
}
var TRACK_METADATA_QUEUE_NAME, TRACK_METADATA_MESSAGE_TYPE, RETRY_30_SECONDS, SUCCESS_LOG_SAMPLE_MODULUS, TRACK_METADATA_LOG_SAMPLE_MODULUS, activeEnrichmentEnvs, minute_enrichment_optimized_entry_default;
var init_minute_enrichment_optimized_entry = __esm({
  "src/minute-enrichment-optimized-entry.js"() {
    init_minute_d1_write_throttle();
    init_minute_enrichment_identity_stages();
    init_minute_enrichment_playback_stages();
    init_track_metadata_entry();
    init_shared_utils();
    TRACK_METADATA_QUEUE_NAME = "stationhead-track-metadata";
    TRACK_METADATA_MESSAGE_TYPE = "stationhead-track-metadata";
    RETRY_30_SECONDS = Object.freeze({ delaySeconds: 30 });
    SUCCESS_LOG_SAMPLE_MODULUS = 32;
    TRACK_METADATA_LOG_SAMPLE_MODULUS = 32;
    activeEnrichmentEnvs = /* @__PURE__ */ new WeakMap();
    __name(shouldLogMinuteEnrichmentResult, "shouldLogMinuteEnrichmentResult");
    __name(logMinuteEnrichmentResult, "logMinuteEnrichmentResult");
    __name(stableSampleIdentity, "stableSampleIdentity");
    __name(shouldLogTrackMetadataResult, "shouldLogTrackMetadataResult");
    __name(productionEnrichmentEnv, "productionEnrichmentEnv");
    __name(processOptimizedMinuteEnrichment, "processOptimizedMinuteEnrichment");
    __name(isTrackMetadataDelivery, "isTrackMetadataDelivery");
    __name(processMinuteEnrichmentMessage, "processMinuteEnrichmentMessage");
    __name(processMinuteEnrichmentBatch, "processMinuteEnrichmentBatch");
    minute_enrichment_optimized_entry_default = {
      queue: processMinuteEnrichmentBatch
    };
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
var HOT_STATE_PREFIX, COLLECTOR_DO_HOT_STATE;
var init_collector_do_hot_state = __esm({
  "src/collector-do-hot-state.js"() {
    init_shared_utils();
    HOT_STATE_PREFIX = "collector:hot:";
    __name(copyValue, "copyValue");
    __name(hotStateApi, "hotStateApi");
    __name(getCollectorHotState, "getCollectorHotState");
    __name(putCollectorHotState, "putCollectorHotState");
    COLLECTOR_DO_HOT_STATE = Object.freeze({
      prefix: HOT_STATE_PREFIX,
      auth_key: "auth:stationhead"
    });
  }
});

// src/collector-d1-cache.js
function positiveInteger7(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && Math.trunc(parsed) > 0 ? Math.min(Math.trunc(parsed), MAX_CACHE_MS) : fallback;
}
function normalizedSql(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}
function readCategory(sql) {
  const source = normalizedSql(sql);
  if (/FROM sh_queue_materialization_state WHERE station_id\s*=\s*\?/i.test(source)) {
    return "materialization";
  }
  if (/FROM sh_queue_current current WHERE current\.station_id IS \?/i.test(source)) {
    return "queue-current";
  }
  return null;
}
function cacheDurationMs(category, env = {}) {
  if (category === "materialization") {
    return positiveInteger7(
      env.COLLECTOR_D1_MATERIALIZATION_CACHE_MS,
      DEFAULT_MATERIALIZATION_CACHE_MS
    );
  }
  return positiveInteger7(
    env.COLLECTOR_D1_QUEUE_CURRENT_CACHE_MS,
    DEFAULT_QUEUE_CURRENT_CACHE_MS
  );
}
function cacheIdentity(category, params, args) {
  return `${category}:${JSON.stringify([params, args])}`;
}
function copyValue2(value) {
  if (Array.isArray(value)) return value.map(copyValue2);
  if (value && typeof value === "object") return { ...value };
  return value;
}
function clearCategory(state, category) {
  for (const key of state.cache.keys()) {
    if (key.startsWith(`${category}:`)) state.cache.delete(key);
  }
}
function isReadOnly(sql) {
  return /^\s*(?:SELECT|PRAGMA|EXPLAIN)\b/i.test(String(sql || ""));
}
function invalidatedCategories(sql) {
  if (isReadOnly(sql)) return [];
  const source = normalizedSql(sql);
  const categories = [];
  if (/sh_queue_materialization_state/i.test(source)) categories.push("materialization");
  if (/sh_queue_(?:current|snapshots)/i.test(source)) categories.push("queue-current");
  return categories;
}
async function generation(state, category) {
  if (state.generations.has(category)) return state.generations.get(category);
  const stored = await getCollectorHotState(state.env, `d1-cache-generation:${category}`);
  const value = Math.max(0, Math.trunc(Number(stored?.value ?? stored) || 0));
  state.generations.set(category, value);
  return value;
}
async function invalidateForSql(state, sql) {
  for (const category of invalidatedCategories(sql)) {
    clearCategory(state, category);
    const next = await generation(state, category) + 1;
    state.generations.set(category, next);
    await putCollectorHotState(state.env, `d1-cache-generation:${category}`, { value: next });
  }
}
async function persistentCacheEntry(state, identity, category) {
  const version = await generation(state, category);
  const key = `d1-cache:${version}:${identity}`;
  const entry = await getCollectorHotState(state.env, key);
  return { key, entry };
}
async function readCached(state, identity, category) {
  const now = Date.now();
  const memory = state.cache.get(identity);
  if (memory && memory.expires_at > now) return { hit: true, value: copyValue2(memory.value) };
  const { key, entry } = await persistentCacheEntry(state, identity, category);
  if (!entry || Number(entry.expires_at || 0) <= now) return { hit: false, key };
  state.cache.set(identity, {
    value: copyValue2(entry.value),
    expires_at: Number(entry.expires_at)
  });
  return { hit: true, value: copyValue2(entry.value), key };
}
async function writeCached(state, identity, category, value, key = null) {
  const expiresAt = Date.now() + cacheDurationMs(category, state.env);
  const entry = { value: copyValue2(value), expires_at: expiresAt };
  state.cache.set(identity, entry);
  const persistentKey = key || (await persistentCacheEntry(state, identity, category)).key;
  await putCollectorHotState(state.env, persistentKey, entry);
}
function wrapStatement2(statement, sql, params, state) {
  return new Proxy(statement, {
    get(target, property) {
      if (property === RAW_STATEMENT) return target;
      if (property === STATEMENT_SQL) return sql;
      if (property === "bind") {
        return (...values) => wrapStatement2(target.bind(...values), sql, values, state);
      }
      if (property === "first") {
        return async (...args) => {
          const category = readCategory(sql);
          if (!category) return target.first(...args);
          const identity = cacheIdentity(category, params, args);
          const cached = await readCached(state, identity, category);
          if (cached.hit) return cached.value;
          const value2 = await target.first(...args);
          await writeCached(state, identity, category, value2, cached.key);
          return value2;
        };
      }
      if (property === "run") {
        return async (...args) => {
          const result = await target.run(...args);
          const changes = result?.meta?.changes;
          if (changes == null || Number(changes) > 0) await invalidateForSql(state, sql);
          return result;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
function createDatabaseProxy(db, state) {
  return new Proxy(db, {
    get(target, property) {
      if (property === CACHED_DATABASE) return true;
      if (property === "prepare") {
        return (sql) => wrapStatement2(target.prepare(sql), String(sql || ""), [], state);
      }
      if (property === "batch") {
        return async (statements) => {
          const source = Array.isArray(statements) ? statements : [];
          const result = await target.batch(source.map((statement) => statement?.[RAW_STATEMENT] || statement));
          for (const [index, statement] of source.entries()) {
            const changes = result?.[index]?.meta?.changes;
            if (changes == null || Number(changes) > 0) {
              await invalidateForSql(state, statement?.[STATEMENT_SQL] || "");
            }
          }
          return result;
        };
      }
      if (property === "exec") {
        return async (...args) => {
          const result = await target.exec(...args);
          state.cache.clear();
          state.generations.clear();
          return result;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
function collectorCachedDb(db, env = {}) {
  if (!db || typeof db !== "object" && typeof db !== "function") return db;
  if (typeof db.prepare !== "function") return db;
  if (db[CACHED_DATABASE]) return db;
  let state = databaseStates.get(db);
  if (!state) {
    state = { cache: /* @__PURE__ */ new Map(), generations: /* @__PURE__ */ new Map(), env, proxy: null };
    state.proxy = createDatabaseProxy(db, state);
    databaseStates.set(db, state);
  } else {
    state.env = env;
  }
  return state.proxy;
}
var RAW_STATEMENT, STATEMENT_SQL, CACHED_DATABASE, DEFAULT_QUEUE_CURRENT_CACHE_MS, DEFAULT_MATERIALIZATION_CACHE_MS, MAX_CACHE_MS, databaseStates;
var init_collector_d1_cache = __esm({
  "src/collector-d1-cache.js"() {
    init_collector_do_hot_state();
    RAW_STATEMENT = /* @__PURE__ */ Symbol("collector-d1-cache-raw-statement");
    STATEMENT_SQL = /* @__PURE__ */ Symbol("collector-d1-cache-statement-sql");
    CACHED_DATABASE = /* @__PURE__ */ Symbol("collector-d1-cache-database");
    DEFAULT_QUEUE_CURRENT_CACHE_MS = 60 * 6e4;
    DEFAULT_MATERIALIZATION_CACHE_MS = 5 * 6e4;
    MAX_CACHE_MS = 6 * 60 * 6e4;
    databaseStates = /* @__PURE__ */ new WeakMap();
    __name(positiveInteger7, "positiveInteger");
    __name(normalizedSql, "normalizedSql");
    __name(readCategory, "readCategory");
    __name(cacheDurationMs, "cacheDurationMs");
    __name(cacheIdentity, "cacheIdentity");
    __name(copyValue2, "copyValue");
    __name(clearCategory, "clearCategory");
    __name(isReadOnly, "isReadOnly");
    __name(invalidatedCategories, "invalidatedCategories");
    __name(generation, "generation");
    __name(invalidateForSql, "invalidateForSql");
    __name(persistentCacheEntry, "persistentCacheEntry");
    __name(readCached, "readCached");
    __name(writeCached, "writeCached");
    __name(wrapStatement2, "wrapStatement");
    __name(createDatabaseProxy, "createDatabaseProxy");
    __name(collectorCachedDb, "collectorCachedDb");
  }
});

// src/runtime-env.js
function withDatabaseAlias(env, sourceBinding) {
  if (!env || env.DB || !env[sourceBinding]) return env;
  const active = Object.create(env);
  Object.defineProperty(active, "DB", {
    value: env[sourceBinding],
    enumerable: false,
    configurable: true
  });
  return active;
}
function withCollectorReadCache(env) {
  if (!env?.DB) return env;
  const active = Object.create(env);
  Object.defineProperty(active, "DB", {
    value: collectorCachedDb(env.DB, env),
    enumerable: false,
    configurable: true
  });
  return active;
}
function stationheadSourceEnv(env, sourceValue, { collectorCache = false } = {}) {
  const profile = requireStationheadSourceProfile(sourceValue);
  const active = withDatabaseAlias(env, profile.dbBinding);
  return collectorCache ? withCollectorReadCache(active) : active;
}
function minutePipelineEnv(env) {
  return stationheadSourceEnv(env, "buddies");
}
function isMinutePipelineBatch(batch) {
  return MINUTE_PIPELINE_QUEUE_SET.has(String(batch?.queue || ""));
}
var MINUTE_PIPELINE_QUEUE_NAMES, MINUTE_PIPELINE_QUEUE_SET;
var init_runtime_env = __esm({
  "src/runtime-env.js"() {
    init_stationhead_source();
    init_collector_d1_cache();
    MINUTE_PIPELINE_QUEUE_NAMES = Object.freeze([
      "stationhead-minute-derive",
      "stationhead-minute-live-derive",
      "stationhead-buddies-facts"
    ]);
    MINUTE_PIPELINE_QUEUE_SET = new Set(MINUTE_PIPELINE_QUEUE_NAMES);
    __name(withDatabaseAlias, "withDatabaseAlias");
    __name(withCollectorReadCache, "withCollectorReadCache");
    __name(stationheadSourceEnv, "stationheadSourceEnv");
    __name(minutePipelineEnv, "minutePipelineEnv");
    __name(isMinutePipelineBatch, "isMinutePipelineBatch");
  }
});

// src/minute-live-job-coordinator.js
function coordinatorStub(namespace) {
  if (typeof namespace?.getByName === "function") return namespace.getByName(COORDINATOR_NAME);
  if (typeof namespace?.idFromName === "function" && typeof namespace?.get === "function") {
    return namespace.get(namespace.idFromName(COORDINATOR_NAME));
  }
  return null;
}
async function coordinatorRequest(env, action, payload = {}) {
  const namespace = env?.MINUTE_LIVE_JOB_COORDINATOR;
  if (!namespace) return void 0;
  const stub = coordinatorStub(namespace);
  if (typeof stub?.fetch !== "function") {
    throw new Error("minute live job coordinator binding is unusable");
  }
  const response = await stub.fetch(COORDINATOR_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, ...payload })
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`minute live job coordinator HTTP ${response.status}: ${JSON.stringify(body).slice(0, 400)}`);
  }
  return body;
}
async function claimCoordinatedLiveJob(env, trigger, options = {}) {
  const response = await coordinatorRequest(env, "claim", {
    trigger,
    now: integer(options.now) ?? Date.now(),
    lease_ms: positiveInteger(options.leaseMs, DEFAULT_LEASE_MS, MAX_LEASE_MS)
  });
  return response === void 0 ? void 0 : response?.job || null;
}
async function releaseCoordinatedLiveJobs(env, jobIds, options = {}) {
  const ids = (Array.isArray(jobIds) ? jobIds : [jobIds]).map((value) => integer(value)).filter((value) => value != null && value > 0);
  if (!ids.length) return { released: 0 };
  const response = await coordinatorRequest(env, "release", {
    job_ids: ids,
    now: integer(options.now) ?? Date.now()
  });
  return response === void 0 ? void 0 : { released: Number(response?.released || 0) };
}
async function completeCoordinatedLiveJob(env, jobId) {
  const id = integer(jobId);
  if (id == null || id <= 0) return { completed: false };
  const response = await coordinatorRequest(env, "complete", { job_id: id });
  return response === void 0 ? void 0 : { completed: response?.completed === true };
}
var COORDINATOR_NAME, COORDINATOR_URL, DEFAULT_LEASE_MS, MAX_LEASE_MS, MAX_ATTEMPTS, MinuteLiveJobCoordinator, MINUTE_LIVE_JOB_COORDINATOR;
var init_minute_live_job_coordinator = __esm({
  "src/minute-live-job-coordinator.js"() {
    init_shared_utils();
    COORDINATOR_NAME = "live-v1";
    COORDINATOR_URL = "https://minute-live-job-coordinator.internal/state";
    DEFAULT_LEASE_MS = 6e4;
    MAX_LEASE_MS = 10 * 6e4;
    MAX_ATTEMPTS = 1e3;
    __name(coordinatorStub, "coordinatorStub");
    __name(coordinatorRequest, "coordinatorRequest");
    __name(claimCoordinatedLiveJob, "claimCoordinatedLiveJob");
    __name(releaseCoordinatedLiveJobs, "releaseCoordinatedLiveJobs");
    __name(completeCoordinatedLiveJob, "completeCoordinatedLiveJob");
    MinuteLiveJobCoordinator = class {
      static {
        __name(this, "MinuteLiveJobCoordinator");
      }
      constructor(state, env) {
        this.state = state;
        this.env = env;
      }
      storageKey(jobId) {
        return `live-job:${jobId}`;
      }
      async loadJob(trigger) {
        const db = this.env?.MINUTE_DB;
        if (!db?.prepare) throw new Error("minute live job coordinator MINUTE_DB binding is missing");
        const channelId = integer(trigger?.channel_id);
        const minuteAt = integer(trigger?.minute_at);
        const jobKind = String(trigger?.job_kind || "live");
        if (channelId == null || minuteAt == null || jobKind !== "live") return null;
        return db.prepare(`SELECT * FROM sh_minute_fact_jobs
      WHERE channel_id=? AND minute_at=? AND job_kind='live' LIMIT 1`).bind(channelId, minuteAt).first();
      }
      async claim(body = {}) {
        const now = integer(body.now) ?? Date.now();
        const leaseMs = positiveInteger(body.lease_ms, DEFAULT_LEASE_MS, MAX_LEASE_MS);
        const job = await this.loadJob(body.trigger);
        if (!job || ["done", "dead"].includes(String(job.status || ""))) return { job: null };
        if (Number(job.next_attempt_at || 0) > now) return { job: null };
        if (String(job.status || "") === "processing" && Number(job.lease_until || 0) >= now) {
          return { job: null };
        }
        const jobId = positiveInteger(job.id, null);
        if (jobId == null) return { job: null };
        const key = this.storageKey(jobId);
        const current = await this.state.storage.get(key);
        if (current && Number(current.lease_until || 0) >= now) return { job: null };
        const attempts = Math.min(
          MAX_ATTEMPTS,
          Math.max(Number(job.attempts || 0), Number(current?.attempts || 0)) + 1
        );
        const leaseUntil = now + leaseMs;
        await this.state.storage.put(key, {
          job_id: jobId,
          attempts,
          claimed_at: now,
          lease_until: leaseUntil
        });
        return {
          job: {
            ...job,
            status: "processing",
            attempts,
            lease_until: leaseUntil
          }
        };
      }
      async release(body = {}) {
        let released = 0;
        for (const jobId of Array.isArray(body.job_ids) ? body.job_ids : []) {
          const id = positiveInteger(jobId, null);
          if (id == null) continue;
          const key = this.storageKey(id);
          const current = await this.state.storage.get(key);
          if (!current) continue;
          await this.state.storage.delete(key);
          released += 1;
        }
        return { released };
      }
      async complete(body = {}) {
        const jobId = positiveInteger(body.job_id, null);
        if (jobId == null) return { completed: false };
        await this.state.storage.delete(this.storageKey(jobId));
        return { completed: true };
      }
      async fetch(request) {
        if (request?.method !== "POST") {
          return Response.json({ error: "method-not-allowed" }, { status: 405 });
        }
        let body;
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "invalid-json" }, { status: 400 });
        }
        if (body?.action === "claim") return Response.json(await this.claim(body));
        if (body?.action === "release") return Response.json(await this.release(body));
        if (body?.action === "complete") return Response.json(await this.complete(body));
        return Response.json({ error: "invalid-action" }, { status: 400 });
      }
    };
    MINUTE_LIVE_JOB_COORDINATOR = Object.freeze({
      binding: "MINUTE_LIVE_JOB_COORDINATOR",
      class_name: "MinuteLiveJobCoordinator",
      coordinator_name: COORDINATOR_NAME,
      default_lease_ms: DEFAULT_LEASE_MS
    });
  }
});

// src/minute-live-complete-budget-entry.js
var minute_live_complete_budget_entry_exports = {};
__export(minute_live_complete_budget_entry_exports, {
  COMPLETE_LIVE_MINUTE_FACT_JOB_SQL: () => COMPLETE_LIVE_MINUTE_FACT_JOB_SQL,
  budgetedLiveCompleteMessage: () => budgetedLiveCompleteMessage,
  completeBudgetedLiveJob: () => completeBudgetedLiveJob,
  default: () => minute_live_complete_budget_entry_default,
  processBudgetedLiveCompleteBatch: () => processBudgetedLiveCompleteBatch
});
function invalidMessage(message) {
  return Object.assign(new Error(message), { code: "MINUTE_DERIVE_INVALID_TRIGGER" });
}
async function completeBudgetedLiveJob(env, body, dependencies = {}) {
  if (!budgetedLiveCompleteMessage(body)) {
    throw invalidMessage("unsupported budgeted live completion message");
  }
  const jobId = integer(body.job.id);
  const now = (dependencies.now || Date.now)();
  if (dependencies.complete) return dependencies.complete(env, jobId, now);
  const db = env?.MINUTE_DB;
  if (!db?.prepare) throw new Error("minute live completion MINUTE_DB binding is missing");
  const result = await db.prepare(COMPLETE_LIVE_MINUTE_FACT_JOB_SQL).bind(now, now, jobId).run();
  await completeCoordinatedLiveJob(env, jobId);
  return result;
}
async function processBudgetedLiveCompleteBatch(batch, env, dependencies = {}) {
  for (const message of batch?.messages || []) {
    try {
      await completeBudgetedLiveJob(env, message.body, dependencies);
      message.ack();
    } catch (error) {
      console.error(JSON.stringify({
        event: "minute_live_complete_budget_failed",
        error: String(error?.message || error).slice(0, 800)
      }));
      if (error?.code === "MINUTE_DERIVE_INVALID_TRIGGER") message.ack();
      else message.retry(RETRY_60_SECONDS);
    }
  }
}
var RETRY_60_SECONDS, COMPLETE_LIVE_MINUTE_FACT_JOB_SQL, minute_live_complete_budget_entry_default;
var init_minute_live_complete_budget_entry = __esm({
  "src/minute-live-complete-budget-entry.js"() {
    init_minute_live_complete_message();
    init_minute_live_job_coordinator();
    init_shared_utils();
    RETRY_60_SECONDS = Object.freeze({ delaySeconds: 60 });
    COMPLETE_LIVE_MINUTE_FACT_JOB_SQL = `UPDATE sh_minute_fact_jobs SET
    status='done',lease_until=NULL,processed_at=?,last_error=NULL,
    payload_clearable=0,updated_at=?
  WHERE id=? AND status IN ('pending','processing')`;
    __name(invalidMessage, "invalidMessage");
    __name(completeBudgetedLiveJob, "completeBudgetedLiveJob");
    __name(processBudgetedLiveCompleteBatch, "processBudgetedLiveCompleteBatch");
    minute_live_complete_budget_entry_default = {
      queue: processBudgetedLiveCompleteBatch
    };
  }
});

// src/minute-live-revision-budget-entry.js
var minute_live_revision_budget_entry_exports = {};
__export(minute_live_revision_budget_entry_exports, {
  budgetedLiveRevisionMessage: () => budgetedLiveRevisionMessage,
  default: () => minute_live_revision_budget_entry_default,
  liveRevisionMaterializationEnabled: () => liveRevisionMaterializationEnabled,
  processBudgetedLiveRevisionBatch: () => processBudgetedLiveRevisionBatch
});
function invalidMessage2(message) {
  return Object.assign(new Error(message), { code: "MINUTE_DERIVE_INVALID_TRIGGER" });
}
function liveRevisionMaterializationEnabled(env = {}) {
  const value = env?.LIVE_REVISION_MATERIALIZATION_ENABLED;
  if (value == null || value === "") return true;
  return !["0", "false", "no", "off"].includes(String(value).trim().toLowerCase());
}
function budgetedLiveRevisionMessage(body) {
  const revisionId = integer(body?.revision?.revision_id);
  return body?.message_type === "minute-fact-derive-stage" && Number(body?.message_version) === 1 && body?.stage === "revision-materialize" && body?.revision?.sparse === true && body?.revision?.rebuild !== true && revisionId != null && revisionId > 0;
}
async function closePartialRevision(env, body, dependencies = {}) {
  const revisionId = integer(body?.revision?.revision_id);
  const db = env?.MINUTE_DB;
  if (!db?.prepare) throw new Error("minute live revision MINUTE_DB binding is missing");
  const now = (dependencies.now || Date.now)();
  const result = await db.prepare(`UPDATE sh_queue_revisions SET
      source_visible_count=COALESCE(materialized_item_count,0),
      status='complete',
      coverage_complete=CASE
        WHEN COALESCE(materialized_item_count,0)>=COALESCE(item_count,0) THEN 1 ELSE 0 END,
      last_materialized_at=?
    WHERE id=?
      AND (status!='complete'
        OR COALESCE(source_visible_count,-1)!=COALESCE(materialized_item_count,0))`).bind(now, revisionId).run();
  return Number(result?.meta?.changes || 0) > 0;
}
async function processBudgetedLiveRevisionBatch(batch, env, dependencies = {}) {
  const messages = batch?.messages;
  if (!messages?.length) return;
  for (const message of messages) {
    try {
      if (!budgetedLiveRevisionMessage(message?.body)) {
        throw invalidMessage2("unsupported budgeted live revision message");
      }
      await closePartialRevision(env, message.body, dependencies);
      message.ack();
    } catch (error) {
      console.error(JSON.stringify({
        event: "minute_live_revision_budget_failed",
        error: String(error?.message || error).slice(0, 800)
      }));
      if (error?.code === "MINUTE_DERIVE_INVALID_TRIGGER") message.ack();
      else message.retry(RETRY_60_SECONDS2);
    }
  }
}
var RETRY_60_SECONDS2, minute_live_revision_budget_entry_default;
var init_minute_live_revision_budget_entry = __esm({
  "src/minute-live-revision-budget-entry.js"() {
    init_shared_utils();
    RETRY_60_SECONDS2 = Object.freeze({ delaySeconds: 60 });
    __name(invalidMessage2, "invalidMessage");
    __name(liveRevisionMaterializationEnabled, "liveRevisionMaterializationEnabled");
    __name(budgetedLiveRevisionMessage, "budgetedLiveRevisionMessage");
    __name(closePartialRevision, "closePartialRevision");
    __name(processBudgetedLiveRevisionBatch, "processBudgetedLiveRevisionBatch");
    minute_live_revision_budget_entry_default = {
      queue: processBudgetedLiveRevisionBatch
    };
  }
});

// src/minute-derive-trigger.js
function deriveJobKind(value) {
  const parsed = String(value || "").trim().toLowerCase();
  return parsed === "live" || parsed === "rebuild" || parsed === "repair" ? parsed : null;
}
function invalidTrigger(detail) {
  const error = new Error(`invalid minute derive trigger: ${detail}`);
  error.code = "MINUTE_DERIVE_INVALID_TRIGGER";
  return error;
}
function offlineWorkError(jobKind) {
  const error = new Error(`minute ${jobKind} derive work is owned by GitHub Actions`);
  error.code = "MINUTE_DERIVE_OFFLINE_WORK_RETIRED";
  return error;
}
function minuteDeriveTrigger(input = {}) {
  const channelId = integer(input.channel_id);
  const minuteAt = integer(input.minute_at);
  if (channelId == null) throw invalidTrigger("channel_id is required");
  if (minuteAt == null) throw invalidTrigger("minute_at is required");
  const jobKind = deriveJobKind(input.job_kind);
  return {
    message_type: MINUTE_DERIVE_MESSAGE_TYPE,
    message_version: MINUTE_DERIVE_MESSAGE_VERSION,
    job_id: `minute-fact:${channelId}:${minuteAt}`,
    channel_id: channelId,
    minute_at: minuteAt,
    ...jobKind ? { job_kind: jobKind } : {}
  };
}
function parseMinuteDeriveTrigger(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw invalidTrigger("body must be an object");
  }
  if (body.message_type !== MINUTE_DERIVE_MESSAGE_TYPE) {
    throw invalidTrigger("message_type is unsupported");
  }
  if (integer(body.message_version) !== MINUTE_DERIVE_MESSAGE_VERSION) {
    throw invalidTrigger("message_version is unsupported");
  }
  const trigger = minuteDeriveTrigger(body);
  if (body.job_id !== trigger.job_id) throw invalidTrigger("job_id does not match");
  return trigger;
}
async function enqueueMinuteDeriveTrigger(env, input) {
  const jobKind = deriveJobKind(input?.job_kind) || "live";
  if (jobKind !== "live") throw offlineWorkError(jobKind);
  const queue = env?.MINUTE_LIVE_DERIVE_QUEUE;
  if (!queue?.send) throw new Error("minute live derive Queue binding is missing");
  const trigger = minuteDeriveTrigger({ ...input, job_kind: "live" });
  await queue.send(trigger, { contentType: "json" });
  return trigger;
}
function minuteDirectLiveDeriveMessage(payload = {}) {
  const channelId = integer(payload?.snapshot?.channel_id);
  const observedAt = integer(payload?.observedAt);
  if (channelId == null) throw invalidTrigger("direct live channel_id is required");
  if (observedAt == null) throw invalidTrigger("direct live observedAt is required");
  if (integer(payload?.payload_version) !== 1) {
    throw invalidTrigger("direct live payload_version is unsupported");
  }
  const minuteAt = Math.floor(observedAt / 6e4) * 6e4;
  const jobId = `minute-fact:${channelId}:${minuteAt}`;
  return {
    message_type: MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_TYPE,
    message_version: MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_VERSION,
    job_id: jobId,
    idempotency_key: jobId,
    channel_id: channelId,
    minute_at: minuteAt,
    payload
  };
}
function parseDirectLiveMinuteDeriveMessage(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw invalidTrigger("direct live body must be an object");
  }
  if (body.message_type !== MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_TYPE || integer(body.message_version) !== MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_VERSION) {
    throw invalidTrigger("direct live message is unsupported");
  }
  const expected = minuteDirectLiveDeriveMessage(body.payload);
  if (body.job_id !== expected.job_id || body.idempotency_key !== expected.idempotency_key || integer(body.channel_id) !== expected.channel_id || integer(body.minute_at) !== expected.minute_at) {
    throw invalidTrigger("direct live identity does not match payload");
  }
  return expected;
}
async function enqueueDirectLiveMinuteDerive(env, payload) {
  const queue = env?.MINUTE_LIVE_DERIVE_QUEUE;
  if (!queue?.send) throw new Error("minute live derive Queue binding is missing");
  const message = minuteDirectLiveDeriveMessage(payload);
  await queue.send(message, { contentType: "json" });
  return {
    enqueued: true,
    direct: true,
    channel_id: message.channel_id,
    minute_at: message.minute_at,
    job_kind: "live",
    job_priority: 100
  };
}
function dispatchOrder(left, right) {
  const priority2 = Number(right?.job_priority || 0) - Number(left?.job_priority || 0);
  if (priority2) return priority2;
  const minute = Number(left?.minute_at || 0) - Number(right?.minute_at || 0);
  if (minute) return minute;
  return Number(left?.id || 0) - Number(right?.id || 0);
}
async function pendingMinuteDeriveTriggers(env, options = {}) {
  if (!env?.MINUTE_DB) throw new Error("minute derive MINUTE_DB binding is missing");
  const now = integer(options.now) ?? Date.now();
  const limit = positiveInteger(options.limit, 5, 20);
  const [pending, expired] = await Promise.all([
    env.MINUTE_DB.prepare(`SELECT id,channel_id,minute_at,job_kind,job_priority
      FROM sh_minute_fact_jobs INDEXED BY idx_sh_minute_fact_jobs_pending_ready
      WHERE status='pending' AND next_attempt_at<=? AND job_kind='live'
      ORDER BY next_attempt_at ASC,job_priority DESC,minute_at ASC,id ASC
      LIMIT ?`).bind(now, limit).all(),
    env.MINUTE_DB.prepare(`SELECT id,channel_id,minute_at,job_kind,job_priority
      FROM sh_minute_fact_jobs INDEXED BY idx_sh_minute_fact_jobs_processing_lease
      WHERE status='processing' AND lease_until<? AND job_kind='live'
      ORDER BY lease_until ASC,id ASC
      LIMIT ?`).bind(now, limit).all()
  ]);
  return [...pending.results || [], ...expired.results || []].sort(dispatchOrder).slice(0, limit).map(minuteDeriveTrigger);
}
var MINUTE_DERIVE_MESSAGE_TYPE, MINUTE_DERIVE_MESSAGE_VERSION, MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_TYPE, MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_VERSION;
var init_minute_derive_trigger = __esm({
  "src/minute-derive-trigger.js"() {
    init_shared_utils();
    MINUTE_DERIVE_MESSAGE_TYPE = "minute-fact-derive";
    MINUTE_DERIVE_MESSAGE_VERSION = 1;
    MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_TYPE = "minute-fact-live-direct";
    MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_VERSION = 1;
    __name(deriveJobKind, "deriveJobKind");
    __name(invalidTrigger, "invalidTrigger");
    __name(offlineWorkError, "offlineWorkError");
    __name(minuteDeriveTrigger, "minuteDeriveTrigger");
    __name(parseMinuteDeriveTrigger, "parseMinuteDeriveTrigger");
    __name(enqueueMinuteDeriveTrigger, "enqueueMinuteDeriveTrigger");
    __name(minuteDirectLiveDeriveMessage, "minuteDirectLiveDeriveMessage");
    __name(parseDirectLiveMinuteDeriveMessage, "parseDirectLiveMinuteDeriveMessage");
    __name(enqueueDirectLiveMinuteDerive, "enqueueDirectLiveMinuteDerive");
    __name(dispatchOrder, "dispatchOrder");
    __name(pendingMinuteDeriveTriggers, "pendingMinuteDeriveTriggers");
  }
});

// src/minute-live-trigger-lease.js
async function claimD1LiveDeriveJob(env, trigger, options = {}) {
  const db = env?.MINUTE_DB;
  if (!db?.prepare) throw new Error("minute live derive MINUTE_DB binding is missing");
  const now = integer(options.now) ?? Date.now();
  const leaseMs = positiveInteger(options.leaseMs, 6e4, 10 * 6e4);
  const jobKind = String(trigger?.job_kind || "live");
  const result = await db.prepare(`UPDATE sh_minute_fact_jobs SET
      status='processing',attempts=attempts+1,lease_until=?,updated_at=?
    WHERE channel_id=? AND minute_at=? AND job_kind=? AND (
      (status='pending' AND next_attempt_at<=?)
      OR (status='processing' AND COALESCE(lease_until,0)<?)
    )
    RETURNING *`).bind(
    now + leaseMs,
    now,
    integer(trigger?.channel_id),
    integer(trigger?.minute_at),
    jobKind,
    now,
    now
  ).all();
  return result.results?.[0] || null;
}
async function releaseD1LiveDeriveJobs(env, jobIds, options = {}) {
  const ids = (Array.isArray(jobIds) ? jobIds : [jobIds]).map((value) => integer(value)).filter((value) => value != null && value > 0);
  if (!ids.length) return { released: 0 };
  const db = env?.MINUTE_DB;
  if (!db?.prepare) throw new Error("minute live derive MINUTE_DB binding is missing");
  const now = integer(options.now) ?? Date.now();
  const placeholders5 = ids.map(() => "?").join(",");
  const result = await db.prepare(`UPDATE sh_minute_fact_jobs SET
      status='pending',attempts=MAX(0,attempts-1),next_attempt_at=0,
      lease_until=NULL,updated_at=?
    WHERE status='processing' AND id IN (${placeholders5})`).bind(now, ...ids).run();
  return { released: Number(result?.meta?.changes || 0) };
}
async function claimBudgetedLiveDeriveJob(env, trigger, options = {}) {
  const coordinated = await claimCoordinatedLiveJob(env, trigger, options);
  if (coordinated !== void 0) return coordinated;
  return claimD1LiveDeriveJob(env, trigger, options);
}
async function releaseBudgetedLiveDeriveJob(env, jobIds, options = {}) {
  const coordinated = await releaseCoordinatedLiveJobs(env, jobIds, options);
  if (coordinated !== void 0) return coordinated;
  return releaseD1LiveDeriveJobs(env, jobIds, options);
}
async function failBudgetedLiveDeriveJob(env, job, error, options = {}) {
  const db = env?.MINUTE_DB;
  if (!db?.prepare) throw new Error("minute live derive MINUTE_DB binding is missing");
  const now = integer(options.now) ?? Date.now();
  const attempts = positiveInteger(job?.attempts, 1, 1e3);
  const maxAttempts = positiveInteger(options.maxAttempts, 8, 100);
  const terminal = attempts >= maxAttempts;
  const retryDelayMs2 = positiveInteger(options.retryDelayMs, 6e4, 60 * 6e4);
  const message = sanitizeFailureDetail(error?.message || error).slice(0, 800);
  await db.prepare(`UPDATE sh_minute_fact_jobs SET
      status=?,attempts=MAX(attempts,?),next_attempt_at=?,lease_until=NULL,
      last_error=?,updated_at=?
    WHERE id=? AND status IN ('pending','processing')`).bind(
    terminal ? "dead" : "pending",
    attempts,
    terminal ? 0 : now + retryDelayMs2,
    message,
    now,
    integer(job?.id)
  ).run();
  await releaseCoordinatedLiveJobs(env, [job?.id], { now }).catch(() => {
  });
  return { terminal, attempts };
}
var init_minute_live_trigger_lease = __esm({
  "src/minute-live-trigger-lease.js"() {
    init_collector_failure();
    init_minute_live_job_coordinator();
    init_shared_utils();
    __name(claimD1LiveDeriveJob, "claimD1LiveDeriveJob");
    __name(releaseD1LiveDeriveJobs, "releaseD1LiveDeriveJobs");
    __name(claimBudgetedLiveDeriveJob, "claimBudgetedLiveDeriveJob");
    __name(releaseBudgetedLiveDeriveJob, "releaseBudgetedLiveDeriveJob");
    __name(failBudgetedLiveDeriveJob, "failBudgetedLiveDeriveJob");
  }
});

// src/minute-live-trigger-budget-entry.js
var minute_live_trigger_budget_entry_exports = {};
__export(minute_live_trigger_budget_entry_exports, {
  default: () => minute_live_trigger_budget_entry_default,
  processBudgetedLiveTriggerBatch: () => processBudgetedLiveTriggerBatch,
  processBudgetedLiveTriggerMessage: () => processBudgetedLiveTriggerMessage
});
function compactJob(job) {
  return {
    id: integer(job?.id),
    channel_id: integer(job?.channel_id),
    minute_at: integer(job?.minute_at),
    payload_version: integer(job?.payload_version) ?? 1,
    job_kind: String(job?.job_kind || "live"),
    attempts: positiveInteger(job?.attempts, 1, 1e3)
  };
}
async function sendWriteStage(env, body, dependencies = {}) {
  if (dependencies.sendStage) return dependencies.sendStage(body);
  const queue = env?.MINUTE_LIVE_DERIVE_QUEUE || env?.MINUTE_DERIVE_QUEUE;
  if (!queue?.send) throw new Error("minute live derive Queue binding is missing");
  return queue.send(body, JSON_QUEUE_SEND_OPTIONS);
}
async function processBudgetedLiveTriggerMessage(env, body, dependencies = {}) {
  const trigger = parseMinuteDeriveTrigger(body);
  if (String(trigger.job_kind || "live") !== "live") {
    const error = new Error("invalid minute live derive trigger job kind");
    error.code = "MINUTE_DERIVE_INVALID_TRIGGER";
    throw error;
  }
  const now = (dependencies.now || Date.now)();
  const leaseMs = positiveInteger(env?.DERIVE_LEASE_MS, 6e4, 10 * 6e4);
  const claim = dependencies.claim || claimBudgetedLiveDeriveJob;
  const job = await claim(env, trigger, { now, leaseMs });
  if (!job) {
    return { skipped: true, reason: "not-pending", pending: false };
  }
  try {
    await sendWriteStage(env, {
      message_type: "minute-fact-derive-stage",
      message_version: 1,
      stage: "write",
      job: compactJob(job),
      started_at: now,
      durable_payload: true
    }, dependencies);
  } catch (error) {
    const release = dependencies.release || releaseBudgetedLiveDeriveJob;
    await release(env, [job.id], { now }).catch(() => {
    });
    throw error;
  }
  return {
    skipped: false,
    pending: true,
    job_id: integer(job.id)
  };
}
async function processBudgetedLiveTriggerBatch(batch, env, dependencies = {}) {
  for (const message of batch?.messages || []) {
    try {
      await processBudgetedLiveTriggerMessage(env, message.body, dependencies);
      message.ack();
    } catch (error) {
      console.error(JSON.stringify({
        event: "minute_live_trigger_budget_failed",
        error: String(error?.message || error).slice(0, 800)
      }));
      if (error?.code === "MINUTE_DERIVE_INVALID_TRIGGER") message.ack();
      else message.retry(RETRY_60_SECONDS3);
    }
  }
}
var RETRY_60_SECONDS3, minute_live_trigger_budget_entry_default;
var init_minute_live_trigger_budget_entry = __esm({
  "src/minute-live-trigger-budget-entry.js"() {
    init_minute_derive_trigger();
    init_minute_live_trigger_lease();
    init_shared_utils();
    RETRY_60_SECONDS3 = Object.freeze({ delaySeconds: 60 });
    __name(compactJob, "compactJob");
    __name(sendWriteStage, "sendWriteStage");
    __name(processBudgetedLiveTriggerMessage, "processBudgetedLiveTriggerMessage");
    __name(processBudgetedLiveTriggerBatch, "processBudgetedLiveTriggerBatch");
    minute_live_trigger_budget_entry_default = {
      queue: processBudgetedLiveTriggerBatch
    };
  }
});

// src/minute-facts-inbox.js
var minute_facts_inbox_exports = {};
__export(minute_facts_inbox_exports, {
  CLAIM_MINUTE_FACT_JOBS_SQL: () => CLAIM_MINUTE_FACT_JOBS_SQL,
  COMPLETE_MINUTE_FACT_JOB_SQL: () => COMPLETE_MINUTE_FACT_JOB_SQL,
  FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL: () => FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL,
  MINUTE_FACT_INBOX_STATS_COMPAT_SQL: () => MINUTE_FACT_INBOX_STATS_COMPAT_SQL,
  MINUTE_FACT_INBOX_STATS_SQL: () => MINUTE_FACT_INBOX_STATS_SQL,
  RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL: () => RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL,
  REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL: () => REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL,
  claimMinuteFactJobs: () => claimMinuteFactJobs,
  completeMinuteFactJob: () => completeMinuteFactJob,
  enqueueMinuteFactJob: () => enqueueMinuteFactJob,
  ensureMinuteFactInboxSchema: () => ensureMinuteFactInboxSchema,
  failMinuteFactJob: () => failMinuteFactJob,
  minuteFactInboxStats: () => minuteFactInboxStats,
  minuteFactJobPayload: () => minuteFactJobPayload,
  recoverStalledMinuteFactJobs: () => recoverStalledMinuteFactJobs,
  releaseMinuteFactJobs: () => releaseMinuteFactJobs,
  requeueDeadMinuteFactJobs: () => requeueDeadMinuteFactJobs
});
function minuteFactJobPayload(input = {}) {
  return {
    payload_version: 1,
    observedAt: integer(input.observedAt) ?? Date.now(),
    snapshot: input.snapshot || {},
    queue: input.queue || null,
    comments: input.comments || {},
    rebuild: input.rebuild || null
  };
}
async function ensureMinuteFactInboxSchema(env) {
  if (!env?.MINUTE_DB) throw new Error("minute fact inbox DB binding is missing");
  return false;
}
async function enqueueMinuteFactJob(env, input = {}, options = {}) {
  await ensureMinuteFactInboxSchema(env);
  const payload = minuteFactJobPayload(input);
  const channelId = integer(payload.snapshot?.channel_id);
  if (channelId == null) throw new Error("minute fact job requires channel_id");
  const observedAt = integer(payload.observedAt) ?? Date.now();
  const minuteAt = minuteBucket(observedAt);
  const now = Date.now();
  const jobKind = text(options.jobKind) ?? (payload.rebuild ? "rebuild" : "live");
  const jobPriority = positiveInteger(options.jobPriority, payload.rebuild ? 20 : 100, 1e3);
  const requeueCompleted = options.requeueCompleted === true ? 1 : 0;
  const forceRepair = options.forceRepair === true ? 1 : 0;
  const result = await env.MINUTE_DB.prepare(`INSERT INTO sh_minute_fact_jobs(
      channel_id,minute_at,observed_at,payload_version,payload_json,payload_clearable,
      job_kind,job_priority,status,attempts,next_attempt_at,lease_until,processed_at,
      last_error,created_at,updated_at
    ) VALUES(?,?,?,?,?,0,?,?,'pending',0,0,NULL,NULL,NULL,?,?)
    ON CONFLICT(channel_id,minute_at) DO UPDATE SET
      observed_at=excluded.observed_at,payload_version=excluded.payload_version,
      payload_json=excluded.payload_json,payload_clearable=0,job_kind=excluded.job_kind,
      job_priority=excluded.job_priority,status='pending',attempts=0,next_attempt_at=0,
      lease_until=NULL,processed_at=NULL,last_error=NULL,updated_at=excluded.updated_at
    WHERE ?=1 AND (
      sh_minute_fact_jobs.status IN ('done','dead')
      OR (?=1 AND sh_minute_fact_jobs.status='pending')
    )`).bind(
    channelId,
    minuteAt,
    observedAt,
    payload.payload_version,
    JSON.stringify(payload),
    jobKind,
    jobPriority,
    now,
    now,
    requeueCompleted,
    forceRepair
  ).run();
  return {
    enqueued: Number(result?.meta?.changes || 0) > 0,
    channel_id: channelId,
    minute_at: minuteAt,
    job_kind: jobKind,
    job_priority: jobPriority
  };
}
async function releaseExpiredLeases(env, now) {
  await env.MINUTE_DB.prepare(`UPDATE sh_minute_fact_jobs SET
      status='pending',lease_until=NULL,updated_at=?
    WHERE status='processing' AND COALESCE(lease_until,0)<?`).bind(now, now).run();
}
async function claimMinuteFactJobs(env, options = {}) {
  await ensureMinuteFactInboxSchema(env);
  const now = integer(options.now) ?? Date.now();
  const limit = positiveInteger(options.limit, 1, 20);
  const leaseMs = positiveInteger(options.leaseMs, 6e4, 10 * 6e4);
  await releaseExpiredLeases(env, now);
  const claimed = await env.MINUTE_DB.prepare(CLAIM_MINUTE_FACT_JOBS_SQL).bind(now + leaseMs, now, now, limit).all();
  return claimed.results || [];
}
async function releaseMinuteFactJobs(env, jobIds, options = {}) {
  const ids = (Array.isArray(jobIds) ? jobIds : []).map((id) => integer(id)).filter((id) => id != null);
  if (!ids.length) return { released: 0 };
  const now = integer(options.now) ?? Date.now();
  const placeholders5 = ids.map(() => "?").join(",");
  const result = await env.MINUTE_DB.prepare(`UPDATE sh_minute_fact_jobs SET
      status='pending',attempts=MAX(0,attempts-1),next_attempt_at=0,lease_until=NULL,updated_at=?
    WHERE status='processing' AND id IN (${placeholders5})`).bind(now, ...ids).run();
  return { released: Number(result?.meta?.changes || 0) };
}
async function completeMinuteFactJob(env, jobId, now = Date.now()) {
  return env.MINUTE_DB.prepare(COMPLETE_MINUTE_FACT_JOB_SQL).bind(now, now, jobId).run();
}
async function failMinuteFactJob(env, job, error, options = {}) {
  const now = integer(options.now) ?? Date.now();
  const maxAttempts = positiveInteger(options.maxAttempts, 8, 100);
  const attempts = positiveInteger(job?.attempts, 1, 1e3);
  const terminal = attempts >= maxAttempts;
  const retryDelayMs2 = positiveInteger(options.retryDelayMs, 6e4, 60 * 6e4);
  const message = sanitizeFailureDetail(error?.message || error).slice(0, 800);
  await env.MINUTE_DB.prepare(`UPDATE sh_minute_fact_jobs SET
      status=?,next_attempt_at=?,lease_until=NULL,last_error=?,updated_at=?
    WHERE id=? AND status='processing'`).bind(
    terminal ? "dead" : "pending",
    terminal ? 0 : now + retryDelayMs2,
    message,
    now,
    job.id
  ).run();
  return { terminal, attempts };
}
async function requeueDeadMinuteFactJobs(env, options = {}) {
  await ensureMinuteFactInboxSchema(env);
  const limit = positiveInteger(options.limit, 20, 100);
  const now = integer(options.now) ?? Date.now();
  const result = await env.MINUTE_DB.prepare(REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL).bind(now, limit).all();
  return { requeued: result.results?.length || 0 };
}
async function recoverStalledMinuteFactJobs(env, options = {}) {
  await ensureMinuteFactInboxSchema(env);
  const now = integer(options.now) ?? Date.now();
  const limit = positiveInteger(options.limit, 1e3, 5e3);
  const deadLimit = positiveInteger(options.deadLimit, 100, 1e3);
  const finalized = await env.MINUTE_DB.prepare(FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL).bind(now, now, limit).all();
  const released = await env.MINUTE_DB.prepare(RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL).bind(now, now, limit).all();
  const dead = await requeueDeadMinuteFactJobs(env, { now, limit: deadLimit });
  const stats = await minuteFactInboxStats(env);
  return {
    processed: (finalized.results?.length || 0) + (released.results?.length || 0) + Number(dead.requeued || 0),
    failed: 0,
    finalized_count: finalized.results?.length || 0,
    released_count: released.results?.length || 0,
    requeued_count: Number(dead.requeued || 0),
    ...stats
  };
}
async function minuteFactInboxStats(env) {
  await ensureMinuteFactInboxSchema(env);
  let row;
  try {
    row = await env.MINUTE_DB.prepare(MINUTE_FACT_INBOX_STATS_SQL).first();
  } catch (error) {
    if (!/no such table:\s*sh_minute_fact_pending_age/i.test(String(error?.message || error))) {
      throw error;
    }
    row = await env.MINUTE_DB.prepare(MINUTE_FACT_INBOX_STATS_COMPAT_SQL).first();
  }
  return {
    pending_count: Number(row?.pending_count || 0),
    processing_count: Number(row?.processing_count || 0),
    dead_count: Number(row?.dead_count || 0),
    rebuild_pending_count: Number(row?.rebuild_pending_count || 0),
    live_pending_count: Number(row?.live_pending_count || 0),
    oldest_pending_minute: row?.oldest_pending_minute == null ? null : Number(row.oldest_pending_minute)
  };
}
var REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL, FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL, RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL, COMPLETE_MINUTE_FACT_JOB_SQL, MINUTE_FACT_INBOX_STATS_SQL, MINUTE_FACT_INBOX_STATS_COMPAT_SQL, CLAIM_MINUTE_FACT_JOBS_SQL;
var init_minute_facts_inbox = __esm({
  "src/minute-facts-inbox.js"() {
    init_collector_failure();
    init_minute_facts_store();
    init_shared_utils();
    REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL = `UPDATE sh_minute_fact_jobs SET
    status='pending',attempts=0,next_attempt_at=0,lease_until=NULL,last_error=NULL,
    payload_clearable=0,updated_at=?
  WHERE id IN (
    SELECT jobs.id FROM sh_minute_fact_jobs jobs
    WHERE jobs.status='dead'
      AND NOT EXISTS (
        SELECT 1 FROM sh_minute_facts facts
        WHERE facts.channel_id=jobs.channel_id AND facts.minute_at=jobs.minute_at
      )
      AND COALESCE(jobs.last_error,'') NOT LIKE 'invalid minute fact job payload:%'
      AND COALESCE(jobs.last_error,'') NOT LIKE 'unsupported minute fact payload version:%'
    ORDER BY jobs.updated_at ASC,jobs.id ASC LIMIT ?
  ) AND status='dead'
  RETURNING id`;
    FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL = `UPDATE sh_minute_fact_jobs SET
    status='done',lease_until=NULL,processed_at=COALESCE(processed_at,?),
    last_error=NULL,payload_clearable=1,updated_at=?
  WHERE id IN (
    SELECT jobs.id FROM sh_minute_fact_jobs jobs
    WHERE jobs.status IN ('pending','processing','dead')
      AND EXISTS (
        SELECT 1 FROM sh_minute_facts facts
        WHERE facts.channel_id=jobs.channel_id AND facts.minute_at=jobs.minute_at
      )
    ORDER BY jobs.updated_at ASC,jobs.id ASC LIMIT ?
  )
  RETURNING id`;
    RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL = `UPDATE sh_minute_fact_jobs SET
    status='pending',next_attempt_at=0,lease_until=NULL,updated_at=?
  WHERE id IN (
    SELECT jobs.id FROM sh_minute_fact_jobs jobs
      INDEXED BY idx_sh_minute_fact_jobs_processing_lease
    WHERE jobs.status='processing' AND COALESCE(jobs.lease_until,0)<?
      AND NOT EXISTS (
        SELECT 1 FROM sh_minute_facts facts
        WHERE facts.channel_id=jobs.channel_id AND facts.minute_at=jobs.minute_at
      )
    ORDER BY jobs.lease_until ASC,jobs.id ASC LIMIT ?
  )
  RETURNING id`;
    COMPLETE_MINUTE_FACT_JOB_SQL = `UPDATE sh_minute_fact_jobs SET
    status='done',lease_until=NULL,processed_at=?,last_error=NULL,
    payload_clearable=0,updated_at=?
  WHERE id=? AND status='processing'`;
    MINUTE_FACT_INBOX_STATS_SQL = `SELECT
    stats.pending_count,stats.processing_count,stats.dead_count,
    stats.rebuild_pending_count,stats.live_pending_count,
    pending_age.oldest_pending_at AS oldest_pending_minute
  FROM sh_minute_fact_inbox_stats stats
  LEFT JOIN sh_minute_fact_pending_age pending_age ON pending_age.id=stats.id
  WHERE stats.id='global'
  LIMIT 1`;
    MINUTE_FACT_INBOX_STATS_COMPAT_SQL = `SELECT
    pending.pending_count,
    processing.processing_count,
    dead.dead_count,
    pending.rebuild_pending_count,
    pending.live_pending_count,
    pending.oldest_pending_minute
  FROM (
    SELECT
      COUNT(*) AS pending_count,
      COUNT(*) FILTER (WHERE job_kind='rebuild') AS rebuild_pending_count,
      COUNT(*) FILTER (WHERE job_kind='live') AS live_pending_count,
      MIN(updated_at) AS oldest_pending_minute
    FROM sh_minute_fact_jobs
    WHERE status='pending'
  ) pending
  CROSS JOIN (
    SELECT COUNT(*) AS processing_count
    FROM sh_minute_fact_jobs
    WHERE status='processing'
  ) processing
  CROSS JOIN (
    SELECT COUNT(*) AS dead_count
    FROM sh_minute_fact_jobs
    WHERE status='dead'
  ) dead`;
    CLAIM_MINUTE_FACT_JOBS_SQL = `UPDATE sh_minute_fact_jobs SET
    status='processing',attempts=attempts+1,lease_until=?,updated_at=?
  WHERE id IN (
    SELECT id FROM sh_minute_fact_jobs INDEXED BY idx_sh_minute_fact_jobs_pending_ready
    WHERE status='pending' AND next_attempt_at<=?
    ORDER BY next_attempt_at ASC,job_priority DESC,minute_at ASC,id ASC
    LIMIT ?
  )
  RETURNING *`;
    __name(minuteFactJobPayload, "minuteFactJobPayload");
    __name(ensureMinuteFactInboxSchema, "ensureMinuteFactInboxSchema");
    __name(enqueueMinuteFactJob, "enqueueMinuteFactJob");
    __name(releaseExpiredLeases, "releaseExpiredLeases");
    __name(claimMinuteFactJobs, "claimMinuteFactJobs");
    __name(releaseMinuteFactJobs, "releaseMinuteFactJobs");
    __name(completeMinuteFactJob, "completeMinuteFactJob");
    __name(failMinuteFactJob, "failMinuteFactJob");
    __name(requeueDeadMinuteFactJobs, "requeueDeadMinuteFactJobs");
    __name(recoverStalledMinuteFactJobs, "recoverStalledMinuteFactJobs");
    __name(minuteFactInboxStats, "minuteFactInboxStats");
  }
});

// src/minute-queue-revision-progress.js
async function countQueueRevisionItems(db, revisionId) {
  const row = await db.prepare(
    "SELECT COUNT(*) AS item_count FROM sh_queue_revision_items WHERE revision_id=?"
  ).bind(revisionId).first();
  return Number(row?.item_count || 0);
}
function loadQueueRevisionPositions(db, revisionId) {
  return db.prepare(
    "SELECT position FROM sh_queue_revision_items WHERE revision_id=?"
  ).bind(revisionId).all();
}
async function queueRevisionPositionExists(db, revisionId, position) {
  const row = await db.prepare(`SELECT 1 AS present FROM sh_queue_revision_items
    WHERE revision_id=? AND position=? LIMIT 1`).bind(revisionId, position).first();
  return Boolean(row);
}
async function resolveMissingQueueRevisionTracks(tracks, existingRows, resolve) {
  const scheduled = scheduleQueueTracks(tracks);
  const existing = new Set((existingRows || []).map((row) => Number(row.position)));
  const missing = scheduled.filter((track) => !existing.has(track.position));
  if (!missing.length) return [];
  const resolved = await resolve(missing);
  const schedules = new Map(missing.map((track) => [track.position, track]));
  return resolved.map((track) => {
    const schedule = schedules.get(track.position);
    if (!schedule) throw new Error("resolved queue track has an unexpected position");
    return { ...track, playbackOffset: schedule.playbackOffset, scheduleValid: schedule.scheduleValid };
  });
}
var init_minute_queue_revision_progress = __esm({
  "src/minute-queue-revision-progress.js"() {
    init_minute_facts_normalize();
    __name(countQueueRevisionItems, "countQueueRevisionItems");
    __name(loadQueueRevisionPositions, "loadQueueRevisionPositions");
    __name(queueRevisionPositionExists, "queueRevisionPositionExists");
    __name(resolveMissingQueueRevisionTracks, "resolveMissingQueueRevisionTracks");
  }
});

// src/minute-queue-revision-lookup.js
function findReusableQueueRevision(db, input, { extended = false } = {}) {
  const columns = extended ? "id,status,effective_at,item_count,materialized_item_count,coverage_complete,source_job_id,source_visible_count" : "id,status,effective_at,item_count";
  return db.prepare(`SELECT ${columns} FROM sh_queue_revisions
    WHERE channel_id=? AND structural_hash=? AND session_id IS ? AND queue_start_time IS ?
      AND status IN ('complete','pending')
    ORDER BY CASE status WHEN 'complete' THEN 0 ELSE 1 END,effective_at DESC,id DESC
    LIMIT 1`).bind(input.channelId, input.structuralHash, input.sessionId, input.queueStart).first();
}
function findStoredQueueRevision(db, input) {
  return db.prepare(`SELECT id,status,effective_at,item_count,materialized_item_count,
      coverage_complete,source_job_id,source_visible_count
    FROM sh_queue_revisions
    WHERE channel_id=? AND effective_at=? AND structural_hash=?
    LIMIT 1`).bind(input.channelId, input.observedAt, input.structuralHash).first();
}
var init_minute_queue_revision_lookup = __esm({
  "src/minute-queue-revision-lookup.js"() {
    __name(findReusableQueueRevision, "findReusableQueueRevision");
    __name(findStoredQueueRevision, "findStoredQueueRevision");
  }
});

// src/minute-facts-write-budget.js
function signalFrom(value) {
  if (value && typeof value.aborted === "boolean") return value;
  return value?.__COLLECTION_ABORT_SIGNAL || null;
}
function minuteFactTimeoutDisabled(value) {
  if (value === false || value === 0) return true;
  return /^(0|false|off|disabled)$/i.test(String(value ?? "").trim());
}
function configuredTimeout(env) {
  let current = env;
  let nearest = void 0;
  while (current) {
    if (Object.hasOwn(current, "MINUTE_FACT_TIMEOUT_MS")) {
      const value = current.MINUTE_FACT_TIMEOUT_MS;
      if (minuteFactTimeoutDisabled(value)) return value;
      if (nearest === void 0) nearest = value;
    }
    current = Object.getPrototypeOf(current);
  }
  return nearest ?? DEFAULT_TIMEOUT_MS;
}
function abortError(signal) {
  if (signal?.reason instanceof Error) return signal.reason;
  return Object.assign(new Error("minute fact write aborted"), { name: "AbortError", code: "MINUTE_FACT_ABORTED" });
}
function throwIfMinuteFactAborted(value) {
  const signal = signalFrom(value);
  if (signal?.aborted) throw abortError(signal);
}
function wrapStatement3(statement, signal) {
  return new Proxy(statement, {
    get(target, property, receiver) {
      if (property === RAW_STATEMENT2) return target;
      if (property === "bind") return (...args) => wrapStatement3(target.bind(...args), signal);
      const value = Reflect.get(target, property, receiver);
      if (typeof value !== "function") return value;
      if (!["first", "run", "all", "raw"].includes(String(property))) return value.bind(target);
      return async (...args) => {
        throwIfMinuteFactAborted(signal);
        const result = await value.apply(target, args);
        throwIfMinuteFactAborted(signal);
        return result;
      };
    }
  });
}
function withAbortableMinuteFactD1(db, signal) {
  if (!db || !signal) return db;
  return new Proxy(db, {
    get(target, property, receiver) {
      if (property === "prepare") return (sql) => {
        throwIfMinuteFactAborted(signal);
        return wrapStatement3(target.prepare(sql), signal);
      };
      if (property === "batch") return async (statements) => {
        throwIfMinuteFactAborted(signal);
        const result = await target.batch((statements || []).map((statement) => statement?.[RAW_STATEMENT2] || statement));
        throwIfMinuteFactAborted(signal);
        return result;
      };
      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
function boundedEnv(env, signal) {
  const active = Object.create(env || null);
  Object.defineProperties(active, {
    __COLLECTION_ABORT_SIGNAL: {
      value: signal,
      enumerable: true,
      configurable: true
    },
    DB: {
      value: withAbortableMinuteFactD1(env?.DB, signal),
      enumerable: true,
      configurable: true
    },
    MINUTE_DB: {
      value: withAbortableMinuteFactD1(env?.MINUTE_DB, signal),
      enumerable: true,
      configurable: true
    }
  });
  return active;
}
function rejectedWhenAborted(signal) {
  return new Promise((_, reject) => {
    if (signal.aborted) {
      reject(abortError(signal));
      return;
    }
    signal.addEventListener("abort", () => reject(abortError(signal)), { once: true });
  });
}
async function saveMinuteFactWithinBudget(env, input, writer) {
  const configured = configuredTimeout(env);
  if (minuteFactTimeoutDisabled(configured)) {
    throwIfMinuteFactAborted(env);
    return writer(env, input);
  }
  const parsed = Number(configured);
  const timeout = Number.isFinite(parsed) ? Math.max(1e3, Math.min(2e4, parsed)) : DEFAULT_TIMEOUT_MS;
  const signal = combinedAbortSignal(signalFrom(env), timeout);
  throwIfMinuteFactAborted(signal);
  return Promise.race([
    writer(boundedEnv(env, signal), input),
    rejectedWhenAborted(signal)
  ]);
}
var DEFAULT_TIMEOUT_MS, RAW_STATEMENT2;
var init_minute_facts_write_budget = __esm({
  "src/minute-facts-write-budget.js"() {
    init_request_signal();
    DEFAULT_TIMEOUT_MS = 12e3;
    RAW_STATEMENT2 = /* @__PURE__ */ Symbol("minute-fact-raw-statement");
    __name(signalFrom, "signalFrom");
    __name(minuteFactTimeoutDisabled, "minuteFactTimeoutDisabled");
    __name(configuredTimeout, "configuredTimeout");
    __name(abortError, "abortError");
    __name(throwIfMinuteFactAborted, "throwIfMinuteFactAborted");
    __name(wrapStatement3, "wrapStatement");
    __name(withAbortableMinuteFactD1, "withAbortableMinuteFactD1");
    __name(boundedEnv, "boundedEnv");
    __name(rejectedWhenAborted, "rejectedWhenAborted");
    __name(saveMinuteFactWithinBudget, "saveMinuteFactWithinBudget");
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
async function batchRun2(db, statements, chunkSize = D1_BATCH_SIZE) {
  for (let index = 0; index < statements.length; index += chunkSize) {
    await db.batch(statements.slice(index, index + chunkSize));
  }
}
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
async function loadTrackMetadataFromDb(db, ids, metadata) {
  if (!db || !ids.length) return metadata;
  for (const part of chunks2(ids)) {
    const placeholders5 = part.map(() => "?").join(",");
    try {
      const result = await db.prepare(`SELECT spotify_id,title,artist FROM sh_track_metadata
        WHERE spotify_id IN (${placeholders5})`).bind(...part).all();
      for (const row of result.results || []) mergeTrackMetadata(metadata, row);
    } catch {
      return metadata;
    }
  }
  return metadata;
}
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
      const placeholders5 = part.map(() => "?").join(",");
      const result = await db.prepare(`SELECT alias_type,alias_value,track_id,last_seen_at FROM sh_track_aliases
        WHERE alias_type=? AND alias_value IN (${placeholders5})`).bind(type, ...part).all();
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
    const placeholders5 = part.map(() => "?").join(",");
    const result = await db.prepare(`SELECT id,${column} AS lookup_value FROM sh_tracks
      WHERE ${column} IN (${placeholders5})`).bind(...part).all();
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
    await timedStage("insert_missing_tracks", context, () => batchRun2(db, unresolved.map((track) => db.prepare(`INSERT OR IGNORE INTO sh_tracks(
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
  await timedStage("update_tracks_and_aliases", context, () => batchRun2(db, [...updates, ...aliasStatements]));
  return descriptors;
}
function missingRevisionPositions(tracks, existingRows = []) {
  const existing = new Set((existingRows || []).map((row) => integerOrNull(row.position)).filter((value) => value != null));
  return (tracks || []).filter((track) => !existing.has(integerOrNull(track.position)));
}
var D1_BATCH_SIZE, SLOW_STAGE_MS;
var init_minute_facts_track_resolution = __esm({
  "src/minute-facts-track-resolution.js"() {
    init_minute_track_write_statements();
    init_minute_facts_track_descriptor();
    D1_BATCH_SIZE = 35;
    SLOW_STAGE_MS = 250;
    __name(timedStage, "timedStage");
    __name(batchRun2, "batchRun");
    __name(mergeTrackMetadata, "mergeTrackMetadata");
    __name(loadTrackMetadataFromDb, "loadTrackMetadataFromDb");
    __name(loadTrackMetadata, "loadTrackMetadata");
    __name(loadAliasMap, "loadAliasMap");
    __name(loadTrackColumnMap, "loadTrackColumnMap");
    __name(assignKnownTrackIds, "assignKnownTrackIds");
    __name(resolveTracksBulk, "resolveTracksBulk");
    __name(missingRevisionPositions, "missingRevisionPositions");
  }
});

// src/minute-track-resolution-optimized.js
function normalizedIsrc10(value) {
  return text(value)?.toUpperCase() || null;
}
function mergeMetadata(current, fallback) {
  if (!fallback) return current || {};
  if (!current) return fallback;
  return {
    ...fallback,
    ...current,
    title: current.title || fallback.title || null,
    artist: current.artist || fallback.artist || null
  };
}
async function metadataRows(db, spotifyIds) {
  if (!db?.prepare || !spotifyIds.length) return [];
  const rows = [];
  for (const part of chunks2(spotifyIds)) {
    const placeholders5 = part.map(() => "?").join(",");
    const result = await db.prepare(`SELECT spotify_id,title,artist
      FROM sh_track_metadata WHERE spotify_id IN (${placeholders5})`).bind(...part).all();
    rows.push(...result.results || []);
  }
  return rows;
}
async function loadUnresolvedMetadata(db, fallbackDb, descriptors) {
  const spotifyIds = unique(descriptors.map((descriptor) => text(descriptor.spotify_id)));
  if (!spotifyIds.length) return /* @__PURE__ */ new Map();
  let primaryRows = [];
  try {
    primaryRows = await metadataRows(db, spotifyIds);
  } catch (error) {
    if (!/no such table|no such column/i.test(String(error?.message || ""))) throw error;
  }
  const primary = new Map(primaryRows.map((row) => [String(row.spotify_id), row]));
  const incomplete = spotifyIds.filter((spotifyId) => {
    const row = primary.get(String(spotifyId));
    return !row?.title || !row?.artist;
  });
  if (!fallbackDb?.prepare || fallbackDb === db || !incomplete.length) return primary;
  try {
    const fallbackRows = await metadataRows(fallbackDb, incomplete);
    for (const row of fallbackRows) {
      const key = String(row.spotify_id);
      primary.set(key, mergeMetadata(primary.get(key), row));
    }
  } catch (error) {
    if (!/no such table|no such column/i.test(String(error?.message || ""))) throw error;
  }
  return primary;
}
function aliasPairs(descriptors) {
  const pairs = [];
  const seen = /* @__PURE__ */ new Set();
  for (const descriptor of descriptors) {
    for (const alias of descriptor.aliases || []) {
      const key = aliasKey(alias.type, alias.value);
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push(alias);
    }
  }
  return pairs;
}
function aliasValuesByType(descriptors) {
  const grouped = /* @__PURE__ */ new Map();
  for (const alias of aliasPairs(descriptors)) {
    const values = grouped.get(alias.type) || [];
    values.push(alias.value);
    grouped.set(alias.type, values);
  }
  return grouped;
}
async function loadAliasMap2(db, descriptors, observations) {
  const result = /* @__PURE__ */ new Map();
  for (const [aliasType, values] of aliasValuesByType(descriptors)) {
    for (const part of chunks2(values, ALIAS_VALUE_CHUNK_SIZE)) {
      const placeholders5 = part.map(() => "?").join(",");
      const rows = await db.prepare(`SELECT alias_type,alias_value,track_id,last_seen_at
        FROM sh_track_aliases
        WHERE alias_type=? AND alias_value IN (${placeholders5})`).bind(aliasType, ...part).all();
      for (const row of rows.results || []) {
        const key = aliasKey(row.alias_type, row.alias_value);
        result.set(key, integerOrNull(row.track_id));
        observations.set(key, row);
      }
    }
  }
  return result;
}
async function addUnaliasedIsrcRows(db, descriptors, aliases) {
  const missing = descriptors.filter((descriptor) => descriptor.isrc && !aliases.has(aliasKey("isrc", normalizedIsrc10(descriptor.isrc))) && (descriptor.aliases || []).some((alias) => aliases.has(aliasKey(alias.type, alias.value))));
  if (!missing.length) return aliases;
  const identities = await loadTrackIdentityMap(db, missing);
  for (const descriptor of missing) {
    const key = aliasKey("isrc", normalizedIsrc10(descriptor.isrc));
    if (identities.has(key)) aliases.set(key, identities.get(key));
  }
  return aliases;
}
function assignAliases(descriptors, aliases) {
  for (const descriptor of descriptors) {
    if (descriptor.trackId != null) continue;
    for (const alias of descriptor.aliases || []) {
      const trackId = aliases.get(aliasKey(alias.type, alias.value));
      if (trackId != null) {
        descriptor.trackId = trackId;
        break;
      }
    }
  }
}
function identityQuery(descriptors) {
  const canonicalKeys = unique(descriptors.map((value) => text(value.canonicalKey)));
  const isrcs = unique(descriptors.map((value) => normalizedIsrc10(value.isrc)));
  const spotifyIds = unique(descriptors.map((value) => text(value.spotify_id)));
  const stationheadIds = unique(descriptors.map((value) => integerOrNull(value.stationhead_track_id)));
  const bindings = [];
  const clauses = [];
  const add = /* @__PURE__ */ __name((column, values) => {
    if (!values.length) return;
    clauses.push(`${column} IN (${values.map(() => "?").join(",")})`);
    bindings.push(...values);
  }, "add");
  add("canonical_key", canonicalKeys);
  add("isrc", isrcs);
  add("spotify_id", spotifyIds);
  add("stationhead_track_id", stationheadIds);
  return clauses.length ? { clauses, bindings } : null;
}
function addTrackIdentityRows(map, rows) {
  for (const row of rows || []) {
    const id = integerOrNull(row.id);
    if (id == null) continue;
    if (row.canonical_key) map.set(`canonical:${row.canonical_key}`, id);
    const isrc = normalizedIsrc10(row.isrc);
    if (isrc) map.set(aliasKey("isrc", isrc), id);
    const spotifyId = text(row.spotify_id);
    if (spotifyId) map.set(aliasKey("spotify_id", spotifyId), id);
    const stationheadId = integerOrNull(row.stationhead_track_id);
    if (stationheadId != null) map.set(aliasKey("stationhead_track_id", String(stationheadId)), id);
  }
}
async function loadTrackIdentityMap(db, descriptors) {
  const map = /* @__PURE__ */ new Map();
  for (const part of chunks2(descriptors, IDENTITY_DESCRIPTOR_CHUNK_SIZE)) {
    const query = identityQuery(part);
    if (!query) continue;
    const result = await db.prepare(`SELECT id,canonical_key,isrc,spotify_id,stationhead_track_id
      FROM sh_tracks WHERE ${query.clauses.join(" OR ")}`).bind(...query.bindings).all();
    addTrackIdentityRows(map, result.results);
  }
  return map;
}
function assignTrackRows(descriptors, identities) {
  for (const descriptor of descriptors) {
    if (descriptor.trackId != null) continue;
    for (const alias of descriptor.aliases || []) {
      const id = identities.get(aliasKey(alias.type, alias.value));
      if (id != null) {
        descriptor.trackId = id;
        break;
      }
    }
    if (descriptor.trackId == null && descriptor.canonicalKey) {
      descriptor.trackId = identities.get(`canonical:${descriptor.canonicalKey}`) ?? null;
    }
  }
}
async function runStatementBatches(db, statements, statementLimit) {
  for (const part of chunks2(statements, statementLimit)) {
    if (part.length) await db.batch(part);
  }
}
async function insertTracks(db, descriptors, observedAt) {
  const statements = descriptors.filter((descriptor) => descriptor.trackId == null && descriptor.canonicalKey).map((descriptor) => db.prepare(`INSERT OR IGNORE INTO sh_tracks(
        canonical_key,isrc,spotify_id,stationhead_track_id,title,artist,first_seen_at,last_seen_at
      ) VALUES(?,?,?,?,?,?,?,?)`).bind(
    descriptor.canonicalKey,
    descriptor.isrc,
    descriptor.spotify_id,
    descriptor.stationhead_track_id,
    descriptor.title,
    descriptor.artist,
    observedAt,
    observedAt
  ));
  await runStatementBatches(db, statements, TRACK_INSERT_BATCH_LIMIT);
}
async function persistTrackAliases(db, descriptors, observedAt, observations) {
  const uniqueTracks = /* @__PURE__ */ new Map();
  for (const descriptor of descriptors) {
    if (descriptor.trackId != null && !uniqueTracks.has(descriptor.trackId)) {
      uniqueTracks.set(descriptor.trackId, descriptor);
    }
  }
  const trackStatements = [];
  const aliasStatements = [];
  for (const descriptor of uniqueTracks.values()) {
    trackStatements.push(checkpointTrackStatement(db, descriptor, observedAt));
    for (const alias of descriptor.aliases || []) {
      const key = aliasKey(alias.type, alias.value);
      if (aliasObservationIsFresh(observations.get(key), descriptor.trackId, observedAt)) continue;
      aliasStatements.push(db.prepare(`INSERT INTO sh_track_aliases(
          alias_type,alias_value,track_id,first_seen_at,last_seen_at
        ) VALUES(?,?,?,?,?) ON CONFLICT(alias_type,alias_value) DO UPDATE SET
          last_seen_at=excluded.last_seen_at
        WHERE excluded.track_id=sh_track_aliases.track_id
          AND excluded.last_seen_at-sh_track_aliases.last_seen_at>=?`).bind(
        alias.type,
        alias.value,
        descriptor.trackId,
        observedAt,
        observedAt,
        TRACK_SEEN_CHECKPOINT_MS
      ));
    }
  }
  await runSubstage(
    "persist_track_rows",
    () => runStatementBatches(db, trackStatements, TRACK_UPDATE_BATCH_LIMIT)
  );
  await runSubstage(
    "persist_alias_rows",
    () => runStatementBatches(db, aliasStatements, ALIAS_UPSERT_BATCH_LIMIT)
  );
}
async function runSubstage(name, operation) {
  try {
    return await operation();
  } catch (error) {
    const wrapped = new Error(`${name}: ${String(error?.message || error)}`);
    wrapped.cause = error;
    throw wrapped;
  }
}
async function resolveTracksAliasFirst(db, fallbackDb, tracks, observedAt) {
  if (!Array.isArray(tracks) || !tracks.length) return [];
  const observations = /* @__PURE__ */ new Map();
  let descriptors = tracks.map((track, index) => buildTrackDescriptor(track, {}, index));
  assignAliases(descriptors, await runSubstage(
    "load_alias_map_initial",
    async () => addUnaliasedIsrcRows(db, descriptors, await loadAliasMap2(db, descriptors, observations))
  ));
  const unresolvedIndexes = [];
  for (let index = 0; index < descriptors.length; index += 1) {
    if (descriptors[index].trackId == null) unresolvedIndexes.push(index);
  }
  if (unresolvedIndexes.length) {
    const unresolved2 = unresolvedIndexes.map((index) => descriptors[index]);
    const metadata = await runSubstage(
      "load_unresolved_metadata",
      () => loadUnresolvedMetadata(db, fallbackDb, unresolved2)
    );
    descriptors = descriptors.map((descriptor, index) => {
      if (!unresolvedIndexes.includes(index)) return descriptor;
      const spotifyId = text(tracks[index]?.spotify_id);
      return buildTrackDescriptor(tracks[index], spotifyId ? metadata.get(spotifyId) : {}, index);
    });
    const enrichedUnresolved = descriptors.filter((descriptor) => descriptor.trackId == null);
    assignAliases(enrichedUnresolved, await runSubstage(
      "load_alias_map_enriched",
      async () => addUnaliasedIsrcRows(db, enrichedUnresolved, await loadAliasMap2(db, enrichedUnresolved, observations))
    ));
  }
  const stillMissing = descriptors.filter((descriptor) => descriptor.trackId == null);
  if (stillMissing.length) {
    await runSubstage("insert_tracks", () => insertTracks(db, stillMissing, observedAt));
    const identities = await runSubstage(
      "load_track_identity_map",
      () => loadTrackIdentityMap(db, stillMissing)
    );
    assignTrackRows(stillMissing, identities);
  }
  const unresolved = descriptors.filter((descriptor) => descriptor.trackId == null);
  if (unresolved.length) {
    throw new Error(`failed to resolve ${unresolved.length} queue track identities`);
  }
  await runSubstage("persist_track_aliases", () => persistTrackAliases(db, descriptors, observedAt, observations));
  return descriptors;
}
var D1_SAFE_BOUND_PARAMETERS, IDENTITY_BINDINGS_PER_DESCRIPTOR, TRACK_INSERT_BINDINGS, TRACK_UPDATE_BINDINGS, ALIAS_UPSERT_BINDINGS, ALIAS_VALUE_CHUNK_SIZE, IDENTITY_DESCRIPTOR_CHUNK_SIZE, TRACK_INSERT_BATCH_LIMIT, TRACK_UPDATE_BATCH_LIMIT, ALIAS_UPSERT_BATCH_LIMIT;
var init_minute_track_resolution_optimized = __esm({
  "src/minute-track-resolution-optimized.js"() {
    init_minute_track_write_statements();
    init_minute_facts_track_descriptor();
    D1_SAFE_BOUND_PARAMETERS = 80;
    IDENTITY_BINDINGS_PER_DESCRIPTOR = 4;
    TRACK_INSERT_BINDINGS = 8;
    TRACK_UPDATE_BINDINGS = 8;
    ALIAS_UPSERT_BINDINGS = 6;
    ALIAS_VALUE_CHUNK_SIZE = D1_SAFE_BOUND_PARAMETERS - 1;
    IDENTITY_DESCRIPTOR_CHUNK_SIZE = Math.floor(
      D1_SAFE_BOUND_PARAMETERS / IDENTITY_BINDINGS_PER_DESCRIPTOR
    );
    TRACK_INSERT_BATCH_LIMIT = Math.floor(D1_SAFE_BOUND_PARAMETERS / TRACK_INSERT_BINDINGS);
    TRACK_UPDATE_BATCH_LIMIT = Math.floor(D1_SAFE_BOUND_PARAMETERS / TRACK_UPDATE_BINDINGS);
    ALIAS_UPSERT_BATCH_LIMIT = Math.floor(D1_SAFE_BOUND_PARAMETERS / ALIAS_UPSERT_BINDINGS);
    __name(normalizedIsrc10, "normalizedIsrc");
    __name(mergeMetadata, "mergeMetadata");
    __name(metadataRows, "metadataRows");
    __name(loadUnresolvedMetadata, "loadUnresolvedMetadata");
    __name(aliasPairs, "aliasPairs");
    __name(aliasValuesByType, "aliasValuesByType");
    __name(loadAliasMap2, "loadAliasMap");
    __name(addUnaliasedIsrcRows, "addUnaliasedIsrcRows");
    __name(assignAliases, "assignAliases");
    __name(identityQuery, "identityQuery");
    __name(addTrackIdentityRows, "addTrackIdentityRows");
    __name(loadTrackIdentityMap, "loadTrackIdentityMap");
    __name(assignTrackRows, "assignTrackRows");
    __name(runStatementBatches, "runStatementBatches");
    __name(insertTracks, "insertTracks");
    __name(persistTrackAliases, "persistTrackAliases");
    __name(runSubstage, "runSubstage");
    __name(resolveTracksAliasFirst, "resolveTracksAliasFirst");
  }
});

// src/minute-partial-revision.js
async function findReusableRevision(db, input) {
  return db.prepare(`SELECT r.id,r.status,r.effective_at,r.item_count,
      COALESCE(r.materialized_item_count,0) AS materialized_item_count
    FROM sh_queue_revisions r
    WHERE r.channel_id=? AND r.structural_hash=? AND r.session_id IS ? AND r.queue_start_time IS ?
      AND r.status IN ('complete','pending')
    ORDER BY CASE r.status WHEN 'complete' THEN 0 ELSE 1 END,r.effective_at DESC,r.id DESC
    LIMIT 1`).bind(input.channelId, input.structuralHash, input.sessionId, input.queueStart).first();
}
async function updateRevisionCoverage(db, revisionId, materializedCount, totalCount) {
  const complete = materializedCount >= totalCount ? 1 : 0;
  try {
    await db.prepare(`UPDATE sh_queue_revisions SET
        item_count=MAX(item_count,?),
        materialized_item_count=MAX(COALESCE(materialized_item_count,0),?),
        coverage_complete=?,status='complete'
      WHERE id=? AND (
        item_count<? OR COALESCE(materialized_item_count,0)<?
        OR coverage_complete IS NOT ? OR status IS NOT 'complete'
      )`).bind(
      totalCount,
      materializedCount,
      complete,
      revisionId,
      totalCount,
      materializedCount,
      complete
    ).run();
  } catch (error) {
    if (!/no such column/i.test(String(error?.message || ""))) throw error;
    await db.prepare(`UPDATE sh_queue_revisions SET item_count=MAX(item_count,?),status='complete'
      WHERE id=? AND (item_count<? OR status IS NOT 'complete')`).bind(totalCount, revisionId, totalCount).run();
  }
}
async function createPartialRevision(db, oldDb, input) {
  const { channelId, stationId, sessionId, queue, observedAt, receivedAt } = input;
  const payload = queueStructurePayload2(queue);
  const structuralHash = await queueStructuralHash2(queue, payload);
  const queueStart = timestampMs(queue?.start_time);
  const visibleCount = payload.tracks.length;
  const totalCount = Math.max(
    visibleCount,
    integerOrNull(queue?.total_track_count) ?? visibleCount
  );
  const context = {
    channelId,
    minuteAt: minuteBucket(observedAt),
    queueTracks: visibleCount,
    revisionId: null
  };
  let revision = await timedStage("find_queue_revision", context, () => findReusableRevision(db, {
    channelId,
    sessionId,
    queueStart,
    structuralHash
  }));
  const created = !revision;
  const storedMaterializedCount = Number(revision?.materialized_item_count || 0);
  if (revision?.status === "complete" && storedMaterializedCount >= visibleCount) {
    return {
      revisionId: Number(revision.id),
      created: false,
      resumed: false,
      materializedCount: storedMaterializedCount,
      totalCount,
      coverageComplete: storedMaterializedCount >= totalCount
    };
  }
  const distinctPositions = new Set(payload.tracks.map((track) => track.position)).size;
  if (!revision && typeof db.batch === "function" && visibleCount <= ATOMIC_COMPLETE_REVISION_MAX_ITEMS && distinctPositions === visibleCount) {
    const missing2 = await timedStage("resolve_tracks_alias_first", context, () => resolveMissingQueueRevisionTracks(
      payload.tracks,
      [],
      (tracks) => resolveTracksAliasFirst(db, oldDb, tracks, observedAt)
    ));
    const byPosition2 = new Map((queue?.tracks || []).map((track, index) => [
      integerOrNull(track?.position) ?? index,
      track
    ]));
    const revisionKey = { channelId, observedAt, structuralHash };
    const coverageComplete = visibleCount >= totalCount;
    const statements2 = [
      insertCompleteQueueRevisionStatement(db, {
        sessionId,
        channelId,
        stationId,
        queueId: integerOrNull(queue?.queue_id),
        queueStart,
        observedAt,
        receivedAt,
        structuralHash,
        itemCount: totalCount,
        materializedCount: visibleCount,
        coverageComplete
      }),
      ...missing2.map((track) => queueRevisionItemStatement(
        db,
        queueRevisionIdByUniqueKey(revisionKey),
        track,
        integerOrNull(byPosition2.get(track.position)?.bite_count),
        { updateBite: true }
      )),
      completeQueueRevisionGuardStatement(db, {
        ...revisionKey,
        itemCount: totalCount,
        materializedCount: visibleCount,
        coverageComplete
      })
    ];
    let inserted = true;
    try {
      await timedStage("insert_queue_revision", context, () => db.batch(statements2));
    } catch (error) {
      if (!/no such column/i.test(String(error?.message || ""))) throw error;
      inserted = false;
    }
    if (inserted) {
      revision = await findStoredQueueRevision(db, {
        channelId,
        observedAt,
        structuralHash
      });
      if (revision?.status !== "complete") throw new Error("failed to create or resume partial queue revision");
      context.revisionId = Number(revision.id);
      return {
        revisionId: Number(revision.id),
        created: true,
        resumed: false,
        materializedCount: visibleCount,
        totalCount,
        coverageComplete
      };
    }
  }
  if (!revision) {
    await timedStage("insert_queue_revision", context, () => insertPendingQueueRevision(db, {
      sessionId,
      channelId,
      stationId,
      queueId: integerOrNull(queue?.queue_id),
      queueStart,
      observedAt,
      receivedAt,
      structuralHash,
      itemCount: totalCount
    }));
    revision = await findReusableRevision(db, {
      channelId,
      sessionId,
      queueStart,
      structuralHash
    });
  }
  const revisionId = Number(revision?.id);
  if (!Number.isFinite(revisionId)) throw new Error("failed to create or resume partial queue revision");
  context.revisionId = revisionId;
  const existingResult = await timedStage("load_revision_progress", context, () => loadQueueRevisionPositions(db, revisionId));
  const existingRows = existingResult.results || [];
  const missing = await timedStage("resolve_tracks_alias_first", context, () => resolveMissingQueueRevisionTracks(
    payload.tracks,
    existingRows,
    (tracks) => resolveTracksAliasFirst(db, oldDb, tracks, observedAt)
  ));
  const byPosition = new Map((queue?.tracks || []).map((track, index) => [
    integerOrNull(track?.position) ?? index,
    track
  ]));
  const statements = missing.map((track) => queueRevisionItemStatement(
    db,
    revisionId,
    track,
    integerOrNull(byPosition.get(track.position)?.bite_count),
    { updateBite: true }
  ));
  if (statements.length) {
    await timedStage("write_revision_items", context, () => batchRun2(db, statements));
  }
  const materializedCount = existingRows.length + missing.length;
  if (materializedCount < visibleCount) {
    throw new Error(`partial queue revision ${revisionId} incomplete: ${materializedCount}/${visibleCount}`);
  }
  await timedStage("complete_queue_revision", context, () => updateRevisionCoverage(
    db,
    revisionId,
    materializedCount,
    totalCount
  ));
  return {
    revisionId,
    created,
    resumed: existingRows.length > 0,
    materializedCount,
    totalCount,
    coverageComplete: materializedCount >= totalCount
  };
}
var init_minute_partial_revision = __esm({
  "src/minute-partial-revision.js"() {
    init_minute_facts_normalize();
    init_minute_queue_revision_lookup();
    init_minute_queue_revision_progress();
    init_minute_queue_revision_insert();
    init_minute_facts_store();
    init_minute_facts_track_descriptor();
    init_minute_facts_track_resolution();
    init_minute_track_resolution_optimized();
    __name(findReusableRevision, "findReusableRevision");
    __name(updateRevisionCoverage, "updateRevisionCoverage");
    __name(createPartialRevision, "createPartialRevision");
  }
});

// ../packages/sh-shared/dashboard-chart-support.mjs
function finite2(value) {
  if (value === null || value === void 0 || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
function fiveMinuteBucket(value) {
  const timestamp2 = finite2(value);
  return timestamp2 == null ? null : Math.floor(timestamp2 / FIVE_MINUTE_MS) * FIVE_MINUTE_MS;
}
function directFiveMinuteStreamHistory(rows) {
  const byBucket = /* @__PURE__ */ new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const bucket = fiveMinuteBucket(row?.observed_at);
    const streamCount = finite2(row?.current_stream_count);
    if (bucket == null || streamCount == null) continue;
    byBucket.set(bucket, { bucket, streamCount });
  }
  const points = [...byBucket.values()].sort((left, right) => left.bucket - right.bucket);
  const output = [];
  for (let index = 3; index < points.length; index += 1) {
    const window = points.slice(index - 3, index + 1);
    let totalDelta = 0;
    let valid = true;
    for (let offset = 1; offset < window.length; offset += 1) {
      const previous = window[offset - 1];
      const current = window[offset];
      if (current.bucket - previous.bucket !== FIVE_MINUTE_MS) {
        valid = false;
        break;
      }
      const delta = current.streamCount - previous.streamCount;
      if (!Number.isFinite(delta) || delta < 0) {
        valid = false;
        break;
      }
      totalDelta += delta;
    }
    if (!valid) continue;
    output.push({
      observed_at: window.at(-1).bucket,
      stream_delta: totalDelta / 3,
      sample_count: 3
    });
  }
  return output;
}
var MINUTE_MS5, FIVE_MINUTE_MS;
var init_dashboard_chart_support = __esm({
  "../packages/sh-shared/dashboard-chart-support.mjs"() {
    MINUTE_MS5 = 6e4;
    FIVE_MINUTE_MS = 5 * MINUTE_MS5;
    __name(finite2, "finite");
    __name(fiveMinuteBucket, "fiveMinuteBucket");
    __name(directFiveMinuteStreamHistory, "directFiveMinuteStreamHistory");
  }
});

// ../packages/sh-shared/dashboard-daily-summaries.mjs
function finite3(value) {
  if (value === null || value === void 0 || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
function dayText(value) {
  return new Date(value).toISOString().slice(0, 10);
}
function utcDayStarts(now = Date.now()) {
  const currentStart = Math.floor(now / DAY_MS4) * DAY_MS4;
  return {
    currentStart,
    yesterdayStart: currentStart - DAY_MS4,
    dayBeforeYesterdayStart: currentStart - 2 * DAY_MS4,
    threeDaysAgoStart: currentStart - 3 * DAY_MS4
  };
}
function summaryFor(byPeriod, start, end) {
  const periodKey = dayText(start);
  const row = byPeriod.get(periodKey);
  return {
    period_key: periodKey,
    start_at: start,
    end_at: end,
    member_growth: finite3(row?.member_growth),
    stream_growth: finite3(row?.stream_growth),
    listener_avg: finite3(row?.listener_avg)
  };
}
function dashboardDailySummaries(rows, starts) {
  const byPeriod = new Map((Array.isArray(rows) ? rows : []).map((row) => [String(row?.period_key || ""), row]).filter(([periodKey]) => periodKey));
  return {
    timezone: "UTC",
    source: "sh_daily_summary",
    current_day_start: starts.currentStart,
    yesterday: summaryFor(byPeriod, starts.yesterdayStart, starts.currentStart),
    day_before_yesterday: summaryFor(byPeriod, starts.dayBeforeYesterdayStart, starts.yesterdayStart),
    three_days_ago: summaryFor(byPeriod, starts.threeDaysAgoStart, starts.dayBeforeYesterdayStart)
  };
}
async function readDashboardDailySummaries(db, starts) {
  if (!db) return { ...dashboardDailySummaries([], starts), setup_required: true };
  try {
    const result = await db.prepare(DAILY_SUMMARY_SQL).bind(
      dayText(starts.threeDaysAgoStart),
      dayText(starts.dayBeforeYesterdayStart),
      dayText(starts.yesterdayStart)
    ).all();
    return dashboardDailySummaries(result.results || [], starts);
  } catch (error) {
    if (/no such table/i.test(String(error?.message || error))) {
      return { ...dashboardDailySummaries([], starts), setup_required: true };
    }
    throw error;
  }
}
async function loadDashboardDailySummaries(db, now = Date.now()) {
  const starts = utcDayStarts(now);
  if (cache.dayStart === starts.currentStart && cache.value && cache.expiresAt > now) return cache.value;
  if (cache.dayStart === starts.currentStart && cache.pending) return cache.pending;
  cache.dayStart = starts.currentStart;
  cache.pending = readDashboardDailySummaries(db, starts).then((value) => {
    cache.value = value;
    cache.expiresAt = Date.now() + CACHE_MS;
    return value;
  }).finally(() => {
    cache.pending = null;
  });
  return cache.pending;
}
var DAY_MS4, CACHE_MS, cache, DAILY_SUMMARY_SQL;
var init_dashboard_daily_summaries = __esm({
  "../packages/sh-shared/dashboard-daily-summaries.mjs"() {
    DAY_MS4 = 864e5;
    CACHE_MS = 5 * 6e4;
    cache = { dayStart: null, value: null, expiresAt: 0, pending: null };
    DAILY_SUMMARY_SQL = `SELECT period_key,stream_growth,member_growth,listener_avg
  FROM sh_daily_summary
  WHERE period_key IN (?,?,?)
  ORDER BY period_key ASC`;
    __name(finite3, "finite");
    __name(dayText, "dayText");
    __name(utcDayStarts, "utcDayStarts");
    __name(summaryFor, "summaryFor");
    __name(dashboardDailySummaries, "dashboardDailySummaries");
    __name(readDashboardDailySummaries, "readDashboardDailySummaries");
    __name(loadDashboardDailySummaries, "loadDashboardDailySummaries");
  }
});

// ../packages/sh-shared/dashboard-prediction.mjs
function num2(value) {
  if (value === void 0 || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function linearRegressionModel(rows = []) {
  const points = (Array.isArray(rows) ? rows : []).map((row) => ({ t: num2(row?.observed_at), y: num2(row?.current_stream_count) })).filter((point) => point.t != null && point.y != null).sort((left, right) => left.t - right.t);
  if (points.length < 5) return null;
  const firstT = points[0].t;
  const spanMs = points.at(-1).t - firstT;
  if (spanMs < 15 * 6e4) return null;
  const xs = points.map((point) => (point.t - firstT) / 36e5);
  const ys = points.map((point) => point.y);
  const xMean = xs.reduce((sum, value) => sum + value, 0) / xs.length;
  const yMean = ys.reduce((sum, value) => sum + value, 0) / ys.length;
  let covariance = 0;
  let variance = 0;
  for (let index = 0; index < xs.length; index += 1) {
    covariance += (xs[index] - xMean) * (ys[index] - yMean);
    variance += (xs[index] - xMean) ** 2;
  }
  if (variance <= 0) return null;
  const ratePerHour = covariance / variance;
  if (!Number.isFinite(ratePerHour) || ratePerHour <= 0) return null;
  return {
    latest: points.at(-1).y,
    ratePerHour,
    sampleCount: points.length,
    spanHours: spanMs / 36e5
  };
}
function aggregateRegressionModel(row) {
  const sampleCount = num2(row?.sample_count);
  const firstT = num2(row?.first_t);
  const lastT = num2(row?.last_t);
  const xMean = num2(row?.x_mean);
  const yMean = num2(row?.y_mean);
  const xyMean = num2(row?.xy_mean);
  const xxMean = num2(row?.xx_mean);
  const latest = num2(row?.latest_y);
  if (sampleCount == null || sampleCount < 5 || firstT == null || lastT == null || latest == null) return null;
  const spanMs = lastT - firstT;
  if (spanMs < 15 * 6e4 || [xMean, yMean, xyMean, xxMean].some((value) => value == null)) return null;
  const covariance = xyMean - xMean * yMean;
  const variance = xxMean - xMean * xMean;
  if (!Number.isFinite(variance) || variance <= 0) return null;
  const ratePerHour = covariance / variance;
  if (!Number.isFinite(ratePerHour) || ratePerHour <= 0) return null;
  return {
    latest,
    ratePerHour,
    sampleCount,
    spanHours: spanMs / 36e5
  };
}
function predictionFromModel(model, goal, now) {
  if (!model || !goal || goal <= 0) return null;
  const remaining = Math.max(0, goal - model.latest);
  return {
    goal,
    eta: remaining === 0 ? now : now + remaining / model.ratePerHour * 36e5,
    rate_per_hour: model.ratePerHour,
    remaining,
    sample_count: model.sampleCount,
    span_hours: model.spanHours
  };
}
function linearRegressionPredictions(rows, goals, now = Date.now()) {
  const model = linearRegressionModel(rows);
  return (Array.isArray(goals) ? goals : []).map((goal) => predictionFromModel(model, num2(goal), now)).filter(Boolean);
}
function linearRegressionPredictionsFromAggregate(row, goals, now = Date.now()) {
  const model = aggregateRegressionModel(row);
  return (Array.isArray(goals) ? goals : []).map((goal) => predictionFromModel(model, num2(goal), now)).filter(Boolean);
}
function dashboardGoalTargets(current, configuredGoal, {
  step = ROUND_GOAL_STEP,
  count = ROUND_GOAL_COUNT
} = {}) {
  const currentValue = num2(current);
  const configured = num2(configuredGoal);
  const targets = /* @__PURE__ */ new Set();
  if (configured != null && configured > 0) targets.add(configured);
  if (currentValue == null || currentValue < 0 || step <= 0 || count <= 0) {
    return [...targets].sort((left, right) => left - right);
  }
  const firstRoundGoal = Math.floor(currentValue / step + 1) * step;
  for (let index = 0; index < count; index += 1) targets.add(firstRoundGoal + index * step);
  return [...targets].sort((left, right) => left - right);
}
function dashboardGoalPredictions({
  rows,
  aggregate,
  current,
  configuredGoal,
  now = Date.now(),
  useAggregate = false
} = {}) {
  const goals = dashboardGoalTargets(current, configuredGoal);
  const predictions = useAggregate ? linearRegressionPredictionsFromAggregate(aggregate, goals, now) : linearRegressionPredictions(rows, goals, now);
  const configured = num2(configuredGoal);
  return {
    goalPrediction: predictions.find((prediction) => prediction.goal === configured) || null,
    goalPredictions: predictions
  };
}
var ROUND_GOAL_STEP, ROUND_GOAL_COUNT;
var init_dashboard_prediction = __esm({
  "../packages/sh-shared/dashboard-prediction.mjs"() {
    ROUND_GOAL_STEP = 5e6;
    ROUND_GOAL_COUNT = 3;
    __name(num2, "num");
    __name(linearRegressionModel, "linearRegressionModel");
    __name(aggregateRegressionModel, "aggregateRegressionModel");
    __name(predictionFromModel, "predictionFromModel");
    __name(linearRegressionPredictions, "linearRegressionPredictions");
    __name(linearRegressionPredictionsFromAggregate, "linearRegressionPredictionsFromAggregate");
    __name(dashboardGoalTargets, "dashboardGoalTargets");
    __name(dashboardGoalPredictions, "dashboardGoalPredictions");
  }
});

// src/playback-track-metadata.js
function missingPresentation(track) {
  return Boolean(text(track?.spotify_id) && (!text(track?.title) || !text(track?.artist)));
}
function authoritativeSpotifyRow(row) {
  return ["spotify_oembed", "isrc_peer"].includes(text(row?.source));
}
function trustedCanonicalSeed(track) {
  return Number(track?.track_id) > 0 && !trackNeedsHydration(track) && Number(track?.presentation_version) === CANONICAL_PRESENTATION_VERSION;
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
async function loadStoredPresentation(db, spotifyIds) {
  if (!spotifyIds.length) return [];
  const placeholders5 = spotifyIds.map(() => "?").join(",");
  const result = await db.prepare(`SELECT spotify_id,isrc,title,artist,thumbnail_url,source,fetched_at
    FROM sh_track_metadata WHERE spotify_id IN (${placeholders5})`).bind(...spotifyIds).all();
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
  const candidateIds = [...new Set(visible.filter(missingPresentation).map((track) => text(track.spotify_id)).filter(Boolean))];
  if (!candidateIds.length) return resolved;
  try {
    if (!skipStoredLookup) {
      resolved = mergePresentation(resolved, await loadStoredPresentation(db, candidateIds));
    }
    const now = Date.now();
    pruneFailureCache(now);
    const retryable2 = [...new Set(resolved.slice(0, VISIBLE_TRACK_LIMIT).filter(missingPresentation).map((track) => text(track.spotify_id)).filter((spotifyId) => spotifyId && (failedUntil.get(spotifyId) || 0) <= now))].slice(0, EXTERNAL_LOOKUP_LIMIT);
    if (!retryable2.length) return resolved;
    const sourceById = new Map(resolved.map((track) => [text(track?.spotify_id), track]).filter(([id]) => id));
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
    __name(markCanonicalPresentation, "markCanonicalPresentation");
    __name(pruneFailureCache, "pruneFailureCache");
    __name(mergePresentation, "mergePresentation");
    __name(loadStoredPresentation, "loadStoredPresentation");
    __name(metadataStatement, "metadataStatement");
    __name(resolveMissingSpotifyPresentation, "resolveMissingSpotifyPresentation");
    __name(hydratePlaybackTrackMetadata, "hydratePlaybackTrackMetadata");
  }
});

// src/stationhead-minute-facts-reader.js
async function loadStationheadMinuteFactGapRows(db, source, channelId, after, before) {
  const query = GAP_QUERIES[source];
  if (!query) throw new Error(`unsupported Stationhead fact source: ${String(source)}`);
  if (typeof db?.prepare !== "function") throw new Error(`D1 binding missing for ${source} fact recovery`);
  const result = await db.prepare(query).bind(channelId, after, before).all();
  return Array.isArray(result?.results) ? result.results : [];
}
var GAP_QUERIES;
var init_stationhead_minute_facts_reader = __esm({
  "src/stationhead-minute-facts-reader.js"() {
    GAP_QUERIES = Object.freeze({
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
    __name(loadStationheadMinuteFactGapRows, "loadStationheadMinuteFactGapRows");
  }
});

// src/stationhead-read-model-state.js
function stationheadReadModelDescriptor(sourceValue) {
  const profile = stationheadSourceProfile(sourceValue);
  if (!profile) return null;
  return {
    source: profile.source,
    modelKey: stationheadReadModelKey(profile.source),
    hotKey: profile.readModelHotKey
  };
}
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
async function publishStationheadReadModel(bucket, sourceValue, payload, updatedAt, { headers = {}, metadata = {} } = {}) {
  const profile = stationheadSourceProfile(sourceValue);
  if (!profile) throw new Error(`unsupported Stationhead source: ${String(sourceValue || "<empty>")}`);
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
var init_stationhead_read_model_state = __esm({
  "src/stationhead-read-model-state.js"() {
    init_stationhead_read_models();
    init_stationhead_source();
    init_pages_response_r2();
    __name(stationheadReadModelDescriptor, "stationheadReadModelDescriptor");
    __name(readStationheadJsonObject, "readStationheadJsonObject");
    __name(loadStationheadReadModelState, "loadStationheadReadModelState");
    __name(publishStationheadReadModel, "publishStationheadReadModel");
  }
});

// src/pages-dashboard-live-publisher.js
var pages_dashboard_live_publisher_exports = {};
__export(pages_dashboard_live_publisher_exports, {
  publishDashboardFromMinuteFact: () => publishDashboardFromMinuteFact
});
function positiveInteger8(value) {
  const number = integerOrNull(value);
  return number != null && number > 0 ? number : null;
}
function jstCycleStart(now, cutoffHour) {
  const shifted = Number(now) + 9 * 60 * 6e4;
  const date = new Date(shifted);
  let localBoundary = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    cutoffHour
  );
  if (shifted < localBoundary) localBoundary -= DAY_MS;
  return localBoundary - 9 * 60 * 6e4;
}
function cycleState(now) {
  return {
    member: jstCycleStart(now, 16),
    listens: jstCycleStart(now, 9)
  };
}
async function loadExistingState(bucket) {
  return loadStationheadReadModelState(bucket, {
    hotKey: null,
    modelKey: DASHBOARD_MODEL_KEY,
    upgrade: /* @__PURE__ */ __name((payload) => payload?.ok ? payload : null, "upgrade")
  });
}
function snapshotLatest(existing, snapshot, observedAt) {
  const next = { ...existing || {} };
  const assignments = {
    observed_at: observedAt,
    channel_id: snapshot?.channel_id,
    channel_alias: snapshot?.channel_alias,
    channel_name: snapshot?.channel_name,
    station_id: snapshot?.station_id,
    is_launched: snapshot?.is_launched,
    is_broadcasting: snapshot?.is_broadcasting,
    chat_status: snapshot?.chat_status,
    listener_count: snapshot?.listener_count,
    online_member_count: snapshot?.online_member_count,
    total_member_count: snapshot?.total_member_count,
    guest_count: snapshot?.guest_count,
    total_listens: snapshot?.total_listens ?? snapshot?.reported_total_listens,
    stream_goal: snapshot?.stream_goal,
    current_stream_count: snapshot?.current_stream_count ?? snapshot?.reported_current_stream_count,
    host_account_id: snapshot?.host_account_id,
    host_handle: snapshot?.host_handle,
    broadcast_start_time: snapshot?.broadcast_start_time
  };
  for (const [key, value] of Object.entries(assignments)) {
    if (value !== void 0) next[key] = value;
  }
  return next;
}
function historyRow(fact, snapshot) {
  const point = stationheadFiveMinuteBucket(fact?.minute_at ?? fact?.observed_at);
  if (point == null) return null;
  return {
    observed_at: point,
    listener_count: integerOrNull(fact?.listener_count ?? snapshot?.listener_count),
    online_member_count: integerOrNull(fact?.online_member_count ?? snapshot?.online_member_count),
    total_member_count: integerOrNull(fact?.total_member_count ?? snapshot?.total_member_count),
    total_listens: integerOrNull(fact?.reported_total_listens ?? snapshot?.total_listens),
    current_stream_count: integerOrNull(
      fact?.reported_current_stream_count ?? snapshot?.current_stream_count
    )
  };
}
function normalizeHistory(rows, currentBucket) {
  const byBucket = /* @__PURE__ */ new Map();
  const floor = currentBucket - DAY_MS;
  for (const row of Array.isArray(rows) ? rows : []) {
    const point = stationheadFiveMinuteBucket(row?.observed_at);
    if (point == null || point < floor || point > currentBucket) continue;
    byBucket.set(point, { ...row, observed_at: point });
  }
  return [...byBucket.values()].sort((left, right) => left.observed_at - right.observed_at).slice(-300);
}
function mergeCurrentHistory(rows, nextRow, currentBucket) {
  const source = Array.isArray(rows) ? [...rows] : [];
  if (nextRow) source.push(nextRow);
  return normalizeHistory(source, currentBucket);
}
function normalizePreviousDay(rows, evictedRows, currentBucket) {
  const lower = currentBucket - 2 * DAY_MS;
  const upper = currentBucket - DAY_MS;
  const byBucket = /* @__PURE__ */ new Map();
  for (const row of [...Array.isArray(rows) ? rows : [], ...evictedRows || []]) {
    const point = stationheadFiveMinuteBucket(row?.observed_at);
    if (point == null || point < lower || point > upper) continue;
    byBucket.set(point, {
      observed_at: point,
      online_member_count: finiteNumber(row?.online_member_count)
    });
  }
  return [...byBucket.values()].sort((left, right) => left.observed_at - right.observed_at).slice(-300);
}
function updateDailyChange(payload, oldLatest, newLatest, cycles) {
  const daily = objectValue(payload?.daily_change);
  if (!daily) return payload?.daily_change ?? null;
  const previousMemberCycle = integerOrNull(payload?._live_member_cycle_at);
  const previousListensCycle = integerOrNull(payload?._live_listens_cycle_at);
  const memberCycleChanged = previousMemberCycle != null && previousMemberCycle !== cycles.member;
  const listensCycleChanged = previousListensCycle != null && previousListensCycle !== cycles.listens;
  const oldMember = finiteNumber(oldLatest?.total_member_count);
  const oldListens = finiteNumber(oldLatest?.total_listens);
  const oldMemberDelta = finiteNumber(daily.total_member_count);
  const oldListensDelta = finiteNumber(daily.total_listens);
  const memberBaseline = oldMember != null && oldMemberDelta != null ? oldMember - oldMemberDelta : null;
  const listensBaseline = oldListens != null && oldListensDelta != null ? oldListens - oldListensDelta : null;
  const member = finiteNumber(newLatest?.total_member_count);
  const listens = finiteNumber(newLatest?.total_listens);
  return {
    ...daily,
    member_baseline_observed_at: memberCycleChanged ? newLatest?.observed_at ?? daily.member_baseline_observed_at ?? null : daily.member_baseline_observed_at ?? null,
    listens_baseline_observed_at: listensCycleChanged ? newLatest?.observed_at ?? daily.listens_baseline_observed_at ?? null : daily.listens_baseline_observed_at ?? null,
    total_member_count: memberCycleChanged ? member == null ? null : 0 : memberBaseline != null && member != null ? member - memberBaseline : daily.total_member_count,
    total_listens: listensCycleChanged ? listens == null ? null : 0 : listensBaseline != null && listens != null ? listens - listensBaseline : daily.total_listens
  };
}
function playbackQueue(queue, now) {
  const tracks = Array.isArray(queue?.tracks) ? queue.tracks : [];
  const startTime = finiteNumber(queue?.start_time);
  const paused = Boolean(queue?.is_paused);
  let currentIndex = tracks.length ? 0 : -1;
  let progressMs = 0;
  let anchorAt = startTime;
  let queueEndAt = startTime;
  if (tracks.length && startTime != null) {
    let cursor = 0;
    const elapsed = Math.max(0, now - startTime);
    let total = 0;
    for (const track of tracks) total += Math.max(0, finiteNumber(track?.duration_ms) || 0);
    queueEndAt = startTime + total;
    for (let index = 0; index < tracks.length; index += 1) {
      const duration = Math.max(0, finiteNumber(tracks[index]?.duration_ms) || 0);
      if (elapsed < cursor + duration || index === tracks.length - 1) {
        currentIndex = index;
        progressMs = Math.max(0, Math.min(duration, elapsed - cursor));
        anchorAt = startTime + cursor;
        break;
      }
      cursor += duration;
    }
  }
  const publicQueue = tracks.map((track, index) => {
    const spotifyId = String(track?.spotify_id || "").trim();
    const trackId = positiveInteger8(track?.track_id);
    const item = {
      ...trackId != null ? { track_id: trackId } : {},
      title: track?.title ?? null,
      artist: track?.artist ?? null,
      thumbnail_url: track?.thumbnail_url ?? null,
      duration_ms: Math.max(0, finiteNumber(track?.duration_ms) || 0)
    };
    if (spotifyId) item.spotify_url = `https://open.spotify.com/track/${spotifyId}`;
    if (index === currentIndex) {
      const bites = finiteNumber(track?.bite_count);
      if (bites != null) item.bite_count = bites;
      item.is_current = true;
      item.progress_ms = progressMs;
    }
    return item;
  });
  const totalItems = integerOrNull(queue?.total_track_count) ?? tracks.length;
  return {
    queue: publicQueue,
    queue_status: queue ? {
      is_paused: paused,
      playing: tracks.length > 0 && !paused,
      current_index: currentIndex,
      progress_ms: progressMs,
      anchor_at: anchorAt,
      queue_end_at: queueEndAt,
      total_items: totalItems,
      returned_items: publicQueue.length,
      loaded_items: publicQueue.length,
      has_more: publicQueue.length < totalItems
    } : null,
    queue_revision: queue ? `${queue?.queue_id ?? ""}:${queue?.start_time ?? ""}:${queue?.is_paused ? 1 : 0}:${tracks.length}` : ""
  };
}
function emptyDashboardPayload(now) {
  return {
    ok: true,
    generated_at: now,
    metrics_source: "minute-facts",
    storage_source: "minute-facts",
    delta: false,
    history_deferred: false,
    latest_observed_at: null,
    latest: {},
    history: [],
    previous_day_history: [],
    stream_5m_history: [],
    daily_change: {
      host_account_id: null,
      host_handle: null,
      member_baseline_observed_at: null,
      listens_baseline_observed_at: null,
      member_cutoff_hour_jst: 16,
      listens_cutoff_hour_jst: 9,
      total_member_count: null,
      total_listens: null
    },
    daily_summaries: null,
    goal_prediction: null,
    goal_predictions: [],
    queue: [],
    queue_status: null,
    queue_revision: "",
    queue_unchanged: false
  };
}
async function bootstrapDashboard(env, seed, channelId, currentMinute, now) {
  const sameChannel = seed?.ok && integerOrNull(seed?.latest?.channel_id) != null && integerOrNull(seed.latest.channel_id) === integerOrNull(channelId);
  const baseSeed = sameChannel ? seed : null;
  let base = {
    ...emptyDashboardPayload(now),
    ...baseSeed || {},
    history: [],
    previous_day_history: [],
    queue: [],
    queue_status: null,
    queue_revision: "",
    queue_unchanged: false
  };
  if (!env?.MINUTE_DB?.prepare || channelId == null || currentMinute == null) return base;
  const rows = await loadStationheadMinuteFactGapRows(
    env.MINUTE_DB,
    "buddies",
    channelId,
    currentMinute - 2 * DAY_MS - 1,
    currentMinute
  );
  for (const row of rows) {
    const rowAt = integerOrNull(row?.observed_at ?? row?.minute_at);
    if (rowAt == null) continue;
    base = applyObservation(base, null, row, rowAt, { updateQueue: false });
  }
  return base;
}
function observationSnapshot(fact) {
  return {
    channel_id: fact?.channel_id,
    station_id: fact?.station_id,
    is_broadcasting: fact?.is_broadcasting,
    listener_count: fact?.listener_count,
    online_member_count: fact?.online_member_count,
    total_member_count: fact?.total_member_count,
    guest_count: fact?.guest_count,
    reported_total_listens: fact?.reported_total_listens,
    reported_current_stream_count: fact?.reported_current_stream_count,
    broadcast_start_time: fact?.broadcast_start_time
  };
}
function applyObservation(base, input, fact, observedAt, { updateQueue = false } = {}) {
  const snapshot = input?.snapshot || observationSnapshot(fact);
  const oldLatest = objectValue(base?.latest) || {};
  const latest = snapshotLatest(oldLatest, snapshot, integerOrNull(fact?.observed_at) ?? observedAt);
  const currentBucket = stationheadFiveMinuteBucket(fact?.minute_at ?? fact?.observed_at ?? observedAt) ?? stationheadFiveMinuteBucket(observedAt);
  const oldHistory = Array.isArray(base?.history) ? base.history : [];
  const evicted = oldHistory.filter((row) => {
    const point = stationheadFiveMinuteBucket(row?.observed_at);
    return point != null && point < currentBucket - DAY_MS;
  });
  const history = mergeCurrentHistory(oldHistory, historyRow(fact, snapshot), currentBucket);
  const previousDay = normalizePreviousDay(base?.previous_day_history, evicted, currentBucket);
  const cycles = cycleState(observedAt);
  const next = {
    ...base,
    latest_observed_at: latest.observed_at,
    latest,
    history,
    previous_day_history: previousDay,
    daily_change: updateDailyChange(base, oldLatest, latest, cycles),
    queue_unchanged: false,
    _live_source_minute_at: currentBucket,
    _live_member_cycle_at: cycles.member,
    _live_listens_cycle_at: cycles.listens
  };
  if (updateQueue) {
    const playback = playbackQueue(input?.queue, observedAt);
    next.queue = playback.queue;
    next.queue_status = playback.queue_status;
    next.queue_revision = playback.queue_revision;
  }
  return next;
}
function refreshDerived(payload, now) {
  const history = Array.isArray(payload?.history) ? payload.history : [];
  const current = finiteNumber(payload?.latest?.current_stream_count ?? payload?.latest?.total_listens);
  const configuredGoal = finiteNumber(payload?.latest?.stream_goal);
  const predictions = dashboardGoalPredictions({
    rows: history,
    current,
    configuredGoal,
    now,
    useAggregate: false
  });
  return {
    ...payload,
    generated_at: now,
    stream_5m_history: directFiveMinuteStreamHistory(history),
    goal_prediction: predictions.goalPrediction,
    goal_predictions: predictions.goalPredictions
  };
}
async function refreshDailySummariesIfDue(env, payload, now) {
  const starts = utcDayStarts(now);
  if (integerOrNull(payload?.daily_summaries?.current_day_start) === starts.currentStart) return payload;
  const retryAfter = integerOrNull(payload?._live_daily_summary_retry_after);
  if (retryAfter != null && retryAfter > now) return payload;
  try {
    const summaries = await loadDashboardDailySummaries(env?.OTHER_DB, now);
    const { _live_daily_summary_retry_after: _ignored, ...rest } = payload;
    return { ...rest, daily_summaries: summaries };
  } catch (error) {
    console.warn(JSON.stringify({
      event: "pages_dashboard_daily_summary_refresh_failed",
      error: String(error?.message || error).slice(0, 500)
    }));
    return { ...payload, _live_daily_summary_retry_after: now + HOUR_MS };
  }
}
function needsBootstrap(payload, channelId, currentMinute) {
  if (!payload?.ok) return true;
  if (integerOrNull(payload?.latest?.channel_id) !== integerOrNull(channelId)) return true;
  const previousMinute = stationheadFiveMinuteBucket(payload?._live_source_minute_at ?? payload?.latest_observed_at);
  if (previousMinute == null || currentMinute == null) return true;
  return currentMinute - previousMinute > RECOVERY_GAP_LIMIT_MS || currentMinute < previousMinute;
}
async function purgeDashboardEdgeCache() {
  const cache2 = globalThis.caches?.default;
  if (!cache2?.delete) return;
  for (const url of [
    "https://pages-read-model.internal/_internal/pages-response?key=dashboard",
    "https://pages-read-model.internal/_internal/pages-response?key=dashboard&"
  ]) {
    await cache2.delete(new Request(url)).catch(() => {
    });
  }
}
async function savePublicEnvelope(bucket, payload, now) {
  const saved = await publishStationheadReadModel(bucket, "buddies", payload, now, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
  if (!saved) return false;
  await purgeDashboardEdgeCache();
  return true;
}
function trackAliases2(track) {
  const aliases = [];
  const isrc = text(track?.isrc)?.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const spotifyId = text(track?.spotify_id);
  const stationheadId = positiveInteger8(track?.stationhead_track_id);
  if (isrc) aliases.push(`isrc:${isrc}`);
  if (spotifyId) aliases.push(`spotify:${spotifyId}`);
  if (stationheadId != null) aliases.push(`stationhead:${stationheadId}`);
  return aliases;
}
async function seedCanonicalIdsFromPlaybackState(bucket, input) {
  const tracks = Array.isArray(input?.queue?.tracks) ? input.queue.tracks : [];
  if (!tracks.length) return input;
  if (tracks.every((track) => positiveInteger8(track?.track_id) != null && !trackNeedsHydration(track))) return input;
  const state = await readStationheadJsonObject(bucket, BUDDIES_PLAYBACK_HOT_STATE_KEY);
  if (![1, 2].includes(Number(state?.version)) || !Array.isArray(state?.queue)) return input;
  const byAlias = /* @__PURE__ */ new Map();
  for (const track of state.queue) {
    const trackId = positiveInteger8(track?.track_id);
    if (trackId == null) continue;
    for (const alias of trackAliases2(track)) byAlias.set(alias, track);
  }
  if (!byAlias.size) return input;
  const seeded = tracks.map((track) => {
    let canonical2 = null;
    for (const alias of trackAliases2(track)) {
      canonical2 = byAlias.get(alias);
      if (canonical2) break;
    }
    if (!canonical2 || positiveInteger8(track?.track_id) != null && positiveInteger8(track.track_id) !== positiveInteger8(canonical2.track_id)) return track;
    return {
      ...track,
      track_id: positiveInteger8(canonical2.track_id),
      title: track?.title || canonical2?.title || null,
      artist: track?.artist || canonical2?.artist || null,
      thumbnail_url: track?.thumbnail_url || canonical2?.thumbnail_url || null
    };
  });
  return { ...input, queue: { ...input.queue, tracks: seeded } };
}
async function canonicalInput(env, input, bucket) {
  let seededInput = await seedCanonicalIdsFromPlaybackState(bucket, input);
  const tracks = Array.isArray(seededInput?.queue?.tracks) ? seededInput.queue.tracks : [];
  if (!tracks.length) return seededInput;
  const canonicalTracks = await hydratePlaybackTrackMetadata(env?.MINUTE_DB, tracks);
  seededInput = { ...seededInput, queue: { ...seededInput.queue, tracks: canonicalTracks } };
  return seededInput;
}
async function publishDashboardFromMinuteFact(env, input, fact, options = {}) {
  if (Number(fact?.source_code) !== 1) return { skipped: true, reason: "not-live" };
  const bucket = env?.PAGES_RESPONSE_R2;
  if (typeof bucket?.get !== "function" || typeof bucket?.put !== "function") {
    return { skipped: true, reason: "pages-r2-binding-missing" };
  }
  const now = Number(options.now?.() ?? Date.now());
  const currentMinute = stationheadFiveMinuteBucket(fact?.minute_at ?? fact?.observed_at);
  const channelId = integerOrNull(fact?.channel_id ?? input?.snapshot?.channel_id);
  let base = (await loadExistingState(bucket)).payload;
  let mode = "incremental";
  let recoveryRows = 0;
  if (base && !needsBootstrap(base, channelId, currentMinute)) {
    const existingMinute = stationheadFiveMinuteBucket(base?._live_source_minute_at ?? base?.latest_observed_at);
    if (currentMinute != null && existingMinute != null && existingMinute >= currentMinute) {
      return {
        skipped: true,
        reason: "already-published",
        minute_at: currentMinute
      };
    }
    const gap = currentMinute != null && existingMinute != null ? currentMinute - existingMinute : null;
    if (gap != null && gap > INCREMENTAL_GAP_LIMIT_MS && gap <= RECOVERY_GAP_LIMIT_MS) {
      const rows = await loadStationheadMinuteFactGapRows(env?.MINUTE_DB, "buddies", channelId, existingMinute, currentMinute);
      recoveryRows = rows.length;
      for (const row of rows) {
        const rowAt = integerOrNull(row?.observed_at ?? row?.minute_at);
        if (rowAt == null) continue;
        base = applyObservation(base, null, row, rowAt, { updateQueue: false });
      }
      mode = "recovery";
    }
  } else {
    base = await bootstrapDashboard(env, base, channelId, currentMinute, now);
    const cycles = cycleState(now);
    base = {
      ...base,
      _live_bootstrap_generated_at: now,
      _live_member_cycle_at: cycles.member,
      _live_listens_cycle_at: cycles.listens
    };
    mode = "bootstrap";
  }
  const canonical2 = await canonicalInput(env, input, bucket);
  let payload = applyObservation(base, canonical2, fact, integerOrNull(fact?.observed_at) ?? now, {
    updateQueue: true
  });
  payload = refreshDerived(payload, now);
  payload = await refreshDailySummariesIfDue(env, payload, now);
  await savePublicEnvelope(bucket, payload, now);
  console.log(JSON.stringify({
    event: "pages_dashboard_live_published",
    minute_at: currentMinute,
    mode,
    recovery_rows: recoveryRows,
    history_rows: payload.history?.length || 0
  }));
  return {
    skipped: false,
    minute_at: currentMinute,
    mode,
    recovery_rows: recoveryRows,
    history_rows: payload.history?.length || 0
  };
}
var HOUR_MS, INCREMENTAL_GAP_LIMIT_MS, RECOVERY_GAP_LIMIT_MS, BUDDIES_PROFILE, DASHBOARD_MODEL_KEY, BUDDIES_PLAYBACK_HOT_STATE_KEY;
var init_pages_dashboard_live_publisher = __esm({
  "src/pages-dashboard-live-publisher.js"() {
    init_dashboard_chart_support();
    init_dashboard_daily_summaries();
    init_dashboard_prediction();
    init_stationhead_source();
    init_playback_track_metadata();
    init_track_metadata_quality();
    init_stationhead_minute_facts_reader();
    init_stationhead_read_model_state();
    init_shared_utils();
    HOUR_MS = 60 * 6e4;
    INCREMENTAL_GAP_LIMIT_MS = STATIONHEAD_READ_MODEL_INCREMENTAL_GAP_MS;
    RECOVERY_GAP_LIMIT_MS = STATIONHEAD_READ_MODEL_RECOVERY_GAP_MS;
    BUDDIES_PROFILE = requireStationheadSourceProfile("buddies");
    DASHBOARD_MODEL_KEY = BUDDIES_PROFILE.modelKey;
    BUDDIES_PLAYBACK_HOT_STATE_KEY = BUDDIES_PROFILE.playbackHotKey;
    __name(positiveInteger8, "positiveInteger");
    __name(jstCycleStart, "jstCycleStart");
    __name(cycleState, "cycleState");
    __name(loadExistingState, "loadExistingState");
    __name(snapshotLatest, "snapshotLatest");
    __name(historyRow, "historyRow");
    __name(normalizeHistory, "normalizeHistory");
    __name(mergeCurrentHistory, "mergeCurrentHistory");
    __name(normalizePreviousDay, "normalizePreviousDay");
    __name(updateDailyChange, "updateDailyChange");
    __name(playbackQueue, "playbackQueue");
    __name(emptyDashboardPayload, "emptyDashboardPayload");
    __name(bootstrapDashboard, "bootstrapDashboard");
    __name(observationSnapshot, "observationSnapshot");
    __name(applyObservation, "applyObservation");
    __name(refreshDerived, "refreshDerived");
    __name(refreshDailySummariesIfDue, "refreshDailySummariesIfDue");
    __name(needsBootstrap, "needsBootstrap");
    __name(purgeDashboardEdgeCache, "purgeDashboardEdgeCache");
    __name(savePublicEnvelope, "savePublicEnvelope");
    __name(trackAliases2, "trackAliases");
    __name(seedCanonicalIdsFromPlaybackState, "seedCanonicalIdsFromPlaybackState");
    __name(canonicalInput, "canonicalInput");
    __name(publishDashboardFromMinuteFact, "publishDashboardFromMinuteFact");
  }
});

// src/pages-dashboard-live-fallback.js
var pages_dashboard_live_fallback_exports = {};
__export(pages_dashboard_live_fallback_exports, {
  default: () => pages_dashboard_live_fallback_default,
  publishDashboardFallbackFromMinuteFact: () => publishDashboardFallbackFromMinuteFact
});
function bucketAt(value) {
  const parsed = finiteNumber(value);
  return parsed == null ? null : Math.floor(parsed / FIVE_MINUTES_MS2) * FIVE_MINUTES_MS2;
}
async function loadBase(bucket) {
  const { payload } = await loadStationheadReadModelState(bucket, {
    source: "buddies",
    hotKey: null,
    upgrade: /* @__PURE__ */ __name((value) => value?.ok ? value : null, "upgrade")
  });
  return payload;
}
function latestFrom(base, input, fact, observedAt) {
  const snapshot = input?.snapshot || {};
  const latest = { ...base?.latest || {} };
  const values = {
    observed_at: integerOrNull(fact?.observed_at) ?? observedAt,
    channel_id: fact?.channel_id ?? snapshot.channel_id,
    channel_alias: snapshot.channel_alias,
    channel_name: snapshot.channel_name,
    station_id: fact?.station_id ?? snapshot.station_id,
    is_launched: snapshot.is_launched,
    is_broadcasting: fact?.is_broadcasting ?? snapshot.is_broadcasting,
    chat_status: snapshot.chat_status,
    listener_count: fact?.listener_count ?? snapshot.listener_count,
    online_member_count: fact?.online_member_count ?? snapshot.online_member_count,
    total_member_count: fact?.total_member_count ?? snapshot.total_member_count,
    guest_count: fact?.guest_count ?? snapshot.guest_count,
    total_listens: fact?.reported_total_listens ?? snapshot.total_listens,
    stream_goal: snapshot.stream_goal,
    current_stream_count: fact?.reported_current_stream_count ?? snapshot.current_stream_count,
    host_account_id: snapshot.host_account_id,
    host_handle: snapshot.host_handle,
    broadcast_start_time: fact?.broadcast_start_time ?? snapshot.broadcast_start_time
  };
  for (const [key, value] of Object.entries(values)) {
    if (value !== void 0) latest[key] = value;
  }
  return latest;
}
function historyFrom(base, fact, latest, currentMinute) {
  const floor = currentMinute - DAY_MS;
  const byMinute = /* @__PURE__ */ new Map();
  for (const row of Array.isArray(base?.history) ? base.history : []) {
    const point = bucketAt(row?.observed_at);
    if (point == null || point < floor || point > currentMinute) continue;
    byMinute.set(point, { ...row, observed_at: point });
  }
  byMinute.set(currentMinute, {
    observed_at: currentMinute,
    listener_count: integerOrNull(fact?.listener_count ?? latest.listener_count),
    online_member_count: integerOrNull(fact?.online_member_count ?? latest.online_member_count),
    total_member_count: integerOrNull(fact?.total_member_count ?? latest.total_member_count),
    total_listens: integerOrNull(fact?.reported_total_listens ?? latest.total_listens),
    current_stream_count: integerOrNull(
      fact?.reported_current_stream_count ?? latest.current_stream_count
    )
  });
  return [...byMinute.values()].sort((left, right) => left.observed_at - right.observed_at).slice(-300);
}
function queueFromInput(input, observedAt) {
  const source = input?.queue;
  if (!source || !Array.isArray(source.tracks)) return null;
  const tracks = source.tracks;
  const startTime = finiteNumber(source.start_time);
  const paused = Boolean(source.is_paused);
  let currentIndex = tracks.length ? 0 : -1;
  let progressMs = 0;
  let anchorAt = startTime;
  let queueEndAt = startTime;
  if (tracks.length && startTime != null) {
    const elapsed = Math.max(0, observedAt - startTime);
    let cursor = 0;
    let total = 0;
    for (const track of tracks) total += Math.max(0, finiteNumber(track?.duration_ms) || 0);
    queueEndAt = startTime + total;
    for (let index = 0; index < tracks.length; index += 1) {
      const duration = Math.max(0, finiteNumber(tracks[index]?.duration_ms) || 0);
      if (elapsed < cursor + duration || index === tracks.length - 1) {
        currentIndex = index;
        progressMs = Math.max(0, Math.min(duration, elapsed - cursor));
        anchorAt = startTime + cursor;
        break;
      }
      cursor += duration;
    }
  }
  const queue = tracks.map((track, index) => {
    const trackId = integerOrNull(track?.track_id);
    const spotifyId = String(track?.spotify_id || "").trim();
    const item = {
      ...trackId != null && trackId > 0 ? { track_id: trackId } : {},
      title: track?.title ?? null,
      artist: track?.artist ?? null,
      thumbnail_url: track?.thumbnail_url ?? null,
      duration_ms: Math.max(0, finiteNumber(track?.duration_ms) || 0)
    };
    if (spotifyId) item.spotify_url = `https://open.spotify.com/track/${spotifyId}`;
    if (index === currentIndex) {
      const bites = finiteNumber(track?.bite_count);
      if (bites != null) item.bite_count = bites;
      item.is_current = true;
      item.progress_ms = progressMs;
    }
    return item;
  });
  const totalItems = integerOrNull(source.total_track_count) ?? tracks.length;
  return {
    queue,
    queue_status: {
      is_paused: paused,
      playing: tracks.length > 0 && !paused,
      current_index: currentIndex,
      progress_ms: progressMs,
      anchor_at: anchorAt,
      queue_end_at: queueEndAt,
      total_items: totalItems,
      returned_items: queue.length,
      loaded_items: queue.length,
      has_more: queue.length < totalItems
    },
    queue_revision: `${source.queue_id ?? ""}:${source.start_time ?? ""}:${paused ? 1 : 0}:${tracks.length}`
  };
}
async function purgeDashboardCache() {
  const cache2 = globalThis.caches?.default;
  if (!cache2?.delete) return;
  await cache2.delete(new Request(
    "https://pages-read-model.internal/_internal/pages-response?key=dashboard"
  )).catch(() => {
  });
}
async function persist(bucket, payload, now) {
  await publishStationheadReadModel(bucket, "buddies", payload, now, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
  await purgeDashboardCache();
}
async function publishDashboardFallbackFromMinuteFact(env, input, fact, options = {}) {
  const bucket = env?.PAGES_RESPONSE_R2;
  if (Number(fact?.source_code) !== 1) return { skipped: true, reason: "not-live" };
  if (typeof bucket?.get !== "function" || typeof bucket?.put !== "function") {
    return { skipped: true, reason: "pages-r2-binding-missing" };
  }
  const now = Number(options.now?.() ?? Date.now());
  const observedAt = integerOrNull(fact?.observed_at) ?? now;
  const currentMinute = bucketAt(fact?.minute_at ?? observedAt);
  if (currentMinute == null) return { skipped: true, reason: "minute-missing" };
  const base = await loadBase(bucket) || {
    ok: true,
    latest: {},
    history: [],
    previous_day_history: [],
    stream_5m_history: [],
    daily_change: null,
    daily_summaries: null,
    queue: [],
    queue_status: null,
    queue_revision: ""
  };
  const latest = latestFrom(base, input, fact, observedAt);
  const history = historyFrom(base, fact, latest, currentMinute);
  const playback = queueFromInput(input, observedAt);
  const payload = {
    ...base,
    ok: true,
    generated_at: now,
    latest_observed_at: latest.observed_at,
    latest,
    history,
    stream_5m_history: directFiveMinuteStreamHistory(history),
    _live_source_minute_at: currentMinute,
    _live_fallback_at: now,
    ...playback || {}
  };
  await persist(bucket, payload, now);
  console.warn(JSON.stringify({
    event: "pages_dashboard_live_fallback_published",
    minute_at: currentMinute,
    cause: String(options.cause?.message || options.cause || "").slice(0, 500) || null,
    history_rows: history.length
  }));
  return {
    skipped: false,
    minute_at: currentMinute,
    mode: "fallback",
    history_rows: history.length
  };
}
var FIVE_MINUTES_MS2, pages_dashboard_live_fallback_default;
var init_pages_dashboard_live_fallback = __esm({
  "src/pages-dashboard-live-fallback.js"() {
    init_dashboard_chart_support();
    init_stationhead_read_model_state();
    init_shared_utils();
    FIVE_MINUTES_MS2 = 5 * 6e4;
    __name(bucketAt, "bucketAt");
    __name(loadBase, "loadBase");
    __name(latestFrom, "latestFrom");
    __name(historyFrom, "historyFrom");
    __name(queueFromInput, "queueFromInput");
    __name(purgeDashboardCache, "purgeDashboardCache");
    __name(persist, "persist");
    __name(publishDashboardFallbackFromMinuteFact, "publishDashboardFallbackFromMinuteFact");
    pages_dashboard_live_fallback_default = { publishDashboardFallbackFromMinuteFact };
  }
});

// src/minute-facts-fast-store.js
var minute_facts_fast_store_exports = {};
__export(minute_facts_fast_store_exports, {
  buildTrackDescriptor: () => buildTrackDescriptor,
  missingRevisionPositions: () => missingRevisionPositions,
  resolveTracksBulk: () => resolveTracksBulk,
  saveOptimizedLiveMinuteFact: () => saveOptimizedLiveMinuteFact,
  saveOptimizedMinuteFactWithinBudget: () => saveOptimizedMinuteFactWithinBudget
});
async function publishCurrentDashboard(env, input, fact) {
  try {
    const module = await (dashboardPublisherPromise ||= Promise.resolve().then(() => (init_pages_dashboard_live_publisher(), pages_dashboard_live_publisher_exports)));
    return await module.publishDashboardFromMinuteFact(env, input, fact);
  } catch (error) {
    console.error(JSON.stringify({
      event: "pages_dashboard_live_publish_failed",
      minute_at: fact?.minute_at ?? null,
      error: String(error?.message || error).slice(0, 600)
    }));
    try {
      const fallback = await (dashboardFallbackPublisherPromise ||= Promise.resolve().then(() => (init_pages_dashboard_live_fallback(), pages_dashboard_live_fallback_exports)));
      return await fallback.publishDashboardFallbackFromMinuteFact(env, input, fact, { cause: error });
    } catch (fallbackError) {
      console.error(JSON.stringify({
        event: "pages_dashboard_live_fallback_failed",
        minute_at: fact?.minute_at ?? null,
        error: String(fallbackError?.message || fallbackError).slice(0, 600)
      }));
      return { skipped: true, reason: "publish-failed" };
    }
  }
}
function compactPlaybackQueue(queue) {
  if (!queue) return null;
  const tracks = Array.isArray(queue.tracks) ? queue.tracks : [];
  return {
    station_id: queue.station_id ?? null,
    queue_id: queue.queue_id ?? null,
    start_time: queue.start_time ?? null,
    total_track_count: integerOrNull(queue.total_track_count) ?? tracks.length,
    materialized_track_count: integerOrNull(queue.materialized_track_count) ?? tracks.length,
    source_structural_hash: queue.source_structural_hash ?? null,
    source_likes_hash: queue.source_likes_hash ?? null,
    tracks: tracks.map((track, index) => ({
      position: integerOrNull(track?.position) ?? index,
      queue_track_id: track?.queue_track_id ?? null,
      stationhead_track_id: track?.stationhead_track_id ?? null,
      spotify_id: track?.spotify_id ?? null,
      isrc: track?.isrc ?? null,
      bite_count: track?.bite_count ?? null
    }))
  };
}
async function enqueueMinuteEnrichment(env, input) {
  if (!env?.MINUTE_ENRICHMENT_QUEUE?.send) return false;
  const playbackPending = input.revisionId != null && input.broadcasting !== 0;
  await env.MINUTE_ENRICHMENT_QUEUE.send({
    message_type: "minute-fact-enrichment",
    message_version: 1,
    stage: playbackPending ? "playback" : "identity",
    channel_id: input.channelId,
    station_id: input.stationId,
    minute_at: input.minuteAt,
    observed_at: input.observedAt,
    provisional_session_id: input.sessionId,
    revision_id: input.revisionId,
    queue_start_time: input.queueStartTime,
    is_paused: input.paused,
    host_account_id: input.snapshot.host_account_id ?? null,
    host_handle: input.snapshot.host_handle ?? null,
    broadcast_start_time: input.snapshot.broadcast_start_time ?? null,
    is_broadcasting: input.snapshot.is_broadcasting ?? null,
    queue: playbackPending ? compactPlaybackQueue(input.queue) : null
  }, { contentType: "json" });
  return true;
}
function preparedRevision(input) {
  const value = input?.prepared_revision;
  const revisionId = integerOrNull(value?.revision_id);
  if (revisionId == null) return null;
  return {
    revisionId,
    sessionId: integerOrNull(value?.enrichment?.provisional_session_id),
    materializedCount: Math.max(0, integerOrNull(value?.materialized_item_count) ?? 0),
    totalCount: Math.max(
      0,
      integerOrNull(value?.total_item_count) ?? integerOrNull(input?.queue?.total_track_count) ?? input?.queue?.tracks?.length ?? 0
    )
  };
}
async function saveOptimizedLiveMinuteFact(env, input) {
  const db = env?.MINUTE_DB;
  if (!db) return { skipped: true, reason: "minute-db-binding-missing" };
  const snapshot = input.snapshot || {};
  const queue = input.queue || null;
  const tracks = Array.isArray(queue?.tracks) ? queue.tracks : null;
  const prepared2 = preparedRevision(input);
  const observedAt = integerOrNull(input.observedAt) ?? Date.now();
  const receivedAt = Date.now();
  const channelId = integerOrNull(snapshot.channel_id);
  if (channelId == null) return { skipped: true, reason: "channel-id-missing" };
  const stationId = integerOrNull(snapshot.station_id ?? queue?.station_id);
  const minuteAt = minuteBucket(observedAt);
  const broadcasting = booleanCode(snapshot.is_broadcasting);
  const queueStartTime = timestampMs(queue?.start_time);
  const paused = booleanCode(queue?.is_paused) === 1;
  const deferred = Boolean(env?.MINUTE_ENRICHMENT_QUEUE?.send);
  const context = {
    channelId,
    minuteAt,
    queueTracks: tracks?.length || 0,
    revisionId: prepared2?.revisionId ?? null
  };
  const hostId = deferred ? null : await timedStage("resolve_host", context, () => resolveHost(db, {
    accountId: snapshot.host_account_id,
    handle: snapshot.host_handle
  }, observedAt));
  const sessionId = prepared2?.sessionId ?? await timedStage("resolve_session", context, () => resolveLiveSession(db, {
    channelId,
    stationId,
    hostId,
    broadcastStartTime: snapshot.broadcast_start_time,
    isBroadcasting: snapshot.is_broadcasting,
    observedAt
  }));
  let revisionId = null;
  let playback = null;
  let revisionCoverage = null;
  if (queue && tracks && broadcasting !== 0) {
    if (prepared2) {
      revisionId = prepared2.revisionId;
      revisionCoverage = prepared2;
    } else {
      const revision = await timedStage("create_or_resume_revision", context, () => createPartialRevision(
        db,
        env.DB,
        { channelId, stationId, sessionId, queue, observedAt, receivedAt }
      ));
      revisionId = revision.revisionId;
      revisionCoverage = revision;
    }
    context.revisionId = revisionId;
    if (!deferred) {
      playback = await timedStage("update_playback", context, () => updatePlaybackState(db, {
        channelId,
        sessionId,
        revisionId,
        queueStartTime,
        observedAt,
        isPaused: paused
      }));
    }
  }
  const position = integerOrNull(playback?.current_position);
  const trackId = integerOrNull(playback?.current_track_id);
  const scheduleValid = Number(playback?.current_schedule_valid || 0);
  const biteCount = deferred || revisionId == null ? null : await timedStage("write_current_bite", context, () => writeCurrentBite(db, {
    channelId,
    stationId,
    revisionId,
    position,
    trackId,
    observedAt,
    queue
  }));
  let flags = 0;
  if (broadcasting === 0) flags |= FACT_QUALITY_FLAGS.OFFLINE;
  if (broadcasting !== 0 && !queue) flags |= FACT_QUALITY_FLAGS.QUEUE_MISSING;
  if (broadcasting !== 0 && queue && trackId == null) flags |= FACT_QUALITY_FLAGS.TRACK_UNKNOWN;
  if (trackId != null) flags |= FACT_QUALITY_FLAGS.TRACK_INFERRED;
  if (input.comments?.degraded) flags |= FACT_QUALITY_FLAGS.COMMENTS_DEGRADED;
  if (playback?.delayed) flags |= FACT_QUALITY_FLAGS.DELAYED_PAYLOAD;
  if (paused) flags |= FACT_QUALITY_FLAGS.PAUSED;
  const fact = {
    channel_id: channelId,
    station_id: stationId,
    minute_at: minuteAt,
    observed_at: observedAt,
    received_at: receivedAt,
    source_code: MINUTE_FACT_SOURCE_CODES.live_collector,
    source_priority: 100,
    source_record_id: null,
    collector_id: text(env.COLLECTOR_ID) || "cloudflare-worker",
    broadcast_session_id: sessionId,
    host_id: hostId,
    is_broadcasting: broadcasting,
    broadcast_start_time: timestampMs(snapshot.broadcast_start_time),
    listener_count: integerOrNull(snapshot.listener_count),
    online_member_count: integerOrNull(snapshot.online_member_count),
    total_member_count: integerOrNull(snapshot.total_member_count),
    guest_count: integerOrNull(snapshot.guest_count),
    reported_total_listens: integerOrNull(snapshot.total_listens),
    reported_current_stream_count: reportedStreamCount(snapshot.current_stream_count),
    queue_revision_id: revisionId,
    queue_id: integerOrNull(queue?.queue_id),
    queue_start_time: queueStartTime,
    is_paused: paused ? 1 : 0,
    queue_track_count: integerOrNull(queue?.total_track_count) ?? tracks?.length ?? null,
    queue_available: queue ? 1 : 0,
    track_id: trackId,
    queue_position: position,
    track_detection_code: trackId == null ? TRACK_DETECTION_METHOD_CODES.unknown : TRACK_DETECTION_METHOD_CODES.queue_inferred,
    track_confidence: trackId == null ? 0 : playback?.delayed ? 0.6 : 0.9,
    schedule_valid: scheduleValid,
    track_bite_count: biteCount,
    comment_count: integerOrNull(input.comments?.commentCount ?? input.comments?.commentsSaved),
    comment_total: integerOrNull(input.comments?.commentTotal),
    comments_degraded: input.comments?.degraded ? 1 : 0,
    quality_score: qualityScore(flags),
    quality_flags: flags
  };
  await timedStage("upsert_minute_fact", context, () => upsertMinuteFact(db, fact));
  if (deferred) {
    await enqueueMinuteEnrichment(env, {
      channelId,
      stationId,
      minuteAt,
      observedAt,
      sessionId,
      revisionId,
      queueStartTime,
      paused,
      broadcasting,
      snapshot,
      queue
    });
  }
  const dashboardPublication = await publishCurrentDashboard(env, input, fact);
  return {
    skipped: false,
    fact,
    sessionId,
    revisionId,
    revision_materialized_count: revisionCoverage?.materializedCount ?? tracks?.length ?? 0,
    revision_total_count: revisionCoverage?.totalCount ?? integerOrNull(queue?.total_track_count) ?? tracks?.length ?? 0,
    enrichment_deferred: deferred,
    dashboard_publication: dashboardPublication
  };
}
function saveOptimizedMinuteFactWithinBudget(env, input) {
  return saveMinuteFactWithinBudget(
    withMinuteD1WriteThrottling(env),
    input,
    saveOptimizedLiveMinuteFact
  );
}
var dashboardPublisherPromise, dashboardFallbackPublisherPromise;
var init_minute_facts_fast_store = __esm({
  "src/minute-facts-fast-store.js"() {
    init_minute_d1_write_throttle();
    init_minute_facts_write_budget();
    init_minute_partial_revision();
    init_minute_facts_store();
    init_minute_facts_track_descriptor();
    init_minute_facts_track_resolution();
    init_minute_facts_legacy_revision();
    dashboardPublisherPromise = null;
    dashboardFallbackPublisherPromise = null;
    __name(publishCurrentDashboard, "publishCurrentDashboard");
    __name(compactPlaybackQueue, "compactPlaybackQueue");
    __name(enqueueMinuteEnrichment, "enqueueMinuteEnrichment");
    __name(preparedRevision, "preparedRevision");
    __name(saveOptimizedLiveMinuteFact, "saveOptimizedLiveMinuteFact");
    __name(saveOptimizedMinuteFactWithinBudget, "saveOptimizedMinuteFactWithinBudget");
  }
});

// src/minute-facts-rebuild-store.js
var minute_facts_rebuild_store_exports = {};
__export(minute_facts_rebuild_store_exports, {
  saveReconstructedMinuteFact: () => saveReconstructedMinuteFact,
  saveReconstructedMinuteFactWithinBudget: () => saveReconstructedMinuteFactWithinBudget
});
async function findHistoricalSession(db, input) {
  const broadcastStart = timestampMs(input.broadcastStartTime);
  if (broadcastStart == null) return null;
  const row = await db.prepare(`SELECT id FROM sh_broadcast_sessions
    WHERE channel_id=? AND broadcast_start_time=?
    ORDER BY ABS(first_observed_at-?) ASC,id ASC LIMIT 1`).bind(input.channelId, broadcastStart, input.observedAt).first();
  return row?.id == null ? null : Number(row.id);
}
async function findRevision(db, input) {
  return db.prepare(`SELECT id,status,item_count,session_id FROM sh_queue_revisions
    WHERE channel_id=? AND structural_hash=? AND queue_start_time IS ?
      AND status IN ('complete','pending')
    ORDER BY CASE status WHEN 'complete' THEN 0 ELSE 1 END,effective_at DESC,id DESC
    LIMIT 1`).bind(input.channelId, input.structuralHash, input.queueStart).first();
}
async function createRebuildRevision(db, sourceDb, input) {
  const payload = queueStructurePayload2(input.queue);
  const structuralHash = await queueStructuralHash2(input.queue);
  const queueStart = timestampMs(input.queue?.start_time);
  let revision = await findRevision(db, {
    channelId: input.channelId,
    structuralHash,
    queueStart
  });
  if (revision?.status === "complete") return Number(revision.id);
  const distinctPositions = new Set(payload.tracks.map((track) => track.position)).size;
  if (!revision && typeof db.batch === "function" && payload.tracks.length <= ATOMIC_COMPLETE_REVISION_MAX_ITEMS && distinctPositions === payload.tracks.length) {
    const missing2 = await resolveMissingQueueRevisionTracks(
      payload.tracks,
      [],
      (tracks) => resolveTracksBulk(db, sourceDb, tracks, input.observedAt, {
        channelId: input.channelId,
        minuteAt: minuteBucket(input.observedAt),
        queueTracks: payload.tracks.length,
        revisionId: null
      })
    );
    const byPosition2 = new Map((input.queue?.tracks || []).map(
      (track, index) => [integerOrNull(track?.position) ?? index, track]
    ));
    const revisionKey = {
      channelId: input.channelId,
      observedAt: input.observedAt,
      structuralHash
    };
    const statements2 = [
      insertCompleteQueueRevisionStatement(db, {
        sessionId: input.sessionId,
        channelId: input.channelId,
        stationId: input.stationId,
        queueId: integerOrNull(input.queue?.queue_id),
        queueStart,
        observedAt: input.observedAt,
        receivedAt: input.receivedAt,
        structuralHash,
        itemCount: payload.tracks.length,
        materializedCount: payload.tracks.length,
        coverageComplete: true,
        source: "live_reconstructed",
        sourcePriority: input.sourcePriority
      }),
      ...missing2.map((track) => queueRevisionItemStatement(
        db,
        queueRevisionIdByUniqueKey(revisionKey),
        track,
        integerOrNull(byPosition2.get(track.position)?.bite_count)
      )),
      completeQueueRevisionGuardStatement(db, {
        ...revisionKey,
        itemCount: payload.tracks.length,
        materializedCount: payload.tracks.length,
        coverageComplete: true
      })
    ];
    let inserted = true;
    try {
      await db.batch(statements2);
    } catch (error) {
      if (!/no such column/i.test(String(error?.message || ""))) throw error;
      inserted = false;
    }
    if (inserted) {
      revision = await findStoredQueueRevision(db, {
        channelId: input.channelId,
        observedAt: input.observedAt,
        structuralHash
      });
      if (revision?.status !== "complete") throw new Error("failed to create historical queue revision");
      return Number(revision.id);
    }
  }
  if (!revision) {
    await insertPendingQueueRevision(db, {
      sessionId: input.sessionId,
      channelId: input.channelId,
      stationId: input.stationId,
      queueId: integerOrNull(input.queue?.queue_id),
      queueStart,
      observedAt: input.observedAt,
      receivedAt: input.receivedAt,
      structuralHash,
      itemCount: payload.tracks.length,
      source: "live_reconstructed",
      sourcePriority: input.sourcePriority
    });
    revision = await db.prepare(`SELECT id,status,item_count,session_id FROM sh_queue_revisions
      WHERE channel_id=? AND effective_at=? AND structural_hash=?`).bind(input.channelId, input.observedAt, structuralHash).first();
  }
  const revisionId = Number(revision?.id);
  if (!Number.isFinite(revisionId)) throw new Error("failed to create historical queue revision");
  const existingResult = await loadQueueRevisionPositions(db, revisionId);
  const missing = await resolveMissingQueueRevisionTracks(
    payload.tracks,
    existingResult.results || [],
    (tracks) => resolveTracksBulk(db, sourceDb, tracks, input.observedAt, {
      channelId: input.channelId,
      minuteAt: minuteBucket(input.observedAt),
      queueTracks: payload.tracks.length,
      revisionId
    })
  );
  const byPosition = new Map((input.queue?.tracks || []).map(
    (track, index) => [integerOrNull(track?.position) ?? index, track]
  ));
  const statements = missing.map((track) => queueRevisionItemStatement(
    db,
    revisionId,
    track,
    integerOrNull(byPosition.get(track.position)?.bite_count)
  ));
  await batchRun(db, statements);
  const count = await countQueueRevisionItems(db, revisionId);
  if (count !== payload.tracks.length) {
    throw new Error(`historical queue revision ${revisionId} incomplete`);
  }
  await db.prepare("UPDATE sh_queue_revisions SET status='complete' WHERE id=?").bind(revisionId).run();
  return revisionId;
}
async function inferHistoricalPlayback(db, input) {
  if (booleanCode(input.isPaused) === 1 || input.queueStartTime == null) {
    return { current_position: null, delayed: true };
  }
  const elapsed = input.observedAt - input.queueStartTime;
  if (elapsed < 0) return { current_position: null, delayed: true };
  const result = await db.prepare(`SELECT position,duration_ms,playback_offset_ms,schedule_valid
    FROM sh_queue_revision_items WHERE revision_id=? ORDER BY position ASC`).bind(input.revisionId).all();
  return {
    current_position: findScheduledPosition(result.results || [], elapsed),
    delayed: false
  };
}
async function saveReconstructedMinuteFact(env, input) {
  const db = env?.MINUTE_DB;
  if (!db) return { skipped: true, reason: "minute-db-binding-missing" };
  const snapshot = input.snapshot || {};
  const queue = input.queue || null;
  const rebuild = input.rebuild || {};
  const mode = rebuild.mode === "carry_forward" ? "carry_forward" : "exact";
  const requestedRepairPriority = rebuild.repair === true ? integerOrNull(rebuild.source_priority) : null;
  const sourcePriority = rebuild.repair === true ? Math.max(101, Math.min(110, requestedRepairPriority ?? 110)) : mode === "exact" ? 90 : 85;
  const sourceRecordId = rebuild.repair === true && text(rebuild.source_record_id) ? text(rebuild.source_record_id) : `snapshot:${rebuild.source_snapshot_id ?? 0}:minute:${minuteBucket(integerOrNull(input.observedAt) ?? Date.now())}:${mode}`;
  const observedAt = integerOrNull(input.observedAt) ?? Date.now();
  const receivedAt = Date.now();
  const channelId = integerOrNull(snapshot.channel_id);
  if (channelId == null) return { skipped: true, reason: "channel-id-missing" };
  const stationId = integerOrNull(snapshot.station_id ?? queue?.station_id);
  const hostId = await resolveHost(db, {
    accountId: snapshot.host_account_id,
    handle: snapshot.host_handle
  }, observedAt);
  const sessionId = await findHistoricalSession(db, {
    channelId,
    broadcastStartTime: snapshot.broadcast_start_time,
    observedAt
  });
  let revisionId = null;
  let playback = null;
  if (queue && Array.isArray(queue.tracks) && booleanCode(snapshot.is_broadcasting) !== 0) {
    revisionId = await createRebuildRevision(db, env.DB, {
      channelId,
      stationId,
      sessionId,
      queue,
      observedAt,
      receivedAt,
      sourcePriority
    });
    playback = await inferHistoricalPlayback(db, {
      revisionId,
      queueStartTime: timestampMs(queue.start_time),
      observedAt,
      isPaused: queue.is_paused
    });
  }
  const position = integerOrNull(playback?.current_position);
  const item = revisionId == null || position == null ? null : await db.prepare(`SELECT
      track_id,schedule_valid,bite_count FROM sh_queue_revision_items
      WHERE revision_id=? AND position=?`).bind(revisionId, position).first();
  const trackId = integerOrNull(item?.track_id);
  let flags = FACT_QUALITY_FLAGS.LEGACY_QUALITY_REDUCED;
  const broadcasting = booleanCode(snapshot.is_broadcasting);
  if (mode === "carry_forward") flags |= FACT_QUALITY_FLAGS.DELAYED_PAYLOAD;
  if (broadcasting === 0) flags |= FACT_QUALITY_FLAGS.OFFLINE;
  if (broadcasting !== 0 && !queue) flags |= FACT_QUALITY_FLAGS.QUEUE_MISSING;
  if (broadcasting !== 0 && queue && trackId == null) flags |= FACT_QUALITY_FLAGS.TRACK_UNKNOWN;
  if (trackId != null) flags |= FACT_QUALITY_FLAGS.TRACK_INFERRED;
  if (input.comments?.degraded) flags |= FACT_QUALITY_FLAGS.COMMENTS_DEGRADED;
  if (booleanCode(queue?.is_paused) === 1) flags |= FACT_QUALITY_FLAGS.PAUSED;
  const minuteAt = minuteBucket(observedAt);
  const fact = {
    channel_id: channelId,
    station_id: stationId,
    minute_at: minuteAt,
    observed_at: observedAt,
    received_at: receivedAt,
    source_code: MINUTE_FACT_SOURCE_CODES.live_reconstructed,
    source_priority: sourcePriority,
    source_record_id: sourceRecordId,
    collector_id: `${text(env.COLLECTOR_ID) || "cloudflare-worker"}:rebuild`,
    broadcast_session_id: sessionId,
    host_id: hostId,
    is_broadcasting: broadcasting,
    broadcast_start_time: timestampMs(snapshot.broadcast_start_time),
    listener_count: integerOrNull(snapshot.listener_count),
    online_member_count: integerOrNull(snapshot.online_member_count),
    total_member_count: integerOrNull(snapshot.total_member_count),
    guest_count: integerOrNull(snapshot.guest_count),
    reported_total_listens: integerOrNull(snapshot.total_listens),
    reported_current_stream_count: reportedStreamCount(snapshot.current_stream_count),
    queue_revision_id: revisionId,
    queue_id: integerOrNull(queue?.queue_id),
    queue_start_time: timestampMs(queue?.start_time),
    is_paused: booleanCode(queue?.is_paused) === 1 ? 1 : 0,
    queue_track_count: Array.isArray(queue?.tracks) ? queue.tracks.length : null,
    queue_available: queue ? 1 : 0,
    track_id: trackId,
    queue_position: position,
    track_detection_code: trackId == null ? TRACK_DETECTION_METHOD_CODES.unknown : TRACK_DETECTION_METHOD_CODES.queue_reconstructed,
    track_confidence: trackId == null ? 0 : mode === "exact" ? 0.75 : 0.6,
    schedule_valid: Number(item?.schedule_valid || 0),
    track_bite_count: integerOrNull(item?.bite_count),
    comment_count: integerOrNull(input.comments?.commentCount),
    comment_total: integerOrNull(input.comments?.commentTotal),
    comments_degraded: input.comments?.degraded ? 1 : 0,
    quality_score: qualityScore(flags),
    quality_flags: flags
  };
  await upsertMinuteFact(db, fact);
  return { skipped: false, fact, sessionId, revisionId };
}
function saveReconstructedMinuteFactWithinBudget(env, input) {
  return saveMinuteFactWithinBudget(env, input, saveReconstructedMinuteFact);
}
var init_minute_facts_rebuild_store = __esm({
  "src/minute-facts-rebuild-store.js"() {
    init_minute_queue_revision_progress();
    init_minute_queue_revision_lookup();
    init_minute_queue_revision_insert();
    init_minute_facts_write_budget();
    init_minute_facts_fast_store();
    init_minute_facts_store();
    init_shared_utils();
    __name(findHistoricalSession, "findHistoricalSession");
    __name(findRevision, "findRevision");
    __name(createRebuildRevision, "createRebuildRevision");
    __name(inferHistoricalPlayback, "inferHistoricalPlayback");
    __name(saveReconstructedMinuteFact, "saveReconstructedMinuteFact");
    __name(saveReconstructedMinuteFactWithinBudget, "saveReconstructedMinuteFactWithinBudget");
  }
});

// src/minute-revision-stages.js
var minute_revision_stages_exports = {};
__export(minute_revision_stages_exports, {
  completeLiveRevisionStage: () => completeLiveRevisionStage,
  prepareLiveRevisionStage: () => prepareLiveRevisionStage,
  shouldStageLiveRevision: () => shouldStageLiveRevision,
  writeLiveRevisionChunk: () => writeLiveRevisionChunk
});
function stageThreshold(env) {
  return positiveInteger(env?.DERIVE_REVISION_STAGE_TRACKS, DEFAULT_STAGE_THRESHOLD, 200);
}
function chunkTracks(env) {
  return positiveInteger(env?.DERIVE_REVISION_CHUNK_TRACKS, DEFAULT_CHUNK_TRACKS, 20);
}
function shouldStageLiveRevision(env, payload) {
  return !payload?.rebuild && booleanCode(payload?.snapshot?.is_broadcasting) !== 0 && Array.isArray(payload?.queue?.tracks) && payload.queue.tracks.length >= stageThreshold(env);
}
async function findReusableRevision2(db, input) {
  return findReusableQueueRevision(db, input);
}
async function revisionProgress(db, revisionId) {
  const row = await db.prepare(`SELECT position,
      CASE WHEN schedule_valid=1 THEN playback_offset_ms+duration_ms END AS playback_end,
      schedule_valid
    FROM sh_queue_revision_items
    WHERE revision_id=?
    ORDER BY position DESC
    LIMIT 1`).bind(revisionId).first();
  const position = integerOrNull(row?.position);
  return {
    cursor: position == null ? 0 : position + 1,
    playbackOffset: integerOrNull(row?.playback_end) ?? 0,
    scheduleValid: position == null || Number(row?.schedule_valid || 0) === 1
  };
}
async function prepareLiveRevisionStage(env, payload, dependencies = {}) {
  const db = env?.MINUTE_DB;
  if (!db) throw new Error("minute revision stage MINUTE_DB binding is missing");
  if (!shouldStageLiveRevision(env, payload)) return { staged: false };
  const snapshot = payload.snapshot || {};
  const queue = payload.queue || {};
  const observedAt = integerOrNull(payload.observedAt) ?? Date.now();
  const receivedAt = Date.now();
  const channelId = integerOrNull(snapshot.channel_id);
  if (channelId == null) throw new Error("minute revision stage channel identity is missing");
  const stationId = integerOrNull(snapshot.station_id ?? queue.station_id);
  const resolveSession = dependencies.resolveLiveSession || resolveLiveSession;
  const sessionId = await resolveSession(db, {
    channelId,
    stationId,
    hostId: null,
    broadcastStartTime: snapshot.broadcast_start_time,
    isBroadcasting: snapshot.is_broadcasting,
    observedAt
  });
  const structure = queueStructurePayload2(queue);
  const targetCount = structure.tracks.length;
  const totalCount = Math.max(
    targetCount,
    integerOrNull(queue.total_track_count) ?? targetCount
  );
  const structuralHash = await queueStructuralHash2(queue, structure);
  const queueStart = timestampMs(queue.start_time);
  const findRevision2 = dependencies.findReusableRevision || findReusableRevision2;
  let revision = await findRevision2(db, {
    channelId,
    sessionId,
    queueStart,
    structuralHash
  });
  if (!revision) {
    const insertRevision = dependencies.insertRevision || (async () => insertPendingQueueRevision(db, {
      sessionId,
      channelId,
      stationId,
      queueId: integerOrNull(queue?.queue_id),
      queueStart,
      observedAt,
      receivedAt,
      structuralHash,
      itemCount: totalCount
    }));
    await insertRevision();
    revision = await findRevision2(db, {
      channelId,
      sessionId,
      queueStart,
      structuralHash
    });
  }
  const revisionId = Number(revision?.id);
  if (!Number.isFinite(revisionId)) throw new Error("failed to create or resume staged queue revision");
  const loadProgress = dependencies.revisionProgress || revisionProgress;
  const progress = await loadProgress(db, revisionId);
  if (progress.cursor >= targetCount) {
    return {
      staged: false,
      complete: true,
      revision_id: revisionId,
      materialized_count: progress.cursor,
      total_item_count: totalCount
    };
  }
  return {
    staged: true,
    complete: false,
    revision_id: revisionId,
    channel_id: channelId,
    minute_at: Math.floor(observedAt / 6e4) * 6e4,
    cursor: progress.cursor,
    playback_offset_ms: progress.playbackOffset,
    schedule_valid: progress.scheduleValid,
    item_count: targetCount,
    total_item_count: totalCount
  };
}
function validateRevisionState(state, payload) {
  const revisionId = integerOrNull(state?.revision_id);
  const cursor = integerOrNull(state?.cursor) ?? 0;
  const itemCount = integerOrNull(state?.item_count);
  const queueTracks = Array.isArray(payload?.queue?.tracks) ? payload.queue.tracks : null;
  if (revisionId == null || cursor < 0 || itemCount == null || !queueTracks || itemCount !== queueTracks.length) {
    throw new Error("invalid staged queue revision state");
  }
  return {
    revisionId,
    cursor,
    itemCount,
    totalItemCount: Math.max(
      itemCount,
      integerOrNull(state.total_item_count) ?? integerOrNull(payload?.queue?.total_track_count) ?? itemCount
    ),
    playbackOffset: integerOrNull(state.playback_offset_ms) ?? 0,
    scheduleValid: state.schedule_valid !== false
  };
}
async function writeLiveRevisionChunk(env, payload, revisionState) {
  const db = env?.MINUTE_DB;
  if (!db) throw new Error("minute revision stage MINUTE_DB binding is missing");
  const state = validateRevisionState(revisionState, payload);
  const queue = payload.queue;
  const observedAt = integerOrNull(payload.observedAt) ?? Date.now();
  const structure = queueStructurePayload2(queue);
  const end = Math.min(state.itemCount, state.cursor + chunkTracks(env));
  const sourceTracks = structure.tracks.slice(state.cursor, end);
  const resolved = await resolveTracksAliasFirst(db, env?.DB, sourceTracks, observedAt);
  let playbackOffset = state.playbackOffset;
  let scheduleValid = state.scheduleValid;
  const scheduled = resolved.map((track) => {
    const duration = integerOrNull(track.duration_ms);
    const validItem = scheduleValid && duration != null && duration > 0;
    const result = {
      ...track,
      playbackOffset: scheduleValid ? playbackOffset : null,
      scheduleValid: validItem
    };
    if (validItem) playbackOffset += duration;
    else scheduleValid = false;
    return result;
  });
  const byPosition = new Map((queue.tracks || []).map((track, index) => [
    integerOrNull(track?.position) ?? index,
    track
  ]));
  const statements = scheduled.map((track) => db.prepare(`INSERT INTO sh_queue_revision_items(
      revision_id,position,track_id,queue_track_id,stationhead_track_id,isrc,spotify_id,
      deezer_id,duration_ms,playback_offset_ms,schedule_valid,bite_count
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(revision_id,position) DO UPDATE SET
      track_id=excluded.track_id,queue_track_id=excluded.queue_track_id,
      stationhead_track_id=excluded.stationhead_track_id,isrc=excluded.isrc,
      spotify_id=excluded.spotify_id,deezer_id=excluded.deezer_id,
      duration_ms=excluded.duration_ms,playback_offset_ms=excluded.playback_offset_ms,
      schedule_valid=excluded.schedule_valid,bite_count=excluded.bite_count
    WHERE track_id IS NOT excluded.track_id
      OR queue_track_id IS NOT excluded.queue_track_id
      OR stationhead_track_id IS NOT excluded.stationhead_track_id
      OR isrc IS NOT excluded.isrc
      OR spotify_id IS NOT excluded.spotify_id
      OR deezer_id IS NOT excluded.deezer_id
      OR duration_ms IS NOT excluded.duration_ms
      OR playback_offset_ms IS NOT excluded.playback_offset_ms
      OR schedule_valid IS NOT excluded.schedule_valid
      OR bite_count IS NOT excluded.bite_count`).bind(
    state.revisionId,
    track.position,
    track.trackId,
    track.queue_track_id,
    track.stationhead_track_id,
    track.isrc,
    track.spotify_id,
    track.deezer_id,
    track.duration_ms,
    track.playbackOffset,
    track.scheduleValid ? 1 : 0,
    integerOrNull(byPosition.get(track.position)?.bite_count)
  ));
  if (statements.length) await batchRun2(db, statements);
  return {
    ...revisionState,
    cursor: end,
    playback_offset_ms: playbackOffset,
    schedule_valid: scheduleValid,
    complete: end >= state.itemCount,
    chunk_tracks: sourceTracks.length
  };
}
async function markRevisionCoverage(db, revisionId, materializedCount, totalCount) {
  const coverageComplete = materializedCount >= totalCount ? 1 : 0;
  try {
    await db.prepare(`UPDATE sh_queue_revisions SET
        item_count=MAX(item_count,?),
        materialized_item_count=MAX(COALESCE(materialized_item_count,0),?),
        coverage_complete=?,status='complete'
      WHERE id=?`).bind(totalCount, materializedCount, coverageComplete, revisionId).run();
  } catch (error) {
    if (!/no such column/i.test(String(error?.message || ""))) throw error;
    await db.prepare("UPDATE sh_queue_revisions SET item_count=MAX(item_count,?),status='complete' WHERE id=?").bind(totalCount, revisionId).run();
  }
}
async function completeLiveRevisionStage(env, payload, revisionState) {
  const db = env?.MINUTE_DB;
  if (!db) throw new Error("minute revision stage MINUTE_DB binding is missing");
  const state = validateRevisionState(revisionState, payload);
  const materializedCount = state.cursor;
  if (materializedCount < state.itemCount) {
    throw new Error(`queue revision ${state.revisionId} incomplete: ${materializedCount}/${state.itemCount}`);
  }
  await markRevisionCoverage(
    db,
    state.revisionId,
    materializedCount,
    state.totalItemCount
  );
  return {
    revision_id: state.revisionId,
    item_count: state.totalItemCount,
    materialized_item_count: materializedCount,
    coverage_complete: materializedCount >= state.totalItemCount,
    complete: true
  };
}
var DEFAULT_STAGE_THRESHOLD, DEFAULT_CHUNK_TRACKS;
var init_minute_revision_stages = __esm({
  "src/minute-revision-stages.js"() {
    init_minute_queue_revision_lookup();
    init_shared_utils();
    init_minute_queue_revision_insert();
    init_minute_facts_track_descriptor();
    init_minute_facts_store();
    init_minute_facts_track_resolution();
    init_minute_track_resolution_optimized();
    DEFAULT_STAGE_THRESHOLD = 12;
    DEFAULT_CHUNK_TRACKS = 5;
    __name(stageThreshold, "stageThreshold");
    __name(chunkTracks, "chunkTracks");
    __name(shouldStageLiveRevision, "shouldStageLiveRevision");
    __name(findReusableRevision2, "findReusableRevision");
    __name(revisionProgress, "revisionProgress");
    __name(prepareLiveRevisionStage, "prepareLiveRevisionStage");
    __name(validateRevisionState, "validateRevisionState");
    __name(writeLiveRevisionChunk, "writeLiveRevisionChunk");
    __name(markRevisionCoverage, "markRevisionCoverage");
    __name(completeLiveRevisionStage, "completeLiveRevisionStage");
  }
});

// src/minute-derive-queue.js
var minute_derive_queue_exports = {};
__export(minute_derive_queue_exports, {
  MINUTE_DERIVE_MESSAGE_TYPE: () => MINUTE_DERIVE_MESSAGE_TYPE,
  MINUTE_DERIVE_MESSAGE_VERSION: () => MINUTE_DERIVE_MESSAGE_VERSION,
  MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_TYPE: () => MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_TYPE,
  MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_VERSION: () => MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_VERSION,
  claimMinuteDeriveJob: () => claimMinuteDeriveJob,
  enqueueDirectLiveMinuteDerive: () => enqueueDirectLiveMinuteDerive,
  enqueueMinuteDeriveTrigger: () => enqueueMinuteDeriveTrigger,
  minuteDeriveTrigger: () => minuteDeriveTrigger,
  minuteDirectLiveDeriveMessage: () => minuteDirectLiveDeriveMessage,
  parseDirectLiveMinuteDeriveMessage: () => parseDirectLiveMinuteDeriveMessage,
  parseMinuteDeriveTrigger: () => parseMinuteDeriveTrigger,
  pendingMinuteDeriveTriggers: () => pendingMinuteDeriveTriggers,
  processMinuteDeriveCompleteStage: () => processMinuteDeriveCompleteStage,
  processMinuteDeriveMessage: () => processMinuteDeriveMessage,
  processMinuteDeriveRevisionChunkStage: () => processMinuteDeriveRevisionChunkStage,
  processMinuteDeriveRevisionCompleteStage: () => processMinuteDeriveRevisionCompleteStage,
  processMinuteDeriveTrigger: () => processMinuteDeriveTrigger,
  processMinuteDeriveWriteStage: () => processMinuteDeriveWriteStage
});
async function claimMinuteDeriveJob(env, trigger, options = {}) {
  if (!env?.MINUTE_DB) throw new Error("minute derive MINUTE_DB binding is missing");
  const parsed = options.parsedTrigger || parseMinuteDeriveTrigger(trigger);
  const now = integer(options.now) ?? Date.now();
  const leaseMs = positiveInteger(options.leaseMs, 6e4, 10 * 6e4);
  const result = await env.MINUTE_DB.prepare(`UPDATE sh_minute_fact_jobs SET
      status='processing',attempts=attempts+1,lease_until=?,updated_at=?
    WHERE channel_id=? AND minute_at=? AND (
      (status='pending' AND next_attempt_at<=?)
      OR (status='processing' AND COALESCE(lease_until,0)<?)
    )
    RETURNING *`).bind(now + leaseMs, now, parsed.channel_id, parsed.minute_at, now, now).all();
  return result.results?.[0] || null;
}
function parseJobPayload(job) {
  let payload;
  try {
    payload = JSON.parse(String(job?.payload_json || ""));
  } catch (error) {
    throw new Error(`invalid minute fact job payload: ${error?.message || error}`);
  }
  if (Number(payload?.payload_version || job?.payload_version || 0) !== 1) {
    throw new Error(`unsupported minute fact payload version: ${payload?.payload_version || job?.payload_version}`);
  }
  return payload;
}
function validateStagePayload(payload, payloadVersion = null) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("invalid minute derive stage payload");
  }
  if (Number(payload.payload_version || payloadVersion || 0) !== 1) {
    throw new Error(`unsupported minute fact payload version: ${payload.payload_version || payloadVersion}`);
  }
  return payload;
}
function retryDelayMs(attempts) {
  const exponent = Math.max(0, Math.min(6, positiveInteger(attempts, 1) - 1));
  return Math.min(60 * 6e4, 6e4 * 2 ** exponent);
}
function withDeriveTimeout(env, timeoutMs) {
  const active = Object.create(env || null);
  Object.defineProperty(active, "MINUTE_FACT_TIMEOUT_MS", {
    value: timeoutMs,
    enumerable: true,
    configurable: true
  });
  return active;
}
async function defaultWrite(env, payload) {
  if (payload?.rebuild) {
    const { saveReconstructedMinuteFactWithinBudget: saveReconstructedMinuteFactWithinBudget2 } = await Promise.resolve().then(() => (init_minute_facts_rebuild_store(), minute_facts_rebuild_store_exports));
    return saveReconstructedMinuteFactWithinBudget2(env, payload);
  }
  const { saveOptimizedMinuteFactWithinBudget: saveOptimizedMinuteFactWithinBudget2 } = await Promise.resolve().then(() => (init_minute_facts_fast_store(), minute_facts_fast_store_exports));
  return saveOptimizedMinuteFactWithinBudget2(env, payload);
}
async function attachOptionalStats(summary, env, stats) {
  if (!stats) return summary;
  try {
    Object.assign(summary, await stats(env));
  } catch {
  }
  return summary;
}
function compactJob2(job) {
  return {
    id: integer(job?.id),
    channel_id: integer(job?.channel_id),
    minute_at: integer(job?.minute_at),
    payload_version: integer(job?.payload_version) ?? 1,
    job_kind: String(job?.job_kind || "live"),
    attempts: positiveInteger(job?.attempts, 1, 1e3)
  };
}
function parseStage(body, expectedStage) {
  if (body?.message_type !== MINUTE_DERIVE_STAGE_TYPE || integer(body?.message_version) !== MINUTE_DERIVE_STAGE_VERSION || String(body?.stage || "") !== expectedStage) {
    const error = new Error(`invalid minute derive ${expectedStage} stage`);
    error.code = "MINUTE_DERIVE_INVALID_TRIGGER";
    throw error;
  }
  const job = compactJob2(body.job);
  if (job.id == null || job.channel_id == null || job.minute_at == null) {
    const error = new Error("invalid minute derive stage job");
    error.code = "MINUTE_DERIVE_INVALID_TRIGGER";
    throw error;
  }
  return {
    job,
    payload: body.payload == null ? null : validateStagePayload(body.payload, job.payload_version),
    revision: body.revision || null,
    startedAt: integer(body.started_at) ?? Date.now()
  };
}
async function enqueueStage(env, body, dependencies = {}) {
  const send = dependencies.sendStage || ((message) => env.MINUTE_DERIVE_QUEUE.send(message, { contentType: "json" }));
  if (!dependencies.sendStage && !env?.MINUTE_DERIVE_QUEUE?.send) {
    throw new Error("MINUTE_DERIVE_QUEUE binding is missing");
  }
  await send({
    message_type: MINUTE_DERIVE_STAGE_TYPE,
    message_version: MINUTE_DERIVE_STAGE_VERSION,
    ...body
  });
}
async function renewJobLease(env, job, dependencies = {}) {
  if (dependencies.renewLease) return dependencies.renewLease(env, job);
  if (!env?.MINUTE_DB) return;
  const now = (dependencies.now || Date.now)();
  const leaseMs = positiveInteger(env.DERIVE_LEASE_MS, 6e4, 10 * 6e4);
  await env.MINUTE_DB.prepare(`UPDATE sh_minute_fact_jobs
    SET lease_until=?,updated_at=? WHERE id=? AND status='processing'`).bind(now + leaseMs, now, job.id).run();
}
async function failureSummary(env, job, error, startedAt, dependencies = {}, retryMessage = true) {
  const nowFn = dependencies.now || Date.now;
  const maxAttempts = positiveInteger(env.DERIVE_MAX_ATTEMPTS, 8, 100);
  const delayMs = retryDelayMs(job.attempts);
  const fail = dependencies.fail || failMinuteFactJob;
  const result = await fail(env, job, error, {
    now: nowFn(),
    maxAttempts,
    retryDelayMs: delayMs
  });
  return attachOptionalStats({
    event: "minute_fact_derive_job",
    processed: 0,
    failed: 1,
    dead: result?.terminal ? 1 : 0,
    terminal: Boolean(result?.terminal),
    retry_delay_ms: delayMs,
    retry_message: retryMessage,
    job_id: Number(job.id),
    job_kind: job.job_kind || "live",
    attempts: Number(job.attempts || 0),
    error: sanitizeFailureDetail(error?.message || error),
    duration_ms: Math.max(0, nowFn() - startedAt)
  }, env, dependencies.stats || null);
}
async function executeInline(env, job, payload, startedAt, dependencies = {}) {
  const nowFn = dependencies.now || Date.now;
  const timeoutMs = positiveInteger(env.DERIVE_JOB_TIMEOUT_MS, 18e3, 2e4);
  const complete = dependencies.complete || completeMinuteFactJob;
  try {
    const write = dependencies.write || payload?.rebuild && dependencies.rebuildWrite || !payload?.rebuild && dependencies.liveWrite || defaultWrite;
    await write(withDeriveTimeout(env, timeoutMs), payload);
    await complete(env, job.id, nowFn());
    return attachOptionalStats({
      event: "minute_fact_derive_job",
      processed: 1,
      failed: 0,
      processed_live: payload.rebuild ? 0 : 1,
      processed_rebuild: payload.rebuild ? 1 : 0,
      job_id: Number(job.id),
      duration_ms: Math.max(0, nowFn() - startedAt)
    }, env, dependencies.stats || null);
  } catch (error) {
    return failureSummary(env, job, error, startedAt, dependencies, true);
  }
}
async function processMinuteDeriveTrigger(env, body, dependencies = {}) {
  const trigger = parseMinuteDeriveTrigger(body);
  const nowFn = dependencies.now || Date.now;
  const startedAt = nowFn();
  const leaseMs = positiveInteger(env.DERIVE_LEASE_MS, 6e4, 10 * 6e4);
  const claim = dependencies.claim || claimMinuteDeriveJob;
  const job = await claim(env, trigger, { now: nowFn(), leaseMs, parsedTrigger: trigger });
  if (!job) {
    return { event: "minute_fact_derive_job", processed: 0, failed: 0, skipped: true, reason: "not-pending" };
  }
  let payload;
  try {
    payload = parseJobPayload(job);
  } catch (error) {
    return failureSummary(env, job, error, startedAt, dependencies, true);
  }
  if (env?.MINUTE_DERIVE_QUEUE?.send && dependencies.inline !== true) {
    try {
      await enqueueStage(env, {
        stage: "write",
        job: compactJob2(job),
        payload,
        started_at: startedAt
      }, dependencies);
    } catch (error) {
      const release = dependencies.release || releaseMinuteFactJobs;
      await release(env, [job.id], { now: nowFn() }).catch(() => {
      });
      throw error;
    }
    return {
      event: "minute_fact_derive_claimed",
      processed: 0,
      failed: 0,
      pending: true,
      job_id: Number(job.id),
      job_kind: job.job_kind || "live"
    };
  }
  return executeInline(env, job, payload, startedAt, dependencies);
}
async function processMinuteDeriveWriteStage(env, body, dependencies = {}) {
  const { job, payload, startedAt } = parseStage(body, "write");
  if (!payload) throw new Error("minute derive write payload is missing");
  const timeoutMs = positiveInteger(env.DERIVE_JOB_TIMEOUT_MS, 18e3, 2e4);
  const customWrite = dependencies.write || payload?.rebuild && dependencies.rebuildWrite || !payload?.rebuild && dependencies.liveWrite;
  try {
    if (!customWrite && dependencies.stageRevision !== false && !payload.rebuild) {
      const revisionStages = await Promise.resolve().then(() => (init_minute_revision_stages(), minute_revision_stages_exports));
      if (revisionStages.shouldStageLiveRevision(env, payload)) {
        const revision = await revisionStages.prepareLiveRevisionStage(env, payload);
        if (revision.staged) {
          await renewJobLease(env, job, dependencies);
          await enqueueStage(env, {
            stage: "revision-chunk",
            job,
            payload,
            revision,
            started_at: startedAt
          }, dependencies);
          return {
            event: "minute_fact_derive_revision_prepared",
            processed: 0,
            failed: 0,
            pending: true,
            job_id: Number(job.id),
            revision_id: Number(revision.revision_id),
            item_count: Number(revision.item_count)
          };
        }
      }
    }
    await (customWrite || defaultWrite)(withDeriveTimeout(env, timeoutMs), payload);
  } catch (error) {
    return failureSummary(env, job, error, startedAt, dependencies, false);
  }
  await enqueueStage(env, {
    stage: "complete",
    job,
    started_at: startedAt
  }, dependencies);
  return {
    event: "minute_fact_derive_write",
    processed: 0,
    failed: 0,
    pending: true,
    processed_live: payload.rebuild ? 0 : 1,
    processed_rebuild: payload.rebuild ? 1 : 0,
    job_id: Number(job.id)
  };
}
async function processMinuteDeriveRevisionChunkStage(env, body, dependencies = {}) {
  const { job, payload, revision, startedAt } = parseStage(body, "revision-chunk");
  if (!payload || !revision) throw new Error("minute derive revision chunk payload is missing");
  try {
    const writeChunk = dependencies.writeRevisionChunk || (await Promise.resolve().then(() => (init_minute_revision_stages(), minute_revision_stages_exports))).writeLiveRevisionChunk;
    const next = await writeChunk(env, payload, revision);
    await renewJobLease(env, job, dependencies);
    await enqueueStage(env, {
      stage: next.complete ? "revision-complete" : "revision-chunk",
      job,
      payload,
      revision: next,
      started_at: startedAt
    }, dependencies);
    return {
      event: "minute_fact_derive_revision_chunk",
      processed: 0,
      failed: 0,
      pending: true,
      job_id: Number(job.id),
      revision_id: Number(next.revision_id),
      cursor: Number(next.cursor),
      item_count: Number(next.item_count),
      chunk_tracks: Number(next.chunk_tracks || 0)
    };
  } catch (error) {
    return failureSummary(env, job, error, startedAt, dependencies, false);
  }
}
async function processMinuteDeriveRevisionCompleteStage(env, body, dependencies = {}) {
  const { job, payload, revision, startedAt } = parseStage(body, "revision-complete");
  if (!payload || !revision) throw new Error("minute derive revision completion payload is missing");
  try {
    const completeRevision = dependencies.completeRevision || (await Promise.resolve().then(() => (init_minute_revision_stages(), minute_revision_stages_exports))).completeLiveRevisionStage;
    const completed = await completeRevision(env, payload, revision);
    await renewJobLease(env, job, dependencies);
    await enqueueStage(env, {
      stage: "write",
      job,
      payload,
      started_at: startedAt
    }, dependencies);
    return {
      event: "minute_fact_derive_revision_completed",
      processed: 0,
      failed: 0,
      pending: true,
      job_id: Number(job.id),
      revision_id: Number(completed.revision_id),
      item_count: Number(completed.item_count)
    };
  } catch (error) {
    return failureSummary(env, job, error, startedAt, dependencies, false);
  }
}
async function processMinuteDeriveCompleteStage(env, body, dependencies = {}) {
  const { job, startedAt } = parseStage(body, "complete");
  const nowFn = dependencies.now || Date.now;
  const complete = dependencies.complete || completeMinuteFactJob;
  await complete(env, job.id, nowFn());
  return attachOptionalStats({
    event: "minute_fact_derive_job",
    processed: 1,
    failed: 0,
    processed_live: job.job_kind === "rebuild" ? 0 : 1,
    processed_rebuild: job.job_kind === "rebuild" ? 1 : 0,
    job_id: Number(job.id),
    duration_ms: Math.max(0, nowFn() - startedAt)
  }, env, dependencies.stats || null);
}
function processMinuteDeriveMessage(env, body, dependencies = {}) {
  if (body?.message_type === MINUTE_DERIVE_STAGE_TYPE) {
    if (body.stage === "write") return processMinuteDeriveWriteStage(env, body, dependencies);
    if (body.stage === "revision-chunk") return processMinuteDeriveRevisionChunkStage(env, body, dependencies);
    if (body.stage === "revision-complete") return processMinuteDeriveRevisionCompleteStage(env, body, dependencies);
    if (body.stage === "complete") return processMinuteDeriveCompleteStage(env, body, dependencies);
    const error = new Error(`invalid minute derive stage: ${body?.stage || "missing"}`);
    error.code = "MINUTE_DERIVE_INVALID_TRIGGER";
    throw error;
  }
  return processMinuteDeriveTrigger(env, body, dependencies);
}
var MINUTE_DERIVE_STAGE_TYPE, MINUTE_DERIVE_STAGE_VERSION;
var init_minute_derive_queue = __esm({
  "src/minute-derive-queue.js"() {
    init_collector_failure();
    init_minute_facts_inbox();
    init_minute_derive_trigger();
    init_shared_utils();
    init_minute_derive_trigger();
    MINUTE_DERIVE_STAGE_TYPE = "minute-fact-derive-stage";
    MINUTE_DERIVE_STAGE_VERSION = 1;
    __name(claimMinuteDeriveJob, "claimMinuteDeriveJob");
    __name(parseJobPayload, "parseJobPayload");
    __name(validateStagePayload, "validateStagePayload");
    __name(retryDelayMs, "retryDelayMs");
    __name(withDeriveTimeout, "withDeriveTimeout");
    __name(defaultWrite, "defaultWrite");
    __name(attachOptionalStats, "attachOptionalStats");
    __name(compactJob2, "compactJob");
    __name(parseStage, "parseStage");
    __name(enqueueStage, "enqueueStage");
    __name(renewJobLease, "renewJobLease");
    __name(failureSummary, "failureSummary");
    __name(executeInline, "executeInline");
    __name(processMinuteDeriveTrigger, "processMinuteDeriveTrigger");
    __name(processMinuteDeriveWriteStage, "processMinuteDeriveWriteStage");
    __name(processMinuteDeriveRevisionChunkStage, "processMinuteDeriveRevisionChunkStage");
    __name(processMinuteDeriveRevisionCompleteStage, "processMinuteDeriveRevisionCompleteStage");
    __name(processMinuteDeriveCompleteStage, "processMinuteDeriveCompleteStage");
    __name(processMinuteDeriveMessage, "processMinuteDeriveMessage");
  }
});

// src/minute-sparse-track-resolution.js
function lookupStatement(db, descriptor) {
  const aliases = Array.isArray(descriptor.aliases) ? descriptor.aliases : [];
  const bindings = [];
  const ctes = [];
  if (aliases.length) {
    const rows = aliases.map((_alias, index) => {
      bindings.push(index, aliases[index].type, aliases[index].value);
      return "(?,?,?)";
    });
    ctes.push(`wanted(ord,alias_type,alias_value) AS (VALUES ${rows.join(",")})`);
  }
  const candidates = [];
  if (aliases.length) {
    candidates.push(`SELECT w.ord AS priority,a.track_id AS id
      FROM wanted w JOIN sh_track_aliases a
        ON a.alias_type=w.alias_type AND a.alias_value=w.alias_value`);
  }
  let directPriority = 100;
  const directCandidate = /* @__PURE__ */ __name((column, value) => {
    if (value == null || value === "") return;
    candidates.push(`SELECT ${directPriority} AS priority,id FROM sh_tracks WHERE ${column}=?`);
    bindings.push(value);
    directPriority += 1;
  }, "directCandidate");
  directCandidate("isrc", descriptor.isrc);
  directCandidate("spotify_id", descriptor.spotify_id);
  directCandidate("stationhead_track_id", descriptor.stationhead_track_id);
  directCandidate("canonical_key", descriptor.canonicalKey);
  if (!candidates.length) return null;
  const withClause = ctes.length ? `WITH ${ctes.join(",")},` : "WITH";
  return db.prepare(`${withClause} candidates AS (
      ${candidates.join("\n      UNION ALL\n      ")}
    ) SELECT id FROM candidates ORDER BY priority ASC,id ASC LIMIT 1`).bind(...bindings);
}
async function lookupTrackId(db, descriptor) {
  const statement = lookupStatement(db, descriptor);
  if (!statement) return null;
  const row = await statement.first();
  const id = integerOrNull(row?.id);
  return id == null ? null : id;
}
async function insertMissingTrack(db, descriptor, observedAt) {
  if (!descriptor.canonicalKey) return;
  await db.prepare(`INSERT OR IGNORE INTO sh_tracks(
      canonical_key,isrc,spotify_id,stationhead_track_id,title,artist,first_seen_at,last_seen_at
    ) VALUES(?,?,?,?,?,?,?,?)`).bind(
    descriptor.canonicalKey,
    descriptor.isrc,
    descriptor.spotify_id,
    descriptor.stationhead_track_id,
    descriptor.title,
    descriptor.artist,
    observedAt,
    observedAt
  ).run();
}
async function updateTrackAndAliases(db, descriptor, observedAt) {
  if (descriptor.trackId == null) return;
  const statements = [db.prepare(`UPDATE sh_tracks SET
      isrc=COALESCE(isrc,?),spotify_id=COALESCE(spotify_id,?),
      stationhead_track_id=COALESCE(stationhead_track_id,?),
      title=COALESCE(title,?),artist=COALESCE(artist,?),last_seen_at=MAX(last_seen_at,?)
    WHERE id=?`).bind(
    descriptor.isrc,
    descriptor.spotify_id,
    descriptor.stationhead_track_id,
    descriptor.title,
    descriptor.artist,
    observedAt,
    descriptor.trackId
  )];
  for (const alias of descriptor.aliases || []) {
    statements.push(db.prepare(`INSERT INTO sh_track_aliases(
        alias_type,alias_value,track_id,first_seen_at,last_seen_at
      ) VALUES(?,?,?,?,?) ON CONFLICT(alias_type,alias_value) DO UPDATE SET
        last_seen_at=MAX(sh_track_aliases.last_seen_at,excluded.last_seen_at)`).bind(alias.type, alias.value, descriptor.trackId, observedAt, observedAt));
  }
  await db.batch(statements);
}
async function resolveSparseTracks(db, oldDb, tracks, observedAt, context = {}) {
  if (!Array.isArray(tracks) || tracks.length !== 1) {
    return resolveTracksBulk(db, oldDb, tracks, observedAt, context);
  }
  const identityRows = await loadTitleArtistIdentityRows([db, oldDb], tracks, 1);
  const identifiedTracks = attachTitleArtistIdentity(tracks, identityRows);
  const descriptor = buildTrackDescriptor(
    identifiedTracks[0],
    {},
    integerOrNull(identifiedTracks[0]?.position) ?? 0
  );
  descriptor.trackId = await lookupTrackId(db, descriptor);
  let created = false;
  if (descriptor.trackId == null) {
    await insertMissingTrack(db, descriptor, observedAt);
    descriptor.trackId = await lookupTrackId(db, descriptor);
    created = descriptor.trackId != null;
  }
  if (created) await updateTrackAndAliases(db, descriptor, observedAt);
  return [descriptor];
}
var init_minute_sparse_track_resolution = __esm({
  "src/minute-sparse-track-resolution.js"() {
    init_minute_facts_track_descriptor();
    init_minute_facts_track_resolution();
    init_track_title_artist_identity();
    __name(lookupStatement, "lookupStatement");
    __name(lookupTrackId, "lookupTrackId");
    __name(insertMissingTrack, "insertMissingTrack");
    __name(updateTrackAndAliases, "updateTrackAndAliases");
    __name(resolveSparseTracks, "resolveSparseTracks");
  }
});

// src/minute-revision-materializer.js
var minute_revision_materializer_exports = {};
__export(minute_revision_materializer_exports, {
  preferredQueuePosition: () => preferredQueuePosition,
  prepareSparseLiveRevision: () => prepareSparseLiveRevision,
  shouldMaterializeLiveRevision: () => shouldMaterializeLiveRevision,
  writeSparseLiveRevisionChunk: () => writeSparseLiveRevisionChunk
});
function chunkTracks2(env) {
  return positiveInteger(env?.DERIVE_REVISION_CHUNK_TRACKS, DEFAULT_CHUNK_TRACKS2, 20);
}
function shouldMaterializeLiveRevision(env, payload) {
  return shouldStageLiveRevision(env, payload);
}
function preferredQueuePosition(queue, observedAt) {
  const tracks = Array.isArray(queue?.tracks) ? queue.tracks : [];
  if (!tracks.length) return 0;
  const explicit = integerOrNull(queue?.current_position);
  if (explicit != null) return Math.max(0, Math.min(tracks.length - 1, explicit));
  if (booleanCode(queue?.is_paused) === 1) return 0;
  const startedAt = timestampMs(queue?.start_time);
  if (startedAt == null) return 0;
  const elapsed = Math.max(0, observedAt - startedAt);
  let offset = 0;
  for (let index = 0; index < tracks.length; index += 1) {
    const duration = integerOrNull(tracks[index]?.duration_ms);
    if (duration == null || duration <= 0) return Math.max(0, index - 1);
    if (elapsed < offset + duration) return index;
    offset += duration;
  }
  return tracks.length - 1;
}
async function findReusableRevision3(db, input) {
  return findReusableQueueRevision(db, input, { extended: true });
}
async function findStoredRevision(db, input) {
  return findStoredQueueRevision(db, input);
}
async function revisionProgress2(db, revisionId) {
  return countQueueRevisionItems(db, revisionId);
}
function compactQueueIdentity(queue, totalCount) {
  return {
    station_id: integerOrNull(queue?.station_id),
    queue_id: integerOrNull(queue?.queue_id),
    start_time: timestampMs(queue?.start_time),
    total_track_count: totalCount,
    source_structural_hash: queue?.source_structural_hash ?? null
  };
}
async function prepareSparseLiveRevision(env, payload, options = {}, dependencies = {}) {
  const db = env?.MINUTE_DB;
  if (!db) throw new Error("minute revision materializer MINUTE_DB binding is missing");
  if (!shouldMaterializeLiveRevision(env, payload)) return { staged: false };
  const sourceJobId = integerOrNull(options.sourceJobId);
  if (sourceJobId == null) throw new Error("minute revision source job identity is missing");
  const snapshot = payload.snapshot || {};
  const queue = payload.queue || {};
  const observedAt = integerOrNull(payload.observedAt) ?? Date.now();
  const receivedAt = Date.now();
  const channelId = integerOrNull(snapshot.channel_id);
  if (channelId == null) throw new Error("minute revision channel identity is missing");
  const stationId = integerOrNull(snapshot.station_id ?? queue.station_id);
  const resolveSession = dependencies.resolveLiveSession || resolveLiveSession;
  const sessionId = await resolveSession(db, {
    channelId,
    stationId,
    hostId: null,
    broadcastStartTime: snapshot.broadcast_start_time,
    isBroadcasting: snapshot.is_broadcasting,
    observedAt
  });
  const structure = queueStructurePayload2(queue);
  const visibleCount = structure.tracks.length;
  const totalCount = Math.max(
    visibleCount,
    integerOrNull(queue.total_track_count) ?? visibleCount
  );
  const structuralHash = await queueStructuralHash2(queue, structure);
  const queueStart = timestampMs(queue.start_time);
  const findRevision2 = dependencies.findReusableRevision || findReusableRevision3;
  let revision = await findRevision2(db, {
    channelId,
    sessionId,
    queueStart,
    structuralHash
  });
  if (!revision) {
    const insertRevision = dependencies.insertRevision || (async () => insertPendingQueueRevision(db, {
      sessionId,
      channelId,
      stationId,
      queueId: integerOrNull(queue.queue_id),
      queueStart,
      observedAt,
      receivedAt,
      structuralHash,
      itemCount: totalCount,
      materialization: { sourceJobId, visibleCount }
    }));
    await insertRevision();
    revision = await findRevision2(db, {
      channelId,
      sessionId,
      queueStart,
      structuralHash
    });
    if (!revision) {
      const findStored = dependencies.findStoredRevision || findStoredRevision;
      revision = await findStored(db, { channelId, observedAt, structuralHash });
    }
  }
  const revisionId = Number(revision?.id);
  if (!Number.isFinite(revisionId)) throw new Error("failed to create or resume sparse queue revision");
  const loadProgress = dependencies.revisionProgress || revisionProgress2;
  const materializedCount = await loadProgress(db, revisionId);
  const updateSource = dependencies.updateRevisionSource || (async () => db.prepare(`UPDATE sh_queue_revisions SET
      item_count=MAX(item_count,?),source_job_id=?,
      source_visible_count=MAX(COALESCE(source_visible_count,0),?),
      materialized_item_count=?,coverage_complete=?,
      status=CASE WHEN ?>=? THEN 'complete' ELSE 'pending' END
    WHERE id=?
      AND (item_count IS NOT MAX(item_count,?)
        OR source_job_id IS NOT ?
        OR source_visible_count IS NOT MAX(COALESCE(source_visible_count,0),?)
        OR materialized_item_count IS NOT ?
        OR coverage_complete IS NOT ?
        OR status IS NOT CASE WHEN ?>=? THEN 'complete' ELSE 'pending' END)`).bind(
    totalCount,
    sourceJobId,
    visibleCount,
    materializedCount,
    materializedCount >= totalCount ? 1 : 0,
    materializedCount,
    visibleCount,
    revisionId,
    totalCount,
    sourceJobId,
    visibleCount,
    materializedCount,
    materializedCount >= totalCount ? 1 : 0,
    materializedCount,
    visibleCount
  ).run());
  await updateSource();
  return {
    staged: materializedCount < visibleCount,
    sparse: true,
    revision_id: revisionId,
    source_job_id: sourceJobId,
    visible_item_count: visibleCount,
    total_item_count: totalCount,
    materialized_item_count: materializedCount,
    preferred_position: preferredQueuePosition(queue, observedAt),
    enrichment: {
      channel_id: channelId,
      minute_at: Math.floor(observedAt / 6e4) * 6e4,
      observed_at: observedAt,
      station_id: stationId,
      provisional_session_id: sessionId,
      queue_start_time: queueStart,
      is_paused: booleanCode(queue?.is_paused) === 1,
      host_account_id: snapshot.host_account_id ?? null,
      host_handle: snapshot.host_handle ?? null,
      broadcast_start_time: snapshot.broadcast_start_time ?? null,
      is_broadcasting: snapshot.is_broadcasting ?? null
    },
    queue_identity: compactQueueIdentity(queue, totalCount)
  };
}
async function loadSourceTracks(db, state, limit) {
  const preferred = Math.max(0, integerOrNull(state.preferred_position) ?? 0);
  const result = await db.prepare(SOURCE_TRACKS_SQL).bind(
    state.source_job_id,
    state.revision_id,
    preferred,
    preferred + 1,
    preferred + 2,
    limit
  ).all();
  return result.results || [];
}
function validateState(value) {
  const revisionId = integerOrNull(value?.revision_id);
  const sourceJobId = integerOrNull(value?.source_job_id);
  const visibleItemCount = integerOrNull(value?.visible_item_count);
  const totalItemCount = integerOrNull(value?.total_item_count);
  if (revisionId == null || sourceJobId == null || visibleItemCount == null || totalItemCount == null) {
    throw new Error("invalid sparse queue revision state");
  }
  return {
    ...value,
    revision_id: revisionId,
    source_job_id: sourceJobId,
    visible_item_count: visibleItemCount,
    total_item_count: Math.max(visibleItemCount, totalItemCount),
    preferred_position: Math.max(0, integerOrNull(value.preferred_position) ?? 0)
  };
}
async function writeSparseLiveRevisionChunk(env, revisionState, dependencies = {}) {
  const db = env?.MINUTE_DB;
  if (!db) throw new Error("minute revision materializer MINUTE_DB binding is missing");
  const state = validateState(revisionState);
  const load = dependencies.loadSourceTracks || loadSourceTracks;
  const sourceTracks = await load(db, state, chunkTracks2(env));
  const observedAt = integerOrNull(state?.enrichment?.observed_at) ?? Date.now();
  const context = {
    channelId: integerOrNull(state?.enrichment?.channel_id),
    minuteAt: integerOrNull(state?.enrichment?.minute_at),
    queueTracks: state.visible_item_count,
    revisionId: state.revision_id
  };
  const resolve = dependencies.resolveTracksBulk || resolveSparseTracks;
  const resolved = sourceTracks.length ? await resolve(db, env?.DB, sourceTracks, observedAt, context) : [];
  const byPosition = new Map(sourceTracks.map((track) => [integerOrNull(track.position), track]));
  const statements = resolved.map((track) => {
    const source = byPosition.get(integerOrNull(track.position)) || {};
    return queueRevisionItemStatement(db, state.revision_id, {
      ...track,
      playbackOffset: integerOrNull(source.playback_offset_ms),
      scheduleValid: Number(source.schedule_valid || 0) === 1
    }, integerOrNull(source.bite_count), { updateBite: true });
  });
  if (statements.length) await batchRun2(db, statements);
  const countResult = dependencies.materializedCount ? await dependencies.materializedCount(db, state.revision_id) : await countQueueRevisionItems(db, state.revision_id);
  const materializedCount = Number(countResult?.item_count ?? countResult ?? 0);
  if (!sourceTracks.length && materializedCount < state.visible_item_count) {
    throw new Error(`queue revision ${state.revision_id} source payload is unavailable or incomplete`);
  }
  const visibleComplete = materializedCount >= state.visible_item_count;
  const coverageComplete = materializedCount >= state.total_item_count;
  const now = Date.now();
  const updateCoverage = dependencies.updateCoverage || (async () => db.prepare(`UPDATE sh_queue_revisions SET
      materialized_item_count=?,coverage_complete=?,last_materialized_at=?,
      status=CASE WHEN ?>=COALESCE(source_visible_count,?) THEN 'complete' ELSE 'pending' END
    WHERE id=?
      AND (materialized_item_count IS NOT ?
        OR coverage_complete IS NOT ?
        OR status IS NOT CASE WHEN ?>=COALESCE(source_visible_count,?) THEN 'complete' ELSE 'pending' END)`).bind(
    materializedCount,
    coverageComplete ? 1 : 0,
    now,
    materializedCount,
    state.visible_item_count,
    state.revision_id,
    materializedCount,
    coverageComplete ? 1 : 0,
    materializedCount,
    state.visible_item_count
  ).run());
  await updateCoverage();
  const selectedPositions = new Set(sourceTracks.map((track) => integerOrNull(track.position)));
  return {
    ...state,
    complete: visibleComplete,
    coverage_complete: coverageComplete,
    materialized_item_count: materializedCount,
    chunk_tracks: sourceTracks.length,
    preferred_resolved: selectedPositions.has(state.preferred_position),
    source_tracks: sourceTracks
  };
}
var DEFAULT_CHUNK_TRACKS2, SOURCE_TRACKS_SQL;
var init_minute_revision_materializer = __esm({
  "src/minute-revision-materializer.js"() {
    init_minute_facts_normalize();
    init_shared_utils();
    init_minute_queue_revision_progress();
    init_minute_queue_revision_lookup();
    init_minute_queue_revision_insert();
    init_minute_facts_track_descriptor();
    init_minute_facts_store();
    init_minute_facts_track_resolution();
    init_minute_sparse_track_resolution();
    init_minute_revision_stages();
    DEFAULT_CHUNK_TRACKS2 = 1;
    __name(chunkTracks2, "chunkTracks");
    __name(shouldMaterializeLiveRevision, "shouldMaterializeLiveRevision");
    __name(preferredQueuePosition, "preferredQueuePosition");
    __name(findReusableRevision3, "findReusableRevision");
    __name(findStoredRevision, "findStoredRevision");
    __name(revisionProgress2, "revisionProgress");
    __name(compactQueueIdentity, "compactQueueIdentity");
    __name(prepareSparseLiveRevision, "prepareSparseLiveRevision");
    SOURCE_TRACKS_SQL = `WITH raw AS (
    SELECT
      COALESCE(CAST(json_extract(track.value,'$.position') AS INTEGER),CAST(track.key AS INTEGER)) AS position,
      CAST(json_extract(track.value,'$.queue_track_id') AS INTEGER) AS queue_track_id,
      CAST(json_extract(track.value,'$.stationhead_track_id') AS INTEGER) AS stationhead_track_id,
      json_extract(track.value,'$.spotify_id') AS spotify_id,
      json_extract(track.value,'$.deezer_id') AS deezer_id,
      json_extract(track.value,'$.isrc') AS isrc,
      json_extract(track.value,'$.title') AS title,
      json_extract(track.value,'$.artist') AS artist,
      CAST(json_extract(track.value,'$.duration_ms') AS INTEGER) AS duration_ms,
      CAST(json_extract(track.value,'$.bite_count') AS INTEGER) AS bite_count
    FROM sh_minute_fact_jobs job,json_each(job.payload_json,'$.queue.tracks') track
    WHERE job.id=?
  ), scheduled AS (
    SELECT raw.*,
      COALESCE(SUM(CASE WHEN duration_ms>0 THEN duration_ms ELSE 0 END)
        OVER (ORDER BY position ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) AS playback_offset_ms,
      MIN(CASE WHEN duration_ms>0 THEN 1 ELSE 0 END)
        OVER (ORDER BY position ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS schedule_valid
    FROM raw
  )
  SELECT scheduled.* FROM scheduled
  LEFT JOIN sh_queue_revision_items item
    ON item.revision_id=? AND item.position=scheduled.position
  WHERE item.position IS NULL
  ORDER BY CASE scheduled.position
    WHEN ? THEN 0 WHEN ? THEN 1 WHEN ? THEN 2 ELSE 3 END,
    scheduled.position
  LIMIT ?`;
    __name(loadSourceTracks, "loadSourceTracks");
    __name(validateState, "validateState");
    __name(writeSparseLiveRevisionChunk, "writeSparseLiveRevisionChunk");
  }
});

// src/minute-live-write-budget-entry.js
var minute_live_write_budget_entry_exports = {};
__export(minute_live_write_budget_entry_exports, {
  BUDGET_LIVE_WRITE_STAGE: () => BUDGET_LIVE_WRITE_STAGE,
  loadDurableLivePayload: () => loadDurableLivePayload,
  processBudgetedLiveWriteBatch: () => processBudgetedLiveWriteBatch,
  processBudgetedLiveWriteMessage: () => processBudgetedLiveWriteMessage
});
function invalidMessage3(message) {
  return Object.assign(new Error(message), { code: "MINUTE_DERIVE_INVALID_TRIGGER" });
}
function activeQueueEnvironment(env) {
  const liveQueue = env?.MINUTE_LIVE_DERIVE_QUEUE;
  if (!liveQueue || env?.MINUTE_DERIVE_QUEUE === liveQueue) return env;
  const active = Object.create(env || null);
  Object.defineProperty(active, "MINUTE_DERIVE_QUEUE", {
    value: liveQueue,
    enumerable: false,
    configurable: true
  });
  return active;
}
function validStageBody(body, stage) {
  const jobId = integer(body?.job?.id);
  return body?.message_type === "minute-fact-derive-stage" && Number(body?.message_version) === 1 && body?.stage === stage && jobId != null && jobId > 0 && String(body?.job?.job_kind || "live") !== "rebuild" && body?.payload?.rebuild !== true;
}
function validatePayload(payload, payloadVersion = null) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw invalidMessage3("invalid durable minute fact payload");
  }
  const version = Number(payload.payload_version ?? payloadVersion ?? 1);
  if (version !== 1) {
    throw invalidMessage3(`unsupported minute fact payload version: ${version}`);
  }
  return payload;
}
async function loadDurableLivePayload(env, body, dependencies = {}) {
  if (body?.payload != null) return validatePayload(body.payload, body?.job?.payload_version);
  if (dependencies.loadPayload) {
    return validatePayload(await dependencies.loadPayload(env, body), body?.job?.payload_version);
  }
  const jobId = integer(body?.job?.id);
  const db = env?.MINUTE_DB;
  if (jobId == null || jobId <= 0 || !db?.prepare) {
    throw invalidMessage3("durable minute fact job identity is missing");
  }
  const row = await db.prepare(`SELECT payload_json,payload_version
    FROM sh_minute_fact_jobs WHERE id=? LIMIT 1`).bind(jobId).first();
  if (!row) throw new Error(`minute fact job ${jobId} source payload is missing`);
  let payload;
  try {
    payload = JSON.parse(String(row.payload_json || ""));
  } catch (error) {
    throw invalidMessage3(`invalid minute fact job payload: ${error?.message || error}`);
  }
  return validatePayload(payload, row.payload_version ?? body?.job?.payload_version);
}
function compactStageBody(env, body) {
  if (body?.durable_payload !== true && !env?.MINUTE_DB?.prepare) return { ...body };
  const { payload: _payload, ...compact2 } = body || {};
  return { ...compact2, durable_payload: true };
}
async function sendStage3(env, body, dependencies = {}) {
  if (dependencies.sendStage) return dependencies.sendStage(body);
  const queue = env?.MINUTE_LIVE_DERIVE_QUEUE || env?.MINUTE_DERIVE_QUEUE;
  if (!queue?.send) throw new Error("minute live derive Queue binding is missing");
  return queue.send(body, JSON_QUEUE_SEND_OPTIONS);
}
async function commitLiveWrite(env, body, dependencies = {}) {
  const activeEnv = activeQueueEnvironment(env);
  const payload = await loadDurableLivePayload(activeEnv, body, dependencies);
  const [
    { withMinuteD1WriteThrottling: withMinuteD1WriteThrottling2 },
    deriveQueue,
    fastStore
  ] = await Promise.all([
    dependencies.writeThrottle || Promise.resolve().then(() => (init_minute_d1_write_throttle(), minute_d1_write_throttle_exports)),
    dependencies.deriveQueue || Promise.resolve().then(() => (init_minute_derive_queue(), minute_derive_queue_exports)),
    dependencies.fastStore || Promise.resolve().then(() => (init_minute_facts_fast_store(), minute_facts_fast_store_exports))
  ]);
  const budgetEnv = withMinuteD1WriteThrottling2(activeEnv);
  const preparedRevision2 = body.prepared_revision || null;
  const result = await deriveQueue.processMinuteDeriveWriteStage(
    budgetEnv,
    { ...body, stage: "write", payload },
    {
      stageRevision: false,
      fail: dependencies.fail || failBudgetedLiveDeriveJob,
      async write(active, value) {
        return fastStore.saveOptimizedMinuteFactWithinBudget(active, {
          ...value,
          ...preparedRevision2 ? { prepared_revision: preparedRevision2 } : {}
        });
      }
    }
  );
  if (preparedRevision2?.staged) {
    await sendStage3(budgetEnv, {
      message_type: "minute-fact-derive-stage",
      message_version: 1,
      stage: "revision-materialize",
      job: body.job,
      revision: preparedRevision2,
      started_at: body.started_at
    }, dependencies);
  }
  return result;
}
async function prepareLiveWrite(env, body, dependencies = {}) {
  const payload = await loadDurableLivePayload(env, body, dependencies);
  const materializer = dependencies.materializer || await Promise.resolve().then(() => (init_minute_revision_materializer(), minute_revision_materializer_exports));
  if (!materializer.shouldMaterializeLiveRevision(env, payload)) {
    return commitLiveWrite(env, {
      ...body,
      stage: BUDGET_LIVE_WRITE_STAGE,
      payload
    }, dependencies);
  }
  const revision = await materializer.prepareSparseLiveRevision(
    env,
    payload,
    { sourceJobId: body?.job?.id },
    dependencies.materializerDependencies || {}
  );
  await sendStage3(env, {
    ...compactStageBody(env, body),
    stage: BUDGET_LIVE_WRITE_STAGE,
    prepared_revision: revision
  }, dependencies);
  return { prepared: true, revision_id: Number(revision?.revision_id || 0) || null };
}
async function processBudgetedLiveWriteMessage(env, body, dependencies = {}) {
  const activeEnv = activeQueueEnvironment(env);
  if (validStageBody(body, "write")) return prepareLiveWrite(activeEnv, body, dependencies);
  if (validStageBody(body, BUDGET_LIVE_WRITE_STAGE)) {
    return commitLiveWrite(activeEnv, body, dependencies);
  }
  throw invalidMessage3("unsupported budgeted live write message");
}
async function processBudgetedLiveWriteBatch(batch, env, dependencies = {}) {
  for (const message of batch?.messages || []) {
    try {
      await processBudgetedLiveWriteMessage(env, message.body, dependencies);
      message.ack();
    } catch (error) {
      console.error(JSON.stringify({
        event: "minute_live_write_budget_failed",
        stage: String(message?.body?.stage || ""),
        error: String(error?.message || error).slice(0, 800)
      }));
      if (error?.code === "MINUTE_DERIVE_INVALID_TRIGGER") message.ack();
      else message.retry(RETRY_60_SECONDS4);
    }
  }
}
var RETRY_60_SECONDS4, BUDGET_LIVE_WRITE_STAGE;
var init_minute_live_write_budget_entry = __esm({
  "src/minute-live-write-budget-entry.js"() {
    init_minute_live_trigger_lease();
    init_shared_utils();
    RETRY_60_SECONDS4 = Object.freeze({ delaySeconds: 60 });
    BUDGET_LIVE_WRITE_STAGE = "budget-live-write";
    __name(invalidMessage3, "invalidMessage");
    __name(activeQueueEnvironment, "activeQueueEnvironment");
    __name(validStageBody, "validStageBody");
    __name(validatePayload, "validatePayload");
    __name(loadDurableLivePayload, "loadDurableLivePayload");
    __name(compactStageBody, "compactStageBody");
    __name(sendStage3, "sendStage");
    __name(commitLiveWrite, "commitLiveWrite");
    __name(prepareLiveWrite, "prepareLiveWrite");
    __name(processBudgetedLiveWriteMessage, "processBudgetedLiveWriteMessage");
    __name(processBudgetedLiveWriteBatch, "processBudgetedLiveWriteBatch");
  }
});

// src/minute-facts-source.js
async function loadMinuteCommentFacts() {
  return { commentCount: null, commentTotal: null };
}
var init_minute_facts_source = __esm({
  "src/minute-facts-source.js"() {
    __name(loadMinuteCommentFacts, "loadMinuteCommentFacts");
  }
});

// src/minute-facts-queue.js
var minute_facts_queue_exports = {};
__export(minute_facts_queue_exports, {
  MINUTE_FACT_POINTER_MAX_MESSAGE_BYTES: () => MINUTE_FACT_POINTER_MAX_MESSAGE_BYTES,
  MINUTE_FACT_POINTER_MESSAGE_TYPE: () => MINUTE_FACT_POINTER_MESSAGE_TYPE,
  MINUTE_FACT_POINTER_MESSAGE_VERSION: () => MINUTE_FACT_POINTER_MESSAGE_VERSION,
  MINUTE_FACT_QUEUE_MAX_MESSAGE_BYTES: () => MINUTE_FACT_QUEUE_MAX_MESSAGE_BYTES,
  MINUTE_FACT_QUEUE_MESSAGE_TYPE: () => MINUTE_FACT_QUEUE_MESSAGE_TYPE,
  MINUTE_FACT_QUEUE_MESSAGE_VERSION: () => MINUTE_FACT_QUEUE_MESSAGE_VERSION,
  consumeMinuteFactBatch: () => consumeMinuteFactBatch,
  flushMinuteFactOutbox: () => flushMinuteFactOutbox,
  handoffMinuteFactJob: () => handoffMinuteFactJob,
  minuteFactPointerMessage: () => minuteFactPointerMessage,
  minuteFactQueueMessage: () => minuteFactQueueMessage,
  minuteFactQueueSourceMessage: () => minuteFactQueueSourceMessage,
  parseMinuteFactPointerMessage: () => parseMinuteFactPointerMessage,
  parseMinuteFactQueueMessage: () => parseMinuteFactQueueMessage,
  sendMinuteFactJob: () => sendMinuteFactJob,
  stageMinuteFactOutboxJob: () => stageMinuteFactOutboxJob
});
function invalidMessage4(detail) {
  const error = new Error(`invalid minute fact queue message: ${detail}`);
  error.code = "MINUTE_FACT_QUEUE_INVALID_MESSAGE";
  return error;
}
function pointerPayloadMismatch(detail) {
  const error = new Error(`minute fact pointer payload mismatch: ${detail}`);
  error.code = "MINUTE_FACT_POINTER_MISMATCH";
  return error;
}
function serializedByteLength(serialized) {
  return messageEncoder.encode(serialized).byteLength;
}
function serializedMessageFits(serialized, limit = MINUTE_FACT_QUEUE_MAX_MESSAGE_BYTES) {
  if (serialized.length * 3 <= limit) return true;
  return serializedByteLength(serialized) <= limit;
}
function pointerPayloadBucket(env) {
  return env?.MINUTE_FACT_PAYLOAD_R2 || env?.PAGES_RESPONSE_R2 || null;
}
function pointerStorageKey(message) {
  return `queue-payloads/minute-facts/${message.channel_id}/${message.minute_at}/${message.job_id}.json`;
}
function expectedPointerStorageKey(pointer) {
  return `queue-payloads/minute-facts/${pointer.channel_id}/${pointer.minute_at}/${pointer.job_id}.json`;
}
function payloadSizeBucket(bytes) {
  if (bytes < 16 * 1024) return "lt16k";
  if (bytes < 32 * 1024) return "16k-32k";
  if (bytes < 64 * 1024) return "32k-64k";
  if (bytes < 96 * 1024) return "64k-96k";
  return "96k-120k";
}
function isPointerMessage(value) {
  return value?.message_type === MINUTE_FACT_POINTER_MESSAGE_TYPE;
}
async function hydrateMinuteFactComments(env, payload) {
  const stationId = payload?.snapshot?.station_id;
  if (!env?.BUDDIES_DB || stationId == null) return payload;
  try {
    const facts = await loadMinuteCommentFacts(
      env.BUDDIES_DB,
      stationId,
      payload.observedAt,
      payload.comments
    );
    if (facts.commentCount == null && facts.commentTotal == null) return payload;
    return {
      ...payload,
      comments: {
        ...payload.comments || {},
        commentCount: facts.commentCount,
        commentTotal: facts.commentTotal,
        commentTotalKnown: facts.commentTotal != null
      }
    };
  } catch {
    return payload;
  }
}
function compactReadModel(readModel, payload, presentationAlreadyCompact = false) {
  if (!readModel || typeof readModel !== "object") return null;
  const snapshot = objectValue(payload.snapshot);
  const channel = objectValue(readModel.channel);
  const presentation = objectValue(channel?.presentation);
  const compactPresentation = presentationAlreadyCompact ? presentation : snapshot && presentation ? Object.fromEntries(
    Object.entries(presentation).filter(([key]) => !Object.hasOwn(snapshot, key))
  ) : presentation;
  const channelChanged = !presentationAlreadyCompact && presentation && compactPresentation && Object.keys(compactPresentation).length !== Object.keys(presentation).length;
  const queue = objectValue(readModel.queue);
  const queueChanged = queue && payload.queue && Object.hasOwn(queue, "value");
  if (!channelChanged && !queueChanged) return readModel;
  return {
    ...readModel,
    ...channelChanged ? { channel: { ...channel, presentation: compactPresentation } } : {},
    ...queueChanged ? { queue: (({ value, ...rest }) => rest)(queue) } : {}
  };
}
function hydrateReadModel(readModel, payload) {
  if (!readModel || typeof readModel !== "object") return null;
  const snapshot = objectValue(payload.snapshot);
  const channel = objectValue(readModel.channel);
  const presentation = objectValue(channel?.presentation);
  const hydratedPresentation = snapshot && presentation ? { ...snapshot, ...presentation } : presentation;
  const channelChanged = Boolean(snapshot && presentation);
  const queue = objectValue(readModel.queue);
  const queueChanged = Boolean(queue && payload.queue && !Object.hasOwn(queue, "value"));
  if (!channelChanged && !queueChanged) return readModel;
  return {
    ...readModel,
    ...channelChanged ? { channel: { ...channel, presentation: hydratedPresentation } } : {},
    ...queueChanged ? { queue: { ...queue, value: payload.queue } } : {}
  };
}
function minuteFactQueueMessage(input = {}, options = {}) {
  const payload = minuteFactJobPayload(input);
  const channelId = integer(payload.snapshot?.channel_id);
  if (channelId == null) throw invalidMessage4("channel_id is required");
  const minuteAt = minuteBucket(payload.observedAt);
  const jobId = `minute-fact:${channelId}:${minuteAt}`;
  const message = {
    message_type: MINUTE_FACT_QUEUE_MESSAGE_TYPE,
    message_version: MINUTE_FACT_QUEUE_MESSAGE_VERSION,
    job_id: jobId,
    idempotency_key: jobId,
    channel_id: channelId,
    minute_at: minuteAt,
    payload,
    read_model: compactReadModel(options.readModel, payload, options.readModelPresentationOnly === true),
    options: {
      jobKind: options.jobKind || (payload.rebuild ? "rebuild" : "live"),
      jobPriority: options.jobPriority ?? (payload.rebuild ? 20 : 100),
      requeueCompleted: options.requeueCompleted === true,
      enrichTrackMetadata: options.enrichTrackMetadata === true,
      collectComments: options.collectComments === true
    }
  };
  const serialized = JSON.stringify(message);
  if (!serializedMessageFits(serialized)) {
    throw invalidMessage4(`message exceeds ${MINUTE_FACT_QUEUE_MAX_MESSAGE_BYTES} bytes`);
  }
  serializedMessages.set(message, serialized);
  return message;
}
function minuteFactPointerMessage(message, storageKey, payloadBytes) {
  const pointer = {
    message_type: MINUTE_FACT_POINTER_MESSAGE_TYPE,
    message_version: MINUTE_FACT_POINTER_MESSAGE_VERSION,
    job_id: String(message?.job_id || ""),
    channel_id: integer(message?.channel_id),
    minute_at: integer(message?.minute_at),
    payload_version: integer(message?.payload?.payload_version),
    storage_key: String(storageKey || ""),
    payload_bytes: integer(payloadBytes)
  };
  if (!pointer.job_id || pointer.channel_id == null || pointer.minute_at == null) {
    throw invalidMessage4("pointer identity is required");
  }
  if (pointer.job_id !== `minute-fact:${pointer.channel_id}:${pointer.minute_at}`) {
    throw invalidMessage4("pointer job_id does not match identity");
  }
  if (pointer.payload_version !== 1) throw invalidMessage4("pointer payload_version is unsupported");
  if (!pointer.storage_key) throw invalidMessage4("pointer storage_key is required");
  if (pointer.storage_key !== expectedPointerStorageKey(pointer)) {
    throw invalidMessage4("pointer storage_key does not match identity");
  }
  if (pointer.payload_bytes == null || pointer.payload_bytes <= 0) {
    throw invalidMessage4("pointer payload_bytes is invalid");
  }
  const serialized = JSON.stringify(pointer);
  if (!serializedMessageFits(serialized, MINUTE_FACT_POINTER_MAX_MESSAGE_BYTES)) {
    throw invalidMessage4(`pointer exceeds ${MINUTE_FACT_POINTER_MAX_MESSAGE_BYTES} bytes`);
  }
  return pointer;
}
function parseMinuteFactPointerMessage(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw invalidMessage4("pointer body must be an object");
  }
  if (body.message_type !== MINUTE_FACT_POINTER_MESSAGE_TYPE || integer(body.message_version) !== MINUTE_FACT_POINTER_MESSAGE_VERSION) {
    throw invalidMessage4("pointer message is unsupported");
  }
  const pointer = {
    message_type: MINUTE_FACT_POINTER_MESSAGE_TYPE,
    message_version: MINUTE_FACT_POINTER_MESSAGE_VERSION,
    job_id: String(body.job_id || ""),
    channel_id: integer(body.channel_id),
    minute_at: integer(body.minute_at),
    payload_version: integer(body.payload_version),
    storage_key: String(body.storage_key || ""),
    payload_bytes: integer(body.payload_bytes)
  };
  if (!pointer.job_id || pointer.channel_id == null || pointer.minute_at == null) {
    throw invalidMessage4("pointer identity is required");
  }
  if (pointer.job_id !== `minute-fact:${pointer.channel_id}:${pointer.minute_at}`) {
    throw invalidMessage4("pointer job_id does not match identity");
  }
  if (pointer.payload_version !== 1) throw invalidMessage4("pointer payload_version is unsupported");
  if (!pointer.storage_key) throw invalidMessage4("pointer storage_key is required");
  if (pointer.storage_key !== expectedPointerStorageKey(pointer)) {
    throw invalidMessage4("pointer storage_key does not match identity");
  }
  if (pointer.payload_bytes == null || pointer.payload_bytes <= 0) {
    throw invalidMessage4("pointer payload_bytes is invalid");
  }
  return pointer;
}
function minuteFactQueueSourceMessage(body) {
  return pointerSourceMessages.get(body) || body;
}
function parseMinuteFactQueueMessage(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw invalidMessage4("body must be an object");
  }
  if (body.message_type !== MINUTE_FACT_QUEUE_MESSAGE_TYPE) {
    throw invalidMessage4("message_type is unsupported");
  }
  if (integer(body.message_version) !== MINUTE_FACT_QUEUE_MESSAGE_VERSION) {
    throw invalidMessage4("message_version is unsupported");
  }
  const payload = minuteFactJobPayload(body.payload);
  const channelId = integer(payload.snapshot?.channel_id);
  if (channelId == null || channelId !== integer(body.channel_id)) {
    throw invalidMessage4("channel_id does not match payload");
  }
  const minuteAt = minuteBucket(payload.observedAt);
  if (minuteAt !== integer(body.minute_at)) {
    throw invalidMessage4("minute_at does not match payload");
  }
  const jobId = `minute-fact:${channelId}:${minuteAt}`;
  if (body.job_id !== jobId || body.idempotency_key !== jobId) {
    throw invalidMessage4("idempotency_key does not match payload");
  }
  return {
    payload,
    options: {
      jobKind: body.options?.jobKind,
      jobPriority: body.options?.jobPriority,
      requeueCompleted: body.options?.requeueCompleted === true,
      enrichTrackMetadata: body.options?.enrichTrackMetadata === true,
      collectComments: body.options?.collectComments === true
    },
    job_id: jobId,
    read_model: hydrateReadModel(body.read_model, payload),
    channel_id: channelId,
    minute_at: minuteAt
  };
}
async function loadMinuteFactPointerPayload(env, pointer) {
  const bucket = pointerPayloadBucket(env);
  if (!bucket?.get) throw new Error("minute fact payload R2 binding is missing");
  const stored = await bucket.get(pointer.storage_key);
  if (!stored) return null;
  const serialized = await stored.text();
  const actualBytes = serializedByteLength(serialized);
  if (actualBytes !== pointer.payload_bytes) {
    throw pointerPayloadMismatch(`expected ${pointer.payload_bytes} bytes, got ${actualBytes}`);
  }
  let fullMessage;
  try {
    fullMessage = JSON.parse(serialized);
  } catch {
    throw pointerPayloadMismatch("stored body is not valid JSON");
  }
  let parsed;
  try {
    parsed = parseMinuteFactQueueMessage(fullMessage);
  } catch (error) {
    if (error?.code === "MINUTE_FACT_QUEUE_INVALID_MESSAGE") {
      throw pointerPayloadMismatch(error.message);
    }
    throw error;
  }
  if (parsed.job_id !== pointer.job_id || parsed.channel_id !== pointer.channel_id || parsed.minute_at !== pointer.minute_at || integer(parsed.payload?.payload_version) !== pointer.payload_version) {
    throw pointerPayloadMismatch("pointer identity does not match stored payload");
  }
  return { fullMessage, parsed };
}
async function ensureMinuteFactPointerTransport(env, message) {
  if (isPointerMessage(message)) {
    const pointer2 = parseMinuteFactPointerMessage(message);
    if (!pointerSourceMessages.has(message)) {
      const loaded = await loadMinuteFactPointerPayload(env, pointer2);
      if (!loaded) {
        const error = new Error(`minute fact pointer payload is missing: ${pointer2.storage_key}`);
        error.code = "MINUTE_FACT_POINTER_MISSING";
        throw error;
      }
      pointerSourceMessages.set(message, loaded.fullMessage);
    }
    return message;
  }
  if (!enabled(env?.MINUTE_FACT_POINTER_QUEUE_ENABLED)) return message;
  const bucket = pointerPayloadBucket(env);
  if (!bucket?.put) throw new Error("minute fact payload R2 binding is missing");
  const serialized = serializedMessages.get(message) || JSON.stringify(message);
  const payloadBytes = serializedByteLength(serialized);
  const storageKey = pointerStorageKey(message);
  const pointer = minuteFactPointerMessage(message, storageKey, payloadBytes);
  const pointerJson = JSON.stringify(pointer);
  await bucket.put(storageKey, serialized, {
    httpMetadata: { contentType: "application/json" },
    customMetadata: {
      job_id: message.job_id,
      channel_id: String(message.channel_id),
      minute_at: String(message.minute_at),
      payload_bytes: String(payloadBytes)
    }
  });
  const updated = await env.DB.prepare(`UPDATE sh_minute_fact_outbox SET payload_json=?
    WHERE job_id=? AND status='pending'`).bind(pointerJson, message.job_id).run();
  if (Number(updated?.meta?.changes ?? 1) === 0) {
    throw new Error(`minute fact outbox pointer transition lost for ${message.job_id}`);
  }
  pointerSourceMessages.set(pointer, message);
  console.log(JSON.stringify({
    event: "minute_fact_queue_pointer_staged",
    job_id: message.job_id,
    channel_id: message.channel_id,
    minute_at: message.minute_at,
    storage_key: storageKey,
    payload_bytes: payloadBytes,
    payload_size_bucket: payloadSizeBucket(payloadBytes),
    pointer_bytes: serializedByteLength(pointerJson)
  }));
  return pointer;
}
async function consumedPointerMarker(env, pointer) {
  const db = env?.BUDDIES_DB || env?.DB;
  if (!db?.prepare) return false;
  const row = await db.prepare(`SELECT status,payload_json FROM sh_minute_fact_outbox
    WHERE job_id=? LIMIT 1`).bind(pointer.job_id).first();
  if (row?.status !== "sent") return false;
  try {
    const marker = JSON.parse(String(row.payload_json || ""));
    return marker?.consumed === true && marker.storage_key === pointer.storage_key;
  } catch {
    return false;
  }
}
async function duplicatePointerResult(pointer) {
  return {
    pointer,
    duplicate: true,
    job_id: pointer.job_id,
    channel_id: pointer.channel_id,
    minute_at: pointer.minute_at
  };
}
async function resolveMinuteFactQueueMessage(env, body) {
  if (!isPointerMessage(body)) return { ...parseMinuteFactQueueMessage(body), pointer: null, duplicate: false };
  const pointer = parseMinuteFactPointerMessage(body);
  if (await consumedPointerMarker(env, pointer)) return duplicatePointerResult(pointer);
  const loaded = await loadMinuteFactPointerPayload(env, pointer);
  if (!loaded) {
    const error = new Error(`minute fact pointer payload is missing: ${pointer.storage_key}`);
    error.code = "MINUTE_FACT_POINTER_MISSING";
    throw error;
  }
  return { ...loaded.parsed, pointer, duplicate: false };
}
async function completeMinuteFactPointer(env, pointer) {
  if (!pointer) return false;
  const db = env?.BUDDIES_DB || env?.DB;
  if (!db?.prepare) throw new Error("minute fact outbox DB binding is missing for pointer completion");
  const consumedAt = Date.now();
  const marker = JSON.stringify({
    consumed: true,
    consumed_at: consumedAt,
    storage_key: pointer.storage_key,
    payload_bytes: pointer.payload_bytes
  });
  let result = await db.prepare(`UPDATE sh_minute_fact_outbox SET
      payload_json=?,last_attempt_at=?,last_error=NULL
    WHERE job_id=? AND status='sent'`).bind(marker, consumedAt, pointer.job_id).run();
  if (Number(result?.meta?.changes ?? 1) === 0) {
    result = await db.prepare(`UPDATE sh_minute_fact_outbox SET
        status='sent',payload_json=?,sent_at=COALESCE(sent_at,?),last_attempt_at=?,last_error=NULL
      WHERE job_id=? AND status='pending'`).bind(marker, consumedAt, consumedAt, pointer.job_id).run();
  }
  if (Number(result?.meta?.changes ?? 1) === 0) {
    throw new Error(`minute fact pointer completion ledger is missing for ${pointer.job_id}`);
  }
  const bucket = pointerPayloadBucket(env);
  if (bucket?.delete) {
    await bucket.delete(pointer.storage_key).catch((error) => {
      console.warn(JSON.stringify({
        event: "minute_fact_pointer_delete_failed",
        job_id: pointer.job_id,
        storage_key: pointer.storage_key,
        error: sanitizeFailureDetail(error?.message || error)
      }));
    });
  }
  return true;
}
async function sendMinuteFactJob(env, input = {}, options = {}) {
  if (!env?.MINUTE_FACT_QUEUE?.send) throw new Error("MINUTE_FACT_QUEUE binding is missing");
  const message = minuteFactQueueMessage(input, options);
  await env.MINUTE_FACT_QUEUE.send(message, { contentType: "json" });
  return {
    enqueued: true,
    channel_id: message.channel_id,
    minute_at: message.minute_at,
    job_kind: message.options.jobKind,
    job_priority: message.options.jobPriority
  };
}
async function saveMinuteFactOutboxJob(env, message, now = Date.now(), serialized = null) {
  await env.DB.prepare(`INSERT OR IGNORE INTO sh_minute_fact_outbox(
      job_id,payload_json,status,attempts,created_at,sent_at,last_attempt_at,last_error
    ) VALUES(?,?,'pending',0,?,NULL,NULL,NULL)`).bind(message.job_id, serialized || serializedMessages.get(message) || JSON.stringify(message), now).run();
}
async function stageMinuteFactOutboxJob(env, input = {}, options = {}) {
  if (!env?.DB?.prepare) throw new Error("minute fact outbox DB binding is missing");
  const message = minuteFactQueueMessage(input, options);
  const now = Date.now();
  await saveMinuteFactOutboxJob(env, message, now, serializedMessages.get(message));
  return {
    message,
    staged_at: now,
    enqueued: false,
    outbox_pending: true,
    channel_id: message.channel_id,
    minute_at: message.minute_at,
    job_kind: message.options.jobKind,
    job_priority: message.options.jobPriority
  };
}
async function flushMinuteFactOutbox(env, options = {}) {
  if (!env?.MINUTE_FACT_QUEUE?.send) {
    return { sent: 0, failed: 0, pending: true, reason: "queue-binding-missing" };
  }
  const limit = Math.max(1, Math.min(5, integer(options.limit) || 3));
  const inlineMessageJobId = options.currentMessage && options.currentJobId != null ? options.currentJobId : null;
  const rows = await env.DB.prepare(`SELECT job_id,
    CASE WHEN job_id=? THEN NULL ELSE payload_json END AS payload_json,
    attempts
    FROM sh_minute_fact_outbox WHERE status='pending'
    ORDER BY created_at ASC LIMIT ?`).bind(inlineMessageJobId, limit).all();
  const summary = { sent: 0, failed: 0, pending: false, current_sent: false };
  let currentAttempted = false;
  for (const row of rows.results || []) {
    const attemptedAt = Date.now();
    try {
      const isCurrent = row.job_id === options.currentJobId;
      if (isCurrent) currentAttempted = true;
      let message = isCurrent && options.currentMessage ? options.currentMessage : JSON.parse(String(row.payload_json || ""));
      message = await ensureMinuteFactPointerTransport(env, message);
      await env.MINUTE_FACT_QUEUE.send(message, { contentType: "json" });
      if (isPointerMessage(message)) {
        await env.DB.prepare(`UPDATE sh_minute_fact_outbox SET
            status='sent',attempts=attempts+1,sent_at=?,last_attempt_at=?,last_error=NULL
          WHERE job_id=? AND status='pending'`).bind(attemptedAt, attemptedAt, row.job_id).run();
      } else {
        await env.DB.prepare(`UPDATE sh_minute_fact_outbox SET
          status='sent',payload_json='{}',attempts=attempts+1,sent_at=?,last_attempt_at=?,last_error=NULL
        WHERE job_id=? AND status='pending'`).bind(attemptedAt, attemptedAt, row.job_id).run();
      }
      summary.sent += 1;
      if (isCurrent) summary.current_sent = true;
    } catch (error) {
      summary.failed += 1;
      summary.pending = true;
      await env.DB.prepare(`UPDATE sh_minute_fact_outbox SET
          attempts=attempts+1,last_attempt_at=?,last_error=?
        WHERE job_id=? AND status='pending'`).bind(attemptedAt, sanitizeFailureDetail(error?.message || error).slice(0, 800), row.job_id).run().catch(() => {
      });
      console.warn(JSON.stringify({
        event: "minute_fact_outbox_send_failed",
        job_id: String(row.job_id || ""),
        error: sanitizeFailureDetail(error?.message || error)
      }));
      break;
    }
  }
  if (rows.results?.length >= limit) {
    const pending = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM sh_minute_fact_outbox WHERE status='pending'"
    ).first();
    summary.pending = Number(pending?.count || 0) > 0;
  } else {
    summary.pending = summary.failed > 0;
  }
  if (options.currentJobId && !currentAttempted) {
    const current = await env.DB.prepare(
      "SELECT status FROM sh_minute_fact_outbox WHERE job_id=? LIMIT 1"
    ).bind(String(options.currentJobId)).first();
    summary.current_sent = current?.status === "sent";
  }
  return summary;
}
async function handoffMinuteFactJob(env, input = {}, options = {}) {
  const staged = await stageMinuteFactOutboxJob(env, input, options);
  const { message } = staged;
  const now = staged.staged_at;
  const delivery = await flushMinuteFactOutbox(env, {
    limit: options.flushLimit,
    currentJobId: message.job_id,
    currentMessage: message
  });
  const cleanupMinute = Math.floor(now / 6e4);
  const utcDate = new Date(now);
  if (utcDate.getUTCHours() === 0 && utcDate.getUTCMinutes() === 0 && lastOutboxCleanupMinute !== cleanupMinute) {
    lastOutboxCleanupMinute = cleanupMinute;
    await env.DB.prepare(`DELETE FROM sh_minute_fact_outbox WHERE job_id IN (
        SELECT job_id FROM sh_minute_fact_outbox
        WHERE status='sent' AND sent_at<?
          AND (payload_json='{}' OR payload_json LIKE '%"consumed":true%')
        ORDER BY sent_at ASC LIMIT 20
      )`).bind(now - 7 * 24 * 60 * 6e4).run().catch(() => {
    });
  }
  return {
    enqueued: delivery.current_sent,
    outbox_pending: delivery.pending,
    channel_id: message.channel_id,
    minute_at: message.minute_at,
    job_kind: message.options.jobKind,
    job_priority: message.options.jobPriority
  };
}
function retryDelaySeconds(attempts) {
  const exponent = Math.max(0, Math.min(6, (integer(attempts) || 1) - 1));
  return Math.min(15 * 60, 5 * 2 ** exponent);
}
async function consumeMinuteFactBatch(batch, env, dependencies = {}) {
  const enqueue = dependencies.enqueue || enqueueMinuteFactJob;
  const saveReadModels = dependencies.saveReadModels || (async () => {
  });
  const hasReceipt = dependencies.hasReceipt || (async () => false);
  const saveReceipt = dependencies.saveReceipt || (async () => {
  });
  const saveCommentTask = dependencies.saveCommentTask || null;
  const onCommitted = dependencies.onCommitted || (() => {
  });
  const summary = { received: 0, enqueued: 0, duplicates: 0, retried: 0, invalid: 0 };
  for (const message of batch?.messages || []) {
    summary.received += 1;
    try {
      const parsed = await resolveMinuteFactQueueMessage(env, message.body);
      if (parsed.duplicate) {
        summary.duplicates += 1;
        message.ack();
        continue;
      }
      if (await hasReceipt(env, parsed.job_id)) {
        await completeMinuteFactPointer(env, parsed.pointer);
        summary.duplicates += 1;
        message.ack();
        continue;
      }
      const payload = await hydrateMinuteFactComments(env, parsed.payload);
      const result = await enqueue(env, payload, parsed.options);
      await saveReadModels(env, parsed.read_model, parsed.job_id);
      if (parsed.options.collectComments && saveCommentTask) {
        await saveCommentTask(env, {
          jobId: parsed.job_id,
          payload,
          options: parsed.options
        });
      }
      await saveReceipt(env, parsed.job_id);
      await completeMinuteFactPointer(env, parsed.pointer);
      if (result?.enqueued) summary.enqueued += 1;
      else summary.duplicates += 1;
      message.ack();
      try {
        onCommitted({
          jobId: parsed.job_id,
          payload,
          options: parsed.options
        });
      } catch (error) {
        console.warn(JSON.stringify({
          event: "minute_fact_post_commit_hook_failed",
          job_id: parsed.job_id,
          error: sanitizeFailureDetail(error?.message || error)
        }));
      }
    } catch (error) {
      if (error?.code === "MINUTE_FACT_QUEUE_INVALID_MESSAGE") {
        summary.invalid += 1;
        message.ack();
        console.error(JSON.stringify({
          event: "minute_fact_queue_message_invalid",
          message_id: String(message.id || ""),
          error: sanitizeFailureDetail(error?.message || error)
        }));
        continue;
      }
      summary.retried += 1;
      message.retry({ delaySeconds: retryDelaySeconds(message.attempts) });
      console.warn(JSON.stringify({
        event: "minute_fact_queue_message_retry",
        message_id: String(message.id || ""),
        attempts: integer(message.attempts) || 1,
        error: sanitizeFailureDetail(error?.message || error)
      }));
    }
  }
  console.log(JSON.stringify({ event: "minute_fact_queue_summary", ...summary }));
  return summary;
}
var MINUTE_FACT_QUEUE_MESSAGE_TYPE, MINUTE_FACT_QUEUE_MESSAGE_VERSION, MINUTE_FACT_POINTER_MESSAGE_TYPE, MINUTE_FACT_POINTER_MESSAGE_VERSION, MINUTE_FACT_QUEUE_MAX_MESSAGE_BYTES, MINUTE_FACT_POINTER_MAX_MESSAGE_BYTES, serializedMessages, pointerSourceMessages, messageEncoder, lastOutboxCleanupMinute;
var init_minute_facts_queue = __esm({
  "src/minute-facts-queue.js"() {
    init_collector_failure();
    init_minute_facts_inbox();
    init_minute_facts_source();
    init_minute_facts_store();
    init_shared_utils();
    MINUTE_FACT_QUEUE_MESSAGE_TYPE = "minute-fact-job";
    MINUTE_FACT_QUEUE_MESSAGE_VERSION = 1;
    MINUTE_FACT_POINTER_MESSAGE_TYPE = "minute-fact-pointer";
    MINUTE_FACT_POINTER_MESSAGE_VERSION = 1;
    MINUTE_FACT_QUEUE_MAX_MESSAGE_BYTES = 120 * 1024;
    MINUTE_FACT_POINTER_MAX_MESSAGE_BYTES = 8 * 1024;
    serializedMessages = /* @__PURE__ */ new WeakMap();
    pointerSourceMessages = /* @__PURE__ */ new WeakMap();
    messageEncoder = new TextEncoder();
    lastOutboxCleanupMinute = null;
    __name(invalidMessage4, "invalidMessage");
    __name(pointerPayloadMismatch, "pointerPayloadMismatch");
    __name(serializedByteLength, "serializedByteLength");
    __name(serializedMessageFits, "serializedMessageFits");
    __name(pointerPayloadBucket, "pointerPayloadBucket");
    __name(pointerStorageKey, "pointerStorageKey");
    __name(expectedPointerStorageKey, "expectedPointerStorageKey");
    __name(payloadSizeBucket, "payloadSizeBucket");
    __name(isPointerMessage, "isPointerMessage");
    __name(hydrateMinuteFactComments, "hydrateMinuteFactComments");
    __name(compactReadModel, "compactReadModel");
    __name(hydrateReadModel, "hydrateReadModel");
    __name(minuteFactQueueMessage, "minuteFactQueueMessage");
    __name(minuteFactPointerMessage, "minuteFactPointerMessage");
    __name(parseMinuteFactPointerMessage, "parseMinuteFactPointerMessage");
    __name(minuteFactQueueSourceMessage, "minuteFactQueueSourceMessage");
    __name(parseMinuteFactQueueMessage, "parseMinuteFactQueueMessage");
    __name(loadMinuteFactPointerPayload, "loadMinuteFactPointerPayload");
    __name(ensureMinuteFactPointerTransport, "ensureMinuteFactPointerTransport");
    __name(consumedPointerMarker, "consumedPointerMarker");
    __name(duplicatePointerResult, "duplicatePointerResult");
    __name(resolveMinuteFactQueueMessage, "resolveMinuteFactQueueMessage");
    __name(completeMinuteFactPointer, "completeMinuteFactPointer");
    __name(sendMinuteFactJob, "sendMinuteFactJob");
    __name(saveMinuteFactOutboxJob, "saveMinuteFactOutboxJob");
    __name(stageMinuteFactOutboxJob, "stageMinuteFactOutboxJob");
    __name(flushMinuteFactOutbox, "flushMinuteFactOutbox");
    __name(handoffMinuteFactJob, "handoffMinuteFactJob");
    __name(retryDelaySeconds, "retryDelaySeconds");
    __name(consumeMinuteFactBatch, "consumeMinuteFactBatch");
  }
});

// src/minute-production-entry.js
function noReceipt() {
  return false;
}
function ignoreReceipt() {
}
function skipCommentTask() {
  return SKIPPED_COMMENT_TASK;
}
function liveJobKind(payload, options = {}) {
  return String(options.jobKind || (payload?.rebuild ? "rebuild" : "live")).toLowerCase();
}
function inlineLiveDeriveEnabled(env, payload, options = {}) {
  return enabled(env?.LIVE_DERIVE_INLINE_ENABLED) && !enabled(env?.LIVE_REVISION_MATERIALIZATION_ENABLED) && liveJobKind(payload, options) === "live" && !payload?.rebuild;
}
function directLiveDeriveEnabled(env, payload, options = {}) {
  return enabled(env?.LIVE_DERIVE_DIRECT_QUEUE_ENABLED) && !enabled(env?.LIVE_REVISION_MATERIALIZATION_ENABLED) && liveJobKind(payload, options) === "live" && !payload?.rebuild;
}
function inlineLiveEnv(env) {
  const active = Object.create(env || null);
  Object.defineProperty(active, "MINUTE_ENRICHMENT_QUEUE", {
    value: null,
    enumerable: false,
    configurable: true
  });
  return active;
}
function minuteFactIdentity(payload) {
  const channelId = integer(payload?.snapshot?.channel_id);
  const observedAt = integer(payload?.observedAt);
  const minuteAt = observedAt == null ? null : Math.floor(observedAt / 6e4) * 6e4;
  const jobId = channelId == null || minuteAt == null ? null : `minute-fact:${channelId}:${minuteAt}`;
  return { channelId, minuteAt, jobId };
}
function deterministicD1Failure(error) {
  return DETERMINISTIC_D1_ERROR.test(String(error?.message || error));
}
function consumeQuarantinedJob(jobId) {
  if (!jobId || !quarantinedInlineJobs.has(jobId)) return false;
  quarantinedInlineJobs.delete(jobId);
  return true;
}
async function quarantineInlineLiveFailure(env, payload, error) {
  const bucket = env?.QUEUE_QUARANTINE_R2 || env?.PAGES_RESPONSE_R2;
  if (!bucket?.put) throw error;
  const identity = minuteFactIdentity(payload);
  const quarantinedAt = Date.now();
  const key = `queue-quarantine/minute-live/${identity.jobId || `unknown-${quarantinedAt}`}.json`;
  await bucket.put(key, JSON.stringify({
    quarantine_version: 1,
    quarantined_at: quarantinedAt,
    reason: "deterministic-d1-binding-error",
    error: String(error?.message || error).slice(0, 800),
    job_id: identity.jobId,
    channel_id: identity.channelId,
    minute_at: identity.minuteAt,
    payload
  }), { httpMetadata: { contentType: "application/json" } });
  if (identity.jobId) quarantinedInlineJobs.add(identity.jobId);
  console.error(JSON.stringify({
    event: "minute_live_inline_quarantined",
    job_id: identity.jobId,
    channel_id: identity.channelId,
    minute_at: identity.minuteAt,
    storage_key: key,
    error: String(error?.message || error).slice(0, 800)
  }));
  return {
    enqueued: true,
    direct: true,
    inline: true,
    quarantined: true,
    terminal: true,
    channel_id: identity.channelId,
    minute_at: identity.minuteAt,
    job_kind: "live",
    job_priority: 100
  };
}
async function saveColdOptimizedMinuteFact(activeEnv, payload) {
  const module = await (fastStoreModulePromise ||= Promise.resolve().then(() => (init_minute_facts_fast_store(), minute_facts_fast_store_exports)));
  defaultSaveOptimizedMinuteFactWithinBudget = module.saveOptimizedMinuteFactWithinBudget;
  return defaultSaveOptimizedMinuteFactWithinBudget(activeEnv, payload);
}
function saveDefaultOptimizedMinuteFact(activeEnv, payload) {
  if (defaultSaveOptimizedMinuteFactWithinBudget) {
    return defaultSaveOptimizedMinuteFactWithinBudget(activeEnv, payload);
  }
  return saveColdOptimizedMinuteFact(activeEnv, payload);
}
async function runInlineLiveDerive(write, activeEnv, payload) {
  let result;
  try {
    result = await write(inlineLiveEnv(activeEnv), payload);
  } catch (error) {
    if (deterministicD1Failure(error)) {
      return quarantineInlineLiveFailure(activeEnv, payload, error);
    }
    throw error;
  }
  if (result?.skipped) {
    const error = new Error(`inline live derive skipped: ${String(result.reason || "unknown")}`);
    error.code = "MINUTE_LIVE_INLINE_SKIPPED";
    throw error;
  }
  const identity = minuteFactIdentity(payload);
  return {
    enqueued: true,
    direct: true,
    inline: true,
    channel_id: identity.channelId,
    minute_at: identity.minuteAt,
    job_kind: "live",
    job_priority: 100
  };
}
async function enqueueProductionMinute(activeEnv, payload, options) {
  if (inlineLiveDeriveEnabled(activeEnv, payload, options)) {
    return runInlineLiveDerive(saveDefaultOptimizedMinuteFact, activeEnv, payload);
  }
  if (directLiveDeriveEnabled(activeEnv, payload, options)) {
    return enqueueDirectLiveMinuteDerive(activeEnv, payload);
  }
  const accepted = await productionEnqueueMinuteFactJob(activeEnv, payload, options);
  await enqueueMinuteDeriveTrigger(activeEnv, accepted);
  return accepted;
}
async function saveColdDefaultReadModels(activeEnv, readModel, _jobId) {
  const module = await (readModelModulePromise ||= Promise.resolve().then(() => (init_read_model_stages(), read_model_stages_exports)));
  defaultSaveMinuteFactReadModels = /* @__PURE__ */ __name(async (env, model) => {
    const prepared2 = await module.prepareReadModelForWrite(env, model);
    return module.writePreparedReadModel(env, prepared2);
  }, "defaultSaveMinuteFactReadModels");
  return defaultSaveMinuteFactReadModels(activeEnv, readModel);
}
function saveDefaultReadModels(activeEnv, readModel, jobId) {
  if (consumeQuarantinedJob(jobId) || !readModel) return void 0;
  if (defaultSaveMinuteFactReadModels) {
    return defaultSaveMinuteFactReadModels(activeEnv, readModel);
  }
  return saveColdDefaultReadModels(activeEnv, readModel, jobId);
}
async function consumeColdProductionMinuteQueue(batch, env) {
  const [queueModule, inboxModule] = await (productionModulesPromise ||= Promise.all([
    Promise.resolve().then(() => (init_minute_facts_queue(), minute_facts_queue_exports)),
    Promise.resolve().then(() => (init_minute_facts_inbox(), minute_facts_inbox_exports))
  ]));
  productionEnqueueMinuteFactJob = inboxModule.enqueueMinuteFactJob;
  productionConsumeMinuteFactBatch = queueModule.consumeMinuteFactBatch;
  return productionConsumeMinuteFactBatch(batch, env, PRODUCTION_HANDLERS);
}
function consumeProductionMinuteQueue(batch, env) {
  if (productionConsumeMinuteFactBatch) {
    return productionConsumeMinuteFactBatch(batch, env, PRODUCTION_HANDLERS);
  }
  return consumeColdProductionMinuteQueue(batch, env);
}
function injectedHandlers(dependencies, enqueueMinuteFactJob2, enqueueDerive, enqueueDirect, saveInline) {
  return {
    hasReceipt: noReceipt,
    saveReceipt: ignoreReceipt,
    saveCommentTask: skipCommentTask,
    enqueue: /* @__PURE__ */ __name(async (activeEnv, payload, options) => {
      if (inlineLiveDeriveEnabled(activeEnv, payload, options)) {
        return runInlineLiveDerive(saveInline, activeEnv, payload);
      }
      if (directLiveDeriveEnabled(activeEnv, payload, options)) {
        return enqueueDirect(activeEnv, payload);
      }
      const accepted = await enqueueMinuteFactJob2(activeEnv, payload, options);
      await enqueueDerive(activeEnv, accepted);
      return accepted;
    }, "enqueue"),
    saveReadModels: saveDefaultReadModels
  };
}
async function consumeInjectedMinuteQueue(batch, env, dependencies) {
  const [queueModule, inboxModule] = await Promise.all([
    dependencies.consumeMinuteFactBatch ? null : Promise.resolve().then(() => (init_minute_facts_queue(), minute_facts_queue_exports)),
    dependencies.enqueueMinuteFactJob ? null : Promise.resolve().then(() => (init_minute_facts_inbox(), minute_facts_inbox_exports))
  ]);
  const consumeMinuteFactBatch2 = dependencies.consumeMinuteFactBatch || queueModule.consumeMinuteFactBatch;
  const enqueueMinuteFactJob2 = dependencies.enqueueMinuteFactJob || inboxModule.enqueueMinuteFactJob;
  const enqueueDerive = dependencies.enqueueMinuteDeriveTrigger || enqueueMinuteDeriveTrigger;
  const enqueueDirect = dependencies.enqueueDirectLiveMinuteDerive || enqueueDirectLiveMinuteDerive;
  const saveInline = dependencies.saveOptimizedMinuteFactWithinBudget || saveDefaultOptimizedMinuteFact;
  return consumeMinuteFactBatch2(
    batch,
    env,
    injectedHandlers(dependencies, enqueueMinuteFactJob2, enqueueDerive, enqueueDirect, saveInline)
  );
}
function consumeMinuteQueue(batch, env, _ctx, dependencies = EMPTY_DEPENDENCIES) {
  if (dependencies === EMPTY_DEPENDENCIES) {
    return consumeProductionMinuteQueue(batch, env);
  }
  return consumeInjectedMinuteQueue(batch, env, dependencies);
}
var SKIPPED_COMMENT_TASK, DETERMINISTIC_D1_ERROR, quarantinedInlineJobs, productionModulesPromise, productionConsumeMinuteFactBatch, productionEnqueueMinuteFactJob, readModelModulePromise, defaultSaveMinuteFactReadModels, fastStoreModulePromise, defaultSaveOptimizedMinuteFactWithinBudget, PRODUCTION_HANDLERS;
var init_minute_production_entry = __esm({
  "src/minute-production-entry.js"() {
    init_minute_derive_trigger();
    init_shared_utils();
    SKIPPED_COMMENT_TASK = Object.freeze({ created: false, skipped: true });
    DETERMINISTIC_D1_ERROR = /wrong number of parameter bindings|incorrect number of bindings|bind or column index out of range|SQLITE_RANGE/i;
    quarantinedInlineJobs = /* @__PURE__ */ new Set();
    productionModulesPromise = null;
    productionConsumeMinuteFactBatch = null;
    productionEnqueueMinuteFactJob = null;
    readModelModulePromise = null;
    defaultSaveMinuteFactReadModels = null;
    fastStoreModulePromise = null;
    defaultSaveOptimizedMinuteFactWithinBudget = null;
    __name(noReceipt, "noReceipt");
    __name(ignoreReceipt, "ignoreReceipt");
    __name(skipCommentTask, "skipCommentTask");
    __name(liveJobKind, "liveJobKind");
    __name(inlineLiveDeriveEnabled, "inlineLiveDeriveEnabled");
    __name(directLiveDeriveEnabled, "directLiveDeriveEnabled");
    __name(inlineLiveEnv, "inlineLiveEnv");
    __name(minuteFactIdentity, "minuteFactIdentity");
    __name(deterministicD1Failure, "deterministicD1Failure");
    __name(consumeQuarantinedJob, "consumeQuarantinedJob");
    __name(quarantineInlineLiveFailure, "quarantineInlineLiveFailure");
    __name(saveColdOptimizedMinuteFact, "saveColdOptimizedMinuteFact");
    __name(saveDefaultOptimizedMinuteFact, "saveDefaultOptimizedMinuteFact");
    __name(runInlineLiveDerive, "runInlineLiveDerive");
    __name(enqueueProductionMinute, "enqueueProductionMinute");
    __name(saveColdDefaultReadModels, "saveColdDefaultReadModels");
    __name(saveDefaultReadModels, "saveDefaultReadModels");
    PRODUCTION_HANDLERS = Object.freeze({
      hasReceipt: noReceipt,
      saveReceipt: ignoreReceipt,
      saveCommentTask: skipCommentTask,
      enqueue: enqueueProductionMinute,
      // Rollout compatibility only. Current chained messages have read_model=null
      // because sh-minute-read-model is the sole owner of those writes.
      saveReadModels: saveDefaultReadModels
    });
    __name(consumeColdProductionMinuteQueue, "consumeColdProductionMinuteQueue");
    __name(consumeProductionMinuteQueue, "consumeProductionMinuteQueue");
    __name(injectedHandlers, "injectedHandlers");
    __name(consumeInjectedMinuteQueue, "consumeInjectedMinuteQueue");
    __name(consumeMinuteQueue, "consumeMinuteQueue");
  }
});

// src/minute-rebuild-revision.js
function shouldMaterializeRebuildRevision(_env, payload) {
  const tracks = Array.isArray(payload?.queue?.tracks) ? payload.queue.tracks : [];
  return Boolean(payload?.rebuild) && tracks.length > 0 && booleanCode(payload?.snapshot?.is_broadcasting) !== 0;
}
async function findHistoricalSession2(db, input) {
  const broadcastStart = timestampMs(input.broadcastStartTime);
  if (broadcastStart == null) return null;
  const row = await db.prepare(`SELECT id FROM sh_broadcast_sessions
    WHERE channel_id=? AND broadcast_start_time=?
    ORDER BY ABS(first_observed_at-?) ASC,id ASC LIMIT 1`).bind(input.channelId, broadcastStart, input.observedAt).first();
  return row?.id == null ? null : Number(row.id);
}
async function findReusableRevision4(db, input) {
  return findReusableQueueRevision(db, input, { extended: true });
}
async function revisionProgress3(db, revisionId) {
  return countQueueRevisionItems(db, revisionId);
}
async function revisionPositionExists(db, revisionId, position) {
  if (position == null) return false;
  return queueRevisionPositionExists(db, revisionId, position);
}
function compactQueueIdentity2(queue, totalCount) {
  return {
    station_id: integerOrNull(queue?.station_id),
    queue_id: integerOrNull(queue?.queue_id),
    start_time: timestampMs(queue?.start_time),
    total_track_count: totalCount,
    source_structural_hash: queue?.source_structural_hash ?? null
  };
}
function historicalPlaybackState(queue, observedAt) {
  const tracks = Array.isArray(queue?.tracks) ? queue.tracks : [];
  if (booleanCode(queue?.is_paused) === 1) return { position: null, delayed: true };
  const explicit = integerOrNull(queue?.current_position);
  if (explicit != null && tracks.some((track, index) => (integerOrNull(track?.position) ?? index) === explicit)) {
    return { position: explicit, delayed: false };
  }
  const queueStart = timestampMs(queue?.start_time);
  if (queueStart == null) return { position: null, delayed: true };
  const elapsed = observedAt - queueStart;
  if (elapsed < 0) return { position: null, delayed: true };
  let offset = 0;
  for (let index = 0; index < tracks.length; index += 1) {
    const duration = integerOrNull(tracks[index]?.duration_ms);
    if (duration == null || duration <= 0) return { position: null, delayed: false };
    if (elapsed < offset + duration) {
      return {
        position: integerOrNull(tracks[index]?.position) ?? index,
        delayed: false
      };
    }
    offset += duration;
  }
  return { position: null, delayed: false };
}
async function prepareSparseRebuildRevision(env, payload, options = {}, dependencies = {}) {
  const db = env?.MINUTE_DB;
  if (!db) throw new Error("minute rebuild revision MINUTE_DB binding is missing");
  if (!shouldMaterializeRebuildRevision(env, payload)) return { staged: false };
  const sourceJobId = integerOrNull(options.sourceJobId);
  if (sourceJobId == null) throw new Error("minute rebuild revision source job identity is missing");
  const snapshot = payload.snapshot || {};
  const queue = payload.queue || {};
  const rebuild = payload.rebuild || {};
  const observedAt = integerOrNull(payload.observedAt) ?? Date.now();
  const receivedAt = Date.now();
  const channelId = integerOrNull(snapshot.channel_id);
  if (channelId == null) throw new Error("minute rebuild revision channel identity is missing");
  const stationId = integerOrNull(snapshot.station_id ?? queue.station_id);
  const sourcePriority = rebuild.mode === "carry_forward" ? 85 : 90;
  const resolveSession = dependencies.findHistoricalSession || findHistoricalSession2;
  const sessionId = await resolveSession(db, {
    channelId,
    broadcastStartTime: snapshot.broadcast_start_time,
    observedAt
  });
  const structure = queueStructurePayload2(queue);
  const visibleCount = structure.tracks.length;
  const structuralHash = await queueStructuralHash2(queue, structure);
  const queueStart = timestampMs(queue.start_time);
  const findRevision2 = dependencies.findReusableRevision || findReusableRevision4;
  let revision = await findRevision2(db, {
    channelId,
    sessionId,
    queueStart,
    structuralHash
  });
  if (!revision) {
    const insertRevision = dependencies.insertRevision || (async () => insertPendingQueueRevision(db, {
      sessionId,
      channelId,
      stationId,
      queueId: integerOrNull(queue.queue_id),
      queueStart,
      observedAt,
      receivedAt,
      structuralHash,
      itemCount: visibleCount,
      source: "live_reconstructed",
      sourcePriority,
      materialization: { sourceJobId, visibleCount }
    }));
    await insertRevision();
    revision = await findRevision2(db, {
      channelId,
      sessionId,
      queueStart,
      structuralHash
    });
  }
  const revisionId = Number(revision?.id);
  if (!Number.isFinite(revisionId)) throw new Error("failed to create or resume sparse rebuild revision");
  const loadProgress = dependencies.revisionProgress || revisionProgress3;
  const materializedCount = await loadProgress(db, revisionId);
  const updateSource = dependencies.updateRevisionSource || (async () => db.prepare(`UPDATE sh_queue_revisions SET
      item_count=MAX(item_count,?),source_job_id=?,
      source_visible_count=MAX(COALESCE(source_visible_count,0),?),
      source_priority=MAX(source_priority,?),materialized_item_count=?,coverage_complete=?,
      status=CASE WHEN ?>=? THEN 'complete' ELSE 'pending' END
    WHERE id=?
      AND (item_count IS NOT MAX(item_count,?)
        OR source_job_id IS NOT ?
        OR source_visible_count IS NOT MAX(COALESCE(source_visible_count,0),?)
        OR source_priority IS NOT MAX(source_priority,?)
        OR materialized_item_count IS NOT ?
        OR coverage_complete IS NOT ?
        OR status IS NOT CASE WHEN ?>=? THEN 'complete' ELSE 'pending' END)`).bind(
    visibleCount,
    sourceJobId,
    visibleCount,
    sourcePriority,
    materializedCount,
    materializedCount >= visibleCount ? 1 : 0,
    materializedCount,
    visibleCount,
    revisionId,
    visibleCount,
    sourceJobId,
    visibleCount,
    sourcePriority,
    materializedCount,
    materializedCount >= visibleCount ? 1 : 0,
    materializedCount,
    visibleCount
  ).run());
  await updateSource();
  const playback = historicalPlaybackState(queue, observedAt);
  const firstPosition = integerOrNull(queue?.tracks?.[0]?.position) ?? 0;
  const preferredPosition = playback.position ?? firstPosition;
  const checkPosition = dependencies.revisionPositionExists || revisionPositionExists;
  const preferredMaterialized = playback.position == null ? true : await checkPosition(db, revisionId, playback.position);
  return {
    staged: materializedCount < visibleCount,
    sparse: true,
    rebuild: true,
    revision_id: revisionId,
    source_job_id: sourceJobId,
    visible_item_count: visibleCount,
    total_item_count: visibleCount,
    materialized_item_count: materializedCount,
    preferred_position: preferredPosition,
    preferred_materialized: preferredMaterialized,
    fact_position: playback.position,
    fact_delayed: playback.delayed,
    enrichment: {
      channel_id: channelId,
      minute_at: Math.floor(observedAt / 6e4) * 6e4,
      observed_at: observedAt,
      station_id: stationId,
      provisional_session_id: sessionId,
      queue_start_time: queueStart,
      is_paused: booleanCode(queue?.is_paused) === 1,
      host_account_id: snapshot.host_account_id ?? null,
      host_handle: snapshot.host_handle ?? null,
      broadcast_start_time: snapshot.broadcast_start_time ?? null,
      is_broadcasting: snapshot.is_broadcasting ?? null
    },
    queue_identity: compactQueueIdentity2(queue, visibleCount)
  };
}
var init_minute_rebuild_revision = __esm({
  "src/minute-rebuild-revision.js"() {
    init_minute_queue_revision_progress();
    init_minute_queue_revision_progress();
    init_minute_queue_revision_lookup();
    init_minute_queue_revision_insert();
    init_minute_facts_track_descriptor();
    init_minute_facts_store();
    __name(shouldMaterializeRebuildRevision, "shouldMaterializeRebuildRevision");
    __name(findHistoricalSession2, "findHistoricalSession");
    __name(findReusableRevision4, "findReusableRevision");
    __name(revisionProgress3, "revisionProgress");
    __name(revisionPositionExists, "revisionPositionExists");
    __name(compactQueueIdentity2, "compactQueueIdentity");
    __name(historicalPlaybackState, "historicalPlaybackState");
    __name(prepareSparseRebuildRevision, "prepareSparseRebuildRevision");
  }
});

// src/minute-revision-r2-progress.js
function chunkTracks3(env) {
  return positiveInteger(env?.DERIVE_REVISION_CHUNK_TRACKS, DEFAULT_CHUNK_TRACKS3, 20);
}
function revisionProgressObjectKey(revisionId) {
  const id = integerOrNull(revisionId);
  if (id == null || id <= 0) throw new Error("invalid revision progress identity");
  return `${KEY_PREFIX}${id}.json`;
}
function revisionR2ProgressEnabled(env) {
  return enabled(env?.REVISION_PROGRESS_R2_ENABLED) && typeof env?.PAGES_RESPONSE_R2?.get === "function" && typeof env?.PAGES_RESPONSE_R2?.put === "function";
}
function scheduledSourceTracks(tracks) {
  let playbackOffset = 0;
  let scheduleValid = true;
  return (Array.isArray(tracks) ? tracks : []).map((track, index) => {
    const duration = integerOrNull(track?.duration_ms);
    const validItem = scheduleValid && duration != null && duration > 0;
    const result = {
      position: integerOrNull(track?.position) ?? index,
      queue_track_id: integerOrNull(track?.queue_track_id),
      stationhead_track_id: integerOrNull(track?.stationhead_track_id),
      spotify_id: track?.spotify_id ?? null,
      apple_music_id: track?.apple_music_id ?? null,
      deezer_id: track?.deezer_id ?? null,
      isrc: track?.isrc ?? null,
      title: track?.title ?? null,
      artist: track?.artist ?? null,
      duration_ms: duration,
      bite_count: integerOrNull(track?.bite_count),
      playback_offset_ms: scheduleValid ? playbackOffset : null,
      schedule_valid: validItem ? 1 : 0
    };
    if (validItem) playbackOffset += duration;
    else scheduleValid = false;
    return result;
  });
}
async function loadProgressObject(r2, revisionId) {
  const key = revisionProgressObjectKey(revisionId);
  const object = await r2.get(key);
  if (!object) return null;
  const payload = typeof object.json === "function" ? await object.json() : JSON.parse(await object.text());
  if (Number(payload?.version) !== VERSION || integerOrNull(payload?.revision_id) !== integerOrNull(revisionId) || !Array.isArray(payload?.source_tracks) || !Array.isArray(payload?.items)) {
    throw new Error(`invalid revision progress object: ${key}`);
  }
  return payload;
}
async function saveProgressObject(r2, payload) {
  const key = revisionProgressObjectKey(payload.revision_id);
  await r2.put(key, JSON.stringify(payload), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
  return key;
}
async function ensureRevisionR2Progress(env, revision, sourceTracks, options = {}) {
  if (!revisionR2ProgressEnabled(env)) return { enabled: false, reason: "disabled" };
  const revisionId = integerOrNull(revision?.revision_id);
  if (revisionId == null) return { enabled: false, reason: "revision-missing" };
  const r2 = env.PAGES_RESPONSE_R2;
  const existing = await loadProgressObject(r2, revisionId);
  if (existing) {
    return {
      enabled: true,
      key: revisionProgressObjectKey(revisionId),
      materialized_item_count: existing.items.length,
      committed: integerOrNull(existing.committed_at) != null
    };
  }
  const materialized = Math.max(0, integerOrNull(options.materializedItemCount) ?? 0);
  if (materialized > 0) {
    return { enabled: false, reason: "d1-progress-exists" };
  }
  const now = integerOrNull(options.now) ?? Date.now();
  const payload = {
    version: VERSION,
    revision_id: revisionId,
    source_job_id: integerOrNull(revision?.source_job_id),
    visible_item_count: Math.max(0, integerOrNull(revision?.visible_item_count) ?? 0),
    total_item_count: Math.max(0, integerOrNull(revision?.total_item_count) ?? 0),
    preferred_position: Math.max(0, integerOrNull(revision?.preferred_position) ?? 0),
    source_tracks: scheduledSourceTracks(sourceTracks),
    items: [],
    created_at: now,
    updated_at: now,
    committed_at: null
  };
  await saveProgressObject(r2, payload);
  return {
    enabled: true,
    key: revisionProgressObjectKey(revisionId),
    materialized_item_count: 0,
    committed: false
  };
}
function priority(position, preferred) {
  if (position === preferred) return 0;
  if (position === preferred + 1) return 1;
  if (position === preferred + 2) return 2;
  return 3;
}
function nextSourceTracks(progress, limit) {
  const materialized = new Set(progress.items.map((item) => integerOrNull(item.position)));
  return progress.source_tracks.filter((track) => !materialized.has(integerOrNull(track.position))).sort((left, right) => priority(integerOrNull(left.position), progress.preferred_position) - priority(integerOrNull(right.position), progress.preferred_position) || integerOrNull(left.position) - integerOrNull(right.position)).slice(0, limit);
}
function resolvedItem(track, source) {
  return {
    position: integerOrNull(track?.position),
    track_id: integerOrNull(track?.trackId),
    queue_track_id: integerOrNull(track?.queue_track_id),
    stationhead_track_id: integerOrNull(track?.stationhead_track_id),
    isrc: track?.isrc ?? null,
    spotify_id: track?.spotify_id ?? null,
    deezer_id: track?.deezer_id ?? null,
    duration_ms: integerOrNull(track?.duration_ms),
    playback_offset_ms: integerOrNull(source?.playback_offset_ms),
    schedule_valid: Number(source?.schedule_valid || 0) === 1 ? 1 : 0,
    bite_count: integerOrNull(source?.bite_count)
  };
}
function itemStatement(db, revisionId, item) {
  return db.prepare(`INSERT INTO sh_queue_revision_items(
      revision_id,position,track_id,queue_track_id,stationhead_track_id,isrc,spotify_id,
      deezer_id,duration_ms,playback_offset_ms,schedule_valid,bite_count
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(revision_id,position) DO UPDATE SET
      track_id=excluded.track_id,queue_track_id=excluded.queue_track_id,
      stationhead_track_id=excluded.stationhead_track_id,isrc=excluded.isrc,
      spotify_id=excluded.spotify_id,deezer_id=excluded.deezer_id,
      duration_ms=excluded.duration_ms,playback_offset_ms=excluded.playback_offset_ms,
      schedule_valid=excluded.schedule_valid,bite_count=excluded.bite_count
    WHERE track_id IS NOT excluded.track_id
      OR queue_track_id IS NOT excluded.queue_track_id
      OR stationhead_track_id IS NOT excluded.stationhead_track_id
      OR isrc IS NOT excluded.isrc
      OR spotify_id IS NOT excluded.spotify_id
      OR deezer_id IS NOT excluded.deezer_id
      OR duration_ms IS NOT excluded.duration_ms
      OR playback_offset_ms IS NOT excluded.playback_offset_ms
      OR schedule_valid IS NOT excluded.schedule_valid
      OR bite_count IS NOT excluded.bite_count`).bind(
    revisionId,
    item.position,
    item.track_id,
    item.queue_track_id,
    item.stationhead_track_id,
    item.isrc,
    item.spotify_id,
    item.deezer_id,
    item.duration_ms,
    item.playback_offset_ms,
    item.schedule_valid,
    item.bite_count
  );
}
async function commitProgress(db, state, progress, now) {
  const statements = progress.items.slice().sort((left, right) => integerOrNull(left.position) - integerOrNull(right.position)).map((item) => itemStatement(db, state.revision_id, item));
  for (let offset = 0; offset < statements.length; offset += D1_BATCH_SIZE2) {
    await db.batch(statements.slice(offset, offset + D1_BATCH_SIZE2));
  }
  const materializedCount = progress.items.length;
  const coverageComplete = materializedCount >= state.total_item_count;
  await db.prepare(`UPDATE sh_queue_revisions SET
      materialized_item_count=?,coverage_complete=?,last_materialized_at=?,
      status=CASE WHEN ?>=COALESCE(source_visible_count,?) THEN 'complete' ELSE 'pending' END
    WHERE id=?`).bind(
    materializedCount,
    coverageComplete ? 1 : 0,
    now,
    materializedCount,
    state.visible_item_count,
    state.revision_id
  ).run();
}
function resultFromProgress(state, progress, selected, storage) {
  const materializedCount = progress.items.length;
  const complete = materializedCount >= state.visible_item_count;
  const coverageComplete = materializedCount >= state.total_item_count;
  const preferredResolved = progress.items.some(
    (item) => integerOrNull(item.position) === state.preferred_position
  );
  const playbackTracks = complete && preferredResolved ? progress.source_tracks.filter(
    (track) => integerOrNull(track.position) === state.preferred_position
  ) : selected;
  return {
    ...state,
    complete,
    coverage_complete: coverageComplete,
    materialized_item_count: materializedCount,
    chunk_tracks: selected.length,
    preferred_resolved: complete && preferredResolved,
    source_tracks: playbackTracks,
    storage
  };
}
async function writeRevisionR2ProgressChunk(env, revisionState, dependencies = {}) {
  if (!revisionR2ProgressEnabled(env)) throw new Error("revision R2 progress binding is missing");
  const db = env?.MINUTE_DB;
  if (!db?.prepare) throw new Error("revision R2 progress MINUTE_DB binding is missing");
  const revisionId = integerOrNull(revisionState?.revision_id);
  if (revisionId == null) throw new Error("invalid revision R2 progress state");
  const state = {
    ...revisionState,
    revision_id: revisionId,
    visible_item_count: Math.max(0, integerOrNull(revisionState?.visible_item_count) ?? 0),
    total_item_count: Math.max(
      0,
      integerOrNull(revisionState?.total_item_count) ?? integerOrNull(revisionState?.visible_item_count) ?? 0
    ),
    preferred_position: Math.max(0, integerOrNull(revisionState?.preferred_position) ?? 0)
  };
  const progress = await loadProgressObject(env.PAGES_RESPONSE_R2, revisionId);
  if (!progress) throw new Error(`revision progress object is missing: ${revisionId}`);
  if (integerOrNull(progress.committed_at) != null) {
    return resultFromProgress(state, progress, [], "r2-committed");
  }
  const selected = nextSourceTracks(progress, chunkTracks3(env));
  const observedAt = integerOrNull(state?.enrichment?.observed_at) ?? Date.now();
  const context = {
    channelId: integerOrNull(state?.enrichment?.channel_id),
    minuteAt: integerOrNull(state?.enrichment?.minute_at),
    queueTracks: state.visible_item_count,
    revisionId
  };
  const resolve = dependencies.resolveTracksBulk || resolveSparseTracks;
  const resolved = selected.length ? await resolve(db, env?.DB, selected, observedAt, context) : [];
  const sources = new Map(selected.map((track) => [integerOrNull(track.position), track]));
  const items = new Map(progress.items.map((item) => [integerOrNull(item.position), item]));
  for (const track of resolved) {
    const position = integerOrNull(track?.position);
    if (position == null) continue;
    items.set(position, resolvedItem(track, sources.get(position)));
  }
  progress.items = [...items.values()].sort((left, right) => left.position - right.position);
  progress.updated_at = Date.now();
  await saveProgressObject(env.PAGES_RESPONSE_R2, progress);
  const materializedCount = progress.items.length;
  if (!selected.length && materializedCount < state.visible_item_count) {
    throw new Error(`revision ${revisionId} R2 source is incomplete: ${materializedCount}/${state.visible_item_count}`);
  }
  if (materializedCount >= state.visible_item_count) {
    await commitProgress(db, state, progress, progress.updated_at);
    progress.committed_at = progress.updated_at;
    await saveProgressObject(env.PAGES_RESPONSE_R2, progress);
    return resultFromProgress(state, progress, selected, "d1-final");
  }
  return resultFromProgress(state, progress, selected, "r2-progress");
}
var VERSION, KEY_PREFIX, DEFAULT_CHUNK_TRACKS3, D1_BATCH_SIZE2;
var init_minute_revision_r2_progress = __esm({
  "src/minute-revision-r2-progress.js"() {
    init_minute_facts_track_descriptor();
    init_minute_sparse_track_resolution();
    init_shared_utils();
    VERSION = 1;
    KEY_PREFIX = "minute-revision-progress/v1/";
    DEFAULT_CHUNK_TRACKS3 = 1;
    D1_BATCH_SIZE2 = 35;
    __name(chunkTracks3, "chunkTracks");
    __name(revisionProgressObjectKey, "revisionProgressObjectKey");
    __name(revisionR2ProgressEnabled, "revisionR2ProgressEnabled");
    __name(scheduledSourceTracks, "scheduledSourceTracks");
    __name(loadProgressObject, "loadProgressObject");
    __name(saveProgressObject, "saveProgressObject");
    __name(ensureRevisionR2Progress, "ensureRevisionR2Progress");
    __name(priority, "priority");
    __name(nextSourceTracks, "nextSourceTracks");
    __name(resolvedItem, "resolvedItem");
    __name(itemStatement, "itemStatement");
    __name(commitProgress, "commitProgress");
    __name(resultFromProgress, "resultFromProgress");
    __name(writeRevisionR2ProgressChunk, "writeRevisionR2ProgressChunk");
  }
});

// src/minute-facts-sparse-rebuild-store.js
var minute_facts_sparse_rebuild_store_exports = {};
__export(minute_facts_sparse_rebuild_store_exports, {
  saveSparseReconstructedMinuteFact: () => saveSparseReconstructedMinuteFact,
  saveSparseReconstructedMinuteFactWithinBudget: () => saveSparseReconstructedMinuteFactWithinBudget
});
async function saveSparseReconstructedMinuteFact(env, input) {
  const db = env?.MINUTE_DB;
  if (!db) return { skipped: true, reason: "minute-db-binding-missing" };
  const snapshot = input.snapshot || {};
  const queue = input.queue || null;
  const rebuild = input.rebuild || {};
  const prepared2 = input.prepared_revision || {};
  const revisionId = integerOrNull(prepared2.revision_id);
  if (revisionId == null) throw new Error("sparse rebuild revision identity is missing");
  const mode = rebuild.mode === "carry_forward" ? "carry_forward" : "exact";
  const sourcePriority = mode === "exact" ? 90 : 85;
  const observedAt = integerOrNull(input.observedAt) ?? Date.now();
  const receivedAt = Date.now();
  const channelId = integerOrNull(snapshot.channel_id);
  if (channelId == null) return { skipped: true, reason: "channel-id-missing" };
  const stationId = integerOrNull(snapshot.station_id ?? queue?.station_id);
  const sessionId = integerOrNull(prepared2?.enrichment?.provisional_session_id);
  const position = integerOrNull(prepared2.fact_position);
  const delayed = Boolean(prepared2.fact_delayed);
  const hostId = await resolveHost(db, {
    accountId: snapshot.host_account_id,
    handle: snapshot.host_handle
  }, observedAt);
  const item = position == null ? null : await db.prepare(`SELECT
      track_id,schedule_valid,bite_count FROM sh_queue_revision_items
      WHERE revision_id=? AND position=?`).bind(revisionId, position).first();
  const trackId = integerOrNull(item?.track_id);
  let flags = FACT_QUALITY_FLAGS.LEGACY_QUALITY_REDUCED;
  const broadcasting = booleanCode(snapshot.is_broadcasting);
  if (mode === "carry_forward" || delayed) flags |= FACT_QUALITY_FLAGS.DELAYED_PAYLOAD;
  if (broadcasting === 0) flags |= FACT_QUALITY_FLAGS.OFFLINE;
  if (broadcasting !== 0 && !queue) flags |= FACT_QUALITY_FLAGS.QUEUE_MISSING;
  if (broadcasting !== 0 && queue && trackId == null) flags |= FACT_QUALITY_FLAGS.TRACK_UNKNOWN;
  if (trackId != null) flags |= FACT_QUALITY_FLAGS.TRACK_INFERRED;
  if (input.comments?.degraded) flags |= FACT_QUALITY_FLAGS.COMMENTS_DEGRADED;
  if (booleanCode(queue?.is_paused) === 1) flags |= FACT_QUALITY_FLAGS.PAUSED;
  const minuteAt = minuteBucket(observedAt);
  const fact = {
    channel_id: channelId,
    station_id: stationId,
    minute_at: minuteAt,
    observed_at: observedAt,
    received_at: receivedAt,
    source_code: MINUTE_FACT_SOURCE_CODES.live_reconstructed,
    source_priority: sourcePriority,
    source_record_id: `snapshot:${rebuild.source_snapshot_id ?? 0}:minute:${minuteAt}:${mode}`,
    collector_id: `${text(env.COLLECTOR_ID) || "cloudflare-worker"}:rebuild`,
    broadcast_session_id: sessionId,
    host_id: hostId,
    is_broadcasting: broadcasting,
    broadcast_start_time: timestampMs(snapshot.broadcast_start_time),
    listener_count: integerOrNull(snapshot.listener_count),
    online_member_count: integerOrNull(snapshot.online_member_count),
    total_member_count: integerOrNull(snapshot.total_member_count),
    guest_count: integerOrNull(snapshot.guest_count),
    reported_total_listens: integerOrNull(snapshot.total_listens),
    reported_current_stream_count: reportedStreamCount(snapshot.current_stream_count),
    queue_revision_id: revisionId,
    queue_id: integerOrNull(queue?.queue_id),
    queue_start_time: timestampMs(queue?.start_time),
    is_paused: booleanCode(queue?.is_paused) === 1 ? 1 : 0,
    queue_track_count: Array.isArray(queue?.tracks) ? queue.tracks.length : null,
    queue_available: queue ? 1 : 0,
    track_id: trackId,
    queue_position: position,
    track_detection_code: trackId == null ? TRACK_DETECTION_METHOD_CODES.unknown : TRACK_DETECTION_METHOD_CODES.queue_reconstructed,
    track_confidence: trackId == null ? 0 : mode === "exact" ? 0.75 : 0.6,
    schedule_valid: Number(item?.schedule_valid || 0),
    track_bite_count: integerOrNull(item?.bite_count),
    comment_count: integerOrNull(input.comments?.commentCount),
    comment_total: integerOrNull(input.comments?.commentTotal),
    comments_degraded: input.comments?.degraded ? 1 : 0,
    quality_score: qualityScore(flags),
    quality_flags: flags
  };
  await upsertMinuteFact(db, fact);
  return { skipped: false, fact, sessionId, revisionId };
}
function saveSparseReconstructedMinuteFactWithinBudget(env, input) {
  return saveMinuteFactWithinBudget(env, input, saveSparseReconstructedMinuteFact);
}
var init_minute_facts_sparse_rebuild_store = __esm({
  "src/minute-facts-sparse-rebuild-store.js"() {
    init_minute_facts_write_budget();
    init_minute_facts_store();
    init_minute_facts_track_descriptor();
    __name(saveSparseReconstructedMinuteFact, "saveSparseReconstructedMinuteFact");
    __name(saveSparseReconstructedMinuteFactWithinBudget, "saveSparseReconstructedMinuteFactWithinBudget");
  }
});

// src/minute-derive-router.js
function loadSparseRebuildStore() {
  sparseRebuildStorePromise ||= Promise.resolve().then(() => (init_minute_facts_sparse_rebuild_store(), minute_facts_sparse_rebuild_store_exports));
  return sparseRebuildStorePromise;
}
function loadRebuildStore() {
  rebuildStorePromise ||= Promise.resolve().then(() => (init_minute_facts_rebuild_store(), minute_facts_rebuild_store_exports));
  return rebuildStorePromise;
}
function loadFastStore() {
  fastStorePromise ||= Promise.resolve().then(() => (init_minute_facts_fast_store(), minute_facts_fast_store_exports));
  return fastStorePromise;
}
async function defaultWrite2(env, payload) {
  if (payload?.rebuild && payload?.prepared_revision?.rebuild === true) {
    const module2 = await loadSparseRebuildStore();
    return module2.saveSparseReconstructedMinuteFactWithinBudget(env, payload);
  }
  if (payload?.rebuild) {
    const module2 = await loadRebuildStore();
    return module2.saveReconstructedMinuteFactWithinBudget(env, payload);
  }
  const module = await loadFastStore();
  return module.saveOptimizedMinuteFactWithinBudget(env, payload);
}
function compactJob3(job) {
  return {
    id: integerOrNull(job?.id),
    channel_id: integerOrNull(job?.channel_id),
    minute_at: integerOrNull(job?.minute_at),
    payload_version: integerOrNull(job?.payload_version) ?? 1,
    job_kind: String(job?.job_kind || "live"),
    attempts: Math.max(1, integerOrNull(job?.attempts) ?? 1)
  };
}
async function sendStage4(env, body, dependencies = EMPTY_DEPENDENCIES, options = EMPTY_OPTIONS) {
  const message = {
    message_type: "minute-fact-derive-stage",
    message_version: 1,
    ...body
  };
  if (dependencies.sendStage) return dependencies.sendStage(message, options);
  const queue = env?.MINUTE_DERIVE_QUEUE;
  if (!queue?.send) throw new Error("MINUTE_DERIVE_QUEUE binding is missing");
  return options === EMPTY_OPTIONS ? queue.send(message, JSON_QUEUE_SEND_OPTIONS) : queue.send(message, { contentType: "json", ...options });
}
async function loadDurablePayload(env, job, dependencies = EMPTY_DEPENDENCIES) {
  if (dependencies.loadPayload) return dependencies.loadPayload(env, job);
  if (!env?.MINUTE_DB?.prepare) throw new Error("minute derive MINUTE_DB binding is missing");
  const row = await env.MINUTE_DB.prepare(`SELECT payload_json,payload_version
    FROM sh_minute_fact_jobs WHERE id=? LIMIT 1`).bind(job.id).first();
  if (!row) throw new Error(`minute fact job ${job.id} source payload is missing`);
  let payload;
  try {
    payload = JSON.parse(row.payload_json || "");
  } catch (error) {
    throw new Error(`invalid minute fact job payload: ${error?.message || error}`);
  }
  if (Number(payload?.payload_version || row.payload_version || job.payload_version || 0) !== 1) {
    throw new Error(`unsupported minute fact payload version: ${payload?.payload_version || row.payload_version}`);
  }
  return payload;
}
async function preferredPositionExists(env, revision, dependencies = EMPTY_DEPENDENCIES) {
  if (dependencies.preferredPositionExists) {
    return dependencies.preferredPositionExists(env, revision);
  }
  const position = integerOrNull(revision?.fact_position);
  const revisionId = integerOrNull(revision?.revision_id);
  if (position == null || revisionId == null) return true;
  return queueRevisionPositionExists(env?.MINUTE_DB, revisionId, position);
}
async function attachR2Progress(env, revision, payload, dependencies = EMPTY_DEPENDENCIES) {
  if (!revision?.staged || revision?.r2_progress === true) return revision;
  const ensure = dependencies.ensureRevisionR2Progress || ensureRevisionR2Progress;
  const progress = await ensure(
    env,
    revision,
    payload?.queue?.tracks,
    {
      materializedItemCount: revision.materialized_item_count,
      now: integerOrNull(payload?.observedAt) ?? Date.now()
    }
  );
  if (!progress?.enabled) return revision;
  return {
    ...revision,
    r2_progress: true,
    materialized_item_count: Number(progress.materialized_item_count || 0)
  };
}
async function processSparseLiveStart(env, body, dependencies = EMPTY_DEPENDENCIES) {
  const prepare = dependencies.prepareSparseLiveRevision || prepareSparseLiveRevision;
  let revision = await prepare(env, body.payload, {
    sourceJobId: body?.job?.id
  }, dependencies.materializer || EMPTY_DEPENDENCIES);
  revision = await attachR2Progress(env, revision, body.payload, dependencies);
  if (integerOrNull(revision?.revision_id) == null) {
    const write = dependencies.write || defaultWrite2;
    const writeDependencies = dependencies === EMPTY_DEPENDENCIES ? { stageRevision: false, write } : { ...dependencies, stageRevision: false, write };
    return processMinuteDeriveWriteStage(env, body, writeDependencies);
  }
  if (dependencies.write) {
    const result = await processMinuteDeriveWriteStage(env, body, {
      ...dependencies,
      stageRevision: false,
      write: /* @__PURE__ */ __name((activeEnv, value) => dependencies.write(activeEnv, {
        ...value,
        prepared_revision: revision
      }), "write")
    });
    if (result?.failed || !revision.staged) {
      return {
        ...result,
        revision_id: revision.revision_id,
        revision_pending: false,
        revision_complete: true
      };
    }
    await sendStage4(env, {
      stage: SPARSE_STAGE,
      job: compactJob3(body.job),
      revision,
      started_at: integerOrNull(body.started_at) ?? Date.now()
    }, dependencies);
    return {
      ...result,
      revision_id: revision.revision_id,
      revision_pending: true,
      revision_complete: false
    };
  }
  await sendStage4(env, {
    stage: LIVE_WRITE_STAGE,
    job: compactJob3(body.job),
    revision,
    started_at: integerOrNull(body.started_at) ?? Date.now()
  }, dependencies);
  return {
    event: "minute_fact_live_revision_prepared",
    processed: 0,
    failed: 0,
    pending: true,
    job_id: integerOrNull(body?.job?.id),
    revision_id: revision.revision_id,
    revision_staged: revision.staged === true,
    materialized_item_count: revision.materialized_item_count,
    visible_item_count: revision.visible_item_count
  };
}
async function processSparseLiveWrite(env, body, dependencies = EMPTY_DEPENDENCIES) {
  const job = compactJob3(body.job);
  const payload = await loadDurablePayload(env, job, dependencies);
  const write = dependencies.write || defaultWrite2;
  const writeStageDependencies = dependencies === EMPTY_DEPENDENCIES ? {
    stageRevision: false,
    write: /* @__PURE__ */ __name((activeEnv, value) => write(activeEnv, body.revision?.revision_id == null ? value : { ...value, prepared_revision: body.revision }), "write")
  } : {
    ...dependencies,
    stageRevision: false,
    write: /* @__PURE__ */ __name((activeEnv, value) => write(activeEnv, body.revision?.revision_id == null ? value : { ...value, prepared_revision: body.revision }), "write")
  };
  const result = await processMinuteDeriveWriteStage(env, {
    ...body,
    stage: "write",
    job,
    payload
  }, writeStageDependencies);
  if (result?.failed || !body.revision?.staged) {
    return body.revision?.revision_id == null ? result : {
      ...result,
      revision_id: body.revision.revision_id,
      revision_pending: false,
      revision_complete: true
    };
  }
  await sendStage4(env, {
    stage: SPARSE_STAGE,
    job,
    revision: body.revision,
    started_at: integerOrNull(body.started_at) ?? Date.now()
  }, dependencies);
  return {
    ...result,
    revision_id: body.revision.revision_id,
    revision_pending: true,
    revision_complete: false
  };
}
async function processSparseRebuildStart(env, body, dependencies = EMPTY_DEPENDENCIES) {
  const prepare = dependencies.prepareSparseRebuildRevision || prepareSparseRebuildRevision;
  let revision = await prepare(env, body.payload, {
    sourceJobId: body?.job?.id
  }, dependencies.materializer || EMPTY_DEPENDENCIES);
  revision = await attachR2Progress(env, revision, body.payload, dependencies);
  if (integerOrNull(revision?.revision_id) == null) {
    throw new Error("sparse rebuild revision preparation failed");
  }
  const needsPreferred = revision.r2_progress !== true && integerOrNull(revision.fact_position) != null && revision.preferred_materialized !== true;
  await sendStage4(env, {
    stage: revision.r2_progress === true ? SPARSE_STAGE : needsPreferred ? REBUILD_PREFERRED_STAGE : REBUILD_WRITE_STAGE,
    job: compactJob3(body.job),
    revision,
    started_at: integerOrNull(body.started_at) ?? Date.now()
  }, dependencies);
  return {
    event: "minute_fact_rebuild_revision_prepared",
    processed: 0,
    failed: 0,
    pending: true,
    job_id: integerOrNull(body?.job?.id),
    revision_id: revision.revision_id,
    preferred_pending: needsPreferred,
    materialized_item_count: revision.materialized_item_count,
    visible_item_count: revision.visible_item_count,
    progress_storage: revision.r2_progress === true ? "r2" : "d1"
  };
}
async function processSparseRebuildPreferred(env, body, dependencies = EMPTY_DEPENDENCIES) {
  const writeChunk = dependencies.writeSparseRevisionChunk || writeSparseLiveRevisionChunk;
  const result = await writeChunk(env, body.revision, dependencies.materializer || EMPTY_DEPENDENCIES);
  if (integerOrNull(body.revision.fact_position) != null && !result.preferred_resolved) {
    if (!await preferredPositionExists(env, body.revision, dependencies)) {
      throw new Error(`rebuild revision ${body.revision.revision_id} preferred position is unavailable`);
    }
  }
  const revision = {
    ...body.revision,
    materialized_item_count: result.materialized_item_count,
    preferred_materialized: true
  };
  await sendStage4(env, {
    stage: REBUILD_WRITE_STAGE,
    job: compactJob3(body.job),
    revision,
    started_at: integerOrNull(body.started_at) ?? Date.now()
  }, dependencies);
  return {
    event: "minute_fact_rebuild_preferred_materialized",
    processed: 0,
    failed: 0,
    pending: true,
    job_id: integerOrNull(body?.job?.id),
    revision_id: result.revision_id,
    chunk_tracks: result.chunk_tracks,
    materialized_item_count: result.materialized_item_count
  };
}
async function processSparseRebuildWrite(env, body, dependencies = EMPTY_DEPENDENCIES) {
  const job = compactJob3(body.job);
  const payload = await loadDurablePayload(env, job, dependencies);
  const write = dependencies.write || defaultWrite2;
  const writeStageDependencies = dependencies === EMPTY_DEPENDENCIES ? {
    stageRevision: false,
    write: /* @__PURE__ */ __name((activeEnv, value) => write(activeEnv, {
      ...value,
      prepared_revision: body.revision
    }), "write")
  } : {
    ...dependencies,
    stageRevision: false,
    write: /* @__PURE__ */ __name((activeEnv, value) => write(activeEnv, {
      ...value,
      prepared_revision: body.revision
    }), "write")
  };
  const result = await processMinuteDeriveWriteStage(env, {
    ...body,
    stage: "write",
    job,
    payload
  }, writeStageDependencies);
  if (result?.failed) return result;
  const materialized = Math.max(0, integerOrNull(body.revision.materialized_item_count) ?? 0);
  const visible = Math.max(0, integerOrNull(body.revision.visible_item_count) ?? 0);
  const revisionPending = materialized < visible;
  if (revisionPending) {
    await sendStage4(env, {
      stage: SPARSE_STAGE,
      job,
      revision: body.revision,
      started_at: integerOrNull(body.started_at) ?? Date.now()
    }, dependencies);
  }
  return {
    ...result,
    revision_id: body.revision.revision_id,
    revision_pending: revisionPending,
    revision_complete: !revisionPending
  };
}
function compactPlaybackQueue2(revision, result) {
  const sourceTracks = result.source_tracks || EMPTY_TRACKS2;
  const trackCount = sourceTracks.length;
  const tracks = new Array(trackCount);
  for (let index = 0; index < trackCount; index += 1) {
    const track = sourceTracks[index];
    tracks[index] = {
      position: integerOrNull(track?.position),
      queue_track_id: integerOrNull(track?.queue_track_id),
      stationhead_track_id: integerOrNull(track?.stationhead_track_id),
      spotify_id: track?.spotify_id ?? null,
      apple_music_id: track?.apple_music_id ?? null,
      deezer_id: track?.deezer_id ?? null,
      isrc: track?.isrc ?? null,
      duration_ms: integerOrNull(track?.duration_ms),
      bite_count: integerOrNull(track?.bite_count)
    };
  }
  return {
    ...revision.queue_identity,
    materialized_track_count: result.materialized_item_count,
    tracks
  };
}
async function refreshPreferredPlayback(env, revision, result, dependencies = EMPTY_DEPENDENCIES) {
  if (!result?.preferred_resolved || revision?.rebuild === true) return false;
  const message = {
    message_type: "minute-fact-enrichment",
    message_version: 1,
    stage: "playback",
    ...revision.enrichment,
    revision_id: revision.revision_id,
    queue: compactPlaybackQueue2(revision, result)
  };
  if (dependencies.sendEnrichment) {
    await dependencies.sendEnrichment(message);
    return true;
  }
  const queue = env?.MINUTE_ENRICHMENT_QUEUE;
  if (!queue?.send) return false;
  await queue.send(message, JSON_QUEUE_SEND_OPTIONS);
  return true;
}
async function processSparseChunk(env, body, dependencies = EMPTY_DEPENDENCIES) {
  const writeChunk = body.revision?.r2_progress === true ? dependencies.writeRevisionR2ProgressChunk || writeRevisionR2ProgressChunk : dependencies.writeSparseRevisionChunk || writeSparseLiveRevisionChunk;
  const result = await writeChunk(env, body.revision, dependencies.materializer || EMPTY_DEPENDENCIES);
  const playbackRefreshEnqueued = await refreshPreferredPlayback(
    env,
    body.revision,
    result,
    dependencies
  );
  const revision = {
    ...body.revision,
    materialized_item_count: result.materialized_item_count,
    coverage_complete: result.coverage_complete
  };
  let continuationPending = false;
  if (!result.complete) {
    const configured = body.revision?.rebuild === true ? integerOrNull(env?.DERIVE_REBUILD_REVISION_INTERVAL_SECONDS) ?? 1 : integerOrNull(env?.DERIVE_REVISION_INTERVAL_SECONDS) ?? 60;
    const delaySeconds = Math.max(1, Math.min(3600, configured));
    await sendStage4(env, {
      stage: SPARSE_STAGE,
      job: compactJob3(body.job),
      revision,
      started_at: integerOrNull(body.started_at) ?? Date.now()
    }, dependencies, { delaySeconds });
    continuationPending = true;
  } else if (body.revision?.rebuild === true && body.revision?.r2_progress === true) {
    await sendStage4(env, {
      stage: REBUILD_WRITE_STAGE,
      job: compactJob3(body.job),
      revision,
      started_at: integerOrNull(body.started_at) ?? Date.now()
    }, dependencies);
    continuationPending = true;
  }
  return {
    event: "minute_fact_revision_materialized",
    processed: result.complete && !continuationPending ? 1 : 0,
    failed: 0,
    pending: continuationPending,
    job_id: integerOrNull(body?.job?.id),
    revision_id: result.revision_id,
    chunk_tracks: result.chunk_tracks,
    materialized_item_count: result.materialized_item_count,
    visible_item_count: result.visible_item_count,
    total_item_count: result.total_item_count,
    coverage_complete: result.coverage_complete,
    progress_storage: result.storage || (body.revision?.r2_progress ? "r2" : "d1"),
    playback_refresh_enqueued: playbackRefreshEnqueued
  };
}
function processMinuteDeriveMessage2(env, body, dependencies = EMPTY_DEPENDENCIES) {
  if (body?.message_type !== "minute-fact-derive-stage") {
    return processMinuteDeriveMessage(env, body, dependencies);
  }
  const version = body.message_version;
  if (version !== 1 && Number(version) !== 1) {
    return processMinuteDeriveMessage(env, body, dependencies);
  }
  const stage = body.stage;
  if (stage === "write") {
    if (shouldMaterializeRebuildRevision(env, body.payload)) {
      return processSparseRebuildStart(env, body, dependencies);
    }
    if (shouldMaterializeLiveRevision(env, body.payload)) {
      return processSparseLiveStart(env, body, dependencies);
    }
    return processMinuteDeriveMessage(env, body, dependencies);
  }
  const revision = body.revision;
  if (stage === LIVE_WRITE_STAGE && revision?.rebuild !== true) {
    return processSparseLiveWrite(env, body, dependencies);
  }
  if (revision?.sparse !== true) return processMinuteDeriveMessage(env, body, dependencies);
  if (stage === REBUILD_PREFERRED_STAGE && revision.rebuild === true) {
    return processSparseRebuildPreferred(env, body, dependencies);
  }
  if (stage === REBUILD_WRITE_STAGE && revision.rebuild === true) {
    return processSparseRebuildWrite(env, body, dependencies);
  }
  if (stage === SPARSE_STAGE) return processSparseChunk(env, body, dependencies);
  return processMinuteDeriveMessage(env, body, dependencies);
}
var SPARSE_STAGE, LIVE_WRITE_STAGE, REBUILD_PREFERRED_STAGE, REBUILD_WRITE_STAGE, EMPTY_OPTIONS, EMPTY_TRACKS2, sparseRebuildStorePromise, rebuildStorePromise, fastStorePromise;
var init_minute_derive_router = __esm({
  "src/minute-derive-router.js"() {
    init_minute_queue_revision_progress();
    init_minute_derive_queue();
    init_minute_revision_materializer();
    init_minute_rebuild_revision();
    init_minute_revision_r2_progress();
    init_minute_facts_track_descriptor();
    init_shared_utils();
    SPARSE_STAGE = "revision-materialize";
    LIVE_WRITE_STAGE = "live-write";
    REBUILD_PREFERRED_STAGE = "rebuild-preferred";
    REBUILD_WRITE_STAGE = "rebuild-write";
    EMPTY_OPTIONS = Object.freeze({});
    EMPTY_TRACKS2 = Object.freeze([]);
    __name(loadSparseRebuildStore, "loadSparseRebuildStore");
    __name(loadRebuildStore, "loadRebuildStore");
    __name(loadFastStore, "loadFastStore");
    __name(defaultWrite2, "defaultWrite");
    __name(compactJob3, "compactJob");
    __name(sendStage4, "sendStage");
    __name(loadDurablePayload, "loadDurablePayload");
    __name(preferredPositionExists, "preferredPositionExists");
    __name(attachR2Progress, "attachR2Progress");
    __name(processSparseLiveStart, "processSparseLiveStart");
    __name(processSparseLiveWrite, "processSparseLiveWrite");
    __name(processSparseRebuildStart, "processSparseRebuildStart");
    __name(processSparseRebuildPreferred, "processSparseRebuildPreferred");
    __name(processSparseRebuildWrite, "processSparseRebuildWrite");
    __name(compactPlaybackQueue2, "compactPlaybackQueue");
    __name(refreshPreferredPlayback, "refreshPreferredPlayback");
    __name(processSparseChunk, "processSparseChunk");
    __name(processMinuteDeriveMessage2, "processMinuteDeriveMessage");
  }
});

// src/minute-derive-entry.js
var minute_derive_entry_exports = {};
__export(minute_derive_entry_exports, {
  LIVE_DERIVE_QUEUE_NAME: () => LIVE_DERIVE_QUEUE_NAME,
  REBUILD_DERIVE_QUEUE_NAME: () => REBUILD_DERIVE_QUEUE_NAME,
  activeDeriveEnv: () => activeDeriveEnv,
  default: () => minute_derive_entry_default,
  processMinuteDeriveBatch: () => processMinuteDeriveBatch,
  refreshSparseRevisionContinuation: () => refreshSparseRevisionContinuation,
  retireUnavailableRevisionSource: () => retireUnavailableRevisionSource,
  shouldLogMinuteDeriveResult: () => shouldLogMinuteDeriveResult,
  staleUnavailableRevisionSource: () => staleUnavailableRevisionSource,
  transientQueueOverload: () => transientQueueOverload
});
function shouldLogMinuteDeriveResult(result) {
  if (Number(result?.failed || 0) > 0 || result?.terminal === true || result?.reason) return true;
  const identity = Number(result?.job_id ?? result?.revision_id);
  if (!Number.isFinite(identity)) return false;
  return Math.abs(Math.trunc(identity)) % SUCCESS_LOG_SAMPLE_MODULUS2 === 0;
}
function logMinuteDeriveResult(result, queueName = null) {
  if (!shouldLogMinuteDeriveResult(result)) return;
  console.log(JSON.stringify({
    event: result?.event || "minute_derive_completed",
    processed: result?.processed ?? 0,
    failed: result?.failed ?? 0,
    pending: result?.pending === true,
    terminal: result?.terminal === true,
    job_id: result?.job_id ?? null,
    revision_id: result?.revision_id ?? null,
    derive_queue: queueName
  }));
}
function scopedDeriveEnv(base, continuation, chunkTracks4 = null) {
  const active = Object.create(base || null);
  if (continuation) {
    Object.defineProperty(active, "MINUTE_DERIVE_QUEUE", {
      value: continuation,
      enumerable: false,
      configurable: true
    });
  }
  if (chunkTracks4 != null) {
    Object.defineProperty(active, "DERIVE_REVISION_CHUNK_TRACKS", {
      value: chunkTracks4,
      enumerable: false,
      configurable: true
    });
  }
  return active;
}
function deriveEnvironmentSet(env) {
  const cached = activeDeriveEnvs.get(env);
  if (cached) return cached;
  const base = withMinuteD1WriteThrottling(env);
  const rebuildQueue = env?.MINUTE_DERIVE_QUEUE;
  const liveQueue = env?.MINUTE_LIVE_DERIVE_QUEUE || rebuildQueue;
  const configuredChunkTracks = Math.max(
    1,
    Math.min(MAX_LIVE_REVISION_CHUNK_TRACKS, integer(env?.DERIVE_REVISION_CHUNK_TRACKS) ?? 1)
  );
  const environments = {
    live: scopedDeriveEnv(base, liveQueue, configuredChunkTracks),
    rebuild: scopedDeriveEnv(base, rebuildQueue),
    fallback: scopedDeriveEnv(base, liveQueue)
  };
  activeDeriveEnvs.set(env, environments);
  return environments;
}
function activeDeriveEnv(batch, env) {
  const sourceQueue = String(batch?.queue || "");
  const environments = deriveEnvironmentSet(env);
  if (sourceQueue === LIVE_DERIVE_QUEUE_NAME) return environments.live;
  if (sourceQueue === REBUILD_DERIVE_QUEUE_NAME) return environments.rebuild;
  return environments.fallback;
}
function importInProgress(error) {
  return /currently processing a long-running import/i.test(String(error?.message || error));
}
function transientQueueOverload(error) {
  return QUEUE_OVERLOAD_ERROR.test(String(error?.message || error));
}
function sourcePayloadUnavailable(error) {
  return SOURCE_PAYLOAD_ERROR.test(String(error?.message || error));
}
function revisionMaterializationMessage(body) {
  return body?.message_type === "minute-fact-derive-stage" && body?.stage === "revision-materialize";
}
function directLiveMessage(body) {
  return body?.message_type === MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_TYPE;
}
async function processDirectLiveMessage(env, body, dependencies = {}) {
  const message = parseDirectLiveMinuteDeriveMessage(body);
  const write = dependencies.writeDirectLive || saveOptimizedMinuteFactWithinBudget;
  await write(env, message.payload);
  return {
    event: "minute_fact_live_direct",
    processed: 1,
    processed_live: 1,
    processed_rebuild: 0,
    failed: 0,
    direct: true,
    job_id: message.job_id
  };
}
function revisionSourceStartedAt(body) {
  return integer(body?.started_at) ?? integer(body?.revision?.enrichment?.observed_at) ?? integer(body?.job?.minute_at);
}
function staleUnavailableRevisionSource(body, now = Date.now(), graceMs = SOURCE_PAYLOAD_GRACE_MS) {
  if (!revisionMaterializationMessage(body)) return false;
  const startedAt = revisionSourceStartedAt(body);
  const grace = Math.max(6e4, integer(graceMs) ?? SOURCE_PAYLOAD_GRACE_MS);
  return startedAt != null && now - startedAt >= grace;
}
async function retireUnavailableRevisionSource(env, body, now = Date.now()) {
  const revisionId = integer(body?.revision?.revision_id);
  const sourceJobId = integer(body?.revision?.source_job_id);
  const staleVisibleItemCount = integer(body?.revision?.visible_item_count);
  const db = env?.MINUTE_DB;
  if (revisionId == null || sourceJobId == null || staleVisibleItemCount == null || !db?.prepare) return false;
  if (!staleUnavailableRevisionSource(body, now)) return false;
  const result = await db.prepare(`UPDATE sh_queue_revisions SET
      source_visible_count=COALESCE(materialized_item_count,0),
      status='complete',
      coverage_complete=CASE
        WHEN COALESCE(materialized_item_count,0)>=COALESCE(item_count,0) THEN 1 ELSE 0 END,
      last_materialized_at=?
    WHERE id=? AND source_job_id=?
      AND COALESCE(materialized_item_count,0)<COALESCE(source_visible_count,0)
      AND COALESCE(source_visible_count,0)<=?`).bind(now, revisionId, sourceJobId, Math.max(0, staleVisibleItemCount)).run();
  if (Number(result?.meta?.changes || 0) > 0) return true;
  const row = await db.prepare(`SELECT source_job_id,source_visible_count,
      materialized_item_count,status
    FROM sh_queue_revisions WHERE id=? LIMIT 1`).bind(revisionId).first();
  return integer(row?.source_job_id) === sourceJobId && String(row?.status || "") === "complete" && Math.max(0, integer(row?.source_visible_item_count) ?? integer(row?.source_visible_count) ?? 0) <= Math.max(0, integer(row?.materialized_item_count) ?? 0);
}
async function refreshSparseRevisionContinuation(env, body) {
  const revisionId = integer(body?.revision?.revision_id);
  const db = env?.MINUTE_DB;
  const queue = env?.MINUTE_DERIVE_QUEUE;
  if (revisionId == null || !db?.prepare || !queue?.send) return false;
  const row = await db.prepare(`SELECT source_job_id,source_visible_count,item_count,
      materialized_item_count,coverage_complete
    FROM sh_queue_revisions WHERE id=? LIMIT 1`).bind(revisionId).first();
  const sourceJobId = integer(row?.source_job_id);
  const visibleItemCount = integer(row?.source_visible_count);
  if (sourceJobId == null || visibleItemCount == null) return false;
  const current = body.revision || {};
  const totalItemCount = Math.max(
    visibleItemCount,
    integer(row?.item_count) ?? integer(current.total_item_count) ?? visibleItemCount
  );
  const materializedItemCount = Math.max(0, integer(row?.materialized_item_count) ?? 0);
  const changed = sourceJobId !== integer(current.source_job_id) || visibleItemCount !== integer(current.visible_item_count) || materializedItemCount !== integer(current.materialized_item_count);
  if (!changed && materializedItemCount < visibleItemCount) return false;
  await queue.send({
    ...body,
    revision: {
      ...current,
      source_job_id: sourceJobId,
      visible_item_count: visibleItemCount,
      total_item_count: totalItemCount,
      materialized_item_count: materializedItemCount,
      coverage_complete: Number(row?.coverage_complete || 0) === 1
    }
  }, JSON_QUEUE_SEND_OPTIONS2);
  return true;
}
async function processOneMinuteDeriveMessage(message, activeEnv, queueName, dependencies = {}) {
  const processMessage = dependencies.processMessage || processMinuteDeriveMessage2;
  const refreshContinuation = dependencies.refreshContinuation || refreshSparseRevisionContinuation;
  const retireSource = dependencies.retireUnavailableSource || retireUnavailableRevisionSource;
  try {
    const result = directLiveMessage(message.body) ? await processDirectLiveMessage(activeEnv, message.body, dependencies) : await processMessage(activeEnv, message.body);
    logMinuteDeriveResult(result, queueName);
    if (result?.failed && !result.terminal && result.retry_message !== false) {
      const retryDelayMs2 = result.retry_delay_ms;
      const delaySeconds = typeof retryDelayMs2 === "number" && Number.isFinite(retryDelayMs2) ? Math.max(1, Math.ceil(retryDelayMs2 / 1e3)) : 60;
      message.retry(delaySeconds === 60 ? RETRY_60_SECONDS5 : { delaySeconds });
    } else {
      message.ack();
    }
  } catch (error) {
    const unavailable2 = sourcePayloadUnavailable(error);
    if (unavailable2 && await refreshContinuation(activeEnv, message.body).catch(() => false)) {
      console.warn(JSON.stringify({
        event: "minute_derive_revision_continuation_refreshed",
        derive_queue: queueName,
        revision_id: integer(message.body?.revision?.revision_id)
      }));
      message.ack();
      return;
    }
    if (unavailable2 && await retireSource(activeEnv, message.body).catch(() => false)) {
      console.warn(JSON.stringify({
        event: "minute_derive_revision_source_retired",
        derive_queue: queueName,
        revision_id: integer(message.body?.revision?.revision_id),
        source_job_id: integer(message.body?.revision?.source_job_id),
        materialized_item_count: integer(message.body?.revision?.materialized_item_count) ?? 0,
        reason: "source-payload-unavailable"
      }));
      message.ack();
      return;
    }
    const importing = importInProgress(error);
    const overloaded = transientQueueOverload(error);
    const detail = {
      event: importing ? "minute_derive_import_deferred" : overloaded ? "minute_derive_queue_overloaded" : unavailable2 ? "minute_derive_revision_source_waiting" : "minute_derive_message_failed",
      derive_queue: queueName,
      error: String(error?.message || error).slice(0, 800)
    };
    if (importing || overloaded || unavailable2) console.warn(JSON.stringify(detail));
    else console.error(JSON.stringify(detail));
    if (error?.code === "MINUTE_DERIVE_INVALID_TRIGGER") message.ack();
    else message.retry(RETRY_60_SECONDS5);
  }
}
async function processMinuteDeriveBatch(batch, env, dependencies = {}) {
  const messages = batch?.messages;
  if (!messages?.length) return;
  const activeEnv = activeDeriveEnv(batch, env);
  const queueName = batch?.queue || null;
  const containsRevisionMaterialization = messages.length > 1 && messages.some((message) => revisionMaterializationMessage(message?.body));
  const processingEnv = containsRevisionMaterialization ? scopedDeriveEnv(activeEnv, null, 1) : activeEnv;
  for (const message of messages) {
    await processOneMinuteDeriveMessage(message, processingEnv, queueName, dependencies);
  }
}
var LIVE_DERIVE_QUEUE_NAME, REBUILD_DERIVE_QUEUE_NAME, RETRY_60_SECONDS5, SUCCESS_LOG_SAMPLE_MODULUS2, MAX_LIVE_REVISION_CHUNK_TRACKS, SOURCE_PAYLOAD_GRACE_MS, JSON_QUEUE_SEND_OPTIONS2, SOURCE_PAYLOAD_ERROR, QUEUE_OVERLOAD_ERROR, activeDeriveEnvs, minute_derive_entry_default;
var init_minute_derive_entry = __esm({
  "src/minute-derive-entry.js"() {
    init_minute_d1_write_throttle();
    init_minute_derive_router();
    init_minute_facts_fast_store();
    init_minute_derive_trigger();
    init_shared_utils();
    LIVE_DERIVE_QUEUE_NAME = "stationhead-minute-live-derive";
    REBUILD_DERIVE_QUEUE_NAME = "stationhead-minute-derive";
    RETRY_60_SECONDS5 = Object.freeze({ delaySeconds: 60 });
    SUCCESS_LOG_SAMPLE_MODULUS2 = 16;
    MAX_LIVE_REVISION_CHUNK_TRACKS = 1;
    SOURCE_PAYLOAD_GRACE_MS = 5 * 6e4;
    JSON_QUEUE_SEND_OPTIONS2 = Object.freeze({ contentType: "json", delaySeconds: 1 });
    SOURCE_PAYLOAD_ERROR = /queue revision \d+ source payload is unavailable or incomplete/i;
    QUEUE_OVERLOAD_ERROR = /queue is overloaded|\(10250\)/i;
    activeDeriveEnvs = /* @__PURE__ */ new WeakMap();
    __name(shouldLogMinuteDeriveResult, "shouldLogMinuteDeriveResult");
    __name(logMinuteDeriveResult, "logMinuteDeriveResult");
    __name(scopedDeriveEnv, "scopedDeriveEnv");
    __name(deriveEnvironmentSet, "deriveEnvironmentSet");
    __name(activeDeriveEnv, "activeDeriveEnv");
    __name(importInProgress, "importInProgress");
    __name(transientQueueOverload, "transientQueueOverload");
    __name(sourcePayloadUnavailable, "sourcePayloadUnavailable");
    __name(revisionMaterializationMessage, "revisionMaterializationMessage");
    __name(directLiveMessage, "directLiveMessage");
    __name(processDirectLiveMessage, "processDirectLiveMessage");
    __name(revisionSourceStartedAt, "revisionSourceStartedAt");
    __name(staleUnavailableRevisionSource, "staleUnavailableRevisionSource");
    __name(retireUnavailableRevisionSource, "retireUnavailableRevisionSource");
    __name(refreshSparseRevisionContinuation, "refreshSparseRevisionContinuation");
    __name(processOneMinuteDeriveMessage, "processOneMinuteDeriveMessage");
    __name(processMinuteDeriveBatch, "processMinuteDeriveBatch");
    minute_derive_entry_default = {
      queue: processMinuteDeriveBatch
    };
  }
});

// src/minute-pipeline-entry.js
var minute_pipeline_entry_exports = {};
__export(minute_pipeline_entry_exports, {
  LIVE_DERIVE_QUEUE_NAME: () => LIVE_DERIVE_QUEUE_NAME2,
  MINUTE_FACTS_QUEUE_NAME: () => MINUTE_FACTS_QUEUE_NAME,
  REBUILD_DERIVE_QUEUE_NAME: () => REBUILD_DERIVE_QUEUE_NAME2,
  acknowledgeDisabledHistoricalDerive: () => acknowledgeDisabledHistoricalDerive,
  acknowledgeDisabledRepairWork: () => acknowledgeDisabledRepairWork,
  budgetedLiveCompleteBatch: () => budgetedLiveCompleteBatch,
  budgetedLiveRevisionBatch: () => budgetedLiveRevisionBatch,
  budgetedLiveTriggerBatch: () => budgetedLiveTriggerBatch,
  budgetedLiveWriteBatch: () => budgetedLiveWriteBatch,
  default: () => minute_pipeline_entry_default,
  processMinutePipelineBatch: () => processMinutePipelineBatch,
  rebuildTriggerBatch: () => rebuildTriggerBatch,
  rebuildWorkBatch: () => rebuildWorkBatch,
  repairWorkBatch: () => repairWorkBatch,
  singleMessageBatch: () => singleMessageBatch
});
async function processDeriveBatch(batch, env, dependencies) {
  const derive = await (deriveModulePromise ||= Promise.resolve().then(() => (init_minute_derive_entry(), minute_derive_entry_exports)));
  return derive.processMinuteDeriveBatch(batch, env, dependencies);
}
function singleMessageBatch(batch, message) {
  const scoped = Object.create(batch || null);
  Object.defineProperties(scoped, {
    queue: { value: batch?.queue, enumerable: true },
    messages: { value: [message], enumerable: true }
  });
  return scoped;
}
function positiveInteger9(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && Math.trunc(parsed) > 0 ? Math.trunc(parsed) : null;
}
function liveRevisionMaterializationEnabled2(env = {}) {
  const value = env?.LIVE_REVISION_MATERIALIZATION_ENABLED;
  if (value == null || value === "") return false;
  return !["0", "false", "no", "off"].includes(String(value).trim().toLowerCase());
}
function triggerBatchKind(batch, jobKind) {
  return (batch?.messages || []).some((message) => {
    const body = message?.body;
    return body?.message_type === "minute-fact-derive" && Number(body?.message_version) === 1 && String(body?.job_kind || "live") === jobKind;
  });
}
function repairWorkMessage(body) {
  return String(body?.job_kind || "") === "repair" || String(body?.job?.job_kind || "") === "repair" || body?.payload?.rebuild?.repair === true || Boolean(body?.payload?.rebuild?.repair_key);
}
function repairWorkBatch(batch) {
  return (batch?.messages || []).some((message) => repairWorkMessage(message?.body));
}
function rebuildWorkMessage(body) {
  const rebuild = body?.payload?.rebuild;
  return String(body?.job_kind || "") === "rebuild" || String(body?.job?.job_kind || "") === "rebuild" || body?.revision?.rebuild === true || rebuild === true || Boolean(rebuild) && rebuild?.repair !== true;
}
function rebuildWorkBatch(batch) {
  return (batch?.messages || []).some((message) => rebuildWorkMessage(message?.body));
}
async function retireRepairJob(env, body, now) {
  const db = env?.MINUTE_DB;
  if (!db?.prepare) return false;
  const jobId = positiveInteger9(body?.job?.id);
  let result;
  if (jobId != null) {
    result = await db.prepare(`UPDATE sh_minute_fact_jobs SET
        status='done',payload_json='{}',payload_clearable=0,lease_until=NULL,
        processed_at=COALESCE(processed_at,?),last_error=?,updated_at=?
      WHERE id=? AND job_kind='repair' AND status IN ('pending','processing','dead')`).bind(now, REPAIR_RETIRED_ERROR, now, jobId).run();
  } else {
    const channelId = positiveInteger9(body?.channel_id);
    const minuteAt = Number(body?.minute_at);
    if (channelId == null || !Number.isFinite(minuteAt)) return false;
    result = await db.prepare(`UPDATE sh_minute_fact_jobs SET
        status='done',payload_json='{}',payload_clearable=0,lease_until=NULL,
        processed_at=COALESCE(processed_at,?),last_error=?,updated_at=?
      WHERE channel_id=? AND minute_at=? AND job_kind='repair'
        AND status IN ('pending','processing','dead')`).bind(now, REPAIR_RETIRED_ERROR, now, channelId, Math.trunc(minuteAt)).run();
  }
  const repairKey = String(body?.payload?.rebuild?.repair_key || "").trim();
  if (repairKey) {
    await db.prepare(`UPDATE sh_minute_fact_repairs SET
        status='retired',last_error=COALESCE(last_error,?),updated_at=?
      WHERE repair_key=? AND status IN ('detected','queued')`).bind(REPAIR_RETIRED_ERROR, now, repairKey).run();
  }
  return Number(result?.meta?.changes || 0) > 0;
}
async function acknowledgeDisabledRepairWork(batch, env) {
  const now = Date.now();
  let retired = 0;
  for (const message of batch?.messages || []) {
    if (await retireRepairJob(env, message?.body, now)) retired += 1;
    message.ack();
  }
  const result = {
    event: "minute_repair_derive_retired",
    skipped: true,
    reason: "repair-actions-owned",
    messages: batch?.messages?.length || 0,
    retired
  };
  console.log(JSON.stringify(result));
  return result;
}
function acknowledgeDisabledHistoricalDerive(batch) {
  for (const message of batch?.messages || []) message.ack();
  const result = {
    event: "minute_historical_derive_retired",
    skipped: true,
    messages: batch?.messages?.length || 0,
    reason: "rebuild-actions-owned"
  };
  console.log(JSON.stringify(result));
  return result;
}
function budgetedLiveTriggerBatch(batch, env) {
  return !liveRevisionMaterializationEnabled2(env) && triggerBatchKind(batch, "live");
}
function rebuildTriggerBatch(batch) {
  return triggerBatchKind(batch, "rebuild");
}
function budgetedLiveRevisionBatch(batch, env) {
  if (liveRevisionMaterializationEnabled2(env)) return false;
  const messages = batch?.messages || [];
  return messages.length > 0 && messages.every((message) => budgetedLiveRevisionMessage(message?.body));
}
function budgetedLiveWriteBatch(batch, env) {
  if (liveRevisionMaterializationEnabled2(env)) return false;
  const messages = batch?.messages || [];
  return messages.length > 0 && messages.every((message) => {
    const body = message?.body;
    const jobKind = String(body?.job?.job_kind || "live");
    return body?.message_type === "minute-fact-derive-stage" && Number(body?.message_version) === 1 && (body?.stage === "write" || body?.stage === "budget-live-write") && positiveInteger9(body?.job?.id) != null && jobKind === "live" && body?.payload?.rebuild !== true && body?.payload?.rebuild?.repair !== true;
  });
}
function budgetedLiveCompleteBatch(batch, env) {
  if (liveRevisionMaterializationEnabled2(env)) return false;
  const messages = batch?.messages || [];
  return messages.length > 0 && messages.every((message) => budgetedLiveCompleteMessage(message?.body));
}
async function processMinutePipelineBatch(batch, env, ctx, dependencies = EMPTY_DEPENDENCIES) {
  const queueName = String(batch?.queue || "");
  const messages = Array.from(batch?.messages || []);
  if (messages.length > 1) {
    console.warn(JSON.stringify({
      event: "minute_pipeline_batch_split",
      queue: queueName || "missing",
      messages: messages.length
    }));
    const results = [];
    for (const message of messages) {
      results.push(await processMinutePipelineBatch(
        singleMessageBatch(batch, message),
        env,
        ctx,
        dependencies
      ));
    }
    return {
      event: "minute_pipeline_batch_split_completed",
      queue: queueName,
      messages: messages.length,
      results
    };
  }
  if (queueName === MINUTE_FACTS_QUEUE_NAME) {
    const consume = dependencies.consumeMinuteQueue || consumeMinuteQueue;
    return consume(batch, env, ctx);
  }
  if ((queueName === REBUILD_DERIVE_QUEUE_NAME2 || queueName === LIVE_DERIVE_QUEUE_NAME2) && repairWorkBatch(batch)) {
    return acknowledgeDisabledRepairWork(batch, env);
  }
  if (queueName === REBUILD_DERIVE_QUEUE_NAME2) {
    return acknowledgeDisabledHistoricalDerive(batch);
  }
  if (queueName === LIVE_DERIVE_QUEUE_NAME2 && (rebuildTriggerBatch(batch) || rebuildWorkBatch(batch))) {
    return acknowledgeDisabledHistoricalDerive(batch);
  }
  if (queueName === LIVE_DERIVE_QUEUE_NAME2 && budgetedLiveTriggerBatch(batch, env)) {
    const run = dependencies.processBudgetedLiveTriggerBatch || processBudgetedLiveTriggerBatch;
    return run(batch, env, dependencies.liveTrigger);
  }
  if (queueName === LIVE_DERIVE_QUEUE_NAME2 && budgetedLiveRevisionBatch(batch, env)) {
    const run = dependencies.processBudgetedLiveRevisionBatch || processBudgetedLiveRevisionBatch;
    return run(batch, env, dependencies.liveRevision);
  }
  if (queueName === LIVE_DERIVE_QUEUE_NAME2 && budgetedLiveWriteBatch(batch, env)) {
    const run = dependencies.processBudgetedLiveWriteBatch || processBudgetedLiveWriteBatch;
    return run(batch, env, dependencies.liveWrite);
  }
  if (queueName === LIVE_DERIVE_QUEUE_NAME2 && budgetedLiveCompleteBatch(batch, env)) {
    const run = dependencies.processBudgetedLiveCompleteBatch || processBudgetedLiveCompleteBatch;
    return run(batch, env, dependencies.liveComplete);
  }
  if (queueName === LIVE_DERIVE_QUEUE_NAME2) {
    const run = dependencies.processMinuteDeriveBatch;
    if (run) return run(batch, env, dependencies.derive);
    return processDeriveBatch(batch, env, dependencies.derive);
  }
  throw new Error(`Unsupported minute pipeline queue: ${queueName || "missing"}`);
}
var LIVE_DERIVE_QUEUE_NAME2, REBUILD_DERIVE_QUEUE_NAME2, MINUTE_FACTS_QUEUE_NAME, REPAIR_RETIRED_ERROR, deriveModulePromise, minute_pipeline_entry_default;
var init_minute_pipeline_entry = __esm({
  "src/minute-pipeline-entry.js"() {
    init_minute_live_complete_budget_entry();
    init_minute_live_revision_budget_entry();
    init_minute_live_trigger_budget_entry();
    init_minute_live_write_budget_entry();
    init_minute_production_entry();
    init_shared_utils();
    LIVE_DERIVE_QUEUE_NAME2 = "stationhead-minute-live-derive";
    REBUILD_DERIVE_QUEUE_NAME2 = "stationhead-minute-derive";
    MINUTE_FACTS_QUEUE_NAME = "stationhead-buddies-facts";
    REPAIR_RETIRED_ERROR = "retired-repair-message-after-actions-migration";
    deriveModulePromise = null;
    __name(processDeriveBatch, "processDeriveBatch");
    __name(singleMessageBatch, "singleMessageBatch");
    __name(positiveInteger9, "positiveInteger");
    __name(liveRevisionMaterializationEnabled2, "liveRevisionMaterializationEnabled");
    __name(triggerBatchKind, "triggerBatchKind");
    __name(repairWorkMessage, "repairWorkMessage");
    __name(repairWorkBatch, "repairWorkBatch");
    __name(rebuildWorkMessage, "rebuildWorkMessage");
    __name(rebuildWorkBatch, "rebuildWorkBatch");
    __name(retireRepairJob, "retireRepairJob");
    __name(acknowledgeDisabledRepairWork, "acknowledgeDisabledRepairWork");
    __name(acknowledgeDisabledHistoricalDerive, "acknowledgeDisabledHistoricalDerive");
    __name(budgetedLiveTriggerBatch, "budgetedLiveTriggerBatch");
    __name(rebuildTriggerBatch, "rebuildTriggerBatch");
    __name(budgetedLiveRevisionBatch, "budgetedLiveRevisionBatch");
    __name(budgetedLiveWriteBatch, "budgetedLiveWriteBatch");
    __name(budgetedLiveCompleteBatch, "budgetedLiveCompleteBatch");
    __name(processMinutePipelineBatch, "processMinutePipelineBatch");
    minute_pipeline_entry_default = {
      queue: processMinutePipelineBatch
    };
  }
});

// src/runtime-queue.js
var runtime_queue_exports = {};
__export(runtime_queue_exports, {
  runRuntimeQueue: () => runRuntimeQueue
});
function loadMinutePipelineModule() {
  minutePipelineModulePromise ||= Promise.resolve().then(() => (init_minute_pipeline_entry(), minute_pipeline_entry_exports));
  return minutePipelineModulePromise;
}
async function runRuntimeQueue(batch, env, ctx, options = EMPTY_OPTIONS2) {
  const messages = batch?.messages;
  if (!messages?.length) return;
  if (isMinutePipelineBatch(batch)) {
    const minutePipeline = await loadMinutePipelineModule();
    return minutePipeline.processMinutePipelineBatch(
      batch,
      minutePipelineEnv(env),
      ctx,
      options.minutePipelineDependencies || EMPTY_OPTIONS2
    );
  }
  let retried = 0;
  for (const message of messages) {
    console.error(JSON.stringify({
      event: "unsupported_runtime_message_retried",
      queue: String(batch?.queue || "unknown"),
      message_type: String(message?.body?.message_type || "unknown"),
      attempts: Math.max(1, Math.trunc(Number(message?.attempts) || 1)),
      retry_delay_seconds: RETRY_UNSUPPORTED_SECONDS.delaySeconds
    }));
    if (typeof message?.retry !== "function") {
      throw new Error("unsupported runtime message cannot be retried");
    }
    message.retry(RETRY_UNSUPPORTED_SECONDS);
    retried += 1;
  }
  return {
    unsupported: true,
    queue: String(batch?.queue || "unknown"),
    retried
  };
}
var EMPTY_OPTIONS2, RETRY_UNSUPPORTED_SECONDS, minutePipelineModulePromise;
var init_runtime_queue = __esm({
  "src/runtime-queue.js"() {
    init_runtime_env();
    EMPTY_OPTIONS2 = Object.freeze({});
    RETRY_UNSUPPORTED_SECONDS = Object.freeze({ delaySeconds: 60 });
    __name(loadMinutePipelineModule, "loadMinutePipelineModule");
    __name(runRuntimeQueue, "runRuntimeQueue");
  }
});

// src/pages-response-store.js
function normalizedModelKey2(value) {
  const key = String(value || "").trim();
  return key && key.length <= 256 ? key : null;
}
function hexModelKey(value) {
  return [...new TextEncoder().encode(value)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function legacyActionsR2ResponseKey(modelKey) {
  const key = normalizedModelKey2(modelKey);
  return key ? `${LEGACY_ACTIONS_RESPONSE_KEY_PREFIX}${hexModelKey(key)}.json` : null;
}
function freshEnough2(updatedAt, now, maximumAgeMs) {
  const age = Number(maximumAgeMs);
  return Number.isFinite(updatedAt) && updatedAt >= 0 && !(Number.isFinite(age) && age >= 0 && now - updatedAt > age);
}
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
async function loadMaterializedResponse(r2, modelKey, now = Date.now(), maximumAgeMs = Number.MAX_SAFE_INTEGER) {
  const canonical2 = await loadMaterializedR2Response(r2, modelKey, now, maximumAgeMs);
  if (canonical2) return canonical2;
  if (modelKey === "music-service:kkbox" || modelKey === "amazon-music" || modelKey === "apple-music-playlists") {
    const streamed = await loadMaterializedR2RawFallback(r2, modelKey, now, maximumAgeMs);
    if (streamed) return streamed;
  }
  return loadLegacyActionsR2Response(r2, modelKey, now, maximumAgeMs);
}
var LEGACY_ACTIONS_RESPONSE_KEY_PREFIX;
var init_pages_response_store = __esm({
  "src/pages-response-store.js"() {
    init_pages_response_r2();
    init_shared_utils();
    LEGACY_ACTIONS_RESPONSE_KEY_PREFIX = "pages-response/actions-v2/";
    __name(normalizedModelKey2, "normalizedModelKey");
    __name(hexModelKey, "hexModelKey");
    __name(legacyActionsR2ResponseKey, "legacyActionsR2ResponseKey");
    __name(freshEnough2, "freshEnough");
    __name(responseFromLegacyEnvelope, "responseFromLegacyEnvelope");
    __name(loadLegacyActionsR2Response, "loadLegacyActionsR2Response");
    __name(loadMaterializedResponse, "loadMaterializedResponse");
  }
});

// src/pages-track-history-day-index.js
function trackHistoryDayIndexKey(source = "buddies") {
  const normalized = String(source || "buddies").trim().toLowerCase();
  if (normalized === "buddies") return TRACK_HISTORY_DAY_INDEX_KEY;
  if (normalized === "ohisama") return "track-history-days/v1/ohisama/index.json";
  throw new Error(`unsupported track-history source: ${source}`);
}
function validDay(value) {
  const text5 = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text5)) return false;
  const timestamp2 = Date.parse(`${text5}T00:00:00Z`);
  return Number.isFinite(timestamp2) && new Date(timestamp2).toISOString().slice(0, 10) === text5;
}
function normalizeDates(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(String).filter(validDay))].sort();
}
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
async function objectJson(object) {
  if (!object) return null;
  if (typeof object.json === "function") return object.json();
  if (typeof object.text === "function") return JSON.parse(await object.text());
  return null;
}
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
var INDEX_VERSION, TRACK_HISTORY_DAY_INDEX_KEY;
var init_pages_track_history_day_index = __esm({
  "src/pages-track-history-day-index.js"() {
    INDEX_VERSION = 1;
    TRACK_HISTORY_DAY_INDEX_KEY = "track-history-days/v1/index.json";
    __name(trackHistoryDayIndexKey, "trackHistoryDayIndexKey");
    __name(validDay, "validDay");
    __name(normalizeDates, "normalizeDates");
    __name(normalizePlayCounts, "normalizePlayCounts");
    __name(objectJson, "objectJson");
    __name(loadTrackHistoryDayIndex, "loadTrackHistoryDayIndex");
  }
});

// src/pages-track-history-day-reader.js
function trackHistoryDayObjectKey(day, source = "buddies") {
  const timestamp2 = Date.parse(`${String(day || "")}T00:00:00Z`);
  if (!Number.isFinite(timestamp2)) throw new Error("invalid track-history day");
  const normalizedDay = new Date(timestamp2).toISOString().slice(0, 10);
  const normalizedSource = String(source || "buddies").trim().toLowerCase();
  if (normalizedSource === "buddies") return `${DAY_MODEL_PREFIX}${normalizedDay}.json`;
  if (normalizedSource === "ohisama") return `${DAY_MODEL_PREFIX}ohisama/${normalizedDay}.json`;
  throw new Error(`unsupported track-history source: ${source}`);
}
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
var TRACK_HISTORY_DAY_MODEL_VERSION, DAY_MODEL_PREFIX;
var init_pages_track_history_day_reader = __esm({
  "src/pages-track-history-day-reader.js"() {
    TRACK_HISTORY_DAY_MODEL_VERSION = 1;
    DAY_MODEL_PREFIX = "track-history-days/v1/";
    __name(trackHistoryDayObjectKey, "trackHistoryDayObjectKey");
    __name(loadTrackHistoryDayReadModel, "loadTrackHistoryDayReadModel");
  }
});

// src/stationhead-likes-read-model.js
function stationheadLikesModelKey(sourceValue) {
  const source = normalizeStationheadSource(sourceValue);
  return source ? `track-likes:${source}` : null;
}
var STATIONHEAD_LIKES_DEFAULT_CADENCE_MS;
var init_stationhead_likes_read_model = __esm({
  "src/stationhead-likes-read-model.js"() {
    init_pages_response_store();
    init_pages_response_r2();
    init_stationhead_source();
    init_shared_utils();
    STATIONHEAD_LIKES_DEFAULT_CADENCE_MS = 6 * 60 * 6e4;
    __name(stationheadLikesModelKey, "stationheadLikesModelKey");
  }
});

// src/pages-track-history-r2-api.js
var pages_track_history_r2_api_exports = {};
__export(pages_track_history_r2_api_exports, {
  loadTrackHistoryR2ApiResponse: () => loadTrackHistoryR2ApiResponse
});
function trackHistorySource(value) {
  const source = String(value || "buddies").trim().toLowerCase();
  return source === "buddies" || source === "ohisama" ? source : null;
}
function validDate2(value) {
  const text5 = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text5)) return false;
  const timestamp2 = Date.parse(`${text5}T00:00:00Z`);
  return Number.isFinite(timestamp2) && new Date(timestamp2).toISOString().slice(0, 10) === text5;
}
function boundedInteger(value, fallback, minimum, maximum) {
  const parsed = Math.trunc(Number(value));
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : fallback;
}
function responseHeaders(now, readModelUpdatedAt = null) {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": `public, max-age=${TRACK_HISTORY_CACHE_SECONDS}, s-maxage=${TRACK_HISTORY_CACHE_SECONDS}`,
    "x-api-source": "track-history-r2-read-model",
    "x-materialized-at": String(Number(now) || Date.now()),
    "x-materialized-cadence-seconds": String(TRACK_HISTORY_CACHE_SECONDS)
  });
  if (Number.isFinite(Number(readModelUpdatedAt)) && Number(readModelUpdatedAt) > 0) {
    headers.set("x-read-model-updated-at", String(Number(readModelUpdatedAt)));
  }
  return headers;
}
function json(value, status, now, readModelUpdatedAt = null) {
  const headers = responseHeaders(now, readModelUpdatedAt);
  if (status >= 400) headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(value), { status, headers });
}
function rankingFromPayload(payload, limit) {
  const fullRanking = Array.isArray(payload?.ranking) ? payload.ranking : [];
  const rows = fullRanking.slice(0, limit);
  const summary = payload?.ranking_summary && typeof payload.ranking_summary === "object" ? payload.ranking_summary : {};
  const total = Number(summary?.track_count);
  return {
    rows,
    summary,
    truncated: Number.isFinite(total) ? total > rows.length : fullRanking.length > rows.length
  };
}
async function loadStatusPayload(r2, now, maximumAgeMs, dependencies) {
  const loadResponse = dependencies.loadStatusResponse || loadMaterializedResponse;
  for (const key of ["track-history-status", TRACK_HISTORY_MODEL_KEY3]) {
    const response = await loadResponse(r2, key, now, maximumAgeMs);
    if (!response?.ok) continue;
    const payload = await response.json().catch(() => null);
    if (payload?.ok && Array.isArray(payload.ranking)) return payload;
  }
  return null;
}
async function loadSourceLikesPayload(r2, source, now, maximumAgeMs, dependencies) {
  const modelKey = stationheadLikesModelKey(source);
  if (!modelKey) return null;
  const loadResponse = dependencies.loadLikesResponse || loadMaterializedResponse;
  const response = await loadResponse(r2, modelKey, now, maximumAgeMs);
  const payload = response?.ok ? await response.json().catch(() => null) : null;
  if (payload?.ok && Array.isArray(payload.ranking)) return payload;
  return source === "buddies" ? loadStatusPayload(r2, now, maximumAgeMs, dependencies) : null;
}
function validateParams(url) {
  for (const key of url.searchParams.keys()) {
    if (!ALLOWED_PARAMS.has(key)) return key;
  }
  return null;
}
async function playCountRows(r2, index, selectedDates, loadDay, source) {
  const rows = [];
  let updatedAt = Number(index.updated_at) || 0;
  for (const day of selectedDates) {
    const indexed = Number(index.play_counts?.[day]);
    if (Number.isFinite(indexed) && indexed >= 0) {
      rows.push({ play_date: day, play_count: Math.trunc(indexed) });
      continue;
    }
    const model = await loadDay(r2, day, source);
    if (!model) throw new Error(`track-history R2 day missing: ${day}`);
    updatedAt = Math.max(updatedAt, Number(model.payload?.updated_at) || 0);
    const count = Number(model.payload?.source_row_count);
    rows.push({
      play_date: day,
      play_count: Number.isFinite(count) && count >= 0 ? Math.trunc(count) : (model.payload.rows || []).reduce(
        (sum, row) => sum + Math.max(0, Number(row?.play_count || 0)),
        0
      )
    });
  }
  return { rows, updatedAt };
}
async function loadTrackHistoryR2ApiResponse(r2, request, now = Date.now(), maximumAgeMs = Number.MAX_SAFE_INTEGER, dependencies = {}) {
  const url = new URL(request.url);
  const invalidParam = validateParams(url);
  if (invalidParam) {
    return json({ ok: false, error: `unsupported track-history parameter: ${invalidParam}` }, 400, now);
  }
  const source = trackHistorySource(url.searchParams.get("source"));
  if (!source) {
    return json({ ok: false, error: "invalid track-history source" }, 400, now);
  }
  const rankingLimit = boundedInteger(url.searchParams.get("ranking_limit"), 200, 20, 500);
  if (url.searchParams.get("ranking_only") === "1") {
    const payload = await loadSourceLikesPayload(r2, source, now, maximumAgeMs, dependencies);
    if (!payload) return json({ ok: false, error: "track-history ranking read model unavailable" }, 503, now);
    const ranking2 = rankingFromPayload(payload, rankingLimit);
    return json({
      ok: true,
      mode: "likes",
      timezone: "UTC",
      rows: [],
      ranking_included: true,
      ranking: ranking2.rows,
      ranking_limit: ranking2.rows.length,
      ranking_truncated: ranking2.truncated,
      ranking_summary: ranking2.summary,
      ranking_scope: payload?.ranking_scope || "all-time-latest-counter",
      generated_at: payload?.generated_at || ranking2.summary.latest_observed_at || null,
      method: "current_track_like_ranking",
      source,
      read_path: "r2-stationhead-likes-read-model"
    }, 200, now, payload?.generated_at || payload?.updated_at);
  }
  const loadIndex = dependencies.loadIndex || loadTrackHistoryDayIndex;
  const index = await loadIndex(r2, source);
  if (!index) {
    return json({ ok: false, error: "track-history R2 day index unavailable" }, 503, now);
  }
  const dates = Array.isArray(index.dates) ? index.dates.filter(validDate2) : [];
  if (url.searchParams.get("dates_only") === "1") {
    return json({
      ok: true,
      mode: "dates",
      timezone: "UTC",
      dates,
      latest_date: dates.at(-1) || null,
      source,
      read_path: "r2-track-history-day-index"
    }, 200, now, index.updated_at);
  }
  if (url.searchParams.get("latest") === "1") {
    return json({
      ok: true,
      latest_date: dates.at(-1) || null,
      timezone: "UTC",
      source,
      read_path: "r2-track-history-day-index"
    }, 200, now, index.updated_at);
  }
  const from = url.searchParams.get("from") || dates[0] || "2024-05-01";
  const to = url.searchParams.get("to") || dates.at(-1) || new Date(now).toISOString().slice(0, 10);
  if (!validDate2(from) || !validDate2(to) || from > to) {
    return json({ ok: false, error: "invalid date range" }, 400, now, index.updated_at);
  }
  const selectedDates = dates.filter((day) => day >= from && day <= to);
  const loadDay = dependencies.loadDay || loadTrackHistoryDayReadModel;
  if (url.searchParams.get("counts_only") === "1") {
    try {
      const counts = await playCountRows(r2, index, selectedDates, loadDay, source);
      return json({
        ok: true,
        mode: "counts",
        from,
        to,
        timezone: "UTC",
        source,
        rows: counts.rows,
        read_path: "r2-track-history-day-counts"
      }, 200, now, counts.updatedAt);
    } catch (error) {
      return json({ ok: false, error: error?.message || "track-history counts unavailable" }, 503, now);
    }
  }
  const limit = boundedInteger(url.searchParams.get("limit"), 1e4, 100, TRACK_HISTORY_RESPONSE_LIMIT);
  const includeRanking = source === "buddies" && url.searchParams.get("ranking") !== "0";
  const rows = [];
  let truncated = false;
  let readModelUpdatedAt = Number(index.updated_at) || 0;
  for (const day of selectedDates) {
    const model = await loadDay(r2, day, source);
    if (!model) {
      return json({ ok: false, error: `track-history R2 day missing: ${day}` }, 503, now, readModelUpdatedAt);
    }
    readModelUpdatedAt = Math.max(readModelUpdatedAt, Number(model.payload?.updated_at) || 0);
    for (const row of model.payload.rows || []) {
      if (rows.length >= limit) {
        truncated = true;
        break;
      }
      rows.push(row);
    }
    if (truncated) break;
  }
  const metadata = includeRanking ? await loadStatusPayload(r2, now, maximumAgeMs, dependencies) : {};
  if (includeRanking && !metadata) {
    return json({ ok: false, error: "track-history ranking read model unavailable" }, 503, now, readModelUpdatedAt);
  }
  const ranking = includeRanking ? rankingFromPayload(metadata, rankingLimit) : { rows: [], summary: {}, truncated: false };
  return json({
    ok: true,
    mode: "tracks",
    from,
    to,
    timezone: "UTC",
    source,
    rows,
    truncated,
    likes_included: source === "buddies",
    ranking_included: includeRanking,
    ranking: ranking.rows,
    ranking_limit: includeRanking ? ranking.rows.length : 0,
    ranking_truncated: includeRanking && ranking.truncated,
    ranking_summary: ranking.summary,
    ranking_scope: includeRanking ? metadata?.ranking_scope || "all-time-latest-counter" : null,
    source_row_count: includeRanking ? metadata?.source_row_count || 0 : null,
    excluded_play_count_dates: includeRanking ? metadata?.excluded_play_count_dates || [] : [],
    excluded_play_count_date_count: includeRanking ? (metadata?.excluded_play_count_dates || []).length : 0,
    generated_at: includeRanking ? metadata?.generated_at || null : null,
    historical_recovery: "r2-day-read-model",
    method: "precomputed_track_history_r2_day_read_model",
    read_path: "r2-track-history-day-read-model"
  }, 200, now, readModelUpdatedAt);
}
var TRACK_HISTORY_MODEL_KEY3, TRACK_HISTORY_RESPONSE_LIMIT, TRACK_HISTORY_CACHE_SECONDS, ALLOWED_PARAMS;
var init_pages_track_history_r2_api = __esm({
  "src/pages-track-history-r2-api.js"() {
    init_pages_track_history_day_index();
    init_pages_track_history_day_reader();
    init_pages_response_store();
    init_stationhead_likes_read_model();
    TRACK_HISTORY_MODEL_KEY3 = "track-history";
    TRACK_HISTORY_RESPONSE_LIMIT = 2e4;
    TRACK_HISTORY_CACHE_SECONDS = 300;
    ALLOWED_PARAMS = /* @__PURE__ */ new Set([
      "key",
      "api",
      "from",
      "to",
      "limit",
      "ranking",
      "ranking_limit",
      "ranking_only",
      "latest",
      "dates_only",
      "counts_only",
      "source"
    ]);
    __name(trackHistorySource, "trackHistorySource");
    __name(validDate2, "validDate");
    __name(boundedInteger, "boundedInteger");
    __name(responseHeaders, "responseHeaders");
    __name(json, "json");
    __name(rankingFromPayload, "rankingFromPayload");
    __name(loadStatusPayload, "loadStatusPayload");
    __name(loadSourceLikesPayload, "loadSourceLikesPayload");
    __name(validateParams, "validateParams");
    __name(playCountRows, "playCountRows");
    __name(loadTrackHistoryR2ApiResponse, "loadTrackHistoryR2ApiResponse");
  }
});

// src/pages-query-read-model.js
async function fetchPagesReadModel(env, modelKey) {
  const now = Date.now();
  try {
    return await loadMaterializedResponse(
      env?.PAGES_RESPONSE_R2,
      modelKey,
      now,
      materializedStaleMaximumAge(env, modelMaximumAge(modelKey, env))
    );
  } catch {
    return null;
  }
}
var init_pages_query_read_model = __esm({
  "src/pages-query-read-model.js"() {
    init_pages_response_store();
    init_pages_response_models();
    __name(fetchPagesReadModel, "fetchPagesReadModel");
  }
});

// src/pages-query-music-service-read-model.js
function unavailable(service) {
  return new Response(JSON.stringify({ ok: false, error: "music service materialized response unavailable", service }), {
    status: 503,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}
function basePayload(payload) {
  return {
    ok: payload?.ok !== false,
    read_model_version: payload?.read_model_version,
    service: payload?.service,
    updated_at: payload?.updated_at,
    source_updated_at: payload?.source_updated_at,
    services: Array.isArray(payload?.services) ? payload.services : []
  };
}
function compactTrack(track) {
  return {
    service: track?.service,
    service_track_id: track?.service_track_id,
    title: track?.title
  };
}
function compactOrder(order) {
  return {
    service: order?.service,
    canonical_artist: order?.canonical_artist,
    service_track_id: order?.service_track_id,
    position: order?.position
  };
}
function compactRegionalPayload(serviceId, payload) {
  const base = basePayload(payload);
  if (serviceId === "kkbox") {
    return { ...base, kkbox_japanese_chart: payload?.kkbox_japanese_chart || {} };
  }
  if (serviceId === "qq_music") {
    return {
      ...base,
      tracks: (Array.isArray(payload?.tracks) ? payload.tracks : []).map(compactTrack),
      artist_track_orders: (Array.isArray(payload?.artist_track_orders) ? payload.artist_track_orders : []).map(compactOrder),
      qq_japan_chart: payload?.qq_japan_chart || {},
      qq_anime_chart: payload?.qq_anime_chart || {}
    };
  }
  if (serviceId === "kugou_music") {
    return {
      ...base,
      kugou_japan_chart: payload?.kugou_japan_chart || {},
      kugou_acg_chart: payload?.kugou_acg_chart || {}
    };
  }
  return payload;
}
async function compactResponse(response, serviceId) {
  if (!["kkbox", "qq_music", "kugou_music"].includes(serviceId)) return response;
  try {
    const payload = await response.json();
    const body = JSON.stringify(compactRegionalPayload(serviceId, payload));
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("etag");
    headers.delete("content-md5");
    headers.delete("digest");
    headers.set("content-type", "application/json; charset=utf-8");
    headers.set("cache-control", CACHE_CONTROL);
    headers.set("x-pages-payload", "compact");
    return new Response(body, { status: response.status, statusText: response.statusText, headers });
  } catch {
    return unavailable(serviceId);
  }
}
async function musicServiceReadModelResponse(env, serviceId) {
  let response = await fetchPagesReadModel(env, `music-service:${serviceId}`);
  if (!response?.ok) response = await fetchPagesReadModel(env, `regional-music:${serviceId}`);
  if (!response?.ok) return unavailable(serviceId);
  response = await compactResponse(response, serviceId);
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.set("cache-control", CACHE_CONTROL);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
var CACHE_CONTROL;
var init_pages_query_music_service_read_model = __esm({
  "src/pages-query-music-service-read-model.js"() {
    init_pages_query_read_model();
    CACHE_CONTROL = "public, max-age=30, s-maxage=300, stale-while-revalidate=600";
    __name(unavailable, "unavailable");
    __name(basePayload, "basePayload");
    __name(compactTrack, "compactTrack");
    __name(compactOrder, "compactOrder");
    __name(compactRegionalPayload, "compactRegionalPayload");
    __name(compactResponse, "compactResponse");
    __name(musicServiceReadModelResponse, "musicServiceReadModelResponse");
  }
});

// src/pages-query-api-kkbox.js
var pages_query_api_kkbox_exports = {};
__export(pages_query_api_kkbox_exports, {
  onRequestGet: () => onRequestGet
});
function onRequestGet({ env }) {
  return musicServiceReadModelResponse(env, "kkbox");
}
var init_pages_query_api_kkbox = __esm({
  "src/pages-query-api-kkbox.js"() {
    init_pages_query_music_service_read_model();
    __name(onRequestGet, "onRequestGet");
  }
});

// src/pages-query-api-qq-music.js
var pages_query_api_qq_music_exports = {};
__export(pages_query_api_qq_music_exports, {
  onRequestGet: () => onRequestGet2
});
function onRequestGet2({ env }) {
  return musicServiceReadModelResponse(env, "qq_music");
}
var init_pages_query_api_qq_music = __esm({
  "src/pages-query-api-qq-music.js"() {
    init_pages_query_music_service_read_model();
    __name(onRequestGet2, "onRequestGet");
  }
});

// src/pages-query-api-kugou-music.js
var pages_query_api_kugou_music_exports = {};
__export(pages_query_api_kugou_music_exports, {
  onRequestGet: () => onRequestGet3
});
function onRequestGet3({ env }) {
  return musicServiceReadModelResponse(env, "kugou_music");
}
var init_pages_query_api_kugou_music = __esm({
  "src/pages-query-api-kugou-music.js"() {
    init_pages_query_music_service_read_model();
    __name(onRequestGet3, "onRequestGet");
  }
});

// src/pages-query-api-dashboard-details.js
var pages_query_api_dashboard_details_exports = {};
__export(pages_query_api_dashboard_details_exports, {
  onRequestGet: () => onRequestGet4
});
function json2(data, status = 200, headers = JSON_HEADERS) {
  return new Response(JSON.stringify(data), { status, headers });
}
async function loadDashboardReadModel(env) {
  const modelKey = stationheadReadModelKey("buddies");
  const response = await fetchPagesReadModel(env, modelKey);
  if (!response?.ok) return null;
  const payload = await response.json().catch(() => null);
  return payload?.ok ? payload : null;
}
async function onRequestGet4(context) {
  const url = new URL(context.request.url);
  const channelId = Number(url.searchParams.get("channel_id"));
  if (!Number.isFinite(channelId) || channelId <= 0) {
    return json2({ ok: false, error: "channel_id is required" }, 400, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    });
  }
  try {
    const payload = await loadDashboardReadModel(context.env);
    if (!payload) {
      return json2({ ok: false, error: "dashboard materialized response unavailable" }, 503, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store"
      });
    }
    const modelChannelId = Number(payload?.latest?.channel_id);
    if (Number.isFinite(modelChannelId) && modelChannelId !== channelId) {
      return json2({ ok: false, error: "dashboard channel is unavailable" }, 404, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store"
      });
    }
    return json2({
      ok: true,
      generated_at: payload.generated_at ?? Date.now(),
      channel_id: channelId,
      history: Array.isArray(payload.history) ? payload.history : [],
      previous_day_history: Array.isArray(payload.previous_day_history) ? payload.previous_day_history : [],
      stream_5m_history: Array.isArray(payload.stream_5m_history) ? payload.stream_5m_history : [],
      daily_summaries: payload.daily_summaries ?? null
    });
  } catch (error) {
    console.error(error);
    return json2({ ok: false, error: error?.message || "dashboard details error" }, 500, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    });
  }
}
var JSON_HEADERS;
var init_pages_query_api_dashboard_details = __esm({
  "src/pages-query-api-dashboard-details.js"() {
    init_stationhead_read_models();
    init_pages_query_read_model();
    JSON_HEADERS = {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
      vary: "accept-encoding"
    };
    __name(json2, "json");
    __name(loadDashboardReadModel, "loadDashboardReadModel");
    __name(onRequestGet4, "onRequestGet");
  }
});

// ../packages/sh-shared/spotify-read-model.mjs
function windowStartDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) ? String(value) : SPOTIFY_TREND_START_DATE;
}
function spotifyLatestDetailSql() {
  return `SELECT
    target.artist_key,
    d.snapshot_date,
    ref.track_id,
    d.track_id AS spotify_track_id,
    track.name,
    d.playcount,
    d.delta,
    d.collected_at,
    COALESCE(d.is_carried_forward,0) AS is_carried_forward
  FROM sh_spotify_track_targets AS target INDEXED BY idx_sh_spotify_track_targets_artist
  INNER JOIN sh_spotify_playcount_daily AS d
    ON d.track_id=target.track_id AND d.snapshot_date=?
  INNER JOIN sh_spotify_tracks AS track ON track.track_id=d.track_id
  LEFT JOIN music_service_track_refs AS ref
    ON ref.service='spotify' AND ref.source_track_id=d.track_id
  WHERE target.artist_key=?
  ORDER BY
    CASE WHEN d.delta IS NULL THEN 1 ELSE 0 END,
    d.delta DESC,
    d.playcount DESC,
    track.name COLLATE NOCASE ASC,
    d.track_id ASC`;
}
function spotifyTrendSql(startDate = SPOTIFY_TREND_START_DATE) {
  return `WITH latest_ranking_date AS (
    SELECT MAX(ranking_date) AS ranking_date FROM sh_spotify_top20_history
  ), current_rank AS (
    SELECT h.artist_key,h.rank
    FROM sh_spotify_top20_history h
    INNER JOIN latest_ranking_date latest ON latest.ranking_date=h.ranking_date
  )
  SELECT
    daily.artist_key,
    artist.artist_name,
    current_rank.rank AS current_rank,
    daily.snapshot_date,
    daily.total_delta,
    daily.top10_delta,
    daily.top10_year_delta
  FROM sh_spotify_artist_daily daily
  INNER JOIN sh_spotify_artists artist ON artist.artist_key=daily.artist_key
  LEFT JOIN current_rank ON current_rank.artist_key=daily.artist_key
  WHERE daily.snapshot_date >= '${windowStartDate(startDate)}'
  ORDER BY
    CASE WHEN current_rank.rank IS NULL THEN 1 ELSE 0 END,
    current_rank.rank ASC,
    artist.artist_name COLLATE NOCASE ASC,
    daily.snapshot_date ASC`;
}
function spotifyArtistChartSql(startDate = SPOTIFY_TREND_START_DATE) {
  return `SELECT
    chart.chart_date,
    chart.artist_key,
    chart.artist_name,
    chart.rank,
    chart.previous_rank,
    chart.peak_rank,
    chart.streak,
    chart.observed_at
  FROM sh_spotify_artist_chart_daily chart
  WHERE chart.chart_date >= '${windowStartDate(startDate)}'
  ORDER BY chart.chart_date ASC,chart.rank ASC,chart.artist_name COLLATE NOCASE ASC`;
}
function spotifyMonthlyListenersSql(startDate = null) {
  const windowFilter = startDate == null ? "" : `WHERE daily.snapshot_date >= '${windowStartDate(startDate)}'`;
  return `WITH latest_ranking_date AS (
    SELECT MAX(ranking_date) AS ranking_date FROM sh_spotify_top20_history
  ), current_rank AS (
    SELECT history.artist_key,history.rank
    FROM sh_spotify_top20_history history
    INNER JOIN latest_ranking_date latest ON latest.ranking_date=history.ranking_date
  )
  SELECT
    daily.snapshot_date,
    daily.artist_key,
    artist.artist_name,
    daily.monthly_listeners,
    daily.collected_at,
    current_rank.rank AS current_rank
  FROM sh_spotify_artist_monthly_listeners_daily daily
  INNER JOIN sh_spotify_artists artist ON artist.artist_key=daily.artist_key
  LEFT JOIN current_rank ON current_rank.artist_key=daily.artist_key
  ${windowFilter}
  ORDER BY daily.snapshot_date ASC,artist.artist_name COLLATE NOCASE ASC`;
}
function integer2(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}
function normalizedTrackName(value) {
  return String(value || "").normalize("NFKC").toLocaleLowerCase("ja-JP").replace(/\s+/gu, " ").trim();
}
function dedupeTrackRows(rows = []) {
  const unique2 = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const canonicalId = integer2(row?.track_id);
    const key = canonicalId != null ? `track:${canonicalId}` : normalizedTrackName(row?.name) || `spotify:${String(row?.spotify_track_id || "")}`;
    const current = unique2.get(key);
    if (!current) {
      unique2.set(key, { ...row });
      continue;
    }
    const currentPlaycount = Math.max(0, integer2(current.playcount) ?? 0);
    const nextPlaycount = Math.max(0, integer2(row?.playcount) ?? 0);
    if (nextPlaycount > currentPlaycount) {
      current.track_id = row.track_id;
      current.spotify_track_id = row.spotify_track_id;
      current.name = row.name;
      current.playcount = row.playcount;
    }
    const currentDelta = integer2(current.delta);
    const nextDelta = integer2(row?.delta);
    if (currentDelta == null || nextDelta != null && nextDelta > currentDelta) {
      current.delta = row.delta;
    }
    current.collected_at = Math.max(integer2(current.collected_at) ?? 0, integer2(row?.collected_at) ?? 0);
    current.is_carried_forward = Number(current.is_carried_forward) === 1 && Number(row?.is_carried_forward) === 1 ? 1 : 0;
  }
  return [...unique2.values()];
}
function compareTrackRows(a, b) {
  const aDelta = integer2(a?.delta);
  const bDelta = integer2(b?.delta);
  if (aDelta == null && bDelta != null) return 1;
  if (aDelta != null && bDelta == null) return -1;
  if (aDelta != null && bDelta != null && aDelta !== bDelta) return bDelta - aDelta;
  const aPlaycount = Math.max(0, integer2(a?.playcount) ?? 0);
  const bPlaycount = Math.max(0, integer2(b?.playcount) ?? 0);
  if (aPlaycount !== bPlaycount) return bPlaycount - aPlaycount;
  const byName = String(a?.name || "").localeCompare(String(b?.name || ""), "ja", { sensitivity: "base" });
  if (byName !== 0) return byName;
  return String(a?.track_id || "").localeCompare(String(b?.track_id || ""));
}
function spotifyPayload(artist, rows = []) {
  const uniqueRows2 = dedupeTrackRows(rows).map((row) => {
    const playcount = Math.max(0, integer2(row.playcount) ?? 0);
    const delta = integer2(row.delta);
    if (playcount === 0 && delta != null && delta < 0) {
      return { ...row, playcount: playcount - delta, delta: 0, is_carried_forward: 1 };
    }
    return { ...row, playcount, delta };
  }).sort(compareTrackRows);
  const tracks = uniqueRows2.map((row, index) => ({
    rank: index + 1,
    track_id: integer2(row.track_id),
    spotify_track_id: String(row.spotify_track_id || ""),
    name: String(row.name || "").trim() || "\u66F2\u540D\u4E0D\u660E",
    playcount: Math.max(0, integer2(row.playcount) ?? 0),
    delta: integer2(row.delta),
    is_carried_forward: Number(row.is_carried_forward) === 1,
    collected_at: integer2(row.collected_at)
  }));
  const snapshotDate = uniqueRows2.length ? String(uniqueRows2[0].snapshot_date || "") : null;
  const carriedForward = tracks.length > 0 && tracks.every((track) => track.is_carried_forward);
  const deltas = tracks.map((track) => track.delta).filter((value) => value != null);
  return {
    artist,
    snapshot_date: snapshotDate,
    carried_forward: carriedForward,
    track_count: tracks.length,
    unresolved_track_count: tracks.filter((track) => track.track_id == null).length,
    total_delta: deltas.length ? deltas.reduce((sum, value) => sum + value, 0) : null,
    tracks
  };
}
function spotifyTrend(rows = []) {
  const trend = {};
  for (const row of rows) {
    const artistKey = String(row?.artist_key || "").trim();
    if (!artistKey) continue;
    const snapshotDate = String(row?.snapshot_date || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate)) continue;
    if (!trend[artistKey]) trend[artistKey] = [];
    trend[artistKey].push({
      snapshot_date: snapshotDate,
      artist_name: String(row?.artist_name || "").trim() || artistKey,
      current_rank: integer2(row?.current_rank),
      total_delta: integer2(row?.total_delta),
      top10_delta: integer2(row?.top10_delta),
      top10_year_delta: integer2(row?.top10_year_delta)
    });
  }
  return trend;
}
function spotifyArtistChart(rows = []) {
  const days = /* @__PURE__ */ new Map();
  let latestChartDate = null;
  let latestObservedAt = null;
  for (const row of rows) {
    const chartDate = String(row?.chart_date || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(chartDate)) continue;
    const rank = integer2(row?.rank);
    if (rank == null || rank < 1 || rank > 200) continue;
    if (!days.has(chartDate)) days.set(chartDate, []);
    days.get(chartDate).push({
      artist_key: String(row?.artist_key || "").trim(),
      artist_name: String(row?.artist_name || "").trim() || String(row?.artist_key || "").trim(),
      rank,
      previous_rank: integer2(row?.previous_rank),
      peak_rank: integer2(row?.peak_rank),
      streak: integer2(row?.streak)
    });
    if (latestChartDate == null || chartDate > latestChartDate) latestChartDate = chartDate;
    const observedAt = integer2(row?.observed_at);
    if (observedAt != null && (latestObservedAt == null || observedAt > latestObservedAt)) {
      latestObservedAt = observedAt;
    }
  }
  return {
    chart_id: "artist-jp-daily",
    latest_chart_date: latestChartDate,
    latest_observed_at: latestObservedAt,
    days: [...days.entries()].map(([chart_date, entries]) => ({ chart_date, entries }))
  };
}
function patchTrendTotals(trend, groups) {
  for (const artist of SPOTIFY_DETAIL_ARTISTS) {
    const payload = groups[artist.key];
    const latestTrendPoint = (trend[artist.key] || []).find((point) => point.snapshot_date === payload?.snapshot_date);
    if (latestTrendPoint && payload?.total_delta != null) latestTrendPoint.total_delta = payload.total_delta;
  }
}
function spotifyReadModel(latestRows = [], trendRows = [], artistChartRows = []) {
  const sakurazakaRows = latestRows.filter((row) => String(row?.artist_key || "") === SPOTIFY_DEFAULT_ARTIST_KEY);
  const payload = spotifyPayload(SAKURAZAKA, sakurazakaRows);
  const trend = spotifyTrend(trendRows);
  const latestTrendPoint = (trend[SPOTIFY_DEFAULT_ARTIST_KEY] || []).find((point) => point.snapshot_date === payload.snapshot_date);
  if (latestTrendPoint && payload.total_delta != null) latestTrendPoint.total_delta = payload.total_delta;
  return {
    default_artist: SPOTIFY_DEFAULT_ARTIST_KEY,
    groups: { [SPOTIFY_DEFAULT_ARTIST_KEY]: payload },
    trend,
    artist_chart: spotifyArtistChart(artistChartRows)
  };
}
function spotifyReadModelAll(latestRows = [], trendRows = [], artistChartRows = []) {
  const groups = {};
  for (const artist of SPOTIFY_DETAIL_ARTISTS) {
    groups[artist.key] = spotifyPayload(
      artist,
      latestRows.filter((row) => String(row?.artist_key || "") === artist.key)
    );
  }
  const trend = spotifyTrend(trendRows);
  patchTrendTotals(trend, groups);
  return {
    default_artist: SPOTIFY_DEFAULT_ARTIST_KEY,
    detail_artists: SPOTIFY_DETAIL_ARTISTS,
    groups,
    trend,
    artist_chart: spotifyArtistChart(artistChartRows)
  };
}
function spotifyMonthlyListenersTrend(rows = []) {
  const trend = {};
  let latestSnapshotDate = null;
  for (const row of rows) {
    const artistKey = String(row?.artist_key || "").trim();
    const snapshotDate = String(row?.snapshot_date || "").trim();
    const monthlyListeners = integer2(row?.monthly_listeners);
    if (!artistKey || !/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate) || monthlyListeners == null || monthlyListeners < 0) continue;
    if (!trend[artistKey]) trend[artistKey] = [];
    trend[artistKey].push({
      snapshot_date: snapshotDate,
      artist_name: String(row?.artist_name || "").trim() || artistKey,
      current_rank: integer2(row?.current_rank),
      monthly_listeners: monthlyListeners,
      collected_at: integer2(row?.collected_at)
    });
    if (latestSnapshotDate == null || snapshotDate > latestSnapshotDate) latestSnapshotDate = snapshotDate;
  }
  return { latest_snapshot_date: latestSnapshotDate, trend };
}
var SAKURAZAKA, NOGIZAKA, HINATAZAKA, SPOTIFY_DETAIL_ARTISTS, SPOTIFY_DEFAULT_ARTIST_KEY, SPOTIFY_TREND_START_DATE;
var init_spotify_read_model = __esm({
  "../packages/sh-shared/spotify-read-model.mjs"() {
    SAKURAZAKA = Object.freeze({ key: "sakurazaka46", name: "\u6AFB\u574246" });
    NOGIZAKA = Object.freeze({ key: "nogizaka46", name: "\u4E43\u6728\u574246" });
    HINATAZAKA = Object.freeze({ key: "hinatazaka46", name: "\u65E5\u5411\u574246" });
    SPOTIFY_DETAIL_ARTISTS = Object.freeze([SAKURAZAKA, NOGIZAKA, HINATAZAKA]);
    SPOTIFY_DEFAULT_ARTIST_KEY = SAKURAZAKA.key;
    SPOTIFY_TREND_START_DATE = "2026-09-28";
    __name(windowStartDate, "windowStartDate");
    __name(spotifyLatestDetailSql, "spotifyLatestDetailSql");
    __name(spotifyTrendSql, "spotifyTrendSql");
    __name(spotifyArtistChartSql, "spotifyArtistChartSql");
    __name(spotifyMonthlyListenersSql, "spotifyMonthlyListenersSql");
    __name(integer2, "integer");
    __name(normalizedTrackName, "normalizedTrackName");
    __name(dedupeTrackRows, "dedupeTrackRows");
    __name(compareTrackRows, "compareTrackRows");
    __name(spotifyPayload, "spotifyPayload");
    __name(spotifyTrend, "spotifyTrend");
    __name(spotifyArtistChart, "spotifyArtistChart");
    __name(patchTrendTotals, "patchTrendTotals");
    __name(spotifyReadModel, "spotifyReadModel");
    __name(spotifyReadModelAll, "spotifyReadModelAll");
    __name(spotifyMonthlyListenersTrend, "spotifyMonthlyListenersTrend");
  }
});

// src/pages-query-api-spotify-monthly-listeners.js
var pages_query_api_spotify_monthly_listeners_exports = {};
__export(pages_query_api_spotify_monthly_listeners_exports, {
  onRequestGet: () => onRequestGet5,
  spotifyMonthlyListenersSql: () => spotifyMonthlyListenersSql,
  spotifyMonthlyListenersTrend: () => spotifyMonthlyListenersTrend
});
function json3(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS2, ...headers }
  });
}
async function materializedMonthlyListenerRows(env) {
  const response = await fetchPagesReadModel(env, "spotify-playcounts");
  if (!response?.ok) {
    throw new Error(`Spotify read model returned HTTP ${response?.status || 503}`);
  }
  const payload = await response.json().catch(() => null);
  if (!payload || !Array.isArray(payload.monthly_listener_rows)) {
    throw new Error("Spotify read model does not contain monthly listener history");
  }
  return payload.monthly_listener_rows;
}
async function onRequestGet5({ env }) {
  try {
    const rows = await materializedMonthlyListenerRows(env);
    return json3({ ok: true, ...spotifyMonthlyListenersTrend(rows) });
  } catch (error) {
    console.error("spotify monthly listeners failed", error);
    return json3({ ok: false, error: error?.message || "spotify monthly listeners error" }, 503, {
      "cache-control": "no-store"
    });
  }
}
var JSON_HEADERS2;
var init_pages_query_api_spotify_monthly_listeners = __esm({
  "src/pages-query-api-spotify-monthly-listeners.js"() {
    init_spotify_read_model();
    init_pages_query_read_model();
    JSON_HEADERS2 = Object.freeze({
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
      "x-content-type-options": "nosniff",
      vary: "accept-encoding"
    });
    __name(json3, "json");
    __name(materializedMonthlyListenerRows, "materializedMonthlyListenerRows");
    __name(onRequestGet5, "onRequestGet");
  }
});

// ../packages/sh-shared/host-history-summary.mjs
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
function parseHostSummaryRows(rows = []) {
  let activeSession2 = null;
  const recentSessions = [];
  for (const row of rows) {
    const kind = Number(row?.result_kind);
    if (kind === 1 && !activeSession2) activeSession2 = activeSessionFromRow(row);
    else if (kind === 2) recentSessions.push(recentSessionFromRow(row));
  }
  return { activeSession: activeSession2, recentSessions };
}
async function loadHostSummary(db) {
  const result = await db.prepare(HOST_SUMMARY_SQL).all();
  return parseHostSummaryRows(result?.results || []);
}
var HOST_SUMMARY_SQL;
var init_host_history_summary = __esm({
  "../packages/sh-shared/host-history-summary.mjs"() {
    HOST_SUMMARY_SQL = `WITH active_session AS (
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
    __name(activeSessionFromRow, "activeSessionFromRow");
    __name(recentSessionFromRow, "recentSessionFromRow");
    __name(parseHostSummaryRows, "parseHostSummaryRows");
    __name(loadHostSummary, "loadHostSummary");
  }
});

// src/pages-query-api-host-history.js
var pages_query_api_host_history_exports = {};
__export(pages_query_api_host_history_exports, {
  HOST_SUMMARY_SQL: () => HOST_SUMMARY_SQL,
  cachedHostSummary: () => cachedHostSummary,
  loadHostSummary: () => loadHostSummary,
  onRequestGet: () => onRequestGet6,
  parseHostSummaryRows: () => parseHostSummaryRows,
  resetHostSummaryCache: () => resetHostSummaryCache
});
function json4(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=30, s-maxage=60, stale-while-revalidate=300"
    }
  });
}
function intParam(value, fallback, min, max) {
  const parsed = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}
function summaryStateFor(db) {
  let state = summaryStates.get(db);
  if (!state) {
    state = { value: null, hasValue: false, expiresAt: 0, pending: null };
    summaryStates.set(db, state);
  }
  return state;
}
async function cachedHostSummary(db, now = Date.now()) {
  const state = summaryStateFor(db);
  if (state.hasValue && state.expiresAt > now) return state.value;
  if (state.pending) return state.pending;
  state.pending = loadHostSummary(db).then((value) => {
    state.value = value;
    state.hasValue = true;
    state.expiresAt = Date.now() + SUMMARY_CACHE_MS;
    return value;
  }).catch((error) => {
    state.hasValue = false;
    state.value = null;
    state.expiresAt = 0;
    throw error;
  }).finally(() => {
    state.pending = null;
  });
  return state.pending;
}
function resetHostSummaryCache(db = null) {
  if (db) summaryStates.delete(db);
  else summaryStates = /* @__PURE__ */ new WeakMap();
}
async function onRequestGet6({ request, env }) {
  if (!env.OTHER_DB) return json4({ ok: false, error: "OTHER_DB binding missing" }, 500);
  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") || "summary";
  try {
    if (mode === "sessions") {
      const limit = intParam(url.searchParams.get("limit"), 50, 1, 500);
      const result = await env.OTHER_DB.prepare(`
        SELECT id, source_scope, handle, account_id, station_id, broadcast_id,
               started_at, confirmed_at, ended_at, status, detection_reason,
               end_reason, peak_listeners, average_listeners,
               total_listens_start, total_listens_end,
               followers_start, followers_end, total_streams_start, total_streams_end,
               track_count, last_observed_at
        FROM sh_host_broadcast_sessions
        WHERE handle = 'sakurazaka46jp'
        ORDER BY started_at DESC
        LIMIT ?
      `).bind(limit).all();
      return json4({ ok: true, mode, handle: "sakurazaka46jp", rows: result.results || [] });
    }
    if (mode === "session") {
      const sessionId = intParam(url.searchParams.get("id"), 0, 1, Number.MAX_SAFE_INTEGER);
      if (!sessionId) return json4({ ok: false, error: "id is required" }, 400);
      const [sessionResult, snapshots, queues, tracks] = await env.OTHER_DB.batch([
        env.OTHER_DB.prepare(`SELECT
          id,source_scope,handle,account_id,station_id,broadcast_id,broadcast_stream_id,
          started_at,confirmed_at,ended_at,status,detection_reason,end_reason,
          buddies_station_id,channel_id,channel_alias,total_listens_start,total_listens_end,
          followers_start,followers_end,total_streams_start,total_streams_end,
          peak_listeners,listener_sum,listener_sample_count,average_listeners,
          track_count,last_observed_at
          FROM sh_host_broadcast_sessions
          WHERE id=? AND handle='sakurazaka46jp' LIMIT 1`).bind(sessionId),
        env.OTHER_DB.prepare(`SELECT observed_at,listener_count,guest_count,total_listens,
          is_broadcasting,current_track_id,current_spotify_id,queue_id,queue_start_time
          FROM sh_host_station_snapshots
          WHERE session_id=? ORDER BY observed_at ASC LIMIT 10000`).bind(sessionId),
        env.OTHER_DB.prepare(`SELECT id,observed_at,queue_id,queue_start_time,is_paused,
          queue_hash,current_track_id,current_spotify_id
          FROM sh_host_queue_snapshots
          WHERE session_id=? ORDER BY observed_at ASC LIMIT 1000`).bind(sessionId),
        env.OTHER_DB.prepare(`SELECT observed_at,queue_start_time,position,queue_track_id,
          stationhead_track_id,spotify_id,deezer_id,
          isrc,duration_ms,preview_url,bite_count
          FROM sh_host_queue_items
          WHERE session_id=? ORDER BY queue_start_time ASC,position ASC LIMIT 10000`).bind(sessionId)
      ]);
      const session = sessionResult.results?.[0] || null;
      if (!session) return json4({ ok: false, error: "session not found" }, 404);
      return json4({
        ok: true,
        mode,
        session,
        snapshots: snapshots.results || [],
        queues: queues.results || [],
        tracks: tracks.results || []
      });
    }
    if (mode !== "summary") return json4({ ok: false, error: `unsupported mode: ${mode}` }, 400);
    const summary = await cachedHostSummary(env.OTHER_DB);
    return json4({
      ok: true,
      mode: "summary",
      sakurazaka46jp_active_session: summary.activeSession,
      sakurazaka46jp_recent_sessions: summary.recentSessions
    });
  } catch (error) {
    console.error(error);
    return json4({ ok: false, error: error?.message || "database error" }, 500);
  }
}
var SUMMARY_CACHE_MS, summaryStates;
var init_pages_query_api_host_history = __esm({
  "src/pages-query-api-host-history.js"() {
    init_host_history_summary();
    __name(json4, "json");
    __name(intParam, "intParam");
    SUMMARY_CACHE_MS = 30 * 1e3;
    summaryStates = /* @__PURE__ */ new WeakMap();
    __name(summaryStateFor, "summaryStateFor");
    __name(cachedHostSummary, "cachedHostSummary");
    __name(resetHostSummaryCache, "resetHostSummaryCache");
    __name(onRequestGet6, "onRequestGet");
  }
});

// ../packages/sh-shared/stationhead-ranking-hosts.mjs
function stationheadRankingHostKey(value) {
  return String(value || "").trim().toLowerCase();
}
function stationheadChannelNameForHost(value) {
  return STATIONHEAD_CHANNEL_BY_HOST.get(stationheadRankingHostKey(value)) || null;
}
var STATIONHEAD_CHANNEL_BY_HOST;
var init_stationhead_ranking_hosts = __esm({
  "../packages/sh-shared/stationhead-ranking-hosts.mjs"() {
    STATIONHEAD_CHANNEL_BY_HOST = /* @__PURE__ */ new Map([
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
    __name(stationheadRankingHostKey, "stationheadRankingHostKey");
    __name(stationheadChannelNameForHost, "stationheadChannelNameForHost");
  }
});

// src/pages-query-history-ranking.js
function safeText(value, max = 100) {
  return String(value || "").trim().slice(0, max);
}
function validDate3(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}
function validRank(value) {
  const number = finiteNumber(value);
  return number != null && number > 0;
}
function correctKnownHostMetadata(row) {
  const next = { ...row };
  const key = stationheadRankingHostKey(next.host_name);
  const channel = stationheadChannelNameForHost(key);
  if (channel) next.stationhead_channel_name = channel;
  if (key === "sbuddies1819") {
    next.artist_name = "SB19";
    next.fandom_type = "fandom";
    next.fandom_label = "SB19(\u30D5\u30A1\u30F3\u30C0\u30E0)";
    next.stationhead_channel_name = "ATIN";
  }
  return next;
}
function uniqueHosts(rows) {
  const result = [];
  const seen = /* @__PURE__ */ new Set();
  for (const row of rows || []) {
    const text5 = String(row?.host_name || "").trim();
    const key = stationheadRankingHostKey(text5);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(text5);
  }
  return result;
}
function sortRankingRows(rows, hostOrder = []) {
  const order = new Map(hostOrder.map((host, index) => [stationheadRankingHostKey(host), index]));
  return rows.sort((a, b) => {
    const dateOrder = String(b.ranking_date).localeCompare(String(a.ranking_date));
    if (dateOrder !== 0) return dateOrder;
    const aOrder = order.get(stationheadRankingHostKey(a.host_name));
    const bOrder = order.get(stationheadRankingHostKey(b.host_name));
    if (aOrder != null || bOrder != null) return (aOrder ?? 9999) - (bOrder ?? 9999);
    const aRank = finiteNumber(a.rank);
    const bRank = finiteNumber(b.rank);
    if (aRank != null || bRank != null) return (aRank ?? 9999) - (bRank ?? 9999);
    return String(a.host_name || "").localeCompare(String(b.host_name || ""));
  });
}
function addRankChanges(rows) {
  const groups = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const key = stationheadRankingHostKey(row.host_name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  for (const hostRows of groups.values()) {
    hostRows.sort((a, b) => String(a.ranking_date).localeCompare(String(b.ranking_date)));
    let previous = null;
    for (const row of hostRows) {
      const currentRank = finiteNumber(row.rank);
      const previousRank = previous ? finiteNumber(previous.rank) : null;
      row.is_out_of_rank = currentRank == null;
      row.previous_rank = previousRank;
      row.previous_out_of_rank = Boolean(previous && previousRank == null);
      row.rank_change = previousRank != null && currentRank != null ? previousRank - currentRank : null;
      previous = row;
    }
  }
  return rows;
}
function summarizeHostRankings(actualRows) {
  const groups = /* @__PURE__ */ new Map();
  for (const row of actualRows || []) {
    const rank = finiteNumber(row?.rank);
    const week = String(row?.ranking_date || "");
    const name = String(row?.host_name || "").trim();
    const key = stationheadRankingHostKey(name);
    if (!key || !validDate3(week) || rank == null || rank <= 0) continue;
    if (!groups.has(key)) {
      groups.set(key, {
        host_name: name,
        artist_name: String(row?.artist_name || "").trim() || null,
        fandom_type: row?.fandom_type === "official" ? "official" : row?.artist_name ? "fandom" : null,
        fandom_label: String(row?.fandom_label || "").trim() || null,
        stationhead_channel_name: String(row?.stationhead_channel_name || "").trim() || null,
        by_week: /* @__PURE__ */ new Map()
      });
    }
    const group = groups.get(key);
    const previous = group.by_week.get(week);
    if (previous == null || rank < previous) group.by_week.set(week, rank);
  }
  const summaries = [...groups.values()].map((group) => {
    const ranks = [...group.by_week.values()];
    const summary = {
      host_name: group.host_name,
      ranked_weeks: ranks.length,
      average_rank: ranks.reduce((sum, rank) => sum + rank, 0) / ranks.length,
      best_rank: Math.min(...ranks),
      worst_rank: Math.max(...ranks)
    };
    if (group.fandom_label) {
      summary.artist_name = group.artist_name;
      summary.fandom_type = group.fandom_type;
      summary.fandom_label = group.fandom_label;
      summary.stationhead_channel_name = group.stationhead_channel_name;
    }
    return summary;
  }).sort((a, b) => b.ranked_weeks - a.ranked_weeks || a.average_rank - b.average_rank || a.best_rank - b.best_rank || a.worst_rank - b.worst_rank || a.host_name.localeCompare(b.host_name));
  let previousWeeks = null;
  let previousPosition = 0;
  return summaries.map((summary, index) => {
    const position = previousWeeks === summary.ranked_weeks ? previousPosition : index + 1;
    previousWeeks = summary.ranked_weeks;
    previousPosition = position;
    return { position, ...summary };
  });
}
function inRange(row, from, to) {
  const week = String(row?.ranking_date || row?.period_key || "");
  return validDate3(week) && week >= from && week <= to;
}
function matchingHostKeys(rows, search) {
  const needle = stationheadRankingHostKey(search);
  if (!needle) return /* @__PURE__ */ new Set();
  const keys = /* @__PURE__ */ new Set();
  for (const row of rows || []) {
    const name = stationheadRankingHostKey(row?.host_name);
    const alias = stationheadRankingHostKey(row?.host_alias);
    if (name && name.includes(needle) || alias && alias.includes(needle)) keys.add(name);
  }
  return keys;
}
async function loadLeaderboardReadModel(env) {
  const response = await fetchPagesReadModel(env, LEADERBOARD_MODEL_KEY);
  if (!response?.ok) return null;
  let model;
  try {
    model = await response.json();
  } catch {
    return null;
  }
  if (!model || typeof model !== "object" || Array.isArray(model)) return null;
  return {
    model,
    refreshed_at: Number(response.headers.get("x-materialized-at")) || Number(model.refreshed_at) || null,
    source_max_ranking_date: model.source_max_ranking_date || null,
    read_path: "leaderboard-r2-read-model"
  };
}
function readModelUnavailable(from, to, scope, hostSearch) {
  return json5({
    ok: true,
    mode: "ranking",
    from,
    to,
    scope,
    host_search: hostSearch,
    featured_hosts: FEATURED_HOSTS,
    chart_hosts: [],
    host_rankings: [],
    rows: [],
    weekly_metrics: [],
    ranking_weeks: [],
    ranking_types: [],
    host_count: 0,
    ranking_summary: { week_count: 0, host_count: 0, ranked_entry_count: 0, out_of_rank_count: 0 },
    setup_required: true,
    read_path: "leaderboard-r2-read-model"
  });
}
async function loadRanking(requestUrl2, env) {
  const from = requestUrl2.searchParams.get("from") || "2024-06-01";
  const to = requestUrl2.searchParams.get("to") || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const hostSearch = safeText(requestUrl2.searchParams.get("host"));
  const scope = requestUrl2.searchParams.get("scope") === "all" ? "all" : "featured";
  const limit = Math.min(Math.max(Number(requestUrl2.searchParams.get("limit")) || 5e3, 20), 1e4);
  try {
    const loaded = await loadLeaderboardReadModel(env);
    if (!loaded?.model) return readModelUnavailable(from, to, scope, hostSearch);
    const { model } = loaded;
    const sourceActual = (Array.isArray(model.actual_rows) ? model.actual_rows : []).filter((row) => inRange(row, from, to)).map(correctKnownHostMetadata);
    const sourceCompleted = (Array.isArray(model.completed_rows) ? model.completed_rows : []).filter((row) => inRange(row, from, to)).map(correctKnownHostMetadata);
    const featured = new Set(FEATURED_HOSTS.map(stationheadRankingHostKey));
    let selectedKeys;
    if (hostSearch) {
      selectedKeys = matchingHostKeys(sourceCompleted.length ? sourceCompleted : sourceActual, hostSearch);
    } else if (scope === "featured") {
      selectedKeys = featured;
    } else {
      selectedKeys = new Set(uniqueHosts(sourceActual).map(stationheadRankingHostKey).filter((key) => !featured.has(key)));
    }
    const actualRowsAll = sourceActual.filter((row) => selectedKeys.has(stationheadRankingHostKey(row.host_name)));
    const completedRows = sourceCompleted.filter((row) => selectedKeys.has(stationheadRankingHostKey(row.host_name)));
    const truncated = actualRowsAll.length > limit;
    const actualRows = actualRowsAll.slice(0, limit).map((row) => ({ ...row }));
    const aggregateAllHosts = scope === "all" && !hostSearch;
    const rows = aggregateAllHosts ? actualRows : completedRows.map((row) => ({ ...row }));
    addRankChanges(rows);
    sortRankingRows(rows, scope === "featured" && !hostSearch ? FEATURED_HOSTS : []);
    const hostRankings = summarizeHostRankings(actualRowsAll);
    const chartHosts = scope === "featured" && !hostSearch ? FEATURED_HOSTS : hostRankings[0]?.host_name ? [hostRankings[0].host_name] : [];
    const rankingWeeks = (Array.isArray(model.ranking_weeks) ? model.ranking_weeks : []).filter((week) => validDate3(week) && week >= from && week <= to);
    const weeklyMetrics = (Array.isArray(model.weekly_metrics) ? model.weekly_metrics : []).filter((row) => inRange(row, from, to)).map((row) => ({ ...row, ranking_date: row.period_key }));
    const hostCount = hostSearch ? selectedKeys.size : scope === "featured" ? FEATURED_HOSTS.length : uniqueHosts(actualRowsAll).length;
    const outOfRankCount = completedRows.filter((row) => !validRank(row.rank)).length;
    return json5({
      ok: true,
      mode: "ranking",
      from,
      to,
      scope,
      host_search: hostSearch,
      featured_hosts: FEATURED_HOSTS,
      chart_hosts: chartHosts,
      host_rankings: hostRankings,
      rows,
      weekly_metrics: weeklyMetrics,
      ranking_weeks: rankingWeeks,
      ranking_types: [...new Set(actualRowsAll.map((row) => row.ranking_type).filter(Boolean))],
      host_count: hostCount,
      ranking_summary: {
        week_count: rankingWeeks.length,
        host_count: hostRankings.length,
        ranked_entry_count: actualRowsAll.filter((row) => validRank(row.rank)).length,
        out_of_rank_count: outOfRankCount
      },
      truncated,
      live_overlay_count: 0,
      latest_live_observed_at: null,
      materialized_at: loaded.refreshed_at,
      source_max_ranking_date: loaded.source_max_ranking_date,
      read_path: loaded.read_path
    }, 200, { "cache-control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120" });
  } catch (error) {
    if (/no such table|no such column/i.test(String(error?.message || ""))) {
      return readModelUnavailable(from, to, scope, hostSearch);
    }
    throw error;
  }
}
var JSON_HEADERS3, LEADERBOARD_MODEL_KEY, FEATURED_HOSTS, json5;
var init_pages_query_history_ranking = __esm({
  "src/pages-query-history-ranking.js"() {
    init_stationhead_ranking_hosts();
    init_pages_query_read_model();
    init_shared_utils();
    JSON_HEADERS3 = {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=900, stale-while-revalidate=3600"
    };
    LEADERBOARD_MODEL_KEY = "leaderboard";
    FEATURED_HOSTS = ["sakuramankai", "sakurazaka46jp", "nogizaka46smej"];
    json5 = /* @__PURE__ */ __name((data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS3, ...headers } }), "json");
    __name(safeText, "safeText");
    __name(validDate3, "validDate");
    __name(validRank, "validRank");
    __name(correctKnownHostMetadata, "correctKnownHostMetadata");
    __name(uniqueHosts, "uniqueHosts");
    __name(sortRankingRows, "sortRankingRows");
    __name(addRankChanges, "addRankChanges");
    __name(summarizeHostRankings, "summarizeHostRankings");
    __name(inRange, "inRange");
    __name(matchingHostKeys, "matchingHostKeys");
    __name(loadLeaderboardReadModel, "loadLeaderboardReadModel");
    __name(readModelUnavailable, "readModelUnavailable");
    __name(loadRanking, "loadRanking");
  }
});

// ../packages/sh-shared/history-summary-contract.mjs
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
var SUMMARY_TABLES;
var init_history_summary_contract = __esm({
  "../packages/sh-shared/history-summary-contract.mjs"() {
    SUMMARY_TABLES = Object.freeze({
      daily: "sh_daily_summary",
      weekly: "sh_weekly_summary",
      monthly: "sh_monthly_summary"
    });
    __name(previousSummaryPeriodKey, "previousSummaryPeriodKey");
  }
});

// ../packages/sh-shared/rollup-summary-sql.mjs
var SUMMARY_COLUMNS, MINUTE_STREAM_VALUE_SQL, MINUTE_DAILY_ROWS_CTE, MINUTE_DAILY_SUMMARY_SQL;
var init_rollup_summary_sql = __esm({
  "../packages/sh-shared/rollup-summary-sql.mjs"() {
    SUMMARY_COLUMNS = `period_key,period_start,period_end,sample_count,reliable_sample_count,
listener_avg,listener_min,listener_max,stream_start,stream_end,stream_growth,
member_start,member_end,member_growth,likes_max,distinct_tracks,primary_host,
quality_score,quality_flags`;
    MINUTE_STREAM_VALUE_SQL = `CASE
  WHEN source_code IN (3,4) THEN CASE WHEN total_listens>0 THEN total_listens END
  WHEN current_stream_count IS NOT NULL
  AND current_stream_count>0 AND current_stream_count IS NOT total_listens
  THEN current_stream_count END`;
    MINUTE_DAILY_ROWS_CTE = `WITH daily_fact_rows AS MATERIALIZED (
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
    MINUTE_DAILY_SUMMARY_SQL = `${MINUTE_DAILY_ROWS_CTE}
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
  }
});

// ../packages/sh-shared/known-history-gap.mjs
function requestBounds(from, to) {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`) + DAY_MS5;
  return Number.isFinite(start) && Number.isFinite(end) ? { start, end } : null;
}
function overlaps(left, right) {
  return Boolean(left && right && left.start < right.end && left.end > right.start);
}
function mondayKey(dateKey) {
  const date = /* @__PURE__ */ new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}
function addDays(dateKey, days) {
  const date = /* @__PURE__ */ new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
function addMonth(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}
function isKnownMissingPeriod(mode, periodKey) {
  const bounds = expectedPeriodBounds(mode, periodKey);
  return GAP_RANGES.some((range) => overlaps(bounds, range));
}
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
var DAY_MS5, KNOWN_HISTORY_GAP_RANGES, KNOWN_HISTORY_GAP_START, KNOWN_HISTORY_GAP_END, GAP_RANGES, MISSING_VALUE, MISSING_FIELDS;
var init_known_history_gap = __esm({
  "../packages/sh-shared/known-history-gap.mjs"() {
    init_period_completeness();
    DAY_MS5 = 864e5;
    KNOWN_HISTORY_GAP_RANGES = Object.freeze([
      { start: "2025-09-13", end: "2025-09-23" },
      { start: "2026-01-14", end: "2026-06-22" }
    ]);
    KNOWN_HISTORY_GAP_START = "2026-01-14";
    KNOWN_HISTORY_GAP_END = "2026-06-22";
    GAP_RANGES = KNOWN_HISTORY_GAP_RANGES.map(({ start, end }) => ({
      start: Date.parse(`${start}T00:00:00Z`),
      end: Date.parse(`${end}T00:00:00Z`) + DAY_MS5
    }));
    MISSING_VALUE = "-";
    MISSING_FIELDS = [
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
    __name(requestBounds, "requestBounds");
    __name(overlaps, "overlaps");
    __name(mondayKey, "mondayKey");
    __name(addDays, "addDays");
    __name(addMonth, "addMonth");
    __name(isKnownMissingPeriod, "isKnownMissingPeriod");
    __name(knownMissingPeriodKeys, "knownMissingPeriodKeys");
    __name(missingRow, "missingRow");
    __name(materializeKnownMissingPeriods, "materializeKnownMissingPeriods");
  }
});

// ../packages/sh-shared/materialized-history-summary.mjs
function finiteNumber3(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
function summaryLimit(mode) {
  if (mode === "daily") return 800;
  if (mode === "weekly") return 160;
  return 60;
}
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
function trackPeriodKey(mode, day) {
  if (mode === "daily") return day;
  if (mode === "monthly") return day.slice(0, 7);
  const timestamp2 = Date.parse(`${day}T00:00:00Z`);
  const date = new Date(timestamp2);
  const offset = (date.getUTCDay() + 6) % 7;
  return new Date(timestamp2 - offset * 864e5).toISOString().slice(0, 10);
}
async function objectJson2(object) {
  if (!object) return null;
  if (typeof object.json === "function") return object.json();
  if (typeof object.text === "function") return JSON.parse(await object.text());
  return null;
}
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
async function loadTrackCountsFromR2(r2, mode, from, to) {
  const payload = await objectJson2(await r2.get(TRACK_HISTORY_DAY_INDEX_KEY2));
  if (!payload || Number(payload.version) !== 1 || !Array.isArray(payload.dates)) return /* @__PURE__ */ new Map();
  const counts = payload.play_counts && typeof payload.play_counts === "object" ? payload.play_counts : {};
  const rows = payload.dates.map(String).filter((day) => isRealIsoDate(day) && day >= from && day <= to).map((day) => ({ play_date: day, play_count: counts[day] })).filter((row) => finiteNumber3(row.play_count) != null);
  return aggregateTrackCounts(mode, rows);
}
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
var MAX_DAILY_MINUTE_SAMPLES, TRACK_HISTORY_DAY_INDEX_KEY2;
var init_materialized_history_summary = __esm({
  "../packages/sh-shared/materialized-history-summary.mjs"() {
    init_api_utils();
    init_rollup_summary_sql();
    init_history_summary_contract();
    init_period_completeness();
    init_known_history_gap();
    MAX_DAILY_MINUTE_SAMPLES = 1440;
    TRACK_HISTORY_DAY_INDEX_KEY2 = "track-history-days/v1/index.json";
    __name(finiteNumber3, "finiteNumber");
    __name(summaryLimit, "summaryLimit");
    __name(validateDailySummaryRows, "validateDailySummaryRows");
    __name(trackPeriodKey, "trackPeriodKey");
    __name(objectJson2, "objectJson");
    __name(aggregateTrackCounts, "aggregateTrackCounts");
    __name(loadTrackCountsFromR2, "loadTrackCountsFromR2");
    __name(loadTrackCountsFromService, "loadTrackCountsFromService");
    __name(loadPeriodTrackCounts, "loadPeriodTrackCounts");
    __name(loadMaterializedSummary, "loadMaterializedSummary");
  }
});

// ../packages/sh-shared/broadcast-history.mjs
function parseDateStart(value, fallback) {
  const text5 = /^\d{4}-\d{2}-\d{2}$/.test(value || "") ? value : fallback;
  return Date.parse(`${text5}T00:00:00Z`);
}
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
async function loadBroadcastPayload(env, from, to) {
  const fromTs = parseDateStart(from, "2024-06-01");
  const toTs = parseDateStart(to, todayUtcString()) + DAY_MS6;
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
var DAY_MS6, OFFICIAL_BROADCAST_METADATA, todayUtcString, BROADCAST_SUMMARY_SQL, BROADCAST_READ_MODEL_SQL;
var init_broadcast_history = __esm({
  "../packages/sh-shared/broadcast-history.mjs"() {
    DAY_MS6 = 864e5;
    OFFICIAL_BROADCAST_METADATA = /* @__PURE__ */ new Map([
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
    __name(parseDateStart, "parseDateStart");
    todayUtcString = /* @__PURE__ */ __name(() => (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), "todayUtcString");
    BROADCAST_SUMMARY_SQL = `SELECT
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
    BROADCAST_READ_MODEL_SQL = `SELECT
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
    __name(parseBroadcastSummaryRows, "parseBroadcastSummaryRows");
    __name(queryBroadcastRows, "queryBroadcastRows");
    __name(loadBroadcastPayload, "loadBroadcastPayload");
  }
});

// src/pages-query-api-history.js
var pages_query_api_history_exports = {};
__export(pages_query_api_history_exports, {
  BROADCAST_READ_MODEL_SQL: () => BROADCAST_READ_MODEL_SQL,
  BROADCAST_SUMMARY_SQL: () => BROADCAST_SUMMARY_SQL,
  cachedHistoryLoad: () => cachedHistoryLoad,
  cachedHistoryResponse: () => cachedHistoryResponse,
  loadBroadcastPayload: () => loadBroadcastPayload,
  onRequestGet: () => onRequestGet7,
  parseBroadcastSummaryRows: () => parseBroadcastSummaryRows,
  resetHistoryLoadCache: () => resetHistoryLoadCache
});
function rankingCacheKey(url) {
  const from = url.searchParams.get("from") || "2024-06-01";
  const to = url.searchParams.get("to") || todayUtcString2();
  const scope = url.searchParams.get("scope") === "all" ? "all" : "featured";
  const host = String(url.searchParams.get("host") || "").trim().slice(0, 100).toLowerCase();
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 5e3, 20), 1e4);
  return `ranking:v1:${from}:${to}:${scope}:${host}:${limit}`;
}
function promoteCacheEntry(key, entry) {
  historyLoadCache.delete(key);
  historyLoadCache.set(key, entry);
}
async function cachedHistoryLoad(key, ttlMs, loader, now = Date.now()) {
  const cached = historyLoadCache.get(key);
  if (cached?.expiresAt > now && Object.hasOwn(cached, "value")) {
    promoteCacheEntry(key, cached);
    return cached.value;
  }
  if (cached?.pending) {
    promoteCacheEntry(key, cached);
    return cached.pending;
  }
  const entry = cached || {};
  entry.pending = Promise.resolve().then(loader).then((value) => {
    entry.value = value;
    entry.expiresAt = Date.now() + ttlMs;
    return value;
  }).catch((error) => {
    historyLoadCache.delete(key);
    throw error;
  }).finally(() => {
    entry.pending = null;
  });
  promoteCacheEntry(key, entry);
  while (historyLoadCache.size > HISTORY_CACHE_MAX) historyLoadCache.delete(historyLoadCache.keys().next().value);
  return entry.pending;
}
function resetHistoryLoadCache() {
  historyLoadCache.clear();
}
async function snapshotResponse(response) {
  return {
    body: await response.text(),
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers.entries()]
  };
}
function restoreResponse(snapshot) {
  return new Response(snapshot.body, {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers: snapshot.headers
  });
}
async function cachedHistoryResponse(key, ttlMs, loader) {
  try {
    const snapshot = await cachedHistoryLoad(key, ttlMs, async () => {
      const response = await loader();
      const value = await snapshotResponse(response);
      if (!response.ok) {
        const error = new Error(`history response ${response.status}`);
        error.responseSnapshot = value;
        throw error;
      }
      return value;
    });
    return restoreResponse(snapshot);
  } catch (error) {
    if (error?.responseSnapshot) return restoreResponse(error.responseSnapshot);
    throw error;
  }
}
async function loadBroadcasts(env, from, to) {
  const payload = await cachedHistoryLoad(
    `broadcasts:v10:${from}:${to}`,
    3e4,
    () => loadBroadcastPayload(env, from, to)
  );
  return json6(payload, 200, {
    "cache-control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120"
  });
}
async function onRequestGet7({ request, env }) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") || "weekly";
  const fromParam = url.searchParams.get("from");
  const toParam = url.searchParams.get("to");
  const from = fromParam || "2024-06-01";
  const to = toParam || todayUtcString2();
  try {
    if (fromParam && !isRealIsoDate(fromParam) || toParam && !isRealIsoDate(toParam)) {
      return json6({ ok: false, error: "from and to must be valid YYYY-MM-DD dates" }, 400, {
        "cache-control": "no-store"
      });
    }
    if (from > to) {
      return json6({ ok: false, error: "from must not be after to" }, 400, {
        "cache-control": "no-store"
      });
    }
    if (Object.hasOwn(SUMMARY_TABLES, mode)) {
      if (!env.OTHER_DB) return json6({ ok: false, error: "OTHER_DB binding missing" }, 500, { "cache-control": "no-store" });
      const summary = await cachedHistoryLoad(
        `summary:v6:${mode}:${from}:${to}`,
        3e4,
        () => loadMaterializedSummary(env, mode, from, to)
      );
      return json6({ ok: true, mode, from, to, timezone: "UTC", ...summary }, 200, {
        "cache-control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120"
      });
    }
    if (mode === "ranking") {
      return cachedHistoryResponse(
        rankingCacheKey(url),
        3e4,
        () => loadRanking(url, env)
      );
    }
    if (mode === "broadcasts") {
      if (!env.OTHER_DB) return json6({ ok: false, error: "OTHER_DB binding missing" }, 500, { "cache-control": "no-store" });
      return loadBroadcasts(env, from, to);
    }
    return json6({ ok: false, error: `unsupported history mode: ${mode}` }, 400, { "cache-control": "no-store" });
  } catch (error) {
    return json6({ ok: false, error: error?.message || "history error" }, 500, { "cache-control": "no-store" });
  }
}
var JSON_HEADERS4, json6, HISTORY_CACHE_MAX, historyLoadCache, todayUtcString2;
var init_pages_query_api_history = __esm({
  "src/pages-query-api-history.js"() {
    init_pages_query_history_ranking();
    init_history_summary_contract();
    init_materialized_history_summary();
    init_api_utils();
    init_broadcast_history();
    JSON_HEADERS4 = {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=900, stale-while-revalidate=3600",
      vary: "accept-encoding"
    };
    json6 = /* @__PURE__ */ __name((data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS4, ...headers } }), "json");
    HISTORY_CACHE_MAX = 32;
    historyLoadCache = /* @__PURE__ */ new Map();
    __name(rankingCacheKey, "rankingCacheKey");
    __name(promoteCacheEntry, "promoteCacheEntry");
    __name(cachedHistoryLoad, "cachedHistoryLoad");
    __name(resetHistoryLoadCache, "resetHistoryLoadCache");
    __name(snapshotResponse, "snapshotResponse");
    __name(restoreResponse, "restoreResponse");
    __name(cachedHistoryResponse, "cachedHistoryResponse");
    todayUtcString2 = /* @__PURE__ */ __name(() => (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), "todayUtcString");
    __name(loadBroadcasts, "loadBroadcasts");
    __name(onRequestGet7, "onRequestGet");
  }
});

// src/pages-query-api-sakurazaka46jp.js
var pages_query_api_sakurazaka46jp_exports = {};
__export(pages_query_api_sakurazaka46jp_exports, {
  SAKURAZAKA_CANONICAL_SERIES_SQL: () => SAKURAZAKA_CANONICAL_SERIES_SQL,
  SAKURAZAKA_EVENT_SQL: () => SAKURAZAKA_EVENT_SQL,
  SAKURAZAKA_MINUTE_SERIES_SQL: () => SAKURAZAKA_MINUTE_SERIES_SQL,
  appendSakurazakaSummaryPlaceholders: () => appendSakurazakaSummaryPlaceholders,
  cachedSakurazakaSeries: () => cachedSakurazakaSeries,
  countSakurazakaMissingSummaries: () => countSakurazakaMissingSummaries,
  decodeSakurazakaSeriesRows: () => decodeSakurazakaSeriesRows,
  loadSakurazakaSeriesRows: () => loadSakurazakaSeriesRows,
  mergeSakurazakaSeriesRows: () => mergeSakurazakaSeriesRows,
  onRequestGet: () => onRequestGet8,
  resetSakurazakaSeriesCache: () => resetSakurazakaSeriesCache,
  trimSakurazakaSeries: () => trimSakurazakaSeries,
  validateSakurazakaHistoricalSeries: () => validateSakurazakaHistoricalSeries
});
function dateParam(value, fallback) {
  return isRealIsoDate(value) ? value : fallback;
}
function parseDateStart2(value) {
  return Date.parse(`${value}T00:00:00Z`);
}
function addDays2(timestamp2, days) {
  return timestamp2 + days * 864e5;
}
function todayUtcString3() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}
async function cachedSakurazakaSeries(key, loader, now = Date.now()) {
  const cached = sakurazakaSeriesCache.get(key);
  if (cached?.expiresAt > now && Object.hasOwn(cached, "value")) {
    sakurazakaSeriesCache.delete(key);
    sakurazakaSeriesCache.set(key, cached);
    return cached.value;
  }
  if (cached?.pending) return cached.pending;
  const entry = cached || {};
  entry.pending = Promise.resolve().then(loader).then((value) => {
    entry.value = value;
    entry.expiresAt = Date.now() + SERIES_CACHE_TTL_MS;
    return value;
  }).catch((error) => {
    sakurazakaSeriesCache.delete(key);
    throw error;
  }).finally(() => {
    entry.pending = null;
  });
  sakurazakaSeriesCache.set(key, entry);
  while (sakurazakaSeriesCache.size > SERIES_CACHE_MAX) {
    sakurazakaSeriesCache.delete(sakurazakaSeriesCache.keys().next().value);
  }
  return entry.pending;
}
function resetSakurazakaSeriesCache() {
  sakurazakaSeriesCache.clear();
}
function decodeSakurazakaSeriesRows(rows, source) {
  const result = [];
  for (const row of rows || []) {
    let encoded = [];
    try {
      const parsed = JSON.parse(row.points_json || "[]");
      if (Array.isArray(parsed)) encoded = parsed;
    } catch {
    }
    const samples = [];
    for (const point of encoded) {
      const listener = Number(point?.[1]);
      if (!Number.isFinite(listener)) continue;
      samples.push({
        elapsed: Number(point?.[0]) || 0,
        listener,
        sourceSamples: Number(point?.[2]) || 0
      });
    }
    result.push({
      series_key: String(row.series_key || `${row.event_name}:${row.started_at}`),
      event_name: String(row.event_name || "\u516C\u5F0F\u30EA\u30B9\u30D1"),
      started_at: Number(row.started_at) || null,
      samples,
      source: String(row.source || source),
      sourceTruncated: Number(row.total_points || 0) > MAX_POINTS,
      expectedListenerAverage: Number.isFinite(Number(row.expected_listener_avg)) ? Number(row.expected_listener_avg) : null,
      expectedListenerMaximum: Number.isFinite(Number(row.expected_listener_max)) ? Number(row.expected_listener_max) : null
    });
  }
  return result;
}
function normalizedEventName(value) {
  return String(value || "").normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}
function hasSeriesSamples(row) {
  return Array.isArray(row?.samples) && row.samples.length > 0;
}
function genericEventName(value) {
  const name = normalizedEventName(value);
  return !name || name === "\u516C\u5F0F\u30EA\u30B9\u30D1";
}
function similarEventNames(leftValue, rightValue) {
  const left = normalizedEventName(leftValue);
  const right = normalizedEventName(rightValue);
  if (!left || !right) return false;
  if (left === right) return true;
  return Math.min(left.length, right.length) >= 4 && (left.includes(right) || right.includes(left));
}
function startsNear(left, right) {
  const leftStart = Number(left?.started_at);
  const rightStart = Number(right?.started_at);
  return Number.isFinite(leftStart) && Number.isFinite(rightStart) && Math.abs(leftStart - rightStart) <= DUPLICATE_START_TOLERANCE_MS;
}
function duplicateSeries(primary, fallback) {
  const primaryStart = Number(primary?.started_at);
  const fallbackStart = Number(fallback?.started_at);
  const startsAvailable = Number.isFinite(primaryStart) && Number.isFinite(fallbackStart);
  const startDifference = startsAvailable ? Math.abs(primaryStart - fallbackStart) : Infinity;
  const namesMatch = similarEventNames(primary?.event_name, fallback?.event_name);
  const genericName = genericEventName(primary?.event_name) || genericEventName(fallback?.event_name);
  if (startDifference <= DUPLICATE_START_TOLERANCE_MS && (namesMatch || genericName)) return true;
  if (!namesMatch) return false;
  return !startsAvailable || startDifference <= DUPLICATE_NAME_TOLERANCE_MS;
}
function weightedAverage(samples) {
  let sum = 0;
  let weight = 0;
  for (const sample of Array.isArray(samples) ? samples : []) {
    const value = Number(sample?.listener);
    const sourceSamples = Math.max(1, Number(sample?.sourceSamples) || 1);
    if (!Number.isFinite(value)) continue;
    sum += value * sourceSamples;
    weight += sourceSamples;
  }
  return weight ? sum / weight : null;
}
function validateSakurazakaHistoricalSeries(rows) {
  return (Array.isArray(rows) ? rows : []).map((row) => {
    if (!hasSeriesSamples(row)) return row;
    const expectedAverage = Number(row?.expectedListenerAverage);
    const expectedMaximum = Number(row?.expectedListenerMaximum);
    if (!Number.isFinite(expectedAverage) || expectedAverage <= 0) return row;
    const actualAverage = weightedAverage(row.samples);
    const actualMaximum = Math.max(...row.samples.map((sample) => Number(sample?.listener) || 0));
    const averageMismatch = actualAverage == null || actualAverage < expectedAverage * SUMMARY_MISMATCH_RATIO || actualAverage > expectedAverage * SUMMARY_OVERSHOOT_RATIO;
    const maximumMismatch = Number.isFinite(expectedMaximum) && expectedMaximum > 0 ? actualMaximum < expectedMaximum * SUMMARY_MISMATCH_RATIO || actualMaximum > expectedMaximum * SUMMARY_OVERSHOOT_RATIO : false;
    if (!averageMismatch && !maximumMismatch) return row;
    return {
      ...row,
      samples: [],
      source: "historical_summary_only",
      sourceMismatch: true,
      actualListenerAverage: actualAverage,
      actualListenerMaximum: actualMaximum
    };
  });
}
function mergeSakurazakaSeriesRows(primaryRows, fallbackRows) {
  const primary = (Array.isArray(primaryRows) ? primaryRows : []).filter(hasSeriesSamples);
  const merged = [...primary];
  for (const fallback of Array.isArray(fallbackRows) ? fallbackRows : []) {
    if (!hasSeriesSamples(fallback)) continue;
    if (!primary.some((item) => duplicateSeries(item, fallback))) merged.push(fallback);
  }
  return merged;
}
function appendSakurazakaSummaryPlaceholders(sampleRows, historicalRows) {
  const result = [...Array.isArray(sampleRows) ? sampleRows : []];
  for (const summary of Array.isArray(historicalRows) ? historicalRows : []) {
    if (hasSeriesSamples(summary)) continue;
    const sampledIndex = result.findIndex((item) => duplicateSeries(item, summary) || startsNear(item, summary));
    if (sampledIndex >= 0) {
      result[sampledIndex] = {
        ...result[sampledIndex],
        event_name: summary.event_name || result[sampledIndex].event_name
      };
      continue;
    }
    result.push(summary);
  }
  return result;
}
function countSakurazakaMissingSummaries(historicalRows, summaryCount) {
  const available = (Array.isArray(historicalRows) ? historicalRows : []).filter(hasSeriesSamples).length;
  return Math.max(0, Math.max(0, Number(summaryCount) || 0) - available);
}
function trimSakurazakaSeries(seriesRows, limit = MAX_POINTS) {
  const ordered = [...seriesRows].sort((a, b) => (a.started_at || 0) - (b.started_at || 0));
  const result = [];
  let remaining = limit;
  let originalPoints = 0;
  let sourceTruncated = false;
  for (const row of ordered) {
    const samples = Array.isArray(row.samples) ? row.samples : [];
    originalPoints += samples.length;
    sourceTruncated ||= Boolean(row.sourceTruncated);
    if (!samples.length) {
      result.push({
        event_name: row.event_name,
        started_at: row.started_at,
        points: [],
        source: row.source,
        source_mismatch: Boolean(row.sourceMismatch)
      });
      continue;
    }
    if (remaining <= 0) continue;
    const take = Math.min(samples.length, remaining);
    const points = new Array(take);
    let sourceSamples = 0;
    for (let index = 0; index < take; index += 1) {
      const point = samples[index];
      points[index] = [point.elapsed, point.listener];
      sourceSamples += point.sourceSamples;
    }
    remaining -= take;
    result.push({
      event_name: row.event_name,
      started_at: row.started_at,
      points,
      source_samples: sourceSamples,
      source: row.source
    });
  }
  return { series: result, pointCount: limit - remaining, truncated: sourceTruncated || originalPoints > limit };
}
function staticOfficialEvents(fromTs, toTs) {
  return STATIC_OFFICIAL_EVENTS.filter((event) => Number(event.started_at) >= fromTs && Number(event.started_at) < toTs);
}
async function loadSakurazakaSeriesRows(_minuteDb, otherDb, fromTs, toTs) {
  const historicalRows = [];
  const summaryResult = await otherDb.prepare(SAKURAZAKA_EVENT_SQL).bind(fromTs, toTs).all();
  const summaries = [...summaryResult.results || []];
  for (const event of staticOfficialEvents(fromTs, toTs)) {
    if (!summaries.some((summary) => duplicateSeries(summary, event))) summaries.push(event);
  }
  summaries.sort((a, b) => (Number(a.started_at) || 0) - (Number(b.started_at) || 0));
  let canonicalRows = [];
  try {
    const canonicalResult = await otherDb.prepare(SAKURAZAKA_CANONICAL_SERIES_SQL).bind(fromTs, toTs).all();
    canonicalRows = canonicalResult.results || [];
  } catch (error) {
    if (!/no such table/i.test(String(error?.message || ""))) throw error;
  }
  const canonicalByEvent = new Map(canonicalRows.map((row) => [String(row.event_name || ""), row]));
  for (const summary of summaries) {
    const canonical2 = canonicalByEvent.get(String(summary.event_name || ""));
    if (canonical2) {
      historicalRows.push({
        ...canonical2,
        series_key: `canonical:${summary.event_name}`,
        expected_listener_avg: canonical2.expected_listener_avg ?? summary.listener_avg,
        expected_listener_max: canonical2.expected_listener_max ?? summary.listener_max
      });
      continue;
    }
    historicalRows.push({
      series_key: `summary:${summary.event_name}`,
      event_name: summary.event_name,
      started_at: summary.started_at,
      points_json: "[]",
      point_count: 0,
      total_points: 0,
      expected_listener_avg: summary.listener_avg,
      expected_listener_max: summary.listener_max,
      source: "historical_summary_only"
    });
  }
  const decodedHistorical = decodeSakurazakaSeriesRows(historicalRows, "historical_import");
  return {
    historical: validateSakurazakaHistoricalSeries(decodedHistorical),
    failSafe: [],
    summaryCount: summaries.length
  };
}
async function loadSakurazakaSeries(env, from, to) {
  const fromTs = parseDateStart2(from);
  const toTs = addDays2(parseDateStart2(to), 1);
  const { historical, failSafe, summaryCount } = await loadSakurazakaSeriesRows(
    null,
    env.OTHER_DB,
    fromTs,
    toTs
  );
  const sampled = mergeSakurazakaSeriesRows(historical, failSafe);
  const merged = appendSakurazakaSummaryPlaceholders(sampled, historical);
  const trimmed = trimSakurazakaSeries(merged);
  const historicalSeriesCount = historical.filter(hasSeriesSamples).length;
  let failSafeEventCount = 0;
  for (const item of trimmed.series) {
    if (item.source === "official_news_fail_safe") failSafeEventCount += 1;
  }
  return {
    ok: true,
    subject: "sakurazaka46jp",
    from,
    to,
    timezone: "UTC",
    series: trimmed.series,
    event_count: trimmed.series.length,
    summary_event_count: summaryCount,
    historical_series_count: historicalSeriesCount,
    missing_series_count: countSakurazakaMissingSummaries(historical, summaryCount),
    point_count: trimmed.pointCount,
    fail_safe_event_count: failSafeEventCount,
    truncated: trimmed.truncated,
    x_origin: "broadcast_start",
    x_unit: "minute",
    read_path: "official-broadcast-read-model"
  };
}
async function onRequestGet8({ request, env }) {
  if (!env.OTHER_DB) return json7({ ok: false, error: "history database binding missing" }, 500);
  try {
    const url = new URL(request.url);
    const today = todayUtcString3();
    const fromParam = url.searchParams.get("from");
    const toParam = url.searchParams.get("to");
    if (fromParam && !isRealIsoDate(fromParam) || toParam && !isRealIsoDate(toParam)) {
      return json7({ ok: false, error: "from and to must be valid YYYY-MM-DD dates" }, 400);
    }
    const from = dateParam(fromParam, "2024-05-01");
    const to = dateParam(toParam, today);
    if (from > to) return json7({ ok: false, error: "from must not be after to" }, 400);
    const payload = await cachedSakurazakaSeries(
      `sakurazaka46jp:v${SERIES_CACHE_VERSION}:${from}:${to}`,
      () => loadSakurazakaSeries(env, from, to)
    );
    return json7(payload);
  } catch (error) {
    return json7({ ok: false, error: error?.message || "sakurazaka46jp series error" }, 500);
  }
}
var JSON_HEADERS5, MAX_POINTS, SERIES_CACHE_TTL_MS, SERIES_CACHE_MAX, SERIES_CACHE_VERSION, DUPLICATE_START_TOLERANCE_MS, DUPLICATE_NAME_TOLERANCE_MS, SUMMARY_MISMATCH_RATIO, SUMMARY_OVERSHOOT_RATIO, sakurazakaSeriesCache, STATIC_OFFICIAL_EVENTS, json7, SAKURAZAKA_EVENT_SQL, SAKURAZAKA_CANONICAL_SERIES_SQL, SAKURAZAKA_MINUTE_SERIES_SQL;
var init_pages_query_api_sakurazaka46jp = __esm({
  "src/pages-query-api-sakurazaka46jp.js"() {
    init_api_utils();
    JSON_HEADERS5 = {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=7200",
      vary: "accept-encoding"
    };
    MAX_POINTS = 12e4;
    SERIES_CACHE_TTL_MS = 5 * 60 * 1e3;
    SERIES_CACHE_MAX = 8;
    SERIES_CACHE_VERSION = 11;
    DUPLICATE_START_TOLERANCE_MS = 15 * 60 * 1e3;
    DUPLICATE_NAME_TOLERANCE_MS = 6 * 60 * 60 * 1e3;
    SUMMARY_MISMATCH_RATIO = 0.45;
    SUMMARY_OVERSHOOT_RATIO = 1.8;
    sakurazakaSeriesCache = /* @__PURE__ */ new Map();
    STATIC_OFFICIAL_EVENTS = Object.freeze([
      Object.freeze({
        event_name: "2026.09.21 \u300EROCK IN JAPAN FESTIVAL 2026 SETLIST LISTENING PARTY\u300F",
        started_at: 17899587e5,
        ended_at: null
      })
    ]);
    json7 = /* @__PURE__ */ __name((data, status = 200) => new Response(JSON.stringify(data), {
      status,
      headers: status === 200 ? JSON_HEADERS5 : { ...JSON_HEADERS5, "cache-control": "no-store" }
    }), "json");
    __name(dateParam, "dateParam");
    __name(parseDateStart2, "parseDateStart");
    __name(addDays2, "addDays");
    __name(todayUtcString3, "todayUtcString");
    __name(cachedSakurazakaSeries, "cachedSakurazakaSeries");
    __name(resetSakurazakaSeriesCache, "resetSakurazakaSeriesCache");
    SAKURAZAKA_EVENT_SQL = `SELECT event_name,started_at,ended_at,sample_count,listener_avg,listener_max
FROM sh_official_broadcast_summary
WHERE host_handle='sakurazaka46jp' AND started_at>=? AND started_at<?
ORDER BY started_at ASC`;
    SAKURAZAKA_CANONICAL_SERIES_SQL = `SELECT
  series.event_name,series.started_at,series.points_json,
  json_array_length(series.points_json) AS point_count,
  json_array_length(series.points_json) AS total_points,
  summary.listener_avg AS expected_listener_avg,
  summary.listener_max AS expected_listener_max,
  'google_sheets_canonical' AS source
FROM sh_official_broadcast_series series
LEFT JOIN sh_official_broadcast_summary summary
  ON summary.host_handle=series.host_handle AND summary.event_name=series.event_name
WHERE series.host_handle='sakurazaka46jp' AND series.started_at>=? AND series.started_at<?
ORDER BY series.started_at ASC`;
    SAKURAZAKA_MINUTE_SERIES_SQL = `WITH target_host AS (
  SELECT id FROM sh_hosts
  WHERE lower(COALESCE(current_handle,''))='sakurazaka46jp'
  LIMIT 1
), target_sessions AS (
  SELECT s.id
  FROM target_host h
  CROSS JOIN sh_broadcast_sessions s
  WHERE s.host_id=h.id
), candidate_points AS (
  SELECT f.id AS fact_id,f.minute_at,f.listener_count
  FROM target_sessions target
  CROSS JOIN sh_minute_facts f
  WHERE f.broadcast_session_id=target.id
    AND f.minute_at>=?2 AND f.minute_at<?3
    AND f.listener_count IS NOT NULL
  UNION
  SELECT f.id AS fact_id,f.minute_at,f.listener_count
  FROM target_host h
  CROSS JOIN sh_minute_fact_context_v2 c
  JOIN sh_minute_facts f ON f.id=c.fact_id
  WHERE c.host_id_override=h.id
    AND f.minute_at>=?2 AND f.minute_at<?3
    AND f.listener_count IS NOT NULL
), minute_points AS (
  SELECT CAST((minute_at-?1)/60000 AS INTEGER) AS elapsed_minute,
    ROUND(AVG(listener_count),1) AS listener_count,COUNT(*) AS source_samples
  FROM candidate_points
  GROUP BY elapsed_minute
), ranked AS (
  SELECT *,ROW_NUMBER() OVER (ORDER BY elapsed_minute ASC) AS point_rank,
    COUNT(*) OVER () AS total_points
  FROM minute_points
), ordered AS (
  SELECT elapsed_minute,listener_count,source_samples,total_points
  FROM ranked WHERE point_rank<=${MAX_POINTS}
  ORDER BY elapsed_minute ASC
)
SELECT json_group_array(json_array(elapsed_minute,listener_count,source_samples)) AS points_json,
  COUNT(*) AS point_count,COALESCE(MAX(total_points),0) AS total_points
FROM ordered`;
    __name(decodeSakurazakaSeriesRows, "decodeSakurazakaSeriesRows");
    __name(normalizedEventName, "normalizedEventName");
    __name(hasSeriesSamples, "hasSeriesSamples");
    __name(genericEventName, "genericEventName");
    __name(similarEventNames, "similarEventNames");
    __name(startsNear, "startsNear");
    __name(duplicateSeries, "duplicateSeries");
    __name(weightedAverage, "weightedAverage");
    __name(validateSakurazakaHistoricalSeries, "validateSakurazakaHistoricalSeries");
    __name(mergeSakurazakaSeriesRows, "mergeSakurazakaSeriesRows");
    __name(appendSakurazakaSummaryPlaceholders, "appendSakurazakaSummaryPlaceholders");
    __name(countSakurazakaMissingSummaries, "countSakurazakaMissingSummaries");
    __name(trimSakurazakaSeries, "trimSakurazakaSeries");
    __name(staticOfficialEvents, "staticOfficialEvents");
    __name(loadSakurazakaSeriesRows, "loadSakurazakaSeriesRows");
    __name(loadSakurazakaSeries, "loadSakurazakaSeries");
    __name(onRequestGet8, "onRequestGet");
  }
});

// src/pages-query-api-spotify-playcounts.js
var pages_query_api_spotify_playcounts_exports = {};
__export(pages_query_api_spotify_playcounts_exports, {
  SPOTIFY_DETAIL_ARTISTS: () => SPOTIFY_DETAIL_ARTISTS,
  SPOTIFY_TREND_START_DATE: () => SPOTIFY_TREND_START_DATE,
  canonicalizeSpotifyPlaycountRows: () => canonicalizeSpotifyPlaycountRows,
  loadSpotifyLatestRows: () => loadSpotifyLatestRows,
  onRequestGet: () => onRequestGet9,
  spotifyArtistChart: () => spotifyArtistChart,
  spotifyArtistChartSql: () => spotifyArtistChartSql,
  spotifyLatestDetailSql: () => spotifyLatestDetailSql,
  spotifyLatestSnapshotDatesSql: () => spotifyLatestSnapshotDatesSql,
  spotifyPayload: () => spotifyPayload,
  spotifyPlaycountAllSql: () => spotifyPlaycountAllSql,
  spotifyPlaycountSql: () => spotifyPlaycountSql,
  spotifyReadModel: () => spotifyReadModel,
  spotifyReadModelAll: () => spotifyReadModelAll,
  spotifyTrend: () => spotifyTrend,
  spotifyTrendSql: () => spotifyTrendSql
});
function json8(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS6, ...headers }
  });
}
function spotifyPlaycountSql() {
  return `SELECT
    'sakurazaka46' AS artist_key,
    d.snapshot_date,
    ref.track_id,
    d.track_id AS spotify_track_id,
    track.name,
    d.playcount,
    d.delta,
    d.collected_at,
    COALESCE(d.is_carried_forward,0) AS is_carried_forward
  FROM sh_spotify_track_targets AS target INDEXED BY idx_sh_spotify_track_targets_artist
  INNER JOIN sh_spotify_playcount_daily AS d
    ON d.track_id=target.track_id
    AND d.snapshot_date=(
      SELECT MAX(snapshot_date)
      FROM sh_spotify_artist_daily
      WHERE artist_key='sakurazaka46'
    )
  INNER JOIN sh_spotify_tracks AS track ON track.track_id=d.track_id
  LEFT JOIN music_service_track_refs AS ref
    ON ref.service='spotify' AND ref.source_track_id=d.track_id
  WHERE target.artist_key='sakurazaka46'
  ORDER BY
    CASE WHEN d.delta IS NULL THEN 1 ELSE 0 END,
    d.delta DESC,
    d.playcount DESC,
    track.name COLLATE NOCASE ASC,
    d.track_id ASC`;
}
function spotifyLatestSnapshotDatesSql() {
  return `SELECT artist_key,MAX(snapshot_date) AS snapshot_date
  FROM sh_spotify_artist_daily
  WHERE artist_key IN (?,?,?)
  GROUP BY artist_key`;
}
function spotifyPlaycountAllSql() {
  const detail = /* @__PURE__ */ __name((artistKey) => `SELECT
    target.artist_key,
    d.snapshot_date,
    ref.track_id,
    d.track_id AS spotify_track_id,
    track.name,
    d.playcount,
    d.delta,
    d.collected_at,
    COALESCE(d.is_carried_forward,0) AS is_carried_forward
  FROM sh_spotify_track_targets AS target INDEXED BY idx_sh_spotify_track_targets_artist
  INNER JOIN sh_spotify_playcount_daily AS d
    ON d.track_id=target.track_id
    AND d.snapshot_date=(
      SELECT MAX(snapshot_date)
      FROM sh_spotify_artist_daily
      WHERE artist_key='${artistKey}'
    )
  INNER JOIN sh_spotify_tracks AS track ON track.track_id=d.track_id
  LEFT JOIN music_service_track_refs AS ref
    ON ref.service='spotify' AND ref.source_track_id=d.track_id
  WHERE target.artist_key='${artistKey}'`, "detail");
  return `${SPOTIFY_DETAIL_ARTISTS.map(({ key }) => detail(key)).join("\nUNION ALL\n")}
  ORDER BY
    artist_key ASC,
    CASE WHEN delta IS NULL THEN 1 ELSE 0 END,
    delta DESC,
    playcount DESC,
    name COLLATE NOCASE ASC,
    spotify_track_id ASC`;
}
async function loadSpotifyLatestRows(db) {
  const artistKeys = SPOTIFY_DETAIL_ARTISTS.map(({ key }) => key);
  const datesResult = await db.prepare(spotifyLatestSnapshotDatesSql()).bind(...artistKeys).all();
  const dates = new Map(
    (Array.isArray(datesResult?.results) ? datesResult.results : []).map((row) => [String(row?.artist_key || ""), String(row?.snapshot_date || "")])
  );
  const batches = await Promise.all(artistKeys.map(async (artistKey) => {
    const snapshotDate = dates.get(artistKey);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate || "")) return [];
    const result = await db.prepare(spotifyLatestDetailSql()).bind(snapshotDate, artistKey).all();
    return Array.isArray(result?.results) ? result.results : [];
  }));
  return batches.flat();
}
async function canonicalizeSpotifyPlaycountRows(db, rows = []) {
  if (!Array.isArray(rows) || !rows.length) return rows;
  const candidates = rows.map((row) => ({
    ...row,
    title: String(row?.name || "").trim() || null,
    spotify_id: String(row?.spotify_track_id || "").trim() || null
  }));
  const canonical2 = await canonicalizeTrackRows(db, candidates);
  return canonical2.map((row, index) => {
    const original = rows[index] || {};
    const trackId = safeIntegerOrNull(row?.track_id) ?? safeIntegerOrNull(original?.track_id);
    const name = String(row?.title || original?.name || "").trim();
    if (trackId === safeIntegerOrNull(original?.track_id) && name === String(original?.name || "").trim()) return original;
    return {
      ...original,
      track_id: trackId,
      name: name || String(original?.name || "").trim()
    };
  });
}
async function onRequestGet9({ env, request }) {
  if (!env?.OTHER_DB?.prepare) {
    return json8({ ok: false, error: "OTHER_DB binding missing" }, 503, {
      "cache-control": "no-store"
    });
  }
  try {
    const includeSakamichi = request?.url ? new URL(request.url).searchParams.get("artists") === "sakamichi" : false;
    const latestRowsPromise = includeSakamichi ? loadSpotifyLatestRows(env.OTHER_DB) : env.OTHER_DB.prepare(spotifyPlaycountSql()).all().then((result) => Array.isArray(result?.results) ? result.results : []);
    const [sourceLatestRows, trendResult, artistChartResult] = await Promise.all([
      latestRowsPromise,
      env.OTHER_DB.prepare(spotifyTrendSql()).all(),
      env.OTHER_DB.prepare(spotifyArtistChartSql()).all()
    ]);
    const latestRows = await canonicalizeSpotifyPlaycountRows(env?.MINUTE_DB, sourceLatestRows);
    const trendRows = Array.isArray(trendResult?.results) ? trendResult.results : [];
    const artistChartRows = Array.isArray(artistChartResult?.results) ? artistChartResult.results : [];
    return json8({
      ok: true,
      ...includeSakamichi ? spotifyReadModelAll(latestRows, trendRows, artistChartRows) : spotifyReadModel(latestRows, trendRows, artistChartRows)
    });
  } catch (error) {
    console.error("spotify playcounts failed", error);
    return json8({ ok: false, error: error?.message || "spotify playcounts error" }, 500, {
      "cache-control": "no-store"
    });
  }
}
var JSON_HEADERS6;
var init_pages_query_api_spotify_playcounts = __esm({
  "src/pages-query-api-spotify-playcounts.js"() {
    init_spotify_read_model();
    init_canonical_track_rows();
    init_shared_utils();
    JSON_HEADERS6 = Object.freeze({
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
      "x-content-type-options": "nosniff",
      vary: "accept-encoding"
    });
    __name(json8, "json");
    __name(spotifyPlaycountSql, "spotifyPlaycountSql");
    __name(spotifyLatestSnapshotDatesSql, "spotifyLatestSnapshotDatesSql");
    __name(spotifyPlaycountAllSql, "spotifyPlaycountAllSql");
    __name(loadSpotifyLatestRows, "loadSpotifyLatestRows");
    __name(canonicalizeSpotifyPlaycountRows, "canonicalizeSpotifyPlaycountRows");
    __name(onRequestGet9, "onRequestGet");
  }
});

// src/pages-query-first-week-comparison.js
function releaseStartMs(release) {
  return Date.parse(`${release.release_date_jst}T00:00:00+09:00`);
}
function releaseOverlapsKnownGap(release) {
  const start = releaseStartMs(release);
  return Number.isFinite(start) && start < KNOWN_GAP_END_MS && start + WEEK_MS > KNOWN_GAP_START_MS;
}
function readModelPoints(row) {
  if (!row || typeof row.points_json !== "string") return [];
  try {
    const parsed = JSON.parse(row.points_json);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function normalizeFirstWeekRows(rows = []) {
  const normalized = [];
  let streamBaseline = null;
  for (const row of rows) {
    const tuple = Array.isArray(row);
    const elapsed = finiteNumber(tuple ? row[0] : row?.elapsed_minutes);
    if (elapsed == null || elapsed < 0 || elapsed > 7 * 24 * 60) continue;
    const listener = finiteNumber(tuple ? row[1] : row?.listener_count);
    const streamCount = finiteNumber(tuple ? row[2] : row?.stream_count);
    if (streamBaseline == null && streamCount != null) streamBaseline = streamCount;
    const streamGrowth = streamBaseline != null && streamCount != null && streamCount >= streamBaseline ? streamCount - streamBaseline : null;
    normalized.push([
      elapsed,
      listener,
      streamGrowth
    ]);
  }
  return normalized;
}
async function loadFirstWeekComparison(db) {
  if (!db?.prepare) throw new Error("MINUTE_DB binding missing");
  const readModel = await db.prepare(FIRST_WEEK_READ_MODEL_SQL).all();
  const rowsByRelease = new Map(
    (readModel?.results || []).map((row) => [String(row.release_date_jst || ""), row])
  );
  const series = FIRST_WEEK_RELEASES.map((release) => {
    const row = rowsByRelease.get(release.release_date_jst);
    const trackId = safePositiveIntegerOrNull(row?.track_id);
    if (releaseOverlapsKnownGap(release)) {
      return {
        ...release,
        track_id: trackId,
        status: "known_missing",
        points: []
      };
    }
    const points = normalizeFirstWeekRows(readModelPoints(row));
    return {
      ...release,
      track_id: trackId,
      status: points.length ? "available" : "no_data",
      points
    };
  });
  return {
    series,
    point_count: series.reduce((sum, item) => sum + item.points.length, 0),
    bucket_minutes: 5,
    duration_minutes: 7 * 24 * 60,
    timezone: "Asia/Tokyo",
    known_gap: {
      start: KNOWN_HISTORY_GAP_START,
      end: KNOWN_HISTORY_GAP_END
    }
  };
}
var WEEK_MS, FIRST_WEEK_RELEASES, KNOWN_GAP_START_MS, KNOWN_GAP_END_MS, FIRST_WEEK_READ_MODEL_SQL;
var init_pages_query_first_week_comparison = __esm({
  "src/pages-query-first-week-comparison.js"() {
    init_known_history_gap();
    init_shared_utils();
    WEEK_MS = 7 * DAY_MS;
    FIRST_WEEK_RELEASES = Object.freeze([
      {
        single: "10th",
        title: "I want tomorrow to come",
        release_date_jst: "2024-09-25",
        source_url: "https://sakurazaka46.com/s/s46/news/detail/R00373"
      },
      {
        single: "11th",
        title: "UDAGAWA GENERATION",
        release_date_jst: "2025-01-28",
        source_url: "https://sakurazaka46.com/s/s46/news/detail/R00408"
      },
      {
        single: "12th",
        title: "Make or Break",
        release_date_jst: "2025-05-30",
        source_url: "https://sakurazaka46.com/s/s46/news/detail/R00454"
      },
      {
        single: "13th",
        title: "Unhappy birthday\u69CB\u6587",
        release_date_jst: "2025-10-16",
        source_url: "https://sakurazaka46.com/s/s46/news/detail/R00503"
      },
      {
        single: "14th",
        title: "The growing up train",
        release_date_jst: "2026-02-12",
        source_url: "https://sakurazaka46.com/s/s46/news/detail/R00523"
      },
      {
        single: "15th",
        title: "What's \u201CKAZOKU\u201D?",
        release_date_jst: "2026-04-19",
        source_url: "https://sakurazaka46.com/s/s46/news/detail/R00562"
      },
      {
        single: "15th",
        title: "Lonesome rabbit",
        release_date_jst: "2026-05-19",
        source_url: "https://sakurazaka46.com/s/s46/news/detail/R00571"
      },
      {
        single: "16th",
        title: "\u611BMUST BE",
        release_date_jst: "2026-09-17",
        source_url: "https://sakurazaka46.com/s/s46/news/detail/R00618"
      }
    ]);
    KNOWN_GAP_START_MS = Date.parse(`${KNOWN_HISTORY_GAP_START}T00:00:00Z`);
    KNOWN_GAP_END_MS = Date.parse(`${KNOWN_HISTORY_GAP_END}T00:00:00Z`) + DAY_MS;
    __name(releaseStartMs, "releaseStartMs");
    __name(releaseOverlapsKnownGap, "releaseOverlapsKnownGap");
    FIRST_WEEK_READ_MODEL_SQL = `SELECT
  release_date_jst,track_id,point_count,points_json,updated_at
FROM sh_first_week_comparison_read_model
ORDER BY release_date_jst ASC`;
    __name(readModelPoints, "readModelPoints");
    __name(normalizeFirstWeekRows, "normalizeFirstWeekRows");
    __name(loadFirstWeekComparison, "loadFirstWeekComparison");
  }
});

// src/pages-query-api-first-week-comparison.js
var pages_query_api_first_week_comparison_exports = {};
__export(pages_query_api_first_week_comparison_exports, {
  onRequestGet: () => onRequestGet10
});
function json9(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS7, ...headers }
  });
}
async function onRequestGet10({ env }) {
  if (!env?.MINUTE_DB?.prepare) {
    return json9({ ok: false, error: "MINUTE_DB binding missing" }, 500, {
      "cache-control": "no-store"
    });
  }
  try {
    const payload = await loadFirstWeekComparison(env.MINUTE_DB);
    return json9({
      ok: true,
      ...payload
    });
  } catch (error) {
    console.error("first-week comparison failed", error);
    return json9({ ok: false, error: error?.message || "first-week comparison error" }, 500, {
      "cache-control": "no-store"
    });
  }
}
var JSON_HEADERS7;
var init_pages_query_api_first_week_comparison = __esm({
  "src/pages-query-api-first-week-comparison.js"() {
    init_pages_query_first_week_comparison();
    JSON_HEADERS7 = {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=21600",
      vary: "accept-encoding"
    };
    __name(json9, "json");
    __name(onRequestGet10, "onRequestGet");
  }
});

// src/pages-query-entry.js
var pages_query_entry_exports = {};
__export(pages_query_entry_exports, {
  runPagesQuery: () => runPagesQuery
});
async function runPagesQuery(request, env) {
  const internalUrl = new URL(request.url);
  const key = String(internalUrl.searchParams.get("key") || "").trim();
  if (!PAGES_QUERY_MODEL_KEYS.has(key)) return new Response(null, { status: 404 });
  const route = key.slice("query:".length);
  const url = new URL(`/api/${route}`, "https://pages-query.internal");
  for (const [name, value] of internalUrl.searchParams) {
    if (name !== "key" && name !== "api" && name !== "v") url.searchParams.append(name, value);
  }
  const handler = (await loaders[route]()).onRequestGet;
  const response = await handler({ request: new Request(url), env });
  const headers = new Headers(response.headers);
  const policy2 = headers.get("cache-control") || "";
  if (!response.ok) {
    headers.set("cache-control", "no-store");
  } else if (/\bpublic\b/i.test(policy2) && !/\b(private|no-store|no-cache)\b/i.test(policy2)) {
    const cap = apiCacheTtlSeconds({ url: url.href });
    headers.set("cache-control", policy2.replace(
      /\b(s-maxage|max-age)=(\d+)/gi,
      (_, name, value) => `${name}=${Math.min(Number(value), cap)}`
    ));
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
var loaders;
var init_pages_query_entry = __esm({
  "src/pages-query-entry.js"() {
    init_api_contract();
    init_pages_query_contract();
    loaders = {
      "kkbox": /* @__PURE__ */ __name(() => Promise.resolve().then(() => (init_pages_query_api_kkbox(), pages_query_api_kkbox_exports)), "kkbox"),
      "qq-music": /* @__PURE__ */ __name(() => Promise.resolve().then(() => (init_pages_query_api_qq_music(), pages_query_api_qq_music_exports)), "qq-music"),
      "kugou-music": /* @__PURE__ */ __name(() => Promise.resolve().then(() => (init_pages_query_api_kugou_music(), pages_query_api_kugou_music_exports)), "kugou-music"),
      "dashboard-details": /* @__PURE__ */ __name(() => Promise.resolve().then(() => (init_pages_query_api_dashboard_details(), pages_query_api_dashboard_details_exports)), "dashboard-details"),
      "spotify-monthly-listeners": /* @__PURE__ */ __name(() => Promise.resolve().then(() => (init_pages_query_api_spotify_monthly_listeners(), pages_query_api_spotify_monthly_listeners_exports)), "spotify-monthly-listeners"),
      "host-history": /* @__PURE__ */ __name(() => Promise.resolve().then(() => (init_pages_query_api_host_history(), pages_query_api_host_history_exports)), "host-history"),
      "history": /* @__PURE__ */ __name(() => Promise.resolve().then(() => (init_pages_query_api_history(), pages_query_api_history_exports)), "history"),
      "sakurazaka46jp": /* @__PURE__ */ __name(() => Promise.resolve().then(() => (init_pages_query_api_sakurazaka46jp(), pages_query_api_sakurazaka46jp_exports)), "sakurazaka46jp"),
      "spotify-playcounts": /* @__PURE__ */ __name(() => Promise.resolve().then(() => (init_pages_query_api_spotify_playcounts(), pages_query_api_spotify_playcounts_exports)), "spotify-playcounts"),
      "first-week-comparison": /* @__PURE__ */ __name(() => Promise.resolve().then(() => (init_pages_query_api_first_week_comparison(), pages_query_api_first_week_comparison_exports)), "first-week-comparison")
    };
    __name(runPagesQuery, "runPagesQuery");
  }
});

// src/queue-attribution.js
var queue_attribution_exports = {};
__export(queue_attribution_exports, {
  QUEUE_OPERATION_BY_BINDING: () => QUEUE_OPERATION_BY_BINDING,
  queueAttributedEnv: () => queueAttributedEnv
});
function attributedBody(body, producerWorker, operationName) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  return {
    ...body,
    producer_worker: body.producer_worker || producerWorker,
    operation_name: body.operation_name || operationName
  };
}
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
var QUEUE_OPERATION_BY_BINDING;
var init_queue_attribution = __esm({
  "src/queue-attribution.js"() {
    QUEUE_OPERATION_BY_BINDING = Object.freeze({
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
    __name(attributedBody, "attributedBody");
    __name(attributedQueue, "attributedQueue");
    __name(queueAttributedEnv, "queueAttributedEnv");
  }
});

// src/runtime-orchestrator-entry.js
init_minute_live_complete_message();

// src/minute-facts-runtime-state-read.js
async function readMinuteFactRuntimeStateList(env) {
  if (!env?.MINUTE_DB) throw new Error("minute fact runtime state DB binding is missing");
  const result = await env.MINUTE_DB.prepare("SELECT * FROM sh_minute_fact_runtime_state ORDER BY task_name").all();
  return result.results || [];
}
__name(readMinuteFactRuntimeStateList, "readMinuteFactRuntimeStateList");

// src/pages-response-fetch-entry.js
init_pages_query_contract();

// src/pages-response-cache.js
function pagesResponseCacheKey(url) {
  return new Request(`https://pages-response-cache.internal/v1${url.pathname}${url.search}`);
}
__name(pagesResponseCacheKey, "pagesResponseCacheKey");
function cacheablePagesResponse(response, now, maximumAge) {
  if (!response?.ok) return null;
  const policy2 = response.headers.get("cache-control") || "";
  if (!/(?:^|,)\s*public(?:,|$)/i.test(policy2) || /(?:private|no-store|no-cache)/i.test(policy2)) return null;
  const ttl = /(?:^|,)\s*s-maxage=(\d+)/i.exec(policy2) || /(?:^|,)\s*max-age=(\d+)/i.exec(policy2);
  if (!ttl || Number(ttl[1]) <= 0) return null;
  const updatedAt = Number(response.headers.get("x-materialized-at"));
  const remaining = response.headers.has("x-materialized-at") && Number.isFinite(updatedAt) ? Math.floor((updatedAt + maximumAge - now) / 1e3) : Number(ttl[1]);
  const seconds = Math.min(Number(ttl[1]), remaining);
  if (seconds <= 0) return null;
  const clone = response.clone();
  const headers = new Headers(clone.headers);
  headers.set("cache-control", `public, max-age=${seconds}, s-maxage=${seconds}`);
  return new Response(clone.body, { status: clone.status, statusText: clone.statusText, headers });
}
__name(cacheablePagesResponse, "cacheablePagesResponse");

// src/pages-response-fetch-entry.js
init_pages_response_models();
init_shared_utils();
var INTERNAL_RESPONSE_PATH = "/_internal/pages-response";
var trackHistoryPendingByR2 = /* @__PURE__ */ new WeakMap();
var MAX_INFLIGHT_HISTORY_QUERIES = 64;
async function loadTrackHistoryCoalesced(r2, dependencies, url, load) {
  const identity = r2 && typeof r2 === "object" ? r2 : dependencies;
  let pending = trackHistoryPendingByR2.get(identity);
  if (!pending) {
    pending = /* @__PURE__ */ new Map();
    trackHistoryPendingByR2.set(identity, pending);
  }
  const key = url.href;
  const existing = pending.get(key);
  if (existing) return (await existing).clone();
  const current = Promise.resolve().then(load);
  if (pending.size < MAX_INFLIGHT_HISTORY_QUERIES) pending.set(key, current);
  try {
    return await current;
  } finally {
    if (pending.get(key) === current) pending.delete(key);
  }
}
__name(loadTrackHistoryCoalesced, "loadTrackHistoryCoalesced");
async function loadTrackHistoryThroughCoordinator(env, request, dependencies, fallback) {
  if (typeof dependencies.loadTrackHistoryApiResponse === "function") return fallback();
  const namespace = env?.PAGES_HISTORY_API_COORDINATOR;
  if (!namespace || typeof namespace.idFromName !== "function" || typeof namespace.get !== "function") {
    return new Response(null, { status: 503, headers: { "cache-control": "no-store", "retry-after": "30" } });
  }
  const source = new URL(request.url).searchParams.get("source") || "buddies";
  if (source !== "buddies" && source !== "ohisama") {
    return Response.json({ ok: false, error: "invalid track-history source" }, { status: 400, headers: { "cache-control": "no-store" } });
  }
  try {
    const stub = namespace.get(namespace.idFromName(`history:${source}`));
    const response = await stub.fetch(request);
    if (response) return response;
  } catch (error) {
    console.error(JSON.stringify({
      event: "track_history_do_unavailable",
      source,
      error: String(error?.message || error).slice(0, 200)
    }));
  }
  return new Response(null, {
    status: 503,
    headers: { "cache-control": "no-store", "retry-after": "30" }
  });
}
__name(loadTrackHistoryThroughCoordinator, "loadTrackHistoryThroughCoordinator");
function logSlowPagesRead(modelKey, path, startedAt, now = Date.now(), api = false) {
  const elapsedMs = Math.max(0, Number(now) - Number(startedAt));
  if (elapsedMs < 10 || !PUBLIC_R2_MODEL_KEYS.has(modelKey)) return false;
  console.info(JSON.stringify({
    event: "pages_response_slow_read",
    model_key: modelKey,
    api,
    read_path: path,
    elapsed_ms: elapsedMs
  }));
  return true;
}
__name(logSlowPagesRead, "logSlowPagesRead");
async function runPagesResponseFetch(request, env, _contextOrDependencies = EMPTY_DEPENDENCIES, injectedDependencies = EMPTY_DEPENDENCIES) {
  const context = typeof _contextOrDependencies?.waitUntil === "function" ? _contextOrDependencies : null;
  const dependencies = typeof _contextOrDependencies?.waitUntil === "function" ? injectedDependencies : _contextOrDependencies;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.pathname !== INTERNAL_RESPONSE_PATH) {
    return new Response(null, { status: 404 });
  }
  const params = url.searchParams;
  const modelKey = String(params.get("key") || "").trim();
  const isTrackHistoryApi = modelKey === TRACK_HISTORY_MODEL_KEY && params.get("api") === "1";
  if (!modelKey) return new Response(null, { status: 400 });
  const startedAt = Date.now();
  const now = dependencies.now?.() ?? startedAt;
  const maximumAge = modelMaximumAge(modelKey, env);
  try {
    let response = null;
    if (isTrackHistoryApi) {
      const cache2 = dependencies.responseCache ?? (context && typeof caches !== "undefined" ? caches.default : null);
      const cacheKey3 = cache2 ? new Request(`https://track-history-cache.internal/v1${url.pathname}${url.search}`) : null;
      if (cache2) {
        const cached = await cache2.match(cacheKey3).catch(() => null);
        if (cached) {
          logSlowPagesRead(modelKey, "track-history-edge-cache", startedAt, Date.now(), true);
          return cached;
        }
      }
      const loadTrackHistoryApi = /* @__PURE__ */ __name(async (...args) => {
        const run = dependencies.loadTrackHistoryApiResponse;
        return run(...args);
      }, "loadTrackHistoryApi");
      response = await loadTrackHistoryCoalesced(
        env?.PAGES_RESPONSE_R2,
        dependencies,
        url,
        () => loadTrackHistoryThroughCoordinator(env, request, dependencies, () => loadTrackHistoryApi(
          env?.PAGES_RESPONSE_R2,
          request,
          now,
          materializedStaleMaximumAge(env, maximumAge),
          dependencies.trackHistory || EMPTY_DEPENDENCIES
        ))
      );
      if (cache2 && context && response?.ok) {
        context.waitUntil(cache2.put(cacheKey3, response.clone()).catch(() => {
        }));
      }
    } else if (PUBLIC_R2_MODEL_KEYS.has(modelKey)) {
      const cache2 = PAGES_QUERY_MODEL_KEYS.has(modelKey) ? null : dependencies.responseCache ?? (context && typeof caches !== "undefined" ? caches.default : null);
      const isHistoryRange = modelKey.startsWith("history:") && (params.has("from") || params.has("to"));
      const key = cache2 ? pagesResponseCacheKey(url) : null;
      if (cache2) {
        const cached = await cache2.match(key).catch(() => null);
        if (cached && !responseIsStale(cached, now, maximumAge)) {
          logSlowPagesRead(modelKey, "canonical-edge-cache", startedAt);
          return cached;
        }
      }
      if (typeof dependencies.loadR2Response === "function" && !isHistoryRange) {
        response = await dependencies.loadR2Response(
          env?.PAGES_RESPONSE_R2,
          modelKey,
          now,
          materializedStaleMaximumAge(env, maximumAge)
        );
        if (responseIsStale(response, now, maximumAge)) response = staleMaterializedResponse(response);
      } else if (typeof env?.PAGES_HISTORY_API_COORDINATOR?.get === "function" && typeof env.PAGES_HISTORY_API_COORDINATOR.idFromName === "function") {
        const namespace = env.PAGES_HISTORY_API_COORDINATOR;
        response = await namespace.get(namespace.idFromName(modelKey)).fetch(request);
      } else {
        return new Response(null, { status: 503, headers: { "cache-control": "no-store", "retry-after": "30" } });
      }
      if (cache2 && context) {
        const cacheResponse = cacheablePagesResponse(response, now, maximumAge);
        if (cacheResponse) context.waitUntil(cache2.put(key, cacheResponse).catch(() => {
        }));
      }
    }
    logSlowPagesRead(
      modelKey,
      isTrackHistoryApi ? env?.PAGES_HISTORY_API_COORDINATOR ? "track-history-do" : "track-history-unavailable" : modelKey.startsWith("history:") && (params.has("from") || params.has("to")) ? "history-range-do" : PAGES_QUERY_MODEL_KEYS.has(modelKey) ? "query-do" : "canonical-do",
      startedAt,
      Date.now(),
      isTrackHistoryApi
    );
    return response || new Response(null, {
      status: 404,
      headers: { "cache-control": "no-store" }
    });
  } catch (error) {
    console.error(JSON.stringify({
      event: "pages_response_storage_read_failed",
      model_key: modelKey,
      error: String(error?.message || error).slice(0, 500)
    }));
    return new Response(null, {
      status: 503,
      headers: { "cache-control": "no-store" }
    });
  }
}
__name(runPagesResponseFetch, "runPagesResponseFetch");

// src/runtime-orchestrator-entry.js
init_shared_utils();
var LIVE_DERIVE_QUEUE_NAME3 = "stationhead-minute-live-derive";
var ENRICHMENT_QUEUE_NAMES = /* @__PURE__ */ new Set([
  "stationhead-minute-enrichment",
  "stationhead-track-metadata"
]);
var MINUTE_RUNTIME_STATE_PATH = "/internal/minute-runtime-state";
var fetchGuardPromise;
var enrichmentModulePromise;
var runtimeQueueModulePromise;
var liveTriggerModulePromise;
var liveRevisionModulePromise;
var liveWriteModulePromise;
var liveCompleteModulePromise;
function positiveInteger10(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && Math.trunc(parsed) > 0 ? Math.trunc(parsed) : null;
}
__name(positiveInteger10, "positiveInteger");
function liveRevisionMaterializationEnabled3(env = {}) {
  const value = env?.LIVE_REVISION_MATERIALIZATION_ENABLED;
  if (value == null || value === "") return enabledUnlessDisabled(env?.HISTORICAL_REBUILD_ENABLED, true);
  return enabledUnlessDisabled(value, true);
}
__name(liveRevisionMaterializationEnabled3, "liveRevisionMaterializationEnabled");
function lightweightLiveMessageKind(body) {
  if (body?.message_type === "minute-fact-derive" && Number(body?.message_version) === 1 && String(body?.job_kind || "live") !== "rebuild") return "trigger";
  if (body?.message_type !== "minute-fact-derive-stage" || Number(body?.message_version) !== 1) return null;
  if (body?.stage === "revision-materialize" && body?.revision?.sparse === true && body?.revision?.rebuild !== true && positiveInteger10(body?.revision?.revision_id) != null) return "revision";
  if ((body?.stage === "write" || body?.stage === "budget-live-write") && positiveInteger10(body?.job?.id) != null && body?.payload?.rebuild !== true && String(body?.job?.job_kind || "live") !== "rebuild") return "write";
  if (budgetedLiveCompleteMessage(body)) return "complete";
  return null;
}
__name(lightweightLiveMessageKind, "lightweightLiveMessageKind");
function lightweightLiveBudgetKind(batch, env) {
  if (String(batch?.queue || "") !== LIVE_DERIVE_QUEUE_NAME3) return null;
  if (liveRevisionMaterializationEnabled3(env)) return null;
  const messages = batch?.messages || [];
  if (!messages.length) return null;
  const kind = lightweightLiveMessageKind(messages[0]?.body);
  if (!kind) return null;
  return messages.every((message) => lightweightLiveMessageKind(message?.body) === kind) ? kind : null;
}
__name(lightweightLiveBudgetKind, "lightweightLiveBudgetKind");
function loadFetchGuard() {
  fetchGuardPromise ||= Promise.resolve().then(() => (init_fetch_guard(), fetch_guard_exports));
  return fetchGuardPromise;
}
__name(loadFetchGuard, "loadFetchGuard");
function loadEnrichmentModule() {
  enrichmentModulePromise ||= Promise.resolve().then(() => (init_minute_enrichment_optimized_entry(), minute_enrichment_optimized_entry_exports));
  return enrichmentModulePromise;
}
__name(loadEnrichmentModule, "loadEnrichmentModule");
function loadRuntimeQueueModule() {
  runtimeQueueModulePromise ||= Promise.resolve().then(() => (init_runtime_queue(), runtime_queue_exports));
  return runtimeQueueModulePromise;
}
__name(loadRuntimeQueueModule, "loadRuntimeQueueModule");
function loadLiveTriggerModule() {
  liveTriggerModulePromise ||= Promise.resolve().then(() => (init_minute_live_trigger_budget_entry(), minute_live_trigger_budget_entry_exports));
  return liveTriggerModulePromise;
}
__name(loadLiveTriggerModule, "loadLiveTriggerModule");
function loadLiveRevisionModule() {
  liveRevisionModulePromise ||= Promise.resolve().then(() => (init_minute_live_revision_budget_entry(), minute_live_revision_budget_entry_exports));
  return liveRevisionModulePromise;
}
__name(loadLiveRevisionModule, "loadLiveRevisionModule");
function loadLiveWriteModule() {
  liveWriteModulePromise ||= Promise.resolve().then(() => (init_minute_live_write_budget_entry(), minute_live_write_budget_entry_exports));
  return liveWriteModulePromise;
}
__name(loadLiveWriteModule, "loadLiveWriteModule");
function loadLiveCompleteModule() {
  liveCompleteModulePromise ||= Promise.resolve().then(() => (init_minute_live_complete_budget_entry(), minute_live_complete_budget_entry_exports));
  return liveCompleteModulePromise;
}
__name(loadLiveCompleteModule, "loadLiveCompleteModule");
async function runLightweightLiveQueue(kind, batch, env, dependencies) {
  if (kind === "complete") {
    const run2 = dependencies.runLiveCompleteQueue || (await loadLiveCompleteModule()).processBudgetedLiveCompleteBatch;
    return run2(batch, env, dependencies.liveComplete || EMPTY_DEPENDENCIES);
  }
  if (kind === "trigger") {
    const run2 = dependencies.runLiveTriggerQueue || (await loadLiveTriggerModule()).processBudgetedLiveTriggerBatch;
    return run2(batch, env, dependencies.liveTrigger || EMPTY_DEPENDENCIES);
  }
  if (kind === "revision") {
    const run2 = dependencies.runLiveRevisionQueue || (await loadLiveRevisionModule()).processBudgetedLiveRevisionBatch;
    return run2(batch, env, dependencies.liveRevision || EMPTY_DEPENDENCIES);
  }
  const run = dependencies.runLiveWriteQueue || (await loadLiveWriteModule()).processBudgetedLiveWriteBatch;
  return run(batch, env, dependencies.liveWrite || EMPTY_DEPENDENCIES);
}
__name(runLightweightLiveQueue, "runLightweightLiveQueue");
async function runCoreQueue(batch, env, ctx, dependencies = EMPTY_DEPENDENCIES) {
  await loadFetchGuard();
  const queueName = String(batch?.queue || "");
  if (ENRICHMENT_QUEUE_NAMES.has(queueName)) {
    const run2 = dependencies.runEnrichmentQueue || (await loadEnrichmentModule()).processMinuteEnrichmentBatch;
    return run2(batch, env, dependencies.enrichment || EMPTY_DEPENDENCIES);
  }
  const liveKind = lightweightLiveBudgetKind(batch, env);
  if (liveKind) return runLightweightLiveQueue(liveKind, batch, env, dependencies);
  const run = dependencies.runRuntimeQueue || (await loadRuntimeQueueModule()).runRuntimeQueue;
  return run(batch, env, ctx, dependencies.runtime || EMPTY_DEPENDENCIES);
}
__name(runCoreQueue, "runCoreQueue");
async function runCoreFetch(request, env, ctx, dependencies = EMPTY_DEPENDENCIES) {
  if (request.method === "GET" && request.url.includes(MINUTE_RUNTIME_STATE_PATH)) {
    const url = new URL(request.url);
    if (url.pathname === MINUTE_RUNTIME_STATE_PATH) {
      const read = dependencies.readMinuteRuntimeState || readMinuteFactRuntimeStateList;
      const tasks = await read(env);
      return Response.json({
        ok: Array.isArray(tasks),
        service: "sh-runtime-orchestrator",
        tasks: Array.isArray(tasks) ? tasks : [],
        checked_at: Date.now()
      }, {
        headers: { "cache-control": "no-store" }
      });
    }
  }
  const run = dependencies.runPagesFetch || runPagesResponseFetch;
  return run(request, env, ctx, dependencies.pages || EMPTY_DEPENDENCIES);
}
__name(runCoreFetch, "runCoreFetch");
var runtime_orchestrator_entry_default = {
  fetch: runCoreFetch,
  queue: runCoreQueue
};

// src/runtime-orchestrator-deployed-entry.js
init_minute_live_job_coordinator();

// src/pages-history-api-coordinator.js
init_pages_query_contract();
init_pages_response_store();
init_pages_response_models();
init_stationhead_followers_response();
var HISTORY_MODEL_KEYS = /* @__PURE__ */ new Set(["history:daily", "history:weekly", "history:broadcasts"]);
function validHistoryDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp2 = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(timestamp2) && new Date(timestamp2).toISOString().slice(0, 10) === value;
}
__name(validHistoryDate, "validHistoryDate");
function historyRangeError(params) {
  const from = params.get("from");
  const to = params.get("to");
  if (!from && !to) return null;
  if (from && !validHistoryDate(from) || to && !validHistoryDate(to)) {
    return Response.json({ ok: false, error: "from and to must be valid YYYY-MM-DD dates" }, { status: 400, headers: { "cache-control": "no-store" } });
  }
  if (from && to && from > to) {
    return Response.json({ ok: false, error: "from must not be after to" }, { status: 400, headers: { "cache-control": "no-store" } });
  }
  return null;
}
__name(historyRangeError, "historyRangeError");
async function filterHistoryResponse(response, modelKey, params) {
  const from = params.get("from");
  const to = params.get("to");
  if (!from && !to || !response?.ok) return response;
  const payload = await response.json();
  if (!payload || !Array.isArray(payload.rows)) {
    return new Response(null, { status: 503, headers: { "cache-control": "no-store" } });
  }
  const broadcasts = modelKey === "history:broadcasts";
  const fromTs = from ? Date.parse(from + "T00:00:00Z") : -Infinity;
  const toTs = to ? Date.parse(to + "T00:00:00Z") + 864e5 : Infinity;
  const rows = payload.rows.filter((row) => {
    if (broadcasts) {
      const timestamp2 = Number(row?.started_at);
      return Number.isFinite(timestamp2) && timestamp2 >= fromTs && timestamp2 < toTs;
    }
    const key = String(row?.period_key || "");
    return (!from || key >= from) && (!to || key <= to);
  });
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("etag");
  headers.delete("content-md5");
  headers.delete("digest");
  headers.set("x-history-read-path", "r2-materialized-range");
  headers.set("x-history-range-filter", "worker");
  return new Response(JSON.stringify({
    ...payload,
    from: from || payload.from,
    to: to || payload.to,
    rows,
    read_path: "r2-materialized-range"
  }), { status: response.status, headers });
}
__name(filterHistoryResponse, "filterHistoryResponse");
var historyApiModulePromise;
function historyApiModule() {
  historyApiModulePromise ||= Promise.resolve().then(() => (init_pages_track_history_r2_api(), pages_track_history_r2_api_exports));
  return historyApiModulePromise;
}
__name(historyApiModule, "historyApiModule");
var PagesHistoryApiCoordinator = class {
  static {
    __name(this, "PagesHistoryApiCoordinator");
  }
  constructor(_state, env, dependencies = {}) {
    this.env = env;
    this.dependencies = dependencies;
  }
  async fetch(request) {
    if (request.method !== "GET") return new Response(null, { status: 405 });
    const url = new URL(request.url);
    const modelKey = String(url.searchParams.get("key") || "").trim();
    const isHistoryRange = HISTORY_MODEL_KEYS.has(modelKey) && (url.searchParams.has("from") || url.searchParams.has("to"));
    const isTrackHistoryApi = modelKey === "track-history" && url.searchParams.get("api") === "1";
    if (url.pathname !== "/_internal/pages-response" || !PUBLIC_R2_MODEL_KEYS.has(modelKey)) {
      return new Response(null, { status: 404 });
    }
    if (PAGES_QUERY_MODEL_KEYS.has(modelKey)) {
      try {
        const { runPagesQuery: runPagesQuery2 } = await Promise.resolve().then(() => (init_pages_query_entry(), pages_query_entry_exports));
        return await runPagesQuery2(request, this.env);
      } catch {
        return new Response(null, { status: 503, headers: { "cache-control": "no-store" } });
      }
    }
    if (!isTrackHistoryApi) {
      const invalid = isHistoryRange ? historyRangeError(url.searchParams) : null;
      if (invalid) return invalid;
      const now2 = this.dependencies.now?.() ?? Date.now();
      const maxAge2 = modelMaximumAge(modelKey, this.env);
      const staleAge2 = materializedStaleMaximumAge(this.env, maxAge2);
      const load = this.dependencies.loadMaterializedResponse || loadMaterializedResponse;
      try {
        let response = await load(this.env?.PAGES_RESPONSE_R2, modelKey, now2, staleAge2);
        if (responseIsStale(response, now2, maxAge2)) response = staleMaterializedResponse(response);
        if (modelKey === "followers") response = await normalizeFollowersResponse(response, now2);
        if (isHistoryRange) response = await filterHistoryResponse(response, modelKey, url.searchParams);
        return response || new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
      } catch {
        return new Response(null, { status: 503, headers: { "cache-control": "no-store" } });
      }
    }
    const source = url.searchParams.get("source") || "buddies";
    if (source !== "buddies" && source !== "ohisama") {
      return Response.json({ ok: false, error: "invalid track-history source" }, { status: 400, headers: { "cache-control": "no-store" } });
    }
    const now = this.dependencies.now?.() ?? Date.now();
    const maxAge = modelMaximumAge("track-history", this.env);
    const staleAge = materializedStaleMaximumAge(this.env, maxAge);
    try {
      const load = this.dependencies.loadTrackHistoryR2ApiResponse || (await historyApiModule()).loadTrackHistoryR2ApiResponse;
      return await load(this.env?.PAGES_RESPONSE_R2, request, now, staleAge);
    } catch (error) {
      console.error(JSON.stringify({
        event: "track_history_do_assembly_failed",
        source,
        error: String(error?.message || error).slice(0, 200)
      }));
      return new Response(null, {
        status: 503,
        headers: { "cache-control": "no-store", "retry-after": "30" }
      });
    }
  }
};

// src/runtime-orchestrator-deployed-entry.js
var queueAttributionModulePromise;
function loadQueueAttributionModule() {
  queueAttributionModulePromise ||= Promise.resolve().then(() => (init_queue_attribution(), queue_attribution_exports));
  return queueAttributionModulePromise;
}
__name(loadQueueAttributionModule, "loadQueueAttributionModule");
async function runRuntimeOrchestratorQueue(batch, env, ctx, dependencies = {}) {
  const run = dependencies.runCoreQueue || runtime_orchestrator_entry_default.queue;
  const { queueAttributedEnv: queueAttributedEnv2 } = await loadQueueAttributionModule();
  return run(
    batch,
    queueAttributedEnv2(env, "sh-runtime-orchestrator"),
    ctx,
    dependencies.core || {}
  );
}
__name(runRuntimeOrchestratorQueue, "runRuntimeOrchestratorQueue");
var runtime_orchestrator_deployed_entry_default = {
  fetch: runtime_orchestrator_entry_default.fetch,
  queue: runRuntimeOrchestratorQueue
};
export {
  MinuteLiveJobCoordinator,
  PagesHistoryApiCoordinator,
  runtime_orchestrator_deployed_entry_default as default,
  runRuntimeOrchestratorQueue
};
//# sourceMappingURL=runtime-orchestrator-deployed-entry.js.map
