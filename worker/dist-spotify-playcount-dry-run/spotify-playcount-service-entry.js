var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../packages/sh-shared/spotify-charts.mjs
var SPOTIFY_JP_CHARTS = Object.freeze([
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
var EDITORIAL_PLAYLISTS = [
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
var SPOTIFY_EDITORIAL_PLAYLISTS = Object.freeze(EDITORIAL_PLAYLISTS.map(([slug, playlistId, name]) => Object.freeze({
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
var SPOTIFY_CHART_SOURCES = Object.freeze([...SPOTIFY_JP_CHARTS, ...SPOTIFY_EDITORIAL_PLAYLISTS]);
function spotifyChartModelKey(chart = "", year = "") {
  if (!chart && !year) return "spotify-charts";
  if (!SPOTIFY_CHART_SOURCES.some((item) => item.id === chart)) return null;
  if (!/^(20[1-9]\d)$/.test(String(year)) || Number(year) < 2017) return null;
  return `spotify-charts:${chart}:${year}`;
}
__name(spotifyChartModelKey, "spotifyChartModelKey");
var SPOTIFY_CHART_MODEL_KEYS = Object.freeze([
  "spotify-charts",
  ...SPOTIFY_CHART_SOURCES.flatMap((chart) => Array.from({ length: 83 }, (_, i) => spotifyChartModelKey(chart.id, String(2017 + i))))
]);

// src/shared-utils.js
var EMPTY_DEPENDENCIES = Object.freeze({});
var JSON_QUEUE_SEND_OPTIONS = Object.freeze({ contentType: "json" });
var PUBLIC_HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "x-content-type-options": "nosniff",
  vary: "accept-encoding"
});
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
function safePositiveIntegerOrNull(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
__name(safePositiveIntegerOrNull, "safePositiveIntegerOrNull");
function decodeHtml(value) {
  return String(value || "").replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
}
__name(decodeHtml, "decodeHtml");
function nestedStrings(value, maxDepth, depth = 0) {
  if (depth > maxDepth || value === null || value === void 0) return [];
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap((item) => nestedStrings(item, maxDepth, depth + 1));
  if (typeof value !== "object") return [];
  return Object.values(value).flatMap((item) => nestedStrings(item, maxDepth, depth + 1));
}
__name(nestedStrings, "nestedStrings");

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
  const rows3 = Array.isArray(payload.rows) ? payload.rows.map((row) => {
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
    ...rows3 === void 0 ? {} : { rows: rows3 },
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

// src/playlist-collector-state.js
function createPlaylistCollectorState({ canonicalPlaylistUrl: canonicalPlaylistUrl2, playlistIdFromUrl: playlistIdFromUrl2, maxKnownPlaylists }) {
  function stateEntries2(state) {
    const map = /* @__PURE__ */ new Map();
    for (const entry of Array.isArray(state?.playlists) ? state.playlists : []) {
      const url = canonicalPlaylistUrl2(entry?.url);
      if (!url) continue;
      map.set(url, {
        url,
        id: playlistIdFromUrl2(url),
        name: text(entry.name),
        curator: text(entry.curator),
        artwork: text(entry.artwork),
        priority: Number.isFinite(Number(entry.priority)) ? Number(entry.priority) : 999999,
        discovered_at: Number(entry.discovered_at) || null,
        last_scanned_at: Number(entry.last_scanned_at) || null,
        last_match_at: Number(entry.last_match_at) || null,
        last_error: text(entry.last_error),
        tracks: Array.isArray(entry.tracks) ? entry.tracks : []
      });
    }
    return map;
  }
  __name(stateEntries2, "stateEntries");
  function upsertDiscovery2(map, url, now, priority) {
    const canonical = canonicalPlaylistUrl2(url);
    if (!canonical) return;
    const existing = map.get(canonical);
    if (existing) {
      existing.priority = Math.min(existing.priority ?? 999999, priority);
      return;
    }
    if (map.size >= maxKnownPlaylists) return;
    map.set(canonical, {
      url: canonical,
      id: playlistIdFromUrl2(canonical),
      name: null,
      curator: null,
      artwork: null,
      priority,
      discovered_at: now,
      last_scanned_at: null,
      last_match_at: null,
      last_error: null,
      tracks: []
    });
  }
  __name(upsertDiscovery2, "upsertDiscovery");
  function selectBatch2(entries, limit) {
    const values = entries instanceof Map ? [...entries.values()] : Array.isArray(entries) ? entries : [];
    return values.sort((a, b) => {
      const aNever = a.last_scanned_at ? 1 : 0;
      const bNever = b.last_scanned_at ? 1 : 0;
      if (aNever !== bNever) return aNever - bNever;
      return (a.last_scanned_at || 0) - (b.last_scanned_at || 0) || (a.tracks?.length ? 0 : 1) - (b.tracks?.length ? 0 : 1) || (a.priority || 999999) - (b.priority || 999999) || String(a.url).localeCompare(String(b.url));
    }).slice(0, Math.max(0, Number(limit) || 0));
  }
  __name(selectBatch2, "selectBatch");
  return { stateEntries: stateEntries2, upsertDiscovery: upsertDiscovery2, selectBatch: selectBatch2 };
}
__name(createPlaylistCollectorState, "createPlaylistCollectorState");

// src/spotify-playcount-common.js
var SPOTIFY_TOP20_RANKING_DATE = "2026-09-23";
var SPOTIFY_CURRENT_TOP20_ARTISTS = Object.freeze([
  Object.freeze({ rank: 1, artist_key: "equal-love", artist_name: "\uFF1DLOVE", spotify_artist_id: "1j2WhcTW00Zd2SjFYsJVc6" }),
  Object.freeze({ rank: 2, artist_key: "akb48", artist_name: "AKB48", spotify_artist_id: "01wau5CL3Z1vfJJWkzBkqg" }),
  Object.freeze({ rank: 3, artist_key: "cutie-street", artist_name: "CUTIE STREET", spotify_artist_id: "3PLCOySHJ9zwED5yZvDtPZ" }),
  Object.freeze({ rank: 4, artist_key: "fruits-zipper", artist_name: "FRUITS ZIPPER", spotify_artist_id: "4v5IVXt3oH0iNuxW9O36BV" }),
  Object.freeze({ rank: 5, artist_key: "nogizaka46", artist_name: "\u4E43\u6728\u574246", spotify_artist_id: "08lN7bm4Etec8ETFxaTUmq" }),
  Object.freeze({ rank: 6, artist_key: "candy-tune", artist_name: "CANDY TUNE", spotify_artist_id: "4Yq4M6kdQTjkPBOp7aPJrA" }),
  Object.freeze({ rank: 7, artist_key: "ilife", artist_name: "iLiFE!", spotify_artist_id: "539GTPlYhFLCL6eh4jnbYy" }),
  Object.freeze({ rank: 8, artist_key: "niziu", artist_name: "NiziU", spotify_artist_id: "3z8diLlUCkN1j9N9ZdnfBJ" }),
  Object.freeze({ rank: 9, artist_key: "momoiro-clover-z", artist_name: "\u3082\u3082\u3044\u308D\u30AF\u30ED\u30FC\u30D0\u30FCZ", spotify_artist_id: "3Zl0EsuYV23OgNw6WqGelN" }),
  Object.freeze({ rank: 10, artist_key: "phantom-siita", artist_name: "\u30D5\u30A1\u30F3\u30C8\u30E0\u30B7\u30FC\u30BF", spotify_artist_id: "6JO3HrRYUfSMbe71R7RUF2" }),
  Object.freeze({ rank: 11, artist_key: "morning-musume", artist_name: "\u30E2\u30FC\u30CB\u30F3\u30B0\u5A18\u3002", spotify_artist_id: "4cDFYGC0CtsN86zvpCXsi4" }),
  Object.freeze({ rank: 12, artist_key: "mei", artist_name: "ME:I", spotify_artist_id: "0wsE3L0l083t6bxC8jJefC" }),
  Object.freeze({ rank: 13, artist_key: "cho-tokimeki-sendenbu", artist_name: "\u8D85\u3068\u304D\u3081\u304D\u2661\u5BA3\u4F1D\u90E8", spotify_artist_id: "02hwDSWEF0JdOgdIBw1gRT" }),
  Object.freeze({ rank: 14, artist_key: "not-equal-me", artist_name: "\u2260ME", spotify_artist_id: "3e3ubSlRDBFxokscDrbvpF" }),
  Object.freeze({ rank: 15, artist_key: "juice-juice", artist_name: "Juice=Juice", spotify_artist_id: "6ckfItpfxpSYKrZ0OIXUuh" }),
  Object.freeze({ rank: 16, artist_key: "sakurazaka46", artist_name: "\u6AFB\u574246", spotify_artist_id: "0Ti7MfCiVVQAK8zLSiqlto" }),
  Object.freeze({ rank: 17, artist_key: "piki", artist_name: "PiKi", spotify_artist_id: "0k24bjTbB2IUhV74mvSv4T" }),
  Object.freeze({ rank: 18, artist_key: "hinatazaka46", artist_name: "\u65E5\u5411\u574246", spotify_artist_id: "0eQSoTI7sQENREQM8Klp2j" }),
  Object.freeze({ rank: 19, artist_key: "kyururin-tte-shitemite", artist_name: "\u304D\u3085\u308B\u308A\u3093\u3063\u3066\u3057\u3066\u307F\u3066", spotify_artist_id: "1tIFdPigPQapjr9pOEDP7d" }),
  Object.freeze({ rank: 20, artist_key: "sweet-steady", artist_name: "SWEET STEADY", spotify_artist_id: "1UyIqMBjk0DMexWtQF2X1i" })
]);
var LEGACY_SAKAMICHI_KEYS = /* @__PURE__ */ new Set(["nogizaka46", "sakurazaka46", "hinatazaka46"]);
var SPOTIFY_TARGET_ARTISTS = Object.freeze(
  SPOTIFY_CURRENT_TOP20_ARTISTS.filter((artist) => LEGACY_SAKAMICHI_KEYS.has(artist.artist_key))
);
var SPOTIFY_SESSION_SEED_ARTIST_ID = "0Ti7MfCiVVQAK8zLSiqlto";
var FIRST_CHECK_HOUR_JST = 5;
var STUCK_ATTEMPT_MS = 50 * 60 * 1e3;
var D1_BATCH_SIZE = 75;
var QUEUE_BATCH_SIZE = 100;
function integer(value) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}
__name(integer, "integer");
function safeText(value, fallback = "") {
  const text2 = String(value ?? "").trim();
  return text2 || fallback;
}
__name(safeText, "safeText");
function truncateError(error, maxLength = 1e3) {
  const text2 = error instanceof Error ? error.message : String(error ?? "unknown error");
  return text2.length > maxLength ? `${text2.slice(0, maxLength - 1)}\u2026` : text2;
}
__name(truncateError, "truncateError");
function resultsOf(result) {
  return Array.isArray(result?.results) ? result.results : [];
}
__name(resultsOf, "resultsOf");
function logEvent(event, fields = {}) {
  console.log(JSON.stringify({ event, ...fields }));
}
__name(logEvent, "logEvent");
function jstDateKey(timestamp = Date.now()) {
  const value = Number(timestamp);
  if (!Number.isFinite(value)) throw new TypeError("timestamp must be finite");
  return new Date(value + 9 * 60 * 60 * 1e3).toISOString().slice(0, 10);
}
__name(jstDateKey, "jstDateKey");
function jstHour(timestamp = Date.now()) {
  const value = Number(timestamp);
  if (!Number.isFinite(value)) throw new TypeError("timestamp must be finite");
  return new Date(value + 9 * 60 * 60 * 1e3).getUTCHours();
}
__name(jstHour, "jstHour");
function previousDateKey(snapshotDate) {
  const date = /* @__PURE__ */ new Date(`${snapshotDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new TypeError("snapshotDate must be YYYY-MM-DD");
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}
__name(previousDateKey, "previousDateKey");
async function batchStatements(db, statements, size = D1_BATCH_SIZE) {
  if (!statements.length) return;
  for (let offset = 0; offset < statements.length; offset += size) {
    await db.batch(statements.slice(offset, offset + size));
  }
}
__name(batchStatements, "batchStatements");
async function readRun(db, snapshotDate) {
  return db.prepare(`SELECT
      snapshot_date,status,attempt_no,run_token,albums_queued,albums_completed,
      tracks_collected,errors,started_at,attempt_started_at,completed_at,updated_at,last_error
    FROM sh_spotify_collection_runs
    WHERE snapshot_date=?`).bind(snapshotDate).first();
}
__name(readRun, "readRun");
function shouldRetryRun(run, now = Date.now()) {
  if (!run) return true;
  if (run.status === "complete") return false;
  if (!["catalog", "queued"].includes(String(run.status))) return true;
  const updatedAt = Number(run.updated_at);
  return !Number.isFinite(updatedAt) || now - updatedAt >= STUCK_ATTEMPT_MS;
}
__name(shouldRetryRun, "shouldRetryRun");
async function activeRunMatches(db, message) {
  const row = await db.prepare(`SELECT run_token,status
    FROM sh_spotify_collection_runs WHERE snapshot_date=?`).bind(message.snapshot_date).first();
  return row?.run_token === message.run_token && ["catalog", "queued"].includes(String(row?.status || ""));
}
__name(activeRunMatches, "activeRunMatches");

// src/spotify-playcount-source.js
var SPOTIFY_EMBED_ARTIST_BASE = "https://open.spotify.com/embed/artist/";
var SPOTIFY_PATHFINDER_URL = "https://api-partner.spotify.com/pathfinder/v1/query";
var PUBLIC_PAGE_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/145.0.0.0 Safari/537.36";
var ARTIST_DISCOGRAPHY_HASH = "9380995a9d4663cbcb5113fef3c6aabf70ae6d407ba61793fd01e2a1dd6929b0";
var ALBUM_TRACKS_HASH = "3ea563e1d68f486d8df30f69de9dcedae74c77e684b889ba7408c589d30f7f2e";
var DISCOGRAPHY_PAGE_LIMIT = 100;
var ALBUM_TRACK_LIMIT = 300;
function parseSpotifyEmbedSession(html) {
  const match = String(html || "").match(
    /<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (!match) throw new Error("Spotify embed __NEXT_DATA__ was not found");
  let data;
  try {
    data = JSON.parse(match[1]);
  } catch (error) {
    throw new Error(`Spotify embed __NEXT_DATA__ decode failed: ${truncateError(error, 300)}`);
  }
  const session = data?.props?.pageProps?.state?.settings?.session;
  const accessToken = safeText(session?.accessToken);
  if (!accessToken) throw new Error("Spotify anonymous web session token was not found");
  return {
    accessToken,
    accessTokenExpirationTimestampMs: integer(session?.accessTokenExpirationTimestampMs),
    isAnonymous: session?.isAnonymous !== false
  };
}
__name(parseSpotifyEmbedSession, "parseSpotifyEmbedSession");
async function responseText(response, label) {
  const text2 = await response.text();
  if (!response.ok) {
    throw new Error(`${label} failed: HTTP ${response.status}${text2 ? ` ${text2.slice(0, 240)}` : ""}`);
  }
  return text2;
}
__name(responseText, "responseText");
async function fetchAnonymousSession(env, fetchImpl = fetch) {
  const base = safeText(env?.SPOTIFY_EMBED_ARTIST_BASE, SPOTIFY_EMBED_ARTIST_BASE);
  const response = await fetchImpl(`${base}${encodeURIComponent(SPOTIFY_SESSION_SEED_ARTIST_ID)}`, {
    headers: {
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "accept-language": "ja-JP,ja;q=0.9,en;q=0.7",
      "user-agent": PUBLIC_PAGE_USER_AGENT
    }
  });
  return parseSpotifyEmbedSession(await responseText(response, "Spotify public embed session"));
}
__name(fetchAnonymousSession, "fetchAnonymousSession");
async function pathfinderQuery({ accessToken, operationName, variables, hash, fetchImpl, env }) {
  const url = new URL(safeText(env?.SPOTIFY_PATHFINDER_URL, SPOTIFY_PATHFINDER_URL));
  url.searchParams.set("operationName", operationName);
  url.searchParams.set("variables", JSON.stringify(variables));
  url.searchParams.set("extensions", JSON.stringify({
    persistedQuery: { version: 1, sha256Hash: hash }
  }));
  const response = await fetchImpl(url.toString(), {
    headers: {
      accept: "application/json",
      authorization: `Bearer ${accessToken}`,
      "user-agent": PUBLIC_PAGE_USER_AGENT
    }
  });
  const text2 = await response.text();
  let payload;
  try {
    payload = JSON.parse(text2);
  } catch {
    payload = null;
  }
  if (!response.ok) {
    throw new Error(`Spotify ${operationName} failed: HTTP ${response.status}${text2 ? ` ${text2.slice(0, 240)}` : ""}`);
  }
  if (!payload || typeof payload !== "object") {
    throw new Error(`Spotify ${operationName} returned invalid JSON`);
  }
  if (Array.isArray(payload.errors) && payload.errors.length) {
    const detail = payload.errors.map((entry) => safeText(entry?.message)).filter(Boolean).join("; ");
    throw new Error(`Spotify ${operationName} GraphQL error${detail ? `: ${detail.slice(0, 400)}` : ""}`);
  }
  return payload;
}
__name(pathfinderQuery, "pathfinderQuery");
function spotifyIdFromUri(uri, type) {
  const prefix = `spotify:${type}:`;
  const value = safeText(uri);
  return value.startsWith(prefix) ? value.slice(prefix.length) : "";
}
__name(spotifyIdFromUri, "spotifyIdFromUri");
function releaseDate(release) {
  const iso = safeText(release?.date?.isoString);
  if (iso) return iso.slice(0, 10);
  const year = integer(release?.date?.year);
  if (year == null) return "";
  const month = integer(release?.date?.month);
  const day = integer(release?.date?.day);
  return [
    String(year).padStart(4, "0"),
    month == null ? null : String(month).padStart(2, "0"),
    day == null ? null : String(day).padStart(2, "0")
  ].filter(Boolean).join("-");
}
__name(releaseDate, "releaseDate");
function releasesFromArtistDiscography(payload) {
  const groups = payload?.data?.artistUnion?.discography?.all?.items;
  const byId = /* @__PURE__ */ new Map();
  for (const group of Array.isArray(groups) ? groups : []) {
    for (const release of Array.isArray(group?.releases?.items) ? group.releases.items : []) {
      const albumId = safeText(release?.id) || spotifyIdFromUri(release?.uri, "album");
      if (!albumId) continue;
      byId.set(albumId, {
        album_id: albumId,
        name: safeText(release?.name),
        album_type: safeText(release?.type).toLowerCase(),
        release_date: releaseDate(release),
        release_date_precision: safeText(release?.date?.precision).toLowerCase(),
        total_tracks: integer(release?.tracks?.totalCount)
      });
    }
  }
  return [...byId.values()];
}
__name(releasesFromArtistDiscography, "releasesFromArtistDiscography");
async function discoverArtistReleases(artist, env, session, fetchImpl = fetch) {
  const byId = /* @__PURE__ */ new Map();
  let offset = 0;
  for (let page = 0; page < 10; page += 1) {
    const payload = await pathfinderQuery({
      accessToken: session.accessToken,
      operationName: "queryArtistDiscographyAll",
      variables: { uri: `spotify:artist:${artist.spotify_artist_id}`, offset, limit: DISCOGRAPHY_PAGE_LIMIT },
      hash: ARTIST_DISCOGRAPHY_HASH,
      fetchImpl,
      env
    });
    for (const release of releasesFromArtistDiscography(payload)) byId.set(release.album_id, release);
    const all2 = payload?.data?.artistUnion?.discography?.all;
    const itemCount = Array.isArray(all2?.items) ? all2.items.length : 0;
    const totalCount = integer(all2?.totalCount);
    if (!itemCount) break;
    offset += itemCount;
    if (totalCount != null && offset >= totalCount || itemCount < DISCOGRAPHY_PAGE_LIMIT) break;
  }
  const releases = [...byId.values()];
  if (!releases.length) throw new Error(`Spotify discography returned no releases for ${artist.artist_key}`);
  return releases;
}
__name(discoverArtistReleases, "discoverArtistReleases");
function artistIds(rawArtists) {
  const values = [];
  for (const entry of rawArtists || []) {
    const artist = entry?.artist || entry;
    const id = safeText(artist?.id) || spotifyIdFromUri(artist?.uri, "artist");
    if (id) values.push({ id, name: safeText(artist?.profile?.name || artist?.name) });
  }
  return values;
}
__name(artistIds, "artistIds");
function normalizeAlbumTracks(payload, targets) {
  const targetBySpotifyId = new Map(
    (targets || []).map((target) => [safeText(target?.spotify_artist_id), target]).filter(([id]) => id)
  );
  const album = payload?.data?.albumUnion || payload?.data?.album || payload;
  const albumArtists = artistIds(album?.artists?.items || album?.artists);
  const normalized = [];
  for (const item of Array.isArray(album?.tracks?.items) ? album.tracks.items : []) {
    const rawTrack = item?.track || item;
    const id = safeText(rawTrack?.id) || spotifyIdFromUri(rawTrack?.uri, "track");
    const playcount = integer(rawTrack?.playcount);
    if (!id || playcount == null || playcount < 0) continue;
    let artists = artistIds(rawTrack?.artists?.items || rawTrack?.artists);
    if (!artists.length) artists = albumArtists;
    const matchedTargets = artists.map(({ id: artistId }) => targetBySpotifyId.get(artistId)).filter(Boolean);
    if (!matchedTargets.length) continue;
    normalized.push({
      track_id: id,
      name: safeText(rawTrack?.name),
      playcount,
      disc_number: integer(rawTrack?.discNumber ?? rawTrack?.disc_number),
      track_number: integer(rawTrack?.trackNumber ?? rawTrack?.track_number),
      duration_ms: integer(rawTrack?.duration?.totalMilliseconds ?? rawTrack?.duration_ms ?? rawTrack?.durationMs),
      artists_json: JSON.stringify(artists),
      target_keys: [...new Set(matchedTargets.map((target) => target.artist_key))]
    });
  }
  return normalized;
}
__name(normalizeAlbumTracks, "normalizeAlbumTracks");
async function fetchAlbumPlaycountPayload(albumId, env, session, fetchImpl = fetch) {
  let offset = 0;
  let album = null;
  const items = [];
  for (let page = 0; page < 10; page += 1) {
    const payload = await pathfinderQuery({
      accessToken: session.accessToken,
      operationName: "queryAlbumTracks",
      variables: { uri: `spotify:album:${albumId}`, offset, limit: ALBUM_TRACK_LIMIT },
      hash: ALBUM_TRACKS_HASH,
      fetchImpl,
      env
    });
    const current = payload?.data?.album;
    if (!current || typeof current !== "object") {
      throw new Error(`Spotify queryAlbumTracks returned no album for ${albumId}`);
    }
    if (!album) album = current;
    const pageItems = Array.isArray(current?.tracks?.items) ? current.tracks.items : [];
    items.push(...pageItems);
    const totalCount = integer(current?.tracks?.totalCount);
    if (!pageItems.length) break;
    offset += pageItems.length;
    if (totalCount != null && offset >= totalCount || pageItems.length < ALBUM_TRACK_LIMIT) break;
  }
  return { data: { album: { ...album, tracks: { ...album?.tracks || {}, items } } } };
}
__name(fetchAlbumPlaycountPayload, "fetchAlbumPlaycountPayload");

// src/spotify-monthly-listeners.js
var SPOTIFY_PATHFINDER_URL2 = "https://api-partner.spotify.com/pathfinder/v1/query";
var ARTIST_OVERVIEW_HASH = "5b9e64f43843fa3a9b6a98543600299b0a2cbbbccfdcdcef2402eb9c1017ca4c";
var PUBLIC_PAGE_USER_AGENT2 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/145.0.0.0 Safari/537.36";
var FETCH_CONCURRENCY = 5;
var SPOTIFY_MONTHLY_LISTENER_ARTISTS = Object.freeze([
  ...SPOTIFY_TARGET_ARTISTS,
  Object.freeze({
    artist_key: "sakamichi-selection",
    artist_name: "\u5742\u9053\u9078\u629C",
    spotify_artist_id: "44VXOtivzQwdqj1Xs80SaX"
  })
]);
function monthlyListenersFromArtistOverview(payload) {
  const value = integer(payload?.data?.artistUnion?.stats?.monthlyListeners);
  return value != null && value >= 0 ? value : null;
}
__name(monthlyListenersFromArtistOverview, "monthlyListenersFromArtistOverview");
function spotifyArtistOverviewUrl(spotifyArtistId, env = {}) {
  const url = new URL(safeText(env?.SPOTIFY_PATHFINDER_URL, SPOTIFY_PATHFINDER_URL2));
  url.searchParams.set("operationName", "queryArtistOverview");
  url.searchParams.set("variables", JSON.stringify({
    uri: `spotify:artist:${spotifyArtistId}`,
    locale: "",
    preReleaseV2: true
  }));
  url.searchParams.set("extensions", JSON.stringify({
    persistedQuery: { version: 1, sha256Hash: ARTIST_OVERVIEW_HASH }
  }));
  return url.toString();
}
__name(spotifyArtistOverviewUrl, "spotifyArtistOverviewUrl");
async function fetchArtistMonthlyListeners(artist, env, session, fetchImpl) {
  const response = await fetchImpl(spotifyArtistOverviewUrl(artist.spotify_artist_id, env), {
    headers: {
      accept: "application/json",
      authorization: `Bearer ${session.accessToken}`,
      "user-agent": PUBLIC_PAGE_USER_AGENT2
    }
  });
  const text2 = await response.text();
  let payload;
  try {
    payload = JSON.parse(text2);
  } catch {
    payload = null;
  }
  if (!response.ok) {
    throw new Error(`Spotify queryArtistOverview failed: HTTP ${response.status}${text2 ? ` ${text2.slice(0, 240)}` : ""}`);
  }
  if (!payload || typeof payload !== "object") {
    throw new Error("Spotify queryArtistOverview returned invalid JSON");
  }
  if (Array.isArray(payload.errors) && payload.errors.length) {
    const detail = payload.errors.map((entry) => safeText(entry?.message)).filter(Boolean).join("; ");
    throw new Error(`Spotify queryArtistOverview GraphQL error${detail ? `: ${detail.slice(0, 400)}` : ""}`);
  }
  const monthlyListeners = monthlyListenersFromArtistOverview(payload);
  if (monthlyListeners == null) {
    throw new Error(`Spotify queryArtistOverview returned no monthly listeners for ${artist.artist_key}`);
  }
  return monthlyListeners;
}
__name(fetchArtistMonthlyListeners, "fetchArtistMonthlyListeners");
async function ensureMonthlyListenerArtists(db) {
  await db.batch(SPOTIFY_MONTHLY_LISTENER_ARTISTS.map((artist) => db.prepare(`INSERT OR IGNORE INTO sh_spotify_artists (
      artist_key,artist_name,spotify_artist_id
    ) VALUES (?,?,?)`).bind(artist.artist_key, artist.artist_name, artist.spotify_artist_id)));
}
__name(ensureMonthlyListenerArtists, "ensureMonthlyListenerArtists");
async function artistsForSnapshot(db, snapshotDate, missingOnly = false) {
  await ensureMonthlyListenerArtists(db);
  if (!missingOnly) return SPOTIFY_MONTHLY_LISTENER_ARTISTS;
  const result = await db.prepare(`SELECT artist_key
    FROM sh_spotify_artist_monthly_listeners_daily
    WHERE snapshot_date=?`).bind(snapshotDate).all();
  const existing = new Set(resultsOf(result).map((row) => safeText(row?.artist_key)).filter(Boolean));
  return SPOTIFY_MONTHLY_LISTENER_ARTISTS.filter((artist) => !existing.has(artist.artist_key));
}
__name(artistsForSnapshot, "artistsForSnapshot");
async function collectSpotifyMonthlyListeners(env, snapshotDate, dependencies = {}) {
  const db = env?.OTHER_DB;
  if (!db?.prepare) return { snapshot_date: snapshotDate, attempted: 0, saved: 0, failed: 0 };
  const artists = await artistsForSnapshot(db, snapshotDate, Boolean(dependencies.missingOnly));
  if (!artists.length) {
    logEvent("spotify_monthly_listeners_skipped", {
      snapshot_date: snapshotDate,
      reason: dependencies.missingOnly ? "no-missing-artists" : "no-artists"
    });
    return { snapshot_date: snapshotDate, attempted: 0, saved: 0, failed: 0 };
  }
  const fetchImpl = dependencies.fetch || fetch;
  const session = dependencies.session || await fetchAnonymousSession(env, fetchImpl);
  const collectedAt = Date.now();
  const rows3 = [];
  let failed = 0;
  for (let offset = 0; offset < artists.length; offset += FETCH_CONCURRENCY) {
    const batch = artists.slice(offset, offset + FETCH_CONCURRENCY);
    const outcomes = await Promise.allSettled(batch.map(async (artist) => ({
      artist,
      monthly_listeners: await fetchArtistMonthlyListeners(artist, env, session, fetchImpl)
    })));
    outcomes.forEach((outcome, index) => {
      if (outcome.status === "fulfilled") {
        rows3.push(outcome.value);
        return;
      }
      failed += 1;
      const artist = batch[index];
      logEvent("spotify_monthly_listeners_artist_error", {
        snapshot_date: snapshotDate,
        artist_key: artist?.artist_key,
        error: truncateError(outcome.reason, 500)
      });
    });
  }
  if (rows3.length) {
    await db.batch(rows3.map(({ artist, monthly_listeners }) => db.prepare(`INSERT INTO sh_spotify_artist_monthly_listeners_daily (
        snapshot_date,artist_key,monthly_listeners,collected_at
      ) VALUES (?,?,?,?)
      ON CONFLICT(snapshot_date,artist_key) DO UPDATE SET
        monthly_listeners=excluded.monthly_listeners,
        collected_at=excluded.collected_at`).bind(snapshotDate, artist.artist_key, monthly_listeners, collectedAt)));
  }
  logEvent("spotify_monthly_listeners_complete", {
    snapshot_date: snapshotDate,
    attempted: artists.length,
    saved: rows3.length,
    failed,
    missing_only: Boolean(dependencies.missingOnly)
  });
  return { snapshot_date: snapshotDate, attempted: artists.length, saved: rows3.length, failed };
}
__name(collectSpotifyMonthlyListeners, "collectSpotifyMonthlyListeners");

// src/spotify-playlist-collector.js
var TARGET_ARTIST_ID = "0Ti7MfCiVVQAK8zLSiqlto";
var MAX_KNOWN_PLAYLISTS = 600;
var { stateEntries, upsertDiscovery, selectBatch } = createPlaylistCollectorState({
  canonicalPlaylistUrl,
  playlistIdFromUrl,
  maxKnownPlaylists: MAX_KNOWN_PLAYLISTS
});
var SPOTIFY_PLAYLIST_DISCOVERY_SEEDS = Object.freeze([
  `https://open.spotify.com/artist/${TARGET_ARTIST_ID}`,
  "https://open.spotify.com/search/%E6%AB%BB%E5%9D%8246/playlists",
  "https://open.spotify.com/search/Sakurazaka46/playlists"
]);
var SPOTIFY_PLAYLIST_BOOTSTRAP_URLS = Object.freeze([
  "https://open.spotify.com/playlist/11wvFhPaw51JOMziFTYvNq",
  "https://open.spotify.com/playlist/5fDiONcQwG6qSjhpj2EdOP",
  "https://open.spotify.com/playlist/2MRqgbZV6n3X3Nj3Ibf87Q",
  "https://open.spotify.com/playlist/6UxKUkX9Ja3KEKBPp7ubun",
  "https://open.spotify.com/playlist/7bFe5bipiFcztzWFTVMPx5",
  "https://open.spotify.com/playlist/3j7CoI1Z0hlgeoamzjSzOW",
  "https://open.spotify.com/playlist/5EEzDm0Lj7iYDGwpBzzzn4",
  "https://open.spotify.com/playlist/2L6x2wyqCWLBUfKXL2sXZx"
]);
function playlistIdFromUrl(value) {
  const match = String(value || "").match(/\/(?:embed\/)?playlist\/([A-Za-z0-9]{22})(?:[/?#]|$)/u);
  return match?.[1] || null;
}
__name(playlistIdFromUrl, "playlistIdFromUrl");
function canonicalPlaylistUrl(value) {
  const raw = decodeHtml(String(value || "").replaceAll("\\/", "/"));
  try {
    const url = new URL(raw, "https://open.spotify.com");
    if (url.hostname !== "open.spotify.com") return null;
    const id = playlistIdFromUrl(url.pathname);
    return id ? `https://open.spotify.com/playlist/${id}` : null;
  } catch {
    return null;
  }
}
__name(canonicalPlaylistUrl, "canonicalPlaylistUrl");
function nextData(html) {
  const match = String(html || "").match(/<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/iu);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(decodeHtml(match[1]));
  } catch {
    return null;
  }
}
__name(nextData, "nextData");
function findEntityWithTrackList(value, depth = 0) {
  if (depth > 14 || value === null || value === void 0) return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findEntityWithTrackList(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof value !== "object") return null;
  if (Array.isArray(value.trackList)) return value;
  for (const child of Object.values(value)) {
    const found = findEntityWithTrackList(child, depth + 1);
    if (found) return found;
  }
  return null;
}
__name(findEntityWithTrackList, "findEntityWithTrackList");
function spotifyTrackId(value) {
  for (const item of nestedStrings(value, 12)) {
    const uri = String(item).match(/^spotify:track:([A-Za-z0-9]{22})$/u);
    if (uri) return uri[1];
    const url = String(item).match(/open\.spotify\.com\/track\/([A-Za-z0-9]{22})(?:[/?#]|$)/u);
    if (url) return url[1];
  }
  return null;
}
__name(spotifyTrackId, "spotifyTrackId");
function normalizedArtist(value) {
  return String(value || "").normalize("NFKC").replace(/[\s\u00a0]+/gu, "").toLocaleLowerCase("ja-JP");
}
__name(normalizedArtist, "normalizedArtist");
function rowTitle(row) {
  return text(row?.title ?? row?.name ?? row?.track?.name);
}
__name(rowTitle, "rowTitle");
function rowArtist(row) {
  const direct = text(row?.subtitle ?? row?.artist ?? row?.artistName ?? row?.track?.artistName);
  if (direct) return direct;
  const artists = Array.isArray(row?.track?.artists) ? row.track.artists.map((item) => text(item?.name)).filter(Boolean) : [];
  return artists.length ? artists.join(", ") : null;
}
__name(rowArtist, "rowArtist");
function parseSpotifyPlaylistPositions(html, sourceUrl) {
  const url = canonicalPlaylistUrl(sourceUrl);
  const id = playlistIdFromUrl(url);
  const document = nextData(html);
  const entity = findEntityWithTrackList(document);
  if (!id || !entity || !Array.isArray(entity.trackList) || !entity.trackList.length) {
    throw new Error("Spotify playlist embed has no complete track list");
  }
  const byArtistId = new Map(SPOTIFY_MONTHLY_LISTENER_ARTISTS.map((row) => [row.spotify_artist_id, row]));
  const byArtistName = new Map(SPOTIFY_MONTHLY_LISTENER_ARTISTS.map((row) => [normalizedArtist(row.artist_name), row]));
  const tracks = [];
  for (const [index, row] of entity.trackList.entries()) {
    if (!row || typeof row !== "object") throw new Error("Malformed Spotify playlist row");
    if (nestedStrings(row, 12).some((value) => /^spotify:episode:[A-Za-z0-9]{22}$/.test(String(value)))) continue;
    const id2 = spotifyTrackId(row);
    const title = rowTitle(row);
    if (!id2 || !title) throw new Error("Incomplete Spotify playlist track identity");
    const values = nestedStrings(row, 12);
    const artistIds2 = new Set(values.flatMap((value) => [...String(value).matchAll(/(?:spotify:artist:|\/artist\/)([A-Za-z0-9]{22})/gu)].map((match) => match[1])));
    const matched = /* @__PURE__ */ new Map();
    for (const artistId of artistIds2) {
      const artist = byArtistId.get(artistId);
      if (artist) matched.set(artist.artist_key, artist);
    }
    if (!artistIds2.size) {
      const names = String(rowArtist(row) || "").split(/[,、，\/／&＆]+/u);
      for (const name of names) {
        const artist = byArtistName.get(normalizedArtist(name));
        if (artist) matched.set(artist.artist_key, artist);
      }
    }
    if (!matched.size) continue;
    tracks.push({
      id: id2,
      title,
      rank: index + 1,
      artists: [...matched.keys()],
      artist_name: [...matched.values()].map((value) => value.artist_name).join(" / "),
      streams: null
    });
  }
  return {
    id: playlistIdFromUrl(url),
    url,
    name: text(entity.title ?? entity.name) || playlistIdFromUrl(url),
    total: entity.trackList.length,
    tracks
  };
}
__name(parseSpotifyPlaylistPositions, "parseSpotifyPlaylistPositions");

// src/spotify-japan-charts.js
var SPOTIFY_CHART_WORK = "spotify-japan-chart-work";
var DISABLED_CHART_IDS = /* @__PURE__ */ new Set([...SPOTIFY_JP_CHARTS.map((spec) => spec.id), "viral-jp-daily", "viral-jp-weekly"]);
var HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=30, s-maxage=300", vary: "accept-encoding" };
async function read(r2, key, fallback) {
  const object = await r2.get(pagesR2ResponseKey(key));
  return object ? await object.json() : fallback;
}
__name(read, "read");
async function save(r2, key, data) {
  return saveMaterializedR2Response(r2, key, JSON.stringify(data), 200, HEADERS, Date.now(), 0);
}
__name(save, "save");
var stateKey = /* @__PURE__ */ __name((id) => `spotify/charts/state/${id}.json`, "stateKey");
function sourceStatus(state) {
  if (state.latest_status === "error" || state.history_status === "error") return "error";
  return state.latest_status || "ok";
}
__name(sourceStatus, "sourceStatus");
async function loadState(r2, spec) {
  const object = await r2.get(stateKey(spec.id));
  return object ? object.json() : { chart_id: spec.id, years: [], cursor: null, latest_chart_date: null, history_complete: false };
}
__name(loadState, "loadState");
async function saveState(r2, spec, state) {
  state.updated_at = Date.now();
  await r2.put(stateKey(spec.id), JSON.stringify(state), { httpMetadata: { contentType: "application/json" } });
}
__name(saveState, "saveState");
async function requestIndexPublication(env, spec) {
  await enqueue(env, { chart_id: spec.id, mode: "publish", requested_at: Date.now() });
}
__name(requestIndexPublication, "requestIndexPublication");
async function publishIndex(env, body, spec, dependencies = {}) {
  const r2 = env.PAGES_RESPONSE_R2;
  const now = dependencies.now?.() ?? Date.now();
  const previous = await read(r2, "spotify-charts", null);
  const publishedAt = Number(previous?.updated_at) || 0;
  const indexedState = previous?.charts?.find((item) => item?.chart_id === spec.id);
  const currentState = await loadState(r2, spec);
  const indexContainsCurrentState = Boolean(indexedState) && Number(indexedState.updated_at || 0) >= Number(currentState.updated_at || 0);
  if (publishedAt && publishedAt >= Number(body.requested_at || 0) && indexContainsCurrentState) return;
  if (publishedAt && now - publishedAt < 3e4) {
    await enqueue(env, body);
    return;
  }
  const charts = [];
  for (const chartSpec of SPOTIFY_CHART_SOURCES) charts.push(await loadState(r2, chartSpec));
  await save(r2, "spotify-charts", { ok: true, updated_at: now, charts });
}
__name(publishIndex, "publishIndex");
async function fetchEditorialPlaylist(fetchImpl, spec, now) {
  const response = await fetchImpl(`https://open.spotify.com/embed/playlist/${spec.playlistId}`, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "accept-language": "ja-JP,ja;q=0.9,en;q=0.5",
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36"
    },
    signal: AbortSignal.timeout(2e4)
  });
  if (!response.ok) {
    const error = new Error(`Spotify playlist ${spec.id} HTTP ${response.status}`);
    error.retryAfter = Math.max(60, Math.min(3600, Number(response.headers?.get?.("retry-after")) || 600));
    throw error;
  }
  const playlist = parseSpotifyPlaylistPositions(await response.text(), spec.url);
  if (playlist.id !== spec.playlistId || playlist.total < 10 || playlist.total > spec.limit) {
    throw new Error(`Invalid or incomplete Spotify playlist ${spec.id}`);
  }
  const date = new Date(now + 9 * 60 * 6e4).toISOString().slice(0, 10);
  return {
    capture: { chart_date: date, observed_at: now, status: "ok", entries: playlist.tracks },
    total: playlist.total,
    name: playlist.name
  };
}
__name(fetchEditorialPlaylist, "fetchEditorialPlaylist");
async function persist(r2, spec, capture) {
  const year = capture.chart_date.slice(0, 4);
  const key = spotifyChartModelKey(spec.id, year);
  const model = await read(r2, key, { ok: true, chart_id: spec.id, year, periods: [] });
  const old = model.periods.find((item) => item.chart_date === capture.chart_date);
  if (old && JSON.stringify(old.entries) === JSON.stringify(capture.entries) && old.status === capture.status) return;
  model.periods = model.periods.filter((item) => item.chart_date !== capture.chart_date);
  model.periods.push(capture);
  model.periods.sort((a, b) => a.chart_date.localeCompare(b.chart_date));
  await save(r2, key, model);
}
__name(persist, "persist");
async function enqueue(env, body, delaySeconds = 30) {
  if (!env.SPOTIFY_PLAYCOUNT_QUEUE?.send) throw new Error("Spotify chart Queue missing");
  await env.SPOTIFY_PLAYCOUNT_QUEUE.send({ message_type: SPOTIFY_CHART_WORK, message_version: 1, ...body }, { delaySeconds });
}
__name(enqueue, "enqueue");
async function enqueueJapanCharts(env, scheduledTime = Date.now()) {
  const day = new Date(scheduledTime).toISOString().slice(0, 10);
  for (const spec of SPOTIFY_EDITORIAL_PLAYLISTS) await enqueue(env, { chart_id: spec.id, mode: "latest", day });
}
__name(enqueueJapanCharts, "enqueueJapanCharts");
async function runJapanChartWork(env, body, dependencies = {}) {
  if (DISABLED_CHART_IDS.has(body?.chart_id)) return { skipped: true, reason: "intentionally-paused" };
  const spec = SPOTIFY_EDITORIAL_PLAYLISTS.find((item) => item.id === body?.chart_id);
  if (!spec || body.message_version !== 1 || !["latest", "history", "publish"].includes(body.mode)) {
    throw new Error("Invalid playlist work");
  }
  if (body.mode === "publish") return publishIndex(env, body, spec, dependencies);
  if (body.mode !== "latest") return { skipped: true, reason: "playlist-history-unavailable" };
  const r2 = env.PAGES_RESPONSE_R2;
  const state = await loadState(r2, spec);
  const now = dependencies.now?.() ?? Date.now();
  if (state.updated_at && now - state.updated_at < 1e3) {
    await enqueue(env, body);
    return { skipped: true, reason: "write-cooldown" };
  }
  const fetchImpl = dependencies.fetchImpl || fetch;
  const { capture, total, name } = await fetchEditorialPlaylist(fetchImpl, spec, now);
  if (state.latest_chart_date && capture.chart_date < state.latest_chart_date) {
    return { skipped: true, reason: "older-capture" };
  }
  await persist(r2, spec, capture);
  state.latest_chart_date = capture.chart_date;
  state.earliest_chart_date ||= capture.chart_date;
  state.source_start ||= capture.chart_date;
  state.source = "spotify-playlist-position";
  state.playlist_url = spec.url;
  state.playlist_name = name;
  state.playlist_total = total;
  state.observed_at = now;
  state.checked_at = now;
  state.latest_status = "ok";
  state.history_complete = true;
  state.cursor = null;
  state.status = sourceStatus(state);
  delete state.error_code;
  state.years = [.../* @__PURE__ */ new Set([...state.years, capture.chart_date.slice(0, 4)])].sort();
  await saveState(r2, spec, state);
  await requestIndexPublication(env, spec);
  return { updated: true, chart_id: spec.id, chart_date: capture.chart_date };
}
__name(runJapanChartWork, "runJapanChartWork");
async function processJapanChartMessage(entry, env, dependencies = {}) {
  try {
    await runJapanChartWork(env, entry.body, dependencies);
    entry.ack?.();
  } catch (error) {
    console.error(JSON.stringify({ event: "spotify_japan_chart_failed", chart_id: entry.body?.chart_id, mode: entry.body?.mode, error: String(error.message).slice(0, 240) }));
    const spec = SPOTIFY_CHART_SOURCES.find((item) => item.id === entry.body?.chart_id);
    if (spec && entry.body.mode !== "publish") {
      try {
        const state = await loadState(env.PAGES_RESPONSE_R2, spec);
        const committed = entry.body.mode === "history" && state.cursor !== entry.body.cursor;
        if (!committed && (!state.updated_at || Date.now() - state.updated_at >= 1e3)) {
          if (entry.body.mode === "latest") state.latest_status = "error";
          else state.history_status = "error";
          state.status = sourceStatus(state);
          state.checked_at = Date.now();
          state.error_code = /HTTP (\d{3})/.exec(String(error.message))?.[1] || /\((\d{5,6})\)/.exec(String(error.message))?.[1] || "collection-failed";
          await saveState(env.PAGES_RESPONSE_R2, spec, state);
        }
        await requestIndexPublication(env, spec);
        if (committed) {
          await enqueue(env, { chart_id: spec.id, mode: "history", cursor: state.cursor }, error.retryAfter || 60);
          entry.ack?.();
          return;
        }
      } catch {
      }
    }
    entry.retry?.({ delaySeconds: error.retryAfter || 60 });
  }
}
__name(processJapanChartMessage, "processJapanChartMessage");

// src/spotify-playcount-schedule.js
var SPOTIFY_ALBUM_BATCH_TYPE = "spotify-playcount-album-batch";
var SPOTIFY_ALBUM_ENVELOPE_SIZE = 20;
function isConfirmationRunToken(value) {
  return String(value || "").endsWith(":confirm");
}
__name(isConfirmationRunToken, "isConfirmationRunToken");
async function syncCollectionRoster(db) {
  const writes = [];
  const artistsByKey = new Map([
    ...SPOTIFY_CURRENT_TOP20_ARTISTS,
    ...SPOTIFY_TARGET_ARTISTS
  ].map((artist) => [artist.artist_key, artist]));
  for (const artist of artistsByKey.values()) {
    writes.push(
      db.prepare(`INSERT INTO sh_spotify_artists (artist_key,spotify_artist_id,artist_name)
        VALUES (?,?,?) ON CONFLICT(artist_key) DO UPDATE SET
          spotify_artist_id=excluded.spotify_artist_id,artist_name=excluded.artist_name
        WHERE sh_spotify_artists.spotify_artist_id IS NOT excluded.spotify_artist_id
          OR sh_spotify_artists.artist_name IS NOT excluded.artist_name`).bind(artist.artist_key, artist.spotify_artist_id, artist.artist_name)
    );
  }
  for (const artist of SPOTIFY_CURRENT_TOP20_ARTISTS) {
    writes.push(
      db.prepare(`INSERT INTO sh_spotify_top20_history (ranking_date,artist_key,rank)
        VALUES (?,?,?) ON CONFLICT(ranking_date,artist_key) DO UPDATE SET rank=excluded.rank
        WHERE sh_spotify_top20_history.rank IS NOT excluded.rank`).bind(SPOTIFY_TOP20_RANKING_DATE, artist.artist_key, artist.rank)
    );
  }
  await batchStatements(db, writes);
  return readCollectionArtists(db);
}
__name(syncCollectionRoster, "syncCollectionRoster");
async function readCollectionArtists(_db) {
  return SPOTIFY_TARGET_ARTISTS.map((artist) => ({
    artist_key: artist.artist_key,
    spotify_artist_id: artist.spotify_artist_id,
    artist_name: artist.artist_name
  }));
}
__name(readCollectionArtists, "readCollectionArtists");
async function refreshArtistCatalog(db, artist, releases, seenAt) {
  const existingResult = await db.prepare(`SELECT album_id,is_active
    FROM sh_spotify_release_targets WHERE artist_key=?`).bind(artist.artist_key).all();
  const existing = new Map(resultsOf(existingResult).map((row) => [String(row.album_id), Number(row.is_active || 0)]));
  const writes = [];
  let changed = 0;
  for (const release of releases) {
    const state = existing.get(release.album_id);
    if (state === 1) continue;
    const releaseInsert = db.prepare(`INSERT INTO sh_spotify_releases (
        album_id,name,album_type,release_date,release_date_precision,total_tracks,last_seen_at
      ) VALUES (?,?,?,?,?,?,?) ON CONFLICT(album_id) DO NOTHING`).bind(
      release.album_id,
      release.name,
      release.album_type,
      release.release_date,
      release.release_date_precision,
      release.total_tracks,
      seenAt
    );
    if (state === 0) {
      writes.push(
        releaseInsert,
        db.prepare(`UPDATE sh_spotify_release_targets
          SET is_active=1,last_seen_at=? WHERE album_id=? AND artist_key=? AND is_active=0`).bind(seenAt, release.album_id, artist.artist_key)
      );
      changed += 1;
      continue;
    }
    writes.push(
      releaseInsert,
      db.prepare(`INSERT INTO sh_spotify_release_targets (album_id,artist_key,is_active,last_seen_at)
        VALUES (?,?,1,?) ON CONFLICT(album_id,artist_key) DO UPDATE SET is_active=1,last_seen_at=excluded.last_seen_at`).bind(release.album_id, artist.artist_key, seenAt)
    );
    changed += 1;
  }
  await batchStatements(db, writes);
  return changed;
}
__name(refreshArtistCatalog, "refreshArtistCatalog");
function albumQueueMessage(snapshotDate, runToken, row, targetByKey) {
  const targets = String(row?.target_keys || "").split(",").map((value) => targetByKey.get(value.trim())).filter(Boolean).map(({ artist_key, spotify_artist_id }) => ({ artist_key, spotify_artist_id }));
  if (!targets.length) return null;
  return {
    message_type: "spotify-playcount-album",
    message_version: 3,
    snapshot_date: snapshotDate,
    run_token: runToken,
    album_id: String(row.album_id),
    targets
  };
}
__name(albumQueueMessage, "albumQueueMessage");
function catalogQueueMessage(snapshotDate, runToken, artist, index, total) {
  return {
    message_type: "spotify-playcount-catalog",
    message_version: 1,
    snapshot_date: snapshotDate,
    run_token: runToken,
    catalog_index: index,
    catalog_total: total,
    artist: {
      artist_key: artist.artist_key,
      spotify_artist_id: artist.spotify_artist_id,
      artist_name: artist.artist_name
    }
  };
}
__name(catalogQueueMessage, "catalogQueueMessage");
function packSpotifyQueueBodies(bodies) {
  const packed = [];
  let albums = [];
  const flushAlbums = /* @__PURE__ */ __name(() => {
    if (!albums.length) return;
    packed.push({
      message_type: SPOTIFY_ALBUM_BATCH_TYPE,
      message_version: 1,
      albums
    });
    albums = [];
  }, "flushAlbums");
  for (const body of bodies || []) {
    if (body?.message_type === "spotify-playcount-album") {
      albums.push(body);
      if (albums.length >= SPOTIFY_ALBUM_ENVELOPE_SIZE) flushAlbums();
      continue;
    }
    flushAlbums();
    packed.push(body);
  }
  flushAlbums();
  return packed;
}
__name(packSpotifyQueueBodies, "packSpotifyQueueBodies");
async function sendQueueBatch(queue, bodies) {
  const packedBodies = packSpotifyQueueBodies(bodies);
  for (let offset = 0; offset < packedBodies.length; offset += QUEUE_BATCH_SIZE) {
    const chunk = packedBodies.slice(offset, offset + QUEUE_BATCH_SIZE);
    if (typeof queue.sendBatch === "function") {
      await queue.sendBatch(chunk.map((body) => ({ body, contentType: "json" })));
    } else {
      for (const body of chunk) await queue.send(body, { contentType: "json" });
    }
  }
}
__name(sendQueueBatch, "sendQueueBatch");
async function sendCatalogMessage(env, body) {
  const queue = env.SPOTIFY_PLAYCOUNT_QUEUE;
  if (!queue?.send && !queue?.sendBatch) throw new Error("SPOTIFY_PLAYCOUNT_QUEUE binding is required");
  await sendQueueBatch(queue, [body]);
}
__name(sendCatalogMessage, "sendCatalogMessage");
async function queueActiveReleases(env, snapshotDate, runToken, collectionArtists) {
  const queue = env.SPOTIFY_PLAYCOUNT_QUEUE;
  if (!queue?.send && !queue?.sendBatch) throw new Error("SPOTIFY_PLAYCOUNT_QUEUE binding is required");
  const targetKeys = collectionArtists.map((artist) => artist.artist_key);
  const placeholders = targetKeys.map(() => "?").join(",");
  const query = await env.OTHER_DB.prepare(`SELECT r.album_id,GROUP_CONCAT(t.artist_key, ',') AS target_keys
    FROM sh_spotify_releases r
    INNER JOIN sh_spotify_release_targets t ON t.album_id=r.album_id
    WHERE t.is_active=1 AND t.artist_key IN (${placeholders})
    GROUP BY r.album_id ORDER BY r.album_id`).bind(...targetKeys).all();
  const targetByKey = new Map(collectionArtists.map((artist) => [artist.artist_key, artist]));
  const bodies = resultsOf(query).map((row) => albumQueueMessage(snapshotDate, runToken, row, targetByKey)).filter(Boolean);
  if (!bodies.length) throw new Error("Spotify catalog contains no active releases to collect");
  await env.OTHER_DB.prepare(`UPDATE sh_spotify_collection_runs
    SET albums_queued=?,albums_completed=0,status='queued',updated_at=?
    WHERE snapshot_date=? AND run_token=? AND status='catalog'`).bind(bodies.length, Date.now(), snapshotDate, runToken).run();
  await sendQueueBatch(queue, bodies);
  return bodies.length;
}
__name(queueActiveReleases, "queueActiveReleases");
async function oldestIncompleteRun(db, today) {
  return db.prepare(`SELECT snapshot_date,status,updated_at FROM sh_spotify_collection_runs
    WHERE snapshot_date < ? AND status != 'complete' ORDER BY snapshot_date LIMIT 1`).bind(today).first();
}
__name(oldestIncompleteRun, "oldestIncompleteRun");
async function missingTargetArtists(db, snapshotDate) {
  const keys = SPOTIFY_TARGET_ARTISTS.map((artist) => artist.artist_key);
  const placeholders = keys.map(() => "?").join(",");
  const result = await db.prepare(`SELECT artist_key FROM sh_spotify_artist_daily
    WHERE snapshot_date=? AND artist_key IN (${placeholders})`).bind(snapshotDate, ...keys).all();
  const present = new Set(resultsOf(result).map((row) => String(row.artist_key)));
  return keys.filter((key) => !present.has(key));
}
__name(missingTargetArtists, "missingTargetArtists");
async function selectScheduledSnapshot(db, scheduledTime, { manualSnapshotDate } = {}) {
  if (manualSnapshotDate !== void 0) {
    if (manualSnapshotDate !== jstDateKey(scheduledTime)) throw new Error("Manual Spotify collection must target today in JST");
    return { snapshotDate: manualSnapshotDate, forceRefresh: true, confirmationPass: true, recovery: "manual" };
  }
  const today = jstDateKey(scheduledTime);
  const todayRun = await readRun(db, today);
  if (todayRun?.status === "complete") {
    const missingArtistKeys = await missingTargetArtists(db, today);
    if (missingArtistKeys.length) {
      return {
        snapshotDate: today,
        forceRefresh: true,
        confirmationPass: true,
        recovery: "target-backfill",
        missingArtistKeys
      };
    }
    if (!isConfirmationRunToken(todayRun.run_token)) {
      return {
        snapshotDate: today,
        confirmationPass: true,
        recovery: "unconfirmed-complete"
      };
    }
    return { skip: "complete" };
  }
  const older = await oldestIncompleteRun(db, today);
  if (older) return shouldRetryRun(older, scheduledTime) ? { snapshotDate: older.snapshot_date } : { skip: "in-flight" };
  if (jstHour(scheduledTime) < FIRST_CHECK_HOUR_JST && !todayRun) return { skip: "before-05:00" };
  return shouldRetryRun(todayRun, scheduledTime) ? { snapshotDate: today } : { skip: "in-flight" };
}
__name(selectScheduledSnapshot, "selectScheduledSnapshot");
async function beginAttempt(db, snapshotDate, attemptNo, runToken, startedAt, catalogTotal) {
  await db.prepare(`INSERT INTO sh_spotify_collection_runs (
      snapshot_date,status,attempt_no,run_token,albums_queued,albums_completed,
      catalog_total,catalog_completed,tracks_collected,errors,started_at,
      attempt_started_at,completed_at,updated_at,last_error
    ) VALUES (?,'catalog',?,?,0,0,?,0,0,0,?,?,NULL,?,NULL)
    ON CONFLICT(snapshot_date) DO UPDATE SET
      status='catalog',attempt_no=excluded.attempt_no,run_token=excluded.run_token,
      albums_queued=0,albums_completed=0,catalog_total=excluded.catalog_total,catalog_completed=0,
      tracks_collected=0,errors=0,attempt_started_at=excluded.attempt_started_at,
      completed_at=NULL,updated_at=excluded.updated_at,last_error=NULL`).bind(snapshotDate, attemptNo, runToken, catalogTotal, startedAt, startedAt, startedAt).run();
  await db.batch([
    db.prepare(`DELETE FROM sh_spotify_collection_album_runs WHERE snapshot_date=?`).bind(snapshotDate),
    db.prepare(`DELETE FROM sh_spotify_playcount_candidates WHERE snapshot_date=?`).bind(snapshotDate)
  ]);
}
__name(beginAttempt, "beginAttempt");
async function failRun(db, snapshotDate, runToken, error) {
  await db.prepare(`UPDATE sh_spotify_collection_runs
    SET status='error',errors=errors+1,updated_at=?,last_error=?
    WHERE snapshot_date=? AND run_token=?`).bind(Date.now(), truncateError(error), snapshotDate, runToken).run();
}
__name(failRun, "failRun");
async function runSpotifyPlaycountScheduled(controller, env, options = {}) {
  if (!enabledUnlessDisabled(env?.SPOTIFY_PLAYCOUNT_ENABLED, true)) {
    logEvent("spotify_playcount_scheduled", { skipped: true, reason: "disabled" });
    return { skipped: true, reason: "disabled" };
  }
  const db = env?.OTHER_DB;
  if (!db?.prepare || !db?.batch) throw new Error("OTHER_DB binding is required");
  const raw = Number(controller?.scheduledTime);
  const scheduledTime = Number.isFinite(raw) ? raw : Date.now();
  const selection = await selectScheduledSnapshot(db, scheduledTime, options);
  if (!selection.snapshotDate) {
    logEvent("spotify_playcount_scheduled", { skipped: true, reason: selection.skip });
    return { skipped: true, reason: selection.skip };
  }
  const collectionArtists = await syncCollectionRoster(db);
  if (!collectionArtists.length) throw new Error("Spotify collection roster is empty");
  const snapshotDate = selection.snapshotDate;
  const existing = await readRun(db, snapshotDate);
  const existingStatus = String(existing?.status || "");
  const confirmationPass = Boolean(selection.confirmationPass) || ["error", "incomplete"].includes(existingStatus) && isConfirmationRunToken(existing?.run_token);
  const refreshNeeded = Boolean(selection.forceRefresh) || !existing || Number(existing.albums_queued || 0) === 0 || Number(existing.errors || 0) > 0 || ["error", "incomplete"].includes(existingStatus);
  const attemptNo = Math.max(0, integer(existing?.attempt_no) ?? 0) + 1;
  const runTokenBase = `${snapshotDate}:${scheduledTime}:${attemptNo}`;
  const runToken = confirmationPass ? `${runTokenBase}:confirm` : runTokenBase;
  await beginAttempt(
    db,
    snapshotDate,
    attemptNo,
    runToken,
    Date.now(),
    refreshNeeded ? collectionArtists.length : 0
  );
  try {
    if (refreshNeeded) {
      const first = catalogQueueMessage(
        snapshotDate,
        runToken,
        collectionArtists[0],
        0,
        collectionArtists.length
      );
      await sendCatalogMessage(env, first);
      const result2 = {
        ok: true,
        snapshot_date: snapshotDate,
        attempt_no: attemptNo,
        confirmation: confirmationPass,
        collection_artists: collectionArtists.length,
        catalog_queued: 1,
        albums_queued: 0,
        recovery: selection.recovery || null,
        missing_artists: selection.missingArtistKeys?.length || 0
      };
      logEvent("spotify_playcount_scheduled", result2);
      return result2;
    }
    const albumsQueued = await queueActiveReleases(env, snapshotDate, runToken, collectionArtists);
    const result = {
      ok: true,
      snapshot_date: snapshotDate,
      attempt_no: attemptNo,
      confirmation: confirmationPass,
      collection_artists: collectionArtists.length,
      catalog_queued: 0,
      albums_queued: albumsQueued,
      recovery: selection.recovery || null,
      missing_artists: selection.missingArtistKeys?.length || 0
    };
    logEvent("spotify_playcount_scheduled", result);
    return result;
  } catch (error) {
    await failRun(db, snapshotDate, runToken, error).catch(() => {
    });
    logEvent("spotify_playcount_collection_error", {
      stage: "schedule",
      snapshot_date: snapshotDate,
      attempt_no: attemptNo,
      confirmation: confirmationPass,
      error: truncateError(error, 500)
    });
    throw error;
  }
}
__name(runSpotifyPlaycountScheduled, "runSpotifyPlaycountScheduled");

// src/spotify-playcount-daily-write.js
function finalizeStatement(db, message, previousDate, payloadRows = null) {
  const source = payloadRows == null ? `sh_spotify_playcount_candidates c
      LEFT JOIN sh_spotify_releases r ON r.album_id=c.album_id
      WHERE c.snapshot_date=? AND c.run_token=?` : `(SELECT json_extract(value,'$[0]') AS track_id,
        json_extract(value,'$[1]') AS playcount,
        json_extract(value,'$[2]') AS collected_at,
        json_extract(value,'$[3]') AS album_id
      FROM json_each(?)) c
      LEFT JOIN sh_spotify_releases r ON r.album_id=c.album_id
      WHERE 1`;
  return db.prepare(`WITH candidate_values AS (
      SELECT c.track_id,c.playcount,c.collected_at,r.release_date,
        (SELECT MAX(p.playcount) FROM sh_spotify_playcount_daily p
        WHERE p.snapshot_date=? AND p.track_id IN (
          SELECT a.source_track_id FROM sh_spotify_track_aliases a
          WHERE a.canonical_track_id=c.track_id
          UNION ALL
          SELECT c.track_id WHERE NOT EXISTS (
            SELECT 1 FROM sh_spotify_track_aliases a WHERE a.source_track_id=c.track_id
          )
        )) AS previous_playcount
      FROM ${source}
    ), adjusted AS (
      SELECT track_id,
        CASE
          WHEN playcount=0 AND previous_playcount>0 THEN previous_playcount
          ELSE playcount
        END AS playcount,
        CASE
          WHEN playcount=0 AND previous_playcount>0 THEN 0
          WHEN previous_playcount IS NULL
            AND substr(release_date,1,4)=substr(?,1,4) THEN playcount
          WHEN previous_playcount IS NULL THEN NULL
          WHEN previous_playcount=0 AND playcount>0
            AND COALESCE(substr(release_date,1,4),'')<>substr(?,1,4) THEN NULL
          WHEN playcount<previous_playcount
            AND substr(release_date,1,4)=substr(?,1,4) THEN playcount
          ELSE playcount-previous_playcount
        END AS delta,
        collected_at,
        CASE WHEN playcount=0 AND previous_playcount>0 THEN 1 ELSE 0 END AS is_carried_forward
      FROM candidate_values
    )
    INSERT INTO sh_spotify_playcount_daily (
      snapshot_date,track_id,playcount,delta,collected_at,is_carried_forward
    )
    SELECT ?,track_id,playcount,delta,collected_at,is_carried_forward
    FROM adjusted
    WHERE 1
    ON CONFLICT(snapshot_date,track_id) DO UPDATE SET
      playcount=excluded.playcount,delta=excluded.delta,
      collected_at=excluded.collected_at,is_carried_forward=excluded.is_carried_forward
    WHERE sh_spotify_playcount_daily.playcount IS NOT excluded.playcount
      OR sh_spotify_playcount_daily.delta IS NOT excluded.delta
      OR sh_spotify_playcount_daily.is_carried_forward IS NOT excluded.is_carried_forward`).bind(
    previousDate,
    ...payloadRows == null ? [message.snapshot_date, message.run_token] : [JSON.stringify(payloadRows.map((row) => [row.track_id, row.playcount, row.collected_at, row.album_id ?? null]))],
    message.snapshot_date,
    message.snapshot_date,
    message.snapshot_date,
    message.snapshot_date
  );
}
__name(finalizeStatement, "finalizeStatement");
function spotifyDailyFinalizeR2Statement(db, message, previousDate, rows3) {
  if (!Array.isArray(rows3) || !rows3.length) throw new Error("Spotify R2 finalization has no rows");
  return finalizeStatement(db, message, previousDate, rows3);
}
__name(spotifyDailyFinalizeR2Statement, "spotifyDailyFinalizeR2Statement");
function spotifyDailyFinalizeStatement(db, message, previousDate) {
  return finalizeStatement(db, message, previousDate);
}
__name(spotifyDailyFinalizeStatement, "spotifyDailyFinalizeStatement");
function spotifyDailyAliasCleanupStatement(db, snapshotDate) {
  return db.prepare(`DELETE FROM sh_spotify_playcount_daily
    WHERE snapshot_date=? AND EXISTS (
      SELECT 1 FROM sh_spotify_track_aliases AS alias
      WHERE alias.source_track_id=sh_spotify_playcount_daily.track_id
        AND alias.source_track_id<>alias.canonical_track_id
    )`).bind(snapshotDate);
}
__name(spotifyDailyAliasCleanupStatement, "spotifyDailyAliasCleanupStatement");
function adjustSpotifyCandidateRows(candidates, previousRows, releaseDateByAlbum, snapshotDate) {
  const previous = new Map((previousRows || []).map((row) => [String(row.track_id), Number(row.playcount)]));
  const snapshotYear = String(snapshotDate).slice(0, 4);
  return (candidates || []).map((row) => {
    const trackId = String(row.track_id);
    const playcount = Number(row.playcount);
    const previousPlaycount = previous.has(trackId) ? previous.get(trackId) : null;
    const releaseDate2 = row.album_id == null ? null : releaseDateByAlbum?.get(String(row.album_id)) ?? null;
    const releaseYear = releaseDate2 == null ? null : String(releaseDate2).slice(0, 4);
    const carried = playcount === 0 && previousPlaycount != null && previousPlaycount > 0;
    let delta;
    if (carried) delta = 0;
    else if (previousPlaycount == null && releaseYear === snapshotYear) delta = playcount;
    else if (previousPlaycount == null) delta = null;
    else if (previousPlaycount === 0 && playcount > 0 && (releaseYear ?? "") !== snapshotYear) delta = null;
    else if (playcount < previousPlaycount && releaseYear === snapshotYear) delta = playcount;
    else delta = playcount - previousPlaycount;
    return {
      track_id: trackId,
      playcount: carried ? previousPlaycount : playcount,
      delta,
      collected_at: Number(row.collected_at),
      is_carried_forward: carried ? 1 : 0
    };
  });
}
__name(adjustSpotifyCandidateRows, "adjustSpotifyCandidateRows");
function spotifyDailyAdjustedStatement(db, snapshotDate, adjustedRows) {
  if (!Array.isArray(adjustedRows) || !adjustedRows.length) {
    throw new Error("Spotify adjusted finalization has no rows");
  }
  const values = JSON.stringify(adjustedRows.map((row) => [
    row.track_id,
    row.playcount,
    row.delta,
    row.collected_at,
    row.is_carried_forward
  ]));
  return db.prepare(`INSERT INTO sh_spotify_playcount_daily (
      snapshot_date,track_id,playcount,delta,collected_at,is_carried_forward
    )
    SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),
      json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]')
    FROM json_each(?)
    WHERE 1
    ON CONFLICT(snapshot_date,track_id) DO UPDATE SET
      playcount=excluded.playcount,delta=excluded.delta,
      collected_at=excluded.collected_at,is_carried_forward=excluded.is_carried_forward
    WHERE sh_spotify_playcount_daily.playcount IS NOT excluded.playcount
      OR sh_spotify_playcount_daily.delta IS NOT excluded.delta
      OR sh_spotify_playcount_daily.is_carried_forward IS NOT excluded.is_carried_forward`).bind(snapshotDate, values);
}
__name(spotifyDailyAdjustedStatement, "spotifyDailyAdjustedStatement");

// src/spotify-r2-candidates.js
var PREFIX = "spotify-playcount-candidates/v1/";
var VERSION = 1;
var MAX_LIST_PAGES = 20;
var MAX_OBJECTS = 1e4;
var MAX_PARALLEL_READS = 8;
function required(value, name) {
  const text2 = String(value || "").trim();
  if (!text2 || text2.length > 160) throw new Error(`invalid Spotify R2 candidate ${name}`);
  return text2;
}
__name(required, "required");
function spotifyR2CandidateRunPrefix(message) {
  const day = required(message?.snapshot_date, "date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("invalid Spotify R2 candidate date");
  const run = required(message?.run_token, "run token");
  return `${PREFIX}${day}/${encodeURIComponent(run)}/`;
}
__name(spotifyR2CandidateRunPrefix, "spotifyR2CandidateRunPrefix");
function spotifyR2CandidatesEnabled(env) {
  const flag = String(env?.SPOTIFY_R2_CANDIDATES_ENABLED ?? "").trim().toLowerCase();
  return ["1", "true", "yes", "on"].includes(flag);
}
__name(spotifyR2CandidatesEnabled, "spotifyR2CandidatesEnabled");
function bucket(env) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (typeof r2?.put !== "function" || typeof r2?.get !== "function" || typeof r2?.list !== "function") {
    throw new Error("Spotify candidate R2 read/write/list binding is required");
  }
  return r2;
}
__name(bucket, "bucket");
async function saveSpotifyR2AlbumCandidates(env, message, tracks, collectedAt) {
  const r2 = bucket(env);
  const albumId = required(message.album_id, "album ID");
  if (!Array.isArray(tracks) || !tracks.length) throw new Error("Spotify R2 album candidates are empty");
  const nonce = crypto.randomUUID();
  const key = `${spotifyR2CandidateRunPrefix(message)}${encodeURIComponent(albumId)}/${nonce}.json`;
  const values = tracks.map((row) => [
    required(row.track_id, "track ID"),
    Number(row.playcount),
    Number(collectedAt)
  ]);
  if (values.some(([, playcount, timestamp]) => !Number.isSafeInteger(playcount) || playcount < 0 || !Number.isSafeInteger(timestamp))) {
    throw new Error("invalid Spotify candidate values");
  }
  await r2.put(key, JSON.stringify({
    version: VERSION,
    snapshot_date: message.snapshot_date,
    run_token: message.run_token,
    album_id: albumId,
    rows: values
  }), { httpMetadata: { contentType: "application/json; charset=utf-8" } });
  return { key, count: values.length };
}
__name(saveSpotifyR2AlbumCandidates, "saveSpotifyR2AlbumCandidates");
async function listKeys(r2, prefix) {
  const keys = [];
  let cursor;
  for (let page = 0; page < MAX_LIST_PAGES; page++) {
    const result = await r2.list(cursor ? { prefix, cursor } : { prefix });
    for (const object of result?.objects || []) {
      if (typeof object.key !== "string" || !object.key.startsWith(prefix)) continue;
      keys.push(object.key);
    }
    if (keys.length > MAX_OBJECTS) throw new Error("Spotify R2 candidate run exceeds object limit");
    if (result?.truncated !== true) return keys;
    if (!result.cursor || result.cursor === cursor) throw new Error("Spotify R2 candidate list cursor stalled");
    cursor = result.cursor;
  }
  throw new Error("Spotify R2 candidate run pagination exceeded safety limit");
}
__name(listKeys, "listKeys");
function candidateRows(payload, key, message, allowedAlbums) {
  if (Number(payload?.version) !== VERSION || payload.snapshot_date !== message.snapshot_date || payload.run_token !== message.run_token || !allowedAlbums.has(payload.album_id) || !Array.isArray(payload.rows) || !payload.rows.length) {
    throw new Error(`Spotify R2 candidate is invalid: ${key}`);
  }
  return payload.rows.map((row) => {
    if (!Array.isArray(row) || row.length !== 3) throw new Error("invalid Spotify R2 candidate row");
    const [trackId, playcount, collectedAt] = row;
    if (typeof trackId !== "string" || !trackId || !Number.isSafeInteger(playcount) || playcount < 0 || !Number.isSafeInteger(collectedAt)) {
      throw new Error("invalid Spotify R2 candidate row values");
    }
    return { track_id: trackId, playcount, collected_at: collectedAt, album_id: payload.album_id };
  });
}
__name(candidateRows, "candidateRows");
async function loadSpotifyR2RunCandidates(env, message, completeAlbums) {
  const r2 = bucket(env);
  const counts = new Map((completeAlbums || []).filter((row) => Number(row.track_count) > 0).map((row) => [String(row.album_id), Number(row.track_count)]));
  const allowed = new Set(counts.keys());
  if (!allowed.size) throw new Error("Spotify R2 candidate run has no completed albums");
  const prefix = spotifyR2CandidateRunPrefix(message);
  const keys = await listKeys(r2, prefix);
  const seenAlbums = /* @__PURE__ */ new Set();
  const matchedCounts = /* @__PURE__ */ new Set();
  const values = /* @__PURE__ */ new Map();
  let nextIndex = 0;
  const read2 = /* @__PURE__ */ __name(async () => {
    for (; ; ) {
      const index = nextIndex++;
      if (index >= keys.length) return;
      const key = keys[index];
      const object = await r2.get(key);
      if (!object) throw new Error(`Spotify candidate R2 object disappeared: ${key}`);
      const payload = typeof object.json === "function" ? await object.json() : JSON.parse(await object.text());
      if (!allowed.has(payload?.album_id)) continue;
      const albumPrefix = `${prefix}${encodeURIComponent(payload.album_id)}/`;
      if (!key.startsWith(albumPrefix)) throw new Error("Spotify R2 candidate album/key mismatch");
      const rows3 = candidateRows(payload, key, message, allowed);
      seenAlbums.add(payload.album_id);
      if (rows3.length === counts.get(payload.album_id)) matchedCounts.add(payload.album_id);
      for (const row of rows3) {
        const old = values.get(row.track_id);
        if (!old || row.playcount > old.playcount || row.playcount === old.playcount && row.collected_at > old.collected_at) {
          values.set(row.track_id, row);
        }
      }
    }
  }, "read");
  await Promise.all(Array.from({ length: Math.min(MAX_PARALLEL_READS, keys.length) }, () => read2()));
  for (const albumId of allowed) {
    if (!seenAlbums.has(albumId)) throw new Error(`Spotify R2 candidate album missing: ${albumId}`);
    if (!matchedCounts.has(albumId)) throw new Error(`Spotify R2 candidate album count mismatch: ${albumId}`);
  }
  return [...values.values()].sort((a, b) => a.track_id.localeCompare(b.track_id));
}
__name(loadSpotifyR2RunCandidates, "loadSpotifyR2RunCandidates");
async function cleanupSpotifyR2RunCandidates(env, message) {
  const r2 = bucket(env);
  const keys = await listKeys(r2, spotifyR2CandidateRunPrefix(message));
  for (let i = 0; i < keys.length; i += 100) {
    await r2.delete(keys.slice(i, i + 100));
  }
  return keys.length;
}
__name(cleanupSpotifyR2RunCandidates, "cleanupSpotifyR2RunCandidates");

// src/spotify-stationhead-identity.js
var QUERY_CHUNK_SIZE = 80;
var CACHE_LIMIT = 2048;
var HIT_CACHE_MS = 12 * 60 * 60 * 1e3;
var MISS_CACHE_MS = 30 * 60 * 1e3;
var minuteDb = null;
var stationheadTrackBySpotifyId = /* @__PURE__ */ new Map();
function cached(spotifyId, now = Date.now()) {
  const entry = stationheadTrackBySpotifyId.get(spotifyId);
  if (!entry) return { found: false, trackId: null };
  if (entry.expiresAt <= now) {
    stationheadTrackBySpotifyId.delete(spotifyId);
    return { found: false, trackId: null };
  }
  return { found: true, trackId: entry.trackId };
}
__name(cached, "cached");
function cacheSet(spotifyId, stationheadTrackId, now = Date.now()) {
  if (!stationheadTrackBySpotifyId.has(spotifyId) && stationheadTrackBySpotifyId.size >= CACHE_LIMIT) {
    const oldest = stationheadTrackBySpotifyId.keys().next().value;
    if (oldest != null) stationheadTrackBySpotifyId.delete(oldest);
  }
  const trackId = safePositiveIntegerOrNull(stationheadTrackId);
  stationheadTrackBySpotifyId.set(spotifyId, {
    trackId,
    expiresAt: now + (trackId == null ? MISS_CACHE_MS : HIT_CACHE_MS)
  });
}
__name(cacheSet, "cacheSet");
function configureStationheadTrackResolver(db) {
  const next = db?.prepare ? db : null;
  if (minuteDb === next) return;
  minuteDb = next;
  stationheadTrackBySpotifyId.clear();
}
__name(configureStationheadTrackResolver, "configureStationheadTrackResolver");
async function attachStationheadTrackIds(tracks) {
  const rows3 = Array.isArray(tracks) ? tracks : [];
  if (!rows3.length || !minuteDb?.prepare) return rows3;
  const now = Date.now();
  const unresolvedIds = [...new Set(rows3.filter((track) => safePositiveIntegerOrNull(track?.stationhead_track_id) == null).map((track) => String(track?.track_id || "").trim()).filter(Boolean))].filter((spotifyId) => !cached(spotifyId, now).found);
  for (const group of chunks(unresolvedIds, QUERY_CHUNK_SIZE)) {
    const placeholders = group.map(() => "?").join(",");
    const result = await minuteDb.prepare(`SELECT
        alias.alias_value AS spotify_id,
        alias.track_id AS stationhead_track_id
      FROM sh_track_aliases alias
      INNER JOIN sh_tracks track ON track.id=alias.track_id
      WHERE alias.alias_type='spotify_id'
        AND alias.alias_value IN (${placeholders})
        AND track.isrc IS NOT NULL
        AND TRIM(track.isrc)<>''`).bind(...group).all();
    const found = /* @__PURE__ */ new Set();
    for (const row of Array.isArray(result?.results) ? result.results : []) {
      const spotifyId = String(row?.spotify_id || "").trim();
      const stationheadTrackId = safePositiveIntegerOrNull(row?.stationhead_track_id);
      if (!spotifyId || stationheadTrackId == null) continue;
      cacheSet(spotifyId, stationheadTrackId, now);
      found.add(spotifyId);
    }
    for (const spotifyId of group) {
      if (!found.has(spotifyId)) cacheSet(spotifyId, null, now);
    }
  }
  return rows3.map((track) => {
    if (safePositiveIntegerOrNull(track?.stationhead_track_id) != null) return track;
    const spotifyId = String(track?.track_id || "").trim();
    const stationheadTrackId = cached(spotifyId, now).trackId;
    return stationheadTrackId == null ? track : { ...track, stationhead_track_id: stationheadTrackId };
  });
}
__name(attachStationheadTrackIds, "attachStationheadTrackIds");

// src/spotify-track-identity.js
var QUERY_CHUNK_SIZE2 = 80;
var WRITE_CHUNK_SIZE = 50;
var IDENTITY_SEEN_REFRESH_MS = 7 * 24 * 60 * 60 * 1e3;
var LEGACY_ALIAS_BOOTSTRAP_KEY = "legacy-alias-bootstrap-v1";
var LEGACY_ALIAS_BOOTSTRAP_WINDOW = 100;
var aliasBootstrapComplete = false;
function normalizedText(value) {
  return String(value ?? "").normalize("NFKC").toLocaleLowerCase("en-US").replace(/\s+/gu, " ").trim();
}
__name(normalizedText, "normalizedText");
function normalizedArtistIds(artistsJson) {
  let artists;
  try {
    artists = JSON.parse(String(artistsJson || "[]"));
  } catch {
    artists = [];
  }
  return [...new Set(
    (Array.isArray(artists) ? artists : []).map((artist) => typeof artist === "string" ? artist : artist?.id).map((id) => String(id || "").trim()).filter(Boolean)
  )].sort();
}
__name(normalizedArtistIds, "normalizedArtistIds");
function rowsOf(result) {
  return Array.isArray(result?.results) ? result.results : [];
}
__name(rowsOf, "rowsOf");
async function batchWrites(db, statements) {
  for (const group of chunks(statements, WRITE_CHUNK_SIZE)) {
    if (group.length) await db.batch(group);
  }
}
__name(batchWrites, "batchWrites");
function spotifySongKey(track) {
  const sourceTrackId = String(track?.track_id || "").trim();
  const name = normalizedText(track?.name);
  const artistIds2 = normalizedArtistIds(track?.artists_json);
  if (!name || !artistIds2.length) {
    return `track:v2:${sourceTrackId}`;
  }
  return `song:v2:${name}${artistIds2.join(",")}`;
}
__name(spotifySongKey, "spotifySongKey");
function spotifyKnownAliasStatement(db, sourceTrackIds) {
  if (!Array.isArray(sourceTrackIds) || !sourceTrackIds.length || sourceTrackIds.length > QUERY_CHUNK_SIZE2) {
    throw new RangeError("Spotify alias lookup requires 1-80 source track IDs");
  }
  const placeholders = sourceTrackIds.map(() => "?").join(",");
  return db.prepare(`SELECT
      source_track_id,song_key,canonical_track_id,last_seen_at
    FROM sh_spotify_track_aliases INDEXED BY idx_sh_spotify_track_aliases_source_cover
    WHERE source_track_id IN (${placeholders})`).bind(...sourceTrackIds);
}
__name(spotifyKnownAliasStatement, "spotifyKnownAliasStatement");
function spotifySongIdentityBatchStatement(db, entries, seenAt) {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > WRITE_CHUNK_SIZE) {
    throw new RangeError("Spotify identity batch must contain 1-50 song keys");
  }
  return db.prepare(`INSERT INTO sh_spotify_song_identities (
      song_key,canonical_track_id,created_at,updated_at
    ) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),?,?
    FROM json_each(?) WHERE 1
    ON CONFLICT(song_key) DO UPDATE SET updated_at=MAX(
      sh_spotify_song_identities.updated_at,excluded.updated_at
    ) WHERE excluded.updated_at>=sh_spotify_song_identities.updated_at+?`).bind(seenAt, seenAt, JSON.stringify(entries), IDENTITY_SEEN_REFRESH_MS);
}
__name(spotifySongIdentityBatchStatement, "spotifySongIdentityBatchStatement");
async function readKnownAliases(db, keyedTracks) {
  const sourceTrackIds = [...new Set(keyedTracks.map(({ track }) => String(track?.track_id || "").trim()).filter(Boolean))];
  const aliasBySourceTrackId = /* @__PURE__ */ new Map();
  for (const group of chunks(sourceTrackIds, QUERY_CHUNK_SIZE2)) {
    const result = await spotifyKnownAliasStatement(db, group).all();
    for (const row of rowsOf(result)) {
      aliasBySourceTrackId.set(String(row.source_track_id), {
        songKey: String(row.song_key || ""),
        canonicalTrackId: String(row.canonical_track_id || ""),
        lastSeenAt: Number(row.last_seen_at || 0)
      });
    }
  }
  return aliasBySourceTrackId;
}
__name(readKnownAliases, "readKnownAliases");
function canonicalizedTrack(track, canonicalTrackId, identityCached) {
  const artistIds2 = normalizedArtistIds(track?.artists_json);
  return {
    ...track,
    source_track_id: String(track.track_id),
    track_id: canonicalTrackId,
    artists_json: artistIds2.length ? JSON.stringify(artistIds2) : String(track?.artists_json || "[]"),
    identity_cached: identityCached
  };
}
__name(canonicalizedTrack, "canonicalizedTrack");
async function resolveCanonicalSpotifyTracks(db, tracks, seenAt) {
  const keyedTracks = (tracks || []).map((track) => ({
    track,
    songKey: spotifySongKey(track)
  }));
  if (!keyedTracks.length) return [];
  const aliasBySourceTrackId = await readKnownAliases(db, keyedTracks);
  const resolved = new Array(keyedTracks.length);
  const pending = [];
  const refreshCutoff = Number(seenAt) - IDENTITY_SEEN_REFRESH_MS;
  for (const [index, entry] of keyedTracks.entries()) {
    const sourceTrackId = String(entry.track?.track_id || "").trim();
    const alias = aliasBySourceTrackId.get(sourceTrackId);
    const stableAlias = alias && alias.songKey === entry.songKey && alias.canonicalTrackId && Number.isFinite(alias.lastSeenAt) && alias.lastSeenAt > refreshCutoff;
    if (stableAlias) {
      resolved[index] = canonicalizedTrack(entry.track, alias.canonicalTrackId, true);
    } else {
      pending.push({ index, ...entry });
    }
  }
  if (!pending.length) return resolved;
  const identifiedTracks = await attachStationheadTrackIds(pending.map(({ track }) => track));
  const pendingKeyedTracks = pending.map((entry, index) => ({
    ...entry,
    track: identifiedTracks[index]
  }));
  const initialCanonicalByKey = /* @__PURE__ */ new Map();
  for (const { track, songKey } of pendingKeyedTracks) {
    if (!initialCanonicalByKey.has(songKey)) {
      initialCanonicalByKey.set(songKey, String(track.track_id));
    }
  }
  const songIdentityStatements = chunks([...initialCanonicalByKey], WRITE_CHUNK_SIZE).map((entries) => spotifySongIdentityBatchStatement(db, entries, seenAt));
  await batchWrites(db, songIdentityStatements);
  const canonicalByKey = /* @__PURE__ */ new Map();
  const songKeys = [...initialCanonicalByKey.keys()];
  for (const group of chunks(songKeys, QUERY_CHUNK_SIZE2)) {
    const placeholders = group.map(() => "?").join(",");
    const result = await db.prepare(`SELECT song_key,canonical_track_id
      FROM sh_spotify_song_identities WHERE song_key IN (${placeholders})`).bind(...group).all();
    for (const row of rowsOf(result)) {
      canonicalByKey.set(String(row.song_key), String(row.canonical_track_id));
    }
  }
  if (canonicalByKey.size !== songKeys.length) {
    throw new Error("Spotify song identity resolution was incomplete");
  }
  await batchWrites(db, pendingKeyedTracks.map(({ track, songKey }) => {
    const sourceTrackId = String(track.track_id);
    const canonicalTrackId = canonicalByKey.get(songKey);
    const stationheadTrackId = safePositiveIntegerOrNull(track?.stationhead_track_id);
    if (stationheadTrackId == null) {
      return db.prepare(`INSERT INTO sh_spotify_track_aliases (
          source_track_id,song_key,canonical_track_id,first_seen_at,last_seen_at
        ) VALUES (?,?,?,?,?)
        ON CONFLICT(source_track_id) DO UPDATE SET
          song_key=excluded.song_key,
          canonical_track_id=excluded.canonical_track_id,
          last_seen_at=MAX(sh_spotify_track_aliases.last_seen_at,excluded.last_seen_at)
        WHERE sh_spotify_track_aliases.song_key<>excluded.song_key
          OR sh_spotify_track_aliases.canonical_track_id<>excluded.canonical_track_id
          OR excluded.last_seen_at>=sh_spotify_track_aliases.last_seen_at+?`).bind(sourceTrackId, songKey, canonicalTrackId, seenAt, seenAt, IDENTITY_SEEN_REFRESH_MS);
    }
    return db.prepare(`INSERT INTO sh_spotify_track_aliases (
        source_track_id,song_key,canonical_track_id,stationhead_track_id,first_seen_at,last_seen_at
      ) VALUES (?,?,?,?,?,?)
      ON CONFLICT(source_track_id) DO UPDATE SET
        song_key=excluded.song_key,
        canonical_track_id=excluded.canonical_track_id,
        stationhead_track_id=excluded.stationhead_track_id,
        last_seen_at=MAX(sh_spotify_track_aliases.last_seen_at,excluded.last_seen_at)
      WHERE sh_spotify_track_aliases.song_key<>excluded.song_key
        OR sh_spotify_track_aliases.canonical_track_id<>excluded.canonical_track_id
        OR sh_spotify_track_aliases.stationhead_track_id IS NOT excluded.stationhead_track_id
        OR excluded.last_seen_at>=sh_spotify_track_aliases.last_seen_at+?`).bind(
      sourceTrackId,
      songKey,
      canonicalTrackId,
      stationheadTrackId,
      seenAt,
      seenAt,
      IDENTITY_SEEN_REFRESH_MS
    );
  }));
  for (const { index, track, songKey } of pendingKeyedTracks) {
    resolved[index] = canonicalizedTrack(track, canonicalByKey.get(songKey), false);
  }
  return resolved;
}
__name(resolveCanonicalSpotifyTracks, "resolveCanonicalSpotifyTracks");
async function bootstrapSpotifyTrackAliases(db, seenAt) {
  if (aliasBootstrapComplete) return 0;
  const state = await db.prepare(`SELECT cursor_track_id,is_complete
    FROM sh_spotify_maintenance_state WHERE maintenance_key=?`).bind(LEGACY_ALIAS_BOOTSTRAP_KEY).first();
  if (!state) throw new Error("Spotify legacy alias bootstrap state is missing");
  if (Number(state.is_complete) === 1) {
    aliasBootstrapComplete = true;
    return 0;
  }
  const cursor = String(state.cursor_track_id || "");
  const result = await db.prepare(`SELECT
      track.track_id,track.name,track.duration_ms,track.artists_json,
      alias.source_track_id AS alias_track_id
    FROM sh_spotify_tracks track
    LEFT JOIN sh_spotify_track_aliases alias ON alias.source_track_id=track.track_id
    WHERE track.track_id>?
    ORDER BY track.track_id
    LIMIT ${LEGACY_ALIAS_BOOTSTRAP_WINDOW}`).bind(cursor).all();
  const window = rowsOf(result);
  const missing = window.filter((row) => !String(row.alias_track_id || "").trim()).map((row) => ({
    track_id: row.track_id,
    name: row.name,
    duration_ms: row.duration_ms,
    artists_json: row.artists_json
  }));
  if (missing.length) await resolveCanonicalSpotifyTracks(db, missing, seenAt);
  const nextCursor = window.length ? String(window.at(-1).track_id || cursor) : cursor;
  const complete = window.length < LEGACY_ALIAS_BOOTSTRAP_WINDOW ? 1 : 0;
  await db.prepare(`UPDATE sh_spotify_maintenance_state SET
      cursor_track_id=CASE WHEN cursor_track_id<? THEN ? ELSE cursor_track_id END,
      is_complete=MAX(is_complete,?),updated_at=MAX(updated_at,?)
    WHERE maintenance_key=?`).bind(nextCursor, nextCursor, complete, seenAt, LEGACY_ALIAS_BOOTSTRAP_KEY).run();
  if (complete) aliasBootstrapComplete = true;
  return missing.length;
}
__name(bootstrapSpotifyTrackAliases, "bootstrapSpotifyTrackAliases");

// src/spotify-playcount-summary.js
function spotifyArtistDailyRefreshStatements(db, snapshotDate, updatedAt = Date.now()) {
  return [
    // Only remove artists that no longer have any tracks for this day.
    // A full date-wide DELETE followed by INSERT rewrites every unchanged row.
    db.prepare(`DELETE FROM sh_spotify_artist_daily
      WHERE snapshot_date=?
        AND artist_key NOT IN (
          SELECT DISTINCT target.artist_key
          FROM sh_spotify_playcount_daily daily
          INNER JOIN sh_spotify_track_targets target ON target.track_id=daily.track_id
          WHERE daily.snapshot_date=?
        )`).bind(snapshotDate, snapshotDate),
    db.prepare(`WITH daily_base AS (
        SELECT
          d.snapshot_date,
          target.artist_key,
          d.track_id,
          d.playcount,
          d.delta
        FROM sh_spotify_playcount_daily d
        INNER JOIN sh_spotify_track_targets target ON target.track_id=d.track_id
        WHERE d.snapshot_date=?
      ),
      release_candidates AS (
        SELECT DISTINCT
          base.track_id AS canonical_track_id,
          release.release_date
        FROM daily_base base
        INNER JOIN sh_spotify_tracks track ON track.track_id=base.track_id
        INNER JOIN sh_spotify_releases release ON release.album_id=track.album_id
        WHERE trim(release.release_date)<>''

        UNION ALL

        SELECT DISTINCT
          base.track_id AS canonical_track_id,
          release.release_date
        FROM daily_base base
        INNER JOIN sh_spotify_track_aliases alias ON alias.canonical_track_id=base.track_id
        INNER JOIN sh_spotify_tracks source_track ON source_track.track_id=alias.source_track_id
        INNER JOIN sh_spotify_releases release ON release.album_id=source_track.album_id
        WHERE trim(release.release_date)<>''
      ),
      canonical_release AS (
        SELECT canonical_track_id,MIN(release_date) AS release_date
        FROM release_candidates
        GROUP BY canonical_track_id
      ),
      totals AS (
        SELECT
          snapshot_date,
          artist_key,
          CASE WHEN COUNT(delta)=0 THEN NULL ELSE SUM(delta) END AS total_delta,
          COUNT(*) AS track_count
        FROM daily_base
        GROUP BY snapshot_date,artist_key
      ),
      ranked_all AS (
        SELECT
          snapshot_date,
          artist_key,
          delta,
          ROW_NUMBER() OVER (
            PARTITION BY snapshot_date,artist_key
            ORDER BY
              CASE WHEN delta IS NULL THEN 1 ELSE 0 END,
              delta DESC,
              playcount DESC,
              track_id ASC
          ) AS delta_rank
        FROM daily_base
      ),
      top10_all AS (
        SELECT
          snapshot_date,
          artist_key,
          CASE WHEN COUNT(delta)=0 THEN NULL ELSE SUM(delta) END AS top10_delta
        FROM ranked_all
        WHERE delta_rank<=10
        GROUP BY snapshot_date,artist_key
      ),
      ranked_year AS (
        SELECT
          base.snapshot_date,
          base.artist_key,
          base.delta,
          ROW_NUMBER() OVER (
            PARTITION BY base.snapshot_date,base.artist_key
            ORDER BY
              CASE WHEN base.delta IS NULL THEN 1 ELSE 0 END,
              base.delta DESC,
              base.playcount DESC,
              base.track_id ASC
          ) AS delta_rank
        FROM daily_base base
        INNER JOIN canonical_release release ON release.canonical_track_id=base.track_id
        WHERE substr(release.release_date,1,4)=substr(base.snapshot_date,1,4)
      ),
      top10_year AS (
        SELECT
          snapshot_date,
          artist_key,
          CASE WHEN COUNT(delta)=0 THEN NULL ELSE SUM(delta) END AS top10_year_delta
        FROM ranked_year
        WHERE delta_rank<=10
        GROUP BY snapshot_date,artist_key
      )
      INSERT INTO sh_spotify_artist_daily (
        snapshot_date,artist_key,total_delta,track_count,updated_at,
        top10_delta,top10_year_delta
      )
      SELECT
        totals.snapshot_date,
        totals.artist_key,
        totals.total_delta,
        totals.track_count,
        ?,
        top10_all.top10_delta,
        top10_year.top10_year_delta
      FROM totals
      LEFT JOIN top10_all
        ON top10_all.snapshot_date=totals.snapshot_date
       AND top10_all.artist_key=totals.artist_key
      LEFT JOIN top10_year
        ON top10_year.snapshot_date=totals.snapshot_date
       AND top10_year.artist_key=totals.artist_key
      WHERE 1
      ON CONFLICT(snapshot_date,artist_key) DO UPDATE SET
        total_delta=excluded.total_delta,
        track_count=excluded.track_count,
        top10_delta=excluded.top10_delta,
        top10_year_delta=excluded.top10_year_delta,
        updated_at=excluded.updated_at
      WHERE sh_spotify_artist_daily.total_delta IS NOT excluded.total_delta
        OR sh_spotify_artist_daily.track_count IS NOT excluded.track_count
        OR sh_spotify_artist_daily.top10_delta IS NOT excluded.top10_delta
        OR sh_spotify_artist_daily.top10_year_delta IS NOT excluded.top10_year_delta`).bind(snapshotDate, updatedAt)
  ];
}
__name(spotifyArtistDailyRefreshStatements, "spotifyArtistDailyRefreshStatements");
function compareRankedRows(left, right) {
  if (left.delta == null !== (right.delta == null)) return left.delta == null ? 1 : -1;
  if (left.delta !== right.delta) return right.delta - left.delta;
  if (left.playcount !== right.playcount) return right.playcount - left.playcount;
  return left.track_id < right.track_id ? -1 : left.track_id > right.track_id ? 1 : 0;
}
__name(compareRankedRows, "compareRankedRows");
function spotifyArtistDailyRanking(adjustedRows, artistKeysByTrack) {
  const ranked = /* @__PURE__ */ new Map();
  for (const row of adjustedRows || []) {
    for (const artistKey of artistKeysByTrack?.get(row.track_id) || []) {
      if (!ranked.has(artistKey)) ranked.set(artistKey, []);
      ranked.get(artistKey).push(row);
    }
  }
  for (const rows3 of ranked.values()) rows3.sort(compareRankedRows);
  return ranked;
}
__name(spotifyArtistDailyRanking, "spotifyArtistDailyRanking");
function top10Delta(rows3) {
  let sum = null;
  for (const row of rows3.slice(0, 10)) {
    if (row.delta != null) sum = (sum ?? 0) + row.delta;
  }
  return sum;
}
__name(top10Delta, "top10Delta");
function spotifyCanonicalReleasePendingTracks(rankedByArtist, canonicalReleaseDateByTrack, fetchedTrackIds, snapshotDate, chunkSize = 60) {
  const snapshotYear = String(snapshotDate).slice(0, 4);
  const pending = /* @__PURE__ */ new Set();
  for (const rows3 of rankedByArtist.values()) {
    let confirmedYear = 0;
    let artistPending = 0;
    for (const row of rows3) {
      if (confirmedYear >= 10) break;
      if (!fetchedTrackIds.has(row.track_id)) {
        if (artistPending >= chunkSize) break;
        pending.add(row.track_id);
        artistPending += 1;
        continue;
      }
      const releaseDate2 = canonicalReleaseDateByTrack.get(row.track_id);
      if (releaseDate2 != null && String(releaseDate2).slice(0, 4) === snapshotYear) confirmedYear += 1;
    }
  }
  return [...pending];
}
__name(spotifyCanonicalReleasePendingTracks, "spotifyCanonicalReleasePendingTracks");
function computeSpotifyArtistDailyRows(adjustedRows, artistKeysByTrack, canonicalReleaseDateByTrack, snapshotDate) {
  const snapshotYear = String(snapshotDate).slice(0, 4);
  const ranked = spotifyArtistDailyRanking(adjustedRows, artistKeysByTrack);
  return [...ranked.entries()].map(([artistKey, rows3]) => {
    let totalDelta = null;
    for (const row of rows3) {
      if (row.delta != null) totalDelta = (totalDelta ?? 0) + row.delta;
    }
    const yearRows = rows3.filter((row) => {
      const releaseDate2 = canonicalReleaseDateByTrack?.get(row.track_id);
      return releaseDate2 != null && String(releaseDate2).slice(0, 4) === snapshotYear;
    });
    return {
      artist_key: artistKey,
      total_delta: totalDelta,
      track_count: rows3.length,
      top10_delta: top10Delta(rows3),
      top10_year_delta: top10Delta(yearRows)
    };
  }).sort((left, right) => left.artist_key < right.artist_key ? -1 : 1);
}
__name(computeSpotifyArtistDailyRows, "computeSpotifyArtistDailyRows");
function spotifyArtistDailyComputedStatements(db, snapshotDate, computedRows, updatedAt = Date.now()) {
  if (!Array.isArray(computedRows) || !computedRows.length) {
    throw new Error("Spotify computed artist daily has no rows");
  }
  const artistKeys = JSON.stringify(computedRows.map((row) => row.artist_key));
  const values = JSON.stringify(computedRows.map((row) => [
    row.artist_key,
    row.total_delta,
    row.track_count,
    row.top10_delta,
    row.top10_year_delta
  ]));
  return [
    db.prepare(`DELETE FROM sh_spotify_artist_daily
      WHERE snapshot_date=?
        AND artist_key NOT IN (SELECT value FROM json_each(?))`).bind(snapshotDate, artistKeys),
    db.prepare(`INSERT INTO sh_spotify_artist_daily (
        snapshot_date,artist_key,total_delta,track_count,updated_at,
        top10_delta,top10_year_delta
      )
      SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),
        json_extract(value,'$[2]'),?,json_extract(value,'$[3]'),json_extract(value,'$[4]')
      FROM json_each(?)
      WHERE 1
      ON CONFLICT(snapshot_date,artist_key) DO UPDATE SET
        total_delta=excluded.total_delta,
        track_count=excluded.track_count,
        top10_delta=excluded.top10_delta,
        top10_year_delta=excluded.top10_year_delta,
        updated_at=excluded.updated_at
      WHERE sh_spotify_artist_daily.total_delta IS NOT excluded.total_delta
        OR sh_spotify_artist_daily.track_count IS NOT excluded.track_count
        OR sh_spotify_artist_daily.top10_delta IS NOT excluded.top10_delta
        OR sh_spotify_artist_daily.top10_year_delta IS NOT excluded.top10_year_delta`).bind(snapshotDate, updatedAt, values)
  ];
}
__name(spotifyArtistDailyComputedStatements, "spotifyArtistDailyComputedStatements");

// src/spotify-playcount-consumer.js
var SPOTIFY_CANDIDATE_CHUNK_SIZE = 40;
function spotifyCandidateBatchStatement(db, message, tracks, collectedAt) {
  if (!Array.isArray(tracks) || tracks.length < 1 || tracks.length > SPOTIFY_CANDIDATE_CHUNK_SIZE) {
    throw new RangeError("Spotify candidate batch must contain 1-40 tracks");
  }
  const values = JSON.stringify(tracks.map((track) => [track.track_id, track.playcount]));
  return db.prepare(`INSERT INTO sh_spotify_playcount_candidates (
      snapshot_date,run_token,track_id,album_id,playcount,collected_at
    ) SELECT ?,?,json_extract(item.value,'$[0]'),?,json_extract(item.value,'$[1]'),?
    FROM json_each(?) AS item
    WHERE EXISTS (
      SELECT 1 FROM sh_spotify_collection_runs
      WHERE snapshot_date=? AND run_token=? AND status IN ('catalog','queued')
    )
    ORDER BY CAST(item.key AS INTEGER)
    ON CONFLICT(snapshot_date,track_id) DO UPDATE SET
      run_token=excluded.run_token,
      album_id=CASE
        WHEN sh_spotify_playcount_candidates.run_token=excluded.run_token
          AND sh_spotify_playcount_candidates.playcount>excluded.playcount
        THEN sh_spotify_playcount_candidates.album_id ELSE excluded.album_id END,
      playcount=CASE
        WHEN sh_spotify_playcount_candidates.run_token=excluded.run_token
        THEN MAX(sh_spotify_playcount_candidates.playcount,excluded.playcount)
        ELSE excluded.playcount END,
      collected_at=CASE
        WHEN sh_spotify_playcount_candidates.run_token=excluded.run_token
          AND sh_spotify_playcount_candidates.playcount>excluded.playcount
        THEN sh_spotify_playcount_candidates.collected_at
        WHEN sh_spotify_playcount_candidates.run_token=excluded.run_token
          AND sh_spotify_playcount_candidates.playcount=excluded.playcount
        THEN MAX(sh_spotify_playcount_candidates.collected_at,excluded.collected_at)
        ELSE excluded.collected_at END
    WHERE (sh_spotify_playcount_candidates.run_token IS NOT excluded.run_token
      OR excluded.playcount>sh_spotify_playcount_candidates.playcount
      OR (excluded.playcount=sh_spotify_playcount_candidates.playcount AND (
        sh_spotify_playcount_candidates.album_id IS NOT excluded.album_id
        OR excluded.collected_at>sh_spotify_playcount_candidates.collected_at
      )))`).bind(
    message.snapshot_date,
    message.run_token,
    message.album_id,
    collectedAt,
    values,
    message.snapshot_date,
    message.run_token
  );
}
__name(spotifyCandidateBatchStatement, "spotifyCandidateBatchStatement");
function spotifyTargetBatchStatement(db, tracks) {
  const pairs = [];
  const seen = /* @__PURE__ */ new Set();
  for (const track of tracks || []) {
    const trackId = String(track?.track_id || "").trim();
    if (!trackId) continue;
    for (const rawKey of track?.target_keys || []) {
      const artistKey = String(rawKey || "").trim();
      if (!artistKey) continue;
      const key = JSON.stringify([trackId, artistKey]);
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push([trackId, artistKey]);
    }
  }
  if (!pairs.length) return null;
  return db.prepare(`INSERT OR IGNORE INTO sh_spotify_track_targets (
      track_id,artist_key
    ) SELECT
      json_extract(item.value,'$[0]'),
      json_extract(item.value,'$[1]')
    FROM json_each(?) AS item`).bind(JSON.stringify(pairs));
}
__name(spotifyTargetBatchStatement, "spotifyTargetBatchStatement");
async function persistCandidateTracks(env, message, tracks, collectedAt) {
  const db = env.OTHER_DB;
  const r2Mode = spotifyR2CandidatesEnabled(env);
  const resolvedTracks = await resolveCanonicalSpotifyTracks(db, tracks, collectedAt);
  const writes = [];
  for (let index = 0; index < resolvedTracks.length; index += SPOTIFY_CANDIDATE_CHUNK_SIZE) {
    const group = resolvedTracks.slice(index, index + SPOTIFY_CANDIDATE_CHUNK_SIZE);
    for (const track of group) {
      if (!track.identity_cached) {
        writes.push(
          db.prepare(`INSERT OR IGNORE INTO sh_spotify_tracks (
              track_id,album_id,name,disc_number,track_number,duration_ms,artists_json,updated_at
            ) VALUES (?,?,?,?,?,?,?,?)`).bind(
            track.track_id,
            message.album_id,
            track.name,
            track.disc_number,
            track.track_number,
            track.duration_ms,
            track.artists_json,
            collectedAt
          )
        );
      }
    }
    if (!r2Mode) writes.push(spotifyCandidateBatchStatement(db, message, group, collectedAt));
    const targetInsert = spotifyTargetBatchStatement(db, group);
    if (targetInsert) writes.push(targetInsert);
  }
  await batchStatements(db, writes);
  if (r2Mode) await saveSpotifyR2AlbumCandidates(env, message, resolvedTracks, collectedAt);
}
__name(persistCandidateTracks, "persistCandidateTracks");
function rawArtistIds(rawArtists) {
  const ids = [];
  for (const entry of rawArtists || []) {
    const artist = entry?.artist || entry;
    const directId = safeText(artist?.id);
    const uri = safeText(artist?.uri);
    const artistId = directId || (uri.startsWith("spotify:artist:") ? uri.slice("spotify:artist:".length) : "");
    if (artistId) ids.push(artistId);
  }
  return ids;
}
__name(rawArtistIds, "rawArtistIds");
function rawTargetTrackCoverage(payload, targets) {
  const targetIds = new Set(
    (targets || []).map((target) => safeText(target?.spotify_artist_id)).filter(Boolean)
  );
  const album = payload?.data?.albumUnion || payload?.data?.album || payload;
  const rawItems = Array.isArray(album?.tracks?.items) ? album.tracks.items : [];
  const albumArtistIds = rawArtistIds(album?.artists?.items || album?.artists);
  let complete = rawItems.length > 0;
  let hasTargetCredit = false;
  let targetTracks = 0;
  let invalidTargetTracks = 0;
  for (const item of rawItems) {
    const rawTrack = item?.track || item;
    let artistIds2 = rawArtistIds(rawTrack?.artists?.items || rawTrack?.artists);
    if (!artistIds2.length) artistIds2 = albumArtistIds;
    if (!artistIds2.length) {
      complete = false;
      continue;
    }
    if (!artistIds2.some((artistId) => targetIds.has(artistId))) continue;
    hasTargetCredit = true;
    targetTracks += 1;
    const directId = safeText(rawTrack?.id);
    const uri = safeText(rawTrack?.uri);
    const trackId = directId || (uri.startsWith("spotify:track:") ? uri.slice("spotify:track:".length) : "");
    const playcount = integer(rawTrack?.playcount);
    if (!trackId || playcount == null || playcount < 0) invalidTargetTracks += 1;
  }
  return { complete, hasTargetCredit, targetTracks, invalidTargetTracks };
}
__name(rawTargetTrackCoverage, "rawTargetTrackCoverage");
async function collectAlbum(env, message, session, dependencies) {
  const payload = await fetchAlbumPlaycountPayload(
    message.album_id,
    env,
    session,
    dependencies.fetch || fetch
  );
  if (!await activeRunMatches(env.OTHER_DB, message)) {
    return { trackCount: 0, stale: true, unrelated: false };
  }
  const tracks = normalizeAlbumTracks(payload, message.targets);
  const coverage = rawTargetTrackCoverage(payload, message.targets);
  if (coverage.invalidTargetTracks > 0 || coverage.targetTracks > tracks.length) {
    throw new Error(
      `Spotify album ${message.album_id} returned ${coverage.invalidTargetTracks || coverage.targetTracks - tracks.length} target tracks without usable playcounts`
    );
  }
  if (!tracks.length) {
    if (coverage.complete && !coverage.hasTargetCredit) {
      return { trackCount: 0, stale: false, unrelated: true };
    }
    throw new Error(`Spotify album ${message.album_id} returned no target playcount tracks`);
  }
  await persistCandidateTracks(env, message, tracks, Date.now());
  return { trackCount: tracks.length, stale: false, unrelated: false };
}
__name(collectAlbum, "collectAlbum");
async function deactivateUnrelatedRelease(db, message) {
  const targetKeys = (message.targets || []).map((target) => safeText(target?.artist_key)).filter(Boolean);
  if (!targetKeys.length) return;
  const placeholders = targetKeys.map(() => "?").join(",");
  await db.prepare(`UPDATE sh_spotify_release_targets
    SET is_active=0
    WHERE album_id=? AND artist_key IN (${placeholders})
      AND EXISTS (
        SELECT 1 FROM sh_spotify_collection_runs
        WHERE snapshot_date=? AND run_token=? AND status IN ('catalog','queued')
      )`).bind(
    message.album_id,
    ...targetKeys,
    message.snapshot_date,
    message.run_token
  ).run();
}
__name(deactivateUnrelatedRelease, "deactivateUnrelatedRelease");
function hasPlaycountAdvance(previousRows, candidateRows2) {
  const previous = new Map((previousRows || []).map((row) => [String(row.track_id), integer(row.playcount)]));
  if (!previous.size) return true;
  for (const row of candidateRows2 || []) {
    const oldValue = previous.get(String(row.track_id));
    const newValue = integer(row.playcount);
    if (oldValue != null && newValue != null && newValue !== oldValue) return true;
  }
  return false;
}
__name(hasPlaycountAdvance, "hasPlaycountAdvance");
function countPlaycountRegressions(previousRows, candidateRows2) {
  const candidates = new Map((candidateRows2 || []).map((row) => [String(row.track_id), integer(row.playcount)]));
  let regressions = 0;
  for (const row of previousRows || []) {
    const oldValue = integer(row.playcount);
    const newValue = candidates.get(String(row.track_id));
    if (oldValue != null && newValue != null && newValue < oldValue) regressions += 1;
  }
  return regressions;
}
__name(countPlaycountRegressions, "countPlaycountRegressions");
async function failRun2(db, message, error) {
  await db.prepare(`UPDATE sh_spotify_collection_runs
    SET status='error',errors=errors+1,updated_at=?,last_error=?
    WHERE snapshot_date=? AND run_token=?`).bind(Date.now(), truncateError(error), message.snapshot_date, message.run_token).run();
}
__name(failRun2, "failRun");
function spotifyPreviousTargetPlaycountsStatement(db, previousDate, targetKeys) {
  const keys = [...new Set((targetKeys || []).map(String).filter(Boolean))];
  if (!keys.length) throw new Error("Spotify previous-day target keys are required");
  const placeholders = keys.map(() => "?").join(",");
  return db.prepare(`WITH targets AS MATERIALIZED (
      SELECT DISTINCT track_id FROM sh_spotify_track_targets
      WHERE artist_key IN (${placeholders})
    ), sources AS MATERIALIZED (
      SELECT target.track_id,alias.source_track_id
      FROM targets AS target
      CROSS JOIN sh_spotify_track_aliases AS alias
      WHERE alias.canonical_track_id=target.track_id
      UNION ALL
      SELECT target.track_id,target.track_id AS source_track_id
      FROM targets AS target
      WHERE NOT EXISTS (
        SELECT 1 FROM sh_spotify_track_aliases AS direct
        WHERE direct.source_track_id=target.track_id
      )
    )
    SELECT source.track_id,MAX(daily.playcount) AS playcount
    FROM sources AS source
    CROSS JOIN sh_spotify_playcount_daily AS daily
    WHERE daily.snapshot_date=? AND daily.track_id=source.source_track_id
    GROUP BY source.track_id
    ORDER BY source.track_id`).bind(...keys, previousDate);
}
__name(spotifyPreviousTargetPlaycountsStatement, "spotifyPreviousTargetPlaycountsStatement");
async function loadComputedFinalize(db, message, candidates, previous) {
  const candidateIds = candidates.map((row) => String(row.track_id));
  if (new Set(candidateIds).size !== candidateIds.length) return null;
  const payload = JSON.stringify(candidates.map((row) => [String(row.track_id), row.album_id ?? null]));
  const artistRows = resultsOf(await db.prepare(`WITH cand AS (
      SELECT json_extract(value,'$[0]') AS track_id,json_extract(value,'$[1]') AS album_id
      FROM json_each(?)
    )
    SELECT cand.track_id,target.artist_key,rel.release_date AS album_release_date,
      EXISTS (
        SELECT 1 FROM sh_spotify_track_aliases alias
        WHERE alias.source_track_id=cand.track_id
          AND alias.source_track_id<>alias.canonical_track_id
      ) AS alias_source
    FROM cand
    LEFT JOIN sh_spotify_track_targets target ON target.track_id=cand.track_id
    LEFT JOIN sh_spotify_releases rel ON rel.album_id=cand.album_id`).bind(payload).all());
  const artistKeysByTrack = /* @__PURE__ */ new Map();
  const releaseDateByAlbum = /* @__PURE__ */ new Map();
  const albumByTrack = new Map(candidates.map((row) => [String(row.track_id), row.album_id ?? null]));
  for (const row of artistRows) {
    if (!row.artist_key || Number(row.alias_source || 0)) return null;
    const trackId = String(row.track_id);
    if (!artistKeysByTrack.has(trackId)) artistKeysByTrack.set(trackId, []);
    artistKeysByTrack.get(trackId).push(String(row.artist_key));
    const albumId = albumByTrack.get(trackId);
    if (albumId != null && !releaseDateByAlbum.has(String(albumId))) {
      releaseDateByAlbum.set(String(albumId), row.album_release_date ?? null);
    }
  }
  if (artistKeysByTrack.size !== candidates.length) return null;
  const extras = await db.prepare(`SELECT COUNT(*) AS extra_count
    FROM sh_spotify_playcount_daily
    WHERE snapshot_date=?
      AND track_id NOT IN (SELECT value FROM json_each(?))`).bind(message.snapshot_date, JSON.stringify(candidateIds)).first();
  if (Number(extras?.extra_count || 0) > 0) return null;
  const adjusted = adjustSpotifyCandidateRows(
    candidates,
    previous,
    releaseDateByAlbum,
    message.snapshot_date
  );
  const ranked = spotifyArtistDailyRanking(adjusted, artistKeysByTrack);
  const canonicalReleaseDateByTrack = /* @__PURE__ */ new Map();
  const fetchedTrackIds = /* @__PURE__ */ new Set();
  for (; ; ) {
    const pending = spotifyCanonicalReleasePendingTracks(
      ranked,
      canonicalReleaseDateByTrack,
      fetchedTrackIds,
      message.snapshot_date
    );
    if (!pending.length) break;
    const releaseRows = resultsOf(await db.prepare(`WITH cand AS (
        SELECT value AS track_id FROM json_each(?)
      ), rel AS (
        SELECT cand.track_id,release.release_date FROM cand
        INNER JOIN sh_spotify_tracks track ON track.track_id=cand.track_id
        INNER JOIN sh_spotify_releases release ON release.album_id=track.album_id
        WHERE trim(release.release_date)<>''
        UNION ALL
        SELECT cand.track_id,release.release_date FROM cand
        INNER JOIN sh_spotify_track_aliases alias ON alias.canonical_track_id=cand.track_id
        INNER JOIN sh_spotify_tracks source_track ON source_track.track_id=alias.source_track_id
        INNER JOIN sh_spotify_releases release ON release.album_id=source_track.album_id
        WHERE trim(release.release_date)<>''
      )
      SELECT track_id,MIN(release_date) AS release_date FROM rel GROUP BY track_id`).bind(JSON.stringify(pending)).all());
    for (const trackId of pending) fetchedTrackIds.add(trackId);
    for (const row of releaseRows) {
      canonicalReleaseDateByTrack.set(String(row.track_id), row.release_date ?? null);
    }
  }
  const computed = computeSpotifyArtistDailyRows(
    adjusted,
    artistKeysByTrack,
    canonicalReleaseDateByTrack,
    message.snapshot_date
  );
  return computed.length ? { adjusted, computed } : null;
}
__name(loadComputedFinalize, "loadComputedFinalize");
async function finalizeAttempt(env, message) {
  const db = env.OTHER_DB;
  const r2Mode = spotifyR2CandidatesEnabled(env);
  const run = await readRun(db, message.snapshot_date);
  if (!run || run.run_token !== message.run_token || run.status === "complete") return { staleMessage: true };
  if (run.status === "finalizing") return { finalizing: true };
  if (!["catalog", "queued"].includes(String(run.status))) return { staleMessage: true };
  if (Number(run.albums_completed || 0) < Number(run.albums_queued || 0)) return { pending: true };
  const claimTime = Date.now();
  const claim = await db.prepare(`UPDATE sh_spotify_collection_runs
    SET status='finalizing',updated_at=?
    WHERE snapshot_date=? AND run_token=? AND status IN ('catalog','queued')
      AND albums_completed>=albums_queued`).bind(claimTime, message.snapshot_date, message.run_token).run();
  if (Number(claim?.meta?.changes || 0) !== 1) return { finalizing: true };
  let candidates;
  try {
    if (r2Mode) {
      const albumResult = await db.prepare(`SELECT album_id,track_count
        FROM sh_spotify_collection_album_runs
        WHERE snapshot_date=? AND run_token=? AND status='complete'
        ORDER BY album_id`).bind(message.snapshot_date, message.run_token).all();
      candidates = await loadSpotifyR2RunCandidates(env, message, resultsOf(albumResult));
    } else {
      const candidateResult = await db.prepare(`SELECT track_id,album_id,playcount,collected_at
        FROM sh_spotify_playcount_candidates WHERE snapshot_date=? AND run_token=? ORDER BY track_id`).bind(message.snapshot_date, message.run_token).all();
      candidates = resultsOf(candidateResult);
    }
  } catch (error) {
    await failRun2(db, message, error);
    return { error: true, reason: "candidate-store-unavailable" };
  }
  if (!candidates.length) {
    await failRun2(db, message, new Error("Spotify attempt collected no tracks"));
    return { error: true };
  }
  const cleanupCandidates = /* @__PURE__ */ __name(async () => {
    if (!r2Mode) return;
    await cleanupSpotifyR2RunCandidates(env, message).catch((error) => {
      logEvent("spotify_candidate_r2_cleanup_failed", {
        snapshot_date: message.snapshot_date,
        error: truncateError(error, 200)
      });
    });
  }, "cleanupCandidates");
  const previousDate = previousDateKey(message.snapshot_date);
  const targetKeys = SPOTIFY_TARGET_ARTISTS.map((artist) => artist.artist_key);
  const previous = resultsOf(await spotifyPreviousTargetPlaycountsStatement(
    db,
    previousDate,
    targetKeys
  ).all());
  if (previous.length) {
    const candidateIds = new Set(candidates.map((row) => String(row.track_id)));
    const missing = previous.filter((row) => !candidateIds.has(String(row.track_id)));
    if (missing.length) {
      const now2 = Date.now();
      const detail = `candidate snapshot is missing ${missing.length} tracks from ${previousDate}`;
      await db.prepare(`UPDATE sh_spotify_collection_runs
        SET status='incomplete',updated_at=?,completed_at=?,last_error=?
        WHERE snapshot_date=? AND run_token=?`).bind(now2, now2, detail, message.snapshot_date, message.run_token).run();
      await cleanupCandidates();
      return { incomplete: true, missing: missing.length };
    }
    const regressions = countPlaycountRegressions(previous, candidates);
    if (regressions) {
      logEvent("spotify_playcount_adjustment", {
        snapshot_date: message.snapshot_date,
        previous_date: previousDate,
        decreased_tracks: regressions
      });
    }
    if (!hasPlaycountAdvance(previous, candidates)) {
      const now2 = Date.now();
      await db.prepare(`UPDATE sh_spotify_collection_runs
        SET status='stale',updated_at=?,completed_at=?,
            last_error='Spotify playcounts have not changed from the previous day'
        WHERE snapshot_date=? AND run_token=?`).bind(now2, now2, message.snapshot_date, message.run_token).run();
      await cleanupCandidates();
      return { stale: true };
    }
  }
  const now = Date.now();
  const computedFinalize = await loadComputedFinalize(db, message, candidates, previous).catch((error) => {
    logEvent("spotify_finalize_computed_fallback", {
      snapshot_date: message.snapshot_date,
      error: truncateError(error, 200)
    });
    return null;
  });
  await db.batch([
    ...computedFinalize ? [spotifyDailyAdjustedStatement(db, message.snapshot_date, computedFinalize.adjusted)] : [r2Mode ? spotifyDailyFinalizeR2Statement(db, message, previousDate, candidates) : spotifyDailyFinalizeStatement(db, message, previousDate)],
    spotifyDailyAliasCleanupStatement(db, message.snapshot_date),
    ...computedFinalize ? spotifyArtistDailyComputedStatements(db, message.snapshot_date, computedFinalize.computed, now) : spotifyArtistDailyRefreshStatements(db, message.snapshot_date, now),
    // The canonical daily table is the sole latest-value source. The former
    // sh_spotify_playcount_current copy had no production readers and doubled
    // the per-track writes at every completed snapshot.
    db.prepare(`UPDATE sh_spotify_collection_runs
      SET status='complete',tracks_collected=?,errors=0,completed_at=?,updated_at=?,last_error=NULL
      WHERE snapshot_date=? AND run_token=? AND status='finalizing'`).bind(candidates.length, now, now, message.snapshot_date, message.run_token),
    ...r2Mode ? [] : [db.prepare(`DELETE FROM sh_spotify_playcount_candidates
      WHERE snapshot_date=? AND run_token=?`).bind(message.snapshot_date, message.run_token)],
    db.prepare(`DELETE FROM sh_spotify_collection_album_runs
      WHERE snapshot_date=? AND run_token=?`).bind(message.snapshot_date, message.run_token)
  ]);
  await cleanupCandidates();
  logEvent("spotify_playcount_complete", { snapshot_date: message.snapshot_date, tracks: candidates.length });
  return { complete: true, tracks: candidates.length };
}
__name(finalizeAttempt, "finalizeAttempt");
async function updateAlbumProgressBatch(db, entries, now = Date.now()) {
  if (!entries?.length) return;
  const { snapshot_date: snapshotDate, run_token: runToken } = entries[0].message;
  const folded = /* @__PURE__ */ new Map();
  let lastErrorDetail = null;
  let hasErrorOutcome = false;
  for (const { message, outcome } of entries) {
    if (message.snapshot_date !== snapshotDate || message.run_token !== runToken) {
      throw new Error("Spotify album progress batch must share one run");
    }
    let album = folded.get(message.album_id);
    if (!album) {
      album = { album_id: message.album_id, attempts: 0, hasComplete: false, trackCount: 0, errorDetail: null };
      folded.set(message.album_id, album);
    }
    album.attempts += 1;
    if (outcome?.status === "complete") {
      album.hasComplete = true;
      album.trackCount = Math.max(0, integer(outcome.trackCount) ?? 0);
      album.errorDetail = null;
    } else if (outcome?.status === "error") {
      album.errorDetail = truncateError(outcome.error);
      lastErrorDetail = album.errorDetail;
      hasErrorOutcome = true;
    } else {
      throw new Error("Spotify album outcome must be complete or error");
    }
  }
  const albums = [...folded.values()];
  const counterValues = JSON.stringify(albums.map((album) => [album.album_id, album.hasComplete ? 1 : 0]));
  const receiptValues = JSON.stringify(albums.map((album) => [
    album.album_id,
    album.attempts,
    album.hasComplete ? 1 : 0,
    album.trackCount,
    album.hasComplete ? null : album.errorDetail
  ]));
  await db.batch([
    db.prepare(`WITH outcomes AS (
        SELECT json_extract(value,'$[0]') AS album_id,json_extract(value,'$[1]') AS has_complete
        FROM json_each(?)
      )
      UPDATE sh_spotify_collection_runs SET
        albums_completed=albums_completed+(
          SELECT COUNT(*) FROM outcomes
          WHERE outcomes.has_complete=1 AND NOT EXISTS (
            SELECT 1 FROM sh_spotify_collection_album_runs prior
            WHERE prior.snapshot_date=? AND prior.album_id=outcomes.album_id
              AND prior.run_token=? AND prior.status='complete'
          )
        ),
        errors=MAX(0,errors+(
          SELECT COALESCE(SUM(CASE
            WHEN prior.status='complete' THEN 0
            WHEN outcomes.has_complete=1 THEN CASE WHEN prior.status='error' THEN -1 ELSE 0 END
            WHEN prior.status='error' THEN 0
            ELSE 1 END),0)
          FROM outcomes
          LEFT JOIN sh_spotify_collection_album_runs prior
            ON prior.snapshot_date=? AND prior.album_id=outcomes.album_id AND prior.run_token=?
        )),
        updated_at=?,
        last_error=CASE WHEN ? THEN ? ELSE last_error END
      WHERE snapshot_date=? AND run_token=? AND status IN ('catalog','queued')`).bind(
      counterValues,
      snapshotDate,
      runToken,
      snapshotDate,
      runToken,
      now,
      hasErrorOutcome ? 1 : 0,
      lastErrorDetail,
      snapshotDate,
      runToken
    ),
    db.prepare(`INSERT INTO sh_spotify_collection_album_runs (
        snapshot_date,run_token,album_id,status,track_count,attempts,last_error,updated_at
      ) SELECT ?,?,json_extract(value,'$[0]'),
        CASE WHEN json_extract(value,'$[2]')=1 THEN 'complete' ELSE 'error' END,
        json_extract(value,'$[3]'),json_extract(value,'$[1]'),json_extract(value,'$[4]'),?
      FROM json_each(?)
      WHERE EXISTS (
        SELECT 1 FROM sh_spotify_collection_runs
        WHERE snapshot_date=? AND run_token=? AND status IN ('catalog','queued')
      )
      ON CONFLICT(snapshot_date,album_id) DO UPDATE SET
        run_token=excluded.run_token,
        status=CASE
          WHEN sh_spotify_collection_album_runs.run_token=excluded.run_token
            AND sh_spotify_collection_album_runs.status='complete'
          THEN 'complete' ELSE excluded.status END,
        track_count=CASE WHEN excluded.status='complete'
          THEN excluded.track_count ELSE sh_spotify_collection_album_runs.track_count END,
        attempts=sh_spotify_collection_album_runs.attempts+excluded.attempts,
        last_error=CASE
          WHEN excluded.status='complete'
            OR (sh_spotify_collection_album_runs.run_token=excluded.run_token
              AND sh_spotify_collection_album_runs.status='complete')
          THEN NULL ELSE excluded.last_error END,
        updated_at=excluded.updated_at`).bind(snapshotDate, runToken, now, receiptValues, snapshotDate, runToken)
  ]);
}
__name(updateAlbumProgressBatch, "updateAlbumProgressBatch");
async function updateAlbumProgress(db, message, outcome, now = Date.now()) {
  await updateAlbumProgressBatch(db, [{ message, outcome }], now);
}
__name(updateAlbumProgress, "updateAlbumProgress");
function validAlbumMessage(body) {
  if (body?.message_type !== "spotify-playcount-album" || ![2, 3].includes(Number(body?.message_version))) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body?.snapshot_date || ""))) return false;
  if (!safeText(body?.run_token) || !safeText(body?.album_id)) return false;
  return Array.isArray(body?.targets) && body.targets.some(
    (target) => safeText(target?.artist_key) && safeText(target?.spotify_artist_id)
  );
}
__name(validAlbumMessage, "validAlbumMessage");
async function processSpotifyPlaycountBatch(batch, env, dependencies = {}) {
  if (!enabledUnlessDisabled(env?.SPOTIFY_PLAYCOUNT_ENABLED, true)) {
    for (const message of batch?.messages || []) message.ack?.();
    return { skipped: true, reason: "disabled" };
  }
  const db = env?.OTHER_DB;
  if (!db?.prepare || !db?.batch) throw new Error("OTHER_DB binding is required");
  const active = [];
  let ignored = 0;
  const activeRunCache = /* @__PURE__ */ new Map();
  for (const entry of batch?.messages || []) {
    const message = entry?.body;
    if (!validAlbumMessage(message)) {
      entry.ack?.();
      ignored += 1;
      continue;
    }
    const cacheKey = `${message.snapshot_date}\0${message.run_token}`;
    if (!activeRunCache.has(cacheKey)) {
      activeRunCache.set(cacheKey, await activeRunMatches(db, message));
    }
    if (!activeRunCache.get(cacheKey)) {
      entry.ack?.();
      ignored += 1;
    } else {
      active.push(entry);
    }
  }
  if (!active.length) return { processed: 0, failed: 0, ignored };
  await bootstrapSpotifyTrackAliases(db, Date.now());
  let session;
  try {
    session = dependencies.session || await fetchAnonymousSession(env, dependencies.fetch || fetch);
  } catch (error) {
    for (const entry of active) entry.retry?.();
    logEvent("spotify_playcount_collection_error", { stage: "session", error: truncateError(error, 500) });
    if (!active.every((entry) => typeof entry.retry === "function")) throw error;
    return { processed: 0, failed: active.length, ignored };
  }
  let processed = 0;
  let failed = 0;
  let pending = [];
  let pendingKey = null;
  let fatalError = null;
  const flushPending = /* @__PURE__ */ __name(async () => {
    if (!pending.length) return;
    const group = pending;
    pending = [];
    pendingKey = null;
    try {
      await updateAlbumProgressBatch(db, group);
    } catch (error) {
      logEvent("spotify_playcount_collection_error", {
        stage: "progress",
        snapshot_date: group[0].message.snapshot_date,
        error: truncateError(error, 500)
      });
      for (const item of group) {
        failed += 1;
        if (typeof item.entry.retry === "function") item.entry.retry({ delaySeconds: 300 });
        else fatalError ??= error;
      }
      return;
    }
    let lastComplete = null;
    for (const item of group) {
      if (item.outcome.status === "complete") {
        if (lastComplete) {
          lastComplete.entry.ack?.();
          processed += 1;
        }
        lastComplete = item;
      } else {
        failed += 1;
        if (typeof item.entry.retry === "function") item.entry.retry({ delaySeconds: 300 });
        else fatalError ??= item.outcome.error;
      }
    }
    if (!lastComplete) return;
    try {
      await finalizeAttempt(env, lastComplete.message);
      lastComplete.entry.ack?.();
      processed += 1;
    } catch (error) {
      failed += 1;
      await updateAlbumProgress(db, lastComplete.message, { status: "error", error }).catch(() => {
      });
      logEvent("spotify_playcount_collection_error", {
        stage: "album",
        snapshot_date: lastComplete.message.snapshot_date,
        album_id: lastComplete.message.album_id,
        error: truncateError(error, 500)
      });
      if (typeof lastComplete.entry.retry === "function") {
        lastComplete.entry.retry({ delaySeconds: 300 });
      } else {
        fatalError ??= error;
      }
    }
  }, "flushPending");
  for (const entry of active) {
    const message = entry.body;
    const groupKey = `${message.snapshot_date}\0${message.run_token}`;
    if (pending.length && groupKey !== pendingKey) await flushPending();
    try {
      const result = await collectAlbum(env, message, session, dependencies);
      if (result.stale) {
        entry.ack?.();
        ignored += 1;
        continue;
      }
      if (result.unrelated) await deactivateUnrelatedRelease(db, message);
      pending.push({ entry, message, outcome: { status: "complete", trackCount: result.trackCount } });
      pendingKey = groupKey;
    } catch (error) {
      logEvent("spotify_playcount_collection_error", {
        stage: "album",
        snapshot_date: message.snapshot_date,
        album_id: message.album_id,
        error: truncateError(error, 500)
      });
      pending.push({ entry, message, outcome: { status: "error", error } });
      pendingKey = groupKey;
    }
  }
  await flushPending();
  if (fatalError) throw fatalError;
  logEvent("spotify_playcount_queue_batch", { processed, failed, ignored });
  return { processed, failed, ignored };
}
__name(processSpotifyPlaycountBatch, "processSpotifyPlaycountBatch");

// src/spotify-playcount-catalog-consumer.js
function validCatalogMessage(body) {
  if (body?.message_type !== "spotify-playcount-catalog" || Number(body?.message_version) !== 1) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body?.snapshot_date || ""))) return false;
  if (!safeText(body?.run_token)) return false;
  const index = integer(body?.catalog_index);
  const total = integer(body?.catalog_total);
  if (index == null || index < 0 || total == null || total <= 0 || index >= total) return false;
  return safeText(body?.artist?.artist_key) && safeText(body?.artist?.spotify_artist_id);
}
__name(validCatalogMessage, "validCatalogMessage");
async function readCatalogRun(db, snapshotDate) {
  return db.prepare(`SELECT run_token,status,catalog_total,catalog_completed
    FROM sh_spotify_collection_runs WHERE snapshot_date=?`).bind(snapshotDate).first();
}
__name(readCatalogRun, "readCatalogRun");
async function recordCatalogError(db, message, error, fatal = false) {
  const statusSql = fatal ? ",status='error'" : "";
  await db.prepare(`UPDATE sh_spotify_collection_runs
    SET errors=errors+1,updated_at=?,last_error=?${statusSql}
    WHERE snapshot_date=? AND run_token=?`).bind(Date.now(), truncateError(error), message.snapshot_date, message.run_token).run();
}
__name(recordCatalogError, "recordCatalogError");
async function advanceCatalog(db, message) {
  const result = await db.prepare(`UPDATE sh_spotify_collection_runs
    SET catalog_completed=catalog_completed+1,updated_at=?,last_error=NULL
    WHERE snapshot_date=? AND run_token=? AND status='catalog'
      AND catalog_total=? AND catalog_completed=?`).bind(
    Date.now(),
    message.snapshot_date,
    message.run_token,
    message.catalog_total,
    message.catalog_index
  ).run();
  return Number(result?.meta?.changes || 0) === 1;
}
__name(advanceCatalog, "advanceCatalog");
async function processCatalogMessage(entry, env, dependencies, session) {
  const message = entry.body;
  const db = env.OTHER_DB;
  const run = await readCatalogRun(db, message.snapshot_date);
  if (!run || run.run_token !== message.run_token || run.status !== "catalog") {
    entry.ack?.();
    return { ignored: true };
  }
  const cursor = integer(run.catalog_completed) ?? 0;
  if (cursor > message.catalog_index) {
    entry.ack?.();
    return { ignored: true };
  }
  if (cursor < message.catalog_index || Number(run.catalog_total) !== Number(message.catalog_total)) {
    const error = new Error(`Spotify catalog queue cursor mismatch: expected ${cursor}/${run.catalog_total}, got ${message.catalog_index}/${message.catalog_total}`);
    await recordCatalogError(db, message, error, true);
    throw error;
  }
  const artist = {
    artist_key: safeText(message.artist.artist_key),
    spotify_artist_id: safeText(message.artist.spotify_artist_id),
    artist_name: safeText(message.artist.artist_name, message.artist.artist_key)
  };
  const releases = await discoverArtistReleases(
    artist,
    env,
    session,
    dependencies.fetch || fetch
  );
  const releasesChanged = await refreshArtistCatalog(db, artist, releases, Date.now());
  const advanced = await advanceCatalog(db, message);
  if (!advanced) {
    entry.ack?.();
    return { ignored: true };
  }
  const nextIndex = message.catalog_index + 1;
  try {
    const collectionArtists = await readCollectionArtists(db);
    if (collectionArtists.length !== message.catalog_total) {
      throw new Error(`Spotify collection roster changed during catalog run: ${collectionArtists.length} != ${message.catalog_total}`);
    }
    if (nextIndex < message.catalog_total) {
      await sendCatalogMessage(env, catalogQueueMessage(
        message.snapshot_date,
        message.run_token,
        collectionArtists[nextIndex],
        nextIndex,
        message.catalog_total
      ));
    } else {
      await queueActiveReleases(env, message.snapshot_date, message.run_token, collectionArtists);
    }
  } catch (error) {
    await recordCatalogError(db, message, error, true).catch(() => {
    });
    throw error;
  }
  entry.ack?.();
  logEvent("spotify_playcount_catalog_artist", {
    snapshot_date: message.snapshot_date,
    artist_key: artist.artist_key,
    catalog_index: message.catalog_index,
    catalog_total: message.catalog_total,
    releases_seen: releases.length,
    releases_changed: releasesChanged
  });
  return { processed: true };
}
__name(processCatalogMessage, "processCatalogMessage");
async function processSpotifyCatalogBatch(batch, env, dependencies = {}) {
  if (!enabledUnlessDisabled(env?.SPOTIFY_PLAYCOUNT_ENABLED, true)) {
    for (const message of batch?.messages || []) message.ack?.();
    return { skipped: true, reason: "disabled" };
  }
  const db = env?.OTHER_DB;
  if (!db?.prepare || !db?.batch) throw new Error("OTHER_DB binding is required");
  const valid = [];
  let ignored = 0;
  for (const entry of batch?.messages || []) {
    if (!validCatalogMessage(entry?.body)) {
      entry.ack?.();
      ignored += 1;
    } else {
      valid.push(entry);
    }
  }
  if (!valid.length) return { processed: 0, failed: 0, ignored };
  let session;
  try {
    session = dependencies.session || await fetchAnonymousSession(env, dependencies.fetch || fetch);
  } catch (error) {
    for (const entry of valid) entry.retry?.();
    logEvent("spotify_playcount_collection_error", { stage: "catalog-session", error: truncateError(error, 500) });
    if (!valid.every((entry) => typeof entry.retry === "function")) throw error;
    return { processed: 0, failed: valid.length, ignored };
  }
  let processed = 0;
  let failed = 0;
  for (const entry of valid) {
    try {
      const result = await processCatalogMessage(entry, env, dependencies, session);
      if (result.ignored) ignored += 1;
      else processed += 1;
    } catch (error) {
      failed += 1;
      const run = await readRun(db, entry.body.snapshot_date).catch(() => null);
      if (run?.status === "catalog") {
        await recordCatalogError(db, entry.body, error, false).catch(() => {
        });
      }
      logEvent("spotify_playcount_collection_error", {
        stage: "catalog",
        snapshot_date: entry.body.snapshot_date,
        artist_key: entry.body.artist?.artist_key,
        error: truncateError(error, 500)
      });
      if (typeof entry.retry === "function") entry.retry({ delaySeconds: 300 });
      else throw error;
    }
  }
  logEvent("spotify_playcount_catalog_batch", { processed, failed, ignored });
  return { processed, failed, ignored };
}
__name(processSpotifyCatalogBatch, "processSpotifyCatalogBatch");

// ../packages/sh-shared/spotify-read-model.mjs
var SAKURAZAKA = Object.freeze({ key: "sakurazaka46", name: "\u6AFB\u574246" });
var NOGIZAKA = Object.freeze({ key: "nogizaka46", name: "\u4E43\u6728\u574246" });
var HINATAZAKA = Object.freeze({ key: "hinatazaka46", name: "\u65E5\u5411\u574246" });
var SPOTIFY_DETAIL_ARTISTS = Object.freeze([SAKURAZAKA, NOGIZAKA, HINATAZAKA]);
var SPOTIFY_DEFAULT_ARTIST_KEY = SAKURAZAKA.key;
var SPOTIFY_TREND_START_DATE = "2026-09-28";
var SPOTIFY_READ_MODEL_WINDOW_DAYS = 120;
function spotifyReadModelWindowStart(now = Date.now()) {
  const at = Number(now);
  const base = Number.isFinite(at) && at > 0 ? at : Date.now();
  const rolling = new Date(base - (SPOTIFY_READ_MODEL_WINDOW_DAYS - 1) * 864e5).toISOString().slice(0, 10);
  return rolling > SPOTIFY_TREND_START_DATE ? rolling : SPOTIFY_TREND_START_DATE;
}
__name(spotifyReadModelWindowStart, "spotifyReadModelWindowStart");
function windowStartDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) ? String(value) : SPOTIFY_TREND_START_DATE;
}
__name(windowStartDate, "windowStartDate");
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
__name(spotifyLatestDetailSql, "spotifyLatestDetailSql");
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
__name(spotifyTrendSql, "spotifyTrendSql");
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
__name(spotifyArtistChartSql, "spotifyArtistChartSql");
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
__name(spotifyMonthlyListenersSql, "spotifyMonthlyListenersSql");
function integer2(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}
__name(integer2, "integer");
function normalizedTrackName(value) {
  return String(value || "").normalize("NFKC").toLocaleLowerCase("ja-JP").replace(/\s+/gu, " ").trim();
}
__name(normalizedTrackName, "normalizedTrackName");
function dedupeTrackRows(rows3 = []) {
  const unique = /* @__PURE__ */ new Map();
  for (const row of rows3) {
    const canonicalId = integer2(row?.track_id);
    const key = canonicalId != null ? `track:${canonicalId}` : normalizedTrackName(row?.name) || `spotify:${String(row?.spotify_track_id || "")}`;
    const current = unique.get(key);
    if (!current) {
      unique.set(key, { ...row });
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
  return [...unique.values()];
}
__name(dedupeTrackRows, "dedupeTrackRows");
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
__name(compareTrackRows, "compareTrackRows");
function spotifyPayload(artist, rows3 = []) {
  const uniqueRows = dedupeTrackRows(rows3).map((row) => {
    const playcount = Math.max(0, integer2(row.playcount) ?? 0);
    const delta = integer2(row.delta);
    if (playcount === 0 && delta != null && delta < 0) {
      return { ...row, playcount: playcount - delta, delta: 0, is_carried_forward: 1 };
    }
    return { ...row, playcount, delta };
  }).sort(compareTrackRows);
  const tracks = uniqueRows.map((row, index) => ({
    rank: index + 1,
    track_id: integer2(row.track_id),
    spotify_track_id: String(row.spotify_track_id || ""),
    name: String(row.name || "").trim() || "\u66F2\u540D\u4E0D\u660E",
    playcount: Math.max(0, integer2(row.playcount) ?? 0),
    delta: integer2(row.delta),
    is_carried_forward: Number(row.is_carried_forward) === 1,
    collected_at: integer2(row.collected_at)
  }));
  const snapshotDate = uniqueRows.length ? String(uniqueRows[0].snapshot_date || "") : null;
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
__name(spotifyPayload, "spotifyPayload");
function spotifyTrend(rows3 = []) {
  const trend = {};
  for (const row of rows3) {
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
__name(spotifyTrend, "spotifyTrend");
function spotifyArtistChart(rows3 = []) {
  const days = /* @__PURE__ */ new Map();
  let latestChartDate = null;
  let latestObservedAt = null;
  for (const row of rows3) {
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
__name(spotifyArtistChart, "spotifyArtistChart");
function patchTrendTotals(trend, groups) {
  for (const artist of SPOTIFY_DETAIL_ARTISTS) {
    const payload = groups[artist.key];
    const latestTrendPoint = (trend[artist.key] || []).find((point) => point.snapshot_date === payload?.snapshot_date);
    if (latestTrendPoint && payload?.total_delta != null) latestTrendPoint.total_delta = payload.total_delta;
  }
}
__name(patchTrendTotals, "patchTrendTotals");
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
__name(spotifyReadModelAll, "spotifyReadModelAll");

// src/spotify-read-model-detail.js
var DEFAULT_ARTIST_KEYS = Object.freeze(SPOTIFY_DETAIL_ARTISTS.map((artist) => artist.key));
var ALLOWED_ARTIST_KEYS = new Set(DEFAULT_ARTIST_KEYS);
function rows(result) {
  return Array.isArray(result?.results) ? result.results : [];
}
__name(rows, "rows");
function normalizedArtistKeys(values) {
  const source = Array.isArray(values) && values.length ? values : DEFAULT_ARTIST_KEYS;
  return [...new Set(source.map((value) => String(value || "").trim().toLowerCase()).filter((value) => ALLOWED_ARTIST_KEYS.has(value)))];
}
__name(normalizedArtistKeys, "normalizedArtistKeys");
function spotifyLatestSnapshotDatesSql(artistCount = DEFAULT_ARTIST_KEYS.length) {
  const count = Math.max(1, Math.trunc(Number(artistCount) || DEFAULT_ARTIST_KEYS.length));
  return `WITH requested(artist_key) AS (
      VALUES ${Array.from({ length: count }, () => "(?)").join(",")}
    )
    SELECT requested.artist_key,(
      SELECT daily.snapshot_date FROM sh_spotify_artist_daily AS daily
      WHERE daily.artist_key=requested.artist_key
      ORDER BY daily.snapshot_date DESC LIMIT 1
    ) AS snapshot_date
    FROM requested`;
}
__name(spotifyLatestSnapshotDatesSql, "spotifyLatestSnapshotDatesSql");
async function all(db, sql, bindings = []) {
  const statement = db.prepare(sql);
  const prepared = bindings.length && typeof statement?.bind === "function" ? statement.bind(...bindings) : statement;
  if (typeof prepared?.all !== "function") return { results: [] };
  return prepared.all();
}
__name(all, "all");
async function loadSpotifyLatestDetailRows(db, artistKeys = DEFAULT_ARTIST_KEYS) {
  if (!db?.prepare) return [];
  const keys = normalizedArtistKeys(artistKeys);
  if (!keys.length) return [];
  const latestResult = await all(db, spotifyLatestSnapshotDatesSql(keys.length), keys);
  const latestByArtist = new Map(rows(latestResult).map((row) => [
    String(row?.artist_key || "").trim().toLowerCase(),
    String(row?.snapshot_date || "").trim()
  ]).filter(([artistKey, snapshotDate]) => ALLOWED_ARTIST_KEYS.has(artistKey) && /^\d{4}-\d{2}-\d{2}$/.test(snapshotDate)));
  const detailSql = spotifyLatestDetailSql();
  const detailResults = await Promise.all(keys.map(async (artistKey) => {
    const snapshotDate = latestByArtist.get(artistKey);
    if (!snapshotDate) return [];
    const result = await all(db, detailSql, [snapshotDate, artistKey]);
    return rows(result);
  }));
  return detailResults.flat();
}
__name(loadSpotifyLatestDetailRows, "loadSpotifyLatestDetailRows");

// src/spotify-pages-read-model.js
var SPOTIFY_READ_MODEL_KEY = "spotify-playcounts";
var SPOTIFY_READ_MODEL_REFRESH_TYPE = "spotify-read-model-refresh";
var RESPONSE_HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "x-content-type-options": "nosniff",
  vary: "accept-encoding"
});
var MAX_REFRESH_MARKERS = 12;
var RENDERER_REVISION = "spotify-event-v4";
function rows2(result) {
  return Array.isArray(result?.results) ? result.results : [];
}
__name(rows2, "rows");
function metadataObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
__name(metadataObject, "metadataObject");
async function existingRecord(r2, key) {
  if (typeof r2?.get !== "function") return null;
  const object = await r2.get(key);
  if (!object) return null;
  try {
    return {
      body: await object.text(),
      metadata: metadataObject(object.customMetadata)
    };
  } catch {
    return null;
  }
}
__name(existingRecord, "existingRecord");
function recordModel(record) {
  if (typeof record?.body !== "string") return null;
  try {
    const parsed = JSON.parse(record.body);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
__name(recordModel, "recordModel");
function groupSnapshotDates(model) {
  return {
    sakurazaka46: model.groups?.sakurazaka46?.snapshot_date ?? null,
    nogizaka46: model.groups?.nogizaka46?.snapshot_date ?? null,
    hinatazaka46: model.groups?.hinatazaka46?.snapshot_date ?? null
  };
}
__name(groupSnapshotDates, "groupSnapshotDates");
function monthlyListenerRevision(monthlyListenerRows) {
  let latestDate = "";
  let latestCollectedAt = 0;
  for (const row of monthlyListenerRows) {
    const date = String(row?.snapshot_date || "");
    const collectedAt = Number(row?.collected_at || 0);
    if (date > latestDate) latestDate = date;
    if (Number.isFinite(collectedAt) && collectedAt > latestCollectedAt) latestCollectedAt = collectedAt;
  }
  return `${latestDate}:${latestCollectedAt}:${monthlyListenerRows.length}`;
}
__name(monthlyListenerRevision, "monthlyListenerRevision");
function refreshMessages(values) {
  return (Array.isArray(values) ? values : []).map((value) => value?.body && typeof value.body === "object" ? value.body : value).filter((value) => value && typeof value === "object" && !Array.isArray(value));
}
__name(refreshMessages, "refreshMessages");
function spotifyReadModelRefreshMarker(message = {}) {
  const reason = String(message?.reason || "").trim();
  if (reason === "playcount-complete") {
    const revision = String(message?.source_revision || "").trim();
    return revision ? `playcount-complete:${revision}` : null;
  }
  if (reason === "monthly-listeners-complete") {
    const snapshotDate = String(message?.snapshot_date || "").trim();
    const revision = String(message?.source_revision || "").trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(snapshotDate) && revision ? `monthly-listeners-complete:${snapshotDate}:${revision}` : null;
  }
  if (reason === "artist-chart") {
    const chartDate = String(message?.chart_date || "").trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(chartDate) ? `artist-chart:${chartDate}` : null;
  }
  return null;
}
__name(spotifyReadModelRefreshMarker, "spotifyReadModelRefreshMarker");
function recordRefreshMarkers(record) {
  try {
    const values = JSON.parse(record?.metadata?.refresh_markers_json || "[]");
    return Array.isArray(values) ? values.map((value) => String(value || "").trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}
__name(recordRefreshMarkers, "recordRefreshMarkers");
function refreshesCoveredByRecord(record, messages) {
  if (!recordModel(record) || !messages.length) return false;
  const markers = messages.map(spotifyReadModelRefreshMarker);
  if (markers.some((marker) => !marker)) return false;
  const covered = new Set(recordRefreshMarkers(record));
  return markers.every((marker) => covered.has(marker));
}
__name(refreshesCoveredByRecord, "refreshesCoveredByRecord");
function mergedRefreshMarkers(previous, messages) {
  const markers = [...recordRefreshMarkers(previous)];
  for (const message of messages) {
    const marker = spotifyReadModelRefreshMarker(message);
    if (!marker) continue;
    const existingIndex = markers.indexOf(marker);
    if (existingIndex >= 0) markers.splice(existingIndex, 1);
    markers.push(marker);
  }
  return markers.slice(-MAX_REFRESH_MARKERS);
}
__name(mergedRefreshMarkers, "mergedRefreshMarkers");
function readModelResultFromRecord(record, key) {
  const model = recordModel(record);
  if (!model) return null;
  const snapshots = groupSnapshotDates(model);
  const monthlyListenerRows = Array.isArray(model.monthly_listener_rows) ? model.monthly_listener_rows : [];
  return {
    published: false,
    changed: false,
    skipped_d1: true,
    object_key: key,
    snapshot_date: snapshots.sakurazaka46,
    snapshot_dates: snapshots,
    chart_date: model.artist_chart?.latest_chart_date ?? null,
    monthly_listener_revision: monthlyListenerRevision(monthlyListenerRows)
  };
}
__name(readModelResultFromRecord, "readModelResultFromRecord");
function spotifyReadModelRefreshMessage(reason, detail = {}) {
  return {
    message_type: SPOTIFY_READ_MODEL_REFRESH_TYPE,
    message_version: 1,
    reason: String(reason || "spotify-data"),
    ...detail
  };
}
__name(spotifyReadModelRefreshMessage, "spotifyReadModelRefreshMessage");
async function requestSpotifyReadModelRefresh(env, reason, detail = {}) {
  if (typeof env?.SPOTIFY_PLAYCOUNT_QUEUE?.send !== "function") return false;
  await env.SPOTIFY_PLAYCOUNT_QUEUE.send(spotifyReadModelRefreshMessage(reason, detail));
  return true;
}
__name(requestSpotifyReadModelRefresh, "requestSpotifyReadModelRefresh");
async function publishSpotifyPagesReadModel(env, options = {}) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (typeof r2?.get !== "function" || typeof r2?.put !== "function") {
    throw new Error("PAGES_RESPONSE_R2 binding is required for Spotify read-model refresh");
  }
  const key = pagesR2ResponseKey(SPOTIFY_READ_MODEL_KEY);
  if (!key) throw new Error("Spotify read-model R2 key is unavailable");
  const messages = refreshMessages(options.refreshMessages);
  const previous = Object.hasOwn(options, "previousRecord") ? options.previousRecord : await existingRecord(r2, key);
  if (messages.length && refreshesCoveredByRecord(previous, messages)) {
    return readModelResultFromRecord(previous, key);
  }
  const db = env?.OTHER_DB;
  if (!db?.prepare) throw new Error("OTHER_DB binding is required for Spotify read-model refresh");
  const windowStart = spotifyReadModelWindowStart(options.now ?? Date.now());
  const [latestRows, trendResult, artistChartResult, monthlyListenersResult, chartSync] = await Promise.all([
    loadSpotifyLatestDetailRows(db),
    db.prepare(spotifyTrendSql(windowStart)).all(),
    db.prepare(spotifyArtistChartSql(windowStart)).all(),
    db.prepare(spotifyMonthlyListenersSql(windowStart)).all(),
    db.prepare("SELECT latest_chart_date,latest_observed_at FROM sh_spotify_artist_chart_sync_state WHERE id=1").first()
  ]);
  const monthlyListenerRows = rows2(monthlyListenersResult);
  const model = {
    ...spotifyReadModelAll(latestRows, rows2(trendResult), rows2(artistChartResult)),
    monthly_listener_rows: monthlyListenerRows
  };
  if (chartSync?.latest_chart_date && chartSync.latest_chart_date >= (model.artist_chart.latest_chart_date || "")) {
    model.artist_chart.latest_chart_date = chartSync.latest_chart_date;
    model.artist_chart.latest_observed_at = chartSync.latest_observed_at;
  }
  const body = JSON.stringify({ ok: true, ...model });
  const snapshots = groupSnapshotDates(model);
  const refreshMarkers = mergedRefreshMarkers(previous, messages);
  const previousMarkers = recordRefreshMarkers(previous);
  const markersChanged = JSON.stringify(refreshMarkers) !== JSON.stringify(previousMarkers);
  if (previous?.body === body && !markersChanged) {
    return {
      published: false,
      changed: false,
      skipped_d1: false,
      object_key: key,
      snapshot_date: snapshots.sakurazaka46,
      snapshot_dates: snapshots,
      chart_date: model.artist_chart?.latest_chart_date ?? null,
      monthly_listener_revision: monthlyListenerRevision(monthlyListenerRows)
    };
  }
  const now = Number(options.now ?? Date.now());
  const sourceRevision = [
    "spotify-event",
    snapshots.sakurazaka46 ?? "",
    snapshots.nogizaka46 ?? "",
    snapshots.hinatazaka46 ?? "",
    model.artist_chart?.latest_chart_date ?? "",
    model.artist_chart?.latest_observed_at ?? "",
    monthlyListenerRevision(monthlyListenerRows),
    `w${windowStart}`
  ].join(":");
  await saveMaterializedR2Response(
    r2,
    SPOTIFY_READ_MODEL_KEY,
    body,
    200,
    RESPONSE_HEADERS,
    Number.isFinite(now) ? now : Date.now(),
    0,
    {
      source_revision: sourceRevision,
      renderer_revision: RENDERER_REVISION,
      refresh_markers_json: JSON.stringify(refreshMarkers)
    }
  );
  return {
    published: true,
    changed: previous?.body !== body,
    skipped_d1: false,
    object_key: key,
    snapshot_date: snapshots.sakurazaka46,
    snapshot_dates: snapshots,
    chart_date: model.artist_chart?.latest_chart_date ?? null,
    monthly_listener_revision: monthlyListenerRevision(monthlyListenerRows)
  };
}
__name(publishSpotifyPagesReadModel, "publishSpotifyPagesReadModel");
async function processSpotifyReadModelRefreshBatch(batch, env) {
  const messages = [...batch?.messages || []];
  if (!messages.length) return { processed: 0, failed: 0, ignored: 0 };
  try {
    await publishSpotifyPagesReadModel(env, { refreshMessages: messages });
    for (const message of messages) message.ack?.();
    return { processed: messages.length, failed: 0, ignored: 0 };
  } catch (error) {
    for (const message of messages) message.retry?.();
    if (!messages.every((message) => typeof message.retry === "function")) throw error;
    return { processed: 0, failed: messages.length, ignored: 0 };
  }
}
__name(processSpotifyReadModelRefreshBatch, "processSpotifyReadModelRefreshBatch");

// src/spotify-stale-update-probe.js
var PROBE_TRACK_LIMIT = 6;
function resultsOf2(result) {
  return Array.isArray(result?.results) ? result.results : [];
}
__name(resultsOf2, "resultsOf");
async function readOldestStaleRun(db, today) {
  return db.prepare(`SELECT snapshot_date,run_token
    FROM sh_spotify_collection_runs
    WHERE snapshot_date <= ? AND status='stale'
    ORDER BY snapshot_date LIMIT 1`).bind(today).first();
}
__name(readOldestStaleRun, "readOldestStaleRun");
async function readProbeTracks(db, snapshotDate, runToken) {
  const result = await db.prepare(`SELECT c.track_id,c.playcount,t.album_id
    FROM sh_spotify_playcount_candidates c
    INNER JOIN sh_spotify_tracks t ON t.track_id=c.track_id
    WHERE c.snapshot_date=? AND c.run_token=? AND t.album_id IS NOT NULL
    ORDER BY c.playcount DESC,c.track_id
    LIMIT ?`).bind(snapshotDate, runToken, PROBE_TRACK_LIMIT).all();
  return resultsOf2(result).map((row) => ({
    track_id: String(row.track_id || ""),
    album_id: String(row.album_id || ""),
    playcount: Number(row.playcount)
  })).filter((row) => row.track_id && row.album_id && Number.isFinite(row.playcount));
}
__name(readProbeTracks, "readProbeTracks");
async function probeStaleSpotifyUpdate(env, scheduledTime, dependencies = {}) {
  const db = env?.OTHER_DB;
  if (!db?.prepare) return { stale: false, changed: false, reason: "db-unavailable" };
  const today = jstDateKey(scheduledTime);
  const staleRun = await readOldestStaleRun(db, today);
  if (!staleRun?.snapshot_date || !staleRun?.run_token) {
    return { stale: false, changed: false, reason: "no-stale-day" };
  }
  const snapshotDate = String(staleRun.snapshot_date);
  const runToken = String(staleRun.run_token);
  const probeTracks = await readProbeTracks(db, snapshotDate, runToken);
  if (!probeTracks.length) {
    return {
      stale: true,
      changed: false,
      available: false,
      reason: "no-probe-tracks",
      snapshot_date: snapshotDate
    };
  }
  const getSession = dependencies.fetchAnonymousSession || fetchAnonymousSession;
  const getAlbum = dependencies.fetchAlbumPlaycountPayload || fetchAlbumPlaycountPayload;
  const normalize = dependencies.normalizeAlbumTracks || normalizeAlbumTracks;
  const fetchImpl = dependencies.fetchImpl || fetch;
  try {
    const session = await getSession(env, fetchImpl);
    const rowsByAlbum = /* @__PURE__ */ new Map();
    for (const row of probeTracks) {
      if (!rowsByAlbum.has(row.album_id)) rowsByAlbum.set(row.album_id, []);
      rowsByAlbum.get(row.album_id).push(row);
    }
    let checkedTracks = 0;
    for (const [albumId, rows3] of rowsByAlbum) {
      const payload = await getAlbum(albumId, env, session, fetchImpl);
      const currentByTrack = new Map(
        normalize(payload, SPOTIFY_TARGET_ARTISTS).map((track) => [String(track.track_id), Number(track.playcount)])
      );
      for (const row of rows3) {
        const current = currentByTrack.get(row.track_id);
        if (!Number.isFinite(current)) continue;
        checkedTracks += 1;
        if (current !== row.playcount) {
          return {
            stale: true,
            changed: true,
            available: true,
            reason: "source-changed",
            snapshot_date: snapshotDate,
            track_id: row.track_id,
            previous_playcount: row.playcount,
            current_playcount: current,
            checked_tracks: checkedTracks
          };
        }
      }
    }
    return {
      stale: true,
      changed: false,
      available: checkedTracks > 0,
      reason: checkedTracks > 0 ? "source-unchanged" : "probe-track-missing-from-source",
      snapshot_date: snapshotDate,
      checked_tracks: checkedTracks
    };
  } catch (error) {
    return {
      stale: true,
      changed: false,
      available: false,
      reason: "source-probe-error",
      snapshot_date: snapshotDate,
      error: truncateError(error, 400)
    };
  }
}
__name(probeStaleSpotifyUpdate, "probeStaleSpotifyUpdate");

// src/spotify-playcount-timing.js
var SPOTIFY_FAST_RETRY_END_HOUR_JST = 5;
function spotifyJstHour(timestamp = Date.now()) {
  const date = new Date(timestamp);
  return (date.getUTCHours() + 9) % 24;
}
__name(spotifyJstHour, "spotifyJstHour");
function spotifyUtcMinute(timestamp = Date.now()) {
  return new Date(timestamp).getUTCMinutes();
}
__name(spotifyUtcMinute, "spotifyUtcMinute");
function isSpotifyFastRetryWindow(timestamp = Date.now()) {
  return spotifyJstHour(timestamp) < SPOTIFY_FAST_RETRY_END_HOUR_JST;
}
__name(isSpotifyFastRetryWindow, "isSpotifyFastRetryWindow");
function isSpotifyHourlyBoundary(timestamp = Date.now()) {
  return spotifyUtcMinute(timestamp) === 0;
}
__name(isSpotifyHourlyBoundary, "isSpotifyHourlyBoundary");

// src/spotify-playcount-scheduled-run.js
async function carryForwardExpiredStaleDays(db, scheduledTime) {
  if (!db?.prepare || jstHour(scheduledTime) !== 5) return 0;
  const today = jstDateKey(scheduledTime);
  const result = await db.prepare(`SELECT snapshot_date
    FROM sh_spotify_collection_runs
    WHERE snapshot_date < ? AND status='stale'
    ORDER BY snapshot_date`).bind(today).all();
  const staleDates = Array.isArray(result?.results) ? result.results : [];
  let carried = 0;
  for (const row of staleDates) {
    const snapshotDate = String(row.snapshot_date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate)) continue;
    const baseline = await db.prepare(`SELECT MAX(snapshot_date) AS snapshot_date
      FROM sh_spotify_playcount_daily
      WHERE snapshot_date < ?`).bind(snapshotDate).first();
    const baselineDate = String(baseline?.snapshot_date || "");
    if (!baselineDate) continue;
    const now = Date.now();
    await db.prepare(`INSERT INTO sh_spotify_playcount_daily (
        snapshot_date,track_id,playcount,delta,collected_at,is_carried_forward
      )
      SELECT ?,track_id,playcount,NULL,?,1
      FROM sh_spotify_playcount_daily
      WHERE snapshot_date=?
      ON CONFLICT(snapshot_date,track_id) DO UPDATE SET
        playcount=excluded.playcount,
        delta=NULL,
        collected_at=excluded.collected_at,
        is_carried_forward=1`).bind(snapshotDate, now, baselineDate).run();
    for (const statement of spotifyArtistDailyRefreshStatements(db, snapshotDate, now)) {
      await statement.run();
    }
    await db.prepare(`UPDATE sh_spotify_collection_runs
      SET status='complete',
          tracks_collected=(
            SELECT COUNT(*) FROM sh_spotify_playcount_daily WHERE snapshot_date=?
          ),
          completed_at=?,updated_at=?,
          last_error=NULL
      WHERE snapshot_date=? AND status='stale'`).bind(snapshotDate, now, now, snapshotDate).run();
    await db.batch([
      db.prepare(`DELETE FROM sh_spotify_playcount_candidates WHERE snapshot_date=?`).bind(snapshotDate),
      db.prepare(`DELETE FROM sh_spotify_collection_album_runs WHERE snapshot_date=?`).bind(snapshotDate)
    ]);
    carried += 1;
  }
  return carried;
}
__name(carryForwardExpiredStaleDays, "carryForwardExpiredStaleDays");
async function runScheduledCollection(controller, env, scheduledTime, dependencies = {}) {
  const hourlyBoundary = isSpotifyHourlyBoundary(scheduledTime);
  const fastRetryWindow = isSpotifyFastRetryWindow(scheduledTime);
  const probe = dependencies.probeStaleSpotifyUpdate || probeStaleSpotifyUpdate;
  const runCollection = dependencies.runSpotifyPlaycountScheduled || runSpotifyPlaycountScheduled;
  if (hourlyBoundary || fastRetryWindow) {
    const probeResult = await probe(env, scheduledTime, dependencies);
    if (probeResult.stale) {
      console.log(JSON.stringify({
        event: "spotify_stale_source_probe",
        scheduled_at: scheduledTime,
        ...probeResult
      }));
      if (probeResult.changed) return runCollection(controller, env);
      if (probeResult.reason === "no-probe-tracks" && hourlyBoundary) {
        return runCollection(controller, env);
      }
      return {
        skipped: true,
        reason: probeResult.reason,
        snapshot_date: probeResult.snapshot_date || null,
        checked_tracks: probeResult.checked_tracks || 0
      };
    }
    if (fastRetryWindow && !hourlyBoundary) {
      return { skipped: true, reason: "fast-retry-no-stale-day" };
    }
  }
  return runCollection(controller, env);
}
__name(runScheduledCollection, "runScheduledCollection");
async function runSpotifyScheduledWork(controller, env, dependencies = {}) {
  const rawScheduledTime = Number(controller?.scheduledTime);
  const scheduledTime = Number.isFinite(rawScheduledTime) ? rawScheduledTime : Date.now();
  const carryForward = dependencies.carryForwardExpiredStaleDays || carryForwardExpiredStaleDays;
  const requestRefresh = dependencies.requestSpotifyReadModelRefresh || requestSpotifyReadModelRefresh;
  const carried = await carryForward(env?.OTHER_DB, scheduledTime);
  if (carried > 0) {
    await requestRefresh(env, "playcount-carry-forward", { carried_days: carried });
  }
  return runScheduledCollection(controller, env, scheduledTime, dependencies);
}
__name(runSpotifyScheduledWork, "runSpotifyScheduledWork");

// src/scheduled-crons.js
var SPOTIFY_PLAYCOUNT_CRON = "0 * * * *";
var SPOTIFY_EDITORIAL_PLAYLISTS_CRON = "20 22 * * *";

// src/spotify-scheduled-queue.js
var SPOTIFY_SCHEDULED_DISPATCH_TYPE = "spotify-scheduled-dispatch";
var ALLOWED_CRONS = /* @__PURE__ */ new Set([SPOTIFY_PLAYCOUNT_CRON, SPOTIFY_EDITORIAL_PLAYLISTS_CRON]);
function normalizedScheduledTime(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : Date.now();
}
__name(normalizedScheduledTime, "normalizedScheduledTime");
async function enqueueSpotifyScheduledDispatch(request, env) {
  const url = new URL(request.url);
  if (request.method !== "POST" || url.pathname !== "/__internal/scheduled") return null;
  const payload = await request.json().catch(() => ({}));
  const cron = String(payload?.cron || SPOTIFY_PLAYCOUNT_CRON);
  if (!ALLOWED_CRONS.has(cron)) {
    return Response.json({ ok: false, error: "unsupported scheduled cron" }, {
      status: 400,
      headers: { "cache-control": "no-store" }
    });
  }
  const queue = env?.SPOTIFY_PLAYCOUNT_QUEUE;
  if (!queue?.send) {
    return Response.json({ ok: false, error: "Spotify Queue is unavailable" }, {
      status: 503,
      headers: { "cache-control": "no-store" }
    });
  }
  if (cron === SPOTIFY_EDITORIAL_PLAYLISTS_CRON) {
    await enqueueJapanCharts(env, normalizedScheduledTime(payload?.scheduled_time));
    return Response.json({ ok: true, queued: true }, {
      headers: { "cache-control": "no-store" }
    });
  }
  await queue.send({
    message_type: SPOTIFY_SCHEDULED_DISPATCH_TYPE,
    message_version: 1,
    cron,
    scheduled_time: normalizedScheduledTime(payload?.scheduled_time)
  }, { contentType: "json" });
  return Response.json({ ok: true, queued: true }, {
    headers: { "cache-control": "no-store" }
  });
}
__name(enqueueSpotifyScheduledDispatch, "enqueueSpotifyScheduledDispatch");
async function processSpotifyScheduledDispatchEntry(entry, env, dependencies = {}) {
  const message = entry?.body;
  const cron = String(message?.cron || "");
  if (message?.message_type !== SPOTIFY_SCHEDULED_DISPATCH_TYPE || Number(message?.message_version) !== 1 || cron !== SPOTIFY_PLAYCOUNT_CRON) {
    entry?.ack?.();
    return { processed: 0, failed: 0, ignored: 1 };
  }
  const scheduledTime = normalizedScheduledTime(message.scheduled_time);
  const runPlaycount = dependencies.runSpotifyScheduledWork || runSpotifyScheduledWork;
  try {
    await runPlaycount({ cron, scheduledTime }, env, dependencies);
    entry.ack?.();
    return { processed: 1, failed: 0, ignored: 0 };
  } catch (error) {
    entry.retry?.();
    console.error(JSON.stringify({
      event: "spotify_scheduled_queue_dispatch_failed",
      message: `Spotify scheduled Queue dispatch failed: ${String(error).slice(0, 500)}`,
      cron,
      scheduled_time: scheduledTime,
      error: String(error)
    }));
    return { processed: 0, failed: 1, ignored: 0 };
  }
}
__name(processSpotifyScheduledDispatchEntry, "processSpotifyScheduledDispatchEntry");

// src/spotify-playcount-queue-router.js
var SPOTIFY_MONTHLY_LISTENERS_TYPE = "spotify-monthly-listeners";
var SPOTIFY_ALBUM_BATCH_TYPE2 = "spotify-playcount-album-batch";
function batchWith(messages) {
  return { messages };
}
__name(batchWith, "batchWith");
function expandAlbumBatchEntry(entry) {
  const body = entry?.body;
  if (body?.message_type !== SPOTIFY_ALBUM_BATCH_TYPE2 || Number(body?.message_version) !== 1 || !Array.isArray(body?.albums) || body.albums.length === 0) return null;
  const state = { retry: false };
  return {
    state,
    messages: body.albums.map((album) => ({
      body: album,
      ack: /* @__PURE__ */ __name(() => {
      }, "ack"),
      retry: /* @__PURE__ */ __name(() => {
        state.retry = true;
      }, "retry")
    }))
  };
}
__name(expandAlbumBatchEntry, "expandAlbumBatchEntry");
function spotifyMonthlyListenerRetryDelaySeconds(attempt) {
  const normalized = Math.max(1, Math.trunc(Number(attempt) || 1));
  const exponent = Math.min(6, normalized - 1);
  return Math.min(3600, 60 * 2 ** exponent);
}
__name(spotifyMonthlyListenerRetryDelaySeconds, "spotifyMonthlyListenerRetryDelaySeconds");
async function scheduleSpotifyMonthlyListenerRetry(env, snapshotDate, sourceRevision, attempt, dependencies = {}) {
  const queue = dependencies.spotifyPlaycountQueue || env?.SPOTIFY_PLAYCOUNT_QUEUE;
  if (!queue?.send) throw new Error("SPOTIFY_PLAYCOUNT_QUEUE is unavailable");
  const nextAttempt = Math.max(1, Math.trunc(Number(attempt) || 1));
  await queue.send({
    message_type: SPOTIFY_MONTHLY_LISTENERS_TYPE,
    snapshot_date: snapshotDate,
    source_revision: sourceRevision || null,
    attempt: nextAttempt
  }, {
    delaySeconds: spotifyMonthlyListenerRetryDelaySeconds(nextAttempt)
  });
}
__name(scheduleSpotifyMonthlyListenerRetry, "scheduleSpotifyMonthlyListenerRetry");
async function collectMonthlyListenersAfterPlaycount(env, revision, dependencies = {}) {
  const collectMonthlyListeners = dependencies.collectSpotifyMonthlyListeners || collectSpotifyMonthlyListeners;
  try {
    const result = await collectMonthlyListeners(env, revision.snapshotDate, dependencies);
    if (Number(result?.failed || 0) <= 0) return;
    await scheduleSpotifyMonthlyListenerRetry(
      env,
      revision.snapshotDate,
      revision.revision,
      1,
      dependencies
    );
    console.error("spotify monthly listener collection incomplete; retry scheduled", {
      snapshot_date: revision.snapshotDate,
      failed: Number(result?.failed || 0)
    });
  } catch (error) {
    try {
      await scheduleSpotifyMonthlyListenerRetry(
        env,
        revision.snapshotDate,
        revision.revision,
        1,
        dependencies
      );
      console.error("spotify monthly listener collection failed; retry scheduled", error);
    } catch (scheduleError) {
      console.error("spotify monthly listener collection and retry scheduling failed", {
        collection_error: String(error),
        schedule_error: String(scheduleError)
      });
    }
  }
}
__name(collectMonthlyListenersAfterPlaycount, "collectMonthlyListenersAfterPlaycount");
async function processSpotifyMonthlyListenerRetryEntry(entry, env, dependencies = {}) {
  const snapshotDate = String(entry?.body?.snapshot_date || "");
  const sourceRevision = String(entry?.body?.source_revision || "");
  const attempt = Math.max(1, Math.trunc(Number(entry?.body?.attempt) || 1));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate)) {
    entry.ack?.();
    return { processed: 0, failed: 0, ignored: 1 };
  }
  const collectMonthlyListeners = dependencies.collectSpotifyMonthlyListeners || collectSpotifyMonthlyListeners;
  try {
    const result = await collectMonthlyListeners(env, snapshotDate, {
      ...dependencies,
      missingOnly: true
    });
    if (Number(result?.failed || 0) > 0) {
      throw new Error(`Spotify monthly listeners still missing for ${Number(result.failed)} artist(s)`);
    }
    await requestSpotifyReadModelRefresh(env, "monthly-listeners-complete", {
      snapshot_date: snapshotDate,
      source_revision: sourceRevision || null,
      retry_attempt: attempt
    });
    entry.ack?.();
    return { processed: 1, failed: 0, ignored: 0 };
  } catch (error) {
    try {
      await scheduleSpotifyMonthlyListenerRetry(
        env,
        snapshotDate,
        sourceRevision,
        attempt + 1,
        dependencies
      );
      entry.ack?.();
      console.error("spotify monthly listener retry deferred", {
        snapshot_date: snapshotDate,
        attempt,
        error: String(error)
      });
      return { processed: 1, failed: 0, ignored: 0 };
    } catch (scheduleError) {
      entry.retry?.();
      console.error("spotify monthly listener retry scheduling failed", {
        snapshot_date: snapshotDate,
        attempt,
        collection_error: String(error),
        schedule_error: String(scheduleError)
      });
      return { processed: 0, failed: 1, ignored: 0 };
    }
  }
}
__name(processSpotifyMonthlyListenerRetryEntry, "processSpotifyMonthlyListenerRetryEntry");
async function latestCompleteRevision(db) {
  if (!db?.prepare) return null;
  const row = await db.prepare(`SELECT snapshot_date,run_token,tracks_collected,completed_at,updated_at
    FROM sh_spotify_collection_runs
    WHERE status='complete'
    ORDER BY snapshot_date DESC
    LIMIT 1`).first();
  if (!row?.snapshot_date) return null;
  return {
    snapshotDate: String(row.snapshot_date),
    revision: [
      String(row.snapshot_date),
      Number(row.tracks_collected || 0),
      Number(row.completed_at || 0),
      Number(row.updated_at || 0)
    ].join(":"),
    confirmed: String(row.run_token || "").endsWith(":confirm")
  };
}
__name(latestCompleteRevision, "latestCompleteRevision");
async function processSpotifyPlaycountBatch2(batch, env, dependencies = {}) {
  const catalog = [];
  const albums = [];
  const albumBatches = [];
  const monthlyListeners = [];
  const readModelRefresh = [];
  const scheduledDispatches = [];
  let ignored = 0;
  for (const entry of batch?.messages || []) {
    const type = entry?.body?.message_type;
    if (type === "spotify-playcount-catalog") catalog.push(entry);
    else if (type === "spotify-playcount-album") albums.push(entry);
    else if (type === SPOTIFY_ALBUM_BATCH_TYPE2) albumBatches.push(entry);
    else if (type === SPOTIFY_MONTHLY_LISTENERS_TYPE) monthlyListeners.push(entry);
    else if (type === SPOTIFY_READ_MODEL_REFRESH_TYPE) readModelRefresh.push(entry);
    else if (type === SPOTIFY_SCHEDULED_DISPATCH_TYPE) scheduledDispatches.push(entry);
    else {
      entry.ack?.();
      ignored += 1;
    }
  }
  const results = [];
  for (const entry of scheduledDispatches) {
    results.push(await processSpotifyScheduledDispatchEntry(entry, env, dependencies));
  }
  if (catalog.length) {
    results.push(await processSpotifyCatalogBatch(batchWith(catalog), env, dependencies));
  }
  const expandedAlbumEntries = [...albums];
  const expandedStates = [];
  for (const entry of albumBatches) {
    const expanded = expandAlbumBatchEntry(entry);
    if (!expanded) {
      entry.ack?.();
      ignored += 1;
      continue;
    }
    expandedAlbumEntries.push(...expanded.messages);
    expandedStates.push({ entry, state: expanded.state });
  }
  if (expandedAlbumEntries.length) {
    const before = await latestCompleteRevision(env?.OTHER_DB);
    results.push(await processSpotifyPlaycountBatch(batchWith(expandedAlbumEntries), env, dependencies));
    for (const { entry, state } of expandedStates) {
      if (state.retry) entry.retry?.();
      else entry.ack?.();
    }
    const after = await latestCompleteRevision(env?.OTHER_DB);
    if (after?.confirmed && after.revision !== before?.revision) {
      await collectMonthlyListenersAfterPlaycount(env, after, dependencies);
      await requestSpotifyReadModelRefresh(env, "playcount-complete", { source_revision: after.revision });
    }
  }
  for (const entry of monthlyListeners) {
    results.push(await processSpotifyMonthlyListenerRetryEntry(entry, env, dependencies));
  }
  if (readModelRefresh.length) {
    results.push(await processSpotifyReadModelRefreshBatch(batchWith(readModelRefresh), env));
  }
  return results.reduce((total, result) => ({
    processed: total.processed + Number(result?.processed || 0),
    failed: total.failed + Number(result?.failed || 0),
    ignored: total.ignored + Number(result?.ignored || 0)
  }), { processed: 0, failed: 0, ignored });
}
__name(processSpotifyPlaycountBatch2, "processSpotifyPlaycountBatch");

// src/spotify-playcount-entry.js
var spotify_playcount_entry_default = {
  async scheduled(controller, env, ctx) {
    const work = runSpotifyScheduledWork(controller, env);
    if (ctx?.waitUntil) {
      ctx.waitUntil(work);
      return;
    }
    await work;
  },
  async queue(batch, env, ctx) {
    configureStationheadTrackResolver(env?.MINUTE_DB);
    return processSpotifyPlaycountBatch2(batch, env, { ctx });
  },
  async fetch() {
    return new Response("Not found", { status: 404 });
  }
};

// src/spotify-playcount-service-entry.js
async function runScheduled(controller, env, ctx) {
  return spotify_playcount_entry_default.scheduled(controller, env, ctx);
}
__name(runScheduled, "runScheduled");
var spotify_playcount_service_entry_default = {
  scheduled: runScheduled,
  async queue(batch, env, ctx) {
    const regular = [];
    for (const entry of batch.messages || []) {
      if (entry.body?.message_type === SPOTIFY_CHART_WORK) await processJapanChartMessage(entry, env);
      else regular.push(entry);
    }
    if (regular.length) return spotify_playcount_entry_default.queue({ ...batch, messages: regular }, env, ctx);
  },
  async fetch(request, env) {
    const internal = await enqueueSpotifyScheduledDispatch(request, env);
    if (internal) return internal;
    return spotify_playcount_entry_default.fetch(request, env);
  }
};
export {
  SPOTIFY_EDITORIAL_PLAYLISTS_CRON,
  SPOTIFY_PLAYCOUNT_CRON,
  spotify_playcount_service_entry_default as default
};
//# sourceMappingURL=spotify-playcount-service-entry.js.map
