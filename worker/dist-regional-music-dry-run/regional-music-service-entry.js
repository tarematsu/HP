var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/regional-music-dispatch-plan.js
var REGIONAL_MUSIC_DAILY_SERVICES = Object.freeze([
  "kkbox",
  "qq_music",
  "kugou_music"
]);
var REGIONAL_MUSIC_EVERY_DAY = Object.freeze([]);
var REGIONAL_MUSIC_WEEKLY_SERVICES = Object.freeze(["kkbox"]);

// src/regional-music-service-registry.js
var REGIONAL_MUSIC_ARTISTS = Object.freeze({
  sakurazaka46: Object.freeze({
    displayName: "\u6AFB\u574246",
    aliases: Object.freeze(["\u6AFB\u574246", "Sakurazaka46", "SAKURAZAKA46"])
  }),
  hinatazaka46: Object.freeze({
    displayName: "\u65E5\u5411\u574246",
    aliases: Object.freeze(["\u65E5\u5411\u574246", "Hinatazaka46", "HINATAZAKA46"])
  }),
  nogizaka46: Object.freeze({
    displayName: "\u4E43\u6728\u574246",
    aliases: Object.freeze(["\u4E43\u6728\u574246", "Nogizaka46", "NOGIZAKA46"])
  })
});
var YOUTUBE_MUSIC_ARTISTS = Object.freeze({
  ...REGIONAL_MUSIC_ARTISTS,
  aobazaka46: Object.freeze({
    displayName: "\u9752\u8449\u574246",
    aliases: Object.freeze(["\u9752\u8449\u574246", "Aobazaka46", "AOBAZAKA46"])
  })
});
var REGIONAL_MUSIC_SERVICES = Object.freeze({
  youtube_music: Object.freeze({ region: "JP/Global", phase: 1, metrics: ["artist_followers", "monthly_audience", "total_views", "catalog", "releases", "playlists"] }),
  qq_music: Object.freeze({ region: "CN", phase: 2, metrics: ["catalog", "rankings"] }),
  kugou_music: Object.freeze({ region: "CN", phase: 2, metrics: ["catalog", "rankings"] }),
  kkbox: Object.freeze({ region: "TW/HK", phase: 2, metrics: ["catalog", "rankings"] })
});
var aliasLookup = /* @__PURE__ */ new Map();
for (const [canonicalArtist, artist] of Object.entries(REGIONAL_MUSIC_ARTISTS)) {
  for (const alias of artist.aliases) aliasLookup.set(normalizeArtistAlias(alias), canonicalArtist);
}
function normalizeArtistAlias(value) {
  return String(value || "").normalize("NFKC").trim().toLocaleLowerCase("en-US").replaceAll(/\s+/g, "");
}
__name(normalizeArtistAlias, "normalizeArtistAlias");
function canonicalRegionalArtist(value) {
  return aliasLookup.get(normalizeArtistAlias(value)) || null;
}
__name(canonicalRegionalArtist, "canonicalRegionalArtist");
function regionalMusicService(name) {
  return REGIONAL_MUSIC_SERVICES[String(name || "")] || null;
}
__name(regionalMusicService, "regionalMusicService");

// src/shared-utils.js
var DAY_MS = 864e5;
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
function objectValue(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
__name(objectValue, "objectValue");
function safePositiveIntegerOrNull(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
__name(safePositiveIntegerOrNull, "safePositiveIntegerOrNull");

// src/regional-music-track-canonical.js
var BACKFILL_LIMIT = 500;
var UPDATE_BATCH_SIZE = 20;
var TITLE_FALLBACK_VARIANT_LIMIT = 32;
var EXTRA_ARTIST_ALIASES = Object.freeze({
  sakurazaka46: Object.freeze(["\uC0AC\uCFE0\uB77C\uC790\uCE7446"]),
  nogizaka46: Object.freeze(["\uB178\uAE30\uC790\uCE7446"]),
  hinatazaka46: Object.freeze(["\uD788\uB098\uD0C0\uC790\uCE7446"])
});
var CJK_FOLD = Object.freeze({
  "\u6AFB": "\u6A31",
  "\u685C": "\u6A31",
  "\u8A8D": "\u8BA4",
  "\u611B": "\u7231",
  "\u6B72": "\u5C81",
  "\u6B73": "\u5C81",
  "\u9593": "\u95F4",
  "\u8A18": "\u8BB0",
  "\u61B6": "\u5FC6",
  "\u98DB": "\u98DE",
  "\u98A8": "\u98CE",
  "\u5922": "\u68A6",
  "\u8B8A": "\u53D8",
  "\u5909": "\u53D8",
  "\u6C23": "\u6C14",
  "\u6C17": "\u6C14",
  "\u6A02": "\u4E50",
  "\u697D": "\u4E50",
  "\u6B78": "\u5F52",
  "\u5E30": "\u5F52",
  "\u9060": "\u8FDC",
  "\u5F8C": "\u540E",
  "\u6642": "\u65F6",
  "\u8072": "\u58F0",
  "\u9858": "\u613F",
  "\u7E8C": "\u7EED",
  "\u7D9A": "\u7EED",
  "\u95DC": "\u5173",
  "\u95A2": "\u5173",
  "\u6230": "\u6218",
  "\u6226": "\u6218",
  "\u8F49": "\u8F6C",
  "\u9084": "\u8FD8",
  "\u904E": "\u8FC7",
  "\u4F86": "\u6765",
  "\u9078": "\u9009",
  "\u958B": "\u5F00",
  "\u6200": "\u604B",
  "\u8B93": "\u8BA9",
  "\u8449": "\u53F6",
  "\u908A": "\u8FB9",
  "\u9580": "\u95E8",
  "\u9418": "\u949F",
  "\u9E97": "\u4E3D",
  "\u9F8D": "\u9F99",
  "\u61C9": "\u5E94",
  "\u7576": "\u5F53",
  "\u5F9E": "\u4ECE",
  "\u820A": "\u65E7",
  "\u5340": "\u533A",
  "\u5E36": "\u5E26",
  "\u756B": "\u753B",
  "\u8A71": "\u8BDD",
  "\u5BE6": "\u5B9E",
  "\u7DDA": "\u7EBF",
  "\u6578": "\u6570",
  "\u8B80": "\u8BFB",
  "\u5BEB": "\u5199",
  "\u9AD4": "\u4F53",
  "\u570B": "\u56FD",
  "\u5B78": "\u5B66",
  "\u842C": "\u4E07",
  "\u8207": "\u4E0E",
  "\u7121": "\u65E0",
  "\u898B": "\u89C1",
  "\u89BA": "\u89C9",
  "\u767C": "\u53D1",
  "\u9EDE": "\u70B9",
  "\u5C0D": "\u5BF9",
  "\u9877": "\u9877",
  "\u9803": "\u9877",
  "\u7FC5": "\u7FC5"
});
var CJK_UNFOLD = Object.freeze(Object.entries(CJK_FOLD).reduce((result, [source, folded]) => {
  if (!result[folded]) result[folded] = [];
  result[folded].push(source);
  return result;
}, {}));
var catalogCache = /* @__PURE__ */ new WeakMap();
var titleFallbackCache = /* @__PURE__ */ new WeakMap();
var backfillCache = /* @__PURE__ */ new WeakMap();
function foldCjk(value) {
  return [...String(value || "")].map((character) => CJK_FOLD[character] || character).join("");
}
__name(foldCjk, "foldCjk");
function compactTitle(value) {
  const normalized = text(value)?.normalize("NFKC").toLocaleLowerCase("ja-JP");
  if (!normalized) return null;
  const folded = foldCjk(normalized).replace(/[\p{White_Space}\p{Punctuation}\p{Symbol}]+/gu, "");
  return folded || null;
}
__name(compactTitle, "compactTitle");
function titleParts(value) {
  const source = text(value)?.normalize("NFKC");
  if (!source) return [];
  const variants = /* @__PURE__ */ new Set([source]);
  for (const match of source.matchAll(/[（(【\[《「『]([^）)】\]》」』]+)[）)】\]》」』]/gu)) {
    if (text(match[1])) variants.add(match[1].trim());
  }
  const withoutAnnotations = source.replace(/[（(【\[《「『][^）)】\]》」』]+[）)】\]》」』]/gu, " ").replace(/\s+/g, " ").trim();
  if (withoutAnnotations) variants.add(withoutAnnotations);
  for (const part of source.split(/\s+(?:[|｜/／·•]|[-–—])\s+/u)) {
    if (text(part)) variants.add(part.trim());
  }
  return [...variants];
}
__name(titleParts, "titleParts");
function unfoldCjkVariants(value) {
  let variants = [""];
  for (const character of [...String(value || "")]) {
    const options = [.../* @__PURE__ */ new Set([character, ...CJK_UNFOLD[character] || []])];
    const next = [];
    for (const prefix of variants) {
      for (const option of options) {
        next.push(`${prefix}${option}`);
        if (next.length >= TITLE_FALLBACK_VARIANT_LIMIT) break;
      }
      if (next.length >= TITLE_FALLBACK_VARIANT_LIMIT) break;
    }
    variants = next;
  }
  return variants;
}
__name(unfoldCjkVariants, "unfoldCjkVariants");
function titleLookupVariants(value) {
  const variants = /* @__PURE__ */ new Set();
  for (const part of titleParts(value)) {
    for (const unfolded of unfoldCjkVariants(part)) {
      const normalized = text(unfolded)?.normalize("NFKC");
      if (normalized) variants.add(normalized);
      if (variants.size >= TITLE_FALLBACK_VARIANT_LIMIT) return [...variants];
    }
  }
  return [...variants];
}
__name(titleLookupVariants, "titleLookupVariants");
var titleKeysCache = /* @__PURE__ */ new Map();
function regionalMusicTitleKeys(value) {
  const cacheKey = typeof value === "string" ? value : null;
  if (cacheKey !== null && titleKeysCache.has(cacheKey)) return titleKeysCache.get(cacheKey);
  const keys = [...new Set(titleParts(value).map(compactTitle).filter(Boolean))];
  if (cacheKey !== null) {
    if (titleKeysCache.size >= 4096) titleKeysCache.clear();
    titleKeysCache.set(cacheKey, keys);
  }
  return keys;
}
__name(regionalMusicTitleKeys, "regionalMusicTitleKeys");
var candidateTitleKeysCache = /* @__PURE__ */ new WeakMap();
function candidateTitleKeys(candidate) {
  if (!candidate || typeof candidate !== "object") return regionalMusicTitleKeys(candidate?.title);
  let keys = candidateTitleKeysCache.get(candidate);
  if (!keys) {
    keys = regionalMusicTitleKeys(candidate.title);
    candidateTitleKeysCache.set(candidate, keys);
  }
  return keys;
}
__name(candidateTitleKeys, "candidateTitleKeys");
function candidateMatchScore(provider, candidate) {
  const candidateKeys = candidateTitleKeys(candidate);
  if (!provider.keys.length || !candidateKeys.length) return 0;
  if (candidateKeys.some((key) => provider.keys.includes(key))) return 100;
  if (!provider.decorated) return 0;
  const contained = candidateKeys.some((key) => key.length >= 2 && provider.full?.includes(key));
  return contained ? 80 : 0;
}
__name(candidateMatchScore, "candidateMatchScore");
function candidateIdentityScore(candidate) {
  return (text(candidate?.isrc) ? 4 : 0) + (text(candidate?.spotify_id) ? 2 : 0);
}
__name(candidateIdentityScore, "candidateIdentityScore");
var candidateIndexCache = /* @__PURE__ */ new WeakMap();
function candidateIndex(candidates2) {
  let index = candidateIndexCache.get(candidates2);
  if (index) return index;
  index = /* @__PURE__ */ new Map();
  candidates2.forEach((candidate, position) => {
    if (safePositiveIntegerOrNull(candidate?.id) == null) return;
    for (const key of candidateTitleKeys(candidate)) {
      const bucket = index.get(key);
      if (bucket) bucket.push([position, candidate]);
      else index.set(key, [[position, candidate]]);
    }
  });
  candidateIndexCache.set(candidates2, index);
  return index;
}
__name(candidateIndex, "candidateIndex");
function matchRegionalMusicCanonicalTrack(providerTitle, candidates2 = []) {
  const provider = {
    keys: regionalMusicTitleKeys(providerTitle),
    decorated: /[（(【\[《「『）)】\]》」』|｜/／]/u.test(String(providerTitle || "")),
    full: compactTitle(providerTitle)
  };
  const list = Array.isArray(candidates2) ? candidates2 : [];
  let matches = [];
  if (provider.keys.length && list.length) {
    const index = candidateIndex(list);
    const seen = /* @__PURE__ */ new Set();
    const exact = [];
    for (const key of provider.keys) {
      for (const [position, candidate] of index.get(key) || []) {
        if (seen.has(position)) continue;
        seen.add(position);
        exact.push([position, candidate]);
      }
    }
    exact.sort((a, b) => a[0] - b[0]);
    matches = exact.map(([, candidate]) => ({
      candidate,
      id: safePositiveIntegerOrNull(candidate.id),
      titleScore: 100,
      identityScore: candidateIdentityScore(candidate)
    }));
    if (!matches.length && provider.decorated) {
      for (const candidate of list) {
        const id = safePositiveIntegerOrNull(candidate?.id);
        if (id == null) continue;
        if (candidateMatchScore(provider, candidate) !== 80) continue;
        matches.push({ candidate, id, titleScore: 80, identityScore: candidateIdentityScore(candidate) });
      }
    }
  }
  if (!matches.length) return null;
  const bestTitleScore = matches[0].titleScore;
  const best = matches.filter((row) => row.titleScore === bestTitleScore);
  const ids = new Set(best.map((row) => row.id));
  if (ids.size === 1) return best[0].candidate;
  const strongest = Math.max(...best.map((row) => row.identityScore));
  if (strongest <= 0) return null;
  const preferred = best.filter((row) => row.identityScore === strongest);
  const preferredIds = new Set(preferred.map((row) => row.id));
  return preferredIds.size === 1 ? preferred[0].candidate : null;
}
__name(matchRegionalMusicCanonicalTrack, "matchRegionalMusicCanonicalTrack");
async function rows(db, sql, bindings = []) {
  if (!db?.prepare) return [];
  const statement = bindings.length ? db.prepare(sql).bind(...bindings) : db.prepare(sql);
  if (typeof statement?.all !== "function") return [];
  const result = await statement.all();
  return Array.isArray(result?.results) ? result.results : [];
}
__name(rows, "rows");
function cacheFor(cache, env) {
  let value = cache.get(env);
  if (!value) {
    value = /* @__PURE__ */ new Map();
    cache.set(env, value);
  }
  return value;
}
__name(cacheFor, "cacheFor");
function artistDefinitions(service) {
  return service === "youtube_music" ? YOUTUBE_MUSIC_ARTISTS : REGIONAL_MUSIC_ARTISTS;
}
__name(artistDefinitions, "artistDefinitions");
function artistAliases(service, canonicalArtist) {
  const definition = artistDefinitions(service)[canonicalArtist];
  if (!definition) return [];
  return [...new Set([
    definition.displayName,
    ...definition.aliases || [],
    ...EXTRA_ARTIST_ALIASES[canonicalArtist] || []
  ].map(text).filter(Boolean))];
}
__name(artistAliases, "artistAliases");
function normalizedIdentity(value) {
  return text(value)?.normalize("NFKC").toLocaleLowerCase("ja-JP") || "";
}
__name(normalizedIdentity, "normalizedIdentity");
function artistContainsAlias(artist, aliases) {
  const normalizedArtist = normalizedIdentity(artist);
  return normalizedArtist && aliases.some((alias) => normalizedArtist.includes(normalizedIdentity(alias)));
}
__name(artistContainsAlias, "artistContainsAlias");
async function loadExactCatalog(env, service, canonicalArtist) {
  if (!env?.MINUTE_DB?.prepare) return [];
  const aliases = artistAliases(service, canonicalArtist);
  if (!aliases.length) return [];
  const cache = cacheFor(catalogCache, env);
  const cacheKey = canonicalArtist;
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const placeholders = aliases.map(() => "?").join(",");
  const result = await rows(env.MINUTE_DB, `SELECT id,title,artist,isrc,spotify_id
    FROM sh_tracks
    WHERE title IS NOT NULL AND artist IS NOT NULL
      AND TRIM(artist) COLLATE NOCASE IN (${placeholders})
    ORDER BY id ASC`, aliases);
  cache.set(cacheKey, result);
  return result;
}
__name(loadExactCatalog, "loadExactCatalog");
async function loadTitleFallbackCatalog(env, service, canonicalArtist, providerTitle) {
  if (!env?.MINUTE_DB?.prepare) return [];
  const aliases = artistAliases(service, canonicalArtist);
  const titleVariants = titleLookupVariants(providerTitle);
  if (!aliases.length || !titleVariants.length) return [];
  const cache = cacheFor(titleFallbackCache, env);
  const cacheKey = `${service}:${canonicalArtist}:${titleVariants.join("|")}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const placeholders = titleVariants.map(() => "?").join(",");
  const candidates2 = await rows(env.MINUTE_DB, `SELECT id,title,artist,isrc,spotify_id
    FROM sh_tracks
    WHERE title IS NOT NULL AND artist IS NOT NULL
      AND TRIM(title) COLLATE NOCASE IN (${placeholders})
    ORDER BY id ASC`, titleVariants);
  const result = candidates2.filter((candidate) => artistContainsAlias(candidate?.artist, aliases));
  cache.set(cacheKey, result);
  return result;
}
__name(loadTitleFallbackCatalog, "loadTitleFallbackCatalog");
async function backfillKnownRegionalRows(env, service, canonicalArtist, candidates2) {
  if (!env?.OTHER_DB?.prepare || env.REGIONAL_MUSIC_SNAPSHOT_STORE) return;
  const cache = cacheFor(backfillCache, env);
  const cacheKey = `${service}:${canonicalArtist}`;
  if (cache.has(cacheKey)) return;
  cache.set(cacheKey, true);
  const unresolved = await rows(env.OTHER_DB, `SELECT service_track_id,title
    FROM regional_music_tracks
    WHERE service=? AND canonical_artist=? AND canonical_track_id IS NULL
      AND title IS NOT NULL
    ORDER BY last_seen_at DESC
    LIMIT ${BACKFILL_LIMIT}`, [service, canonicalArtist]);
  const updates = [];
  for (const row of unresolved) {
    const match = matchRegionalMusicCanonicalTrack(row?.title, candidates2);
    const trackId = safePositiveIntegerOrNull(match?.id);
    const sourceTrackId = text(row?.service_track_id);
    if (trackId == null || !sourceTrackId) continue;
    updates.push(env.OTHER_DB.prepare(`UPDATE regional_music_tracks
      SET canonical_track_id=?
      WHERE service=? AND service_track_id=? AND canonical_track_id IS NULL`).bind(trackId, service, sourceTrackId));
  }
  if (!updates.length) return;
  if (typeof env.OTHER_DB.batch === "function") {
    for (let offset = 0; offset < updates.length; offset += UPDATE_BATCH_SIZE) {
      await env.OTHER_DB.batch(updates.slice(offset, offset + UPDATE_BATCH_SIZE));
    }
    return;
  }
  for (const statement of updates) await statement.run();
}
__name(backfillKnownRegionalRows, "backfillKnownRegionalRows");
async function resolveRegionalMusicCanonicalTrack(env, value = {}) {
  const existingTrackId = safePositiveIntegerOrNull(value?.track_id ?? value?.canonical_track_id);
  if (existingTrackId != null) {
    return { ...value, track_id: existingTrackId, canonical_track_id: existingTrackId };
  }
  const service = String(value?.service || "");
  if (!regionalMusicService(service)) return value;
  const canonicalArtist = String(value?.canonical_artist || "");
  if (!artistDefinitions(service)[canonicalArtist] || !text(value?.title)) return value;
  let candidates2 = await loadExactCatalog(env, service, canonicalArtist);
  let match = matchRegionalMusicCanonicalTrack(value.title, candidates2);
  if (!match) {
    const titleCandidates = await loadTitleFallbackCatalog(env, service, canonicalArtist, value.title);
    if (titleCandidates.length) {
      candidates2 = [...candidates2, ...titleCandidates];
      match = matchRegionalMusicCanonicalTrack(value.title, titleCandidates);
    }
  }
  if (!candidates2.length) return value;
  await backfillKnownRegionalRows(env, service, canonicalArtist, candidates2);
  const canonicalTrackId2 = safePositiveIntegerOrNull(match?.id);
  return canonicalTrackId2 == null ? value : { ...value, track_id: canonicalTrackId2, canonical_track_id: canonicalTrackId2 };
}
__name(resolveRegionalMusicCanonicalTrack, "resolveRegionalMusicCanonicalTrack");

// src/regional-music-store.js
function regionalMusicSnapshotDate(observedAt) {
  const timestamp = Number(observedAt) || Date.now();
  return new Date(timestamp + 9 * 60 * 60 * 1e3).toISOString().slice(0, 10);
}
__name(regionalMusicSnapshotDate, "regionalMusicSnapshotDate");
function dbOf(env) {
  if (!env?.OTHER_DB?.prepare) throw new Error("OTHER_DB binding is required");
  return env.OTHER_DB;
}
__name(dbOf, "dbOf");
function count(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
}
__name(count, "count");
function positive(value) {
  const n = count(value);
  return n && n > 0 ? n : null;
}
__name(positive, "positive");
function canonicalTrackId(value) {
  return positive(value?.track_id ?? value?.canonical_track_id);
}
__name(canonicalTrackId, "canonicalTrackId");
async function saveRegionalArtist(env, value) {
  if (env.REGIONAL_MUSIC_SNAPSHOT_STORE) return env.REGIONAL_MUSIC_SNAPSHOT_STORE("artists", value);
  const observedAt = Number(value.observed_at) || Date.now();
  const db = dbOf(env);
  await db.prepare(`INSERT INTO regional_music_artist_profiles(
    service,canonical_artist,service_artist_id,display_name,profile_url,first_seen_at,last_seen_at
  ) VALUES(?,?,?,?,?,?,?) ON CONFLICT(service,canonical_artist) DO UPDATE SET
    service_artist_id=excluded.service_artist_id,
    display_name=COALESCE(excluded.display_name,display_name),
    profile_url=COALESCE(excluded.profile_url,profile_url),
    last_seen_at=excluded.last_seen_at
  WHERE (excluded.service_artist_id) IS NOT regional_music_artist_profiles.service_artist_id
    OR (COALESCE(excluded.display_name,display_name)) IS NOT regional_music_artist_profiles.display_name
    OR (COALESCE(excluded.profile_url,profile_url)) IS NOT regional_music_artist_profiles.profile_url
    OR (excluded.last_seen_at) IS NOT regional_music_artist_profiles.last_seen_at`).bind(
    value.service,
    value.canonical_artist,
    value.service_artist_id,
    value.display_name ?? null,
    value.profile_url ?? null,
    observedAt,
    observedAt
  ).run();
  const snapshotDate = value.snapshot_date || regionalMusicSnapshotDate(observedAt);
  await db.prepare(`INSERT INTO regional_music_artist_daily(
    snapshot_date,service,canonical_artist,observed_at,followers,likes,monthly_audience,total_views
  ) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(snapshot_date,service,canonical_artist) DO UPDATE SET
    observed_at=excluded.observed_at,
    followers=COALESCE(excluded.followers,followers),
    likes=COALESCE(excluded.likes,likes),
    monthly_audience=COALESCE(excluded.monthly_audience,monthly_audience),
    total_views=COALESCE(excluded.total_views,total_views)
  WHERE (excluded.observed_at) IS NOT regional_music_artist_daily.observed_at
    OR (COALESCE(excluded.followers,followers)) IS NOT regional_music_artist_daily.followers
    OR (COALESCE(excluded.likes,likes)) IS NOT regional_music_artist_daily.likes
    OR (COALESCE(excluded.monthly_audience,monthly_audience)) IS NOT regional_music_artist_daily.monthly_audience
    OR (COALESCE(excluded.total_views,total_views)) IS NOT regional_music_artist_daily.total_views`).bind(
    snapshotDate,
    value.service,
    value.canonical_artist,
    observedAt,
    count(value.followers),
    count(value.likes),
    count(value.monthly_audience),
    count(value.total_views)
  ).run();
}
__name(saveRegionalArtist, "saveRegionalArtist");
async function saveRegionalTrack(env, value) {
  value = await resolveRegionalMusicCanonicalTrack(env, value);
  const trackId = canonicalTrackId(value);
  value = trackId == null ? value : { ...value, track_id: trackId, canonical_track_id: trackId };
  if (env.REGIONAL_MUSIC_SNAPSHOT_STORE) return env.REGIONAL_MUSIC_SNAPSHOT_STORE("tracks", value);
  const observedAt = Number(value.observed_at) || Date.now();
  const db = dbOf(env);
  await db.prepare(`INSERT INTO regional_music_tracks(
    service,service_track_id,service_artist_id,canonical_artist,canonical_track_id,
    title,album_name,track_url,first_seen_at,last_seen_at
  ) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(service,service_track_id) DO UPDATE SET
    service_artist_id=COALESCE(excluded.service_artist_id,service_artist_id),
    canonical_artist=COALESCE(excluded.canonical_artist,canonical_artist),
    canonical_track_id=COALESCE(excluded.canonical_track_id,canonical_track_id),
    title=COALESCE(excluded.title,title),
    album_name=COALESCE(excluded.album_name,album_name),
    track_url=COALESCE(excluded.track_url,track_url),
    last_seen_at=excluded.last_seen_at
  WHERE (COALESCE(excluded.service_artist_id,service_artist_id)) IS NOT regional_music_tracks.service_artist_id
    OR (COALESCE(excluded.canonical_artist,canonical_artist)) IS NOT regional_music_tracks.canonical_artist
    OR (COALESCE(excluded.canonical_track_id,canonical_track_id)) IS NOT regional_music_tracks.canonical_track_id
    OR (COALESCE(excluded.title,title)) IS NOT regional_music_tracks.title
    OR (COALESCE(excluded.album_name,album_name)) IS NOT regional_music_tracks.album_name
    OR (COALESCE(excluded.track_url,track_url)) IS NOT regional_music_tracks.track_url
    OR (excluded.last_seen_at) IS NOT regional_music_tracks.last_seen_at`).bind(
    value.service,
    value.service_track_id,
    value.service_artist_id ?? null,
    value.canonical_artist ?? null,
    trackId,
    value.title ?? null,
    value.album_name ?? null,
    value.track_url ?? null,
    observedAt,
    observedAt
  ).run();
  const snapshotDate = value.snapshot_date || regionalMusicSnapshotDate(observedAt);
  await db.prepare(`INSERT INTO regional_music_track_daily(
    snapshot_date,service,service_track_id,observed_at,plays,listeners,likes,comments,popularity_rank,track_id
  ) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(snapshot_date,service,service_track_id) DO UPDATE SET
    track_id=COALESCE(excluded.track_id,track_id),
    observed_at=excluded.observed_at,
    plays=COALESCE(excluded.plays,plays),
    listeners=COALESCE(excluded.listeners,listeners),
    likes=COALESCE(excluded.likes,likes),
    comments=COALESCE(excluded.comments,comments),
    popularity_rank=COALESCE(excluded.popularity_rank,popularity_rank)
  WHERE (COALESCE(excluded.track_id,track_id)) IS NOT regional_music_track_daily.track_id
    OR (excluded.observed_at) IS NOT regional_music_track_daily.observed_at
    OR (COALESCE(excluded.plays,plays)) IS NOT regional_music_track_daily.plays
    OR (COALESCE(excluded.listeners,listeners)) IS NOT regional_music_track_daily.listeners
    OR (COALESCE(excluded.likes,likes)) IS NOT regional_music_track_daily.likes
    OR (COALESCE(excluded.comments,comments)) IS NOT regional_music_track_daily.comments
    OR (COALESCE(excluded.popularity_rank,popularity_rank)) IS NOT regional_music_track_daily.popularity_rank`).bind(
    snapshotDate,
    value.service,
    value.service_track_id,
    observedAt,
    count(value.plays),
    count(value.listeners),
    count(value.likes),
    count(value.comments),
    positive(value.popularity_rank),
    trackId
  ).run();
  if (positive(value.popularity_rank) && value.canonical_artist) {
    const source = value.popularity_rank_source || "provider_popularity_order";
    if (!["provider_rank", "provider_popularity_order", "artist_page_order"].includes(source)) throw new Error("Unknown popularity rank source");
    await db.prepare(`INSERT INTO regional_music_artist_track_order(
      snapshot_date,service,canonical_artist,service_artist_id,service_track_id,observed_at,position,rank_source,track_id
    ) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(snapshot_date,service,canonical_artist,service_track_id) DO UPDATE SET
      service_artist_id=COALESCE(excluded.service_artist_id,service_artist_id),
      track_id=COALESCE(excluded.track_id,track_id),
      observed_at=excluded.observed_at,position=excluded.position,rank_source=excluded.rank_source
  WHERE (COALESCE(excluded.service_artist_id,service_artist_id)) IS NOT regional_music_artist_track_order.service_artist_id
    OR (COALESCE(excluded.track_id,track_id)) IS NOT regional_music_artist_track_order.track_id
    OR (excluded.observed_at) IS NOT regional_music_artist_track_order.observed_at
    OR (excluded.position) IS NOT regional_music_artist_track_order.position
    OR (excluded.rank_source) IS NOT regional_music_artist_track_order.rank_source`).bind(
      snapshotDate,
      value.service,
      value.canonical_artist,
      value.service_artist_id ?? null,
      value.service_track_id,
      observedAt,
      positive(value.popularity_rank),
      source,
      trackId
    ).run();
  }
}
__name(saveRegionalTrack, "saveRegionalTrack");
async function saveRegionalRelease(env, value) {
  if (env.REGIONAL_MUSIC_SNAPSHOT_STORE) return env.REGIONAL_MUSIC_SNAPSHOT_STORE("releases", value);
  const observedAt = Number(value.observed_at) || Date.now();
  return dbOf(env).prepare(`INSERT INTO regional_music_releases(
    service,service_release_id,canonical_artist,title,release_type,release_year,release_url,first_seen_at,last_seen_at
  ) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(service,service_release_id) DO UPDATE SET
    canonical_artist=excluded.canonical_artist,
    title=COALESCE(excluded.title,title),
    release_type=CASE WHEN excluded.release_type='unknown' THEN release_type ELSE excluded.release_type END,
    release_year=COALESCE(excluded.release_year,release_year),
    release_url=COALESCE(excluded.release_url,release_url),
    last_seen_at=excluded.last_seen_at
  WHERE (excluded.canonical_artist) IS NOT regional_music_releases.canonical_artist
    OR (COALESCE(excluded.title,title)) IS NOT regional_music_releases.title
    OR (CASE WHEN excluded.release_type='unknown' THEN release_type ELSE excluded.release_type END) IS NOT regional_music_releases.release_type
    OR (COALESCE(excluded.release_year,release_year)) IS NOT regional_music_releases.release_year
    OR (COALESCE(excluded.release_url,release_url)) IS NOT regional_music_releases.release_url
    OR (excluded.last_seen_at) IS NOT regional_music_releases.last_seen_at`).bind(
    value.service,
    value.service_release_id,
    value.canonical_artist,
    value.title ?? null,
    value.release_type || "unknown",
    positive(value.release_year),
    value.release_url ?? null,
    observedAt,
    observedAt
  ).run();
}
__name(saveRegionalRelease, "saveRegionalRelease");
async function saveRegionalPlaylist(env, value) {
  if (env.REGIONAL_MUSIC_SNAPSHOT_STORE) return env.REGIONAL_MUSIC_SNAPSHOT_STORE("playlists", value);
  const observedAt = Number(value.observed_at) || Date.now();
  const db = dbOf(env);
  await db.prepare(`INSERT INTO regional_music_playlists(
    service,service_playlist_id,playlist_name,playlist_url,playlist_type,owner_name,first_seen_at,last_seen_at
  ) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(service,service_playlist_id) DO UPDATE SET
    playlist_name=COALESCE(excluded.playlist_name,playlist_name),
    playlist_url=COALESCE(excluded.playlist_url,playlist_url),
    playlist_type=CASE WHEN excluded.playlist_type='unknown' THEN playlist_type ELSE excluded.playlist_type END,
    owner_name=COALESCE(excluded.owner_name,owner_name),
    last_seen_at=excluded.last_seen_at
  WHERE (COALESCE(excluded.playlist_name,playlist_name)) IS NOT regional_music_playlists.playlist_name
    OR (COALESCE(excluded.playlist_url,playlist_url)) IS NOT regional_music_playlists.playlist_url
    OR (CASE WHEN excluded.playlist_type='unknown' THEN playlist_type ELSE excluded.playlist_type END) IS NOT regional_music_playlists.playlist_type
    OR (COALESCE(excluded.owner_name,owner_name)) IS NOT regional_music_playlists.owner_name
    OR (excluded.last_seen_at) IS NOT regional_music_playlists.last_seen_at`).bind(
    value.service,
    value.service_playlist_id,
    value.playlist_name ?? null,
    value.playlist_url ?? null,
    value.playlist_type || "unknown",
    value.owner_name ?? null,
    observedAt,
    observedAt
  ).run();
}
__name(saveRegionalPlaylist, "saveRegionalPlaylist");
async function saveRegionalPlaylistSnapshot(env, value) {
  if (env.REGIONAL_MUSIC_SNAPSHOT_STORE) return env.REGIONAL_MUSIC_SNAPSHOT_STORE("playlist_snapshots", value);
  const observedAt = Number(value.observed_at) || Date.now();
  const snapshotDate = value.snapshot_date || regionalMusicSnapshotDate(observedAt);
  return dbOf(env).prepare(`INSERT INTO regional_music_playlist_snapshots(
    snapshot_date,service,service_playlist_id,observed_at,item_count
  ) VALUES(?,?,?,?,?) ON CONFLICT(snapshot_date,service,service_playlist_id) DO UPDATE SET
    observed_at=excluded.observed_at,
    item_count=excluded.item_count
  WHERE (excluded.observed_at) IS NOT regional_music_playlist_snapshots.observed_at
    OR (excluded.item_count) IS NOT regional_music_playlist_snapshots.item_count`).bind(snapshotDate, value.service, value.service_playlist_id, observedAt, count(value.item_count) ?? 0).run();
}
__name(saveRegionalPlaylistSnapshot, "saveRegionalPlaylistSnapshot");
async function saveRegionalPlaylistMembership(env, value) {
  if (env.REGIONAL_MUSIC_SNAPSHOT_STORE) return env.REGIONAL_MUSIC_SNAPSHOT_STORE("playlist_memberships", value);
  const observedAt = Number(value.observed_at) || Date.now();
  const snapshotDate = value.snapshot_date || regionalMusicSnapshotDate(observedAt);
  const db = dbOf(env);
  const trackId = canonicalTrackId(value);
  return db.prepare(`INSERT INTO regional_music_playlist_memberships(
    snapshot_date,service,service_playlist_id,service_track_id,observed_at,position,track_id
  ) VALUES(?,?,?,?,?,?,COALESCE(?,(
    SELECT canonical_track_id FROM regional_music_tracks
    WHERE service=? AND service_track_id=?
    LIMIT 1
  ))) ON CONFLICT(snapshot_date,service,service_playlist_id,service_track_id) DO UPDATE SET
    track_id=COALESCE(excluded.track_id,track_id),
    observed_at=excluded.observed_at,
    position=COALESCE(excluded.position,position)
  WHERE (COALESCE(excluded.track_id,track_id)) IS NOT regional_music_playlist_memberships.track_id
    OR (excluded.observed_at) IS NOT regional_music_playlist_memberships.observed_at
    OR (COALESCE(excluded.position,position)) IS NOT regional_music_playlist_memberships.position`).bind(
    snapshotDate,
    value.service,
    value.service_playlist_id,
    value.service_track_id,
    observedAt,
    positive(value.position),
    trackId,
    value.service,
    value.service_track_id
  ).run();
}
__name(saveRegionalPlaylistMembership, "saveRegionalPlaylistMembership");
async function saveRegionalCollectorState(env, value) {
  if (env.REGIONAL_MUSIC_SNAPSHOT_STORE) return env.REGIONAL_MUSIC_SNAPSHOT_STORE("state", value);
  const updatedAt = Number(value.updated_at) || Date.now();
  return dbOf(env).prepare(`INSERT INTO regional_music_collector_state(
    service,status,last_attempt_at,last_success_at,last_error_class,last_error_message,entity_counts_json,updated_at
  ) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(service) DO UPDATE SET
    status=excluded.status,
    last_attempt_at=excluded.last_attempt_at,
    last_success_at=COALESCE(excluded.last_success_at,last_success_at),
    last_error_class=excluded.last_error_class,
    last_error_message=excluded.last_error_message,
    entity_counts_json=excluded.entity_counts_json,
    updated_at=excluded.updated_at
  WHERE (excluded.status) IS NOT regional_music_collector_state.status
    OR (excluded.last_attempt_at) IS NOT regional_music_collector_state.last_attempt_at
    OR (COALESCE(excluded.last_success_at,last_success_at)) IS NOT regional_music_collector_state.last_success_at
    OR (excluded.last_error_class) IS NOT regional_music_collector_state.last_error_class
    OR (excluded.last_error_message) IS NOT regional_music_collector_state.last_error_message
    OR (excluded.entity_counts_json) IS NOT regional_music_collector_state.entity_counts_json
    OR (excluded.updated_at) IS NOT regional_music_collector_state.updated_at`).bind(
    value.service,
    value.status,
    value.last_attempt_at ?? updatedAt,
    value.last_success_at ?? null,
    value.last_error_class ?? null,
    value.last_error_message ?? null,
    JSON.stringify(value.entity_counts || {}),
    updatedAt
  ).run();
}
__name(saveRegionalCollectorState, "saveRegionalCollectorState");
async function finishRegionalCollection(env, { service, observedAt, failures, useful, counts }) {
  const status = failures.length === 0 ? "ok" : useful ? "degraded" : "error";
  await saveRegionalCollectorState(env, {
    service,
    status,
    last_attempt_at: observedAt,
    last_success_at: useful ? observedAt : null,
    last_error_class: failures.length ? "collection_error" : null,
    last_error_message: failures.length ? JSON.stringify(failures).slice(0, 1e3) : null,
    entity_counts: { ...counts, failures: failures.length },
    updated_at: observedAt
  });
  return status;
}
__name(finishRegionalCollection, "finishRegionalCollection");

// src/regional-music-kkbox.js
var KKBOX_JAPANESE_CATEGORY = "308";
var KKBOX_REQUEST_DELAY_MS = 250;
var KKBOX_CHARTS = Object.freeze(
  ["tw", "hk"].flatMap((territory) => ["daily", "weekly"].flatMap((period) => ["song", "newrelease"].map((type) => Object.freeze({ territory, period, type }))))
);
function normalize(value) {
  return String(value || "").normalize("NFKC").trim().toLocaleLowerCase("en-US").replace(/[\s,、，/／・･._-]+/g, "");
}
__name(normalize, "normalize");
var artistMatchers = Object.freeze(
  Object.entries(REGIONAL_MUSIC_ARTISTS).flatMap(([canonicalArtist, definition]) => definition.aliases.map((alias) => Object.freeze({
    canonical_artist: canonicalArtist,
    alias: normalize(alias)
  })))
);
function canonicalKkboxArtists(value) {
  const text2 = normalize(value);
  if (!text2) return [];
  return [...new Set(artistMatchers.filter((item) => text2.includes(item.alias)).map((item) => item.canonical_artist))];
}
__name(canonicalKkboxArtists, "canonicalKkboxArtists");
function kkboxChartId({ territory, period, type }) {
  return `chart:${KKBOX_JAPANESE_CATEGORY}:${territory}:${period}:${type}`;
}
__name(kkboxChartId, "kkboxChartId");
function kkboxChartPageUrl({ territory, period, type }) {
  return `https://kma.kkbox.com/charts/${period}/${type}?cate=${KKBOX_JAPANESE_CATEGORY}&lang=tc&terr=${territory}`;
}
__name(kkboxChartPageUrl, "kkboxChartPageUrl");
function kkboxChartApiUrl({ territory, period, type, date = null, limit = 100 }) {
  const params = new URLSearchParams({
    category: KKBOX_JAPANESE_CATEGORY,
    lang: "tc",
    limit: String(limit),
    terr: territory,
    type
  });
  if (date) params.set("date", String(date).slice(0, 10));
  return `https://kma.kkbox.com/charts/api/v1/${period}?${params}`;
}
__name(kkboxChartApiUrl, "kkboxChartApiUrl");
function positiveInteger(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.trunc(number) : null;
}
__name(positiveInteger, "positiveInteger");
function parseKkboxChartPayload(payload, chart) {
  if (!payload || String(payload.code ?? "0") !== "0") {
    throw new Error(`KKBOX API code ${payload?.code ?? "missing"}${payload?.message ? `: ${payload.message}` : ""}`);
  }
  const providerDate = String(payload?.data?.date || "").slice(0, 10) || null;
  const rawRows = payload?.data?.charts?.[chart.type];
  const rows3 = Array.isArray(rawRows) ? rawRows : [];
  const entries = [];
  for (const row of rows3) {
    const trackId = String(row?.song_id || "").trim();
    const rank = positiveInteger(row?.rankings?.this_period ?? row?.ranking ?? row?.rank);
    if (!trackId || !rank) continue;
    const artistName = String(row?.artist_name || "").trim();
    const artistRoles = String(row?.artist_roles || "").trim();
    const canonicalArtists = canonicalKkboxArtists(`${artistName} ${artistRoles}`);
    if (!canonicalArtists.length) continue;
    entries.push({
      track_id: trackId,
      rank,
      previous_rank: positiveInteger(row?.rankings?.last_period),
      title: row?.song_name ?? null,
      artist_name: artistName || null,
      artist_roles: artistRoles || null,
      album_name: row?.album_name ?? null,
      track_url: row?.song_url ?? null,
      artist_url: row?.artist_url ?? null,
      album_url: row?.album_url ?? null,
      release_date: Number.isFinite(Number(row?.release_date)) ? Number(row.release_date) : null,
      canonical_artists: canonicalArtists
    });
  }
  return {
    provider_date: providerDate,
    source_rows: rows3.length,
    entries: entries.sort((a, b) => a.rank - b.rank || String(a.title || "").localeCompare(String(b.title || "")))
  };
}
__name(parseKkboxChartPayload, "parseKkboxChartPayload");
async function sleep(ms) {
  if (ms > 0) await new Promise((resolve) => setTimeout(resolve, ms));
}
__name(sleep, "sleep");
function retryAfterMs(response, attempt) {
  const retryAfter = Number(response?.headers?.get?.("retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(6e4, retryAfter * 1e3);
  return [2e3, 5e3, 12e3, 25e3][attempt] || 25e3;
}
__name(retryAfterMs, "retryAfterMs");
async function fetchKkboxChart(chart, {
  date = null,
  fetchImpl = fetch,
  sleepImpl = sleep,
  retries = 3
} = {}) {
  const url = kkboxChartApiUrl({ ...chart, date });
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        headers: {
          accept: "application/json,text/plain,*/*",
          "accept-language": "zh-TW,zh;q=0.9,en;q=0.7,ja;q=0.6",
          "user-agent": "Mozilla/5.0 compatible; skrzk-pages-kkbox/1.0",
          referer: "https://kma.kkbox.com/"
        },
        signal: AbortSignal.timeout(25e3)
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`KKBOX HTTP ${response.status}`);
        if (attempt < retries) {
          await sleepImpl(retryAfterMs(response, attempt));
          continue;
        }
        throw lastError;
      }
      if (!response.ok) throw new Error(`KKBOX HTTP ${response.status}`);
      const payload = await response.json();
      return {
        ...parseKkboxChartPayload(payload, chart),
        requested_date: date ? String(date).slice(0, 10) : null,
        source_url: url,
        status: response.status
      };
    } catch (error) {
      lastError = error;
      if (attempt < retries && error?.name !== "AbortError") {
        await sleepImpl([1e3, 2500, 6e3][attempt] || 6e3);
        continue;
      }
      throw error;
    }
  }
  throw lastError || new Error("KKBOX request failed");
}
__name(fetchKkboxChart, "fetchKkboxChart");
function playlistName(chart) {
  const territory = chart.territory === "tw" ? "\u53F0\u6E7E" : "\u9999\u6E2F";
  const period = chart.period === "daily" ? "\u65E5\u6B21" : "\u9031\u6B21";
  const type = chart.type === "newrelease" ? "\u65B0\u66F2" : "\u697D\u66F2";
  return `KKBOX ${territory} \u65E5\u8A9E${type}${period}\u699C`;
}
__name(playlistName, "playlistName");
async function saveChart(env, chart, result, observedAt) {
  const playlistId = kkboxChartId(chart);
  await saveRegionalPlaylist(env, {
    service: "kkbox",
    service_playlist_id: playlistId,
    playlist_name: playlistName(chart),
    playlist_url: kkboxChartPageUrl(chart),
    playlist_type: "chart",
    owner_name: "KKBOX",
    territory: chart.territory,
    chart_period: chart.period,
    chart_type: chart.type,
    category: KKBOX_JAPANESE_CATEGORY,
    provider_date: result.provider_date,
    requested_date: result.provider_date,
    source_rows: result.source_rows,
    observed_at: observedAt
  });
  await saveRegionalPlaylistSnapshot(env, {
    service: "kkbox",
    service_playlist_id: playlistId,
    item_count: result.entries.length,
    source_item_count: result.source_rows,
    provider_date: result.provider_date,
    observed_at: observedAt
  });
  for (const entry of result.entries) {
    const canonicalArtist = entry.canonical_artists.length === 1 ? entry.canonical_artists[0] : null;
    await saveRegionalTrack(env, {
      service: "kkbox",
      service_track_id: entry.track_id,
      canonical_artist: canonicalArtist,
      canonical_artists: entry.canonical_artists,
      title: entry.title,
      artist_name: entry.artist_name,
      artist_roles: entry.artist_roles,
      album_name: entry.album_name,
      track_url: entry.track_url,
      release_date: entry.release_date,
      observed_at: observedAt
    });
    await saveRegionalPlaylistMembership(env, {
      service: "kkbox",
      service_playlist_id: playlistId,
      service_track_id: entry.track_id,
      position: entry.rank,
      previous_position: entry.previous_rank,
      canonical_artists: entry.canonical_artists,
      artist_name: entry.artist_name,
      artist_roles: entry.artist_roles,
      provider_date: result.provider_date,
      territory: chart.territory,
      chart_period: chart.period,
      chart_type: chart.type,
      observed_at: observedAt
    });
  }
}
__name(saveChart, "saveChart");
async function collectKkbox(env, observedAt = Date.now(), fetchImpl = fetch, { requestDelayMs = KKBOX_REQUEST_DELAY_MS, sleepImpl = sleep } = {}) {
  const failures = [];
  let charts = 0;
  let tracks = 0;
  let memberships = 0;
  const uniqueTracks = /* @__PURE__ */ new Set();
  for (let index = 0; index < KKBOX_CHARTS.length; index += 1) {
    const chart = KKBOX_CHARTS[index];
    try {
      const result = await fetchKkboxChart(chart, { fetchImpl, sleepImpl });
      await saveChart(env, chart, result, observedAt);
      charts += 1;
      memberships += result.entries.length;
      result.entries.forEach((entry) => uniqueTracks.add(entry.track_id));
    } catch (error) {
      failures.push({
        territory: chart.territory,
        period: chart.period,
        type: chart.type,
        error: String(error?.message || error)
      });
    }
    if (index + 1 < KKBOX_CHARTS.length) await sleepImpl(requestDelayMs);
  }
  tracks = uniqueTracks.size;
  const status = await finishRegionalCollection(env, {
    service: "kkbox",
    observedAt,
    failures,
    useful: charts,
    counts: { charts, tracks, playlist_memberships: memberships }
  });
  return {
    service: "kkbox",
    status,
    charts,
    tracks,
    playlist_memberships: memberships,
    failures
  };
}
__name(collectKkbox, "collectKkbox");

// src/regional-music-html.js
var ENTITIES = Object.freeze({
  "&nbsp;": " ",
  "&amp;": "&",
  "&quot;": '"',
  "&#39;": "'",
  "&lt;": "<",
  "&gt;": ">"
});
function decodeBasicHtml(value) {
  return String(value || "").replace(/&(nbsp|amp|quot|#39|lt|gt);/g, (entity) => ENTITIES[entity] || entity).replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)));
}
__name(decodeBasicHtml, "decodeBasicHtml");
function visibleHtmlText(html) {
  return decodeBasicHtml(String(html || "").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}
__name(visibleHtmlText, "visibleHtmlText");
function parseCompactCount(value) {
  const match = String(value || "").trim().match(/^([0-9][0-9,.]*)([KMB])?$/i);
  if (!match) return null;
  const number = Number(match[1].replaceAll(",", ""));
  if (!Number.isFinite(number) || number < 0) return null;
  const multiplier = { K: 1e3, M: 1e6, B: 1e9 }[String(match[2] || "").toUpperCase()] || 1;
  return Math.round(number * multiplier);
}
__name(parseCompactCount, "parseCompactCount");

// src/regional-music-kugou.js
var KUGOU_ARTIST_PAGES = Object.freeze({
  sakurazaka46: { id: "5317322", url: "https://pcretry.kugou.com/yueku/v8/singer/home/5317322-0-6-r.html" },
  hinatazaka46: { id: "798934", url: "https://pcretry.kugou.com/yueku/v8/singer/home/798934-0-6-r.html" },
  nogizaka46: { id: "84243", url: "https://pcretry.kugou.com/yueku/v8/singer/home/84243-0-6-n.html" }
});
function normalize2(value) {
  return String(value || "").normalize("NFKC").toLocaleLowerCase("en-US").replace(/\s+/g, "");
}
__name(normalize2, "normalize");
function entryArtists(entry) {
  const names = [
    entry?.singername,
    entry?.SingerName,
    entry?.author_name,
    entry?.AuthorName
  ].filter(Boolean);
  if (Array.isArray(entry?.authors)) {
    for (const author of entry.authors) if (author?.author_name || author?.name) names.push(author.author_name || author.name);
  }
  return names;
}
__name(entryArtists, "entryArtists");
function entryAuthorId(entry) {
  const direct = entry?.author_id ?? entry?.AuthorId ?? entry?.singer_id ?? entry?.SingerId;
  if (direct != null && String(direct) !== "0") return String(direct);
  const authors = Array.isArray(entry?.authors) ? entry.authors : [];
  const nested = authors.find((author) => author?.author_id || author?.id);
  return nested ? String(nested.author_id || nested.id) : null;
}
__name(entryAuthorId, "entryAuthorId");
function entryTrackId(entry) {
  const stable = entry?.album_audio_id ?? entry?.audio_id ?? entry?.Audioid ?? entry?.audioid;
  if (stable != null && String(stable)) return String(stable);
  const hash = entry?.hash || entry?.FileHash || entry?.filehash;
  return hash ? `hash:${String(hash).toUpperCase()}` : null;
}
__name(entryTrackId, "entryTrackId");
function entryTitle(entry) {
  return entry?.songname || entry?.SongName || entry?.song_name || entry?.FileName || entry?.filename || null;
}
__name(entryTitle, "entryTitle");
function parseKugouSearchTracks(payload, aliases) {
  const list = payload?.data?.info || payload?.data?.lists || payload?.data?.list || [];
  if (!Array.isArray(list)) return [];
  const wanted = aliases.map(normalize2);
  const output = [];
  const seen = /* @__PURE__ */ new Set();
  for (const entry of list) {
    const artistNames = entryArtists(entry).flatMap((name) => name.split(/[、,&]/)).map(normalize2);
    if (!artistNames.some((name) => wanted.some((alias) => name === alias))) continue;
    const trackId = entryTrackId(entry);
    if (!trackId || seen.has(trackId)) continue;
    seen.add(trackId);
    const hash = entry?.hash || entry?.FileHash || entry?.filehash || null;
    output.push({
      track_id: trackId,
      title: entryTitle(entry),
      album_name: entry?.album_name || entry?.AlbumName || entry?.albumname || null,
      author_id: entryAuthorId(entry),
      hash: hash ? String(hash) : null
    });
  }
  return output;
}
__name(parseKugouSearchTracks, "parseKugouSearchTracks");
async function collectKugouMusic(env, observedAt = Date.now(), fetchImpl = fetch) {
  const failures = [];
  let artists = 0;
  let tracks = 0;
  for (const [canonicalArtist, artist] of Object.entries(REGIONAL_MUSIC_ARTISTS)) {
    try {
      const profile = KUGOU_ARTIST_PAGES[canonicalArtist];
      const response = await fetchImpl(profile.url, { headers: { accept: "text/html" } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const entries = parseKugouArtistPage(await response.text(), artist.aliases).map((entry) => ({ ...entry, author_id: profile.id }));
      if (!entries.length) throw new Error("public artist catalog returned no verified tracks");
      const authorId = profile.id;
      if (authorId) {
        await saveRegionalArtist(env, {
          service: "kugou_music",
          canonical_artist: canonicalArtist,
          service_artist_id: authorId,
          display_name: artist.aliases[1],
          profile_url: profile.url,
          observed_at: observedAt
        });
        artists += 1;
      }
      for (const [index, entry] of entries.entries()) {
        await saveRegionalTrack(env, {
          service: "kugou_music",
          service_track_id: entry.track_id,
          service_artist_id: entry.author_id || authorId,
          canonical_artist: canonicalArtist,
          title: entry.title,
          album_name: entry.album_name,
          popularity_rank: index + 1,
          popularity_rank_source: "artist_page_order",
          track_url: entry.hash ? `https://www.kugou.com/song/#hash=${encodeURIComponent(entry.hash)}` : null,
          observed_at: observedAt
        });
        tracks += 1;
      }
    } catch (error) {
      failures.push({ canonical_artist: canonicalArtist, error: String(error?.message || error) });
    }
  }
  const status = await finishRegionalCollection(env, {
    service: "kugou_music",
    observedAt,
    failures,
    useful: tracks,
    counts: { artists, tracks }
  });
  return { service: "kugou_music", status, artists, tracks, failures };
}
__name(collectKugouMusic, "collectKugouMusic");
function parseKugouArtistPage(html, aliases) {
  const breadcrumb = String(html || "").match(/<div\b[^>]*class=["']mbx["'][^>]*>([\s\S]*?)<\/div>/i)?.[1];
  const name = visibleHtmlText(breadcrumb).split(">").at(-1)?.trim();
  if (!aliases.some((alias) => normalize2(alias) === normalize2(name))) return [];
  const data = String(html || "").match(/var\s+homeSongs\s*=\s*(\[[\s\S]*?\]);/);
  if (!data) return [];
  try {
    return parseKugouSearchTracks({ data: { info: JSON.parse(data[1]) } }, aliases);
  } catch {
    return [];
  }
}
__name(parseKugouArtistPage, "parseKugouArtistPage");

// src/regional-music-qq.js
var QQ_TRACK_LIMIT = 20;
var QQ_JAPAN_TOPLIST_ID = 17;
var QQ_ANIME_TOPLIST_ID = 72;
var QQ_JAPAN_TOPLIST_LIMIT = 100;
var QQ_ANIME_TOPLIST_LIMIT = 100;
var QQ_JAPAN_TOPLIST_PLAYLIST_ID = `toplist:${QQ_JAPAN_TOPLIST_ID}`;
var QQ_ANIME_TOPLIST_PLAYLIST_ID = `toplist:${QQ_ANIME_TOPLIST_ID}`;
function normalize3(value) {
  return String(value || "").normalize("NFKC").toLocaleLowerCase("en-US").replace(/\s+/g, "");
}
__name(normalize3, "normalize");
function parseJsonLike(text2) {
  const source = String(text2 || "").trim();
  if (!source) throw new Error("empty JSON response");
  try {
    return JSON.parse(source);
  } catch {
  }
  const match = source.match(/^[^(]*\((\{[\s\S]*\}|\[[\s\S]*\])\)\s*;?$/);
  if (!match) throw new Error("invalid JSON/JSONP response");
  return JSON.parse(match[1]);
}
__name(parseJsonLike, "parseJsonLike");
function candidates(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.itemlist)) return value.itemlist;
  if (Array.isArray(value?.items)) return value.items;
  if (Array.isArray(value?.list)) return value.list;
  return [];
}
__name(candidates, "candidates");
function qqSmartboxUrl(query) {
  const params = new URLSearchParams({
    format: "json",
    key: query,
    inCharset: "utf8",
    outCharset: "utf-8",
    platform: "yqq"
  });
  return `https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?${params}`;
}
__name(qqSmartboxUrl, "qqSmartboxUrl");
function qqSingerTracksUrl(singerMid) {
  const data = { comm: { ct: 24, cv: 0 }, req_1: {
    module: "musichall.song_list_server",
    method: "GetSingerSongList",
    param: { singerMid, order: 1, begin: 0, num: QQ_TRACK_LIMIT }
  } };
  return `https://u.y.qq.com/cgi-bin/musicu.fcg?${new URLSearchParams({ data: JSON.stringify(data) })}`;
}
__name(qqSingerTracksUrl, "qqSingerTracksUrl");
function qqToplistUrl(topId, limit = 100, period = "") {
  const data = { comm: { ct: 24, cv: 0 }, req_1: {
    module: "musicToplist.ToplistInfoServer",
    method: "GetDetail",
    param: { topId: Number(topId), offset: 0, num: Number(limit) || 100, period: String(period || "") }
  } };
  return `https://u.y.qq.com/cgi-bin/musicu.fcg?${new URLSearchParams({ g_tk: "5381", format: "json", data: JSON.stringify(data) })}`;
}
__name(qqToplistUrl, "qqToplistUrl");
function qqSingerUrl(singerMid) {
  return `https://y.qq.com/n/ryqq/singer/${encodeURIComponent(singerMid)}`;
}
__name(qqSingerUrl, "qqSingerUrl");
function qqSongUrl(songMid) {
  return `https://y.qq.com/n/ryqq/songDetail/${encodeURIComponent(songMid)}`;
}
__name(qqSongUrl, "qqSongUrl");
function qqToplistPageUrl(topId) {
  return `https://y.qq.com/n/ryqq/toplist/${Number(topId)}`;
}
__name(qqToplistPageUrl, "qqToplistPageUrl");
function parseQqSingerId(payload, aliases) {
  const wanted = aliases.map(normalize3);
  const roots = [
    payload?.data?.singer,
    payload?.data?.artist,
    payload?.singer,
    payload?.artist
  ];
  for (const root of roots) {
    for (const item of candidates(root)) {
      const label = normalize3(item?.name || item?.singername || item?.singer_name || item?.title);
      if (!label || !wanted.includes(label)) continue;
      const mid = item?.mid || item?.singermid || item?.singer_mid || item?.id;
      if (mid != null && String(mid)) return String(mid);
    }
  }
  return null;
}
__name(parseQqSingerId, "parseQqSingerId");
function qqArtists(track) {
  const list = track?.singer || track?.singers || track?.artist || track?.artists || [];
  if (!Array.isArray(list)) return [];
  return list.map((item) => ({
    mid: item?.mid || item?.singermid || item?.id || null,
    name: item?.name || item?.singername || item?.title || ""
  }));
}
__name(qqArtists, "qqArtists");
function canonicalArtistForQqArtists(artists) {
  const normalized = artists.map((artist) => normalize3(artist.name));
  return Object.entries(REGIONAL_MUSIC_ARTISTS).find(([, definition]) => definition.aliases.some((alias) => normalized.includes(normalize3(alias))))?.[0] || null;
}
__name(canonicalArtistForQqArtists, "canonicalArtistForQqArtists");
function parseQqSingerTracks(payload, singerMid, aliases) {
  const list = payload?.req_1?.data?.songList || payload?.data?.list || payload?.data?.songlist || payload?.list || [];
  if (!Array.isArray(list)) return [];
  const wanted = aliases.map(normalize3);
  const output = [];
  for (const [index, wrapper] of list.entries()) {
    const track = wrapper?.musicData || wrapper?.songInfo || wrapper?.song || wrapper;
    const artists = qqArtists(track);
    if (artists.length && !artists.some((artist) => String(artist.mid || "") === String(singerMid) || wanted.some((alias) => normalize3(artist.name) === alias))) continue;
    const songMid = track?.songmid || track?.mid || track?.song_mid;
    if (!songMid) continue;
    output.push({
      track_id: String(songMid),
      title: track?.songname || track?.name || track?.title || null,
      album_name: track?.albumname || track?.album?.name || null,
      rank: index + 1
    });
  }
  return output;
}
__name(parseQqSingerTracks, "parseQqSingerTracks");
function parseQqToplist(payload, fallbackTitle = "QQ\u97F3\u4E50\u699C\u5355") {
  const data = payload?.req_1?.data || payload?.detail?.data || payload?.data || {};
  const list = data?.songInfoList || data?.songlist || data?.list || [];
  if (!Array.isArray(list)) return { title: fallbackTitle, update_time: null, entries: [] };
  const entries = [];
  for (const [index, wrapper] of list.entries()) {
    const track = wrapper?.songInfo || wrapper?.musicData || wrapper?.song || wrapper;
    const trackId = track?.mid || track?.songmid || track?.song_mid || track?.id;
    if (trackId == null || !String(trackId)) continue;
    const artists = qqArtists(track);
    entries.push({
      track_id: String(trackId),
      title: track?.title || track?.name || track?.songname || null,
      album_name: track?.album?.name || track?.albumname || null,
      artists,
      canonical_artist: canonicalArtistForQqArtists(artists),
      position: index + 1
    });
  }
  return {
    title: data?.title || data?.titleDetail || fallbackTitle,
    update_time: data?.updateTime || data?.update_time || null,
    entries
  };
}
__name(parseQqToplist, "parseQqToplist");
async function fetchJson(fetchImpl, url) {
  const response = await fetchImpl(url, {
    headers: {
      accept: "application/json,text/plain,*/*",
      referer: "https://y.qq.com/",
      "user-agent": "Mozilla/5.0 compatible; skrzk-pages-collector/1.0"
    }
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return parseJsonLike(await response.text());
}
__name(fetchJson, "fetchJson");
async function discoverSinger(fetchImpl, artist) {
  for (const alias of artist.aliases) {
    const payload = await fetchJson(fetchImpl, qqSmartboxUrl(alias));
    const id = parseQqSingerId(payload, artist.aliases);
    if (id) return id;
  }
  return null;
}
__name(discoverSinger, "discoverSinger");
async function fetchQqToplist({ fetchImpl = fetch, topId, limit = 100, fallbackTitle = "QQ\u97F3\u4E50\u699C\u5355" }) {
  const payload = await fetchJson(fetchImpl, qqToplistUrl(topId, limit));
  if (payload?.code || payload?.req_1?.code) throw new Error(`${fallbackTitle} API returned a provider error`);
  const chart = parseQqToplist(payload, fallbackTitle);
  if (!chart.entries.length) throw new Error(`${fallbackTitle} empty`);
  return chart;
}
__name(fetchQqToplist, "fetchQqToplist");
async function fetchQqJapanToplist(fetchImpl = fetch) {
  return fetchQqToplist({ fetchImpl, topId: QQ_JAPAN_TOPLIST_ID, limit: QQ_JAPAN_TOPLIST_LIMIT, fallbackTitle: "\u65E5\u672C\u699C" });
}
__name(fetchQqJapanToplist, "fetchQqJapanToplist");
async function fetchQqAnimeToplist(fetchImpl = fetch) {
  return fetchQqToplist({ fetchImpl, topId: QQ_ANIME_TOPLIST_ID, limit: QQ_ANIME_TOPLIST_LIMIT, fallbackTitle: "\u52A8\u6F2B\u97F3\u4E50\u699C" });
}
__name(fetchQqAnimeToplist, "fetchQqAnimeToplist");
async function saveQqToplist(env, {
  chart,
  observedAt = Date.now(),
  playlistId,
  topId,
  fallbackTitle
}) {
  if (!chart?.entries?.length) throw new Error(`${fallbackTitle} empty`);
  await saveRegionalPlaylist(env, {
    service: "qq_music",
    service_playlist_id: playlistId,
    playlist_name: chart.title || fallbackTitle,
    playlist_url: qqToplistPageUrl(topId),
    playlist_type: "chart",
    owner_name: "QQ Music",
    provider_update_time: chart.update_time,
    observed_at: observedAt
  });
  await saveRegionalPlaylistSnapshot(env, {
    service: "qq_music",
    service_playlist_id: playlistId,
    item_count: chart.entries.length,
    observed_at: observedAt
  });
  for (const entry of chart.entries) {
    const canonicalSinger = entry.canonical_artist ? entry.artists.find((artist) => REGIONAL_MUSIC_ARTISTS[entry.canonical_artist].aliases.some((alias) => normalize3(alias) === normalize3(artist.name))) : null;
    const identity = entry.canonical_artist ? {
      canonical_artist: entry.canonical_artist,
      ...canonicalSinger?.mid ? { service_artist_id: canonicalSinger.mid } : {}
    } : {};
    await saveRegionalTrack(env, {
      service: "qq_music",
      service_track_id: entry.track_id,
      ...identity,
      title: entry.title,
      album_name: entry.album_name,
      track_url: qqSongUrl(entry.track_id),
      provider_artists: entry.artists.map((artist) => artist.name).filter(Boolean),
      observed_at: observedAt
    });
    await saveRegionalPlaylistMembership(env, {
      service: "qq_music",
      service_playlist_id: playlistId,
      service_track_id: entry.track_id,
      position: entry.position,
      observed_at: observedAt
    });
  }
  return chart;
}
__name(saveQqToplist, "saveQqToplist");
async function saveQqJapanToplist(env, chart, observedAt = Date.now()) {
  return saveQqToplist(env, {
    chart,
    observedAt,
    playlistId: QQ_JAPAN_TOPLIST_PLAYLIST_ID,
    topId: QQ_JAPAN_TOPLIST_ID,
    fallbackTitle: "\u65E5\u672C\u699C"
  });
}
__name(saveQqJapanToplist, "saveQqJapanToplist");
async function saveQqAnimeToplist(env, chart, observedAt = Date.now()) {
  return saveQqToplist(env, {
    chart,
    observedAt,
    playlistId: QQ_ANIME_TOPLIST_PLAYLIST_ID,
    topId: QQ_ANIME_TOPLIST_ID,
    fallbackTitle: "\u52A8\u6F2B\u97F3\u4E50\u699C"
  });
}
__name(saveQqAnimeToplist, "saveQqAnimeToplist");
async function collectQqMusic(env, observedAt = Date.now(), fetchImpl = fetch) {
  const failures = [];
  let artists = 0;
  let tracks = 0;
  for (const [canonicalArtist, artist] of Object.entries(REGIONAL_MUSIC_ARTISTS)) {
    try {
      const singerMid = await discoverSinger(fetchImpl, artist);
      if (!singerMid) throw new Error("singer mid not found");
      await saveRegionalArtist(env, {
        service: "qq_music",
        canonical_artist: canonicalArtist,
        service_artist_id: singerMid,
        display_name: artist.aliases[1],
        profile_url: qqSingerUrl(singerMid),
        observed_at: observedAt
      });
      artists += 1;
      const payload = await fetchJson(fetchImpl, qqSingerTracksUrl(singerMid));
      if (payload?.code || payload?.req_1?.code) throw new Error("catalog API returned a provider error");
      const entries = parseQqSingerTracks(payload, singerMid, artist.aliases);
      for (const entry of entries) {
        await saveRegionalTrack(env, {
          service: "qq_music",
          service_track_id: entry.track_id,
          service_artist_id: singerMid,
          canonical_artist: canonicalArtist,
          title: entry.title,
          album_name: entry.album_name,
          track_url: qqSongUrl(entry.track_id),
          popularity_rank: entry.rank,
          observed_at: observedAt
        });
        tracks += 1;
      }
      if (!entries.length) throw new Error("singer track list empty");
    } catch (error) {
      failures.push({ canonical_artist: canonicalArtist, error: String(error?.message || error) });
    }
  }
  const status = await finishRegionalCollection(env, {
    service: "qq_music",
    observedAt,
    failures,
    useful: artists || tracks,
    counts: { artists, tracks }
  });
  return { service: "qq_music", status, artists, tracks, failures };
}
__name(collectQqMusic, "collectQqMusic");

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

// src/regional-music-r2-snapshot.js
var regionalSnapshotKey = /* @__PURE__ */ __name((service) => `regional-music/${service}/latest.json`, "regionalSnapshotKey");
var regionalDayKey = /* @__PURE__ */ __name((service, day) => `regional-music/${service}/days/${day}.json`, "regionalDayKey");
var fields = ["artists", "tracks", "releases", "playlists", "playlist_memberships", "artist_track_orders"];
var keyOf = /* @__PURE__ */ __name((field, row) => field === "artists" ? row.canonical_artist : field === "releases" ? row.service_release_id : field === "playlists" ? row.service_playlist_id : field === "artist_track_orders" ? `${row.canonical_artist}/${row.service_track_id}` : field === "playlist_memberships" ? `${row.service_playlist_id}/${row.service_track_id}` : row.service_track_id, "keyOf");
function regionalTrackKey(row) {
  return `${row?.service || ""}/${row?.service_track_id || ""}`;
}
__name(regionalTrackKey, "regionalTrackKey");
function canonicalizePayloadTrackIds(payload) {
  if (!payload || typeof payload !== "object") return payload;
  const result = { ...payload };
  const trackIds = /* @__PURE__ */ new Map();
  if (Array.isArray(payload.tracks)) {
    result.tracks = payload.tracks.map((row) => {
      const trackId = safePositiveIntegerOrNull(row?.track_id ?? row?.canonical_track_id);
      if (trackId != null) trackIds.set(regionalTrackKey(row), trackId);
      return trackId == null ? row : { ...row, track_id: trackId, canonical_track_id: trackId };
    });
  }
  const attachTrackId = /* @__PURE__ */ __name((rows3) => rows3.map((row) => {
    const trackId = safePositiveIntegerOrNull(row?.track_id ?? row?.canonical_track_id) ?? trackIds.get(regionalTrackKey(row));
    return trackId == null ? row : { ...row, track_id: trackId };
  }), "attachTrackId");
  if (Array.isArray(payload.playlist_memberships)) result.playlist_memberships = attachTrackId(payload.playlist_memberships);
  if (Array.isArray(payload.artist_track_orders)) result.artist_track_orders = attachTrackId(payload.artist_track_orders);
  return result;
}
__name(canonicalizePayloadTrackIds, "canonicalizePayloadTrackIds");
async function canonicalizeSnapshotTracks(env, data) {
  if (!data?.tracks?.size) return;
  for (const [key, row] of data.tracks) {
    let resolved = row;
    if (safePositiveIntegerOrNull(row?.track_id ?? row?.canonical_track_id) == null && env?.MINUTE_DB?.prepare) {
      resolved = await resolveRegionalMusicCanonicalTrack(env, row);
    }
    const trackId = safePositiveIntegerOrNull(resolved?.track_id ?? resolved?.canonical_track_id);
    if (resolved !== row || trackId != null) {
      data.tracks.set(key, trackId == null ? { ...row, ...resolved } : { ...row, ...resolved, track_id: trackId, canonical_track_id: trackId });
    }
  }
  const trackIds = /* @__PURE__ */ new Map();
  for (const row of data.tracks.values()) {
    const trackId = safePositiveIntegerOrNull(row?.track_id ?? row?.canonical_track_id);
    if (trackId != null) trackIds.set(regionalTrackKey(row), trackId);
  }
  for (const field of ["playlist_memberships", "artist_track_orders"]) {
    for (const [key, row] of data[field]) {
      const trackId = safePositiveIntegerOrNull(row?.track_id ?? row?.canonical_track_id) ?? trackIds.get(regionalTrackKey(row));
      if (trackId != null) data[field].set(key, { ...row, track_id: trackId });
    }
  }
}
__name(canonicalizeSnapshotTracks, "canonicalizeSnapshotTracks");
async function collectRegionalR2Snapshot({ service, collect, previous, now, fetchImpl = fetch, bindings = {} }) {
  const data = Object.fromEntries(fields.map((field) => [field, new Map((previous?.[field] || []).map((row) => [keyOf(field, row), row]))]));
  const authoritative = new Set(previous ? fields : []);
  let state;
  const resetOrders = /* @__PURE__ */ new Set();
  const store = /* @__PURE__ */ __name(async (field, value) => {
    if (value.service !== service) throw new Error("Snapshot service identity mismatch");
    if (field === "state") {
      state = value;
      return;
    }
    if (field === "playlist_snapshots") {
      authoritative.add("playlist_memberships");
      for (const [key2, row2] of data.playlist_memberships) if (row2.service_playlist_id === value.service_playlist_id) data.playlist_memberships.delete(key2);
      return;
    }
    const row = { ...value, snapshot_date: value.snapshot_date || regionalMusicSnapshotDate(value.observed_at || now) };
    authoritative.add(field);
    const key = keyOf(field, row);
    data[field].set(key, { ...data[field].get(key), ...row });
    if (field === "tracks" && Number.isInteger(value.popularity_rank) && value.popularity_rank > 0) {
      if (!resetOrders.has(value.canonical_artist)) {
        for (const [orderKey, order2] of data.artist_track_orders) if (order2.canonical_artist === value.canonical_artist) data.artist_track_orders.delete(orderKey);
        resetOrders.add(value.canonical_artist);
      }
      const source = value.popularity_rank_source || "provider_popularity_order";
      if (!["provider_rank", "provider_popularity_order", "artist_page_order"].includes(source)) throw new Error("Invalid rank provenance");
      const order = { ...row, position: value.popularity_rank, rank_source: source };
      authoritative.add("artist_track_orders");
      data.artist_track_orders.set(keyOf("artist_track_orders", order), order);
    }
  }, "store");
  const collectorEnv = { ...bindings, REGIONAL_MUSIC_SNAPSHOT_STORE: store };
  try {
    await collect(collectorEnv, now, fetchImpl);
  } catch (error) {
    state = { service, status: "error", last_attempt_at: now, last_error_class: "collection_error", last_error_message: String(error.message).slice(0, 250), entity_counts: {} };
  }
  try {
    await canonicalizeSnapshotTracks(collectorEnv, data);
  } catch (error) {
    if (state?.status === "ok") state = { ...state, status: "degraded", last_error_class: "canonical_track_resolution_error", last_error_message: String(error.message).slice(0, 250) };
  }
  if (!state) state = { service, status: "error", last_attempt_at: now, last_error_class: "collector_state_missing", last_error_message: "Collector did not report terminal state", entity_counts: {} };
  state = { ...state, updated_at: now, last_success_at: state.last_success_at ?? previous?.state?.last_success_at ?? null };
  return { version: 1, service, day: regionalMusicSnapshotDate(now), updated_at: now, authoritative_fields: [...authoritative], ...Object.fromEntries(fields.map((field) => [field, [...data[field].values()]])), state };
}
__name(collectRegionalR2Snapshot, "collectRegionalR2Snapshot");
function mergeRegionalR2Snapshot(payload, snapshot) {
  const canonicalPayload = canonicalizePayloadTrackIds(payload);
  if (snapshot?.version !== 1 || !regionalMusicService(snapshot.service) || !Array.isArray(snapshot.tracks) || snapshot.state?.service !== snapshot.service || !Number.isFinite(snapshot.updated_at)) return canonicalPayload;
  const service = snapshot.service;
  const replace = /* @__PURE__ */ __name((rows3, next) => [...(rows3 || []).filter((row) => row.service !== service), ...next || []], "replace");
  const existing = (canonicalPayload.services || []).find((row) => row.service === service);
  if (existing?.storage === "r2" && existing.updated_at > snapshot.updated_at) return canonicalPayload;
  const definition = regionalMusicService(service);
  const result = { ...canonicalPayload, updated_at: Math.max(canonicalPayload.updated_at || 0, snapshot.updated_at), services: replace(canonicalPayload.services, [{ ...snapshot.state, storage: "r2", region: definition.region, phase: definition.phase, metrics: [...definition.metrics] }]) };
  for (const field of fields) {
    if (Array.isArray(snapshot.authoritative_fields) && !snapshot.authoritative_fields.includes(field)) continue;
    if (!snapshot.authoritative_fields && snapshot.state.status === "error" && !snapshot[field]?.length) continue;
    result[field] = replace(canonicalPayload[field], snapshot[field]);
  }
  return canonicalizePayloadTrackIds(result);
}
__name(mergeRegionalR2Snapshot, "mergeRegionalR2Snapshot");

// src/qq-japan-chart-history-view.js
var QQ_JAPAN_HISTORY_PREFIX = "regional-music/qq_music/japan-toplist-history";
var QQ_JAPAN_HISTORY_INDEX_KEY = `${QQ_JAPAN_HISTORY_PREFIX}/index.json`;
var QQ_JAPAN_HISTORY_VIEW_KEY = `${QQ_JAPAN_HISTORY_PREFIX}/view.json`;
var QQ_JAPAN_HISTORY_TARGETS = Object.freeze([
  "sakurazaka46",
  "nogizaka46",
  "hinatazaka46"
]);
var WEEK_MS = 7 * 24 * 60 * 60 * 1e3;
function normalizeQqJapanHistoryPeriod(value) {
  const match = String(value || "").match(/(\d{4})\D+(\d{1,2})/);
  if (!match) return null;
  return `${match[1]}_${Number(match[2])}`;
}
__name(normalizeQqJapanHistoryPeriod, "normalizeQqJapanHistoryPeriod");
function compareQqJapanHistoryPeriods(left, right) {
  const a = normalizeQqJapanHistoryPeriod(left);
  const b = normalizeQqJapanHistoryPeriod(right);
  if (!a || !b) return String(left).localeCompare(String(right));
  const [aYear, aWeek] = a.split("_").map(Number);
  const [bYear, bWeek] = b.split("_").map(Number);
  return aYear - bYear || aWeek - bWeek;
}
__name(compareQqJapanHistoryPeriods, "compareQqJapanHistoryPeriods");
function qqIsoWeekPeriod(dateLike) {
  const input = dateLike instanceof Date ? dateLike : new Date(dateLike);
  if (!Number.isFinite(input.getTime())) throw new Error("invalid QQ history date");
  const date = new Date(Date.UTC(input.getUTCFullYear(), input.getUTCMonth(), input.getUTCDate()));
  const weekday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - weekday + 3);
  const isoYear = date.getUTCFullYear();
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4Weekday = (jan4.getUTCDay() + 6) % 7;
  jan4.setUTCDate(jan4.getUTCDate() - jan4Weekday + 3);
  const week = 1 + Math.round((date.getTime() - jan4.getTime()) / WEEK_MS);
  return `${isoYear}_${week}`;
}
__name(qqIsoWeekPeriod, "qqIsoWeekPeriod");
function qqJapanHistoryR2Key(period) {
  const normalized = normalizeQqJapanHistoryPeriod(period);
  if (!normalized) throw new Error("invalid QQ history period");
  return `${QQ_JAPAN_HISTORY_PREFIX}/weeks/${normalized}.json`;
}
__name(qqJapanHistoryR2Key, "qqJapanHistoryR2Key");
function filterQqJapanSakamichiEntries(entries = []) {
  return entries.filter((row) => QQ_JAPAN_HISTORY_TARGETS.includes(row.canonical_artist)).map((row) => ({
    position: row.position,
    track_id: row.track_id,
    title: row.title ?? null,
    album_name: row.album_name ?? null,
    canonical_artist: row.canonical_artist,
    artists: (row.artists || []).map((artist) => ({ mid: artist.mid ?? null, name: artist.name ?? "" }))
  }));
}
__name(filterQqJapanSakamichiEntries, "filterQqJapanSakamichiEntries");
function countTargets(entries) {
  return Object.fromEntries(QQ_JAPAN_HISTORY_TARGETS.map((artist) => [
    artist,
    entries.filter((row) => row.canonical_artist === artist).length
  ]));
}
__name(countTargets, "countTargets");
function qqJapanHistoryRecord(period, chart, collectedAt = Date.now()) {
  const entries = filterQqJapanSakamichiEntries(chart?.entries || []);
  return {
    version: 1,
    service: "qq_music",
    chart: "japan_toplist",
    top_id: QQ_JAPAN_TOPLIST_ID,
    period: normalizeQqJapanHistoryPeriod(period),
    provider_period: chart?.provider_period ?? null,
    update_time: chart?.update_time ?? null,
    collected_at: Number(collectedAt),
    source_url: `https://y.qq.com/n/ryqq/toplist/${QQ_JAPAN_TOPLIST_ID}`,
    counts: countTargets(entries),
    entries
  };
}
__name(qqJapanHistoryRecord, "qqJapanHistoryRecord");
function qqJapanHistorySummary(record) {
  return {
    period: record.period,
    provider_period: record.provider_period ?? null,
    update_time: record.update_time ?? null,
    collected_at: record.collected_at,
    counts: record.counts,
    entries: Array.isArray(record.entries) ? record.entries.length : 0
  };
}
__name(qqJapanHistorySummary, "qqJapanHistorySummary");
function isoWeekThursday(period) {
  const normalized = normalizeQqJapanHistoryPeriod(period);
  if (!normalized) return "";
  const [year, week] = normalized.split("_").map(Number);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Weekday = (jan4.getUTCDay() + 6) % 7;
  const monday = new Date(jan4.getTime() - jan4Weekday * 24 * 60 * 60 * 1e3 + (week - 1) * WEEK_MS);
  const thursday = new Date(monday.getTime() + 3 * 24 * 60 * 60 * 1e3);
  return thursday.toISOString().slice(0, 10);
}
__name(isoWeekThursday, "isoWeekThursday");
function displayDate(record) {
  const text2 = String(record?.update_time || "").trim();
  const match = text2.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : isoWeekThursday(record?.period);
}
__name(displayDate, "displayDate");
function qqJapanHistoryRows(record) {
  const period = normalizeQqJapanHistoryPeriod(record?.period);
  const publishedAt = displayDate(record);
  return (Array.isArray(record?.entries) ? record.entries : []).map((entry) => ({
    period,
    published_at: publishedAt,
    update_time: record?.update_time ?? null,
    canonical_artist: entry.canonical_artist,
    rank: Number(entry.position),
    title: entry.title ?? null,
    track_id: entry.track_id ?? null,
    album_name: entry.album_name ?? null
  }));
}
__name(qqJapanHistoryRows, "qqJapanHistoryRows");
function qqJapanHistoryIndex(weeks = {}, updatedAt = Date.now(), base = {}) {
  const sortedPeriods = Object.keys(weeks).sort(compareQqJapanHistoryPeriods);
  return {
    ...base,
    version: 1,
    service: "qq_music",
    chart: "japan_toplist",
    updated_at: Number(updatedAt),
    earliest_period: sortedPeriods[0] || null,
    latest_period: sortedPeriods.at(-1) || null,
    weeks
  };
}
__name(qqJapanHistoryIndex, "qqJapanHistoryIndex");
function qqJapanHistoryViewFromRows(index, history = [], updatedAt = Date.now()) {
  const rows3 = [...history].filter((item) => item?.period && QQ_JAPAN_HISTORY_TARGETS.includes(item?.canonical_artist) && Number.isFinite(Number(item?.rank))).sort((a, b) => compareQqJapanHistoryPeriods(b.period, a.period) || Number(a.rank) - Number(b.rank) || String(a.title || "").localeCompare(String(b.title || "")));
  const rankPeriods = rows3.map((item) => item.period).sort(compareQqJapanHistoryPeriods);
  return {
    version: 1,
    service: "qq_music",
    chart: "japan_toplist",
    updated_at: Number(updatedAt),
    coverage: {
      earliest_period: index?.earliest_period ?? null,
      latest_period: index?.latest_period ?? null,
      latest_rank_in_period: rankPeriods.at(-1) || null,
      stored_periods: Object.keys(index?.weeks || {}).length,
      entries: rows3.length
    },
    history: rows3
  };
}
__name(qqJapanHistoryViewFromRows, "qqJapanHistoryViewFromRows");
async function upsertQqJapanHistoryArtifacts({ load, save, record, updatedAt = Date.now() }) {
  if (!record?.period) throw new Error("QQ Japan history record period missing");
  const existingIndex = await load(QQ_JAPAN_HISTORY_INDEX_KEY);
  const weeks = { ...existingIndex?.weeks || {} };
  weeks[record.period] = qqJapanHistorySummary(record);
  const index = qqJapanHistoryIndex(weeks, updatedAt, existingIndex || {});
  const existingView = await load(QQ_JAPAN_HISTORY_VIEW_KEY);
  const history = (Array.isArray(existingView?.history) ? existingView.history : []).filter((item) => normalizeQqJapanHistoryPeriod(item?.period) !== record.period);
  history.push(...qqJapanHistoryRows(record));
  const view = qqJapanHistoryViewFromRows(index, history, updatedAt);
  await save(qqJapanHistoryR2Key(record.period), record);
  await save(QQ_JAPAN_HISTORY_INDEX_KEY, index);
  await save(QQ_JAPAN_HISTORY_VIEW_KEY, view);
  return { index, view };
}
__name(upsertQqJapanHistoryArtifacts, "upsertQqJapanHistoryArtifacts");

// src/qq-anime-chart-history-view.js
var QQ_ANIME_HISTORY_PREFIX = "regional-music/qq_music/anime-toplist-history";
var QQ_ANIME_HISTORY_INDEX_KEY = `${QQ_ANIME_HISTORY_PREFIX}/index.json`;
var QQ_ANIME_HISTORY_VIEW_KEY = `${QQ_ANIME_HISTORY_PREFIX}/view.json`;
var QQ_ANIME_HISTORY_TARGETS = Object.freeze([
  "sakurazaka46",
  "nogizaka46",
  "hinatazaka46"
]);
function qqAnimeHistoryR2Key(period) {
  const normalized = normalizeQqJapanHistoryPeriod(period);
  if (!normalized) throw new Error("invalid QQ anime history period");
  return `${QQ_ANIME_HISTORY_PREFIX}/weeks/${normalized}.json`;
}
__name(qqAnimeHistoryR2Key, "qqAnimeHistoryR2Key");
function filterQqAnimeSakamichiEntries(entries = []) {
  return entries.filter((row) => QQ_ANIME_HISTORY_TARGETS.includes(row.canonical_artist)).map((row) => ({
    position: row.position,
    track_id: row.track_id,
    title: row.title ?? null,
    album_name: row.album_name ?? null,
    canonical_artist: row.canonical_artist,
    artists: (row.artists || []).map((artist) => ({ mid: artist.mid ?? null, name: artist.name ?? "" }))
  }));
}
__name(filterQqAnimeSakamichiEntries, "filterQqAnimeSakamichiEntries");
function countTargets2(entries) {
  return Object.fromEntries(QQ_ANIME_HISTORY_TARGETS.map((artist) => [
    artist,
    entries.filter((row) => row.canonical_artist === artist).length
  ]));
}
__name(countTargets2, "countTargets");
function qqAnimeHistoryRecord(period, chart, collectedAt = Date.now()) {
  const entries = filterQqAnimeSakamichiEntries(chart?.entries || []);
  return {
    version: 1,
    service: "qq_music",
    chart: "anime_toplist",
    top_id: QQ_ANIME_TOPLIST_ID,
    period: normalizeQqJapanHistoryPeriod(period),
    provider_period: chart?.provider_period ?? null,
    update_time: chart?.update_time ?? null,
    collected_at: Number(collectedAt),
    source_url: `https://y.qq.com/n/ryqq/toplist/${QQ_ANIME_TOPLIST_ID}`,
    counts: countTargets2(entries),
    entries
  };
}
__name(qqAnimeHistoryRecord, "qqAnimeHistoryRecord");
function qqAnimeHistorySummary(record) {
  return {
    period: record.period,
    provider_period: record.provider_period ?? null,
    update_time: record.update_time ?? null,
    collected_at: record.collected_at,
    counts: record.counts,
    entries: Array.isArray(record.entries) ? record.entries.length : 0
  };
}
__name(qqAnimeHistorySummary, "qqAnimeHistorySummary");
function isoWeekThursday2(period) {
  const normalized = normalizeQqJapanHistoryPeriod(period);
  if (!normalized) return "";
  const [year, week] = normalized.split("_").map(Number);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Weekday = (jan4.getUTCDay() + 6) % 7;
  const monday = new Date(jan4.getTime() - jan4Weekday * 24 * 60 * 60 * 1e3 + (week - 1) * 7 * 24 * 60 * 60 * 1e3);
  return new Date(monday.getTime() + 3 * 24 * 60 * 60 * 1e3).toISOString().slice(0, 10);
}
__name(isoWeekThursday2, "isoWeekThursday");
function displayDate2(record) {
  const text2 = String(record?.update_time || "").trim();
  const match = text2.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : isoWeekThursday2(record?.period);
}
__name(displayDate2, "displayDate");
function qqAnimeHistoryRows(record) {
  const period = normalizeQqJapanHistoryPeriod(record?.period);
  const publishedAt = displayDate2(record);
  return (Array.isArray(record?.entries) ? record.entries : []).map((entry) => ({
    period,
    published_at: publishedAt,
    update_time: record?.update_time ?? null,
    canonical_artist: entry.canonical_artist,
    rank: Number(entry.position),
    title: entry.title ?? null,
    track_id: entry.track_id ?? null,
    album_name: entry.album_name ?? null
  }));
}
__name(qqAnimeHistoryRows, "qqAnimeHistoryRows");
function qqAnimeHistoryIndex(weeks = {}, updatedAt = Date.now(), base = {}) {
  const sortedPeriods = Object.keys(weeks).sort(compareQqJapanHistoryPeriods);
  return {
    ...base,
    version: 1,
    service: "qq_music",
    chart: "anime_toplist",
    updated_at: Number(updatedAt),
    earliest_period: sortedPeriods[0] || null,
    latest_period: sortedPeriods.at(-1) || null,
    weeks
  };
}
__name(qqAnimeHistoryIndex, "qqAnimeHistoryIndex");
function qqAnimeHistoryViewFromRows(index, history = [], updatedAt = Date.now()) {
  const rows3 = [...history].filter((item) => item?.period && QQ_ANIME_HISTORY_TARGETS.includes(item?.canonical_artist) && Number.isFinite(Number(item?.rank))).sort((a, b) => compareQqJapanHistoryPeriods(b.period, a.period) || Number(a.rank) - Number(b.rank) || String(a.title || "").localeCompare(String(b.title || "")));
  const rankPeriods = rows3.map((item) => item.period).sort(compareQqJapanHistoryPeriods);
  return {
    version: 1,
    service: "qq_music",
    chart: "anime_toplist",
    updated_at: Number(updatedAt),
    coverage: {
      earliest_period: index?.earliest_period ?? null,
      latest_period: index?.latest_period ?? null,
      latest_rank_in_period: rankPeriods.at(-1) || null,
      stored_periods: Object.keys(index?.weeks || {}).length,
      entries: rows3.length
    },
    history: rows3
  };
}
__name(qqAnimeHistoryViewFromRows, "qqAnimeHistoryViewFromRows");
async function upsertQqAnimeHistoryArtifacts({ load, save, record, updatedAt = Date.now() }) {
  if (!record?.period) throw new Error("QQ anime history record period missing");
  const existingIndex = await load(QQ_ANIME_HISTORY_INDEX_KEY);
  const weeks = { ...existingIndex?.weeks || {} };
  weeks[record.period] = qqAnimeHistorySummary(record);
  const index = qqAnimeHistoryIndex(weeks, updatedAt, existingIndex || {});
  const existingView = await load(QQ_ANIME_HISTORY_VIEW_KEY);
  const history = (Array.isArray(existingView?.history) ? existingView.history : []).filter((item) => normalizeQqJapanHistoryPeriod(item?.period) !== record.period);
  history.push(...qqAnimeHistoryRows(record));
  const view = qqAnimeHistoryViewFromRows(index, history, updatedAt);
  await save(qqAnimeHistoryR2Key(record.period), record);
  await save(QQ_ANIME_HISTORY_INDEX_KEY, index);
  await save(QQ_ANIME_HISTORY_VIEW_KEY, view);
  return { index, view };
}
__name(upsertQqAnimeHistoryArtifacts, "upsertQqAnimeHistoryArtifacts");

// src/kkbox-japanese-chart-history.js
var KKBOX_JAPANESE_HISTORY_VIEW_KEY = "regional-music/kkbox/japanese-chart-history/view.json";
var KKBOX_CURRENT_ARTISTS = /* @__PURE__ */ new Set(["sakurazaka46", "nogizaka46", "hinatazaka46"]);
function dateOnly(value) {
  const text2 = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}/.test(text2) ? text2.slice(0, 10) : null;
}
__name(dateOnly, "dateOnly");
function currentCanonicalArtists(value) {
  return Array.isArray(value) ? value.filter((artist) => KKBOX_CURRENT_ARTISTS.has(artist)) : [];
}
__name(currentCanonicalArtists, "currentCanonicalArtists");
function currentGroupEntry(entry) {
  return currentCanonicalArtists(entry?.canonical_artists).length > 0;
}
__name(currentGroupEntry, "currentGroupEntry");
function recordKey(record) {
  return [
    record?.territory,
    record?.period_type,
    record?.chart_type,
    record?.requested_date || record?.period
  ].join("|");
}
__name(recordKey, "recordKey");
function historyKey(row) {
  return [
    row?.territory,
    row?.period_type,
    row?.chart_type,
    row?.period,
    row?.track_id
  ].join("|");
}
__name(historyKey, "historyKey");
function seriesKey(value) {
  return `${value?.territory}/${value?.period_type}/${value?.chart_type}`;
}
__name(seriesKey, "seriesKey");
function rowFromRecord(record, entry) {
  return {
    territory: record.territory,
    period_type: record.period_type,
    chart_type: record.chart_type,
    period: record.period,
    canonical_artists: currentCanonicalArtists(entry.canonical_artists),
    rank: Number(entry.rank),
    previous_rank: Number(entry.previous_rank) > 0 ? Number(entry.previous_rank) : null,
    title: entry.title ?? null,
    track_id: entry.track_id ?? null,
    artist_name: entry.artist_name ?? null,
    artist_roles: entry.artist_roles ?? null,
    album_name: entry.album_name ?? null,
    track_url: entry.track_url ?? null
  };
}
__name(rowFromRecord, "rowFromRecord");
function periodSummary(record) {
  return {
    territory: record.territory,
    period_type: record.period_type,
    chart_type: record.chart_type,
    requested_date: record.requested_date ?? record.period ?? null,
    period: record.period ?? null,
    status: record.status || "ok",
    source_url: record.source_url ?? null,
    source_rows: Number(record.source_rows) || 0,
    entries: Array.isArray(record.entries) ? record.entries.filter(currentGroupEntry).length : 0,
    error: record.error ?? null
  };
}
__name(periodSummary, "periodSummary");
function sortPeriods(a, b) {
  return String(a.period || a.requested_date || "").localeCompare(String(b.period || b.requested_date || "")) || String(a.territory).localeCompare(String(b.territory)) || String(a.period_type).localeCompare(String(b.period_type)) || String(a.chart_type).localeCompare(String(b.chart_type));
}
__name(sortPeriods, "sortPeriods");
function sortHistory(a, b) {
  return String(b.period || "").localeCompare(String(a.period || "")) || String(a.territory).localeCompare(String(b.territory)) || String(a.period_type).localeCompare(String(b.period_type)) || String(a.chart_type).localeCompare(String(b.chart_type)) || Number(a.rank) - Number(b.rank) || String(a.title || "").localeCompare(String(b.title || ""));
}
__name(sortHistory, "sortHistory");
function kkboxHistoryRecordsFromSnapshot(snapshot) {
  if (snapshot?.service !== "kkbox") return [];
  const tracks = new Map((Array.isArray(snapshot?.tracks) ? snapshot.tracks : []).map((row) => [String(row?.service_track_id || ""), row]));
  const memberships = Array.isArray(snapshot?.playlist_memberships) ? snapshot.playlist_memberships : [];
  const records = [];
  for (const playlist of Array.isArray(snapshot?.playlists) ? snapshot.playlists : []) {
    if (playlist?.service !== "kkbox" || playlist?.playlist_type !== "chart") continue;
    const territory = String(playlist?.territory || "");
    const periodType = String(playlist?.chart_period || "");
    const chartType = String(playlist?.chart_type || "");
    if (!["tw", "hk"].includes(territory) || !["daily", "weekly"].includes(periodType) || !["song", "newrelease"].includes(chartType)) continue;
    const chart = { territory, period: periodType, type: chartType };
    if (String(playlist.service_playlist_id) !== kkboxChartId(chart)) continue;
    const entries = memberships.filter((row) => String(row?.service_playlist_id || "") === String(playlist.service_playlist_id)).map((row) => {
      const track = tracks.get(String(row?.service_track_id || "")) || {};
      const canonicalArtists = currentCanonicalArtists(
        Array.isArray(row?.canonical_artists) && row.canonical_artists.length ? row.canonical_artists : Array.isArray(track?.canonical_artists) && track.canonical_artists.length ? track.canonical_artists : canonicalKkboxArtists(`${row?.artist_name || track?.artist_name || ""} ${row?.artist_roles || track?.artist_roles || ""}`)
      );
      return {
        track_id: String(row?.service_track_id || ""),
        rank: Number(row?.position),
        previous_rank: Number(row?.previous_position) || null,
        canonical_artists: canonicalArtists,
        title: track?.title ?? null,
        artist_name: row?.artist_name ?? track?.artist_name ?? null,
        artist_roles: row?.artist_roles ?? track?.artist_roles ?? null,
        album_name: track?.album_name ?? null,
        track_url: track?.track_url ?? null
      };
    }).filter((row) => row.track_id && Number.isFinite(row.rank) && row.rank > 0 && row.canonical_artists.length).sort((a, b) => a.rank - b.rank);
    records.push({
      territory,
      period_type: periodType,
      chart_type: chartType,
      requested_date: dateOnly(playlist?.requested_date || playlist?.provider_date || snapshot?.day),
      period: dateOnly(playlist?.provider_date || snapshot?.day),
      status: "ok",
      source_url: playlist?.playlist_url ?? null,
      source_rows: Number(playlist?.source_rows) || 0,
      entries
    });
  }
  return records;
}
__name(kkboxHistoryRecordsFromSnapshot, "kkboxHistoryRecordsFromSnapshot");
function mergeKkboxJapaneseHistory(existing = null, records = [], updatedAt = Date.now()) {
  const periodMap = new Map((Array.isArray(existing?.periods) ? existing.periods : []).map((row) => [recordKey(row), row]));
  for (const record of records) periodMap.set(recordKey(record), periodSummary(record));
  const replacedPeriods = new Set(records.filter((record) => record?.period).map((record) => [record.territory, record.period_type, record.chart_type, record.period].join("|")));
  const historyMap = /* @__PURE__ */ new Map();
  for (const row of Array.isArray(existing?.history) ? existing.history : []) {
    if (!currentGroupEntry(row)) continue;
    const periodKey = [row.territory, row.period_type, row.chart_type, row.period].join("|");
    if (!replacedPeriods.has(periodKey)) {
      const currentRow = { ...row, canonical_artists: currentCanonicalArtists(row.canonical_artists) };
      historyMap.set(historyKey(currentRow), currentRow);
    }
  }
  for (const record of records) {
    for (const entry of Array.isArray(record?.entries) ? record.entries.filter(currentGroupEntry) : []) {
      const row = rowFromRecord(record, entry);
      if (row.period && row.track_id && row.canonical_artists.length && Number.isFinite(row.rank) && row.rank > 0) {
        historyMap.set(historyKey(row), row);
      }
    }
  }
  const history = [...historyMap.values()].sort(sortHistory);
  const periods = [...periodMap.values()].map((row) => ({
    ...row,
    entries: row?.period ? history.filter((item) => item.territory === row.territory && item.period_type === row.period_type && item.chart_type === row.chart_type && item.period === row.period).length : 0
  })).sort(sortPeriods);
  const successful = periods.filter((row) => row.status === "ok");
  const failed = periods.filter((row) => row.status !== "ok");
  const series = {};
  for (const key of [
    "tw/daily/song",
    "tw/daily/newrelease",
    "tw/weekly/song",
    "tw/weekly/newrelease",
    "hk/daily/song",
    "hk/daily/newrelease",
    "hk/weekly/song",
    "hk/weekly/newrelease"
  ]) {
    const checked = successful.filter((row) => seriesKey(row) === key);
    const matches = history.filter((row) => seriesKey(row) === key);
    series[key] = {
      checked_requests: checked.length,
      earliest_period: checked.map((row) => row.period).filter(Boolean).sort()[0] ?? null,
      latest_period: checked.map((row) => row.period).filter(Boolean).sort().at(-1) ?? null,
      entries: matches.length
    };
  }
  return {
    version: 1,
    service: "kkbox",
    chart: "japanese",
    category: KKBOX_JAPANESE_CATEGORY,
    updated_at: Number(updatedAt) || Date.now(),
    coverage: {
      checked_requests: successful.length,
      failed_requests: failed.length,
      entries: history.length,
      series
    },
    periods,
    history
  };
}
__name(mergeKkboxJapaneseHistory, "mergeKkboxJapaneseHistory");
async function upsertKkboxJapaneseHistoryArtifacts({ load, save, records, updatedAt = Date.now() }) {
  const existing = await load(KKBOX_JAPANESE_HISTORY_VIEW_KEY);
  const next = mergeKkboxJapaneseHistory(existing, Array.isArray(records) ? records : [], updatedAt);
  const before = JSON.stringify({
    periods: existing?.periods || [],
    history: existing?.history || []
  });
  const after = JSON.stringify({ periods: next.periods, history: next.history });
  if (before === after) return { changed: false, view: existing || next };
  await save(KKBOX_JAPANESE_HISTORY_VIEW_KEY, next);
  return { changed: true, view: next };
}
__name(upsertKkboxJapaneseHistoryArtifacts, "upsertKkboxJapaneseHistoryArtifacts");

// src/kugou-japan-chart-legacy-pre2021.js
var KUGOU_JAPAN_CHART_LEGACY_PRE2021 = Object.freeze([{ "published_at": "2019-04-22", "year": 2019, "issue": 80, "volid": 36320, "canonical_artist": "hinatazaka46", "rank": 50, "title": "\u30AD\u30E5\u30F3 (\u5FC3\u52A8)" }, { "published_at": "2019-04-23", "year": 2019, "issue": 81, "volid": 36334, "canonical_artist": "hinatazaka46", "rank": 46, "title": "\u30AD\u30E5\u30F3 (\u5FC3\u52A8)" }, { "published_at": "2019-04-24", "year": 2019, "issue": 82, "volid": 36354, "canonical_artist": "hinatazaka46", "rank": 16, "title": "\u30AD\u30E5\u30F3 (\u5FC3\u52A8)" }, { "published_at": "2019-04-25", "year": 2019, "issue": 83, "volid": 36366, "canonical_artist": "hinatazaka46", "rank": 32, "title": "\u30AD\u30E5\u30F3 (\u5FC3\u52A8)" }, { "published_at": "2019-04-26", "year": 2019, "issue": 84, "volid": 36379, "canonical_artist": "hinatazaka46", "rank": 31, "title": "\u30AD\u30E5\u30F3 (\u5FC3\u52A8)" }, { "published_at": "2019-05-30", "year": 2019, "issue": 108, "volid": 36765, "canonical_artist": "nogizaka46", "rank": 45, "title": "Sing Out!" }, { "published_at": "2019-05-30", "year": 2019, "issue": 108, "volid": 36765, "canonical_artist": "nogizaka46", "rank": 87, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-05-30", "year": 2019, "issue": 108, "volid": 36765, "canonical_artist": "nogizaka46", "rank": 90, "title": "\u66D6\u6627" }, { "published_at": "2019-05-31", "year": 2019, "issue": 109, "volid": 36777, "canonical_artist": "nogizaka46", "rank": 25, "title": "Sing Out!" }, { "published_at": "2019-05-31", "year": 2019, "issue": 109, "volid": 36777, "canonical_artist": "nogizaka46", "rank": 82, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-05-31", "year": 2019, "issue": 109, "volid": 36777, "canonical_artist": "nogizaka46", "rank": 91, "title": "\u66D6\u6627" }, { "published_at": "2019-05-31", "year": 2019, "issue": 109, "volid": 36777, "canonical_artist": "nogizaka46", "rank": 98, "title": "\u5E73\u884C\u7DDA" }, { "published_at": "2019-06-03", "year": 2019, "issue": 110, "volid": 36797, "canonical_artist": "nogizaka46", "rank": 32, "title": "Sing Out!" }, { "published_at": "2019-06-03", "year": 2019, "issue": 110, "volid": 36797, "canonical_artist": "nogizaka46", "rank": 71, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-03", "year": 2019, "issue": 110, "volid": 36797, "canonical_artist": "nogizaka46", "rank": 90, "title": "\u66D6\u6627" }, { "published_at": "2019-06-03", "year": 2019, "issue": 110, "volid": 36797, "canonical_artist": "nogizaka46", "rank": 94, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-06-04", "year": 2019, "issue": 111, "volid": 36812, "canonical_artist": "nogizaka46", "rank": 27, "title": "Sing Out!" }, { "published_at": "2019-06-04", "year": 2019, "issue": 111, "volid": 36812, "canonical_artist": "nogizaka46", "rank": 66, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-04", "year": 2019, "issue": 111, "volid": 36812, "canonical_artist": "nogizaka46", "rank": 93, "title": "\u5E73\u884C\u7DDA" }, { "published_at": "2019-06-04", "year": 2019, "issue": 111, "volid": 36812, "canonical_artist": "nogizaka46", "rank": 97, "title": "\u66D6\u6627" }, { "published_at": "2019-06-04", "year": 2019, "issue": 111, "volid": 36812, "canonical_artist": "nogizaka46", "rank": 99, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-06-05", "year": 2019, "issue": 112, "volid": 36828, "canonical_artist": "nogizaka46", "rank": 26, "title": "Sing Out!" }, { "published_at": "2019-06-05", "year": 2019, "issue": 112, "volid": 36828, "canonical_artist": "nogizaka46", "rank": 70, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-05", "year": 2019, "issue": 112, "volid": 36828, "canonical_artist": "nogizaka46", "rank": 97, "title": "\u66D6\u6627" }, { "published_at": "2019-06-05", "year": 2019, "issue": 112, "volid": 36828, "canonical_artist": "nogizaka46", "rank": 100, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-06-06", "year": 2019, "issue": 113, "volid": 36851, "canonical_artist": "nogizaka46", "rank": 26, "title": "Sing Out!" }, { "published_at": "2019-06-06", "year": 2019, "issue": 113, "volid": 36851, "canonical_artist": "nogizaka46", "rank": 79, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-06", "year": 2019, "issue": 113, "volid": 36851, "canonical_artist": "nogizaka46", "rank": 98, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-06-06", "year": 2019, "issue": 113, "volid": 36851, "canonical_artist": "nogizaka46", "rank": 100, "title": "\u66D6\u6627" }, { "published_at": "2019-06-07", "year": 2019, "issue": 114, "volid": 36860, "canonical_artist": "nogizaka46", "rank": 21, "title": "Sing Out!" }, { "published_at": "2019-06-07", "year": 2019, "issue": 114, "volid": 36860, "canonical_artist": "nogizaka46", "rank": 75, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-10", "year": 2019, "issue": 115, "volid": 36880, "canonical_artist": "nogizaka46", "rank": 22, "title": "Sing Out!" }, { "published_at": "2019-06-10", "year": 2019, "issue": 115, "volid": 36880, "canonical_artist": "nogizaka46", "rank": 79, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-11", "year": 2019, "issue": 116, "volid": 36896, "canonical_artist": "nogizaka46", "rank": 17, "title": "Sing Out!" }, { "published_at": "2019-06-11", "year": 2019, "issue": 116, "volid": 36896, "canonical_artist": "nogizaka46", "rank": 75, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-11", "year": 2019, "issue": 116, "volid": 36896, "canonical_artist": "nogizaka46", "rank": 98, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-06-11", "year": 2019, "issue": 116, "volid": 36896, "canonical_artist": "nogizaka46", "rank": 100, "title": "Am I Loving?" }, { "published_at": "2019-06-12", "year": 2019, "issue": 117, "volid": 36918, "canonical_artist": "nogizaka46", "rank": 11, "title": "Sing Out!" }, { "published_at": "2019-06-12", "year": 2019, "issue": 117, "volid": 36918, "canonical_artist": "nogizaka46", "rank": 18, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-12", "year": 2019, "issue": 117, "volid": 36918, "canonical_artist": "nogizaka46", "rank": 99, "title": "\u5E73\u884C\u7DDA" }, { "published_at": "2019-06-13", "year": 2019, "issue": 118, "volid": 36933, "canonical_artist": "nogizaka46", "rank": 14, "title": "Sing Out!" }, { "published_at": "2019-06-13", "year": 2019, "issue": 118, "volid": 36933, "canonical_artist": "nogizaka46", "rank": 34, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-14", "year": 2019, "issue": 119, "volid": 36946, "canonical_artist": "nogizaka46", "rank": 14, "title": "Sing Out!" }, { "published_at": "2019-06-14", "year": 2019, "issue": 119, "volid": 36946, "canonical_artist": "nogizaka46", "rank": 46, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-17", "year": 2019, "issue": 120, "volid": 36971, "canonical_artist": "nogizaka46", "rank": 14, "title": "Sing Out!" }, { "published_at": "2019-06-17", "year": 2019, "issue": 120, "volid": 36971, "canonical_artist": "nogizaka46", "rank": 61, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-17", "year": 2019, "issue": 120, "volid": 36971, "canonical_artist": "nogizaka46", "rank": 97, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-06-17", "year": 2019, "issue": 120, "volid": 36971, "canonical_artist": "nogizaka46", "rank": 98, "title": "\u5E73\u884C\u7DDA" }, { "published_at": "2019-06-17", "year": 2019, "issue": 120, "volid": 36971, "canonical_artist": "nogizaka46", "rank": 100, "title": "Am I Loving?" }, { "published_at": "2019-06-18", "year": 2019, "issue": 121, "volid": 36985, "canonical_artist": "nogizaka46", "rank": 12, "title": "Sing Out!" }, { "published_at": "2019-06-18", "year": 2019, "issue": 121, "volid": 36985, "canonical_artist": "nogizaka46", "rank": 69, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-18", "year": 2019, "issue": 121, "volid": 36985, "canonical_artist": "nogizaka46", "rank": 98, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-06-18", "year": 2019, "issue": 121, "volid": 36985, "canonical_artist": "nogizaka46", "rank": 100, "title": "\u5E73\u884C\u7DDA" }, { "published_at": "2019-06-19", "year": 2019, "issue": 122, "volid": 36999, "canonical_artist": "nogizaka46", "rank": 12, "title": "Sing Out!" }, { "published_at": "2019-06-19", "year": 2019, "issue": 122, "volid": 36999, "canonical_artist": "nogizaka46", "rank": 59, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-19", "year": 2019, "issue": 122, "volid": 36999, "canonical_artist": "nogizaka46", "rank": 96, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-06-19", "year": 2019, "issue": 122, "volid": 36999, "canonical_artist": "nogizaka46", "rank": 99, "title": "Am I Loving?" }, { "published_at": "2019-06-20", "year": 2019, "issue": 123, "volid": 37020, "canonical_artist": "nogizaka46", "rank": 12, "title": "Sing Out!" }, { "published_at": "2019-06-20", "year": 2019, "issue": 123, "volid": 37020, "canonical_artist": "nogizaka46", "rank": 67, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-21", "year": 2019, "issue": 124, "volid": 37027, "canonical_artist": "nogizaka46", "rank": 14, "title": "\u5E73\u884C\u7DDA" }, { "published_at": "2019-06-21", "year": 2019, "issue": 124, "volid": 37027, "canonical_artist": "nogizaka46", "rank": 21, "title": "Sing Out!" }, { "published_at": "2019-06-21", "year": 2019, "issue": 124, "volid": 37027, "canonical_artist": "nogizaka46", "rank": 42, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-06-21", "year": 2019, "issue": 124, "volid": 37027, "canonical_artist": "nogizaka46", "rank": 70, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-24", "year": 2019, "issue": 125, "volid": 37046, "canonical_artist": "nogizaka46", "rank": 15, "title": "Sing Out!" }, { "published_at": "2019-06-24", "year": 2019, "issue": 125, "volid": 37046, "canonical_artist": "nogizaka46", "rank": 47, "title": "\u5E73\u884C\u7DDA" }, { "published_at": "2019-06-24", "year": 2019, "issue": 125, "volid": 37046, "canonical_artist": "nogizaka46", "rank": 58, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-24", "year": 2019, "issue": 125, "volid": 37046, "canonical_artist": "nogizaka46", "rank": 63, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-06-24", "year": 2019, "issue": 125, "volid": 37046, "canonical_artist": "nogizaka46", "rank": 88, "title": "Aimai" }, { "published_at": "2019-06-24", "year": 2019, "issue": 125, "volid": 37046, "canonical_artist": "nogizaka46", "rank": 94, "title": "Am I Loving?" }, { "published_at": "2019-06-25", "year": 2019, "issue": 126, "volid": 37066, "canonical_artist": "nogizaka46", "rank": 15, "title": "Sing Out!" }, { "published_at": "2019-06-25", "year": 2019, "issue": 126, "volid": 37066, "canonical_artist": "nogizaka46", "rank": 53, "title": "\u5E73\u884C\u7DDA" }, { "published_at": "2019-06-25", "year": 2019, "issue": 126, "volid": 37066, "canonical_artist": "nogizaka46", "rank": 56, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-25", "year": 2019, "issue": 126, "volid": 37066, "canonical_artist": "nogizaka46", "rank": 64, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-06-25", "year": 2019, "issue": 126, "volid": 37066, "canonical_artist": "nogizaka46", "rank": 86, "title": "Aimai" }, { "published_at": "2019-06-25", "year": 2019, "issue": 126, "volid": 37066, "canonical_artist": "nogizaka46", "rank": 90, "title": "Am I Loving?" }, { "published_at": "2019-06-26", "year": 2019, "issue": 127, "volid": 37083, "canonical_artist": "nogizaka46", "rank": 14, "title": "Sing Out!" }, { "published_at": "2019-06-26", "year": 2019, "issue": 127, "volid": 37083, "canonical_artist": "nogizaka46", "rank": 28, "title": "Am I Loving?" }, { "published_at": "2019-06-26", "year": 2019, "issue": 127, "volid": 37083, "canonical_artist": "nogizaka46", "rank": 55, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-26", "year": 2019, "issue": 127, "volid": 37083, "canonical_artist": "nogizaka46", "rank": 70, "title": "\u5E73\u884C\u7DDA" }, { "published_at": "2019-06-26", "year": 2019, "issue": 127, "volid": 37083, "canonical_artist": "nogizaka46", "rank": 83, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-06-26", "year": 2019, "issue": 127, "volid": 37083, "canonical_artist": "nogizaka46", "rank": 93, "title": "Aimai" }, { "published_at": "2019-06-27", "year": 2019, "issue": 128, "volid": 37096, "canonical_artist": "nogizaka46", "rank": 12, "title": "Sing Out!" }, { "published_at": "2019-06-27", "year": 2019, "issue": 128, "volid": 37096, "canonical_artist": "nogizaka46", "rank": 18, "title": "Am I Loving?" }, { "published_at": "2019-06-27", "year": 2019, "issue": 128, "volid": 37096, "canonical_artist": "nogizaka46", "rank": 64, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-27", "year": 2019, "issue": 128, "volid": 37096, "canonical_artist": "nogizaka46", "rank": 71, "title": "\u5E73\u884C\u7DDA" }, { "published_at": "2019-06-27", "year": 2019, "issue": 128, "volid": 37096, "canonical_artist": "nogizaka46", "rank": 80, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-06-27", "year": 2019, "issue": 128, "volid": 37096, "canonical_artist": "nogizaka46", "rank": 92, "title": "Aimai" }, { "published_at": "2019-06-28", "year": 2019, "issue": 129, "volid": 37107, "canonical_artist": "nogizaka46", "rank": 14, "title": "Sing Out!" }, { "published_at": "2019-06-28", "year": 2019, "issue": 129, "volid": 37107, "canonical_artist": "nogizaka46", "rank": 33, "title": "Am I Loving?" }, { "published_at": "2019-06-28", "year": 2019, "issue": 129, "volid": 37107, "canonical_artist": "nogizaka46", "rank": 60, "title": "\u6ED1\u8D70\u8DEF" }, { "published_at": "2019-06-28", "year": 2019, "issue": 129, "volid": 37107, "canonical_artist": "nogizaka46", "rank": 70, "title": "\u5E73\u884C\u7DDA" }, { "published_at": "2019-06-28", "year": 2019, "issue": 129, "volid": 37107, "canonical_artist": "nogizaka46", "rank": 81, "title": "4\u756A\u76EE\u306E\u5149" }, { "published_at": "2019-07-26", "year": 2019, "issue": 149, "volid": 37443, "canonical_artist": "hinatazaka46", "rank": 51, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-07-29", "year": 2019, "issue": 150, "volid": 37465, "canonical_artist": "hinatazaka46", "rank": 36, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-07-30", "year": 2019, "issue": 151, "volid": 37480, "canonical_artist": "hinatazaka46", "rank": 35, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-07-31", "year": 2019, "issue": 152, "volid": 37495, "canonical_artist": "hinatazaka46", "rank": 37, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-08-01", "year": 2019, "issue": 153, "volid": 37518, "canonical_artist": "hinatazaka46", "rank": 49, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-08-02", "year": 2019, "issue": 154, "volid": 37531, "canonical_artist": "hinatazaka46", "rank": 38, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-08-05", "year": 2019, "issue": 155, "volid": 37558, "canonical_artist": "hinatazaka46", "rank": 45, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-08-06", "year": 2019, "issue": 156, "volid": 37574, "canonical_artist": "hinatazaka46", "rank": 41, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-08-07", "year": 2019, "issue": 157, "volid": 37598, "canonical_artist": "hinatazaka46", "rank": 36, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-08-08", "year": 2019, "issue": 158, "volid": 37612, "canonical_artist": "hinatazaka46", "rank": 38, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-08-09", "year": 2019, "issue": 159, "volid": 37624, "canonical_artist": "hinatazaka46", "rank": 46, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-08-12", "year": 2019, "issue": 160, "volid": 37645, "canonical_artist": "hinatazaka46", "rank": 54, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-08-13", "year": 2019, "issue": 161, "volid": 37664, "canonical_artist": "hinatazaka46", "rank": 49, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-08-14", "year": 2019, "issue": 162, "volid": 37693, "canonical_artist": "hinatazaka46", "rank": 63, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-08-15", "year": 2019, "issue": 163, "volid": 37707, "canonical_artist": "hinatazaka46", "rank": 57, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-08-16", "year": 2019, "issue": 164, "volid": 37717, "canonical_artist": "hinatazaka46", "rank": 58, "title": "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9" }, { "published_at": "2019-09-06", "year": 2019, "issue": 179, "volid": 37993, "canonical_artist": "nogizaka46", "rank": 60, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-06", "year": 2019, "issue": 179, "volid": 37993, "canonical_artist": "nogizaka46", "rank": 94, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-06", "year": 2019, "issue": 179, "volid": 37993, "canonical_artist": "nogizaka46", "rank": 99, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-09", "year": 2019, "issue": 180, "volid": 38018, "canonical_artist": "nogizaka46", "rank": 40, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-09", "year": 2019, "issue": 180, "volid": 38018, "canonical_artist": "nogizaka46", "rank": 65, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-09", "year": 2019, "issue": 180, "volid": 38018, "canonical_artist": "nogizaka46", "rank": 73, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-09", "year": 2019, "issue": 180, "volid": 38018, "canonical_artist": "nogizaka46", "rank": 74, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-09", "year": 2019, "issue": 180, "volid": 38018, "canonical_artist": "nogizaka46", "rank": 80, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-09", "year": 2019, "issue": 180, "volid": 38018, "canonical_artist": "nogizaka46", "rank": 81, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-10", "year": 2019, "issue": 181, "volid": 38034, "canonical_artist": "nogizaka46", "rank": 35, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-10", "year": 2019, "issue": 181, "volid": 38034, "canonical_artist": "nogizaka46", "rank": 57, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-10", "year": 2019, "issue": 181, "volid": 38034, "canonical_artist": "nogizaka46", "rank": 58, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-10", "year": 2019, "issue": 181, "volid": 38034, "canonical_artist": "nogizaka46", "rank": 66, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-10", "year": 2019, "issue": 181, "volid": 38034, "canonical_artist": "nogizaka46", "rank": 70, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-10", "year": 2019, "issue": 181, "volid": 38034, "canonical_artist": "nogizaka46", "rank": 71, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-10", "year": 2019, "issue": 181, "volid": 38034, "canonical_artist": "nogizaka46", "rank": 78, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-09-11", "year": 2019, "issue": 182, "volid": 38054, "canonical_artist": "nogizaka46", "rank": 37, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-11", "year": 2019, "issue": 182, "volid": 38054, "canonical_artist": "nogizaka46", "rank": 60, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-11", "year": 2019, "issue": 182, "volid": 38054, "canonical_artist": "nogizaka46", "rank": 68, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-11", "year": 2019, "issue": 182, "volid": 38054, "canonical_artist": "nogizaka46", "rank": 75, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-11", "year": 2019, "issue": 182, "volid": 38054, "canonical_artist": "nogizaka46", "rank": 89, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-11", "year": 2019, "issue": 182, "volid": 38054, "canonical_artist": "nogizaka46", "rank": 90, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-11", "year": 2019, "issue": 182, "volid": 38054, "canonical_artist": "nogizaka46", "rank": 92, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-09-12", "year": 2019, "issue": 183, "volid": 38068, "canonical_artist": "nogizaka46", "rank": 30, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-12", "year": 2019, "issue": 183, "volid": 38068, "canonical_artist": "nogizaka46", "rank": 41, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-09-12", "year": 2019, "issue": 183, "volid": 38068, "canonical_artist": "nogizaka46", "rank": 52, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-12", "year": 2019, "issue": 183, "volid": 38068, "canonical_artist": "nogizaka46", "rank": 58, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-12", "year": 2019, "issue": 183, "volid": 38068, "canonical_artist": "nogizaka46", "rank": 63, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-12", "year": 2019, "issue": 183, "volid": 38068, "canonical_artist": "nogizaka46", "rank": 77, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-12", "year": 2019, "issue": 183, "volid": 38068, "canonical_artist": "nogizaka46", "rank": 81, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-13", "year": 2019, "issue": 184, "volid": 38083, "canonical_artist": "nogizaka46", "rank": 27, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-13", "year": 2019, "issue": 184, "volid": 38083, "canonical_artist": "nogizaka46", "rank": 52, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-13", "year": 2019, "issue": 184, "volid": 38083, "canonical_artist": "nogizaka46", "rank": 60, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-13", "year": 2019, "issue": 184, "volid": 38083, "canonical_artist": "nogizaka46", "rank": 67, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-09-13", "year": 2019, "issue": 184, "volid": 38083, "canonical_artist": "nogizaka46", "rank": 71, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-13", "year": 2019, "issue": 184, "volid": 38083, "canonical_artist": "nogizaka46", "rank": 78, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-13", "year": 2019, "issue": 184, "volid": 38083, "canonical_artist": "nogizaka46", "rank": 81, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-16", "year": 2019, "issue": 185, "volid": 38104, "canonical_artist": "nogizaka46", "rank": 15, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-16", "year": 2019, "issue": 185, "volid": 38104, "canonical_artist": "nogizaka46", "rank": 46, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-16", "year": 2019, "issue": 185, "volid": 38104, "canonical_artist": "nogizaka46", "rank": 55, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-16", "year": 2019, "issue": 185, "volid": 38104, "canonical_artist": "nogizaka46", "rank": 56, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-16", "year": 2019, "issue": 185, "volid": 38104, "canonical_artist": "nogizaka46", "rank": 60, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-09-16", "year": 2019, "issue": 185, "volid": 38104, "canonical_artist": "nogizaka46", "rank": 69, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-16", "year": 2019, "issue": 185, "volid": 38104, "canonical_artist": "nogizaka46", "rank": 70, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-17", "year": 2019, "issue": 186, "volid": 38124, "canonical_artist": "nogizaka46", "rank": 16, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-17", "year": 2019, "issue": 186, "volid": 38124, "canonical_artist": "nogizaka46", "rank": 39, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-17", "year": 2019, "issue": 186, "volid": 38124, "canonical_artist": "nogizaka46", "rank": 47, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-17", "year": 2019, "issue": 186, "volid": 38124, "canonical_artist": "nogizaka46", "rank": 56, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-17", "year": 2019, "issue": 186, "volid": 38124, "canonical_artist": "nogizaka46", "rank": 58, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-17", "year": 2019, "issue": 186, "volid": 38124, "canonical_artist": "nogizaka46", "rank": 59, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-09-17", "year": 2019, "issue": 186, "volid": 38124, "canonical_artist": "nogizaka46", "rank": 63, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-18", "year": 2019, "issue": 187, "volid": 38136, "canonical_artist": "nogizaka46", "rank": 19, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-18", "year": 2019, "issue": 187, "volid": 38136, "canonical_artist": "nogizaka46", "rank": 51, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-18", "year": 2019, "issue": 187, "volid": 38136, "canonical_artist": "nogizaka46", "rank": 54, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-18", "year": 2019, "issue": 187, "volid": 38136, "canonical_artist": "nogizaka46", "rank": 56, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-18", "year": 2019, "issue": 187, "volid": 38136, "canonical_artist": "nogizaka46", "rank": 69, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-18", "year": 2019, "issue": 187, "volid": 38136, "canonical_artist": "nogizaka46", "rank": 71, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-18", "year": 2019, "issue": 187, "volid": 38136, "canonical_artist": "nogizaka46", "rank": 74, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-09-19", "year": 2019, "issue": 188, "volid": 38154, "canonical_artist": "nogizaka46", "rank": 25, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-19", "year": 2019, "issue": 188, "volid": 38154, "canonical_artist": "nogizaka46", "rank": 48, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-19", "year": 2019, "issue": 188, "volid": 38154, "canonical_artist": "nogizaka46", "rank": 57, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-19", "year": 2019, "issue": 188, "volid": 38154, "canonical_artist": "nogizaka46", "rank": 60, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-19", "year": 2019, "issue": 188, "volid": 38154, "canonical_artist": "nogizaka46", "rank": 69, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-19", "year": 2019, "issue": 188, "volid": 38154, "canonical_artist": "nogizaka46", "rank": 76, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-19", "year": 2019, "issue": 188, "volid": 38154, "canonical_artist": "nogizaka46", "rank": 82, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-09-20", "year": 2019, "issue": 189, "volid": 38168, "canonical_artist": "nogizaka46", "rank": 24, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-20", "year": 2019, "issue": 189, "volid": 38168, "canonical_artist": "nogizaka46", "rank": 47, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-20", "year": 2019, "issue": 189, "volid": 38168, "canonical_artist": "nogizaka46", "rank": 54, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-20", "year": 2019, "issue": 189, "volid": 38168, "canonical_artist": "nogizaka46", "rank": 63, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-20", "year": 2019, "issue": 189, "volid": 38168, "canonical_artist": "nogizaka46", "rank": 65, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-09-20", "year": 2019, "issue": 189, "volid": 38168, "canonical_artist": "nogizaka46", "rank": 73, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-20", "year": 2019, "issue": 189, "volid": 38168, "canonical_artist": "nogizaka46", "rank": 80, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-23", "year": 2019, "issue": 190, "volid": 38192, "canonical_artist": "nogizaka46", "rank": 26, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-23", "year": 2019, "issue": 190, "volid": 38192, "canonical_artist": "nogizaka46", "rank": 49, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-23", "year": 2019, "issue": 190, "volid": 38192, "canonical_artist": "nogizaka46", "rank": 52, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-23", "year": 2019, "issue": 190, "volid": 38192, "canonical_artist": "nogizaka46", "rank": 59, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-23", "year": 2019, "issue": 190, "volid": 38192, "canonical_artist": "nogizaka46", "rank": 62, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-09-23", "year": 2019, "issue": 190, "volid": 38192, "canonical_artist": "nogizaka46", "rank": 63, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-23", "year": 2019, "issue": 190, "volid": 38192, "canonical_artist": "nogizaka46", "rank": 67, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-24", "year": 2019, "issue": 191, "volid": 38208, "canonical_artist": "nogizaka46", "rank": 27, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-24", "year": 2019, "issue": 191, "volid": 38208, "canonical_artist": "nogizaka46", "rank": 48, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-24", "year": 2019, "issue": 191, "volid": 38208, "canonical_artist": "nogizaka46", "rank": 50, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-24", "year": 2019, "issue": 191, "volid": 38208, "canonical_artist": "nogizaka46", "rank": 56, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-24", "year": 2019, "issue": 191, "volid": 38208, "canonical_artist": "nogizaka46", "rank": 57, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-24", "year": 2019, "issue": 191, "volid": 38208, "canonical_artist": "nogizaka46", "rank": 60, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-24", "year": 2019, "issue": 191, "volid": 38208, "canonical_artist": "nogizaka46", "rank": 66, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-09-25", "year": 2019, "issue": 192, "volid": 38231, "canonical_artist": "nogizaka46", "rank": 30, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-25", "year": 2019, "issue": 192, "volid": 38231, "canonical_artist": "nogizaka46", "rank": 57, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-25", "year": 2019, "issue": 192, "volid": 38231, "canonical_artist": "nogizaka46", "rank": 59, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-25", "year": 2019, "issue": 192, "volid": 38231, "canonical_artist": "nogizaka46", "rank": 64, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-25", "year": 2019, "issue": 192, "volid": 38231, "canonical_artist": "nogizaka46", "rank": 65, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-25", "year": 2019, "issue": 192, "volid": 38231, "canonical_artist": "nogizaka46", "rank": 68, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-25", "year": 2019, "issue": 192, "volid": 38231, "canonical_artist": "nogizaka46", "rank": 76, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-09-26", "year": 2019, "issue": 193, "volid": 38254, "canonical_artist": "nogizaka46", "rank": 27, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-26", "year": 2019, "issue": 193, "volid": 38254, "canonical_artist": "nogizaka46", "rank": 60, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-26", "year": 2019, "issue": 193, "volid": 38254, "canonical_artist": "nogizaka46", "rank": 66, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-26", "year": 2019, "issue": 193, "volid": 38254, "canonical_artist": "nogizaka46", "rank": 72, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-26", "year": 2019, "issue": 193, "volid": 38254, "canonical_artist": "nogizaka46", "rank": 75, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-26", "year": 2019, "issue": 193, "volid": 38254, "canonical_artist": "nogizaka46", "rank": 80, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-26", "year": 2019, "issue": 193, "volid": 38254, "canonical_artist": "nogizaka46", "rank": 88, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-09-27", "year": 2019, "issue": 194, "volid": 38261, "canonical_artist": "nogizaka46", "rank": 37, "title": "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044 (\u9ECE\u660E\u6765\u4E34\u524D\u65E0\u9700\u901E\u5F3A)" }, { "published_at": "2019-09-27", "year": 2019, "issue": 194, "volid": 38261, "canonical_artist": "nogizaka46", "rank": 63, "title": "\u50D5\u306E\u3053\u3068\u3001\u77E5\u3063\u3066\u308B (\u4F60\u8BA4\u8BC6\u6211\u5417)" }, { "published_at": "2019-09-27", "year": 2019, "issue": 194, "volid": 38261, "canonical_artist": "nogizaka46", "rank": 65, "title": "\u8DEF\u9762\u96FB\u8ECA\u306E\u8857 (\u6709\u8F68\u7535\u8F66\u7684\u8857\u9053)" }, { "published_at": "2019-09-27", "year": 2019, "issue": 194, "volid": 38261, "canonical_artist": "nogizaka46", "rank": 78, "title": "\u6642\u3005 \u601D\u3044\u51FA\u3057\u3066\u304F\u3060\u3055\u3044 (\u8BF7\u65F6\u5E38\u60F3\u8D77\u6211)" }, { "published_at": "2019-09-27", "year": 2019, "issue": 194, "volid": 38261, "canonical_artist": "nogizaka46", "rank": 87, "title": "~Do my best~\u3058\u3083\u610F\u5473\u306F\u306A\u3044" }, { "published_at": "2019-09-27", "year": 2019, "issue": 194, "volid": 38261, "canonical_artist": "nogizaka46", "rank": 89, "title": "\u50D5\u306E\u601D\u3044\u8FBC\u307F" }, { "published_at": "2019-09-27", "year": 2019, "issue": 194, "volid": 38261, "canonical_artist": "nogizaka46", "rank": 94, "title": "\u56F3\u66F8\u5BA4\u306E\u541B\u3078 (\u7ED9\u56FE\u4E66\u5BA4\u7684\u4F60)" }, { "published_at": "2019-10-10", "year": 2019, "issue": 203, "volid": 38456, "canonical_artist": "hinatazaka46", "rank": 58, "title": "\u3053\u3093\u306A\u306B\u597D\u304D\u306B\u306A\u3063\u3061\u3083\u3063\u3066\u3044\u3044\u306E" }, { "published_at": "2019-10-11", "year": 2019, "issue": 204, "volid": 38470, "canonical_artist": "hinatazaka46", "rank": 32, "title": "\u3053\u3093\u306A\u306B\u597D\u304D\u306B\u306A\u3063\u3061\u3083\u3063\u3066\u3044\u3044\u306E" }, { "published_at": "2019-10-14", "year": 2019, "issue": 205, "volid": 38502, "canonical_artist": "hinatazaka46", "rank": 30, "title": "\u3053\u3093\u306A\u306B\u597D\u304D\u306B\u306A\u3063\u3061\u3083\u3063\u3066\u3044\u3044\u306E" }, { "published_at": "2019-10-15", "year": 2019, "issue": 206, "volid": 38521, "canonical_artist": "hinatazaka46", "rank": 35, "title": "\u3053\u3093\u306A\u306B\u597D\u304D\u306B\u306A\u3063\u3061\u3083\u3063\u3066\u3044\u3044\u306E" }, { "published_at": "2019-10-16", "year": 2019, "issue": 207, "volid": 38548, "canonical_artist": "hinatazaka46", "rank": 36, "title": "\u3053\u3093\u306A\u306B\u597D\u304D\u306B\u306A\u3063\u3061\u3083\u3063\u3066\u3044\u3044\u306E" }, { "published_at": "2019-10-17", "year": 2019, "issue": 208, "volid": 38567, "canonical_artist": "hinatazaka46", "rank": 42, "title": "\u3053\u3093\u306A\u306B\u597D\u304D\u306B\u306A\u3063\u3061\u3083\u3063\u3066\u3044\u3044\u306E" }, { "published_at": "2019-10-18", "year": 2019, "issue": 209, "volid": 38579, "canonical_artist": "hinatazaka46", "rank": 41, "title": "\u3053\u3093\u306A\u306B\u597D\u304D\u306B\u306A\u3063\u3061\u3083\u3063\u3066\u3044\u3044\u306E" }, { "published_at": "2019-10-21", "year": 2019, "issue": 210, "volid": 38615, "canonical_artist": "hinatazaka46", "rank": 44, "title": "\u3053\u3093\u306A\u306B\u597D\u304D\u306B\u306A\u3063\u3061\u3083\u3063\u3066\u3044\u3044\u306E" }, { "published_at": "2019-10-22", "year": 2019, "issue": 211, "volid": 38639, "canonical_artist": "hinatazaka46", "rank": 48, "title": "\u3053\u3093\u306A\u306B\u597D\u304D\u306B\u306A\u3063\u3061\u3083\u3063\u3066\u3044\u3044\u306E" }, { "published_at": "2019-10-23", "year": 2019, "issue": 212, "volid": 38662, "canonical_artist": "hinatazaka46", "rank": 40, "title": "\u3053\u3093\u306A\u306B\u597D\u304D\u306B\u306A\u3063\u3061\u3083\u3063\u3066\u3044\u3044\u306E" }, { "published_at": "2019-10-24", "year": 2019, "issue": 213, "volid": 38677, "canonical_artist": "hinatazaka46", "rank": 52, "title": "\u3053\u3093\u306A\u306B\u597D\u304D\u306B\u306A\u3063\u3061\u3083\u3063\u3066\u3044\u3044\u306E" }, { "published_at": "2019-10-25", "year": 2019, "issue": 214, "volid": 38698, "canonical_artist": "hinatazaka46", "rank": 65, "title": "\u3053\u3093\u306A\u306B\u597D\u304D\u306B\u306A\u3063\u3061\u3083\u3063\u3066\u3044\u3044\u306E" }, { "published_at": "2019-10-28", "year": 2019, "issue": 215, "volid": 38733, "canonical_artist": "hinatazaka46", "rank": 54, "title": "Konnani Sukini Nacchatte Iino ?" }, { "published_at": "2019-10-29", "year": 2019, "issue": 216, "volid": 38754, "canonical_artist": "hinatazaka46", "rank": 57, "title": "Konnani Sukini Nacchatte Iino ?" }, { "published_at": "2019-10-30", "year": 2019, "issue": 217, "volid": 38778, "canonical_artist": "hinatazaka46", "rank": 65, "title": "Konnani Sukini Nacchatte Iino ?" }, { "published_at": "2019-10-31", "year": 2019, "issue": 218, "volid": 38797, "canonical_artist": "hinatazaka46", "rank": 59, "title": "Konnani Sukini Nacchatte Iino ?" }, { "published_at": "2019-11-01", "year": 2019, "issue": 219, "volid": 38808, "canonical_artist": "hinatazaka46", "rank": 50, "title": "Konnani Sukini Nacchatte Iino ?" }, { "published_at": "2020-01-13", "year": 2020, "issue": 9, "volid": 40002, "canonical_artist": "hinatazaka46", "rank": 82, "title": "\u30AD\u30E5\u30F3 (\u5FC3\u52A8\u4E86)(Live)" }, { "published_at": "2020-01-14", "year": 2020, "issue": 10, "volid": 40019, "canonical_artist": "hinatazaka46", "rank": 97, "title": "\u30AD\u30E5\u30F3 (\u5FC3\u52A8\u4E86)(Live)" }, { "published_at": "2020-01-15", "year": 2020, "issue": 11, "volid": 40040, "canonical_artist": "hinatazaka46", "rank": 92, "title": "\u30B7\u30F3\u30AF\u30ED\u30CB\u30B7\u30C6\u30A3 (Live)" }, { "published_at": "2020-01-15", "year": 2020, "issue": 11, "volid": 40040, "canonical_artist": "hinatazaka46", "rank": 94, "title": "\u30AD\u30E5\u30F3 (\u5FC3\u52A8\u4E86)(Live)" }, { "published_at": "2020-01-16", "year": 2020, "issue": 12, "volid": 40066, "canonical_artist": "hinatazaka46", "rank": 94, "title": "\u30B7\u30F3\u30AF\u30ED\u30CB\u30B7\u30C6\u30A3 (Live)" }, { "published_at": "2020-01-17", "year": 2020, "issue": 13, "volid": 40077, "canonical_artist": "hinatazaka46", "rank": 95, "title": "\u30B7\u30F3\u30AF\u30ED\u30CB\u30B7\u30C6\u30A3 (Live)" }, { "published_at": "2020-01-20", "year": 2020, "issue": 14, "volid": 40113, "canonical_artist": "hinatazaka46", "rank": 88, "title": "\u30B7\u30F3\u30AF\u30ED\u30CB\u30B7\u30C6\u30A3 (Live)" }, { "published_at": "2020-01-21", "year": 2020, "issue": 15, "volid": 40134, "canonical_artist": "hinatazaka46", "rank": 91, "title": "\u30B7\u30F3\u30AF\u30ED\u30CB\u30B7\u30C6\u30A3 (Live)" }, { "published_at": "2020-03-13", "year": 2020, "issue": 53, "volid": 42711, "canonical_artist": "hinatazaka46", "rank": 80, "title": "\u30BD\u30F3\u30CA\u30B3\u30C8\u30CA\u30A4\u30E8 (\u6CA1\u90A3\u56DE\u4E8B)" }, { "published_at": "2020-03-16", "year": 2020, "issue": 54, "volid": 42753, "canonical_artist": "hinatazaka46", "rank": 34, "title": "\u30BD\u30F3\u30CA\u30B3\u30C8\u30CA\u30A4\u30E8 (\u6CA1\u90A3\u56DE\u4E8B)" }, { "published_at": "2020-03-17", "year": 2020, "issue": 55, "volid": 42776, "canonical_artist": "hinatazaka46", "rank": 35, "title": "\u30BD\u30F3\u30CA\u30B3\u30C8\u30CA\u30A4\u30E8 (\u6CA1\u90A3\u56DE\u4E8B)" }, { "published_at": "2020-03-18", "year": 2020, "issue": 56, "volid": 42797, "canonical_artist": "hinatazaka46", "rank": 48, "title": "\u30BD\u30F3\u30CA\u30B3\u30C8\u30CA\u30A4\u30E8 (\u6CA1\u90A3\u56DE\u4E8B)" }, { "published_at": "2020-03-19", "year": 2020, "issue": 57, "volid": 42823, "canonical_artist": "hinatazaka46", "rank": 38, "title": "\u30BD\u30F3\u30CA\u30B3\u30C8\u30CA\u30A4\u30E8 (\u6CA1\u90A3\u56DE\u4E8B)" }, { "published_at": "2020-03-20", "year": 2020, "issue": 58, "volid": 42838, "canonical_artist": "hinatazaka46", "rank": 43, "title": "\u30BD\u30F3\u30CA\u30B3\u30C8\u30CA\u30A4\u30E8 (\u6CA1\u90A3\u56DE\u4E8B)" }, { "published_at": "2020-03-26", "year": 2020, "issue": 62, "volid": 42954, "canonical_artist": "nogizaka46", "rank": 37, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-03-26", "year": 2020, "issue": 62, "volid": 42954, "canonical_artist": "nogizaka46", "rank": 57, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-03-26", "year": 2020, "issue": 62, "volid": 42954, "canonical_artist": "nogizaka46", "rank": 58, "title": "I see\u2026" }, { "published_at": "2020-03-26", "year": 2020, "issue": 62, "volid": 42954, "canonical_artist": "nogizaka46", "rank": 64, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-03-26", "year": 2020, "issue": 62, "volid": 42954, "canonical_artist": "nogizaka46", "rank": 74, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-03-26", "year": 2020, "issue": 62, "volid": 42954, "canonical_artist": "nogizaka46", "rank": 75, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-03-26", "year": 2020, "issue": 62, "volid": 42954, "canonical_artist": "nogizaka46", "rank": 77, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-03-27", "year": 2020, "issue": 63, "volid": 42981, "canonical_artist": "nogizaka46", "rank": 38, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-03-27", "year": 2020, "issue": 63, "volid": 42981, "canonical_artist": "nogizaka46", "rank": 50, "title": "I see\u2026" }, { "published_at": "2020-03-27", "year": 2020, "issue": 63, "volid": 42981, "canonical_artist": "nogizaka46", "rank": 62, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-03-27", "year": 2020, "issue": 63, "volid": 42981, "canonical_artist": "nogizaka46", "rank": 65, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-03-27", "year": 2020, "issue": 63, "volid": 42981, "canonical_artist": "nogizaka46", "rank": 70, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-03-27", "year": 2020, "issue": 63, "volid": 42981, "canonical_artist": "nogizaka46", "rank": 71, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-03-27", "year": 2020, "issue": 63, "volid": 42981, "canonical_artist": "nogizaka46", "rank": 75, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-03-30", "year": 2020, "issue": 64, "volid": 43022, "canonical_artist": "nogizaka46", "rank": 33, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-03-30", "year": 2020, "issue": 64, "volid": 43022, "canonical_artist": "nogizaka46", "rank": 39, "title": "I see\u2026" }, { "published_at": "2020-03-30", "year": 2020, "issue": 64, "volid": 43022, "canonical_artist": "nogizaka46", "rank": 44, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-03-30", "year": 2020, "issue": 64, "volid": 43022, "canonical_artist": "nogizaka46", "rank": 45, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-03-30", "year": 2020, "issue": 64, "volid": 43022, "canonical_artist": "nogizaka46", "rank": 48, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-03-30", "year": 2020, "issue": 64, "volid": 43022, "canonical_artist": "nogizaka46", "rank": 54, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-03-30", "year": 2020, "issue": 64, "volid": 43022, "canonical_artist": "nogizaka46", "rank": 61, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-03-31", "year": 2020, "issue": 65, "volid": 43042, "canonical_artist": "nogizaka46", "rank": 27, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-03-31", "year": 2020, "issue": 65, "volid": 43042, "canonical_artist": "nogizaka46", "rank": 37, "title": "I see\u2026" }, { "published_at": "2020-03-31", "year": 2020, "issue": 65, "volid": 43042, "canonical_artist": "nogizaka46", "rank": 41, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-03-31", "year": 2020, "issue": 65, "volid": 43042, "canonical_artist": "nogizaka46", "rank": 45, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-03-31", "year": 2020, "issue": 65, "volid": 43042, "canonical_artist": "nogizaka46", "rank": 48, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-03-31", "year": 2020, "issue": 65, "volid": 43042, "canonical_artist": "nogizaka46", "rank": 61, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-03-31", "year": 2020, "issue": 65, "volid": 43042, "canonical_artist": "nogizaka46", "rank": 62, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-04-01", "year": 2020, "issue": 66, "volid": 43065, "canonical_artist": "nogizaka46", "rank": 28, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-01", "year": 2020, "issue": 66, "volid": 43065, "canonical_artist": "nogizaka46", "rank": 38, "title": "I see\u2026" }, { "published_at": "2020-04-01", "year": 2020, "issue": 66, "volid": 43065, "canonical_artist": "nogizaka46", "rank": 43, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-01", "year": 2020, "issue": 66, "volid": 43065, "canonical_artist": "nogizaka46", "rank": 44, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-01", "year": 2020, "issue": 66, "volid": 43065, "canonical_artist": "nogizaka46", "rank": 48, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-01", "year": 2020, "issue": 66, "volid": 43065, "canonical_artist": "nogizaka46", "rank": 56, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-01", "year": 2020, "issue": 66, "volid": 43065, "canonical_artist": "nogizaka46", "rank": 65, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-04-08", "year": 2020, "issue": 71, "volid": 43210, "canonical_artist": "nogizaka46", "rank": 41, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-08", "year": 2020, "issue": 71, "volid": 43210, "canonical_artist": "nogizaka46", "rank": 61, "title": "I see\u2026" }, { "published_at": "2020-04-08", "year": 2020, "issue": 71, "volid": 43210, "canonical_artist": "nogizaka46", "rank": 79, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-08", "year": 2020, "issue": 71, "volid": 43210, "canonical_artist": "nogizaka46", "rank": 81, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-08", "year": 2020, "issue": 71, "volid": 43210, "canonical_artist": "nogizaka46", "rank": 89, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-08", "year": 2020, "issue": 71, "volid": 43210, "canonical_artist": "nogizaka46", "rank": 96, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-09", "year": 2020, "issue": 72, "volid": 43239, "canonical_artist": "nogizaka46", "rank": 5, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-09", "year": 2020, "issue": 72, "volid": 43239, "canonical_artist": "nogizaka46", "rank": 45, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-09", "year": 2020, "issue": 72, "volid": 43239, "canonical_artist": "nogizaka46", "rank": 46, "title": "I see\u2026" }, { "published_at": "2020-04-09", "year": 2020, "issue": 72, "volid": 43239, "canonical_artist": "nogizaka46", "rank": 49, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-09", "year": 2020, "issue": 72, "volid": 43239, "canonical_artist": "nogizaka46", "rank": 58, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-09", "year": 2020, "issue": 72, "volid": 43239, "canonical_artist": "nogizaka46", "rank": 60, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-09", "year": 2020, "issue": 72, "volid": 43239, "canonical_artist": "nogizaka46", "rank": 63, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-04-10", "year": 2020, "issue": 73, "volid": 43253, "canonical_artist": "nogizaka46", "rank": 3, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-10", "year": 2020, "issue": 73, "volid": 43253, "canonical_artist": "nogizaka46", "rank": 44, "title": "I see\u2026" }, { "published_at": "2020-04-10", "year": 2020, "issue": 73, "volid": 43253, "canonical_artist": "nogizaka46", "rank": 49, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-10", "year": 2020, "issue": 73, "volid": 43253, "canonical_artist": "nogizaka46", "rank": 50, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-10", "year": 2020, "issue": 73, "volid": 43253, "canonical_artist": "nogizaka46", "rank": 51, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-10", "year": 2020, "issue": 73, "volid": 43253, "canonical_artist": "nogizaka46", "rank": 56, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-10", "year": 2020, "issue": 73, "volid": 43253, "canonical_artist": "nogizaka46", "rank": 66, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-04-13", "year": 2020, "issue": 74, "volid": 43300, "canonical_artist": "nogizaka46", "rank": 3, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-13", "year": 2020, "issue": 74, "volid": 43300, "canonical_artist": "nogizaka46", "rank": 22, "title": "I see\u2026" }, { "published_at": "2020-04-13", "year": 2020, "issue": 74, "volid": 43300, "canonical_artist": "nogizaka46", "rank": 26, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-13", "year": 2020, "issue": 74, "volid": 43300, "canonical_artist": "nogizaka46", "rank": 30, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-13", "year": 2020, "issue": 74, "volid": 43300, "canonical_artist": "nogizaka46", "rank": 34, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-13", "year": 2020, "issue": 74, "volid": 43300, "canonical_artist": "nogizaka46", "rank": 36, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-13", "year": 2020, "issue": 74, "volid": 43300, "canonical_artist": "nogizaka46", "rank": 43, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-04-14", "year": 2020, "issue": 75, "volid": 43323, "canonical_artist": "nogizaka46", "rank": 4, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-14", "year": 2020, "issue": 75, "volid": 43323, "canonical_artist": "nogizaka46", "rank": 27, "title": "I see\u2026" }, { "published_at": "2020-04-14", "year": 2020, "issue": 75, "volid": 43323, "canonical_artist": "nogizaka46", "rank": 31, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-14", "year": 2020, "issue": 75, "volid": 43323, "canonical_artist": "nogizaka46", "rank": 36, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-14", "year": 2020, "issue": 75, "volid": 43323, "canonical_artist": "nogizaka46", "rank": 40, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-14", "year": 2020, "issue": 75, "volid": 43323, "canonical_artist": "nogizaka46", "rank": 43, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-14", "year": 2020, "issue": 75, "volid": 43323, "canonical_artist": "nogizaka46", "rank": 48, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-04-15", "year": 2020, "issue": 76, "volid": 43354, "canonical_artist": "nogizaka46", "rank": 3, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-15", "year": 2020, "issue": 76, "volid": 43354, "canonical_artist": "nogizaka46", "rank": 30, "title": "I see\u2026" }, { "published_at": "2020-04-15", "year": 2020, "issue": 76, "volid": 43354, "canonical_artist": "nogizaka46", "rank": 37, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-15", "year": 2020, "issue": 76, "volid": 43354, "canonical_artist": "nogizaka46", "rank": 38, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-15", "year": 2020, "issue": 76, "volid": 43354, "canonical_artist": "nogizaka46", "rank": 42, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-15", "year": 2020, "issue": 76, "volid": 43354, "canonical_artist": "nogizaka46", "rank": 47, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-15", "year": 2020, "issue": 76, "volid": 43354, "canonical_artist": "nogizaka46", "rank": 52, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-04-16", "year": 2020, "issue": 77, "volid": 43372, "canonical_artist": "nogizaka46", "rank": 6, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-16", "year": 2020, "issue": 77, "volid": 43372, "canonical_artist": "nogizaka46", "rank": 37, "title": "I see\u2026" }, { "published_at": "2020-04-16", "year": 2020, "issue": 77, "volid": 43372, "canonical_artist": "nogizaka46", "rank": 52, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-16", "year": 2020, "issue": 77, "volid": 43372, "canonical_artist": "nogizaka46", "rank": 53, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-16", "year": 2020, "issue": 77, "volid": 43372, "canonical_artist": "nogizaka46", "rank": 55, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-16", "year": 2020, "issue": 77, "volid": 43372, "canonical_artist": "nogizaka46", "rank": 56, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-16", "year": 2020, "issue": 77, "volid": 43372, "canonical_artist": "nogizaka46", "rank": 66, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-04-17", "year": 2020, "issue": 78, "volid": 43393, "canonical_artist": "nogizaka46", "rank": 6, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-17", "year": 2020, "issue": 78, "volid": 43393, "canonical_artist": "nogizaka46", "rank": 13, "title": "I see\u2026" }, { "published_at": "2020-04-17", "year": 2020, "issue": 78, "volid": 43393, "canonical_artist": "nogizaka46", "rank": 50, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-17", "year": 2020, "issue": 78, "volid": 43393, "canonical_artist": "nogizaka46", "rank": 51, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-17", "year": 2020, "issue": 78, "volid": 43393, "canonical_artist": "nogizaka46", "rank": 60, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-17", "year": 2020, "issue": 78, "volid": 43393, "canonical_artist": "nogizaka46", "rank": 62, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-17", "year": 2020, "issue": 78, "volid": 43393, "canonical_artist": "nogizaka46", "rank": 77, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-04-20", "year": 2020, "issue": 79, "volid": 43434, "canonical_artist": "nogizaka46", "rank": 6, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-20", "year": 2020, "issue": 79, "volid": 43434, "canonical_artist": "nogizaka46", "rank": 22, "title": "I see\u2026" }, { "published_at": "2020-04-20", "year": 2020, "issue": 79, "volid": 43434, "canonical_artist": "nogizaka46", "rank": 45, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-20", "year": 2020, "issue": 79, "volid": 43434, "canonical_artist": "nogizaka46", "rank": 50, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-20", "year": 2020, "issue": 79, "volid": 43434, "canonical_artist": "nogizaka46", "rank": 54, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-20", "year": 2020, "issue": 79, "volid": 43434, "canonical_artist": "nogizaka46", "rank": 60, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-20", "year": 2020, "issue": 79, "volid": 43434, "canonical_artist": "nogizaka46", "rank": 70, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-04-21", "year": 2020, "issue": 80, "volid": 43456, "canonical_artist": "nogizaka46", "rank": 7, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-21", "year": 2020, "issue": 80, "volid": 43456, "canonical_artist": "nogizaka46", "rank": 23, "title": "I see\u2026" }, { "published_at": "2020-04-21", "year": 2020, "issue": 80, "volid": 43456, "canonical_artist": "nogizaka46", "rank": 43, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-21", "year": 2020, "issue": 80, "volid": 43456, "canonical_artist": "nogizaka46", "rank": 46, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-21", "year": 2020, "issue": 80, "volid": 43456, "canonical_artist": "nogizaka46", "rank": 54, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-04-21", "year": 2020, "issue": 80, "volid": 43456, "canonical_artist": "nogizaka46", "rank": 59, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-21", "year": 2020, "issue": 80, "volid": 43456, "canonical_artist": "nogizaka46", "rank": 66, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-22", "year": 2020, "issue": 81, "volid": 43484, "canonical_artist": "nogizaka46", "rank": 10, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-22", "year": 2020, "issue": 81, "volid": 43484, "canonical_artist": "nogizaka46", "rank": 23, "title": "I see\u2026" }, { "published_at": "2020-04-22", "year": 2020, "issue": 81, "volid": 43484, "canonical_artist": "nogizaka46", "rank": 43, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-22", "year": 2020, "issue": 81, "volid": 43484, "canonical_artist": "nogizaka46", "rank": 48, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-22", "year": 2020, "issue": 81, "volid": 43484, "canonical_artist": "nogizaka46", "rank": 59, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-22", "year": 2020, "issue": 81, "volid": 43484, "canonical_artist": "nogizaka46", "rank": 69, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-22", "year": 2020, "issue": 81, "volid": 43484, "canonical_artist": "nogizaka46", "rank": 77, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-04-23", "year": 2020, "issue": 82, "volid": 43515, "canonical_artist": "nogizaka46", "rank": 12, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-23", "year": 2020, "issue": 82, "volid": 43515, "canonical_artist": "nogizaka46", "rank": 27, "title": "I see\u2026" }, { "published_at": "2020-04-23", "year": 2020, "issue": 82, "volid": 43515, "canonical_artist": "nogizaka46", "rank": 44, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-23", "year": 2020, "issue": 82, "volid": 43515, "canonical_artist": "nogizaka46", "rank": 54, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-23", "year": 2020, "issue": 82, "volid": 43515, "canonical_artist": "nogizaka46", "rank": 61, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-23", "year": 2020, "issue": 82, "volid": 43515, "canonical_artist": "nogizaka46", "rank": 67, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-23", "year": 2020, "issue": 82, "volid": 43515, "canonical_artist": "nogizaka46", "rank": 72, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-04-24", "year": 2020, "issue": 83, "volid": 43533, "canonical_artist": "nogizaka46", "rank": 10, "title": "I see\u2026" }, { "published_at": "2020-04-24", "year": 2020, "issue": 83, "volid": 43533, "canonical_artist": "nogizaka46", "rank": 15, "title": "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272 (\u5E78\u798F\u7684\u4FDD\u62A4\u8272)" }, { "published_at": "2020-04-24", "year": 2020, "issue": 83, "volid": 43533, "canonical_artist": "nogizaka46", "rank": 44, "title": "\u30A2\u30CA\u30B9\u30BF\u30FC\u30B7\u30E3 (\u5B89\u5A1C\u65AF\u5854\u897F\u5A05)" }, { "published_at": "2020-04-24", "year": 2020, "issue": 83, "volid": 43533, "canonical_artist": "nogizaka46", "rank": 56, "title": "\u3058\u3083\u3042\u306D\u3002" }, { "published_at": "2020-04-24", "year": 2020, "issue": 83, "volid": 43533, "canonical_artist": "nogizaka46", "rank": 65, "title": "\u30B5\u30E8\u30CA\u30E9 Stay with me" }, { "published_at": "2020-04-24", "year": 2020, "issue": 83, "volid": 43533, "canonical_artist": "nogizaka46", "rank": 67, "title": "\u6BCE\u65E5\u304CBrand new day" }, { "published_at": "2020-04-24", "year": 2020, "issue": 83, "volid": 43533, "canonical_artist": "nogizaka46", "rank": 80, "title": "\u30D5\u30A1\u30F3\u30BF\u30B9\u30C6\u30A3\u30C3\u30AF\uFF13\u8272\u30D1\u30F3" }, { "published_at": "2020-06-18", "year": 2020, "issue": 122, "volid": 44591, "canonical_artist": "nogizaka46", "rank": 37, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-06-19", "year": 2020, "issue": 123, "volid": 44609, "canonical_artist": "nogizaka46", "rank": 30, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-06-22", "year": 2020, "issue": 124, "volid": 44656, "canonical_artist": "nogizaka46", "rank": 25, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-06-23", "year": 2020, "issue": 125, "volid": 44682, "canonical_artist": "nogizaka46", "rank": 23, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-06-24", "year": 2020, "issue": 126, "volid": 44710, "canonical_artist": "nogizaka46", "rank": 27, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-06-25", "year": 2020, "issue": 127, "volid": 44727, "canonical_artist": "nogizaka46", "rank": 21, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-06-26", "year": 2020, "issue": 128, "volid": 44746, "canonical_artist": "nogizaka46", "rank": 18, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-07-07", "year": 2020, "issue": 135, "volid": 44963, "canonical_artist": "nogizaka46", "rank": 18, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-07-08", "year": 2020, "issue": 136, "volid": 44983, "canonical_artist": "nogizaka46", "rank": 20, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-07-09", "year": 2020, "issue": 137, "volid": 45009, "canonical_artist": "nogizaka46", "rank": 23, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-07-10", "year": 2020, "issue": 138, "volid": 45033, "canonical_artist": "nogizaka46", "rank": 26, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-07-13", "year": 2020, "issue": 139, "volid": 45080, "canonical_artist": "nogizaka46", "rank": 27, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-07-14", "year": 2020, "issue": 140, "volid": 45105, "canonical_artist": "nogizaka46", "rank": 25, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-07-15", "year": 2020, "issue": 141, "volid": 45133, "canonical_artist": "nogizaka46", "rank": 31, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-07-16", "year": 2020, "issue": 142, "volid": 45155, "canonical_artist": "nogizaka46", "rank": 36, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-07-17", "year": 2020, "issue": 143, "volid": 45174, "canonical_artist": "nogizaka46", "rank": 40, "title": "\u4E16\u754C\u4E2D\u306E\u96A3\u4EBA\u3088 (\u5168\u4E16\u754C\u7684\u90BB\u5C45)" }, { "published_at": "2020-08-13", "year": 2020, "issue": 162, "volid": 45635, "canonical_artist": "nogizaka46", "rank": 51, "title": "Route 246" }, { "published_at": "2020-08-14", "year": 2020, "issue": 163, "volid": 45652, "canonical_artist": "nogizaka46", "rank": 53, "title": "Route 246" }, { "published_at": "2020-08-17", "year": 2020, "issue": 164, "volid": 45690, "canonical_artist": "nogizaka46", "rank": 44, "title": "Route 246" }, { "published_at": "2020-08-18", "year": 2020, "issue": 165, "volid": 45712, "canonical_artist": "nogizaka46", "rank": 44, "title": "Route 246" }, { "published_at": "2020-08-19", "year": 2020, "issue": 166, "volid": 45740, "canonical_artist": "nogizaka46", "rank": 47, "title": "Route 246" }, { "published_at": "2020-08-20", "year": 2020, "issue": 167, "volid": 45765, "canonical_artist": "nogizaka46", "rank": 46, "title": "Route 246" }, { "published_at": "2020-08-21", "year": 2020, "issue": 168, "volid": 45780, "canonical_artist": "nogizaka46", "rank": 45, "title": "Route 246" }, { "published_at": "2020-09-02", "year": 2020, "issue": 176, "volid": 45976, "canonical_artist": "nogizaka46", "rank": 81, "title": "Route 246" }, { "published_at": "2020-09-24", "year": 2020, "issue": 192, "volid": 46350, "canonical_artist": "hinatazaka46", "rank": 33, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-09-24", "year": 2020, "issue": 192, "volid": 46350, "canonical_artist": "hinatazaka46", "rank": 39, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-09-24", "year": 2020, "issue": 192, "volid": 46350, "canonical_artist": "hinatazaka46", "rank": 86, "title": "NO WAR in the future 2020" }, { "published_at": "2020-09-24", "year": 2020, "issue": 192, "volid": 46350, "canonical_artist": "hinatazaka46", "rank": 87, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-09-24", "year": 2020, "issue": 192, "volid": 46350, "canonical_artist": "hinatazaka46", "rank": 88, "title": "My fans" }, { "published_at": "2020-09-24", "year": 2020, "issue": 192, "volid": 46350, "canonical_artist": "hinatazaka46", "rank": 89, "title": "\u305F\u3060\u304C\u3080\u3057\u3083\u3089\u306B (\u53EA\u9700\u4E00\u5F80\u65E0\u524D)" }, { "published_at": "2020-09-25", "year": 2020, "issue": 193, "volid": 46368, "canonical_artist": "hinatazaka46", "rank": 27, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-09-25", "year": 2020, "issue": 193, "volid": 46368, "canonical_artist": "hinatazaka46", "rank": 36, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-09-25", "year": 2020, "issue": 193, "volid": 46368, "canonical_artist": "hinatazaka46", "rank": 48, "title": "\u8AB0\u3088\u308A\u3082\u9AD8\u304F\u8DF3\u3079\uFF01 2020" }, { "published_at": "2020-09-25", "year": 2020, "issue": 193, "volid": 46368, "canonical_artist": "hinatazaka46", "rank": 49, "title": "\u3053\u306E\u590F\u3092\u30B8\u30E3\u30E0\u306B\u3057\u3088\u3046" }, { "published_at": "2020-09-25", "year": 2020, "issue": 193, "volid": 46368, "canonical_artist": "hinatazaka46", "rank": 61, "title": "NO WAR in the future 2020" }, { "published_at": "2020-09-25", "year": 2020, "issue": 193, "volid": 46368, "canonical_artist": "hinatazaka46", "rank": 62, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-09-25", "year": 2020, "issue": 193, "volid": 46368, "canonical_artist": "hinatazaka46", "rank": 63, "title": "\u305F\u3060\u304C\u3080\u3057\u3083\u3089\u306B (\u53EA\u9700\u4E00\u5F80\u65E0\u524D)" }, { "published_at": "2020-09-25", "year": 2020, "issue": 193, "volid": 46368, "canonical_artist": "hinatazaka46", "rank": 64, "title": "My fans" }, { "published_at": "2020-09-25", "year": 2020, "issue": 193, "volid": 46368, "canonical_artist": "hinatazaka46", "rank": 65, "title": "\u3069\u3046\u3057\u3066\u96E8\u3060\u3068\u8A00\u3063\u305F\u3093\u3060\u308D\u3046\uFF1F (\u4E3A\u4EC0\u4E48\u8981\u8BF4\u4E0B\u96E8\u5462)" }, { "published_at": "2020-09-25", "year": 2020, "issue": 193, "volid": 46368, "canonical_artist": "hinatazaka46", "rank": 86, "title": "See Through" }, { "published_at": "2020-09-28", "year": 2020, "issue": 194, "volid": 46408, "canonical_artist": "hinatazaka46", "rank": 20, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-09-28", "year": 2020, "issue": 194, "volid": 46408, "canonical_artist": "hinatazaka46", "rank": 28, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-09-28", "year": 2020, "issue": 194, "volid": 46408, "canonical_artist": "hinatazaka46", "rank": 30, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-09-28", "year": 2020, "issue": 194, "volid": 46408, "canonical_artist": "hinatazaka46", "rank": 45, "title": "\u8AB0\u3088\u308A\u3082\u9AD8\u304F\u8DF3\u3079\uFF01 2020" }, { "published_at": "2020-09-28", "year": 2020, "issue": 194, "volid": 46408, "canonical_artist": "hinatazaka46", "rank": 52, "title": "NO WAR in the future 2020" }, { "published_at": "2020-09-28", "year": 2020, "issue": 194, "volid": 46408, "canonical_artist": "hinatazaka46", "rank": 53, "title": "\u305F\u3060\u304C\u3080\u3057\u3083\u3089\u306B (\u53EA\u9700\u4E00\u5F80\u65E0\u524D)" }, { "published_at": "2020-09-28", "year": 2020, "issue": 194, "volid": 46408, "canonical_artist": "hinatazaka46", "rank": 55, "title": "\u3069\u3046\u3057\u3066\u96E8\u3060\u3068\u8A00\u3063\u305F\u3093\u3060\u308D\u3046\uFF1F (\u4E3A\u4EC0\u4E48\u8981\u8BF4\u4E0B\u96E8\u5462)" }, { "published_at": "2020-09-28", "year": 2020, "issue": 194, "volid": 46408, "canonical_artist": "hinatazaka46", "rank": 66, "title": "See Through" }, { "published_at": "2020-09-28", "year": 2020, "issue": 194, "volid": 46408, "canonical_artist": "hinatazaka46", "rank": 67, "title": "\u3053\u306E\u590F\u3092\u30B8\u30E3\u30E0\u306B\u3057\u3088\u3046" }, { "published_at": "2020-09-28", "year": 2020, "issue": 194, "volid": 46408, "canonical_artist": "hinatazaka46", "rank": 69, "title": "My fans" }, { "published_at": "2020-09-29", "year": 2020, "issue": 195, "volid": 46430, "canonical_artist": "hinatazaka46", "rank": 29, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-09-29", "year": 2020, "issue": 195, "volid": 46430, "canonical_artist": "hinatazaka46", "rank": 37, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-09-29", "year": 2020, "issue": 195, "volid": 46430, "canonical_artist": "hinatazaka46", "rank": 40, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-09-29", "year": 2020, "issue": 195, "volid": 46430, "canonical_artist": "hinatazaka46", "rank": 45, "title": "NO WAR in the future 2020" }, { "published_at": "2020-09-29", "year": 2020, "issue": 195, "volid": 46430, "canonical_artist": "hinatazaka46", "rank": 52, "title": "\u8AB0\u3088\u308A\u3082\u9AD8\u304F\u8DF3\u3079\uFF01 2020" }, { "published_at": "2020-09-29", "year": 2020, "issue": 195, "volid": 46430, "canonical_artist": "hinatazaka46", "rank": 70, "title": "\u305F\u3060\u304C\u3080\u3057\u3083\u3089\u306B" }, { "published_at": "2020-09-29", "year": 2020, "issue": 195, "volid": 46430, "canonical_artist": "hinatazaka46", "rank": 82, "title": "See Through" }, { "published_at": "2020-09-29", "year": 2020, "issue": 195, "volid": 46430, "canonical_artist": "hinatazaka46", "rank": 83, "title": "\u3053\u306E\u590F\u3092\u30B8\u30E3\u30E0\u306B\u3057\u3088\u3046" }, { "published_at": "2020-09-29", "year": 2020, "issue": 195, "volid": 46430, "canonical_artist": "hinatazaka46", "rank": 85, "title": "My fans" }, { "published_at": "2020-09-29", "year": 2020, "issue": 195, "volid": 46430, "canonical_artist": "hinatazaka46", "rank": 94, "title": "\u3069\u3046\u3057\u3066\u96E8\u3060\u3068\u8A00\u3063\u305F\u3093\u3060\u308D\u3046\uFF1F (\u4E3A\u4EC0\u4E48\u8981\u8BF4\u4E0B\u96E8\u5462)" }, { "published_at": "2020-09-30", "year": 2020, "issue": 196, "volid": 46450, "canonical_artist": "hinatazaka46", "rank": 20, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-09-30", "year": 2020, "issue": 196, "volid": 46450, "canonical_artist": "hinatazaka46", "rank": 24, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-09-30", "year": 2020, "issue": 196, "volid": 46450, "canonical_artist": "hinatazaka46", "rank": 27, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-09-30", "year": 2020, "issue": 196, "volid": 46450, "canonical_artist": "hinatazaka46", "rank": 31, "title": "NO WAR in the future 2020" }, { "published_at": "2020-09-30", "year": 2020, "issue": 196, "volid": 46450, "canonical_artist": "hinatazaka46", "rank": 82, "title": "My fans" }, { "published_at": "2020-09-30", "year": 2020, "issue": 196, "volid": 46450, "canonical_artist": "hinatazaka46", "rank": 88, "title": "\u8AB0\u3088\u308A\u3082\u9AD8\u304F\u8DF3\u3079\uFF01 2020" }, { "published_at": "2020-09-30", "year": 2020, "issue": 196, "volid": 46450, "canonical_artist": "hinatazaka46", "rank": 96, "title": "See Through" }, { "published_at": "2020-10-01", "year": 2020, "issue": 197, "volid": 46474, "canonical_artist": "hinatazaka46", "rank": 38, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-01", "year": 2020, "issue": 197, "volid": 46474, "canonical_artist": "hinatazaka46", "rank": 42, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-10-01", "year": 2020, "issue": 197, "volid": 46474, "canonical_artist": "hinatazaka46", "rank": 43, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-10-01", "year": 2020, "issue": 197, "volid": 46474, "canonical_artist": "hinatazaka46", "rank": 48, "title": "NO WAR in the future 2020" }, { "published_at": "2020-10-02", "year": 2020, "issue": 198, "volid": 46496, "canonical_artist": "hinatazaka46", "rank": 44, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-02", "year": 2020, "issue": 198, "volid": 46496, "canonical_artist": "hinatazaka46", "rank": 49, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-10-02", "year": 2020, "issue": 198, "volid": 46496, "canonical_artist": "hinatazaka46", "rank": 50, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-10-02", "year": 2020, "issue": 198, "volid": 46496, "canonical_artist": "hinatazaka46", "rank": 63, "title": "NO WAR in the future 2020" }, { "published_at": "2020-10-05", "year": 2020, "issue": 199, "volid": 46535, "canonical_artist": "hinatazaka46", "rank": 51, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-05", "year": 2020, "issue": 199, "volid": 46535, "canonical_artist": "hinatazaka46", "rank": 66, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-10-05", "year": 2020, "issue": 199, "volid": 46535, "canonical_artist": "hinatazaka46", "rank": 70, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-10-05", "year": 2020, "issue": 199, "volid": 46535, "canonical_artist": "hinatazaka46", "rank": 88, "title": "NO WAR in the future 2020" }, { "published_at": "2020-10-06", "year": 2020, "issue": 200, "volid": 46552, "canonical_artist": "hinatazaka46", "rank": 47, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-06", "year": 2020, "issue": 200, "volid": 46552, "canonical_artist": "hinatazaka46", "rank": 61, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-10-06", "year": 2020, "issue": 200, "volid": 46552, "canonical_artist": "hinatazaka46", "rank": 70, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-10-06", "year": 2020, "issue": 200, "volid": 46552, "canonical_artist": "hinatazaka46", "rank": 80, "title": "NO WAR in the future 2020" }, { "published_at": "2020-10-06", "year": 2020, "issue": 200, "volid": 46552, "canonical_artist": "hinatazaka46", "rank": 81, "title": "My fans" }, { "published_at": "2020-10-06", "year": 2020, "issue": 200, "volid": 46552, "canonical_artist": "hinatazaka46", "rank": 97, "title": "See Through" }, { "published_at": "2020-10-06", "year": 2020, "issue": 200, "volid": 46552, "canonical_artist": "hinatazaka46", "rank": 98, "title": "\u3069\u3046\u3057\u3066\u96E8\u3060\u3068\u8A00\u3063\u305F\u3093\u3060\u308D\u3046\uFF1F (\u4E3A\u4EC0\u4E48\u8981\u8BF4\u4E0B\u96E8\u5462)" }, { "published_at": "2020-10-07", "year": 2020, "issue": 201, "volid": 46580, "canonical_artist": "hinatazaka46", "rank": 56, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-07", "year": 2020, "issue": 201, "volid": 46580, "canonical_artist": "hinatazaka46", "rank": 77, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-10-07", "year": 2020, "issue": 201, "volid": 46580, "canonical_artist": "hinatazaka46", "rank": 83, "title": "See Through" }, { "published_at": "2020-10-07", "year": 2020, "issue": 201, "volid": 46580, "canonical_artist": "hinatazaka46", "rank": 84, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-10-07", "year": 2020, "issue": 201, "volid": 46580, "canonical_artist": "hinatazaka46", "rank": 85, "title": "NO WAR in the future 2020" }, { "published_at": "2020-10-07", "year": 2020, "issue": 201, "volid": 46580, "canonical_artist": "hinatazaka46", "rank": 97, "title": "My fans" }, { "published_at": "2020-10-08", "year": 2020, "issue": 202, "volid": 46598, "canonical_artist": "hinatazaka46", "rank": 76, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-08", "year": 2020, "issue": 202, "volid": 46598, "canonical_artist": "hinatazaka46", "rank": 81, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-10-09", "year": 2020, "issue": 203, "volid": 46612, "canonical_artist": "hinatazaka46", "rank": 90, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-09", "year": 2020, "issue": 203, "volid": 46612, "canonical_artist": "hinatazaka46", "rank": 97, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-10-12", "year": 2020, "issue": 204, "volid": 46652, "canonical_artist": "hinatazaka46", "rank": 75, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-10-12", "year": 2020, "issue": 204, "volid": 46652, "canonical_artist": "hinatazaka46", "rank": 80, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-13", "year": 2020, "issue": 205, "volid": 46673, "canonical_artist": "hinatazaka46", "rank": 76, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-10-13", "year": 2020, "issue": 205, "volid": 46673, "canonical_artist": "hinatazaka46", "rank": 77, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-14", "year": 2020, "issue": 206, "volid": 46698, "canonical_artist": "hinatazaka46", "rank": 67, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-10-14", "year": 2020, "issue": 206, "volid": 46698, "canonical_artist": "hinatazaka46", "rank": 79, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-14", "year": 2020, "issue": 206, "volid": 46698, "canonical_artist": "hinatazaka46", "rank": 85, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-10-14", "year": 2020, "issue": 206, "volid": 46698, "canonical_artist": "hinatazaka46", "rank": 98, "title": "NO WAR in the future 2020" }, { "published_at": "2020-10-15", "year": 2020, "issue": 207, "volid": 46712, "canonical_artist": "hinatazaka46", "rank": 97, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-16", "year": 2020, "issue": 208, "volid": 46730, "canonical_artist": "hinatazaka46", "rank": 93, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-19", "year": 2020, "issue": 209, "volid": 46768, "canonical_artist": "hinatazaka46", "rank": 96, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-20", "year": 2020, "issue": 210, "volid": 46793, "canonical_artist": "hinatazaka46", "rank": 81, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-20", "year": 2020, "issue": 210, "volid": 46793, "canonical_artist": "hinatazaka46", "rank": 86, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-10-20", "year": 2020, "issue": 210, "volid": 46793, "canonical_artist": "hinatazaka46", "rank": 95, "title": "\u7D04\u675F\u306E\u5375 2020 (\u7EA6\u5B9A\u4E4B\u53752020)" }, { "published_at": "2020-10-21", "year": 2020, "issue": 211, "volid": 46812, "canonical_artist": "hinatazaka46", "rank": 89, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }, { "published_at": "2020-10-21", "year": 2020, "issue": 211, "volid": 46812, "canonical_artist": "hinatazaka46", "rank": 98, "title": "\u65E5\u5411\u5742" }, { "published_at": "2020-10-27", "year": 2020, "issue": 215, "volid": 46927, "canonical_artist": "hinatazaka46", "rank": 91, "title": "\u30A2\u30B6\u30C8\u30AB\u30EF\u30A4\u30A4 (\u5FC3\u673A\u5C0F\u53EF\u7231)" }]);

// src/kugou-japan-chart-legacy-2021.js
var KUGOU_JAPAN_CHART_LEGACY_2021 = Object.freeze([{ "published_at": "2021-01-21", "canonical_artist": "nogizaka46", "rank": 4, "title": "Wilderness world" }, { "published_at": "2021-01-21", "canonical_artist": "nogizaka46", "rank": 8, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-01-21", "canonical_artist": "nogizaka46", "rank": 9, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-01-22", "canonical_artist": "nogizaka46", "rank": 3, "title": "Wilderness world" }, { "published_at": "2021-01-22", "canonical_artist": "nogizaka46", "rank": 6, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-01-22", "canonical_artist": "nogizaka46", "rank": 7, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-01-22", "canonical_artist": "nogizaka46", "rank": 9, "title": "Out of the blue" }, { "published_at": "2021-01-25", "canonical_artist": "nogizaka46", "rank": 14, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-01-25", "canonical_artist": "nogizaka46", "rank": 16, "title": "Wilderness world" }, { "published_at": "2021-01-25", "canonical_artist": "nogizaka46", "rank": 26, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-01-25", "canonical_artist": "nogizaka46", "rank": 31, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-01-25", "canonical_artist": "nogizaka46", "rank": 32, "title": "Out of the blue" }, { "published_at": "2021-01-26", "canonical_artist": "nogizaka46", "rank": 13, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-01-26", "canonical_artist": "nogizaka46", "rank": 14, "title": "Wilderness world" }, { "published_at": "2021-01-26", "canonical_artist": "nogizaka46", "rank": 24, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-01-26", "canonical_artist": "nogizaka46", "rank": 28, "title": "Out of the blue" }, { "published_at": "2021-01-26", "canonical_artist": "nogizaka46", "rank": 35, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-01-27", "canonical_artist": "nogizaka46", "rank": 14, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-01-27", "canonical_artist": "nogizaka46", "rank": 17, "title": "Wilderness world" }, { "published_at": "2021-01-27", "canonical_artist": "nogizaka46", "rank": 27, "title": "Out of the blue" }, { "published_at": "2021-01-27", "canonical_artist": "nogizaka46", "rank": 31, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-01-27", "canonical_artist": "nogizaka46", "rank": 32, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-01-28", "canonical_artist": "nogizaka46", "rank": 20, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-01-28", "canonical_artist": "nogizaka46", "rank": 27, "title": "Wilderness world" }, { "published_at": "2021-01-28", "canonical_artist": "nogizaka46", "rank": 44, "title": "Out of the blue" }, { "published_at": "2021-01-28", "canonical_artist": "nogizaka46", "rank": 47, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-01-28", "canonical_artist": "nogizaka46", "rank": 48, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-01-29", "canonical_artist": "nogizaka46", "rank": 26, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-01-29", "canonical_artist": "nogizaka46", "rank": 33, "title": "Wilderness world" }, { "published_at": "2021-01-29", "canonical_artist": "nogizaka46", "rank": 53, "title": "Out of the blue" }, { "published_at": "2021-01-29", "canonical_artist": "nogizaka46", "rank": 58, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-01-29", "canonical_artist": "nogizaka46", "rank": 63, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-01", "canonical_artist": "nogizaka46", "rank": 29, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-01", "canonical_artist": "nogizaka46", "rank": 38, "title": "Wilderness world" }, { "published_at": "2021-02-01", "canonical_artist": "nogizaka46", "rank": 54, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-01", "canonical_artist": "nogizaka46", "rank": 56, "title": "Out of the blue" }, { "published_at": "2021-02-01", "canonical_artist": "nogizaka46", "rank": 63, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-02", "canonical_artist": "nogizaka46", "rank": 30, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-02", "canonical_artist": "nogizaka46", "rank": 40, "title": "Wilderness world" }, { "published_at": "2021-02-02", "canonical_artist": "nogizaka46", "rank": 61, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-02", "canonical_artist": "nogizaka46", "rank": 65, "title": "Out of the blue" }, { "published_at": "2021-02-02", "canonical_artist": "nogizaka46", "rank": 76, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-03", "canonical_artist": "nogizaka46", "rank": 28, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-03", "canonical_artist": "nogizaka46", "rank": 39, "title": "Wilderness world" }, { "published_at": "2021-02-03", "canonical_artist": "nogizaka46", "rank": 62, "title": "Out of the blue" }, { "published_at": "2021-02-03", "canonical_artist": "nogizaka46", "rank": 69, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-03", "canonical_artist": "nogizaka46", "rank": 73, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-04", "canonical_artist": "nogizaka46", "rank": 23, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-04", "canonical_artist": "nogizaka46", "rank": 36, "title": "Wilderness world" }, { "published_at": "2021-02-04", "canonical_artist": "nogizaka46", "rank": 55, "title": "Out of the blue" }, { "published_at": "2021-02-04", "canonical_artist": "nogizaka46", "rank": 64, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-04", "canonical_artist": "nogizaka46", "rank": 74, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-05", "canonical_artist": "nogizaka46", "rank": 25, "title": "Wilderness world" }, { "published_at": "2021-02-05", "canonical_artist": "nogizaka46", "rank": 26, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-05", "canonical_artist": "nogizaka46", "rank": 47, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-05", "canonical_artist": "nogizaka46", "rank": 53, "title": "Out of the blue" }, { "published_at": "2021-02-05", "canonical_artist": "nogizaka46", "rank": 57, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-08", "canonical_artist": "nogizaka46", "rank": 28, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-08", "canonical_artist": "nogizaka46", "rank": 45, "title": "Wilderness world" }, { "published_at": "2021-02-08", "canonical_artist": "nogizaka46", "rank": 59, "title": "Out of the blue" }, { "published_at": "2021-02-08", "canonical_artist": "nogizaka46", "rank": 71, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-08", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-09", "canonical_artist": "nogizaka46", "rank": 22, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-09", "canonical_artist": "nogizaka46", "rank": 48, "title": "Wilderness world" }, { "published_at": "2021-02-09", "canonical_artist": "nogizaka46", "rank": 65, "title": "Out of the blue" }, { "published_at": "2021-02-09", "canonical_artist": "nogizaka46", "rank": 67, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-09", "canonical_artist": "nogizaka46", "rank": 87, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-10", "canonical_artist": "nogizaka46", "rank": 22, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-10", "canonical_artist": "nogizaka46", "rank": 46, "title": "Wilderness world" }, { "published_at": "2021-02-10", "canonical_artist": "nogizaka46", "rank": 60, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-10", "canonical_artist": "nogizaka46", "rank": 69, "title": "Out of the blue" }, { "published_at": "2021-02-10", "canonical_artist": "nogizaka46", "rank": 75, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-11", "canonical_artist": "nogizaka46", "rank": 19, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-11", "canonical_artist": "nogizaka46", "rank": 49, "title": "Wilderness world" }, { "published_at": "2021-02-11", "canonical_artist": "nogizaka46", "rank": 67, "title": "Out of the blue" }, { "published_at": "2021-02-11", "canonical_artist": "nogizaka46", "rank": 68, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-11", "canonical_artist": "nogizaka46", "rank": 77, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-12", "canonical_artist": "nogizaka46", "rank": 20, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-12", "canonical_artist": "nogizaka46", "rank": 44, "title": "Wilderness world" }, { "published_at": "2021-02-12", "canonical_artist": "nogizaka46", "rank": 64, "title": "Out of the blue" }, { "published_at": "2021-02-12", "canonical_artist": "nogizaka46", "rank": 83, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-12", "canonical_artist": "nogizaka46", "rank": 84, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-15", "canonical_artist": "nogizaka46", "rank": 30, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-15", "canonical_artist": "nogizaka46", "rank": 55, "title": "Wilderness world" }, { "published_at": "2021-02-15", "canonical_artist": "nogizaka46", "rank": 75, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-15", "canonical_artist": "nogizaka46", "rank": 82, "title": "Out of the blue" }, { "published_at": "2021-02-15", "canonical_artist": "nogizaka46", "rank": 88, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-16", "canonical_artist": "nogizaka46", "rank": 28, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-16", "canonical_artist": "nogizaka46", "rank": 52, "title": "Wilderness world" }, { "published_at": "2021-02-16", "canonical_artist": "nogizaka46", "rank": 75, "title": "Out of the blue" }, { "published_at": "2021-02-16", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-16", "canonical_artist": "nogizaka46", "rank": 88, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-17", "canonical_artist": "nogizaka46", "rank": 27, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-17", "canonical_artist": "nogizaka46", "rank": 55, "title": "Wilderness world" }, { "published_at": "2021-02-17", "canonical_artist": "nogizaka46", "rank": 77, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-17", "canonical_artist": "nogizaka46", "rank": 80, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-17", "canonical_artist": "nogizaka46", "rank": 83, "title": "Out of the blue" }, { "published_at": "2021-02-18", "canonical_artist": "nogizaka46", "rank": 29, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-18", "canonical_artist": "nogizaka46", "rank": 57, "title": "Wilderness world" }, { "published_at": "2021-02-18", "canonical_artist": "nogizaka46", "rank": 85, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-18", "canonical_artist": "nogizaka46", "rank": 93, "title": "Out of the blue" }, { "published_at": "2021-02-18", "canonical_artist": "nogizaka46", "rank": 99, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-19", "canonical_artist": "nogizaka46", "rank": 26, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-19", "canonical_artist": "nogizaka46", "rank": 54, "title": "Wilderness world" }, { "published_at": "2021-02-19", "canonical_artist": "nogizaka46", "rank": 71, "title": "Out of the blue" }, { "published_at": "2021-02-19", "canonical_artist": "nogizaka46", "rank": 91, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-19", "canonical_artist": "nogizaka46", "rank": 94, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-22", "canonical_artist": "nogizaka46", "rank": 23, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-22", "canonical_artist": "nogizaka46", "rank": 51, "title": "Wilderness world" }, { "published_at": "2021-02-22", "canonical_artist": "nogizaka46", "rank": 71, "title": "Out of the blue" }, { "published_at": "2021-02-22", "canonical_artist": "nogizaka46", "rank": 84, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-22", "canonical_artist": "nogizaka46", "rank": 91, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-23", "canonical_artist": "nogizaka46", "rank": 24, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-23", "canonical_artist": "nogizaka46", "rank": 47, "title": "Wilderness world" }, { "published_at": "2021-02-23", "canonical_artist": "nogizaka46", "rank": 72, "title": "Out of the blue" }, { "published_at": "2021-02-23", "canonical_artist": "nogizaka46", "rank": 74, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-23", "canonical_artist": "nogizaka46", "rank": 90, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-02-24", "canonical_artist": "nogizaka46", "rank": 27, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-24", "canonical_artist": "nogizaka46", "rank": 50, "title": "Wilderness world" }, { "published_at": "2021-02-24", "canonical_artist": "nogizaka46", "rank": 88, "title": "Out of the blue" }, { "published_at": "2021-02-25", "canonical_artist": "nogizaka46", "rank": 31, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-25", "canonical_artist": "nogizaka46", "rank": 65, "title": "Wilderness world" }, { "published_at": "2021-02-25", "canonical_artist": "nogizaka46", "rank": 96, "title": "Out of the blue" }, { "published_at": "2021-02-26", "canonical_artist": "nogizaka46", "rank": 32, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-02-26", "canonical_artist": "nogizaka46", "rank": 60, "title": "Wilderness world" }, { "published_at": "2021-02-26", "canonical_artist": "nogizaka46", "rank": 79, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-02-26", "canonical_artist": "nogizaka46", "rank": 80, "title": "Out of the blue" }, { "published_at": "2021-02-26", "canonical_artist": "nogizaka46", "rank": 99, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-03-01", "canonical_artist": "nogizaka46", "rank": 32, "title": "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B (\u6211\u4F1A\u559C\u6B22\u6211\u81EA\u5DF1)" }, { "published_at": "2021-03-01", "canonical_artist": "nogizaka46", "rank": 56, "title": "Wilderness world" }, { "published_at": "2021-03-01", "canonical_artist": "nogizaka46", "rank": 71, "title": "Out of the blue" }, { "published_at": "2021-03-01", "canonical_artist": "nogizaka46", "rank": 80, "title": "\u660E\u65E5\u304C\u3042\u308B\u7406\u7531 (\u6709\u660E\u5929\u7684\u7406\u7531)" }, { "published_at": "2021-03-01", "canonical_artist": "nogizaka46", "rank": 86, "title": "\u53E3\u307B\u3069\u306B\u3082\u306A\u3044KISS (\u8A00\u8FC7\u5176\u5B9E\u7684KISS)" }, { "published_at": "2021-05-27", "canonical_artist": "hinatazaka46", "rank": 15, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-05-27", "canonical_artist": "hinatazaka46", "rank": 29, "title": "\u58F0\u306E\u8DB3\u8DE1 (\u58F0\u97F3\u7684\u8DB3\u8FF9)" }, { "published_at": "2021-05-27", "canonical_artist": "hinatazaka46", "rank": 30, "title": "\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B? (\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F)" }, { "published_at": "2021-05-27", "canonical_artist": "hinatazaka46", "rank": 31, "title": "\u4E16\u754C\u306B\u306FThank you!\u304C\u6EA2\u308C\u3066\u3044\u308B (\u4E16\u754C\u5145\u6EE1\u4E86\u8C22\u8C22\uFF01)" }, { "published_at": "2021-05-28", "canonical_artist": "hinatazaka46", "rank": 4, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-05-28", "canonical_artist": "hinatazaka46", "rank": 16, "title": "\u58F0\u306E\u8DB3\u8DE1 (\u58F0\u97F3\u7684\u8DB3\u8FF9)" }, { "published_at": "2021-05-28", "canonical_artist": "hinatazaka46", "rank": 22, "title": "\u4E16\u754C\u306B\u306FThank you!\u304C\u6EA2\u308C\u3066\u3044\u308B (\u4E16\u754C\u5145\u6EE1\u4E86\u8C22\u8C22\uFF01)" }, { "published_at": "2021-05-28", "canonical_artist": "hinatazaka46", "rank": 23, "title": "\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B? (\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F)" }, { "published_at": "2021-05-31", "canonical_artist": "hinatazaka46", "rank": 8, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-05-31", "canonical_artist": "hinatazaka46", "rank": 36, "title": "\u58F0\u306E\u8DB3\u8DE1 (\u58F0\u97F3\u7684\u8DB3\u8FF9)" }, { "published_at": "2021-05-31", "canonical_artist": "hinatazaka46", "rank": 41, "title": "\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B? (\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F)" }, { "published_at": "2021-05-31", "canonical_artist": "hinatazaka46", "rank": 47, "title": "Right?" }, { "published_at": "2021-05-31", "canonical_artist": "hinatazaka46", "rank": 53, "title": "\u81A8\u5927\u306A\u5922\u306B\u62BC\u3057\u6F70\u3055\u308C\u3066" }, { "published_at": "2021-05-31", "canonical_artist": "hinatazaka46", "rank": 54, "title": "\u4E16\u754C\u306B\u306FThank you!\u304C\u6EA2\u308C\u3066\u3044\u308B (\u4E16\u754C\u5145\u6EE1\u4E86\u8C22\u8C22\uFF01)" }, { "published_at": "2021-05-31", "canonical_artist": "hinatazaka46", "rank": 70, "title": "\u5606\u304D\u306EDelete" }, { "published_at": "2021-06-01", "canonical_artist": "hinatazaka46", "rank": 13, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-01", "canonical_artist": "hinatazaka46", "rank": 47, "title": "\u58F0\u306E\u8DB3\u8DE1 (\u58F0\u97F3\u7684\u8DB3\u8FF9)" }, { "published_at": "2021-06-01", "canonical_artist": "hinatazaka46", "rank": 50, "title": "\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B? (\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F)" }, { "published_at": "2021-06-01", "canonical_artist": "hinatazaka46", "rank": 76, "title": "\u81A8\u5927\u306A\u5922\u306B\u62BC\u3057\u6F70\u3055\u308C\u3066" }, { "published_at": "2021-06-01", "canonical_artist": "hinatazaka46", "rank": 77, "title": "\u5606\u304D\u306EDelete" }, { "published_at": "2021-06-01", "canonical_artist": "hinatazaka46", "rank": 78, "title": "Right?" }, { "published_at": "2021-06-01", "canonical_artist": "hinatazaka46", "rank": 79, "title": "\u4E16\u754C\u306B\u306FThank you!\u304C\u6EA2\u308C\u3066\u3044\u308B (\u4E16\u754C\u5145\u6EE1\u4E86\u8C22\u8C22\uFF01)" }, { "published_at": "2021-06-02", "canonical_artist": "hinatazaka46", "rank": 12, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-02", "canonical_artist": "hinatazaka46", "rank": 57, "title": "Right?" }, { "published_at": "2021-06-02", "canonical_artist": "hinatazaka46", "rank": 81, "title": "\u81A8\u5927\u306A\u5922\u306B\u62BC\u3057\u6F70\u3055\u308C\u3066" }, { "published_at": "2021-06-02", "canonical_artist": "hinatazaka46", "rank": 82, "title": "\u5606\u304D\u306EDelete" }, { "published_at": "2021-06-02", "canonical_artist": "hinatazaka46", "rank": 83, "title": "\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B? (\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F)" }, { "published_at": "2021-06-02", "canonical_artist": "hinatazaka46", "rank": 84, "title": "\u4E16\u754C\u306B\u306FThank you!\u304C\u6EA2\u308C\u3066\u3044\u308B (\u4E16\u754C\u5145\u6EE1\u4E86\u8C22\u8C22\uFF01)" }, { "published_at": "2021-06-03", "canonical_artist": "nogizaka46", "rank": 3, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-03", "canonical_artist": "nogizaka46", "rank": 4, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-03", "canonical_artist": "nogizaka46", "rank": 6, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-03", "canonical_artist": "nogizaka46", "rank": 8, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-03", "canonical_artist": "nogizaka46", "rank": 9, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-03", "canonical_artist": "nogizaka46", "rank": 10, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-03", "canonical_artist": "nogizaka46", "rank": 11, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-03", "canonical_artist": "hinatazaka46", "rank": 24, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-03", "canonical_artist": "hinatazaka46", "rank": 57, "title": "Right?" }, { "published_at": "2021-06-03", "canonical_artist": "hinatazaka46", "rank": 58, "title": "\u5606\u304D\u306EDelete" }, { "published_at": "2021-06-03", "canonical_artist": "hinatazaka46", "rank": 59, "title": "\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B? (\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F)" }, { "published_at": "2021-06-03", "canonical_artist": "hinatazaka46", "rank": 64, "title": "\u81A8\u5927\u306A\u5922\u306B\u62BC\u3057\u6F70\u3055\u308C\u3066" }, { "published_at": "2021-06-03", "canonical_artist": "hinatazaka46", "rank": 65, "title": "\u58F0\u306E\u8DB3\u8DE1 (\u58F0\u97F3\u7684\u8DB3\u8FF9)" }, { "published_at": "2021-06-03", "canonical_artist": "hinatazaka46", "rank": 68, "title": "\u4E16\u754C\u306B\u306FThank you!\u304C\u6EA2\u308C\u3066\u3044\u308B (\u4E16\u754C\u5145\u6EE1\u4E86\u8C22\u8C22\uFF01)" }, { "published_at": "2021-06-04", "canonical_artist": "nogizaka46", "rank": 5, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-04", "canonical_artist": "nogizaka46", "rank": 6, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-04", "canonical_artist": "nogizaka46", "rank": 7, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-04", "canonical_artist": "nogizaka46", "rank": 8, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-04", "canonical_artist": "nogizaka46", "rank": 11, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-04", "canonical_artist": "nogizaka46", "rank": 13, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-04", "canonical_artist": "nogizaka46", "rank": 14, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-04", "canonical_artist": "hinatazaka46", "rank": 27, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-04", "canonical_artist": "hinatazaka46", "rank": 80, "title": "Right?" }, { "published_at": "2021-06-04", "canonical_artist": "hinatazaka46", "rank": 98, "title": "\u5606\u304D\u306EDelete" }, { "published_at": "2021-06-04", "canonical_artist": "hinatazaka46", "rank": 99, "title": "\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B? (\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F)" }, { "published_at": "2021-06-04", "canonical_artist": "hinatazaka46", "rank": 100, "title": "\u4E16\u754C\u306B\u306FThank you!\u304C\u6EA2\u308C\u3066\u3044\u308B (\u4E16\u754C\u5145\u6EE1\u4E86\u8C22\u8C22\uFF01)" }, { "published_at": "2021-06-07", "canonical_artist": "nogizaka46", "rank": 7, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-07", "canonical_artist": "nogizaka46", "rank": 11, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-07", "canonical_artist": "nogizaka46", "rank": 17, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-07", "canonical_artist": "hinatazaka46", "rank": 18, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-07", "canonical_artist": "nogizaka46", "rank": 22, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-07", "canonical_artist": "nogizaka46", "rank": 24, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-07", "canonical_artist": "nogizaka46", "rank": 32, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-07", "canonical_artist": "nogizaka46", "rank": 39, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-07", "canonical_artist": "hinatazaka46", "rank": 68, "title": "\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B? (\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F)" }, { "published_at": "2021-06-07", "canonical_artist": "hinatazaka46", "rank": 77, "title": "Right?" }, { "published_at": "2021-06-07", "canonical_artist": "hinatazaka46", "rank": 82, "title": "\u5606\u304D\u306EDelete" }, { "published_at": "2021-06-07", "canonical_artist": "hinatazaka46", "rank": 93, "title": "\u81A8\u5927\u306A\u5922\u306B\u62BC\u3057\u6F70\u3055\u308C\u3066" }, { "published_at": "2021-06-07", "canonical_artist": "hinatazaka46", "rank": 94, "title": "\u4E16\u754C\u306B\u306FThank you!\u304C\u6EA2\u308C\u3066\u3044\u308B (\u4E16\u754C\u5145\u6EE1\u4E86\u8C22\u8C22\uFF01)" }, { "published_at": "2021-06-07", "canonical_artist": "hinatazaka46", "rank": 95, "title": "\u58F0\u306E\u8DB3\u8DE1 (\u58F0\u97F3\u7684\u8DB3\u8FF9)" }, { "published_at": "2021-06-08", "canonical_artist": "nogizaka46", "rank": 8, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-08", "canonical_artist": "nogizaka46", "rank": 12, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-08", "canonical_artist": "nogizaka46", "rank": 13, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-08", "canonical_artist": "nogizaka46", "rank": 17, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-08", "canonical_artist": "nogizaka46", "rank": 19, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-08", "canonical_artist": "hinatazaka46", "rank": 25, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-08", "canonical_artist": "nogizaka46", "rank": 26, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-08", "canonical_artist": "nogizaka46", "rank": 27, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-08", "canonical_artist": "hinatazaka46", "rank": 64, "title": "\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B? (\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F)" }, { "published_at": "2021-06-08", "canonical_artist": "hinatazaka46", "rank": 69, "title": "\u58F0\u306E\u8DB3\u8DE1 (\u58F0\u97F3\u7684\u8DB3\u8FF9)" }, { "published_at": "2021-06-08", "canonical_artist": "hinatazaka46", "rank": 85, "title": "\u81A8\u5927\u306A\u5922\u306B\u62BC\u3057\u6F70\u3055\u308C\u3066" }, { "published_at": "2021-06-08", "canonical_artist": "hinatazaka46", "rank": 86, "title": "\u5606\u304D\u306EDelete" }, { "published_at": "2021-06-08", "canonical_artist": "hinatazaka46", "rank": 87, "title": "Right?" }, { "published_at": "2021-06-08", "canonical_artist": "hinatazaka46", "rank": 88, "title": "\u4E16\u754C\u306B\u306FThank you!\u304C\u6EA2\u308C\u3066\u3044\u308B (\u4E16\u754C\u5145\u6EE1\u4E86\u8C22\u8C22\uFF01)" }, { "published_at": "2021-06-09", "canonical_artist": "nogizaka46", "rank": 10, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-09", "canonical_artist": "nogizaka46", "rank": 14, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-09", "canonical_artist": "nogizaka46", "rank": 15, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-09", "canonical_artist": "nogizaka46", "rank": 18, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-09", "canonical_artist": "nogizaka46", "rank": 20, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-09", "canonical_artist": "nogizaka46", "rank": 21, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-09", "canonical_artist": "hinatazaka46", "rank": 22, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-09", "canonical_artist": "nogizaka46", "rank": 38, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-09", "canonical_artist": "hinatazaka46", "rank": 98, "title": "\u81A8\u5927\u306A\u5922\u306B\u62BC\u3057\u6F70\u3055\u308C\u3066" }, { "published_at": "2021-06-09", "canonical_artist": "hinatazaka46", "rank": 99, "title": "\u5606\u304D\u306EDelete" }, { "published_at": "2021-06-09", "canonical_artist": "hinatazaka46", "rank": 100, "title": "\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B?\u3069\u3046\u3059\u308B? (\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F\u600E\u4E48\u529E\uFF1F)" }, { "published_at": "2021-06-10", "canonical_artist": "nogizaka46", "rank": 16, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-10", "canonical_artist": "nogizaka46", "rank": 22, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-10", "canonical_artist": "nogizaka46", "rank": 26, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-10", "canonical_artist": "nogizaka46", "rank": 27, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-10", "canonical_artist": "nogizaka46", "rank": 28, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-10", "canonical_artist": "nogizaka46", "rank": 32, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-10", "canonical_artist": "hinatazaka46", "rank": 36, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-10", "canonical_artist": "nogizaka46", "rank": 38, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-11", "canonical_artist": "nogizaka46", "rank": 20, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-11", "canonical_artist": "nogizaka46", "rank": 26, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-11", "canonical_artist": "nogizaka46", "rank": 27, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-11", "canonical_artist": "nogizaka46", "rank": 29, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-11", "canonical_artist": "hinatazaka46", "rank": 30, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-11", "canonical_artist": "nogizaka46", "rank": 38, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-11", "canonical_artist": "nogizaka46", "rank": 39, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-11", "canonical_artist": "nogizaka46", "rank": 41, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-14", "canonical_artist": "nogizaka46", "rank": 26, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-14", "canonical_artist": "hinatazaka46", "rank": 33, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-14", "canonical_artist": "nogizaka46", "rank": 38, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-14", "canonical_artist": "nogizaka46", "rank": 40, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-14", "canonical_artist": "nogizaka46", "rank": 43, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-14", "canonical_artist": "nogizaka46", "rank": 48, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-14", "canonical_artist": "nogizaka46", "rank": 49, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-14", "canonical_artist": "nogizaka46", "rank": 51, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-15", "canonical_artist": "nogizaka46", "rank": 25, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-15", "canonical_artist": "hinatazaka46", "rank": 29, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-15", "canonical_artist": "nogizaka46", "rank": 30, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-15", "canonical_artist": "nogizaka46", "rank": 34, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-15", "canonical_artist": "nogizaka46", "rank": 35, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-15", "canonical_artist": "nogizaka46", "rank": 46, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-15", "canonical_artist": "nogizaka46", "rank": 49, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-15", "canonical_artist": "nogizaka46", "rank": 50, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-16", "canonical_artist": "nogizaka46", "rank": 23, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-16", "canonical_artist": "hinatazaka46", "rank": 25, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-16", "canonical_artist": "nogizaka46", "rank": 34, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-16", "canonical_artist": "nogizaka46", "rank": 37, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-16", "canonical_artist": "nogizaka46", "rank": 42, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-16", "canonical_artist": "nogizaka46", "rank": 43, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-16", "canonical_artist": "nogizaka46", "rank": 55, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-16", "canonical_artist": "nogizaka46", "rank": 67, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-16", "canonical_artist": "hinatazaka46", "rank": 82, "title": "\u4E16\u754C\u306B\u306FThank you!\u304C\u6EA2\u308C\u3066\u3044\u308B (\u4E16\u754C\u5145\u6EE1\u4E86\u8C22\u8C22\uFF01)" }, { "published_at": "2021-06-16", "canonical_artist": "hinatazaka46", "rank": 86, "title": "\u5606\u304D\u306EDelete" }, { "published_at": "2021-06-16", "canonical_artist": "hinatazaka46", "rank": 93, "title": "\u58F0\u306E\u8DB3\u8DE1 (\u58F0\u97F3\u7684\u8DB3\u8FF9)" }, { "published_at": "2021-06-17", "canonical_artist": "nogizaka46", "rank": 26, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-17", "canonical_artist": "hinatazaka46", "rank": 33, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-17", "canonical_artist": "nogizaka46", "rank": 37, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-17", "canonical_artist": "nogizaka46", "rank": 40, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-17", "canonical_artist": "nogizaka46", "rank": 42, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-17", "canonical_artist": "nogizaka46", "rank": 55, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-17", "canonical_artist": "nogizaka46", "rank": 65, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-17", "canonical_artist": "nogizaka46", "rank": 76, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-18", "canonical_artist": "nogizaka46", "rank": 21, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-18", "canonical_artist": "hinatazaka46", "rank": 25, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-18", "canonical_artist": "nogizaka46", "rank": 38, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-18", "canonical_artist": "nogizaka46", "rank": 40, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-18", "canonical_artist": "nogizaka46", "rank": 53, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-18", "canonical_artist": "nogizaka46", "rank": 56, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-18", "canonical_artist": "nogizaka46", "rank": 68, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-18", "canonical_artist": "nogizaka46", "rank": 69, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-21", "canonical_artist": "nogizaka46", "rank": 20, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-21", "canonical_artist": "hinatazaka46", "rank": 43, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-21", "canonical_artist": "nogizaka46", "rank": 50, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-21", "canonical_artist": "nogizaka46", "rank": 57, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-21", "canonical_artist": "nogizaka46", "rank": 58, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-21", "canonical_artist": "nogizaka46", "rank": 61, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-21", "canonical_artist": "nogizaka46", "rank": 62, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-21", "canonical_artist": "nogizaka46", "rank": 70, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-21", "canonical_artist": "hinatazaka46", "rank": 96, "title": "\u5606\u304D\u306EDelete" }, { "published_at": "2021-06-22", "canonical_artist": "nogizaka46", "rank": 20, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-22", "canonical_artist": "nogizaka46", "rank": 36, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-22", "canonical_artist": "hinatazaka46", "rank": 37, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-22", "canonical_artist": "nogizaka46", "rank": 44, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-22", "canonical_artist": "nogizaka46", "rank": 49, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-22", "canonical_artist": "nogizaka46", "rank": 53, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-22", "canonical_artist": "nogizaka46", "rank": 63, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-22", "canonical_artist": "nogizaka46", "rank": 71, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-22", "canonical_artist": "hinatazaka46", "rank": 93, "title": "\u5606\u304D\u306EDelete" }, { "published_at": "2021-06-23", "canonical_artist": "nogizaka46", "rank": 23, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-23", "canonical_artist": "nogizaka46", "rank": 34, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-23", "canonical_artist": "nogizaka46", "rank": 46, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-23", "canonical_artist": "hinatazaka46", "rank": 49, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-23", "canonical_artist": "nogizaka46", "rank": 52, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-23", "canonical_artist": "nogizaka46", "rank": 53, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-23", "canonical_artist": "nogizaka46", "rank": 56, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-23", "canonical_artist": "nogizaka46", "rank": 62, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-24", "canonical_artist": "nogizaka46", "rank": 19, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-24", "canonical_artist": "nogizaka46", "rank": 42, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-24", "canonical_artist": "nogizaka46", "rank": 56, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-24", "canonical_artist": "nogizaka46", "rank": 58, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-24", "canonical_artist": "hinatazaka46", "rank": 61, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-24", "canonical_artist": "nogizaka46", "rank": 91, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-24", "canonical_artist": "nogizaka46", "rank": 98, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-25", "canonical_artist": "nogizaka46", "rank": 26, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-25", "canonical_artist": "nogizaka46", "rank": 52, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-25", "canonical_artist": "nogizaka46", "rank": 57, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-25", "canonical_artist": "nogizaka46", "rank": 71, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-25", "canonical_artist": "nogizaka46", "rank": 76, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-25", "canonical_artist": "hinatazaka46", "rank": 80, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-25", "canonical_artist": "nogizaka46", "rank": 83, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-06-25", "canonical_artist": "nogizaka46", "rank": 99, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-28", "canonical_artist": "nogizaka46", "rank": 24, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-28", "canonical_artist": "nogizaka46", "rank": 57, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-28", "canonical_artist": "nogizaka46", "rank": 66, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-28", "canonical_artist": "nogizaka46", "rank": 76, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-28", "canonical_artist": "nogizaka46", "rank": 79, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-28", "canonical_artist": "hinatazaka46", "rank": 85, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-28", "canonical_artist": "nogizaka46", "rank": 97, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-29", "canonical_artist": "nogizaka46", "rank": 27, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-29", "canonical_artist": "nogizaka46", "rank": 60, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-29", "canonical_artist": "nogizaka46", "rank": 67, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-29", "canonical_artist": "nogizaka46", "rank": 68, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-29", "canonical_artist": "hinatazaka46", "rank": 75, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-29", "canonical_artist": "nogizaka46", "rank": 87, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-29", "canonical_artist": "nogizaka46", "rank": 96, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-06-30", "canonical_artist": "nogizaka46", "rank": 25, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-06-30", "canonical_artist": "nogizaka46", "rank": 67, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-06-30", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-06-30", "canonical_artist": "nogizaka46", "rank": 79, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-06-30", "canonical_artist": "hinatazaka46", "rank": 82, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-06-30", "canonical_artist": "nogizaka46", "rank": 86, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-06-30", "canonical_artist": "nogizaka46", "rank": 96, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-07-01", "canonical_artist": "nogizaka46", "rank": 37, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-07-01", "canonical_artist": "nogizaka46", "rank": 65, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-07-01", "canonical_artist": "nogizaka46", "rank": 83, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-07-01", "canonical_artist": "nogizaka46", "rank": 93, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-07-01", "canonical_artist": "hinatazaka46", "rank": 95, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-07-01", "canonical_artist": "nogizaka46", "rank": 97, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-07-02", "canonical_artist": "nogizaka46", "rank": 43, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-07-02", "canonical_artist": "nogizaka46", "rank": 61, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-07-02", "canonical_artist": "hinatazaka46", "rank": 80, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-07-02", "canonical_artist": "nogizaka46", "rank": 90, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-07-02", "canonical_artist": "nogizaka46", "rank": 94, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-07-05", "canonical_artist": "nogizaka46", "rank": 51, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-07-05", "canonical_artist": "nogizaka46", "rank": 60, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-07-05", "canonical_artist": "nogizaka46", "rank": 61, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-07-05", "canonical_artist": "nogizaka46", "rank": 70, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-07-05", "canonical_artist": "nogizaka46", "rank": 76, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-07-05", "canonical_artist": "hinatazaka46", "rank": 96, "title": "\u541B\u3057\u304B\u52DD\u305F\u3093 (\u53EA\u6709\u4F60\u65E0\u53EF\u66FF\u4EE3)" }, { "published_at": "2021-07-05", "canonical_artist": "nogizaka46", "rank": 97, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-07-06", "canonical_artist": "nogizaka46", "rank": 37, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-07-06", "canonical_artist": "nogizaka46", "rank": 52, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-07-06", "canonical_artist": "nogizaka46", "rank": 55, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-07-06", "canonical_artist": "nogizaka46", "rank": 75, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-07-06", "canonical_artist": "nogizaka46", "rank": 82, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-07-06", "canonical_artist": "nogizaka46", "rank": 93, "title": "\u732B\u820C\u30AB\u30E2\u30DF\u30FC\u30EB\u30C6\u30A3\u30FC (\u732B\u820C\u6D0B\u7518\u83CA\u8336)" }, { "published_at": "2021-07-07", "canonical_artist": "nogizaka46", "rank": 57, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-07-07", "canonical_artist": "nogizaka46", "rank": 83, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-07-07", "canonical_artist": "nogizaka46", "rank": 84, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-07-07", "canonical_artist": "nogizaka46", "rank": 97, "title": "\u3056\u3076\u3093\u3056\u3056\u3076\u3093" }, { "published_at": "2021-07-08", "canonical_artist": "nogizaka46", "rank": 48, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-07-08", "canonical_artist": "nogizaka46", "rank": 70, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-07-08", "canonical_artist": "nogizaka46", "rank": 72, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-07-08", "canonical_artist": "nogizaka46", "rank": 88, "title": "\u3055~\u3086~Ready?" }, { "published_at": "2021-07-08", "canonical_artist": "nogizaka46", "rank": 97, "title": "\u9306\u3073\u305F\u30B3\u30F3\u30D1\u30B9 (\u751F\u9508\u7684\u6307\u5357\u9488)" }, { "published_at": "2021-07-09", "canonical_artist": "nogizaka46", "rank": 46, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-07-09", "canonical_artist": "nogizaka46", "rank": 88, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-07-09", "canonical_artist": "nogizaka46", "rank": 95, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-07-12", "canonical_artist": "nogizaka46", "rank": 51, "title": "\u3054\u3081\u3093\u306DFingers crossed (\u6211\u5F88\u62B1\u6B49\u624B\u6307\u4EA4\u53C9)" }, { "published_at": "2021-07-12", "canonical_artist": "nogizaka46", "rank": 86, "title": "\u5168\u90E8 \u5922\u306E\u307E\u307E (\u4E00\u5207\u4F9D\u65E7\u662F\u68A6)" }, { "published_at": "2021-07-12", "canonical_artist": "nogizaka46", "rank": 90, "title": "\u5927\u4EBA\u305F\u3061\u306B\u306F\u6307\u793A\u3055\u308C\u306A\u3044 (\u6CA1\u6709\u5927\u4EBA\u6307\u793A)" }, { "published_at": "2021-09-16", "canonical_artist": "nogizaka46", "rank": 4, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-09-16", "canonical_artist": "nogizaka46", "rank": 6, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-09-16", "canonical_artist": "nogizaka46", "rank": 7, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-09-16", "canonical_artist": "nogizaka46", "rank": 9, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-09-16", "canonical_artist": "nogizaka46", "rank": 10, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-09-16", "canonical_artist": "nogizaka46", "rank": 11, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-09-16", "canonical_artist": "nogizaka46", "rank": 12, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-09-17", "canonical_artist": "nogizaka46", "rank": 4, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-09-17", "canonical_artist": "nogizaka46", "rank": 6, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-09-17", "canonical_artist": "nogizaka46", "rank": 7, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-09-17", "canonical_artist": "nogizaka46", "rank": 9, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-09-17", "canonical_artist": "nogizaka46", "rank": 10, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-09-17", "canonical_artist": "nogizaka46", "rank": 11, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-09-17", "canonical_artist": "nogizaka46", "rank": 12, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-09-20", "canonical_artist": "nogizaka46", "rank": 7, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-09-20", "canonical_artist": "nogizaka46", "rank": 19, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-09-20", "canonical_artist": "nogizaka46", "rank": 20, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-09-20", "canonical_artist": "nogizaka46", "rank": 22, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-09-20", "canonical_artist": "nogizaka46", "rank": 23, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-09-20", "canonical_artist": "nogizaka46", "rank": 24, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-09-20", "canonical_artist": "nogizaka46", "rank": 31, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-09-21", "canonical_artist": "nogizaka46", "rank": 9, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-09-21", "canonical_artist": "nogizaka46", "rank": 14, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-09-21", "canonical_artist": "nogizaka46", "rank": 19, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-09-21", "canonical_artist": "nogizaka46", "rank": 21, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-09-21", "canonical_artist": "nogizaka46", "rank": 25, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-09-21", "canonical_artist": "nogizaka46", "rank": 34, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-09-21", "canonical_artist": "nogizaka46", "rank": 36, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-09-22", "canonical_artist": "nogizaka46", "rank": 9, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-09-22", "canonical_artist": "nogizaka46", "rank": 17, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-09-22", "canonical_artist": "nogizaka46", "rank": 19, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-09-22", "canonical_artist": "nogizaka46", "rank": 23, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-09-22", "canonical_artist": "nogizaka46", "rank": 27, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-09-22", "canonical_artist": "nogizaka46", "rank": 28, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-09-22", "canonical_artist": "nogizaka46", "rank": 39, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-09-23", "canonical_artist": "nogizaka46", "rank": 16, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-09-23", "canonical_artist": "nogizaka46", "rank": 38, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-09-23", "canonical_artist": "nogizaka46", "rank": 48, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-09-23", "canonical_artist": "nogizaka46", "rank": 49, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-09-23", "canonical_artist": "nogizaka46", "rank": 50, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-09-23", "canonical_artist": "nogizaka46", "rank": 51, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-09-23", "canonical_artist": "nogizaka46", "rank": 60, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-09-24", "canonical_artist": "nogizaka46", "rank": 17, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-09-24", "canonical_artist": "nogizaka46", "rank": 28, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-09-24", "canonical_artist": "nogizaka46", "rank": 38, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-09-24", "canonical_artist": "nogizaka46", "rank": 41, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-09-24", "canonical_artist": "nogizaka46", "rank": 42, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-09-24", "canonical_artist": "nogizaka46", "rank": 45, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-09-24", "canonical_artist": "nogizaka46", "rank": 56, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-09-27", "canonical_artist": "nogizaka46", "rank": 24, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-09-27", "canonical_artist": "nogizaka46", "rank": 48, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-09-27", "canonical_artist": "nogizaka46", "rank": 57, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-09-27", "canonical_artist": "nogizaka46", "rank": 64, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-09-27", "canonical_artist": "nogizaka46", "rank": 68, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-09-27", "canonical_artist": "nogizaka46", "rank": 76, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-09-27", "canonical_artist": "nogizaka46", "rank": 84, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-09-28", "canonical_artist": "nogizaka46", "rank": 21, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-09-28", "canonical_artist": "nogizaka46", "rank": 54, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-09-28", "canonical_artist": "nogizaka46", "rank": 57, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-09-28", "canonical_artist": "nogizaka46", "rank": 58, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-09-28", "canonical_artist": "nogizaka46", "rank": 59, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-09-28", "canonical_artist": "nogizaka46", "rank": 60, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-09-28", "canonical_artist": "nogizaka46", "rank": 87, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-09-29", "canonical_artist": "nogizaka46", "rank": 21, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-09-29", "canonical_artist": "nogizaka46", "rank": 45, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-09-29", "canonical_artist": "nogizaka46", "rank": 46, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-09-29", "canonical_artist": "nogizaka46", "rank": 52, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-09-29", "canonical_artist": "nogizaka46", "rank": 60, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-09-29", "canonical_artist": "nogizaka46", "rank": 73, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-09-29", "canonical_artist": "nogizaka46", "rank": 74, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-09-30", "canonical_artist": "nogizaka46", "rank": 28, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-09-30", "canonical_artist": "nogizaka46", "rank": 50, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-09-30", "canonical_artist": "nogizaka46", "rank": 62, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-09-30", "canonical_artist": "nogizaka46", "rank": 69, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-09-30", "canonical_artist": "nogizaka46", "rank": 77, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-09-30", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-10-01", "canonical_artist": "nogizaka46", "rank": 28, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-01", "canonical_artist": "nogizaka46", "rank": 63, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-10-01", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-10-01", "canonical_artist": "nogizaka46", "rank": 79, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-10-01", "canonical_artist": "nogizaka46", "rank": 89, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-10-01", "canonical_artist": "nogizaka46", "rank": 90, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-10-04", "canonical_artist": "nogizaka46", "rank": 24, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-04", "canonical_artist": "nogizaka46", "rank": 68, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-10-04", "canonical_artist": "nogizaka46", "rank": 69, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-10-04", "canonical_artist": "nogizaka46", "rank": 72, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-10-04", "canonical_artist": "nogizaka46", "rank": 82, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-10-04", "canonical_artist": "nogizaka46", "rank": 90, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-10-05", "canonical_artist": "nogizaka46", "rank": 24, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-05", "canonical_artist": "nogizaka46", "rank": 51, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-10-05", "canonical_artist": "nogizaka46", "rank": 65, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-10-05", "canonical_artist": "nogizaka46", "rank": 66, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-10-05", "canonical_artist": "nogizaka46", "rank": 72, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-10-05", "canonical_artist": "nogizaka46", "rank": 77, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-10-05", "canonical_artist": "nogizaka46", "rank": 92, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-10-06", "canonical_artist": "nogizaka46", "rank": 21, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-06", "canonical_artist": "nogizaka46", "rank": 53, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-10-06", "canonical_artist": "nogizaka46", "rank": 61, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-10-06", "canonical_artist": "nogizaka46", "rank": 62, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-10-06", "canonical_artist": "nogizaka46", "rank": 72, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-10-06", "canonical_artist": "nogizaka46", "rank": 76, "title": "\u79C1\u306E\u8272" }, { "published_at": "2021-10-06", "canonical_artist": "nogizaka46", "rank": 81, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-10-07", "canonical_artist": "nogizaka46", "rank": 33, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-07", "canonical_artist": "nogizaka46", "rank": 66, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-10-07", "canonical_artist": "nogizaka46", "rank": 80, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-10-07", "canonical_artist": "nogizaka46", "rank": 81, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-10-07", "canonical_artist": "nogizaka46", "rank": 100, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-10-08", "canonical_artist": "nogizaka46", "rank": 29, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-08", "canonical_artist": "nogizaka46", "rank": 65, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-10-08", "canonical_artist": "nogizaka46", "rank": 76, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-10-08", "canonical_artist": "nogizaka46", "rank": 84, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-10-08", "canonical_artist": "nogizaka46", "rank": 100, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-10-11", "canonical_artist": "nogizaka46", "rank": 36, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-11", "canonical_artist": "nogizaka46", "rank": 63, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-10-11", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-10-12", "canonical_artist": "nogizaka46", "rank": 31, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-12", "canonical_artist": "nogizaka46", "rank": 52, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-10-12", "canonical_artist": "nogizaka46", "rank": 77, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-10-12", "canonical_artist": "nogizaka46", "rank": 84, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-10-12", "canonical_artist": "nogizaka46", "rank": 85, "title": "\u6CE5\u3060\u3089\u3051" }, { "published_at": "2021-10-13", "canonical_artist": "nogizaka46", "rank": 25, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-13", "canonical_artist": "nogizaka46", "rank": 60, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-10-13", "canonical_artist": "nogizaka46", "rank": 65, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-10-13", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-10-13", "canonical_artist": "nogizaka46", "rank": 90, "title": "\u3082\u3057\u3082\u5FC3\u304C\u900F\u660E\u306A\u3089" }, { "published_at": "2021-10-14", "canonical_artist": "sakurazaka46", "rank": 35, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-10-14", "canonical_artist": "sakurazaka46", "rank": 38, "title": "Dead end" }, { "published_at": "2021-10-14", "canonical_artist": "sakurazaka46", "rank": 39, "title": "\u30B8\u30E3\u30DE\u30A4\u30AB\u30D3\u30FC\u30EB" }, { "published_at": "2021-10-14", "canonical_artist": "sakurazaka46", "rank": 40, "title": "On my way" }, { "published_at": "2021-10-14", "canonical_artist": "sakurazaka46", "rank": 44, "title": "\u7121\u8A00\u306E\u5B87\u5B99 (\u65E0\u8A00\u7684\u5B87\u5B99)" }, { "published_at": "2021-10-14", "canonical_artist": "sakurazaka46", "rank": 45, "title": "\u30BD\u30CB\u30A2 (\u7D22\u5C3C\u5A05)" }, { "published_at": "2021-10-14", "canonical_artist": "sakurazaka46", "rank": 46, "title": "\u7F8E\u3057\u304DNervous" }, { "published_at": "2021-10-14", "canonical_artist": "nogizaka46", "rank": 68, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-14", "canonical_artist": "nogizaka46", "rank": 95, "title": "\u3084\u3055\u3057\u3044\u3060\u3051\u306A\u3089 (\u5982\u679C\u53EA\u662F\u5584\u826F)" }, { "published_at": "2021-10-15", "canonical_artist": "sakurazaka46", "rank": 34, "title": "Dead end" }, { "published_at": "2021-10-15", "canonical_artist": "sakurazaka46", "rank": 38, "title": "\u7121\u8A00\u306E\u5B87\u5B99 (\u65E0\u8A00\u7684\u5B87\u5B99)" }, { "published_at": "2021-10-15", "canonical_artist": "sakurazaka46", "rank": 39, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-10-15", "canonical_artist": "sakurazaka46", "rank": 44, "title": "\u30BD\u30CB\u30A2 (\u7D22\u5C3C\u5A05)" }, { "published_at": "2021-10-15", "canonical_artist": "sakurazaka46", "rank": 48, "title": "On my way" }, { "published_at": "2021-10-15", "canonical_artist": "sakurazaka46", "rank": 49, "title": "\u7F8E\u3057\u304DNervous" }, { "published_at": "2021-10-15", "canonical_artist": "sakurazaka46", "rank": 50, "title": "\u30B8\u30E3\u30DE\u30A4\u30AB\u30D3\u30FC\u30EB" }, { "published_at": "2021-10-15", "canonical_artist": "nogizaka46", "rank": 63, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-15", "canonical_artist": "nogizaka46", "rank": 100, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-10-18", "canonical_artist": "sakurazaka46", "rank": 52, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-10-18", "canonical_artist": "nogizaka46", "rank": 55, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-18", "canonical_artist": "sakurazaka46", "rank": 60, "title": "\u7121\u8A00\u306E\u5B87\u5B99 (\u65E0\u8A00\u7684\u5B87\u5B99)" }, { "published_at": "2021-10-18", "canonical_artist": "sakurazaka46", "rank": 70, "title": "Dead end" }, { "published_at": "2021-10-18", "canonical_artist": "sakurazaka46", "rank": 71, "title": "\u30B8\u30E3\u30DE\u30A4\u30AB\u30D3\u30FC\u30EB" }, { "published_at": "2021-10-18", "canonical_artist": "sakurazaka46", "rank": 73, "title": "\u30BD\u30CB\u30A2 (\u7D22\u5C3C\u5A05)" }, { "published_at": "2021-10-18", "canonical_artist": "sakurazaka46", "rank": 83, "title": "On my way" }, { "published_at": "2021-10-18", "canonical_artist": "sakurazaka46", "rank": 84, "title": "\u7F8E\u3057\u304DNervous" }, { "published_at": "2021-10-18", "canonical_artist": "nogizaka46", "rank": 92, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-10-19", "canonical_artist": "sakurazaka46", "rank": 43, "title": "Dead end" }, { "published_at": "2021-10-19", "canonical_artist": "nogizaka46", "rank": 56, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-19", "canonical_artist": "sakurazaka46", "rank": 58, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-10-19", "canonical_artist": "sakurazaka46", "rank": 59, "title": "\u30B8\u30E3\u30DE\u30A4\u30AB\u30D3\u30FC\u30EB" }, { "published_at": "2021-10-19", "canonical_artist": "sakurazaka46", "rank": 60, "title": "\u7121\u8A00\u306E\u5B87\u5B99 (\u65E0\u8A00\u7684\u5B87\u5B99)" }, { "published_at": "2021-10-19", "canonical_artist": "sakurazaka46", "rank": 68, "title": "On my way" }, { "published_at": "2021-10-19", "canonical_artist": "sakurazaka46", "rank": 78, "title": "\u7F8E\u3057\u304DNervous" }, { "published_at": "2021-10-19", "canonical_artist": "sakurazaka46", "rank": 79, "title": "\u30BD\u30CB\u30A2 (\u7D22\u5C3C\u5A05)" }, { "published_at": "2021-10-20", "canonical_artist": "sakurazaka46", "rank": 52, "title": "Dead end" }, { "published_at": "2021-10-20", "canonical_artist": "nogizaka46", "rank": 56, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-20", "canonical_artist": "sakurazaka46", "rank": 62, "title": "\u7121\u8A00\u306E\u5B87\u5B99 (\u65E0\u8A00\u7684\u5B87\u5B99)" }, { "published_at": "2021-10-20", "canonical_artist": "sakurazaka46", "rank": 63, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-10-20", "canonical_artist": "sakurazaka46", "rank": 76, "title": "On my way" }, { "published_at": "2021-10-20", "canonical_artist": "sakurazaka46", "rank": 77, "title": "\u7F8E\u3057\u304DNervous" }, { "published_at": "2021-10-20", "canonical_artist": "sakurazaka46", "rank": 78, "title": "\u30B8\u30E3\u30DE\u30A4\u30AB\u30D3\u30FC\u30EB" }, { "published_at": "2021-10-20", "canonical_artist": "sakurazaka46", "rank": 79, "title": "\u30BD\u30CB\u30A2 (\u7D22\u5C3C\u5A05)" }, { "published_at": "2021-10-20", "canonical_artist": "nogizaka46", "rank": 99, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-10-21", "canonical_artist": "nogizaka46", "rank": 73, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-22", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-25", "canonical_artist": "nogizaka46", "rank": 58, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-26", "canonical_artist": "sakurazaka46", "rank": 50, "title": "Dead end" }, { "published_at": "2021-10-26", "canonical_artist": "nogizaka46", "rank": 54, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-26", "canonical_artist": "sakurazaka46", "rank": 77, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-10-27", "canonical_artist": "nogizaka46", "rank": 68, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-27", "canonical_artist": "nogizaka46", "rank": 80, "title": "\u30DE\u30B7\u30F3\u30AC\u30F3\u30EC\u30A4\u30F3 (\u673A\u67AA\u96E8)" }, { "published_at": "2021-10-27", "canonical_artist": "sakurazaka46", "rank": 93, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-10-28", "canonical_artist": "hinatazaka46", "rank": 18, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-10-28", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-29", "canonical_artist": "hinatazaka46", "rank": 20, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-10-29", "canonical_artist": "nogizaka46", "rank": 79, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-10-29", "canonical_artist": "nogizaka46", "rank": 84, "title": "\u4ED6\u4EBA\u306E\u305D\u3089\u4F3C" }, { "published_at": "2021-10-29", "canonical_artist": "sakurazaka46", "rank": 87, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-11-01", "canonical_artist": "hinatazaka46", "rank": 41, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-11-01", "canonical_artist": "nogizaka46", "rank": 89, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-11-01", "canonical_artist": "sakurazaka46", "rank": 96, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-11-02", "canonical_artist": "hinatazaka46", "rank": 35, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-11-02", "canonical_artist": "sakurazaka46", "rank": 77, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-11-02", "canonical_artist": "nogizaka46", "rank": 79, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-11-03", "canonical_artist": "hinatazaka46", "rank": 38, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-11-03", "canonical_artist": "sakurazaka46", "rank": 78, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-11-04", "canonical_artist": "hinatazaka46", "rank": 42, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-11-04", "canonical_artist": "nogizaka46", "rank": 92, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-11-05", "canonical_artist": "hinatazaka46", "rank": 44, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-11-05", "canonical_artist": "sakurazaka46", "rank": 82, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-11-05", "canonical_artist": "nogizaka46", "rank": 98, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-11-08", "canonical_artist": "nogizaka46", "rank": 39, "title": "\u6700\u5F8C\u306ETight Hug (\u6700\u540E\u7684\u7D27\u62E5)" }, { "published_at": "2021-11-09", "canonical_artist": "nogizaka46", "rank": 35, "title": "\u6700\u5F8C\u306ETight Hug (\u6700\u540E\u7684\u7D27\u62E5)" }, { "published_at": "2021-11-09", "canonical_artist": "hinatazaka46", "rank": 81, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-11-10", "canonical_artist": "nogizaka46", "rank": 43, "title": "\u6700\u5F8C\u306ETight Hug (\u6700\u540E\u7684\u7D27\u62E5)" }, { "published_at": "2021-11-10", "canonical_artist": "hinatazaka46", "rank": 54, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-11-10", "canonical_artist": "nogizaka46", "rank": 82, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-11-11", "canonical_artist": "nogizaka46", "rank": 59, "title": "\u6700\u5F8C\u306ETight Hug (\u6700\u540E\u7684\u7D27\u62E5)" }, { "published_at": "2021-11-11", "canonical_artist": "hinatazaka46", "rank": 74, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-11-12", "canonical_artist": "nogizaka46", "rank": 39, "title": "\u6700\u5F8C\u306ETight Hug (\u6700\u540E\u7684\u7D27\u62E5)" }, { "published_at": "2021-11-12", "canonical_artist": "hinatazaka46", "rank": 69, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-11-12", "canonical_artist": "sakurazaka46", "rank": 83, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-11-12", "canonical_artist": "nogizaka46", "rank": 94, "title": "\u541B\u306B\u53F1\u3089\u308C\u305F (\u88AB\u4F60\u9A82)" }, { "published_at": "2021-11-15", "canonical_artist": "nogizaka46", "rank": 62, "title": "\u6700\u5F8C\u306ETight Hug (\u6700\u540E\u7684\u7D27\u62E5)" }, { "published_at": "2021-11-15", "canonical_artist": "hinatazaka46", "rank": 84, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-11-16", "canonical_artist": "nogizaka46", "rank": 46, "title": "\u6700\u5F8C\u306ETight Hug (\u6700\u540E\u7684\u7D27\u62E5)" }, { "published_at": "2021-11-16", "canonical_artist": "hinatazaka46", "rank": 65, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-11-16", "canonical_artist": "sakurazaka46", "rank": 93, "title": "\u6D41\u308C\u5F3E (\u6D41\u5F39)" }, { "published_at": "2021-11-17", "canonical_artist": "nogizaka46", "rank": 55, "title": "\u6700\u5F8C\u306ETight Hug (\u6700\u540E\u7684\u7D27\u62E5)" }, { "published_at": "2021-11-18", "canonical_artist": "nogizaka46", "rank": 96, "title": "\u6700\u5F8C\u306ETight Hug (\u6700\u540E\u7684\u7D27\u62E5)" }, { "published_at": "2021-11-19", "canonical_artist": "hinatazaka46", "rank": 79, "title": "\u3063\u3066\u304B (\u8BDD\u8BF4)" }, { "published_at": "2021-11-19", "canonical_artist": "nogizaka46", "rank": 100, "title": "\u6700\u5F8C\u306ETight Hug (\u6700\u540E\u7684\u7D27\u62E5)" }, { "published_at": "2021-12-01", "canonical_artist": "nogizaka46", "rank": 97, "title": "\u6700\u5F8C\u306ETight Hug (\u6700\u540E\u7684\u7D27\u62E5)" }, { "published_at": "2021-12-16", "canonical_artist": "nogizaka46", "rank": 15, "title": "\u6B73\u6708\u306E\u8F4D (\u5C81\u6708\u7684\u75D5\u8FF9)" }, { "published_at": "2021-12-16", "canonical_artist": "nogizaka46", "rank": 21, "title": "\u3086\u3063\u304F\u308A\u3068\u54B2\u304F\u82B1 (\u6162\u6162\u7EFD\u653E\u7684\u82B1\u6735)" }, { "published_at": "2021-12-16", "canonical_artist": "nogizaka46", "rank": 22, "title": "Hard to say" }, { "published_at": "2021-12-16", "canonical_artist": "nogizaka46", "rank": 26, "title": "\u3042\u306A\u305F\u304B\u3089\u306E\u5352\u696D" }, { "published_at": "2021-12-16", "canonical_artist": "nogizaka46", "rank": 84, "title": "\u6700\u5F8C\u306ETight Hug (\u6700\u540E\u7684\u7D27\u62E5)" }, { "published_at": "2021-12-17", "canonical_artist": "nogizaka46", "rank": 21, "title": "\u6B73\u6708\u306E\u8F4D (\u5C81\u6708\u7684\u75D5\u8FF9)" }, { "published_at": "2021-12-17", "canonical_artist": "nogizaka46", "rank": 28, "title": "\u3086\u3063\u304F\u308A\u3068\u54B2\u304F\u82B1 (\u6162\u6162\u7EFD\u653E\u7684\u82B1\u6735)" }, { "published_at": "2021-12-17", "canonical_artist": "nogizaka46", "rank": 44, "title": "\u3042\u306A\u305F\u304B\u3089\u306E\u5352\u696D" }, { "published_at": "2021-12-17", "canonical_artist": "nogizaka46", "rank": 45, "title": "Hard to say" }, { "published_at": "2021-12-20", "canonical_artist": "nogizaka46", "rank": 64, "title": "Hard to say" }, { "published_at": "2021-12-20", "canonical_artist": "nogizaka46", "rank": 65, "title": "\u6B73\u6708\u306E\u8F4D (\u5C81\u6708\u7684\u75D5\u8FF9)" }, { "published_at": "2021-12-20", "canonical_artist": "nogizaka46", "rank": 66, "title": "\u3086\u3063\u304F\u308A\u3068\u54B2\u304F\u82B1 (\u6162\u6162\u7EFD\u653E\u7684\u82B1\u6735)" }, { "published_at": "2021-12-21", "canonical_artist": "nogizaka46", "rank": 47, "title": "Hard to say" }, { "published_at": "2021-12-21", "canonical_artist": "nogizaka46", "rank": 48, "title": "\u3086\u3063\u304F\u308A\u3068\u54B2\u304F\u82B1 (\u6162\u6162\u7EFD\u653E\u7684\u82B1\u6735)" }, { "published_at": "2021-12-21", "canonical_artist": "nogizaka46", "rank": 52, "title": "\u6B73\u6708\u306E\u8F4D (\u5C81\u6708\u7684\u75D5\u8FF9)" }, { "published_at": "2021-12-21", "canonical_artist": "nogizaka46", "rank": 61, "title": "\u3042\u306A\u305F\u304B\u3089\u306E\u5352\u696D" }, { "published_at": "2021-12-22", "canonical_artist": "nogizaka46", "rank": 53, "title": "\u3086\u3063\u304F\u308A\u3068\u54B2\u304F\u82B1 (\u6162\u6162\u7EFD\u653E\u7684\u82B1\u6735)" }, { "published_at": "2021-12-23", "canonical_artist": "nogizaka46", "rank": 74, "title": "\u3086\u3063\u304F\u308A\u3068\u54B2\u304F\u82B1 (\u6162\u6162\u7EFD\u653E\u7684\u82B1\u6735)" }, { "published_at": "2021-12-24", "canonical_artist": "nogizaka46", "rank": 74, "title": "\u3086\u3063\u304F\u308A\u3068\u54B2\u304F\u82B1 (\u6162\u6162\u7EFD\u653E\u7684\u82B1\u6735)" }, { "published_at": "2021-12-24", "canonical_artist": "nogizaka46", "rank": 84, "title": "\u6B73\u6708\u306E\u8F4D (\u5C81\u6708\u7684\u75D5\u8FF9)" }, { "published_at": "2021-12-29", "canonical_artist": "nogizaka46", "rank": 66, "title": "\u3086\u3063\u304F\u308A\u3068\u54B2\u304F\u82B1 (\u6162\u6162\u7EFD\u653E\u7684\u82B1\u6735)" }, { "published_at": "2021-12-30", "canonical_artist": "nogizaka46", "rank": 91, "title": "\u6B73\u6708\u306E\u8F4D (\u5C81\u6708\u7684\u75D5\u8FF9)" }, { "published_at": "2021-12-31", "canonical_artist": "nogizaka46", "rank": 96, "title": "\u3086\u3063\u304F\u308A\u3068\u54B2\u304F\u82B1 (\u6162\u6162\u7EFD\u653E\u7684\u82B1\u6735)" }]);

// src/kugou-japan-chart-legacy-2022.js
var KUGOU_JAPAN_CHART_LEGACY_2022 = Object.freeze([{ "published_at": "2022-01-04", "canonical_artist": "nogizaka46", "rank": 86, "title": "\u3086\u3063\u304F\u308A\u3068\u54B2\u304F\u82B1 (\u6162\u6162\u7EFD\u653E\u7684\u82B1\u6735)" }, { "published_at": "2022-01-05", "canonical_artist": "nogizaka46", "rank": 55, "title": "\u3086\u3063\u304F\u308A\u3068\u54B2\u304F\u82B1 (\u6162\u6162\u7EFD\u653E\u7684\u82B1\u6735)" }, { "published_at": "2022-01-05", "canonical_artist": "nogizaka46", "rank": 77, "title": "\u6B73\u6708\u306E\u8F4D (\u5C81\u6708\u7684\u75D5\u8FF9)" }, { "published_at": "2022-01-05", "canonical_artist": "nogizaka46", "rank": 86, "title": "\u3042\u306A\u305F\u304B\u3089\u306E\u5352\u696D" }, { "published_at": "2022-01-05", "canonical_artist": "nogizaka46", "rank": 87, "title": "Hard to say" }, { "published_at": "2022-01-10", "canonical_artist": "nogizaka46", "rank": 97, "title": "\u3086\u3063\u304F\u308A\u3068\u54B2\u304F\u82B1 (\u6162\u6162\u7EFD\u653E\u7684\u82B1\u6735)" }, { "published_at": "2022-01-19", "canonical_artist": "nogizaka46", "rank": 95, "title": "\u3086\u3063\u304F\u308A\u3068\u54B2\u304F\u82B1 (\u6162\u6162\u7EFD\u653E\u7684\u82B1\u6735)" }, { "published_at": "2022-02-09", "canonical_artist": "nogizaka46", "rank": 36, "title": "STRANGER (Vocal : \u9F4B\u85E4\u98DB\u9CE5)(\u4E43\u6728\u574246)" }, { "published_at": "2022-02-11", "canonical_artist": "nogizaka46", "rank": 44, "title": "STRANGER (Vocal : \u9F4B\u85E4\u98DB\u9CE5)(\u4E43\u6728\u574246)" }, { "published_at": "2022-03-17", "canonical_artist": "nogizaka46", "rank": 6, "title": "\u4FA1\u5024\u3042\u308B\u3082\u306E (\u6709\u4EF7\u503C\u7684\u4E1C\u897F)" }, { "published_at": "2022-03-17", "canonical_artist": "nogizaka46", "rank": 7, "title": "Actually..." }, { "published_at": "2022-03-17", "canonical_artist": "nogizaka46", "rank": 10, "title": "\u5FD8\u308C\u306A\u3044\u3068\u3044\u3044\u306A (\u82E5\u662F\u80FD\u6C38\u8FDC\u94ED\u8BB0\u6709\u591A\u597D)" }, { "published_at": "2022-03-17", "canonical_artist": "nogizaka46", "rank": 12, "title": "\u7D76\u671B\u306E\u4E00\u79D2\u524D (\u5728\u7EDD\u671B\u7684\u524D\u4E00\u79D2)" }, { "published_at": "2022-03-17", "canonical_artist": "nogizaka46", "rank": 13, "title": "\u6DF1\u8AAD\u307F (\u6DF1\u5165\u89E3\u8BFB)" }, { "published_at": "2022-03-17", "canonical_artist": "nogizaka46", "rank": 14, "title": "\u597D\u304D\u306B\u306A\u3063\u3066\u307F\u305F (\u8BD5\u7740\u559C\u6B22\u4E0A\u4F60\u4E86)" }, { "published_at": "2022-03-17", "canonical_artist": "nogizaka46", "rank": 16, "title": "\u5C4A\u304B\u306A\u304F\u305F\u3063\u3066\u2026 (\u5373\u4F7F\u4F20\u8FBE\u4E0D\u5230\u2026)" }, { "published_at": "2022-03-18", "canonical_artist": "nogizaka46", "rank": 5, "title": "Actually..." }, { "published_at": "2022-03-18", "canonical_artist": "nogizaka46", "rank": 8, "title": "\u4FA1\u5024\u3042\u308B\u3082\u306E (\u6709\u4EF7\u503C\u7684\u4E1C\u897F)" }, { "published_at": "2022-03-18", "canonical_artist": "nogizaka46", "rank": 9, "title": "\u7D76\u671B\u306E\u4E00\u79D2\u524D (\u5728\u7EDD\u671B\u7684\u524D\u4E00\u79D2)" }, { "published_at": "2022-03-18", "canonical_artist": "nogizaka46", "rank": 10, "title": "\u6DF1\u8AAD\u307F (\u6DF1\u5165\u89E3\u8BFB)" }, { "published_at": "2022-03-18", "canonical_artist": "nogizaka46", "rank": 13, "title": "\u5FD8\u308C\u306A\u3044\u3068\u3044\u3044\u306A (\u82E5\u662F\u80FD\u6C38\u8FDC\u94ED\u8BB0\u6709\u591A\u597D)" }, { "published_at": "2022-03-18", "canonical_artist": "nogizaka46", "rank": 15, "title": "\u597D\u304D\u306B\u306A\u3063\u3066\u307F\u305F (\u8BD5\u7740\u559C\u6B22\u4E0A\u4F60\u4E86)" }, { "published_at": "2022-03-21", "canonical_artist": "nogizaka46", "rank": 34, "title": "Actually..." }, { "published_at": "2022-03-22", "canonical_artist": "nogizaka46", "rank": 25, "title": "Actually..." }, { "published_at": "2022-03-22", "canonical_artist": "nogizaka46", "rank": 33, "title": "\u4FA1\u5024\u3042\u308B\u3082\u306E (\u6709\u4EF7\u503C\u7684\u4E1C\u897F)" }, { "published_at": "2022-03-23", "canonical_artist": "nogizaka46", "rank": 36, "title": "Actually..." }, { "published_at": "2022-03-24", "canonical_artist": "nogizaka46", "rank": 32, "title": "Actually..." }, { "published_at": "2022-03-25", "canonical_artist": "nogizaka46", "rank": 43, "title": "Actually..." }, { "published_at": "2022-03-25", "canonical_artist": "nogizaka46", "rank": 52, "title": "\u4FA1\u5024\u3042\u308B\u3082\u306E (\u6709\u4EF7\u503C\u7684\u4E1C\u897F)" }, { "published_at": "2022-03-28", "canonical_artist": "nogizaka46", "rank": 49, "title": "Actually..." }, { "published_at": "2022-03-29", "canonical_artist": "nogizaka46", "rank": 57, "title": "Actually..." }, { "published_at": "2022-03-30", "canonical_artist": "nogizaka46", "rank": 45, "title": "Actually..." }, { "published_at": "2022-03-31", "canonical_artist": "nogizaka46", "rank": 53, "title": "Actually..." }, { "published_at": "2022-03-31", "canonical_artist": "nogizaka46", "rank": 76, "title": "\u7D76\u671B\u306E\u4E00\u79D2\u524D (\u5728\u7EDD\u671B\u7684\u524D\u4E00\u79D2)" }, { "published_at": "2022-04-01", "canonical_artist": "nogizaka46", "rank": 54, "title": "Actually..." }, { "published_at": "2022-04-04", "canonical_artist": "nogizaka46", "rank": 81, "title": "Actually..." }, { "published_at": "2022-04-05", "canonical_artist": "nogizaka46", "rank": 84, "title": "Actually..." }, { "published_at": "2022-04-06", "canonical_artist": "nogizaka46", "rank": 70, "title": "Actually..." }, { "published_at": "2022-04-07", "canonical_artist": "nogizaka46", "rank": 90, "title": "Actually..." }, { "published_at": "2022-04-08", "canonical_artist": "nogizaka46", "rank": 87, "title": "Actually..." }, { "published_at": "2022-04-11", "canonical_artist": "nogizaka46", "rank": 90, "title": "Actually..." }, { "published_at": "2022-04-12", "canonical_artist": "nogizaka46", "rank": 79, "title": "Actually..." }, { "published_at": "2022-04-13", "canonical_artist": "nogizaka46", "rank": 87, "title": "Actually..." }, { "published_at": "2022-04-14", "canonical_artist": "nogizaka46", "rank": 85, "title": "Actually..." }, { "published_at": "2022-04-15", "canonical_artist": "nogizaka46", "rank": 95, "title": "Actually..." }, { "published_at": "2022-04-19", "canonical_artist": "nogizaka46", "rank": 85, "title": "Actually..." }, { "published_at": "2022-04-20", "canonical_artist": "sakurazaka46", "rank": 89, "title": "\u4E94\u6708\u96E8\u3088 (\u4E94\u6708\u96E8\u554A)" }, { "published_at": "2022-04-21", "canonical_artist": "nogizaka46", "rank": 81, "title": "Actually..." }, { "published_at": "2022-04-22", "canonical_artist": "nogizaka46", "rank": 86, "title": "Actually..." }, { "published_at": "2022-04-25", "canonical_artist": "sakurazaka46", "rank": 92, "title": "\u4E94\u6708\u96E8\u3088 (\u4E94\u6708\u96E8\u554A)" }, { "published_at": "2022-04-26", "canonical_artist": "nogizaka46", "rank": 95, "title": "Actually..." }, { "published_at": "2022-04-27", "canonical_artist": "nogizaka46", "rank": 87, "title": "Actually..." }, { "published_at": "2022-04-28", "canonical_artist": "sakurazaka46", "rank": 93, "title": "\u4E94\u6708\u96E8\u3088 (\u4E94\u6708\u96E8\u554A)" }, { "published_at": "2022-05-26", "canonical_artist": "hinatazaka46", "rank": 11, "title": "\u50D5\u306A\u3093\u304B" }, { "published_at": "2022-06-03", "canonical_artist": "hinatazaka46", "rank": 33, "title": "\u50D5\u306A\u3093\u304B" }, { "published_at": "2022-06-14", "canonical_artist": "hinatazaka46", "rank": 67, "title": "\u50D5\u306A\u3093\u304B" }, { "published_at": "2022-06-15", "canonical_artist": "hinatazaka46", "rank": 72, "title": "\u50D5\u306A\u3093\u304B" }, { "published_at": "2022-06-16", "canonical_artist": "hinatazaka46", "rank": 77, "title": "\u50D5\u306A\u3093\u304B" }, { "published_at": "2022-06-17", "canonical_artist": "hinatazaka46", "rank": 69, "title": "\u50D5\u306A\u3093\u304B" }, { "published_at": "2022-06-20", "canonical_artist": "hinatazaka46", "rank": 79, "title": "\u50D5\u306A\u3093\u304B" }, { "published_at": "2022-06-21", "canonical_artist": "hinatazaka46", "rank": 70, "title": "\u50D5\u306A\u3093\u304B" }, { "published_at": "2022-06-22", "canonical_artist": "hinatazaka46", "rank": 72, "title": "\u50D5\u306A\u3093\u304B" }, { "published_at": "2022-06-23", "canonical_artist": "hinatazaka46", "rank": 95, "title": "\u50D5\u306A\u3093\u304B" }, { "published_at": "2022-06-28", "canonical_artist": "hinatazaka46", "rank": 90, "title": "\u50D5\u306A\u3093\u304B" }, { "published_at": "2022-06-29", "canonical_artist": "hinatazaka46", "rank": 95, "title": "\u50D5\u306A\u3093\u304B" }, { "published_at": "2022-07-01", "canonical_artist": "hinatazaka46", "rank": 83, "title": "\u50D5\u306A\u3093\u304B" }, { "published_at": "2022-08-25", "canonical_artist": "nogizaka46", "rank": 8, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-08-25", "canonical_artist": "nogizaka46", "rank": 9, "title": "\u30D0\u30F3\u30C9\u30A8\u30A4\u30C9\u5265\u304C\u3059\u3088\u3046\u306A\u5225\u308C\u65B9" }, { "published_at": "2022-08-30", "canonical_artist": "nogizaka46", "rank": 18, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-08-31", "canonical_artist": "nogizaka46", "rank": 36, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-01", "canonical_artist": "nogizaka46", "rank": 38, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-02", "canonical_artist": "nogizaka46", "rank": 40, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-05", "canonical_artist": "nogizaka46", "rank": 68, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-06", "canonical_artist": "nogizaka46", "rank": 56, "title": "\u30D0\u30F3\u30C9\u30A8\u30A4\u30C9\u5265\u304C\u3059\u3088\u3046\u306A\u5225\u308C\u65B9" }, { "published_at": "2022-09-06", "canonical_artist": "nogizaka46", "rank": 74, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-07", "canonical_artist": "nogizaka46", "rank": 61, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-08", "canonical_artist": "nogizaka46", "rank": 72, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-09", "canonical_artist": "nogizaka46", "rank": 61, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-09", "canonical_artist": "nogizaka46", "rank": 66, "title": "\u30D0\u30F3\u30C9\u30A8\u30A4\u30C9\u5265\u304C\u3059\u3088\u3046\u306A\u5225\u308C\u65B9" }, { "published_at": "2022-09-12", "canonical_artist": "nogizaka46", "rank": 84, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-13", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-14", "canonical_artist": "nogizaka46", "rank": 77, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-15", "canonical_artist": "nogizaka46", "rank": 83, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-22", "canonical_artist": "nogizaka46", "rank": 86, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-23", "canonical_artist": "nogizaka46", "rank": 70, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-23", "canonical_artist": "nogizaka46", "rank": 81, "title": "\u30D0\u30F3\u30C9\u30A8\u30A4\u30C9\u5265\u304C\u3059\u3088\u3046\u306A\u5225\u308C\u65B9" }, { "published_at": "2022-09-26", "canonical_artist": "nogizaka46", "rank": 100, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-27", "canonical_artist": "nogizaka46", "rank": 92, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-09-29", "canonical_artist": "nogizaka46", "rank": 99, "title": "\u30D0\u30F3\u30C9\u30A8\u30A4\u30C9\u5265\u304C\u3059\u3088\u3046\u306A\u5225\u308C\u65B9" }, { "published_at": "2022-09-30", "canonical_artist": "nogizaka46", "rank": 87, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-10-19", "canonical_artist": "nogizaka46", "rank": 99, "title": "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01 (\u559C\u6B22\u5C31\u662F\u6447\u6EDA\u554A\uFF01)" }, { "published_at": "2022-11-16", "canonical_artist": "hinatazaka46", "rank": 83, "title": "\u6708\u3068\u661F\u304C\u8E0A\u308BMidnight" }, { "published_at": "2022-12-08", "canonical_artist": "nogizaka46", "rank": 7, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-08", "canonical_artist": "nogizaka46", "rank": 14, "title": "\u3053\u308C\u304B\u3089" }, { "published_at": "2022-12-09", "canonical_artist": "nogizaka46", "rank": 4, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-09", "canonical_artist": "nogizaka46", "rank": 19, "title": "\u3053\u308C\u304B\u3089" }, { "published_at": "2022-12-12", "canonical_artist": "nogizaka46", "rank": 31, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-13", "canonical_artist": "nogizaka46", "rank": 19, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-13", "canonical_artist": "nogizaka46", "rank": 41, "title": "\u3053\u308C\u304B\u3089" }, { "published_at": "2022-12-14", "canonical_artist": "nogizaka46", "rank": 25, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-15", "canonical_artist": "nogizaka46", "rank": 35, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-16", "canonical_artist": "nogizaka46", "rank": 33, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-19", "canonical_artist": "nogizaka46", "rank": 43, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-20", "canonical_artist": "nogizaka46", "rank": 35, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-21", "canonical_artist": "nogizaka46", "rank": 46, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-22", "canonical_artist": "nogizaka46", "rank": 49, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-23", "canonical_artist": "nogizaka46", "rank": 46, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-26", "canonical_artist": "nogizaka46", "rank": 81, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-27", "canonical_artist": "nogizaka46", "rank": 65, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-28", "canonical_artist": "nogizaka46", "rank": 67, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-29", "canonical_artist": "nogizaka46", "rank": 71, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2022-12-30", "canonical_artist": "nogizaka46", "rank": 76, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }]);

// src/kugou-japan-chart-legacy-2023.js
var KUGOU_JAPAN_CHART_LEGACY_2023 = Object.freeze([{ "published_at": "2023-01-02", "canonical_artist": "nogizaka46", "rank": 75, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2023-01-03", "canonical_artist": "nogizaka46", "rank": 72, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2023-01-04", "canonical_artist": "nogizaka46", "rank": 94, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2023-01-05", "canonical_artist": "nogizaka46", "rank": 82, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2023-01-06", "canonical_artist": "nogizaka46", "rank": 91, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2023-01-09", "canonical_artist": "nogizaka46", "rank": 92, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2023-01-10", "canonical_artist": "nogizaka46", "rank": 91, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2023-01-11", "canonical_artist": "nogizaka46", "rank": 85, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2023-01-13", "canonical_artist": "nogizaka46", "rank": 92, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2023-01-17", "canonical_artist": "nogizaka46", "rank": 88, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2023-01-19", "canonical_artist": "nogizaka46", "rank": 96, "title": "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E (\u4E0D\u5B58\u5728\u4E8E\u6B64\u7684\u4E8B\u7269)" }, { "published_at": "2023-02-21", "canonical_artist": "nogizaka46", "rank": 21, "title": "\u50D5\u305F\u3061\u306E\u30B5\u30E8\u30CA\u30E9 (\u6211\u4EEC\u7684\u79BB\u522B)" }, { "published_at": "2023-03-02", "canonical_artist": "sakurazaka46", "rank": 92, "title": "\u685C\u6708" }, { "published_at": "2023-03-03", "canonical_artist": "sakurazaka46", "rank": 84, "title": "\u685C\u6708" }, { "published_at": "2023-03-23", "canonical_artist": "nogizaka46", "rank": 10, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-03-23", "canonical_artist": "nogizaka46", "rank": 12, "title": "\u5FC3\u306B\u3082\u306A\u3044\u3053\u3068 (\u8A00\u4E0D\u7531\u8877\u7684\u8BDD\u8BED)" }, { "published_at": "2023-03-23", "canonical_artist": "nogizaka46", "rank": 18, "title": "Never say never" }, { "published_at": "2023-03-24", "canonical_artist": "nogizaka46", "rank": 11, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-03-24", "canonical_artist": "nogizaka46", "rank": 14, "title": "\u5FC3\u306B\u3082\u306A\u3044\u3053\u3068 (\u8A00\u4E0D\u7531\u8877\u7684\u8BDD\u8BED)" }, { "published_at": "2023-03-27", "canonical_artist": "nogizaka46", "rank": 40, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-03-28", "canonical_artist": "nogizaka46", "rank": 46, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-03-29", "canonical_artist": "nogizaka46", "rank": 25, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-03-29", "canonical_artist": "nogizaka46", "rank": 40, "title": "\u5FC3\u306B\u3082\u306A\u3044\u3053\u3068 (\u8A00\u4E0D\u7531\u8877\u7684\u8BDD\u8BED)" }, { "published_at": "2023-03-30", "canonical_artist": "nogizaka46", "rank": 50, "title": "\u5FC3\u306B\u3082\u306A\u3044\u3053\u3068 (\u8A00\u4E0D\u7531\u8877\u7684\u8BDD\u8BED)" }, { "published_at": "2023-03-30", "canonical_artist": "nogizaka46", "rank": 51, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-03-31", "canonical_artist": "nogizaka46", "rank": 60, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-03", "canonical_artist": "nogizaka46", "rank": 77, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-04", "canonical_artist": "nogizaka46", "rank": 56, "title": "\u5FC3\u306B\u3082\u306A\u3044\u3053\u3068 (\u8A00\u4E0D\u7531\u8877\u7684\u8BDD\u8BED)" }, { "published_at": "2023-04-04", "canonical_artist": "nogizaka46", "rank": 64, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-05", "canonical_artist": "nogizaka46", "rank": 67, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-07", "canonical_artist": "nogizaka46", "rank": 61, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-10", "canonical_artist": "nogizaka46", "rank": 71, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-11", "canonical_artist": "nogizaka46", "rank": 63, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-12", "canonical_artist": "nogizaka46", "rank": 73, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-13", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-14", "canonical_artist": "nogizaka46", "rank": 83, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-17", "canonical_artist": "nogizaka46", "rank": 98, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-18", "canonical_artist": "nogizaka46", "rank": 80, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-19", "canonical_artist": "nogizaka46", "rank": 91, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-20", "canonical_artist": "nogizaka46", "rank": 97, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-04-24", "canonical_artist": "nogizaka46", "rank": 96, "title": "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B (\u4EBA\u4EEC\u7EC8\u5C06\u518D\u6B21\u8FFD\u9010\u68A6\u60F3)" }, { "published_at": "2023-08-02", "canonical_artist": "nogizaka46", "rank": 8, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-03", "canonical_artist": "nogizaka46", "rank": 3, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-04", "canonical_artist": "nogizaka46", "rank": 1, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-07", "canonical_artist": "nogizaka46", "rank": 5, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-08", "canonical_artist": "nogizaka46", "rank": 4, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-09", "canonical_artist": "nogizaka46", "rank": 7, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-10", "canonical_artist": "nogizaka46", "rank": 13, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-11", "canonical_artist": "nogizaka46", "rank": 23, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-14", "canonical_artist": "nogizaka46", "rank": 33, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-15", "canonical_artist": "nogizaka46", "rank": 37, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-16", "canonical_artist": "nogizaka46", "rank": 36, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-17", "canonical_artist": "nogizaka46", "rank": 40, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-18", "canonical_artist": "nogizaka46", "rank": 36, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-21", "canonical_artist": "nogizaka46", "rank": 62, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-22", "canonical_artist": "nogizaka46", "rank": 58, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-23", "canonical_artist": "nogizaka46", "rank": 58, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-24", "canonical_artist": "nogizaka46", "rank": 63, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-25", "canonical_artist": "nogizaka46", "rank": 56, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-28", "canonical_artist": "nogizaka46", "rank": 80, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-29", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-30", "canonical_artist": "nogizaka46", "rank": 73, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-08-31", "canonical_artist": "nogizaka46", "rank": 98, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-09-01", "canonical_artist": "nogizaka46", "rank": 98, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-09-05", "canonical_artist": "nogizaka46", "rank": 69, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-09-06", "canonical_artist": "nogizaka46", "rank": 83, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-09-07", "canonical_artist": "nogizaka46", "rank": 87, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-09-08", "canonical_artist": "nogizaka46", "rank": 98, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-09-11", "canonical_artist": "nogizaka46", "rank": 91, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-09-12", "canonical_artist": "nogizaka46", "rank": 87, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-09-13", "canonical_artist": "nogizaka46", "rank": 85, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-09-14", "canonical_artist": "nogizaka46", "rank": 92, "title": "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD (\u5355\u8EAB\u5929\u56FD)" }, { "published_at": "2023-10-13", "canonical_artist": "sakurazaka46", "rank": 15, "title": "\u627F\u8A8D\u6B32\u6C42" }, { "published_at": "2023-10-17", "canonical_artist": "sakurazaka46", "rank": 45, "title": "\u627F\u8A8D\u6B32\u6C42" }, { "published_at": "2023-10-31", "canonical_artist": "sakurazaka46", "rank": 89, "title": "\u627F\u8A8D\u6B32\u6C42" }, { "published_at": "2023-11-15", "canonical_artist": "sakurazaka46", "rank": 100, "title": "\u627F\u8A8D\u6B32\u6C42" }, { "published_at": "2023-11-16", "canonical_artist": "nogizaka46", "rank": 20, "title": "Monopoly" }]);

// src/kugou-japan-chart-legacy-2024.js
var KUGOU_JAPAN_CHART_LEGACY_2024 = Object.freeze([{ "published_at": "2024-03-19", "canonical_artist": "nogizaka46", "rank": 3, "title": "\u30C1\u30E3\u30F3\u30B9\u306F\u5E73\u7B49 (\u6A5F\u6703\u5E73\u7B49)" }, { "published_at": "2024-03-20", "canonical_artist": "nogizaka46", "rank": 2, "title": "\u30C1\u30E3\u30F3\u30B9\u306F\u5E73\u7B49 (\u6A5F\u6703\u5E73\u7B49)" }, { "published_at": "2024-03-21", "canonical_artist": "nogizaka46", "rank": 1, "title": "\u30C1\u30E3\u30F3\u30B9\u306F\u5E73\u7B49 (\u6A5F\u6703\u5E73\u7B49)" }, { "published_at": "2024-03-22", "canonical_artist": "nogizaka46", "rank": 15, "title": "\u30C1\u30E3\u30F3\u30B9\u306F\u5E73\u7B49 (\u6A5F\u6703\u5E73\u7B49)" }, { "published_at": "2024-03-25", "canonical_artist": "nogizaka46", "rank": 41, "title": "\u30C1\u30E3\u30F3\u30B9\u306F\u5E73\u7B49 (\u6A5F\u6703\u5E73\u7B49)" }, { "published_at": "2024-03-26", "canonical_artist": "nogizaka46", "rank": 24, "title": "\u30C1\u30E3\u30F3\u30B9\u306F\u5E73\u7B49 (\u6A5F\u6703\u5E73\u7B49)" }, { "published_at": "2024-03-27", "canonical_artist": "nogizaka46", "rank": 39, "title": "\u30C1\u30E3\u30F3\u30B9\u306F\u5E73\u7B49 (\u6A5F\u6703\u5E73\u7B49)" }, { "published_at": "2024-03-28", "canonical_artist": "nogizaka46", "rank": 45, "title": "\u30C1\u30E3\u30F3\u30B9\u306F\u5E73\u7B49 (\u6A5F\u6703\u5E73\u7B49)" }, { "published_at": "2024-03-29", "canonical_artist": "nogizaka46", "rank": 50, "title": "\u30C1\u30E3\u30F3\u30B9\u306F\u5E73\u7B49 (\u6A5F\u6703\u5E73\u7B49)" }, { "published_at": "2024-04-02", "canonical_artist": "nogizaka46", "rank": 63, "title": "\u30C1\u30E3\u30F3\u30B9\u306F\u5E73\u7B49 (\u6A5F\u6703\u5E73\u7B49)" }, { "published_at": "2024-07-29", "canonical_artist": "nogizaka46", "rank": 10, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-07-30", "canonical_artist": "nogizaka46", "rank": 6, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-07-31", "canonical_artist": "nogizaka46", "rank": 19, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-01", "canonical_artist": "nogizaka46", "rank": 27, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-02", "canonical_artist": "nogizaka46", "rank": 30, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-05", "canonical_artist": "nogizaka46", "rank": 31, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-06", "canonical_artist": "nogizaka46", "rank": 25, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-07", "canonical_artist": "nogizaka46", "rank": 34, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-08", "canonical_artist": "nogizaka46", "rank": 36, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-09", "canonical_artist": "nogizaka46", "rank": 38, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-12", "canonical_artist": "nogizaka46", "rank": 46, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-13", "canonical_artist": "nogizaka46", "rank": 40, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-14", "canonical_artist": "nogizaka46", "rank": 41, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-15", "canonical_artist": "nogizaka46", "rank": 38, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-16", "canonical_artist": "nogizaka46", "rank": 56, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-19", "canonical_artist": "nogizaka46", "rank": 51, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-20", "canonical_artist": "nogizaka46", "rank": 47, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-22", "canonical_artist": "nogizaka46", "rank": 58, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-23", "canonical_artist": "nogizaka46", "rank": 68, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-26", "canonical_artist": "nogizaka46", "rank": 48, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-27", "canonical_artist": "nogizaka46", "rank": 50, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-28", "canonical_artist": "nogizaka46", "rank": 60, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-29", "canonical_artist": "nogizaka46", "rank": 72, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-08-30", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-02", "canonical_artist": "nogizaka46", "rank": 75, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-03", "canonical_artist": "nogizaka46", "rank": 61, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-04", "canonical_artist": "nogizaka46", "rank": 65, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-05", "canonical_artist": "nogizaka46", "rank": 65, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-06", "canonical_artist": "nogizaka46", "rank": 61, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-09", "canonical_artist": "nogizaka46", "rank": 63, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-10", "canonical_artist": "nogizaka46", "rank": 69, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-11", "canonical_artist": "nogizaka46", "rank": 72, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-12", "canonical_artist": "nogizaka46", "rank": 71, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-13", "canonical_artist": "nogizaka46", "rank": 73, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-16", "canonical_artist": "nogizaka46", "rank": 71, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-17", "canonical_artist": "nogizaka46", "rank": 67, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-18", "canonical_artist": "nogizaka46", "rank": 63, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-19", "canonical_artist": "nogizaka46", "rank": 70, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-20", "canonical_artist": "nogizaka46", "rank": 67, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-23", "canonical_artist": "nogizaka46", "rank": 68, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-24", "canonical_artist": "nogizaka46", "rank": 76, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-25", "canonical_artist": "nogizaka46", "rank": 73, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-26", "canonical_artist": "nogizaka46", "rank": 68, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-27", "canonical_artist": "nogizaka46", "rank": 71, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-09-30", "canonical_artist": "nogizaka46", "rank": 79, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-01", "canonical_artist": "nogizaka46", "rank": 67, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-02", "canonical_artist": "nogizaka46", "rank": 80, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-03", "canonical_artist": "nogizaka46", "rank": 74, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-04", "canonical_artist": "nogizaka46", "rank": 80, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-07", "canonical_artist": "nogizaka46", "rank": 78, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-08", "canonical_artist": "nogizaka46", "rank": 67, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-09", "canonical_artist": "nogizaka46", "rank": 67, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-10", "canonical_artist": "nogizaka46", "rank": 71, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-11", "canonical_artist": "nogizaka46", "rank": 62, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-14", "canonical_artist": "nogizaka46", "rank": 81, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-15", "canonical_artist": "nogizaka46", "rank": 79, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-16", "canonical_artist": "nogizaka46", "rank": 82, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-17", "canonical_artist": "nogizaka46", "rank": 79, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-18", "canonical_artist": "nogizaka46", "rank": 86, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-21", "canonical_artist": "nogizaka46", "rank": 79, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-22", "canonical_artist": "nogizaka46", "rank": 86, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-23", "canonical_artist": "sakurazaka46", "rank": 24, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-10-23", "canonical_artist": "nogizaka46", "rank": 82, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-24", "canonical_artist": "sakurazaka46", "rank": 36, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-10-24", "canonical_artist": "nogizaka46", "rank": 84, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-25", "canonical_artist": "sakurazaka46", "rank": 39, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-10-25", "canonical_artist": "nogizaka46", "rank": 82, "title": "\u3042\u306E\u5149 (\u90A3\u5149\u8292)" }, { "published_at": "2024-10-28", "canonical_artist": "sakurazaka46", "rank": 44, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-10-29", "canonical_artist": "sakurazaka46", "rank": 56, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-10-30", "canonical_artist": "sakurazaka46", "rank": 49, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }]);

// src/kugou-japan-chart-legacy-covered-dates.js
var KUGOU_JAPAN_CHART_LEGACY_COVERED_DATES = Object.freeze(["2017-11-22", "2017-11-23", "2017-11-24", "2017-11-27", "2017-11-28", "2017-11-29", "2017-11-30", "2017-12-01", "2017-12-04", "2017-12-05", "2017-12-06", "2017-12-07", "2017-12-08", "2017-12-11", "2017-12-12", "2017-12-13", "2017-12-14", "2017-12-15", "2017-12-18", "2017-12-19", "2017-12-20", "2017-12-21", "2017-12-22", "2017-12-25", "2017-12-26", "2017-12-27", "2017-12-28", "2017-12-29", "2018-01-01", "2018-01-02", "2018-01-03", "2018-01-04", "2018-01-05", "2018-01-08", "2018-01-09", "2018-01-10", "2018-01-11", "2018-01-12", "2018-01-15", "2018-01-16", "2018-01-17", "2018-01-18", "2018-01-19", "2018-01-22", "2018-01-23", "2018-01-24", "2018-01-25", "2018-01-26", "2018-01-29", "2018-01-30", "2018-01-31", "2018-02-01", "2018-02-02", "2018-02-05", "2018-02-06", "2018-02-07", "2018-02-08", "2018-02-09", "2018-02-12", "2018-02-13", "2018-02-14", "2018-02-15", "2018-02-16", "2018-02-19", "2018-02-20", "2018-02-21", "2018-02-22", "2018-02-23", "2018-02-26", "2018-02-27", "2018-03-01", "2018-03-02", "2018-03-05", "2018-03-06", "2018-03-07", "2018-03-08", "2018-03-09", "2018-03-12", "2018-03-13", "2018-03-14", "2018-03-15", "2018-03-16", "2018-03-19", "2018-03-20", "2018-03-21", "2018-03-22", "2018-03-23", "2018-03-26", "2018-03-27", "2018-03-28", "2018-03-29", "2018-03-30", "2018-04-02", "2018-04-03", "2018-04-04", "2018-04-05", "2018-04-06", "2018-04-09", "2018-04-10", "2018-04-11", "2018-04-12", "2018-04-13", "2018-04-16", "2018-04-17", "2018-04-18", "2018-04-19", "2018-04-20", "2018-04-23", "2018-04-24", "2018-04-25", "2018-04-26", "2018-04-27", "2018-04-30", "2018-05-01", "2018-05-02", "2018-05-03", "2018-05-04", "2018-05-07", "2018-05-08", "2018-05-09", "2018-05-10", "2018-05-11", "2018-05-14", "2018-05-15", "2018-05-16", "2018-05-17", "2018-05-18", "2018-05-21", "2018-05-22", "2018-05-23", "2018-05-24", "2018-05-25", "2018-05-28", "2018-05-29", "2018-05-30", "2018-05-31", "2018-06-01", "2018-06-04", "2018-06-05", "2018-06-06", "2018-06-07", "2018-06-08", "2018-06-11", "2018-06-12", "2018-06-13", "2018-06-14", "2018-06-15", "2018-06-18", "2018-06-19", "2018-06-20", "2018-06-21", "2018-06-22", "2018-06-25", "2018-06-26", "2018-06-27", "2018-06-28", "2018-06-29", "2018-07-02", "2018-07-03", "2018-07-04", "2018-07-05", "2018-07-06", "2018-07-09", "2018-07-10", "2018-07-11", "2018-07-12", "2018-07-13", "2018-07-16", "2018-07-17", "2018-07-18", "2018-07-19", "2018-07-20", "2018-07-23", "2018-07-24", "2018-07-25", "2018-07-26", "2018-07-27", "2018-07-30", "2018-07-31", "2018-08-01", "2018-08-02", "2018-08-03", "2018-08-06", "2018-08-07", "2018-08-08", "2018-08-09", "2018-08-10", "2018-08-13", "2018-08-14", "2018-08-15", "2018-08-16", "2018-08-17", "2018-08-20", "2018-08-21", "2018-08-22", "2018-08-23", "2018-08-24", "2018-08-27", "2018-08-28", "2018-08-30", "2018-08-31", "2018-09-03", "2018-09-04", "2018-09-05", "2018-09-06", "2018-09-07", "2018-09-10", "2018-09-11", "2018-09-12", "2018-09-13", "2018-09-14", "2018-09-17", "2018-09-18", "2018-09-19", "2018-09-20", "2018-09-21", "2018-09-24", "2018-09-25", "2018-09-26", "2018-09-27", "2018-09-28", "2018-10-01", "2018-10-02", "2018-10-03", "2018-10-04", "2018-10-05", "2018-10-08", "2018-10-09", "2018-10-10", "2018-10-11", "2018-10-12", "2018-10-15", "2018-10-16", "2018-10-17", "2018-10-18", "2018-10-19", "2018-10-22", "2018-10-23", "2018-10-24", "2018-10-25", "2018-10-26", "2018-10-29", "2018-10-30", "2018-10-31", "2018-11-01", "2018-11-02", "2018-11-05", "2018-11-06", "2018-11-07", "2018-11-08", "2018-11-09", "2018-11-12", "2018-11-13", "2018-11-14", "2018-11-15", "2018-11-16", "2018-11-19", "2018-11-20", "2018-11-21", "2018-11-22", "2018-11-23", "2018-11-26", "2018-11-27", "2018-11-28", "2018-11-29", "2018-11-30", "2018-12-03", "2018-12-04", "2018-12-05", "2018-12-06", "2018-12-07", "2018-12-10", "2018-12-11", "2018-12-12", "2018-12-13", "2018-12-14", "2018-12-17", "2018-12-18", "2018-12-19", "2018-12-20", "2018-12-21", "2018-12-24", "2018-12-25", "2018-12-26", "2018-12-27", "2018-12-28", "2018-12-31", "2019-01-01", "2019-01-02", "2019-01-03", "2019-01-04", "2019-01-07", "2019-01-08", "2019-01-09", "2019-01-10", "2019-01-11", "2019-01-14", "2019-01-15", "2019-01-16", "2019-01-17", "2019-01-18", "2019-01-21", "2019-01-22", "2019-01-23", "2019-01-24", "2019-01-25", "2019-01-28", "2019-01-29", "2019-01-30", "2019-01-31", "2019-02-01", "2019-02-04", "2019-02-05", "2019-02-06", "2019-02-07", "2019-02-08", "2019-02-11", "2019-02-12", "2019-02-13", "2019-02-14", "2019-02-15", "2019-02-18", "2019-02-19", "2019-02-20", "2019-02-21", "2019-02-22", "2019-02-25", "2019-02-26", "2019-02-27", "2019-02-28", "2019-03-01", "2019-03-04", "2019-03-05", "2019-03-06", "2019-03-07", "2019-03-08", "2019-03-11", "2019-03-12", "2019-03-13", "2019-03-14", "2019-03-15", "2019-03-18", "2019-03-19", "2019-03-20", "2019-03-21", "2019-03-22", "2019-03-25", "2019-03-26", "2019-03-27", "2019-03-28", "2019-03-29", "2019-04-01", "2019-04-02", "2019-04-03", "2019-04-04", "2019-04-05", "2019-04-08", "2019-04-09", "2019-04-10", "2019-04-11", "2019-04-12", "2019-04-15", "2019-04-16", "2019-04-17", "2019-04-18", "2019-04-19", "2019-04-22", "2019-04-23", "2019-04-24", "2019-04-25", "2019-04-26", "2019-04-29", "2019-04-30", "2019-05-01", "2019-05-02", "2019-05-03", "2019-05-06", "2019-05-07", "2019-05-08", "2019-05-09", "2019-05-10", "2019-05-13", "2019-05-14", "2019-05-15", "2019-05-16", "2019-05-17", "2019-05-20", "2019-05-21", "2019-05-22", "2019-05-23", "2019-05-24", "2019-05-27", "2019-05-28", "2019-05-29", "2019-05-30", "2019-05-31", "2019-06-03", "2019-06-04", "2019-06-05", "2019-06-06", "2019-06-07", "2019-06-10", "2019-06-11", "2019-06-12", "2019-06-13", "2019-06-14", "2019-06-17", "2019-06-18", "2019-06-19", "2019-06-20", "2019-06-21", "2019-06-24", "2019-06-25", "2019-06-26", "2019-06-27", "2019-06-28", "2019-07-01", "2019-07-02", "2019-07-03", "2019-07-04", "2019-07-05", "2019-07-08", "2019-07-09", "2019-07-10", "2019-07-11", "2019-07-12", "2019-07-15", "2019-07-16", "2019-07-17", "2019-07-18", "2019-07-19", "2019-07-22", "2019-07-23", "2019-07-24", "2019-07-25", "2019-07-26", "2019-07-29", "2019-07-30", "2019-07-31", "2019-08-01", "2019-08-02", "2019-08-05", "2019-08-06", "2019-08-07", "2019-08-08", "2019-08-09", "2019-08-12", "2019-08-13", "2019-08-14", "2019-08-15", "2019-08-16", "2019-08-19", "2019-08-20", "2019-08-21", "2019-08-22", "2019-08-23", "2019-08-26", "2019-08-27", "2019-08-28", "2019-08-29", "2019-08-30", "2019-09-02", "2019-09-03", "2019-09-04", "2019-09-05", "2019-09-06", "2019-09-09", "2019-09-10", "2019-09-11", "2019-09-12", "2019-09-13", "2019-09-16", "2019-09-17", "2019-09-18", "2019-09-19", "2019-09-20", "2019-09-23", "2019-09-24", "2019-09-25", "2019-09-26", "2019-09-27", "2019-09-30", "2019-10-01", "2019-10-02", "2019-10-03", "2019-10-04", "2019-10-07", "2019-10-08", "2019-10-09", "2019-10-10", "2019-10-11", "2019-10-14", "2019-10-15", "2019-10-16", "2019-10-17", "2019-10-18", "2019-10-21", "2019-10-22", "2019-10-23", "2019-10-24", "2019-10-25", "2019-10-28", "2019-10-29", "2019-10-30", "2019-10-31", "2019-11-01", "2019-11-04", "2019-11-05", "2019-11-06", "2019-11-07", "2019-11-08", "2019-11-11", "2019-11-12", "2019-11-13", "2019-11-14", "2019-11-15", "2019-11-18", "2019-11-19", "2019-11-20", "2019-11-21", "2019-11-22", "2019-11-25", "2019-11-26", "2019-11-27", "2019-11-28", "2019-11-29", "2019-12-02", "2019-12-03", "2019-12-04", "2019-12-05", "2019-12-06", "2019-12-09", "2019-12-10", "2019-12-11", "2019-12-12", "2019-12-13", "2019-12-16", "2019-12-17", "2019-12-18", "2019-12-19", "2019-12-20", "2019-12-23", "2019-12-24", "2019-12-25", "2019-12-26", "2019-12-27", "2019-12-30", "2019-12-31", "2020-01-01", "2020-01-02", "2020-01-03", "2020-01-06", "2020-01-07", "2020-01-08", "2020-01-09", "2020-01-10", "2020-01-13", "2020-01-14", "2020-01-15", "2020-01-16", "2020-01-17", "2020-01-20", "2020-01-21", "2020-01-22", "2020-01-23", "2020-01-24", "2020-01-27", "2020-01-28", "2020-01-29", "2020-01-30", "2020-01-31", "2020-02-03", "2020-02-04", "2020-02-05", "2020-02-06", "2020-02-07", "2020-02-10", "2020-02-11", "2020-02-12", "2020-02-13", "2020-02-14", "2020-02-17", "2020-02-18", "2020-02-19", "2020-02-20", "2020-02-21", "2020-02-24", "2020-02-25", "2020-02-26", "2020-02-27", "2020-02-28", "2020-03-02", "2020-03-03", "2020-03-04", "2020-03-05", "2020-03-06", "2020-03-09", "2020-03-10", "2020-03-11", "2020-03-12", "2020-03-13", "2020-03-16", "2020-03-17", "2020-03-18", "2020-03-19", "2020-03-20", "2020-03-23", "2020-03-24", "2020-03-25", "2020-03-26", "2020-03-27", "2020-03-30", "2020-03-31", "2020-04-01", "2020-04-02", "2020-04-03", "2020-04-06", "2020-04-07", "2020-04-08", "2020-04-09", "2020-04-10", "2020-04-13", "2020-04-14", "2020-04-15", "2020-04-16", "2020-04-17", "2020-04-20", "2020-04-21", "2020-04-22", "2020-04-23", "2020-04-24", "2020-04-27", "2020-04-28", "2020-04-29", "2020-04-30", "2020-05-01", "2020-05-04", "2020-05-05", "2020-05-06", "2020-05-07", "2020-05-08", "2020-05-11", "2020-05-12", "2020-05-13", "2020-05-14", "2020-05-15", "2020-05-18", "2020-05-19", "2020-05-20", "2020-05-21", "2020-05-22", "2020-05-25", "2020-05-26", "2020-05-27", "2020-05-28", "2020-05-29", "2020-06-01", "2020-06-02", "2020-06-03", "2020-06-04", "2020-06-05", "2020-06-08", "2020-06-09", "2020-06-10", "2020-06-11", "2020-06-12", "2020-06-15", "2020-06-16", "2020-06-17", "2020-06-18", "2020-06-19", "2020-06-22", "2020-06-23", "2020-06-24", "2020-06-25", "2020-06-26", "2020-06-29", "2020-06-30", "2020-07-01", "2020-07-02", "2020-07-03", "2020-07-06", "2020-07-07", "2020-07-08", "2020-07-09", "2020-07-10", "2020-07-13", "2020-07-14", "2020-07-15", "2020-07-16", "2020-07-17", "2020-07-20", "2020-07-21", "2020-07-22", "2020-07-23", "2020-07-24", "2020-07-27", "2020-07-28", "2020-07-29", "2020-07-30", "2020-07-31", "2020-08-03", "2020-08-04", "2020-08-05", "2020-08-06", "2020-08-07", "2020-08-10", "2020-08-11", "2020-08-12", "2020-08-13", "2020-08-14", "2020-08-17", "2020-08-18", "2020-08-19", "2020-08-20", "2020-08-21", "2020-08-24", "2020-08-25", "2020-08-26", "2020-08-27", "2020-08-28", "2020-08-31", "2020-09-01", "2020-09-02", "2020-09-03", "2020-09-04", "2020-09-07", "2020-09-08", "2020-09-09", "2020-09-10", "2020-09-11", "2020-09-14", "2020-09-15", "2020-09-16", "2020-09-17", "2020-09-18", "2020-09-21", "2020-09-22", "2020-09-23", "2020-09-24", "2020-09-25", "2020-09-28", "2020-09-29", "2020-09-30", "2020-10-01", "2020-10-02", "2020-10-05", "2020-10-06", "2020-10-07", "2020-10-08", "2020-10-09", "2020-10-12", "2020-10-13", "2020-10-14", "2020-10-15", "2020-10-16", "2020-10-19", "2020-10-20", "2020-10-21", "2020-10-22", "2020-10-23", "2020-10-26", "2020-10-27", "2020-10-28", "2020-10-29", "2020-10-30", "2020-11-02", "2020-11-03", "2020-11-04", "2020-11-05", "2020-11-06", "2020-11-09", "2020-11-10", "2020-11-11", "2020-11-12", "2020-11-13", "2020-11-16", "2020-11-17", "2020-11-18", "2020-11-19", "2020-11-20", "2020-11-23", "2020-11-24", "2020-11-25", "2020-11-26", "2020-11-27", "2020-11-30", "2020-12-01", "2020-12-02", "2020-12-03", "2020-12-04", "2020-12-07", "2020-12-08", "2020-12-09", "2020-12-10", "2020-12-11", "2020-12-14", "2020-12-15", "2020-12-16", "2020-12-17", "2020-12-18", "2020-12-21", "2020-12-22", "2020-12-23", "2020-12-24", "2020-12-25", "2020-12-28", "2020-12-29", "2020-12-30", "2020-12-31", "2021-01-01", "2021-01-04", "2021-01-05", "2021-01-06", "2021-01-07", "2021-01-08", "2021-01-11", "2021-01-12", "2021-01-13", "2021-01-14", "2021-01-15", "2021-01-18", "2021-01-19", "2021-01-20", "2021-01-21", "2021-01-22", "2021-01-25", "2021-01-26", "2021-01-27", "2021-01-28", "2021-01-29", "2021-02-01", "2021-02-02", "2021-02-03", "2021-02-04", "2021-02-05", "2021-02-08", "2021-02-09", "2021-02-10", "2021-02-11", "2021-02-12", "2021-02-15", "2021-02-16", "2021-02-17", "2021-02-18", "2021-02-19", "2021-02-22", "2021-02-23", "2021-02-24", "2021-02-25", "2021-02-26", "2021-03-01", "2021-03-02", "2021-03-03", "2021-03-04", "2021-03-05", "2021-03-08", "2021-03-09", "2021-03-10", "2021-03-11", "2021-03-12", "2021-03-15", "2021-03-16", "2021-03-17", "2021-03-18", "2021-03-19", "2021-03-22", "2021-03-23", "2021-03-24", "2021-03-25", "2021-03-26", "2021-03-29", "2021-03-30", "2021-03-31", "2021-04-01", "2021-04-02", "2021-04-05", "2021-04-06", "2021-04-07", "2021-04-08", "2021-04-09", "2021-04-12", "2021-04-13", "2021-04-14", "2021-04-15", "2021-04-16", "2021-04-19", "2021-04-20", "2021-04-21", "2021-04-22", "2021-04-23", "2021-04-26", "2021-04-27", "2021-04-28", "2021-04-29", "2021-04-30", "2021-05-03", "2021-05-04", "2021-05-05", "2021-05-06", "2021-05-07", "2021-05-10", "2021-05-11", "2021-05-12", "2021-05-13", "2021-05-14", "2021-05-17", "2021-05-18", "2021-05-19", "2021-05-20", "2021-05-21", "2021-05-24", "2021-05-25", "2021-05-26", "2021-05-27", "2021-05-28", "2021-05-31", "2021-06-01", "2021-06-02", "2021-06-03", "2021-06-04", "2021-06-07", "2021-06-08", "2021-06-09", "2021-06-10", "2021-06-11", "2021-06-14", "2021-06-15", "2021-06-16", "2021-06-17", "2021-06-18", "2021-06-21", "2021-06-22", "2021-06-23", "2021-06-24", "2021-06-25", "2021-06-28", "2021-06-29", "2021-06-30", "2021-07-01", "2021-07-02", "2021-07-05", "2021-07-06", "2021-07-07", "2021-07-08", "2021-07-09", "2021-07-12", "2021-07-13", "2021-07-14", "2021-07-15", "2021-07-16", "2021-07-19", "2021-07-20", "2021-07-21", "2021-07-22", "2021-07-23", "2021-07-26", "2021-07-27", "2021-07-28", "2021-07-29", "2021-07-30", "2021-08-02", "2021-08-03", "2021-08-04", "2021-08-05", "2021-08-06", "2021-08-09", "2021-08-10", "2021-08-11", "2021-08-12", "2021-08-13", "2021-08-16", "2021-08-17", "2021-08-18", "2021-08-19", "2021-08-20", "2021-08-23", "2021-08-24", "2021-08-25", "2021-08-26", "2021-08-27", "2021-08-30", "2021-08-31", "2021-09-01", "2021-09-02", "2021-09-03", "2021-09-06", "2021-09-07", "2021-09-08", "2021-09-09", "2021-09-10", "2021-09-13", "2021-09-14", "2021-09-15", "2021-09-16", "2021-09-17", "2021-09-20", "2021-09-21", "2021-09-22", "2021-09-23", "2021-09-24", "2021-09-27", "2021-09-28", "2021-09-29", "2021-09-30", "2021-10-01", "2021-10-04", "2021-10-05", "2021-10-06", "2021-10-07", "2021-10-08", "2021-10-11", "2021-10-12", "2021-10-13", "2021-10-14", "2021-10-15", "2021-10-18", "2021-10-19", "2021-10-20", "2021-10-21", "2021-10-22", "2021-10-25", "2021-10-26", "2021-10-27", "2021-10-28", "2021-10-29", "2021-11-01", "2021-11-02", "2021-11-03", "2021-11-04", "2021-11-05", "2021-11-08", "2021-11-09", "2021-11-10", "2021-11-11", "2021-11-12", "2021-11-15", "2021-11-16", "2021-11-17", "2021-11-18", "2021-11-19", "2021-11-22", "2021-11-23", "2021-11-24", "2021-11-25", "2021-11-26", "2021-11-29", "2021-11-30", "2021-12-01", "2021-12-02", "2021-12-03", "2021-12-06", "2021-12-07", "2021-12-08", "2021-12-09", "2021-12-10", "2021-12-13", "2021-12-14", "2021-12-15", "2021-12-16", "2021-12-17", "2021-12-20", "2021-12-21", "2021-12-22", "2021-12-23", "2021-12-24", "2021-12-27", "2021-12-28", "2021-12-29", "2021-12-30", "2021-12-31", "2022-01-03", "2022-01-04", "2022-01-05", "2022-01-06", "2022-01-07", "2022-01-10", "2022-01-11", "2022-01-12", "2022-01-13", "2022-01-14", "2022-01-17", "2022-01-18", "2022-01-19", "2022-01-20", "2022-01-21", "2022-01-24", "2022-01-25", "2022-01-26", "2022-01-27", "2022-01-28", "2022-01-31", "2022-02-01", "2022-02-02", "2022-02-03", "2022-02-04", "2022-02-07", "2022-02-08", "2022-02-09", "2022-02-10", "2022-02-11", "2022-02-14", "2022-02-15", "2022-02-16", "2022-02-17", "2022-02-18", "2022-02-21", "2022-02-22", "2022-02-23", "2022-02-24", "2022-02-25", "2022-02-28", "2022-03-01", "2022-03-02", "2022-03-03", "2022-03-04", "2022-03-07", "2022-03-08", "2022-03-09", "2022-03-10", "2022-03-11", "2022-03-14", "2022-03-15", "2022-03-16", "2022-03-17", "2022-03-18", "2022-03-21", "2022-03-22", "2022-03-23", "2022-03-24", "2022-03-25", "2022-03-28", "2022-03-29", "2022-03-30", "2022-03-31", "2022-04-01", "2022-04-04", "2022-04-05", "2022-04-06", "2022-04-07", "2022-04-08", "2022-04-11", "2022-04-12", "2022-04-13", "2022-04-14", "2022-04-15", "2022-04-18", "2022-04-19", "2022-04-20", "2022-04-21", "2022-04-22", "2022-04-25", "2022-04-26", "2022-04-27", "2022-04-28", "2022-04-29", "2022-05-02", "2022-05-03", "2022-05-04", "2022-05-05", "2022-05-06", "2022-05-09", "2022-05-10", "2022-05-11", "2022-05-12", "2022-05-13", "2022-05-16", "2022-05-17", "2022-05-18", "2022-05-19", "2022-05-20", "2022-05-23", "2022-05-24", "2022-05-25", "2022-05-26", "2022-05-27", "2022-05-30", "2022-05-31", "2022-06-01", "2022-06-02", "2022-06-03", "2022-06-06", "2022-06-07", "2022-06-08", "2022-06-09", "2022-06-10", "2022-06-13", "2022-06-14", "2022-06-15", "2022-06-16", "2022-06-17", "2022-06-20", "2022-06-21", "2022-06-22", "2022-06-23", "2022-06-24", "2022-06-27", "2022-06-28", "2022-06-29", "2022-06-30", "2022-07-01", "2022-07-04", "2022-07-05", "2022-07-06", "2022-07-07", "2022-07-08", "2022-07-11", "2022-07-12", "2022-07-13", "2022-07-14", "2022-07-15", "2022-07-18", "2022-07-19", "2022-07-20", "2022-07-21", "2022-07-22", "2022-07-25", "2022-07-26", "2022-07-27", "2022-07-28", "2022-07-29", "2022-08-01", "2022-08-02", "2022-08-03", "2022-08-04", "2022-08-05", "2022-08-08", "2022-08-09", "2022-08-10", "2022-08-11", "2022-08-12", "2022-08-15", "2022-08-16", "2022-08-17", "2022-08-18", "2022-08-19", "2022-08-22", "2022-08-23", "2022-08-24", "2022-08-25", "2022-08-26", "2022-08-29", "2022-08-30", "2022-08-31", "2022-09-01", "2022-09-02", "2022-09-05", "2022-09-06", "2022-09-07", "2022-09-08", "2022-09-09", "2022-09-12", "2022-09-13", "2022-09-14", "2022-09-15", "2022-09-16", "2022-09-19", "2022-09-20", "2022-09-21", "2022-09-22", "2022-09-23", "2022-09-26", "2022-09-27", "2022-09-28", "2022-09-29", "2022-09-30", "2022-10-03", "2022-10-04", "2022-10-05", "2022-10-06", "2022-10-07", "2022-10-10", "2022-10-11", "2022-10-12", "2022-10-13", "2022-10-14", "2022-10-17", "2022-10-18", "2022-10-19", "2022-10-20", "2022-10-21", "2022-10-24", "2022-10-25", "2022-10-26", "2022-10-27", "2022-10-28", "2022-10-31", "2022-11-01", "2022-11-02", "2022-11-03", "2022-11-04", "2022-11-07", "2022-11-08", "2022-11-09", "2022-11-10", "2022-11-11", "2022-11-14", "2022-11-15", "2022-11-16", "2022-11-17", "2022-11-18", "2022-11-21", "2022-11-22", "2022-11-23", "2022-11-24", "2022-11-25", "2022-11-28", "2022-11-29", "2022-11-30", "2022-12-01", "2022-12-02", "2022-12-05", "2022-12-06", "2022-12-07", "2022-12-08", "2022-12-09", "2022-12-12", "2022-12-13", "2022-12-14", "2022-12-15", "2022-12-16", "2022-12-19", "2022-12-20", "2022-12-21", "2022-12-22", "2022-12-23", "2022-12-26", "2022-12-27", "2022-12-28", "2022-12-29", "2022-12-30", "2023-01-02", "2023-01-03", "2023-01-04", "2023-01-05", "2023-01-06", "2023-01-09", "2023-01-10", "2023-01-11", "2023-01-12", "2023-01-13", "2023-01-16", "2023-01-17", "2023-01-18", "2023-01-19", "2023-01-20", "2023-01-23", "2023-01-24", "2023-01-25", "2023-01-26", "2023-01-27", "2023-01-30", "2023-01-31", "2023-02-01", "2023-02-02", "2023-02-03", "2023-02-06", "2023-02-07", "2023-02-08", "2023-02-09", "2023-02-10", "2023-02-13", "2023-02-14", "2023-02-15", "2023-02-16", "2023-02-17", "2023-02-20", "2023-02-21", "2023-02-22", "2023-02-23", "2023-02-24", "2023-02-27", "2023-02-28", "2023-03-01", "2023-03-02", "2023-03-03", "2023-03-06", "2023-03-07", "2023-03-08", "2023-03-09", "2023-03-10", "2023-03-13", "2023-03-14", "2023-03-15", "2023-03-16", "2023-03-17", "2023-03-20", "2023-03-21", "2023-03-22", "2023-03-23", "2023-03-24", "2023-03-27", "2023-03-28", "2023-03-29", "2023-03-30", "2023-03-31", "2023-04-03", "2023-04-04", "2023-04-05", "2023-04-06", "2023-04-07", "2023-04-10", "2023-04-11", "2023-04-12", "2023-04-13", "2023-04-14", "2023-04-17", "2023-04-18", "2023-04-19", "2023-04-20", "2023-04-21", "2023-04-24", "2023-04-25", "2023-04-26", "2023-04-27", "2023-04-28", "2023-05-01", "2023-05-02", "2023-05-03", "2023-05-04", "2023-05-05", "2023-05-08", "2023-05-09", "2023-05-10", "2023-05-11", "2023-05-12", "2023-05-15", "2023-05-16", "2023-05-17", "2023-05-18", "2023-05-19", "2023-05-22", "2023-05-23", "2023-05-24", "2023-05-25", "2023-05-26", "2023-05-29", "2023-05-30", "2023-05-31", "2023-06-01", "2023-06-02", "2023-06-05", "2023-06-06", "2023-06-07", "2023-06-08", "2023-06-09", "2023-06-12", "2023-06-13", "2023-06-14", "2023-06-15", "2023-06-16", "2023-06-19", "2023-06-20", "2023-06-21", "2023-06-22", "2023-06-23", "2023-06-26", "2023-06-27", "2023-06-28", "2023-06-29", "2023-06-30", "2023-07-03", "2023-07-04", "2023-07-05", "2023-07-06", "2023-07-07", "2023-07-10", "2023-07-11", "2023-07-12", "2023-07-13", "2023-07-14", "2023-07-17", "2023-07-18", "2023-07-19", "2023-07-20", "2023-07-21", "2023-07-24", "2023-07-25", "2023-07-26", "2023-07-27", "2023-07-28", "2023-07-31", "2023-08-01", "2023-08-02", "2023-08-03", "2023-08-04", "2023-08-07", "2023-08-08", "2023-08-09", "2023-08-10", "2023-08-11", "2023-08-14", "2023-08-15", "2023-08-16", "2023-08-17", "2023-08-18", "2023-08-21", "2023-08-22", "2023-08-23", "2023-08-24", "2023-08-25", "2023-08-28", "2023-08-29", "2023-08-30", "2023-08-31", "2023-09-01", "2023-09-04", "2023-09-05", "2023-09-06", "2023-09-07", "2023-09-08", "2023-09-11", "2023-09-12", "2023-09-13", "2023-09-14", "2023-09-15", "2023-09-18", "2023-09-19", "2023-09-20", "2023-09-21", "2023-09-22", "2023-09-25", "2023-09-26", "2023-09-27", "2023-09-28", "2023-09-29", "2023-10-02", "2023-10-03", "2023-10-04", "2023-10-05", "2023-10-06", "2023-10-09", "2023-10-10", "2023-10-11", "2023-10-12", "2023-10-13", "2023-10-16", "2023-10-17", "2023-10-18", "2023-10-19", "2023-10-20", "2023-10-23", "2023-10-24", "2023-10-25", "2023-10-26", "2023-10-27", "2023-10-30", "2023-10-31", "2023-11-01", "2023-11-02", "2023-11-03", "2023-11-06", "2023-11-07", "2023-11-08", "2023-11-09", "2023-11-10", "2023-11-13", "2023-11-14", "2023-11-15", "2023-11-16", "2023-11-17", "2023-11-20", "2023-11-21", "2023-11-22", "2023-11-23", "2023-11-24", "2023-11-27", "2023-11-28", "2023-11-29", "2023-11-30", "2023-12-01", "2023-12-04", "2023-12-05", "2023-12-06", "2023-12-07", "2023-12-08", "2023-12-11", "2023-12-12", "2023-12-13", "2023-12-14", "2023-12-15", "2023-12-18", "2023-12-19", "2023-12-20", "2023-12-21", "2023-12-22", "2023-12-25", "2023-12-26", "2023-12-27", "2023-12-28", "2023-12-29", "2024-01-01", "2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05", "2024-01-08", "2024-01-09", "2024-01-10", "2024-01-11", "2024-01-12", "2024-01-15", "2024-01-16", "2024-01-17", "2024-01-18", "2024-01-19", "2024-01-22", "2024-01-23", "2024-01-24", "2024-01-25", "2024-01-26", "2024-01-29", "2024-01-30", "2024-01-31", "2024-02-01", "2024-02-02", "2024-02-05", "2024-02-06", "2024-02-07", "2024-02-08", "2024-02-09", "2024-02-12", "2024-02-13", "2024-02-14", "2024-02-15", "2024-02-16", "2024-02-19", "2024-02-20", "2024-02-21", "2024-02-22", "2024-02-23", "2024-02-26", "2024-02-27", "2024-02-28", "2024-02-29", "2024-03-01", "2024-03-04", "2024-03-05", "2024-03-06", "2024-03-07", "2024-03-08", "2024-03-11", "2024-03-12", "2024-03-13", "2024-03-14", "2024-03-15", "2024-03-18", "2024-03-19", "2024-03-20", "2024-03-21", "2024-03-22", "2024-03-25", "2024-03-26", "2024-03-27", "2024-03-28", "2024-03-29", "2024-04-01", "2024-04-02", "2024-04-03", "2024-04-04", "2024-04-05", "2024-04-08", "2024-04-09", "2024-04-10", "2024-04-11", "2024-04-12", "2024-04-15", "2024-04-16", "2024-04-17", "2024-04-18", "2024-04-19", "2024-04-22", "2024-04-23", "2024-04-24", "2024-04-25", "2024-04-26", "2024-04-29", "2024-04-30", "2024-05-01", "2024-05-02", "2024-05-03", "2024-05-06", "2024-05-07", "2024-05-08", "2024-05-09", "2024-05-10", "2024-05-13", "2024-05-14", "2024-05-15", "2024-05-16", "2024-05-17", "2024-05-20", "2024-05-21", "2024-05-22", "2024-05-23", "2024-05-24", "2024-05-27", "2024-05-28", "2024-05-29", "2024-05-30", "2024-05-31", "2024-06-03", "2024-06-04", "2024-06-05", "2024-06-06", "2024-06-07", "2024-06-10", "2024-06-11", "2024-06-12", "2024-06-13", "2024-06-14", "2024-06-17", "2024-06-18", "2024-06-19", "2024-06-20", "2024-06-21", "2024-06-24", "2024-06-25", "2024-06-26", "2024-06-27", "2024-06-28", "2024-07-01", "2024-07-02", "2024-07-03", "2024-07-04", "2024-07-05", "2024-07-08", "2024-07-09", "2024-07-10", "2024-07-11", "2024-07-12", "2024-07-15", "2024-07-16", "2024-07-17", "2024-07-18", "2024-07-19", "2024-07-22", "2024-07-23", "2024-07-24", "2024-07-25", "2024-07-26", "2024-07-29", "2024-07-30", "2024-07-31", "2024-08-01", "2024-08-02", "2024-08-05", "2024-08-06", "2024-08-07", "2024-08-08", "2024-08-09", "2024-08-12", "2024-08-13", "2024-08-14", "2024-08-15", "2024-08-16", "2024-08-19", "2024-08-20", "2024-08-21", "2024-08-22", "2024-08-23", "2024-08-26", "2024-08-27", "2024-08-28", "2024-08-29", "2024-08-30", "2024-09-02", "2024-09-03", "2024-09-04", "2024-09-05", "2024-09-06", "2024-09-09", "2024-09-10", "2024-09-11", "2024-09-12", "2024-09-13", "2024-09-16", "2024-09-17", "2024-09-18", "2024-09-19", "2024-09-20", "2024-09-23", "2024-09-24", "2024-09-25", "2024-09-26", "2024-09-27", "2024-09-30", "2024-10-01", "2024-10-02", "2024-10-03", "2024-10-04", "2024-10-07", "2024-10-08", "2024-10-09", "2024-10-10", "2024-10-11", "2024-10-14", "2024-10-15", "2024-10-16", "2024-10-17", "2024-10-18", "2024-10-21", "2024-10-22", "2024-10-23", "2024-10-24", "2024-10-25", "2024-10-28", "2024-10-29", "2024-10-30"]);

// src/kugou-japan-chart-2024.js
var KUGOU_JAPAN_CHART_2024 = Object.freeze([{ "published_at": "2024-10-31 10:10:01", "issue": 219, "canonical_artist": "sakurazaka46", "rank": 68, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-01 10:10:01", "issue": 220, "canonical_artist": "sakurazaka46", "rank": 65, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-04 10:10:01", "issue": 221, "canonical_artist": "sakurazaka46", "rank": 78, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-05 10:10:07", "issue": 222, "canonical_artist": "sakurazaka46", "rank": 71, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-06 10:10:01", "issue": 223, "canonical_artist": "sakurazaka46", "rank": 81, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-07 10:10:03", "issue": 224, "canonical_artist": "sakurazaka46", "rank": 54, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-08 10:10:00", "issue": 225, "canonical_artist": "sakurazaka46", "rank": 86, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-11 10:10:00", "issue": 226, "canonical_artist": "nogizaka46", "rank": 7, "title": "\u6B69\u9053\u6A4B" }, { "published_at": "2024-11-11 10:10:00", "issue": 226, "canonical_artist": "sakurazaka46", "rank": 55, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-12 10:10:01", "issue": 227, "canonical_artist": "nogizaka46", "rank": 5, "title": "\u6B69\u9053\u6A4B" }, { "published_at": "2024-11-12 10:10:01", "issue": 227, "canonical_artist": "sakurazaka46", "rank": 62, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-13 10:10:11", "issue": 228, "canonical_artist": "nogizaka46", "rank": 4, "title": "\u6B69\u9053\u6A4B" }, { "published_at": "2024-11-13 10:10:11", "issue": 228, "canonical_artist": "sakurazaka46", "rank": 76, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-14 10:10:02", "issue": 229, "canonical_artist": "nogizaka46", "rank": 10, "title": "\u6B69\u9053\u6A4B" }, { "published_at": "2024-11-14 10:10:02", "issue": 229, "canonical_artist": "sakurazaka46", "rank": 84, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-15 10:10:02", "issue": 230, "canonical_artist": "nogizaka46", "rank": 20, "title": "\u6B69\u9053\u6A4B" }, { "published_at": "2024-11-15 10:10:02", "issue": 230, "canonical_artist": "sakurazaka46", "rank": 51, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-18 10:10:02", "issue": 231, "canonical_artist": "nogizaka46", "rank": 76, "title": "\u6B69\u9053\u6A4B" }, { "published_at": "2024-11-18 10:10:02", "issue": 231, "canonical_artist": "sakurazaka46", "rank": 81, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-19 10:10:01", "issue": 232, "canonical_artist": "nogizaka46", "rank": 66, "title": "\u6B69\u9053\u6A4B" }, { "published_at": "2024-11-19 10:10:01", "issue": 232, "canonical_artist": "sakurazaka46", "rank": 88, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-20 10:10:01", "issue": 233, "canonical_artist": "nogizaka46", "rank": 70, "title": "\u6B69\u9053\u6A4B" }, { "published_at": "2024-11-20 10:10:01", "issue": 233, "canonical_artist": "sakurazaka46", "rank": 76, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-21 11:39:27", "issue": 234, "canonical_artist": "sakurazaka46", "rank": 78, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-22 10:10:01", "issue": 235, "canonical_artist": "sakurazaka46", "rank": 75, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-25 10:10:01", "issue": 236, "canonical_artist": "sakurazaka46", "rank": 55, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-26 10:10:01", "issue": 237, "canonical_artist": "sakurazaka46", "rank": 46, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-27 10:10:00", "issue": 238, "canonical_artist": "sakurazaka46", "rank": 63, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-28 10:10:01", "issue": 239, "canonical_artist": "sakurazaka46", "rank": 83, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-11-29 10:10:00", "issue": 240, "canonical_artist": "sakurazaka46", "rank": 95, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-02 10:10:01", "issue": 241, "canonical_artist": "sakurazaka46", "rank": 57, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-03 10:10:00", "issue": 242, "canonical_artist": "sakurazaka46", "rank": 68, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-04 10:10:01", "issue": 243, "canonical_artist": "sakurazaka46", "rank": 84, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-05 10:10:03", "issue": 244, "canonical_artist": "sakurazaka46", "rank": 80, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-06 10:10:02", "issue": 245, "canonical_artist": "sakurazaka46", "rank": 80, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-09 10:10:01", "issue": 246, "canonical_artist": "sakurazaka46", "rank": 80, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-10 10:10:00", "issue": 247, "canonical_artist": "sakurazaka46", "rank": 97, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-11 10:10:00", "issue": 248, "canonical_artist": "sakurazaka46", "rank": 76, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-12 10:10:01", "issue": 249, "canonical_artist": "sakurazaka46", "rank": 101, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-13 10:10:01", "issue": 250, "canonical_artist": "sakurazaka46", "rank": 92, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-16 10:10:02", "issue": 251, "canonical_artist": "sakurazaka46", "rank": 88, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-17 10:10:00", "issue": 252, "canonical_artist": "sakurazaka46", "rank": 90, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-18 10:10:01", "issue": 253, "canonical_artist": "sakurazaka46", "rank": 100, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-19 10:10:00", "issue": 254, "canonical_artist": "sakurazaka46", "rank": 93, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-20 10:10:02", "issue": 255, "canonical_artist": "sakurazaka46", "rank": 98, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-23 10:10:09", "issue": 256, "canonical_artist": "sakurazaka46", "rank": 87, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2024-12-30 10:10:00", "issue": 261, "canonical_artist": "sakurazaka46", "rank": 94, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }]);

// src/kugou-japan-chart-2025.js
var KUGOU_JAPAN_CHART_2025 = Object.freeze([{ "published_at": "2025-01-01 10:10:01", "issue": 1, "canonical_artist": "sakurazaka46", "rank": 96, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2025-01-02 10:10:01", "issue": 2, "canonical_artist": "sakurazaka46", "rank": 101, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2025-01-03 10:10:00", "issue": 3, "canonical_artist": "sakurazaka46", "rank": 100, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2025-01-06 10:10:02", "issue": 4, "canonical_artist": "sakurazaka46", "rank": 87, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2025-01-07 10:10:04", "issue": 5, "canonical_artist": "sakurazaka46", "rank": 102, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2025-01-08 10:10:00", "issue": 6, "canonical_artist": "sakurazaka46", "rank": 100, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2025-01-10 10:10:00", "issue": 8, "canonical_artist": "sakurazaka46", "rank": 100, "title": "\u30D4\u30C3\u30AB\u30FC\u30F3\uFF01 (\u76AE\u5361\uFF01)" }, { "published_at": "2025-02-10 10:10:02", "issue": 29, "canonical_artist": "nogizaka46", "rank": 83, "title": "\u61D0\u304B\u3057\u3055\u306E\u5148" }, { "published_at": "2025-02-11 10:10:01", "issue": 30, "canonical_artist": "nogizaka46", "rank": 85, "title": "\u61D0\u304B\u3057\u3055\u306E\u5148" }, { "published_at": "2025-02-11 10:10:01", "issue": 30, "canonical_artist": "sakurazaka46", "rank": 96, "title": "UDAGAWA GENERATION" }, { "published_at": "2025-02-12 10:10:02", "issue": 31, "canonical_artist": "nogizaka46", "rank": 99, "title": "\u61D0\u304B\u3057\u3055\u306E\u5148" }, { "published_at": "2025-02-13 10:10:02", "issue": 32, "canonical_artist": "nogizaka46", "rank": 61, "title": "\u61D0\u304B\u3057\u3055\u306E\u5148" }, { "published_at": "2025-02-14 10:10:02", "issue": 33, "canonical_artist": "nogizaka46", "rank": 54, "title": "\u61D0\u304B\u3057\u3055\u306E\u5148" }, { "published_at": "2025-02-17 10:10:01", "issue": 34, "canonical_artist": "nogizaka46", "rank": 88, "title": "\u61D0\u304B\u3057\u3055\u306E\u5148" }, { "published_at": "2025-02-17 10:10:01", "issue": 34, "canonical_artist": "sakurazaka46", "rank": 101, "title": "UDAGAWA GENERATION" }, { "published_at": "2025-02-18 10:10:00", "issue": 35, "canonical_artist": "nogizaka46", "rank": 57, "title": "\u61D0\u304B\u3057\u3055\u306E\u5148" }, { "published_at": "2025-02-19 10:10:01", "issue": 36, "canonical_artist": "nogizaka46", "rank": 91, "title": "\u61D0\u304B\u3057\u3055\u306E\u5148" }, { "published_at": "2025-02-20 10:10:02", "issue": 37, "canonical_artist": "nogizaka46", "rank": 90, "title": "\u61D0\u304B\u3057\u3055\u306E\u5148" }, { "published_at": "2025-02-24 10:10:00", "issue": 39, "canonical_artist": "sakurazaka46", "rank": 75, "title": "Nightmare\u75C7\u5019\u7FA4" }, { "published_at": "2025-02-25 10:10:14", "issue": 40, "canonical_artist": "sakurazaka46", "rank": 69, "title": "Nightmare\u75C7\u5019\u7FA4" }, { "published_at": "2025-03-26 10:10:00", "issue": 61, "canonical_artist": "nogizaka46", "rank": 100, "title": "\u30CD\u30FC\u30D6\u30EB\u30AA\u30EC\u30F3\u30B8" }, { "published_at": "2025-03-28 10:10:00", "issue": 63, "canonical_artist": "nogizaka46", "rank": 77, "title": "\u30CD\u30FC\u30D6\u30EB\u30AA\u30EC\u30F3\u30B8" }, { "published_at": "2025-04-01 10:10:01", "issue": 65, "canonical_artist": "nogizaka46", "rank": 101, "title": "\u30CD\u30FC\u30D6\u30EB\u30AA\u30EC\u30F3\u30B8" }, { "published_at": "2025-04-04 10:10:01", "issue": 68, "canonical_artist": "nogizaka46", "rank": 29, "title": "\u30BF\u30A4\u30E0\u30EA\u30DF\u30C3\u30C8\u7247\u60F3\u3044 (\u9650\u65F6\u5355\u604B)" }]);

// src/kugou-japan-chart-2026.js
var KUGOU_JAPAN_CHART_2026 = Object.freeze([{ "published_at": "2026-01-08 10:10:01", "issue": 6, "canonical_artist": "nogizaka46", "rank": 12, "title": "My respect" }, { "published_at": "2026-01-09 10:10:01", "issue": 7, "canonical_artist": "nogizaka46", "rank": 14, "title": "My respect" }, { "published_at": "2026-01-13 10:10:00", "issue": 9, "canonical_artist": "nogizaka46", "rank": 64, "title": "My respect" }, { "published_at": "2026-01-14 10:10:00", "issue": 10, "canonical_artist": "nogizaka46", "rank": 57, "title": "My respect" }, { "published_at": "2026-01-30 10:10:01", "issue": 22, "canonical_artist": "hinatazaka46", "rank": 22, "title": "\u604B\u3068\u6163\u6027\u306E\u6CD5\u5247" }, { "published_at": "2026-03-11 10:10:01", "issue": 50, "canonical_artist": "nogizaka46", "rank": 8, "title": "\u611B\u3063\u3066\u7FA8\u307E\u3057\u3044" }, { "published_at": "2026-03-12 10:10:01", "issue": 51, "canonical_artist": "nogizaka46", "rank": 5, "title": "\u611B\u3063\u3066\u7FA8\u307E\u3057\u3044" }, { "published_at": "2026-03-13 10:10:00", "issue": 52, "canonical_artist": "nogizaka46", "rank": 16, "title": "\u611B\u3063\u3066\u7FA8\u307E\u3057\u3044" }, { "published_at": "2026-03-23 10:10:01", "issue": 58, "canonical_artist": "nogizaka46", "rank": 4, "title": "\u6700\u5F8C\u306B\u968E\u6BB5\u3092\u99C6\u3051\u4E0A\u304C\u3063\u305F\u306E\u306F\u3044\u3064\u3060\uFF1F" }, { "published_at": "2026-03-24 10:10:01", "issue": 59, "canonical_artist": "nogizaka46", "rank": 17, "title": "\u6700\u5F8C\u306B\u968E\u6BB5\u3092\u99C6\u3051\u4E0A\u304C\u3063\u305F\u306E\u306F\u3044\u3064\u3060\uFF1F" }, { "published_at": "2026-03-25 10:10:02", "issue": 60, "canonical_artist": "nogizaka46", "rank": 21, "title": "\u6700\u5F8C\u306B\u968E\u6BB5\u3092\u99C6\u3051\u4E0A\u304C\u3063\u305F\u306E\u306F\u3044\u3064\u3060\uFF1F" }, { "published_at": "2026-04-01 10:10:00", "issue": 65, "canonical_artist": "nogizaka46", "rank": 10, "title": "\u541B\u3070\u304B\u308A" }, { "published_at": "2026-04-02 10:10:01", "issue": 66, "canonical_artist": "nogizaka46", "rank": 2, "title": "\u541B\u3070\u304B\u308A" }, { "published_at": "2026-04-03 10:10:01", "issue": 67, "canonical_artist": "nogizaka46", "rank": 27, "title": "\u541B\u3070\u304B\u308A" }, { "published_at": "2026-04-08 10:10:01", "issue": 70, "canonical_artist": "nogizaka46", "rank": 3, "title": "\u685C\u6A4B\u3092\u6559\u3048\u3066\u304F\u308C\u305F" }, { "published_at": "2026-04-09 10:10:01", "issue": 71, "canonical_artist": "nogizaka46", "rank": 13, "title": "\u685C\u6A4B\u3092\u6559\u3048\u3066\u304F\u308C\u305F" }, { "published_at": "2026-04-09 10:10:01", "issue": 71, "canonical_artist": "nogizaka46", "rank": 23, "title": "\u3082\u3046\u4E00\u3064\u306E\u592A\u967D" }, { "published_at": "2026-04-09 10:10:01", "issue": 71, "canonical_artist": "nogizaka46", "rank": 27, "title": "\u30D1\u30B7\u30D5\u30A3\u30C3\u30AF\u30FB\u30EA\u30FC\u30B0\u306B\u9023\u308C\u3066\u3063\u3066" }, { "published_at": "2026-04-09 10:10:01", "issue": 71, "canonical_artist": "nogizaka46", "rank": 33, "title": "\u5E74\u9F62\u306E\u5883\u754C\u7DDA" }, { "published_at": "2026-04-09 10:10:01", "issue": 71, "canonical_artist": "nogizaka46", "rank": 92, "title": "\u541B\u3070\u304B\u308A" }, { "published_at": "2026-04-10 10:10:01", "issue": 72, "canonical_artist": "nogizaka46", "rank": 13, "title": "\u685C\u6A4B\u3092\u6559\u3048\u3066\u304F\u308C\u305F" }, { "published_at": "2026-04-10 10:10:01", "issue": 72, "canonical_artist": "nogizaka46", "rank": 23, "title": "\u30D1\u30B7\u30D5\u30A3\u30C3\u30AF\u30FB\u30EA\u30FC\u30B0\u306B\u9023\u308C\u3066\u3063\u3066" }, { "published_at": "2026-04-10 10:10:01", "issue": 72, "canonical_artist": "nogizaka46", "rank": 24, "title": "\u5E74\u9F62\u306E\u5883\u754C\u7DDA" }, { "published_at": "2026-04-10 10:10:01", "issue": 72, "canonical_artist": "nogizaka46", "rank": 26, "title": "\u3082\u3046\u4E00\u3064\u306E\u592A\u967D" }, { "published_at": "2026-04-10 10:10:01", "issue": 72, "canonical_artist": "nogizaka46", "rank": 82, "title": "\u541B\u3070\u304B\u308A" }, { "published_at": "2026-04-20 10:10:02", "issue": 78, "canonical_artist": "sakurazaka46", "rank": 22, "title": `What's "KAZOKU"?` }, { "published_at": "2026-04-21 10:10:00", "issue": 79, "canonical_artist": "sakurazaka46", "rank": 19, "title": `What's "KAZOKU"?` }, { "published_at": "2026-05-21 10:10:00", "issue": 101, "canonical_artist": "sakurazaka46", "rank": 26, "title": "Lonesome rabbit" }, { "published_at": "2026-05-21 10:10:00", "issue": 101, "canonical_artist": "hinatazaka46", "rank": 49, "title": "Empty" }, { "published_at": "2026-06-15 10:10:00", "issue": 118, "canonical_artist": "nogizaka46", "rank": 12, "title": "\u662F\u975E\u306B\u53CA\u3070\u305A" }, { "published_at": "2026-06-16 10:10:00", "issue": 119, "canonical_artist": "nogizaka46", "rank": 5, "title": "\u662F\u975E\u306B\u53CA\u3070\u305A" }, { "published_at": "2026-06-17 10:10:00", "issue": 120, "canonical_artist": "nogizaka46", "rank": 24, "title": "\u662F\u975E\u306B\u53CA\u3070\u305A" }, { "published_at": "2026-06-26 10:10:00", "issue": 127, "canonical_artist": "nogizaka46", "rank": 7, "title": "\u30D5\u30A9\u30EB\u30C6\u30B7\u30E2" }, { "published_at": "2026-07-06 10:10:01", "issue": 133, "canonical_artist": "nogizaka46", "rank": 9, "title": "\u547D\u306E\u8272" }, { "published_at": "2026-07-07 10:10:00", "issue": 134, "canonical_artist": "nogizaka46", "rank": 26, "title": "\u547D\u306E\u8272" }, { "published_at": "2026-07-23 10:10:01", "issue": 146, "canonical_artist": "nogizaka46", "rank": 48, "title": "Kiss\u306E\u30BF\u30A4\u30DF\u30F3\u30B0" }, { "published_at": "2026-07-23 10:10:01", "issue": 146, "canonical_artist": "nogizaka46", "rank": 49, "title": "\u304A\u307E\u3048\u3089" }, { "published_at": "2026-07-23 10:10:01", "issue": 146, "canonical_artist": "nogizaka46", "rank": 51, "title": "\u3072\u3068\u3064\u624B\u524D\u306E\u30A4\u30F3\u30BF\u30FC\u30C1\u30A7\u30F3\u30B8" }, { "published_at": "2026-07-23 10:10:01", "issue": 146, "canonical_artist": "nogizaka46", "rank": 54, "title": "\u544A\u767D\u3057\u305F\u3044\u75C5" }, { "published_at": "2026-07-24 10:10:00", "issue": 147, "canonical_artist": "nogizaka46", "rank": 9, "title": "Kiss\u306E\u30BF\u30A4\u30DF\u30F3\u30B0" }, { "published_at": "2026-09-02 10:10:00", "issue": 175, "canonical_artist": "hinatazaka46", "rank": 24, "title": "\u30A4\u30C1\u30E3\u30A4\u30C1\u30E3\u866B" }, { "published_at": "2026-09-03 10:10:00", "issue": 176, "canonical_artist": "hinatazaka46", "rank": 27, "title": "\u30A4\u30C1\u30E3\u30A4\u30C1\u30E3\u866B" }, { "published_at": "2026-09-29 10:10:00", "issue": 194, "canonical_artist": "hinatazaka46", "rank": 10, "title": "\u305D\u308C\u3067\u3082\u3044\u3064\u304B" }, { "published_at": "2026-09-30 10:10:01", "issue": 195, "canonical_artist": "hinatazaka46", "rank": 8, "title": "\u305D\u308C\u3067\u3082\u3044\u3064\u304B" }]);

// src/kugou-japan-chart-history.js
var KUGOU_JAPAN_CHART_HISTORY = Object.freeze([
  ...KUGOU_JAPAN_CHART_LEGACY_PRE2021,
  ...KUGOU_JAPAN_CHART_LEGACY_2021,
  ...KUGOU_JAPAN_CHART_LEGACY_2022,
  ...KUGOU_JAPAN_CHART_LEGACY_2023,
  ...KUGOU_JAPAN_CHART_LEGACY_2024,
  ...KUGOU_JAPAN_CHART_2024,
  ...KUGOU_JAPAN_CHART_2025,
  ...KUGOU_JAPAN_CHART_2026
]);
var KUGOU_JAPAN_CHART_COVERAGE = Object.freeze({
  chart_id: "japan_31312",
  oldest_available: "2017-11-22",
  legacy_latest_available: "2024-10-30",
  current_api_oldest_available: "2024-10-31 10:10:01",
  latest_available: "2026-09-30 10:10:01",
  latest_checked: "2026-10-01 10:10:00",
  latest_rank_in: "2026-09-30 10:10:01",
  legacy_covered_dates: KUGOU_JAPAN_CHART_LEGACY_COVERED_DATES,
  entries: KUGOU_JAPAN_CHART_HISTORY.length,
  note: "2017-11-22\u301C2024-10-30\u306FKugou\u65E7Web\u65E5\u672C\u699C\u306E\u4FDD\u5B58\u30DA\u30FC\u30B8\u304B\u3089\u5404\u516C\u958B\u53F7\u3092\u5FA9\u5143\u3002\u521D\u671F\u306E\u4E00\u90E8\u53F7\u306F\u5F53\u6642\u306E\u516C\u958B\u4EF6\u6570\u81EA\u4F53\u304C100\u66F2\u672A\u6E80\u30022024-10-31\u4EE5\u964D\u306F\u73FE\u884C\u30E9\u30F3\u30AD\u30F3\u30B0API\u3092\u4F7F\u7528\u3002"
});

// src/kugou-chart-shared.js
function kugouDateFromVolume(value) {
  const text2 = String(value || "");
  const compact = text2.match(/(?:^|\D)(20\d{2})(\d{2})(\d{2})(?:\D|$)/);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  const separated = text2.match(/(?:^|\D)(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?:\D|$)/);
  if (!separated) return "";
  return `${separated[1]}-${String(Number(separated[2])).padStart(2, "0")}-${String(Number(separated[3])).padStart(2, "0")}`;
}
__name(kugouDateFromVolume, "kugouDateFromVolume");
function kugouVolumeUrl(rankId) {
  const params = new URLSearchParams({ rankid: String(rankId), ranktype: "1", plat: "0", with_rest_tag: "1" });
  return `http://mobilecdnbj.kugou.com/api/v3/rank/vol?${params}`;
}
__name(kugouVolumeUrl, "kugouVolumeUrl");
function kugouSongsUrl(rankId, volid) {
  const params = new URLSearchParams({
    rankid: String(rankId),
    volid: String(volid),
    pagesize: "100",
    page: "1",
    version: "9108",
    ranktype: "1",
    plat: "0",
    with_res_tag: "1"
  });
  return `http://mobilecdnbj.kugou.com/api/v3/rank/song?${params}`;
}
__name(kugouSongsUrl, "kugouSongsUrl");
function parseKugouApiJson(value) {
  const text2 = String(value ?? "").replaceAll("<!--KG_TAG_RES_START-->", "").replaceAll("<!--KG_TAG_RES_END-->", "").trim();
  if (!text2) throw new Error("Kugou ACG returned an empty response");
  return JSON.parse(text2);
}
__name(parseKugouApiJson, "parseKugouApiJson");
async function kugouFetchJson(fetchImpl, url, { label, referer, userAgent }) {
  const response = await fetchImpl(url, {
    headers: { accept: "application/json,text/plain,*/*", referer, "user-agent": userAgent },
    signal: AbortSignal.timeout(3e4)
  });
  if (!response.ok) throw new Error(`${label} HTTP ${response.status}`);
  let payload;
  if (typeof response?.text === "function") payload = parseKugouApiJson(await response.text());
  else if (typeof response?.json === "function") payload = await response.json();
  else throw new Error(`${label} response body is unavailable`);
  if (Number(payload?.status) !== 1 || Number(payload?.errcode || 0) !== 0) {
    throw new Error(`${label} provider error`);
  }
  return payload;
}
__name(kugouFetchJson, "kugouFetchJson");
function kugouArtistCandidates(entry) {
  const filename = String(entry?.filename || entry?.FileName || "");
  const artistPart = filename.split(/\s+-\s+/, 1)[0] || "";
  return [
    artistPart,
    entry?.singername,
    entry?.SingerName,
    entry?.author_name,
    entry?.AuthorName,
    ...Array.isArray(entry?.authors) ? entry.authors.flatMap((author) => [author?.author_name, author?.name]) : []
  ].filter(Boolean);
}
__name(kugouArtistCandidates, "kugouArtistCandidates");
function kugouTitleFromEntry(entry) {
  const filename = String(entry?.filename || entry?.FileName || "").trim();
  const split = filename.match(/^.+?\s+-\s+(.+)$/u);
  return String(entry?.remark || entry?.songname || entry?.SongName || split?.[1] || filename || "").trim() || null;
}
__name(kugouTitleFromEntry, "kugouTitleFromEntry");
function kugouTrackIdFromEntry(entry) {
  const direct = entry?.album_audio_id ?? entry?.audio_id ?? entry?.Audioid ?? entry?.audioid;
  if (direct != null && String(direct)) return String(direct);
  const hash = entry?.hash || entry?.FileHash || entry?.filehash;
  return hash ? `hash:${String(hash).toUpperCase()}` : null;
}
__name(kugouTrackIdFromEntry, "kugouTrackIdFromEntry");
function kugouParseSongs(payload, canonicalArtistFromEntry3, { dedupe = false } = {}) {
  const rows3 = Array.isArray(payload?.data?.info) ? payload.data.info : [];
  const seen = /* @__PURE__ */ new Set();
  const parsed = [];
  rows3.forEach((entry, index) => {
    const canonicalArtist = canonicalArtistFromEntry3(entry);
    const trackId = kugouTrackIdFromEntry(entry);
    if (!canonicalArtist || !trackId || dedupe && seen.has(trackId)) return;
    seen.add(trackId);
    parsed.push({
      position: index + 1,
      canonical_artist: canonicalArtist,
      track_id: trackId,
      title: kugouTitleFromEntry(entry),
      filename: entry?.filename || entry?.FileName || null,
      hash: entry?.hash || entry?.FileHash || entry?.filehash || null
    });
  });
  return parsed;
}
__name(kugouParseSongs, "kugouParseSongs");
function kugouHistoryRecord({ chart, rankId, period, publishedAt, issue, volid, collectedAt, targets, entries }) {
  const filtered = (Array.isArray(entries) ? entries : []).filter((entry) => targets.includes(entry.canonical_artist));
  return {
    version: 1,
    service: "kugou_music",
    chart,
    rank_id: rankId,
    period,
    published_at: publishedAt,
    issue,
    volid: String(volid),
    collected_at: Number(collectedAt),
    source_url: `https://www.kugou.com/yy/rank/home/1-${rankId}.html?from=rank`,
    counts: Object.fromEntries(targets.map((artist) => [
      artist,
      filtered.filter((entry) => entry.canonical_artist === artist).length
    ])),
    entries: filtered.map((entry) => ({
      position: Number(entry.position),
      canonical_artist: entry.canonical_artist,
      track_id: entry.track_id,
      title: entry.title ?? null,
      filename: entry.filename ?? null,
      hash: entry.hash ?? null
    }))
  };
}
__name(kugouHistoryRecord, "kugouHistoryRecord");
function kugouHistoryRows(record) {
  return (Array.isArray(record?.entries) ? record.entries : []).map((entry) => ({
    period: record.period,
    published_at: record.published_at,
    issue: record.issue,
    volid: record.volid,
    canonical_artist: entry.canonical_artist,
    rank: Number(entry.position),
    title: entry.title ?? null,
    track_id: entry.track_id ?? null
  }));
}
__name(kugouHistoryRows, "kugouHistoryRows");

// src/kugou-japan-chart-collector.js
var KUGOU_JAPAN_CHART_RANK_ID = 31312;
var KUGOU_JAPAN_CHART_HISTORY_VIEW_KEY = "regional-music/kugou_music/japan-chart-history/view.json";
var KUGOU_JAPAN_CHART_TARGETS = Object.freeze(Object.keys(REGIONAL_MUSIC_ARTISTS));
function validDate(value) {
  const text2 = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text2)) return false;
  const parsed = /* @__PURE__ */ new Date(`${text2}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text2;
}
__name(validDate, "validDate");
function issueNumber(volume) {
  for (const value of [volume?.issue, volume?.volname, volume?.voltitle]) {
    const text2 = String(value || "").trim();
    if (kugouDateFromVolume(text2)) continue;
    const match = text2.match(/(\d{1,3})(?:期)?$/);
    const number = Number(match?.[1]);
    if (Number.isInteger(number) && number >= 1 && number <= 999) return number;
  }
  return null;
}
__name(issueNumber, "issueNumber");
function kugouJapanVolumeList(payload) {
  const groups = Array.isArray(payload?.data?.info) ? payload.data.info : [];
  const volumes = [];
  const seen = /* @__PURE__ */ new Set();
  for (const group of groups) {
    for (const volume of Array.isArray(group?.vols) ? group.vols : []) {
      const volid = String(volume?.volid ?? "").trim();
      if (!volid || seen.has(volid)) continue;
      const publishedAt = [volume?.voltime, volume?.outer_text, volume?.volname, volume?.voltitle].map(kugouDateFromVolume).find(validDate) || "";
      if (!publishedAt) continue;
      seen.add(volid);
      volumes.push({
        period: publishedAt,
        published_at: publishedAt,
        issue: issueNumber(volume),
        volid,
        volname: volume?.volname ?? null,
        voltitle: volume?.voltitle ?? null
      });
    }
  }
  return volumes.sort((a, b) => {
    const dateOrder = b.published_at.localeCompare(a.published_at);
    if (dateOrder) return dateOrder;
    const numericOrder = Number(b.volid) - Number(a.volid);
    return Number.isFinite(numericOrder) ? numericOrder : String(b.volid).localeCompare(String(a.volid));
  });
}
__name(kugouJapanVolumeList, "kugouJapanVolumeList");
function canonicalArtistFromEntry(entry) {
  for (const candidate of kugouArtistCandidates(entry)) {
    for (const name of String(candidate).split(/[、,，&;|]/u)) {
      const canonical = canonicalRegionalArtist(name);
      if (canonical) return canonical;
    }
  }
  return null;
}
__name(canonicalArtistFromEntry, "canonicalArtistFromEntry");
function nextDate(value) {
  const date = /* @__PURE__ */ new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
__name(nextDate, "nextDate");
function kugouJapanVolumeUrl() {
  return kugouVolumeUrl(KUGOU_JAPAN_CHART_RANK_ID);
}
__name(kugouJapanVolumeUrl, "kugouJapanVolumeUrl");
function kugouJapanSongsUrl(volid) {
  return kugouSongsUrl(KUGOU_JAPAN_CHART_RANK_ID, volid);
}
__name(kugouJapanSongsUrl, "kugouJapanSongsUrl");
function fetchJson2(fetchImpl, url) {
  return kugouFetchJson(fetchImpl, url, {
    label: "Kugou Japan chart",
    referer: "http://m.kugou.com/",
    userAgent: "Mozilla/5.0"
  });
}
__name(fetchJson2, "fetchJson");
function parseKugouJapanSongs(payload) {
  return kugouParseSongs(payload, canonicalArtistFromEntry, { dedupe: true });
}
__name(parseKugouJapanSongs, "parseKugouJapanSongs");
function kugouJapanHistoryRecord(volume, entries, collectedAt = Date.now()) {
  if (!validDate(volume?.published_at) || !volume?.volid) {
    throw new Error("Kugou Japan chart volume is incomplete");
  }
  return kugouHistoryRecord({
    chart: "japan_new_song_chart",
    rankId: KUGOU_JAPAN_CHART_RANK_ID,
    period: volume.published_at,
    publishedAt: volume.published_at,
    issue: volume.issue ?? null,
    volid: volume.volid,
    collectedAt,
    targets: KUGOU_JAPAN_CHART_TARGETS,
    entries
  });
}
__name(kugouJapanHistoryRecord, "kugouJapanHistoryRecord");
function kugouJapanHistoryRows(record) {
  return kugouHistoryRows(record);
}
__name(kugouJapanHistoryRows, "kugouJapanHistoryRows");
function kugouJapanHistoryViewFromRecord(existing, record, updatedAt = Date.now()) {
  const history = (Array.isArray(existing?.history) ? existing.history : []).filter((item) => item?.published_at !== record.published_at);
  history.push(...kugouJapanHistoryRows(record));
  history.sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")) || Number(a.rank) - Number(b.rank) || String(a.canonical_artist || "").localeCompare(String(b.canonical_artist || "")));
  const latestRankIn = record.entries.length ? record.published_at : existing?.coverage?.latest_rank_in || KUGOU_JAPAN_CHART_COVERAGE.latest_rank_in;
  return {
    version: 1,
    service: "kugou_music",
    chart: "japan_new_song_chart",
    rank_id: KUGOU_JAPAN_CHART_RANK_ID,
    updated_at: Number(updatedAt),
    checked_at: Number(updatedAt),
    latest_volid: record.volid,
    coverage: {
      ...KUGOU_JAPAN_CHART_COVERAGE,
      ...existing?.coverage || {},
      latest_available: record.published_at,
      latest_checked: nextDate(record.published_at),
      latest_rank_in: latestRankIn,
      entries: Number(KUGOU_JAPAN_CHART_COVERAGE.entries || 0) + history.length
    },
    history
  };
}
__name(kugouJapanHistoryViewFromRecord, "kugouJapanHistoryViewFromRecord");
async function collectLatestKugouJapanHistory({ load, save, fetchImpl = fetch, now = Date.now() }) {
  const volumes = kugouJapanVolumeList(await fetchJson2(fetchImpl, kugouJapanVolumeUrl()));
  const latest = volumes[0];
  if (!latest) throw new Error("Kugou Japan chart returned no date-based volumes");
  const existing = await load(KUGOU_JAPAN_CHART_HISTORY_VIEW_KEY);
  const staticLatest = String(KUGOU_JAPAN_CHART_COVERAGE.latest_available || "").slice(0, 10);
  const storedLatest = String(existing?.coverage?.latest_available || staticLatest).slice(0, 10);
  if (latest.published_at < storedLatest) {
    return { changed: false, stale: true, period: latest.published_at, stored_period: storedLatest, volid: latest.volid };
  }
  if (latest.published_at === storedLatest && (!existing || String(existing.latest_volid || "") === latest.volid)) {
    return { changed: false, period: latest.published_at, volid: latest.volid, entries: 0 };
  }
  const songsPayload = await fetchJson2(fetchImpl, kugouJapanSongsUrl(latest.volid));
  const sourceRows = songsPayload?.data?.info;
  if (!Array.isArray(sourceRows) || sourceRows.length === 0) {
    throw new Error("Kugou Japan chart returned an empty song list");
  }
  const entries = parseKugouJapanSongs(songsPayload);
  const record = kugouJapanHistoryRecord(latest, entries, now);
  const view = kugouJapanHistoryViewFromRecord(existing, record, now);
  await save(KUGOU_JAPAN_CHART_HISTORY_VIEW_KEY, view);
  return {
    changed: true,
    period: record.period,
    volid: record.volid,
    source_rows: sourceRows.length,
    entries: record.entries.length,
    view
  };
}
__name(collectLatestKugouJapanHistory, "collectLatestKugouJapanHistory");

// src/kugou-acg-chart-history.js
var KUGOU_ACG_RANK_ID = 33162;
var KUGOU_ACG_HISTORY_PREFIX = "regional-music/kugou_music/acg-new-chart-history";
var KUGOU_ACG_HISTORY_INDEX_KEY = `${KUGOU_ACG_HISTORY_PREFIX}/index.json`;
var KUGOU_ACG_HISTORY_VIEW_KEY = `${KUGOU_ACG_HISTORY_PREFIX}/view.json`;
var KUGOU_ACG_HISTORY_PROGRESS_KEY = `${KUGOU_ACG_HISTORY_PREFIX}/progress.json`;
var KUGOU_ACG_HISTORY_TARGETS = Object.freeze(Object.keys(REGIONAL_MUSIC_ARTISTS));
var KUGOU_ACG_RELATED_TARGETS = Object.freeze({
  sakurazaka46: Object.freeze({
    titles: Object.freeze(["\u30D4\u30C3\u30AB\u30FC\u30F3", "whatskazoku"]),
    artists: Object.freeze(["\u677E\u7530\u91CC\u5948", "\u68EE\u7530\u3072\u304B\u308B"])
  }),
  hinatazaka46: Object.freeze({
    titles: Object.freeze(["\u30ED\u30DE\u30F3\u30C6\u30A3\u30C3\u30AF\u304C\u307B\u3057\u3044\u306A\u3089"]),
    artists: Object.freeze(["\u5C0F\u5742\u83DC\u7DD2", "\u6B63\u6E90\u53F8\u967D\u5B50", "\u85E4\u5D8C\u679C\u6B69"])
  }),
  nogizaka46: Object.freeze({
    titles: Object.freeze(["\u6708\u306E\u5927\u304D\u3055", "\u6307\u671B\u9060\u93E1", "\u3053\u3053\u3058\u3083\u306A\u3044\u3069\u3053\u304B", "\u4ECA\u3001\u8A71\u3057\u305F\u3044\u8AB0\u304B\u304C\u3044\u308B", "\u7A7A\u6249", "\u3042\u306E\u5149", "1\u30FB2\u30FB3", "\uFF11\u30FB\uFF12\u30FB\uFF13"]),
    artists: Object.freeze(["\u304B\u3089\u3042\u3052\u59C9\u59B9", "\u751F\u7530\u7D75\u68A8\u82B1", "\u677E\u6751\u6C99\u53CB\u7406"])
  })
});
function normalize4(value) {
  return String(value || "").normalize("NFKC").toLocaleLowerCase("en-US").replace(/[\s\p{P}\p{S}]+/gu, "");
}
__name(normalize4, "normalize");
function normalizedTitleKeys(value) {
  const source = String(value || "").normalize("NFKC").trim();
  if (!source) return [];
  const values = /* @__PURE__ */ new Set([source]);
  const withoutAnnotations = source.replace(/[（(【\[《「『][^）)】\]》」』]+[）)】\]》」』]/gu, " ").replace(/\s+/g, " ").trim();
  if (withoutAnnotations) values.add(withoutAnnotations);
  return [...values].map(normalize4).filter(Boolean);
}
__name(normalizedTitleKeys, "normalizedTitleKeys");
function periodParts(value) {
  const match = String(value || "").match(/^(\d{4})_(\d{1,2})$/);
  return match ? { year: Number(match[1]), week: Number(match[2]) } : null;
}
__name(periodParts, "periodParts");
function compareKugouAcgPeriods(left, right) {
  const a = periodParts(left);
  const b = periodParts(right);
  if (!a || !b) return String(left || "").localeCompare(String(right || ""));
  return a.year - b.year || a.week - b.week;
}
__name(compareKugouAcgPeriods, "compareKugouAcgPeriods");
function kugouAcgPeriodDate(period) {
  const parsed = periodParts(period);
  if (!parsed) return "";
  const jan4 = new Date(Date.UTC(parsed.year, 0, 4));
  const jan4Weekday = (jan4.getUTCDay() + 6) % 7;
  const monday = new Date(jan4.getTime() - jan4Weekday * DAY_MS + (parsed.week - 1) * 7 * DAY_MS);
  return new Date(monday.getTime() + 3 * DAY_MS).toISOString().slice(0, 10);
}
__name(kugouAcgPeriodDate, "kugouAcgPeriodDate");
function isoWeekPeriodFromDate(dateText) {
  const date = /* @__PURE__ */ new Date(`${dateText}T00:00:00Z`);
  if (!Number.isFinite(date.getTime())) return null;
  const thursday = new Date(date.getTime());
  const weekday = (thursday.getUTCDay() + 6) % 7;
  thursday.setUTCDate(thursday.getUTCDate() - weekday + 3);
  const year = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Weekday = (jan4.getUTCDay() + 6) % 7;
  jan4.setUTCDate(jan4.getUTCDate() - jan4Weekday + 3);
  const week = 1 + Math.round((thursday.getTime() - jan4.getTime()) / (7 * DAY_MS));
  return `${year}_${week}`;
}
__name(isoWeekPeriodFromDate, "isoWeekPeriodFromDate");
function issueNumber2(volume) {
  for (const value of [volume?.volname, volume?.voltitle, volume?.issue]) {
    const text2 = String(value || "").trim();
    if (/^20\d{6}$/.test(text2)) continue;
    const match = text2.match(/(\d{1,2})(?:期)?$/);
    const number = Number(match?.[1]);
    if (Number.isInteger(number) && number >= 1 && number <= 53) return number;
  }
  return null;
}
__name(issueNumber2, "issueNumber");
function kugouAcgVolumeList(payload) {
  const groups = Array.isArray(payload?.data?.info) ? payload.data.info : [];
  const volumes = [];
  const seen = /* @__PURE__ */ new Set();
  for (const group of groups) {
    const year = Number(group?.year);
    for (const volume of Array.isArray(group?.vols) ? group.vols : []) {
      const volid = String(volume?.volid ?? "").trim();
      if (!volid || seen.has(volid)) continue;
      const publishedAt = kugouDateFromVolume(volume?.volname) || kugouDateFromVolume(volume?.voltitle);
      const issue = issueNumber2(volume);
      const period = publishedAt ? isoWeekPeriodFromDate(publishedAt) : Number.isInteger(year) && issue ? `${year}_${issue}` : null;
      const resolvedDate = publishedAt || (period ? kugouAcgPeriodDate(period) : "");
      if (!period || !resolvedDate) continue;
      seen.add(volid);
      volumes.push({
        period,
        published_at: resolvedDate,
        year: Number.isInteger(year) ? year : Number(period.split("_")[0]),
        issue: issue || Number(period.split("_")[1]),
        volid,
        volname: volume?.volname ?? null,
        voltitle: volume?.voltitle ?? null
      });
    }
  }
  return volumes.sort((a, b) => compareKugouAcgPeriods(b.period, a.period) || Number(b.volid) - Number(a.volid));
}
__name(kugouAcgVolumeList, "kugouAcgVolumeList");
function canonicalArtistFromEntry2(entry) {
  const candidates2 = kugouArtistCandidates(entry);
  const normalizedCandidates = candidates2.map(normalize4).filter(Boolean);
  for (const [canonicalArtist, artist] of Object.entries(REGIONAL_MUSIC_ARTISTS)) {
    const aliases = artist.aliases.map(normalize4).filter(Boolean);
    if (normalizedCandidates.some((candidate) => aliases.some((alias) => candidate.includes(alias)))) return canonicalArtist;
  }
  for (const [canonicalArtist, target] of Object.entries(KUGOU_ACG_RELATED_TARGETS)) {
    const aliases = target.artists.map(normalize4).filter(Boolean);
    if (normalizedCandidates.some((candidate) => aliases.some((alias) => candidate.includes(alias)))) return canonicalArtist;
  }
  const titleKeys = normalizedTitleKeys(kugouTitleFromEntry(entry));
  for (const [canonicalArtist, target] of Object.entries(KUGOU_ACG_RELATED_TARGETS)) {
    const targetTitles = target.titles.map(normalize4).filter(Boolean);
    if (titleKeys.some((title) => targetTitles.includes(title))) return canonicalArtist;
  }
  return null;
}
__name(canonicalArtistFromEntry2, "canonicalArtistFromEntry");
function kugouAcgHistoryR2Key(period) {
  if (!periodParts(period)) throw new Error("invalid Kugou ACG period");
  return `${KUGOU_ACG_HISTORY_PREFIX}/weeks/${period}.json`;
}
__name(kugouAcgHistoryR2Key, "kugouAcgHistoryR2Key");
function kugouAcgVolumeUrl() {
  return kugouVolumeUrl(KUGOU_ACG_RANK_ID);
}
__name(kugouAcgVolumeUrl, "kugouAcgVolumeUrl");
function kugouAcgSongsUrl(volid) {
  return kugouSongsUrl(KUGOU_ACG_RANK_ID, volid);
}
__name(kugouAcgSongsUrl, "kugouAcgSongsUrl");
function parseKugouAcgSongs(payload) {
  return kugouParseSongs(payload, canonicalArtistFromEntry2);
}
__name(parseKugouAcgSongs, "parseKugouAcgSongs");
function kugouAcgHistoryRecord(volume, entries, collectedAt = Date.now()) {
  if (!volume?.period || !volume?.volid) throw new Error("Kugou ACG volume is incomplete");
  return kugouHistoryRecord({
    chart: "acg_new_chart",
    rankId: KUGOU_ACG_RANK_ID,
    period: volume.period,
    publishedAt: volume.published_at,
    issue: volume.issue,
    volid: volume.volid,
    collectedAt,
    targets: KUGOU_ACG_HISTORY_TARGETS,
    entries
  });
}
__name(kugouAcgHistoryRecord, "kugouAcgHistoryRecord");
function kugouAcgHistorySummary(record) {
  return {
    period: record.period,
    published_at: record.published_at,
    issue: record.issue,
    volid: record.volid,
    collected_at: record.collected_at,
    counts: record.counts,
    entries: Array.isArray(record.entries) ? record.entries.length : 0
  };
}
__name(kugouAcgHistorySummary, "kugouAcgHistorySummary");
function kugouAcgHistoryRows(record) {
  return kugouHistoryRows(record);
}
__name(kugouAcgHistoryRows, "kugouAcgHistoryRows");
function kugouAcgHistoryIndex(weeks = {}, updatedAt = Date.now(), base = {}) {
  const periods = Object.keys(weeks).sort(compareKugouAcgPeriods);
  return {
    ...base,
    version: 1,
    service: "kugou_music",
    chart: "acg_new_chart",
    rank_id: KUGOU_ACG_RANK_ID,
    updated_at: Number(updatedAt),
    earliest_period: periods[0] || null,
    latest_period: periods.at(-1) || null,
    weeks
  };
}
__name(kugouAcgHistoryIndex, "kugouAcgHistoryIndex");
function kugouAcgHistoryViewFromRows(index, history = [], updatedAt = Date.now()) {
  const rows3 = [...history].filter((item) => item?.period && KUGOU_ACG_HISTORY_TARGETS.includes(item?.canonical_artist) && Number.isFinite(Number(item?.rank))).sort((a, b) => compareKugouAcgPeriods(b.period, a.period) || Number(a.rank) - Number(b.rank) || String(a.title || "").localeCompare(String(b.title || "")));
  return {
    version: 1,
    service: "kugou_music",
    chart: "acg_new_chart",
    rank_id: KUGOU_ACG_RANK_ID,
    updated_at: Number(updatedAt),
    coverage: {
      earliest_period: index?.earliest_period ?? null,
      latest_period: index?.latest_period ?? null,
      stored_periods: Object.keys(index?.weeks || {}).length,
      entries: rows3.length
    },
    history: rows3
  };
}
__name(kugouAcgHistoryViewFromRows, "kugouAcgHistoryViewFromRows");
async function upsertKugouAcgHistoryArtifacts({ load, save, record, updatedAt = Date.now() }) {
  if (!record?.period) throw new Error("Kugou ACG history record period missing");
  const existingIndex = await load(KUGOU_ACG_HISTORY_INDEX_KEY);
  const weeks = { ...existingIndex?.weeks || {} };
  weeks[record.period] = kugouAcgHistorySummary(record);
  const index = kugouAcgHistoryIndex(weeks, updatedAt, existingIndex || {});
  const existingView = await load(KUGOU_ACG_HISTORY_VIEW_KEY);
  const history = (Array.isArray(existingView?.history) ? existingView.history : []).filter((item) => item?.period !== record.period);
  history.push(...kugouAcgHistoryRows(record));
  const view = kugouAcgHistoryViewFromRows(index, history, updatedAt);
  await save(kugouAcgHistoryR2Key(record.period), record);
  await save(KUGOU_ACG_HISTORY_INDEX_KEY, index);
  await save(KUGOU_ACG_HISTORY_VIEW_KEY, view);
  return { index, view };
}
__name(upsertKugouAcgHistoryArtifacts, "upsertKugouAcgHistoryArtifacts");
function fetchJson3(fetchImpl, url) {
  return kugouFetchJson(fetchImpl, url, {
    label: "Kugou ACG",
    referer: "https://www.kugou.com/",
    userAgent: "Mozilla/5.0 compatible; skrzk-pages-kugou-acg/1.0"
  });
}
__name(fetchJson3, "fetchJson");
async function collectLatestKugouAcgHistory({ load, save, fetchImpl = fetch, now = Date.now() }) {
  const volumes = kugouAcgVolumeList(await fetchJson3(fetchImpl, kugouAcgVolumeUrl()));
  const latest = volumes[0];
  if (!latest) throw new Error("Kugou ACG returned no volumes");
  const existingIndex = await load(KUGOU_ACG_HISTORY_INDEX_KEY);
  const existing = existingIndex?.weeks?.[latest.period];
  if (String(existing?.volid || "") === String(latest.volid)) {
    return { changed: false, period: latest.period, volid: latest.volid, entries: Number(existing?.entries || 0) };
  }
  const entries = parseKugouAcgSongs(await fetchJson3(fetchImpl, kugouAcgSongsUrl(latest.volid)));
  const record = kugouAcgHistoryRecord(latest, entries, now);
  const artifacts = await upsertKugouAcgHistoryArtifacts({ load, save, record, updatedAt: now });
  return { changed: true, period: latest.period, volid: latest.volid, entries: record.entries.length, view: artifacts.view };
}
__name(collectLatestKugouAcgHistory, "collectLatestKugouAcgHistory");

// src/music-service-read-model.js
var MUSIC_SERVICE_READ_MODEL_PREFIX = "music-service:";
var MUSIC_SERVICE_READ_MODEL_VERSION = 1;
var MUSIC_SERVICE_READ_MODEL_CADENCE_SECONDS = 24 * 60 * 60;
var MUSIC_SERVICE_READ_MODEL_SERVICES = Object.freeze(Object.keys(REGIONAL_MUSIC_SERVICES));
var LEGACY_MUSIC_SERVICE_READ_MODEL_PREFIX = "regional-music:";
var JSON_HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=30, s-maxage=300, stale-while-revalidate=600"
});
function rows2(result) {
  return Array.isArray(result?.results) ? result.results : [];
}
__name(rows2, "rows");
async function boundAll(db, sql, ...args) {
  const result = await db.prepare(sql).bind(...args).all();
  return rows2(result);
}
__name(boundAll, "boundAll");
function positiveTime(value) {
  const time = Number(value);
  return Number.isFinite(time) && time > 0 ? time : 0;
}
__name(positiveTime, "positiveTime");
function maximumTime(values) {
  return Math.max(0, ...values.map(positiveTime));
}
__name(maximumTime, "maximumTime");
function rowSourceTime(row) {
  return maximumTime([
    row?.updated_at,
    row?.observed_at,
    row?.last_attempt_at,
    row?.last_success_at,
    row?.last_seen_at,
    row?.provider_updated_at
  ]);
}
__name(rowSourceTime, "rowSourceTime");
function musicServiceReadModelKey(service) {
  const serviceId = String(service || "").trim();
  if (!regionalMusicService(serviceId)) throw new Error(`unknown music service: ${serviceId || "(empty)"}`);
  return `${MUSIC_SERVICE_READ_MODEL_PREFIX}${serviceId}`;
}
__name(musicServiceReadModelKey, "musicServiceReadModelKey");
async function loadMusicServiceReadModel(db, service) {
  if (typeof db?.prepare !== "function") throw new Error("OTHER_DB binding is unavailable");
  const serviceId = String(service || "").trim();
  if (!regionalMusicService(serviceId)) throw new Error(`unknown music service: ${serviceId || "(empty)"}`);
  const [artists, tracks, releases, playlists, memberships, services, artistTrackOrders] = await Promise.all([
    boundAll(db, `SELECT
        p.service,p.canonical_artist,p.service_artist_id,p.display_name,p.profile_url,
        d.snapshot_date,d.observed_at,d.followers,d.likes,d.monthly_audience,d.total_views
      FROM regional_music_artist_profiles AS p
      LEFT JOIN regional_music_artist_daily AS d
        ON d.service=p.service
       AND d.canonical_artist=p.canonical_artist
       AND d.snapshot_date=(
         SELECT MAX(x.snapshot_date)
         FROM regional_music_artist_daily AS x
         WHERE x.service=p.service AND x.canonical_artist=p.canonical_artist
       )
      WHERE p.service=?
      ORDER BY p.canonical_artist`, serviceId),
    boundAll(db, `SELECT
        t.service,t.service_track_id,t.service_artist_id,t.canonical_artist,t.canonical_track_id,
        t.title,t.album_name,t.track_url,
        d.snapshot_date,d.observed_at,d.plays,d.listeners,d.likes,d.comments,d.popularity_rank
      FROM regional_music_tracks AS t
      LEFT JOIN regional_music_track_daily AS d
        ON d.service=t.service
       AND d.service_track_id=t.service_track_id
       AND d.snapshot_date=(
         SELECT MAX(x.snapshot_date)
         FROM regional_music_track_daily AS x
         WHERE x.service=t.service AND x.service_track_id=t.service_track_id
       )
      WHERE t.service=?
      ORDER BY t.canonical_artist,t.title,t.service_track_id
      LIMIT 5000`, serviceId),
    boundAll(db, `SELECT
        service,service_release_id,canonical_artist,title,release_type,release_year,release_url,last_seen_at
      FROM regional_music_releases
      WHERE service=?
      ORDER BY canonical_artist,release_year DESC,title,service_release_id
      LIMIT 3000`, serviceId),
    boundAll(db, `SELECT
        service,service_playlist_id,playlist_name,playlist_url,playlist_type,owner_name,last_seen_at
      FROM regional_music_playlists
      WHERE service=?
      ORDER BY playlist_name,service_playlist_id
      LIMIT 2000`, serviceId),
    boundAll(db, `SELECT
        m.service,m.service_playlist_id,m.service_track_id,m.snapshot_date,m.observed_at,m.position
      FROM regional_music_playlist_memberships AS m
      INNER JOIN regional_music_playlist_snapshots AS s
        ON s.service=m.service
       AND s.service_playlist_id=m.service_playlist_id
       AND s.snapshot_date=m.snapshot_date
      WHERE m.service=?
        AND s.snapshot_date=(
          SELECT MAX(x.snapshot_date)
          FROM regional_music_playlist_snapshots AS x
          WHERE x.service=s.service
            AND x.service_playlist_id=s.service_playlist_id
        )
      ORDER BY m.service_playlist_id,m.position,m.service_track_id
      LIMIT 10000`, serviceId),
    boundAll(db, `SELECT
        service,status,last_attempt_at,last_success_at,last_error_class,last_error_message,
        entity_counts_json,updated_at
      FROM regional_music_collector_state
      WHERE service=?`, serviceId),
    boundAll(db, `SELECT o.snapshot_date,o.service,o.canonical_artist,o.service_artist_id,
        o.service_track_id,o.observed_at,o.position,o.rank_source
      FROM regional_music_artist_track_order AS o
      WHERE o.service=?
        AND o.observed_at=(SELECT MAX(x.observed_at) FROM regional_music_artist_track_order AS x
          WHERE x.service=o.service AND x.canonical_artist=o.canonical_artist)
      ORDER BY o.canonical_artist,o.position LIMIT 10000`, serviceId)
  ]);
  return { artists, tracks, releases, playlists, memberships, services, artistTrackOrders };
}
__name(loadMusicServiceReadModel, "loadMusicServiceReadModel");
function normalizedCollectorState(row) {
  let entityCounts = {};
  try {
    const parsed = JSON.parse(String(row?.entity_counts_json || "{}"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) entityCounts = parsed;
  } catch {
    entityCounts = {};
  }
  const service = row?.service ?? null;
  const definition = regionalMusicService(service);
  return {
    service,
    region: definition?.region ?? null,
    phase: definition?.phase ?? null,
    metrics: definition ? [...definition.metrics] : [],
    status: row?.status ?? "pending",
    last_attempt_at: row?.last_attempt_at ?? null,
    last_success_at: row?.last_success_at ?? null,
    last_error_class: row?.last_error_class ?? null,
    last_error_message: row?.last_error_message ?? null,
    entity_counts: entityCounts,
    updated_at: row?.updated_at ?? null
  };
}
__name(normalizedCollectorState, "normalizedCollectorState");
function qqPeriodParts(value) {
  const match = String(value || "").match(/^(\d{4})_(\d{1,2})$/);
  return match ? { year: Number(match[1]), week: Number(match[2]) } : null;
}
__name(qqPeriodParts, "qqPeriodParts");
function compareQqPeriods(left, right) {
  const a = qqPeriodParts(left);
  const b = qqPeriodParts(right);
  if (!a || !b) return String(left || "").localeCompare(String(right || ""));
  return a.year - b.year || a.week - b.week;
}
__name(compareQqPeriods, "compareQqPeriods");
function qqPeriodThursday(period) {
  const parsed = qqPeriodParts(period);
  if (!parsed) return "";
  const jan4 = new Date(Date.UTC(parsed.year, 0, 4));
  const jan4Weekday = (jan4.getUTCDay() + 6) % 7;
  const monday = new Date(jan4.getTime() - jan4Weekday * 24 * 60 * 60 * 1e3 + (parsed.week - 1) * 7 * 24 * 60 * 60 * 1e3);
  return new Date(monday.getTime() + 3 * 24 * 60 * 60 * 1e3).toISOString().slice(0, 10);
}
__name(qqPeriodThursday, "qqPeriodThursday");
function qqJapanStoredPeriods(index) {
  const weeks = index?.weeks && typeof index.weeks === "object" ? index.weeks : null;
  if (!weeks) return [];
  return Object.keys(weeks).sort(compareQqPeriods).map((period) => {
    const summary = weeks[period] || {};
    const updateTime = String(summary?.update_time || summary?.published_at || "").trim();
    const publishedAt = /^\d{4}-\d{2}-\d{2}/.test(updateTime) ? updateTime.slice(0, 10) : qqPeriodThursday(period);
    return { period, published_at: publishedAt };
  });
}
__name(qqJapanStoredPeriods, "qqJapanStoredPeriods");
function qqJapanChartReadModel(view, index = null) {
  const payload = {
    coverage: view?.coverage && typeof view.coverage === "object" ? view.coverage : {},
    history: Array.isArray(view?.history) ? view.history : []
  };
  const periods = qqJapanStoredPeriods(index);
  if (periods.length) payload.periods = periods;
  return payload;
}
__name(qqJapanChartReadModel, "qqJapanChartReadModel");
function qqAnimeChartReadModel(view, index = null) {
  return qqJapanChartReadModel(view, index);
}
__name(qqAnimeChartReadModel, "qqAnimeChartReadModel");
function chartHistoryReadModel(view) {
  return {
    coverage: view?.coverage && typeof view.coverage === "object" ? view.coverage : {},
    periods: Array.isArray(view?.periods) ? view.periods : [],
    history: Array.isArray(view?.history) ? view.history : []
  };
}
__name(chartHistoryReadModel, "chartHistoryReadModel");
function serviceRows(value, service) {
  return (Array.isArray(value) ? value : []).filter((row) => row?.service === service);
}
__name(serviceRows, "serviceRows");
function musicServiceSnapshot(snapshot, service) {
  const serviceId = String(service || "").trim();
  if (!regionalMusicService(serviceId)) throw new Error(`unknown music service: ${serviceId || "(empty)"}`);
  return {
    artists: serviceRows(snapshot?.artists, serviceId),
    tracks: serviceRows(snapshot?.tracks, serviceId),
    releases: serviceRows(snapshot?.releases, serviceId),
    playlists: serviceRows(snapshot?.playlists, serviceId),
    memberships: serviceRows(snapshot?.memberships, serviceId),
    services: serviceRows(snapshot?.services, serviceId),
    artistTrackOrders: serviceRows(snapshot?.artistTrackOrders, serviceId)
  };
}
__name(musicServiceSnapshot, "musicServiceSnapshot");
function scopedSourceUpdatedAt(scoped) {
  return maximumTime([
    ...scoped.artists.map(rowSourceTime),
    ...scoped.tracks.map(rowSourceTime),
    ...scoped.releases.map(rowSourceTime),
    ...scoped.playlists.map(rowSourceTime),
    ...scoped.memberships.map(rowSourceTime),
    ...scoped.services.map(rowSourceTime),
    ...scoped.artistTrackOrders.map(rowSourceTime)
  ]);
}
__name(scopedSourceUpdatedAt, "scopedSourceUpdatedAt");
function kugouJapanChartReadModel(view = null) {
  const dynamicHistory = Array.isArray(view?.history) ? view.history : [];
  const history = [...KUGOU_JAPAN_CHART_HISTORY, ...dynamicHistory].sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")) || Number(a.rank) - Number(b.rank) || String(a.canonical_artist || "").localeCompare(String(b.canonical_artist || "")));
  return {
    coverage: {
      ...KUGOU_JAPAN_CHART_COVERAGE,
      ...view?.coverage && typeof view.coverage === "object" ? view.coverage : {},
      legacy_covered_dates: KUGOU_JAPAN_CHART_COVERAGE.legacy_covered_dates,
      entries: history.length
    },
    history
  };
}
__name(kugouJapanChartReadModel, "kugouJapanChartReadModel");
function musicServiceReadModelPayload(snapshot, service, updatedAt = Date.now()) {
  const serviceId = String(service || "").trim();
  const scoped = musicServiceSnapshot(snapshot, serviceId);
  const payload = {
    ok: true,
    read_model_version: MUSIC_SERVICE_READ_MODEL_VERSION,
    service: serviceId,
    updated_at: Number(updatedAt) || Date.now(),
    source_updated_at: scopedSourceUpdatedAt(scoped),
    artists: scoped.artists,
    tracks: scoped.tracks,
    releases: scoped.releases,
    playlists: scoped.playlists,
    playlist_memberships: scoped.memberships,
    artist_track_orders: scoped.artistTrackOrders,
    services: scoped.services.map(normalizedCollectorState)
  };
  if (serviceId === "qq_music") {
    payload.qq_japan_chart = qqJapanChartReadModel(snapshot?.qqJapanChart, snapshot?.qqJapanChartIndex);
    payload.qq_anime_chart = qqAnimeChartReadModel(snapshot?.qqAnimeChart, snapshot?.qqAnimeChartIndex);
  }
  if (serviceId === "kkbox") payload.kkbox_japanese_chart = chartHistoryReadModel(snapshot?.kkboxJapaneseChart);
  if (serviceId === "kugou_music") {
    payload.kugou_japan_chart = kugouJapanChartReadModel(snapshot?.kugouJapanChart);
    payload.kugou_acg_chart = qqJapanChartReadModel(snapshot?.kugouAcgChart, snapshot?.kugouAcgChartIndex);
  }
  return payload;
}
__name(musicServiceReadModelPayload, "musicServiceReadModelPayload");
async function r2Json(r2, key) {
  if (typeof r2?.get !== "function") return null;
  const object = await r2.get(key);
  if (!object) return null;
  try {
    if (typeof object.json === "function") return await object.json();
    if (typeof object.text === "function") return JSON.parse(await object.text());
  } catch {
    return null;
  }
  return null;
}
__name(r2Json, "r2Json");
async function materializedPayloadAtKey(r2, modelKey, serviceId) {
  const response = await loadMaterializedResponse(r2, modelKey);
  if (!response?.ok) return null;
  try {
    const payload = await response.json();
    if (!payload || payload.service !== serviceId) return null;
    return { response, payload };
  } catch {
    return null;
  }
}
__name(materializedPayloadAtKey, "materializedPayloadAtKey");
async function existingMaterializedPayload(r2, modelKey) {
  const serviceId = modelKey.startsWith(MUSIC_SERVICE_READ_MODEL_PREFIX) ? modelKey.slice(MUSIC_SERVICE_READ_MODEL_PREFIX.length) : "";
  if (!serviceId) return null;
  const current = await materializedPayloadAtKey(r2, modelKey, serviceId);
  if (current) return current;
  return materializedPayloadAtKey(r2, `${LEGACY_MUSIC_SERVICE_READ_MODEL_PREFIX}${serviceId}`, serviceId);
}
__name(existingMaterializedPayload, "existingMaterializedPayload");
function usableCollectorSnapshot(snapshot, service) {
  return Number(snapshot?.version) === 1 && snapshot?.service === service && positiveTime(snapshot?.updated_at) > 0 && snapshot?.state?.service === service && Array.isArray(snapshot?.tracks);
}
__name(usableCollectorSnapshot, "usableCollectorSnapshot");
async function hydrateServicePayload(env, baseSnapshot, service, generatedAt, providedCollectorSnapshot = void 0) {
  const serviceId = String(service || "").trim();
  const r2 = env?.PAGES_RESPONSE_R2;
  const collectorSnapshot = providedCollectorSnapshot === void 0 && typeof r2?.get === "function" ? await r2Json(r2, regionalSnapshotKey(serviceId)) : providedCollectorSnapshot;
  const hasCollectorSnapshot = usableCollectorSnapshot(collectorSnapshot, serviceId);
  let payload = musicServiceReadModelPayload(hasCollectorSnapshot ? {} : baseSnapshot || {}, serviceId, generatedAt);
  if (hasCollectorSnapshot) payload = mergeRegionalR2Snapshot(payload, collectorSnapshot);
  payload.read_model_version = MUSIC_SERVICE_READ_MODEL_VERSION;
  payload.service = serviceId;
  const extraTimes = [hasCollectorSnapshot ? collectorSnapshot.updated_at : null];
  if (typeof r2?.get === "function") {
    if (serviceId === "qq_music") {
      const [japanView, japanIndex, animeView, animeIndex] = await Promise.all([
        r2Json(r2, QQ_JAPAN_HISTORY_VIEW_KEY),
        r2Json(r2, QQ_JAPAN_HISTORY_INDEX_KEY),
        r2Json(r2, QQ_ANIME_HISTORY_VIEW_KEY),
        r2Json(r2, QQ_ANIME_HISTORY_INDEX_KEY)
      ]);
      payload.qq_japan_chart = qqJapanChartReadModel(japanView, japanIndex);
      payload.qq_anime_chart = qqAnimeChartReadModel(animeView, animeIndex);
      extraTimes.push(japanView?.updated_at, japanIndex?.updated_at, animeView?.updated_at, animeIndex?.updated_at);
    } else if (serviceId === "kkbox") {
      const view = await r2Json(r2, KKBOX_JAPANESE_HISTORY_VIEW_KEY);
      payload.kkbox_japanese_chart = chartHistoryReadModel(view);
      extraTimes.push(view?.updated_at);
    } else if (serviceId === "kugou_music") {
      const [japanView, acgView, acgIndex] = await Promise.all([
        r2Json(r2, KUGOU_JAPAN_CHART_HISTORY_VIEW_KEY),
        r2Json(r2, KUGOU_ACG_HISTORY_VIEW_KEY),
        r2Json(r2, KUGOU_ACG_HISTORY_INDEX_KEY)
      ]);
      payload.kugou_japan_chart = kugouJapanChartReadModel(japanView);
      payload.kugou_acg_chart = qqJapanChartReadModel(acgView, acgIndex);
      extraTimes.push(japanView?.updated_at, acgView?.updated_at, acgIndex?.updated_at);
    }
  }
  payload.source_updated_at = maximumTime([payload.source_updated_at, ...extraTimes]);
  payload.updated_at = Number(generatedAt) || Date.now();
  return payload;
}
__name(hydrateServicePayload, "hydrateServicePayload");
function unchangedReadModel(existing, payload) {
  return existing?.payload?.read_model_version === MUSIC_SERVICE_READ_MODEL_VERSION && Number(existing.payload.source_updated_at || 0) === Number(payload.source_updated_at || 0);
}
__name(unchangedReadModel, "unchangedReadModel");
async function publishMusicServiceReadModels(env, services = MUSIC_SERVICE_READ_MODEL_SERVICES, updatedAt = Date.now(), dependencies = {}) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (typeof r2?.put !== "function") throw new Error("PAGES_RESPONSE_R2 binding is unavailable");
  const selected = [...new Set((services || []).map((value) => String(value || "").trim()).filter(Boolean))];
  for (const service of selected) musicServiceReadModelKey(service);
  if (!selected.length) return { storage: "r2-split", models: 0, written: 0, skipped: 0, results: [] };
  const save = dependencies.saveR2Response || saveMaterializedR2Response;
  const collectorSnapshots = /* @__PURE__ */ new Map();
  if (typeof r2.get === "function") {
    await Promise.all(selected.map(async (service) => {
      collectorSnapshots.set(service, await r2Json(r2, regionalSnapshotKey(service)));
    }));
  }
  const missingServices = selected.filter((service) => !usableCollectorSnapshot(collectorSnapshots.get(service), service));
  const fallbackSnapshots = /* @__PURE__ */ new Map();
  let aggregateSnapshot = null;
  if (missingServices.length) {
    if (typeof dependencies.loadServiceReadModel === "function") {
      await Promise.all(missingServices.map(async (service) => {
        fallbackSnapshots.set(service, await dependencies.loadServiceReadModel(env?.OTHER_DB, service));
      }));
    } else if (typeof dependencies.loadReadModel === "function") {
      aggregateSnapshot = await dependencies.loadReadModel(env?.OTHER_DB);
    } else {
      await Promise.all(missingServices.map(async (service) => {
        fallbackSnapshots.set(service, await loadMusicServiceReadModel(env?.OTHER_DB, service));
      }));
    }
  }
  const results = [];
  for (const service of selected) {
    const modelKey = musicServiceReadModelKey(service);
    const baseSnapshot = fallbackSnapshots.get(service) || aggregateSnapshot;
    const payload = await hydrateServicePayload(
      env,
      baseSnapshot,
      service,
      updatedAt,
      collectorSnapshots.get(service)
    );
    const existing = typeof r2.get === "function" ? await existingMaterializedPayload(r2, modelKey) : null;
    if (unchangedReadModel(existing, payload)) {
      results.push({
        service,
        model_key: modelKey,
        updated_at: Number(existing.payload.updated_at) || Number(existing.response?.headers?.get("x-materialized-at")) || 0,
        source_updated_at: payload.source_updated_at,
        skipped: true,
        artists: existing.payload.artists?.length || 0,
        tracks: existing.payload.tracks?.length || 0,
        releases: existing.payload.releases?.length || 0,
        playlists: existing.payload.playlists?.length || 0,
        playlist_memberships: existing.payload.playlist_memberships?.length || 0
      });
      continue;
    }
    const body = JSON.stringify(payload);
    const saved = await save(
      r2,
      modelKey,
      body,
      200,
      JSON_HEADERS,
      payload.updated_at,
      MUSIC_SERVICE_READ_MODEL_CADENCE_SECONDS
    );
    if (!saved) throw new Error(`music service R2 read model write failed: ${service}`);
    results.push({
      service,
      model_key: modelKey,
      updated_at: payload.updated_at,
      source_updated_at: payload.source_updated_at,
      skipped: false,
      ...saved,
      artists: payload.artists.length,
      tracks: payload.tracks.length,
      releases: payload.releases.length,
      playlists: payload.playlists.length,
      playlist_memberships: payload.playlist_memberships.length
    });
  }
  const written = results.filter((row) => !row.skipped).length;
  return {
    storage: "r2-split",
    models: results.length,
    written,
    skipped: results.length - written,
    d1_fallback: missingServices.length > 0,
    d1_fallback_services: missingServices,
    results
  };
}
__name(publishMusicServiceReadModels, "publishMusicServiceReadModels");
async function publishMusicServiceReadModel(env, service, updatedAt = Date.now(), dependencies = {}) {
  const published = await publishMusicServiceReadModels(env, [service], updatedAt, dependencies);
  return published.results[0] || null;
}
__name(publishMusicServiceReadModel, "publishMusicServiceReadModel");
function publishAllMusicServiceReadModels(env, updatedAt = Date.now(), dependencies = {}) {
  return publishMusicServiceReadModels(env, MUSIC_SERVICE_READ_MODEL_SERVICES, updatedAt, dependencies);
}
__name(publishAllMusicServiceReadModels, "publishAllMusicServiceReadModels");

// src/regional-music-youtube-music.js
var YOUTUBE_MUSIC_SERVICE = "youtube_music";
var YOUTUBE_MUSIC_ARTIST_FILTER = "EgWKAQIgAWoMEA4QChADEAQQCRAF";
var YTM_ROOT = "https://music.youtube.com";
var YTM_API = `${YTM_ROOT}/youtubei/v1`;
var YOUTUBE_ROOT = "https://www.youtube.com";
var YTM_USER_AGENT = "Mozilla/5.0 compatible; skrzk-pages-collector/1.0";
var YOUTUBE_MUSIC_MAX_CONTINUATION_PAGES = 100;
var YOUTUBE_CHANNEL_FALLBACKS = Object.freeze({
  aobazaka46: Object.freeze({
    handle: "@aobazaka46SMEJ",
    url: `${YOUTUBE_ROOT}/@aobazaka46SMEJ`
  })
});
function walk(value, visitor) {
  if (!value || typeof value !== "object") return true;
  if (visitor(value) === false) return false;
  if (Array.isArray(value)) {
    for (const item of value) if (!walk(item, visitor)) return false;
    return true;
  }
  for (const item of Object.values(value)) if (!walk(item, visitor)) return false;
  return true;
}
__name(walk, "walk");
function firstObjectByKey(value, key) {
  let found = null;
  walk(value, (node) => {
    if (found) return false;
    if (Array.isArray(node)) return void 0;
    if (node[key] && typeof node[key] === "object") found = node[key];
    return void 0;
  });
  return found;
}
__name(firstObjectByKey, "firstObjectByKey");
function firstValueByKey(value, key) {
  let found = null;
  walk(value, (node) => {
    if (found !== null) return false;
    if (Array.isArray(node)) return void 0;
    if (Object.hasOwn(node, key) && node[key] != null) found = node[key];
    return void 0;
  });
  return found;
}
__name(firstValueByKey, "firstValueByKey");
function runsText(value) {
  const runs = value?.runs;
  if (!Array.isArray(runs)) return "";
  return runs.map((run) => String(run?.text || "")).join("").trim();
}
__name(runsText, "runsText");
function textValue(value) {
  if (typeof value === "string") return value.trim();
  if (!value || typeof value !== "object") return "";
  if (typeof value.simpleText === "string") return value.simpleText.trim();
  return runsText(value);
}
__name(textValue, "textValue");
function firstFlexText(renderer, index = 0) {
  const column = renderer?.flexColumns?.[index]?.musicResponsiveListItemFlexColumnRenderer;
  return runsText(column?.text);
}
__name(firstFlexText, "firstFlexText");
function allRendererText(renderer) {
  const parts = [];
  walk(renderer, (node) => {
    if (!Array.isArray(node?.runs)) return;
    for (const run of node.runs) if (run?.text) parts.push(String(run.text));
  });
  return parts.join(" ").replace(/\s+/g, " ").trim();
}
__name(allRendererText, "allRendererText");
function browseIdFrom(value) {
  const endpoint = firstObjectByKey(value, "browseEndpoint");
  return endpoint?.browseId || null;
}
__name(browseIdFrom, "browseIdFrom");
function videoIdFrom(value) {
  if (value?.playlistItemData?.videoId) return value.playlistItemData.videoId;
  const direct = firstValueByKey(value, "videoId");
  return typeof direct === "string" && direct ? direct : null;
}
__name(videoIdFrom, "videoIdFrom");
function countFromText(value) {
  const match = String(value || "").replace(/\u00a0/g, " ").match(/([0-9][0-9,.]*\s*[KMB]?)/i);
  if (!match) return null;
  return parseCompactCount(match[1].replace(/\s+/g, ""));
}
__name(countFromText, "countFromText");
function playCountTextValue(value) {
  const text2 = textValue(value).replace(/\u00a0/g, " ").trim();
  if (!text2 || /\d+:\d{2}/.test(text2)) return null;
  const labeled = text2.match(/([0-9][0-9,.]*\s*[KMB]?)\s*(?:plays?|views?)\b/i);
  const standalone = text2.match(/^([0-9][0-9,.]*\s*[KMB]?)$/i);
  const raw = labeled?.[1] || standalone?.[1] || "";
  return raw ? parseCompactCount(raw.replace(/\s+/g, "")) : null;
}
__name(playCountTextValue, "playCountTextValue");
function playCountFromRenderer(renderer) {
  const flex = Array.isArray(renderer?.flexColumns) ? renderer.flexColumns : [];
  for (let index = 2; index < flex.length; index += 1) {
    const column = flex[index]?.musicResponsiveListItemFlexColumnRenderer;
    const count2 = playCountTextValue(column?.text);
    if (count2 !== null) return count2;
  }
  for (const item of renderer?.fixedColumns || []) {
    const column = item?.musicResponsiveListItemFixedColumnRenderer;
    const count2 = playCountTextValue(column?.text);
    if (count2 !== null) return count2;
  }
  return null;
}
__name(playCountFromRenderer, "playCountFromRenderer");
function clientVersion(observedAt) {
  const date = new Date(Number(observedAt) || Date.now()).toISOString().slice(0, 10).replaceAll("-", "");
  return `1.${date}.01.00`;
}
__name(clientVersion, "clientVersion");
function context(observedAt) {
  return {
    context: {
      client: {
        clientName: "WEB_REMIX",
        clientVersion: clientVersion(observedAt),
        hl: "en",
        gl: "JP"
      },
      user: {}
    }
  };
}
__name(context, "context");
function parseYouTubeMusicVisitorData(html) {
  const source = String(html || "");
  const matches = source.matchAll(/ytcfg\.set\s*\(\s*({.+?})\s*\)\s*;/g);
  for (const match of matches) {
    try {
      const config = JSON.parse(match[1]);
      const visitorData = String(config?.VISITOR_DATA || "").trim();
      if (visitorData) return visitorData;
    } catch {
    }
  }
  return null;
}
__name(parseYouTubeMusicVisitorData, "parseYouTubeMusicVisitorData");
function extractJsonObjectAfterMarker(source, marker) {
  const markerIndex = source.indexOf(marker);
  if (markerIndex < 0) return null;
  const start = source.indexOf("{", markerIndex + marker.length);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, index + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}
__name(extractJsonObjectAfterMarker, "extractJsonObjectAfterMarker");
function initialYouTubeData(html) {
  const source = String(html || "");
  for (const marker of ["var ytInitialData =", 'window["ytInitialData"] =', "ytInitialData ="]) {
    const parsed = extractJsonObjectAfterMarker(source, marker);
    if (parsed) return parsed;
  }
  return null;
}
__name(initialYouTubeData, "initialYouTubeData");
function regexJsonString(source, key) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = String(source || "").match(new RegExp(`"${escapedKey}"\\s*:\\s*"([^"\\\\]*(?:\\\\.[^"\\\\]*)*)"`));
  if (!match) return "";
  try {
    return JSON.parse(`"${match[1]}"`);
  } catch {
    return match[1];
  }
}
__name(regexJsonString, "regexJsonString");
function fallbackIdentityMatches(name, canonicalArtist) {
  const artist = YOUTUBE_MUSIC_ARTISTS[canonicalArtist];
  if (!artist) return false;
  const normalized = normalizeArtistAlias(name);
  if (artist.aliases.some((alias) => normalized === normalizeArtistAlias(alias))) return true;
  return canonicalArtist === "aobazaka46" && (normalized.includes("aobazaka46") || normalized.includes(normalizeArtistAlias("\u9752\u8449\u574246")));
}
__name(fallbackIdentityMatches, "fallbackIdentityMatches");
function parsePublicYouTubeChannelPage(html, canonicalArtist) {
  const source = String(html || "");
  const data = initialYouTubeData(source);
  const metadata = data ? firstObjectByKey(data, "channelMetadataRenderer") : null;
  const channelId = String(
    metadata?.externalId || (data ? firstValueByKey(data, "channelId") : "") || regexJsonString(source, "externalId") || regexJsonString(source, "channelId") || ""
  ).trim();
  const name = String(
    metadata?.title || (data ? firstValueByKey(data, "channelName") : "") || regexJsonString(source, "channelName") || regexJsonString(source, "title") || YOUTUBE_MUSIC_ARTISTS[canonicalArtist]?.displayName || ""
  ).trim();
  if (!fallbackIdentityMatches(name, canonicalArtist)) {
    throw new Error(`YouTube channel identity mismatch: ${name || "unknown"}`);
  }
  const subscriberValue = data ? firstValueByKey(data, "subscriberCountText") : null;
  const viewCountValue = data ? firstValueByKey(data, "viewCountText") || firstValueByKey(data, "viewCount") : null;
  const rawSubscriberText = textValue(subscriberValue) || regexJsonString(source, "subscriberCountText");
  const rawViewText = textValue(viewCountValue) || regexJsonString(source, "viewCountText");
  return {
    name: YOUTUBE_MUSIC_ARTISTS[canonicalArtist]?.displayName || name,
    channelId: channelId.startsWith("UC") ? channelId : null,
    subscribers: countFromText(rawSubscriberText),
    totalViews: countFromText(rawViewText)
  };
}
__name(parsePublicYouTubeChannelPage, "parsePublicYouTubeChannelPage");
async function fetchVisitorData(fetchImpl) {
  try {
    const response = await fetchImpl(YTM_ROOT, {
      headers: {
        accept: "text/html,application/xhtml+xml",
        "user-agent": YTM_USER_AGENT
      }
    });
    if (!response.ok) return null;
    return parseYouTubeMusicVisitorData(await response.text());
  } catch {
    return null;
  }
}
__name(fetchVisitorData, "fetchVisitorData");
async function fetchPublicYouTubeFallback(fetchImpl, canonicalArtist) {
  const fallback = YOUTUBE_CHANNEL_FALLBACKS[canonicalArtist];
  if (!fallback) return null;
  const response = await fetchImpl(`${fallback.url}/about?hl=en&gl=JP`, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "accept-language": "en-US,en;q=0.9,ja;q=0.8",
      "user-agent": YTM_USER_AGENT
    }
  });
  if (!response.ok) throw new Error(`YouTube channel HTTP ${response.status} for ${fallback.handle}`);
  const parsed = parsePublicYouTubeChannelPage(await response.text(), canonicalArtist);
  return {
    ...parsed,
    serviceArtistId: parsed.channelId || fallback.handle,
    profileUrl: fallback.url
  };
}
__name(fetchPublicYouTubeFallback, "fetchPublicYouTubeFallback");
async function requestYtm(fetchImpl, endpoint, body, observedAt, visitorData = null) {
  const headers = {
    accept: "*/*",
    "content-type": "application/json",
    origin: YTM_ROOT,
    referer: `${YTM_ROOT}/`,
    "user-agent": YTM_USER_AGENT
  };
  if (visitorData) headers["x-goog-visitor-id"] = visitorData;
  const response = await fetchImpl(`${YTM_API}/${endpoint}?alt=json`, {
    method: "POST",
    headers,
    body: JSON.stringify({ ...context(observedAt), ...body })
  });
  if (!response.ok) throw new Error(`YouTube Music ${endpoint} HTTP ${response.status}`);
  return response.json();
}
__name(requestYtm, "requestYtm");
var normalizedAliasesCache = /* @__PURE__ */ new WeakMap();
function normalizedAliases(artist) {
  let aliases = normalizedAliasesCache.get(artist);
  if (!aliases) {
    aliases = artist.aliases.map((alias) => normalizeArtistAlias(alias));
    normalizedAliasesCache.set(artist, aliases);
  }
  return aliases;
}
__name(normalizedAliases, "normalizedAliases");
function exactArtistName(value, artist) {
  const normalized = normalizeArtistAlias(value);
  return normalizedAliases(artist).some((alias) => alias === normalized);
}
__name(exactArtistName, "exactArtistName");
function parseYouTubeMusicArtistSearch(payload, canonicalArtist) {
  const artist = YOUTUBE_MUSIC_ARTISTS[canonicalArtist];
  if (!artist) return null;
  let match = null;
  walk(payload, (node) => {
    if (match) return false;
    const renderer = node?.musicResponsiveListItemRenderer;
    if (!renderer) return void 0;
    const name = firstFlexText(renderer, 0);
    const browseId = renderer?.navigationEndpoint?.browseEndpoint?.browseId || browseIdFrom(renderer);
    if (browseId && exactArtistName(name, artist)) match = { browseId, name };
    return void 0;
  });
  return match;
}
__name(parseYouTubeMusicArtistSearch, "parseYouTubeMusicArtistSearch");
function parseRelease(renderer) {
  const browseId = renderer?.navigationEndpoint?.browseEndpoint?.browseId || browseIdFrom(renderer);
  if (!browseId?.startsWith("MPRE")) return null;
  const title = runsText(renderer?.title);
  if (!title) return null;
  const subtitle = runsText(renderer?.subtitle);
  const yearMatch = subtitle.match(/\b(19|20)\d{2}\b/);
  let releaseType = "unknown";
  if (/\bsingle\b/i.test(subtitle)) releaseType = "single";
  else if (/\bep\b/i.test(subtitle)) releaseType = "ep";
  else if (/\balbum\b/i.test(subtitle)) releaseType = "album";
  return {
    service_release_id: browseId,
    title,
    release_type: releaseType,
    release_year: yearMatch ? Number(yearMatch[0]) : null,
    release_url: `${YTM_ROOT}/browse/${encodeURIComponent(browseId)}`
  };
}
__name(parseRelease, "parseRelease");
function albumNameFromRenderer(renderer) {
  let album = null;
  walk(renderer?.flexColumns?.[1], (node) => {
    if (album || !Array.isArray(node?.runs)) return;
    for (const run of node.runs) {
      const browseId = run?.navigationEndpoint?.browseEndpoint?.browseId;
      if (browseId?.startsWith("MPRE") && run?.text) {
        album = String(run.text).trim();
        break;
      }
    }
  });
  return album;
}
__name(albumNameFromRenderer, "albumNameFromRenderer");
function parseTrack(renderer, canonicalArtist) {
  const videoId = videoIdFrom(renderer);
  const title = firstFlexText(renderer, 0);
  if (!videoId || !title) return null;
  const musicVideoType = firstValueByKey(renderer, "musicVideoType");
  if (musicVideoType && musicVideoType !== "MUSIC_VIDEO_TYPE_ATV") return null;
  const artist = YOUTUBE_MUSIC_ARTISTS[canonicalArtist];
  const text2 = allRendererText(renderer);
  if (artist) {
    const normalizedText = normalizeArtistAlias(text2);
    if (!normalizedAliases(artist).some((alias) => normalizedText.includes(alias))) return null;
  }
  return {
    service_track_id: videoId,
    title,
    album_name: albumNameFromRenderer(renderer),
    track_url: `${YTM_ROOT}/watch?v=${encodeURIComponent(videoId)}`,
    plays: playCountFromRenderer(renderer)
  };
}
__name(parseTrack, "parseTrack");
function trackRowsFromPayload(payload, canonicalArtist) {
  const tracks = [];
  const seen = /* @__PURE__ */ new Set();
  walk(payload, (node) => {
    const renderer = node?.musicResponsiveListItemRenderer;
    if (!renderer) return;
    const track = parseTrack(renderer, canonicalArtist);
    if (!track || seen.has(track.service_track_id)) return;
    seen.add(track.service_track_id);
    tracks.push(track);
  });
  return tracks;
}
__name(trackRowsFromPayload, "trackRowsFromPayload");
function continuationTokenFromPayload(payload) {
  let token = null;
  walk(payload, (node) => {
    if (token) return false;
    if (Array.isArray(node)) return void 0;
    const renderer = node?.continuationItemRenderer;
    const command = renderer?.continuationEndpoint?.continuationCommand;
    if (command?.token && (!command.request || command.request === "CONTINUATION_REQUEST_TYPE_BROWSE")) {
      token = String(command.token);
      return false;
    }
    const next = node?.nextContinuationData?.continuation;
    if (next) token = String(next);
    return void 0;
  });
  return token;
}
__name(continuationTokenFromPayload, "continuationTokenFromPayload");
function parseYouTubeMusicTrackPage(payload, canonicalArtist) {
  return {
    tracks: trackRowsFromPayload(payload, canonicalArtist),
    continuationToken: continuationTokenFromPayload(payload)
  };
}
__name(parseYouTubeMusicTrackPage, "parseYouTubeMusicTrackPage");
function songsBrowseIdFromShelf(renderer) {
  const title = runsText(renderer?.title).toLocaleLowerCase("en-US");
  const browseId = renderer?.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || browseIdFrom(renderer?.title);
  if (!browseId?.startsWith("VL")) return null;
  return /\bsongs?\b/.test(title) ? browseId : null;
}
__name(songsBrowseIdFromShelf, "songsBrowseIdFromShelf");
function mergeFullTrackList(fullTracks, artistPageTracks) {
  const artistPageById = new Map(artistPageTracks.map((track) => [track.service_track_id, track]));
  const merged = [];
  const seen = /* @__PURE__ */ new Set();
  for (const track of fullTracks) {
    const fallback = artistPageById.get(track.service_track_id) || {};
    merged.push({
      ...fallback,
      ...track,
      album_name: track.album_name ?? fallback.album_name ?? null,
      plays: track.plays ?? fallback.plays ?? null
    });
    seen.add(track.service_track_id);
  }
  for (const track of artistPageTracks) {
    if (!seen.has(track.service_track_id)) merged.push(track);
  }
  return merged;
}
__name(mergeFullTrackList, "mergeFullTrackList");
async function fetchAllArtistTracks(fetchImpl, songsBrowseId, canonicalArtist, observedAt, visitorData) {
  let payload = await requestYtm(fetchImpl, "browse", { browseId: songsBrowseId }, observedAt, visitorData);
  const byId = /* @__PURE__ */ new Map();
  const order = [];
  const seenTokens = /* @__PURE__ */ new Set();
  for (let pageIndex = 0; pageIndex < YOUTUBE_MUSIC_MAX_CONTINUATION_PAGES; pageIndex += 1) {
    const parsed = parseYouTubeMusicTrackPage(payload, canonicalArtist);
    for (const track of parsed.tracks) {
      const previous = byId.get(track.service_track_id);
      if (!previous) order.push(track.service_track_id);
      byId.set(track.service_track_id, {
        ...previous,
        ...track,
        album_name: track.album_name ?? previous?.album_name ?? null,
        plays: track.plays ?? previous?.plays ?? null
      });
    }
    const token = parsed.continuationToken;
    if (!token) return order.map((id) => byId.get(id));
    if (seenTokens.has(token)) throw new Error("YouTube Music songs continuation repeated");
    seenTokens.add(token);
    payload = await requestYtm(fetchImpl, "browse", { continuation: token }, observedAt, visitorData);
  }
  throw new Error(`YouTube Music songs exceeded ${YOUTUBE_MUSIC_MAX_CONTINUATION_PAGES} continuation pages`);
}
__name(fetchAllArtistTracks, "fetchAllArtistTracks");
function parsePlaylistShelf(renderer) {
  const title = runsText(renderer?.title);
  const browseId = renderer?.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || browseIdFrom(renderer?.title);
  if (!browseId?.startsWith("VL")) return null;
  const servicePlaylistId = browseId.slice(2);
  const trackIds = [];
  for (const item of renderer?.contents || []) {
    const row = item?.musicResponsiveListItemRenderer;
    const videoId = row ? videoIdFrom(row) : null;
    if (videoId) trackIds.push(videoId);
  }
  return {
    service_playlist_id: servicePlaylistId,
    playlist_name: title || "Artist songs",
    playlist_url: `${YTM_ROOT}/playlist?list=${encodeURIComponent(servicePlaylistId)}`,
    playlist_type: "official",
    owner_name: "YouTube Music",
    trackIds
  };
}
__name(parsePlaylistShelf, "parsePlaylistShelf");
function parseYouTubeMusicArtistPage(payload, canonicalArtist) {
  const artist = YOUTUBE_MUSIC_ARTISTS[canonicalArtist];
  const header = payload?.header?.musicImmersiveHeaderRenderer || firstObjectByKey(payload, "musicImmersiveHeaderRenderer");
  if (!header) throw new Error("YouTube Music artist header missing");
  const name = runsText(header.title);
  if (!artist || !exactArtistName(name, artist)) throw new Error(`YouTube Music artist identity mismatch: ${name || "unknown"}`);
  const subscription = header?.subscriptionButton?.subscribeButtonRenderer || {};
  const monthlyAudience = countFromText(runsText(header?.monthlyListenerCount));
  const subscribers = countFromText(runsText(subscription?.subscriberCountText));
  const descriptionShelf = firstObjectByKey(payload, "musicDescriptionShelfRenderer");
  const totalViews = countFromText(runsText(descriptionShelf?.subheader));
  const tracks = [];
  const seenTracks = /* @__PURE__ */ new Set();
  const releases = [];
  const seenReleases = /* @__PURE__ */ new Set();
  const playlists = [];
  const seenPlaylists = /* @__PURE__ */ new Set();
  let songsBrowseId = null;
  walk(payload, (node) => {
    const list = node?.musicResponsiveListItemRenderer;
    if (list) {
      const track = parseTrack(list, canonicalArtist);
      if (track && !seenTracks.has(track.service_track_id)) {
        seenTracks.add(track.service_track_id);
        tracks.push(track);
      }
    }
    const twoRow = node?.musicTwoRowItemRenderer;
    if (twoRow) {
      const release = parseRelease(twoRow);
      if (release && !seenReleases.has(release.service_release_id)) {
        seenReleases.add(release.service_release_id);
        releases.push(release);
      }
    }
    const shelf = node?.musicShelfRenderer;
    if (shelf) {
      songsBrowseId ||= songsBrowseIdFromShelf(shelf);
      const playlist = parsePlaylistShelf(shelf);
      if (playlist && !seenPlaylists.has(playlist.service_playlist_id)) {
        seenPlaylists.add(playlist.service_playlist_id);
        playlists.push(playlist);
      }
    }
  });
  return {
    name,
    channelId: subscription.channelId || null,
    subscribers,
    monthlyAudience,
    totalViews,
    songsBrowseId,
    tracks,
    releases,
    playlists
  };
}
__name(parseYouTubeMusicArtistPage, "parseYouTubeMusicArtistPage");
function profileUrl(browseId) {
  return browseId?.startsWith("UC") ? `${YTM_ROOT}/channel/${encodeURIComponent(browseId)}` : `${YTM_ROOT}/browse/${encodeURIComponent(browseId)}`;
}
__name(profileUrl, "profileUrl");
async function saveFallbackArtist(env, canonicalArtist, observedAt, fetchImpl) {
  const fallback = await fetchPublicYouTubeFallback(fetchImpl, canonicalArtist);
  if (!fallback) return false;
  await saveRegionalArtist(env, {
    service: YOUTUBE_MUSIC_SERVICE,
    canonical_artist: canonicalArtist,
    service_artist_id: fallback.serviceArtistId,
    display_name: fallback.name,
    profile_url: fallback.profileUrl,
    followers: fallback.subscribers,
    monthly_audience: null,
    total_views: fallback.totalViews,
    observed_at: observedAt
  });
  return true;
}
__name(saveFallbackArtist, "saveFallbackArtist");
async function collectYouTubeMusic(env, observedAt = Date.now(), fetchImpl = fetch, options = {}) {
  const failures = [];
  let artists = 0;
  let tracks = 0;
  let releases = 0;
  let playlists = 0;
  let memberships = 0;
  const visitorData = await fetchVisitorData(fetchImpl);
  const selectedArtists = options.canonicalArtist ? [[options.canonicalArtist, YOUTUBE_MUSIC_ARTISTS[options.canonicalArtist]]].filter(([, artist]) => artist) : Object.entries(YOUTUBE_MUSIC_ARTISTS);
  if (!selectedArtists.length) throw new Error(`unknown YouTube Music artist: ${options.canonicalArtist}`);
  for (const [canonicalArtist, artist] of selectedArtists) {
    try {
      const search = await requestYtm(fetchImpl, "search", {
        query: artist.displayName,
        params: YOUTUBE_MUSIC_ARTIST_FILTER
      }, observedAt, visitorData);
      const identity = parseYouTubeMusicArtistSearch(search, canonicalArtist);
      if (!identity?.browseId) {
        if (await saveFallbackArtist(env, canonicalArtist, observedAt, fetchImpl)) {
          artists += 1;
          continue;
        }
        throw new Error(`exact artist search result missing for ${artist.displayName}`);
      }
      const page = await requestYtm(fetchImpl, "browse", { browseId: identity.browseId }, observedAt, visitorData);
      const parsed = parseYouTubeMusicArtistPage(page, canonicalArtist);
      await saveRegionalArtist(env, {
        service: YOUTUBE_MUSIC_SERVICE,
        canonical_artist: canonicalArtist,
        service_artist_id: identity.browseId,
        display_name: parsed.name,
        profile_url: profileUrl(identity.browseId),
        followers: parsed.subscribers,
        monthly_audience: parsed.monthlyAudience,
        total_views: parsed.totalViews,
        observed_at: observedAt
      });
      artists += 1;
      const artistPageRanks = new Map(
        parsed.tracks.map((track, index) => [track.service_track_id, index + 1])
      );
      let artistTracks = parsed.tracks;
      if (parsed.songsBrowseId) {
        try {
          const fullTracks = await fetchAllArtistTracks(
            fetchImpl,
            parsed.songsBrowseId,
            canonicalArtist,
            observedAt,
            visitorData
          );
          if (!fullTracks.length) throw new Error("YouTube Music full songs playlist returned no tracks");
          artistTracks = mergeFullTrackList(fullTracks, parsed.tracks);
          const songsPlaylistId = parsed.songsBrowseId.slice(2);
          const songsPlaylist = parsed.playlists.find((item) => item.service_playlist_id === songsPlaylistId);
          const fullTrackIds = artistTracks.map((track) => track.service_track_id);
          if (songsPlaylist) {
            songsPlaylist.trackIds = fullTrackIds;
          } else {
            parsed.playlists.push({
              service_playlist_id: songsPlaylistId,
              playlist_name: "Songs",
              playlist_url: `${YTM_ROOT}/playlist?list=${encodeURIComponent(songsPlaylistId)}`,
              playlist_type: "official",
              owner_name: "YouTube Music",
              trackIds: fullTrackIds
            });
          }
        } catch (error) {
          failures.push({
            canonical_artist: canonicalArtist,
            stage: "full_songs",
            error: String(error?.message || error)
          });
        }
      }
      for (const track of artistTracks) {
        const popularityRank = artistPageRanks.get(track.service_track_id) || null;
        await saveRegionalTrack(env, {
          service: YOUTUBE_MUSIC_SERVICE,
          service_artist_id: identity.browseId,
          canonical_artist: canonicalArtist,
          observed_at: observedAt,
          ...track,
          popularity_rank: popularityRank,
          popularity_rank_source: popularityRank ? "artist_page_order" : void 0
        });
        tracks += 1;
      }
      for (const release of parsed.releases) {
        await saveRegionalRelease(env, {
          service: YOUTUBE_MUSIC_SERVICE,
          canonical_artist: canonicalArtist,
          observed_at: observedAt,
          ...release
        });
        releases += 1;
      }
      for (const playlist of parsed.playlists) {
        await saveRegionalPlaylist(env, {
          service: YOUTUBE_MUSIC_SERVICE,
          observed_at: observedAt,
          ...playlist
        });
        await saveRegionalPlaylistSnapshot(env, {
          service: YOUTUBE_MUSIC_SERVICE,
          service_playlist_id: playlist.service_playlist_id,
          item_count: playlist.trackIds.length,
          observed_at: observedAt
        });
        playlists += 1;
        for (const [index, serviceTrackId] of playlist.trackIds.entries()) {
          await saveRegionalPlaylistMembership(env, {
            service: YOUTUBE_MUSIC_SERVICE,
            service_playlist_id: playlist.service_playlist_id,
            service_track_id: serviceTrackId,
            position: index + 1,
            observed_at: observedAt
          });
          memberships += 1;
        }
      }
    } catch (error) {
      failures.push({ canonical_artist: canonicalArtist, error: String(error?.message || error) });
    }
  }
  const status = await finishRegionalCollection(env, {
    service: YOUTUBE_MUSIC_SERVICE,
    observedAt,
    failures,
    useful: artists + tracks + releases + playlists,
    counts: { artists, tracks, releases, playlists, memberships }
  });
  return { service: YOUTUBE_MUSIC_SERVICE, status, artists, tracks, releases, playlists, memberships, failures };
}
__name(collectYouTubeMusic, "collectYouTubeMusic");

// src/scheduled-crons.js
var YOUTUBE_MUSIC_DAILY_CRON = "0 15 * * *";
var REGIONAL_MUSIC_DAILY_CRON = "0 21 * * *";
var KKBOX_WEEKLY_CRON = "0 15 * * 5";
var QQ_WEEKLY_CRON = "0 9 * * 4";
var KUGOU_WEEKDAY_CRON = "30 2 * * 1-5";
var KUGOU_ACG_WEEKLY_CRON = "40 2 * * 3";
var QQ_TOPLIST_POLL_CRON = "30 9-21 * * 4";

// src/regional-music-entry.js
var REGIONAL_MUSIC_COLLECTOR_CONCURRENCY = 4;
var REGIONAL_MUSIC_COLLECTOR_TIMEOUT_MS = 9e4;
var REGIONAL_MUSIC_SERVICE_COLLECTORS_BY_ID = Object.freeze({
  youtube_music: collectYouTubeMusic,
  kkbox: collectKkbox,
  qq_music: collectQqMusic,
  kugou_music: collectKugouMusic
});
var REGIONAL_MUSIC_SERVICE_COLLECTORS = Object.freeze(
  REGIONAL_MUSIC_DAILY_SERVICES.map((service) => REGIONAL_MUSIC_SERVICE_COLLECTORS_BY_ID[service])
);
var YOUTUBE_MUSIC_DAILY_COLLECTORS = Object.freeze([
  collectYouTubeMusic
]);
var REGIONAL_MUSIC_DAILY_COLLECTORS = Object.freeze([
  ...YOUTUBE_MUSIC_DAILY_COLLECTORS,
  ...REGIONAL_MUSIC_SERVICE_COLLECTORS
]);
function collectorFetch(fetchImpl, signal) {
  return (input, init = {}) => {
    const upstreamSignal = init?.signal;
    const combinedSignal = upstreamSignal && typeof AbortSignal.any === "function" ? AbortSignal.any([signal, upstreamSignal]) : signal;
    return fetchImpl(input, { ...init, signal: combinedSignal });
  };
}
__name(collectorFetch, "collectorFetch");
async function collectWithIsolation(collect, env, observedAt, fetchImpl, timeoutMs = REGIONAL_MUSIC_COLLECTOR_TIMEOUT_MS) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`collector timed out after ${timeoutMs}ms`);
      error.name = "TimeoutError";
      controller.abort(error);
      reject(error);
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      collect(env, observedAt, collectorFetch(fetchImpl, controller.signal)),
      timeout
    ]);
  } catch (error) {
    return {
      service: collect.name,
      status: "error",
      error: String(error?.message || error)
    };
  } finally {
    clearTimeout(timer);
  }
}
__name(collectWithIsolation, "collectWithIsolation");
async function runRegionalMusicCollectors(collectors, env, observedAt, fetchImpl = fetch, concurrency = REGIONAL_MUSIC_COLLECTOR_CONCURRENCY, timeoutMs = REGIONAL_MUSIC_COLLECTOR_TIMEOUT_MS) {
  const list = Array.from(collectors || []);
  if (list.length === 0) return [];
  const workerCount = Math.min(
    list.length,
    Math.max(1, Math.floor(Number(concurrency) || REGIONAL_MUSIC_COLLECTOR_CONCURRENCY))
  );
  const collectorTimeoutMs = Math.max(1, Math.floor(Number(timeoutMs) || REGIONAL_MUSIC_COLLECTOR_TIMEOUT_MS));
  const results = new Array(list.length);
  let nextIndex = 0;
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIndex < list.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await collectWithIsolation(
        list[index],
        env,
        observedAt,
        fetchImpl,
        collectorTimeoutMs
      );
    }
  });
  await Promise.all(workers);
  return results;
}
__name(runRegionalMusicCollectors, "runRegionalMusicCollectors");
async function collectRegionalMusicService(service, env, scheduledTime, fetchImpl = fetch) {
  const collector = REGIONAL_MUSIC_SERVICE_COLLECTORS_BY_ID[String(service || "")];
  if (!collector) throw new Error(`unknown regional music service: ${service || "(empty)"}`);
  const observedAt = Number(scheduledTime) || Date.now();
  return collectWithIsolation(collector, env, observedAt, fetchImpl);
}
__name(collectRegionalMusicService, "collectRegionalMusicService");
async function collectAndPublish(collectors, env, scheduledTime, fetchImpl = fetch, event = "regional-music-daily-complete") {
  const observedAt = Number(scheduledTime) || Date.now();
  const results = await runRegionalMusicCollectors(
    collectors,
    env,
    observedAt,
    fetchImpl
  );
  try {
    const published = await publishAllMusicServiceReadModels(env, observedAt);
    results.push({ service: "regional-music-read-model", status: "ok", ...published });
  } catch (error) {
    results.push({
      service: "regional-music-read-model",
      status: "error",
      error: String(error?.message || error)
    });
  }
  console.log(JSON.stringify({ event, results }));
  return results;
}
__name(collectAndPublish, "collectAndPublish");
function collectorsForEnvironment(env) {
  return env?.REGIONAL_MUSIC_REGIONAL_ONLY === "1" ? REGIONAL_MUSIC_SERVICE_COLLECTORS : REGIONAL_MUSIC_DAILY_COLLECTORS;
}
__name(collectorsForEnvironment, "collectorsForEnvironment");
async function collectRegionalMusicDaily(env, scheduledTime, fetchImpl = fetch) {
  return collectAndPublish(
    collectorsForEnvironment(env),
    env,
    scheduledTime,
    fetchImpl
  );
}
__name(collectRegionalMusicDaily, "collectRegionalMusicDaily");
async function collectRegionalServicesDaily(env, scheduledTime, fetchImpl = fetch) {
  return collectAndPublish(
    REGIONAL_MUSIC_SERVICE_COLLECTORS,
    env,
    scheduledTime,
    fetchImpl,
    "regional-music-services-daily-complete"
  );
}
__name(collectRegionalServicesDaily, "collectRegionalServicesDaily");
async function collectYouTubeMusicDaily(env, scheduledTime, fetchImpl = fetch) {
  return collectAndPublish(
    YOUTUBE_MUSIC_DAILY_COLLECTORS,
    env,
    scheduledTime,
    fetchImpl,
    "youtube-music-daily-complete"
  );
}
__name(collectYouTubeMusicDaily, "collectYouTubeMusicDaily");
function scheduledCollectorForCron(cron) {
  if (cron === YOUTUBE_MUSIC_DAILY_CRON) return collectYouTubeMusicDaily;
  if (cron === REGIONAL_MUSIC_DAILY_CRON) return collectRegionalServicesDaily;
  return collectRegionalMusicDaily;
}
__name(scheduledCollectorForCron, "scheduledCollectorForCron");
function jstDayBounds(timestamp) {
  const snapshotDate = regionalMusicSnapshotDate(timestamp);
  const start = Date.parse(`${snapshotDate}T00:00:00+09:00`);
  return { snapshotDate, start, end: start + 24 * 60 * 60 * 1e3 };
}
__name(jstDayBounds, "jstDayBounds");
function resultRows(result) {
  return Array.isArray(result?.results) ? result.results : [];
}
__name(resultRows, "resultRows");
async function regionalMusicAttemptState(env, service, scheduledTime) {
  if (!env?.OTHER_DB?.prepare) throw new Error("OTHER_DB binding is required");
  return env.OTHER_DB.prepare(`SELECT service,status,last_attempt_at,last_success_at,last_error_class,last_error_message,entity_counts_json,updated_at
    FROM regional_music_collector_state
    WHERE service=? AND last_attempt_at=?
    LIMIT 1`).bind(String(service || ""), Number(scheduledTime) || 0).first();
}
__name(regionalMusicAttemptState, "regionalMusicAttemptState");
async function regionalMusicDailyCompletion(env, scheduledTime) {
  if (!env?.OTHER_DB?.prepare) throw new Error("OTHER_DB binding is required");
  const { snapshotDate, start, end } = jstDayBounds(scheduledTime);
  const placeholders = REGIONAL_MUSIC_DAILY_SERVICES.map(() => "?").join(",");
  const query = await env.OTHER_DB.prepare(`SELECT service,status,last_attempt_at
    FROM regional_music_collector_state
    WHERE service IN (${placeholders})
      AND last_attempt_at>=?
      AND last_attempt_at<?
    ORDER BY service`).bind(...REGIONAL_MUSIC_DAILY_SERVICES, start, end).all();
  const attempts = resultRows(query);
  return {
    snapshot_date: snapshotDate,
    completed_services: attempts.length,
    total_services: REGIONAL_MUSIC_DAILY_SERVICES.length,
    complete: attempts.length === REGIONAL_MUSIC_DAILY_SERVICES.length,
    statuses: Object.fromEntries(attempts.map((row) => [row.service, row.status]))
  };
}
__name(regionalMusicDailyCompletion, "regionalMusicDailyCompletion");
async function ensureRegionalMusicAttemptRecorded(env, service, scheduledTime, result) {
  const existing = await regionalMusicAttemptState(env, service, scheduledTime);
  if (existing) return existing;
  const status = ["ok", "degraded", "pending", "error"].includes(result?.status) ? result.status : "error";
  const error = result?.error || (Array.isArray(result?.failures) && result.failures.length ? JSON.stringify(result.failures).slice(0, 1e3) : null);
  const counts = {};
  for (const key of ["artists", "tracks", "releases", "playlists", "failures"]) {
    if (Number.isFinite(Number(result?.[key]))) counts[key] = Number(result[key]);
  }
  await saveRegionalCollectorState(env, {
    service,
    status,
    last_attempt_at: Number(scheduledTime) || Date.now(),
    last_success_at: status === "ok" || status === "degraded" ? Number(scheduledTime) || Date.now() : null,
    last_error_class: status === "error" ? "collection_error" : null,
    last_error_message: error,
    entity_counts: counts,
    updated_at: Number(scheduledTime) || Date.now()
  });
  return regionalMusicAttemptState(env, service, scheduledTime);
}
__name(ensureRegionalMusicAttemptRecorded, "ensureRegionalMusicAttemptRecorded");
async function runRegionalMusicQueue(batch, env, fetchImpl = fetch, dependencies = {}) {
  if (typeof fetchImpl !== "function") fetchImpl = fetch;
  const collectService = dependencies.collectService || collectRegionalMusicService;
  const publishReadModel = dependencies.publishReadModel || publishAllMusicServiceReadModels;
  const completionForRun = dependencies.completionForRun || regionalMusicDailyCompletion;
  const attemptState = dependencies.attemptState || regionalMusicAttemptState;
  const ensureAttemptRecorded = dependencies.ensureAttemptRecorded || ensureRegionalMusicAttemptRecorded;
  for (const message of batch?.messages || []) {
    const body = message?.body || {};
    if (body.message_type === "regional-music-collect") {
      const scheduledAt = Number(body.scheduled_at) || Date.now();
      let result;
      const previous = await attemptState(env, body.service, scheduledAt);
      if (previous) {
        result = { service: body.service, status: previous.status, replayed: true };
      } else {
        result = await collectService(body.service, env, scheduledAt, fetchImpl);
        await ensureAttemptRecorded(env, body.service, scheduledAt, result);
      }
      const progress = await completionForRun(env, scheduledAt);
      try {
        const published = await publishReadModel(env, Date.now());
        console.log(JSON.stringify({
          event: progress.complete ? "regional-music-read-model-finalized" : "regional-music-read-model-realtime",
          service: body.service,
          progress,
          published
        }));
      } catch (error) {
        console.error(JSON.stringify({
          event: "regional-music-read-model-realtime-failed",
          service: body.service,
          progress,
          error: String(error?.message || error)
        }));
        if (progress.complete) throw error;
      }
      console.log(JSON.stringify({ event: "regional-music-service-complete", service: body.service, result, progress }));
      message.ack?.();
      continue;
    }
    if (body.message_type === "regional-music-publish") {
      const observedAt = Number(body.scheduled_at) || Date.now();
      const result = Array.isArray(body.services) && body.services.length ? await (dependencies.publishReadModels || publishMusicServiceReadModels)(env, body.services, observedAt) : await publishReadModel(env, observedAt);
      console.log(JSON.stringify({ event: "regional-music-read-model-legacy-complete", result }));
      message.ack?.();
      continue;
    }
    throw new Error(`unknown regional music queue message: ${body.message_type || "(empty)"}`);
  }
}
__name(runRegionalMusicQueue, "runRegionalMusicQueue");
var regional_music_entry_default = {
  async scheduled(controller, env, ctx) {
    const scheduledTime = Number(controller?.scheduledTime) || Date.now();
    const collect = scheduledCollectorForCron(controller?.cron);
    const run = collect(env, scheduledTime);
    if (ctx?.waitUntil) ctx.waitUntil(run);
    await run;
  },
  queue: runRegionalMusicQueue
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

// src/kugou-acg-backfill.js
var KUGOU_ACG_BACKFILL_MESSAGE_TYPE = "kugou-acg-history-backfill";
var KUGOU_ACG_BACKFILL_DEFAULT_START = "2019-01-01";
var KUGOU_ACG_BACKFILL_BATCH_SIZE = 4;
var KUGOU_ACG_BACKFILL_MAX_BATCH_SIZE = 10;
var KUGOU_ACG_HISTORICAL_FETCH_VERSION = 4;
function normalizedStartDate(value) {
  const text2 = String(value || KUGOU_ACG_BACKFILL_DEFAULT_START).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text2) ? text2 : KUGOU_ACG_BACKFILL_DEFAULT_START;
}
__name(normalizedStartDate, "normalizedStartDate");
function normalizedBatchSize(value) {
  const parsed = Math.trunc(Number(value));
  if (!Number.isFinite(parsed) || parsed < 1) return KUGOU_ACG_BACKFILL_BATCH_SIZE;
  return Math.min(parsed, KUGOU_ACG_BACKFILL_MAX_BATCH_SIZE);
}
__name(normalizedBatchSize, "normalizedBatchSize");
function kugouAcgHistoricalSongsUrl(volid) {
  const params = new URLSearchParams({
    rankid: String(KUGOU_ACG_RANK_ID),
    volid: String(volid),
    pagesize: "100",
    page: "1",
    version: "9108",
    ranktype: "2",
    plat: "0",
    area_code: "1",
    with_res_tag: "1"
  });
  return `http://mobilecdnbj.kugou.com/api/v3/rank/song?${params}`;
}
__name(kugouAcgHistoricalSongsUrl, "kugouAcgHistoricalSongsUrl");
async function loadJson(r2, key) {
  const object = await r2?.get?.(key);
  if (!object) return null;
  try {
    return typeof object.json === "function" ? await object.json() : JSON.parse(await object.text());
  } catch {
    return null;
  }
}
__name(loadJson, "loadJson");
async function saveJson(r2, key, value) {
  if (!r2?.put) throw new Error("PAGES_RESPONSE_R2 binding is required");
  await r2.put(key, JSON.stringify(value), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
}
__name(saveJson, "saveJson");
async function fetchJson4(fetchImpl, url) {
  const response = await fetchImpl(url, {
    headers: {
      accept: "application/json,text/plain,*/*",
      referer: "https://www.kugou.com/",
      "user-agent": "Mozilla/5.0 compatible; skrzk-pages-kugou-acg-backfill/4.0"
    },
    signal: AbortSignal.timeout(3e4)
  });
  if (!response.ok) throw new Error(`Kugou ACG HTTP ${response.status}`);
  const raw = typeof response.text === "function" ? await response.text() : JSON.stringify(await response.json());
  const payload = parseKugouApiJson(raw);
  if (Number(payload?.status) !== 1 || Number(payload?.errcode || 0) !== 0) {
    throw new Error("Kugou ACG provider error");
  }
  return payload;
}
__name(fetchJson4, "fetchJson");
async function fetchVolumes(fetchImpl) {
  return kugouAcgVolumeList(await fetchJson4(fetchImpl, kugouAcgVolumeUrl()));
}
__name(fetchVolumes, "fetchVolumes");
async function fetchVolumeEntries(fetchImpl, volume) {
  const payload = await fetchJson4(fetchImpl, kugouAcgHistoricalSongsUrl(volume.volid));
  return parseKugouAcgSongs(payload);
}
__name(fetchVolumeEntries, "fetchVolumeEntries");
async function runKugouAcgBackfillBatch(env, options = {}, fetchImpl = fetch) {
  if (!env?.PAGES_RESPONSE_R2) throw new Error("PAGES_RESPONSE_R2 binding is required");
  if (typeof fetchImpl !== "function") throw new Error("fetch implementation is required");
  const startDate = normalizedStartDate(options.startDate ?? options.start_date);
  const batchSize = normalizedBatchSize(options.batchSize ?? options.batch_size);
  const now = Number(options.now) || Date.now();
  const allVolumes = (await fetchVolumes(fetchImpl)).filter((volume) => String(volume?.published_at || "") >= startDate);
  const existingIndex = await loadJson(env.PAGES_RESPONSE_R2, KUGOU_ACG_HISTORY_INDEX_KEY);
  const existingView = await loadJson(env.PAGES_RESPONSE_R2, KUGOU_ACG_HISTORY_VIEW_KEY);
  const weeks = { ...existingIndex?.weeks || {} };
  let history = Array.isArray(existingView?.history) ? [...existingView.history] : [];
  const missing = allVolumes.filter((volume) => {
    const stored = weeks[volume.period];
    return String(stored?.volid || "") !== String(volume.volid) || Number(stored?.historical_fetch_version || 0) !== KUGOU_ACG_HISTORICAL_FETCH_VERSION;
  });
  const batch = missing.slice(0, batchSize);
  for (const volume of batch) {
    const entries = await fetchVolumeEntries(fetchImpl, volume);
    const record = kugouAcgHistoryRecord(volume, entries, now);
    await saveJson(env.PAGES_RESPONSE_R2, kugouAcgHistoryR2Key(record.period), {
      ...record,
      historical_fetch_version: KUGOU_ACG_HISTORICAL_FETCH_VERSION
    });
    weeks[record.period] = {
      ...kugouAcgHistorySummary(record),
      historical_fetch_version: KUGOU_ACG_HISTORICAL_FETCH_VERSION
    };
    history = history.filter((row) => row?.period !== record.period);
    history.push(...kugouAcgHistoryRows(record));
  }
  const completedAt = Date.now();
  const index = kugouAcgHistoryIndex(weeks, completedAt, existingIndex || {});
  const view = kugouAcgHistoryViewFromRows(index, history, completedAt);
  await saveJson(env.PAGES_RESPONSE_R2, KUGOU_ACG_HISTORY_INDEX_KEY, index);
  await saveJson(env.PAGES_RESPONSE_R2, KUGOU_ACG_HISTORY_VIEW_KEY, view);
  const remaining = Math.max(0, missing.length - batch.length);
  const result = {
    version: 1,
    historical_fetch_version: KUGOU_ACG_HISTORICAL_FETCH_VERSION,
    status: remaining === 0 ? "complete" : "running",
    complete: remaining === 0,
    updated_at: completedAt,
    start_date: startDate,
    requested_volumes: allVolumes.length,
    stored_periods: Object.keys(weeks).length,
    history_entries: view.history.length,
    fetched_this_batch: batch.length,
    remaining,
    earliest_period: index.earliest_period,
    latest_period: index.latest_period
  };
  await saveJson(env.PAGES_RESPONSE_R2, KUGOU_ACG_HISTORY_PROGRESS_KEY, result);
  return result;
}
__name(runKugouAcgBackfillBatch, "runKugouAcgBackfillBatch");

// src/regional-music-scheduled-jobs.js
var REGIONAL_SCHEDULED_JOB_CRONS = Object.freeze([
  KKBOX_WEEKLY_CRON,
  QQ_WEEKLY_CRON,
  KUGOU_WEEKDAY_CRON,
  KUGOU_ACG_WEEKLY_CRON,
  QQ_TOPLIST_POLL_CRON
]);
async function loadJson2(r2, key) {
  const object = await r2?.get?.(key);
  if (!object) return null;
  try {
    return typeof object.json === "function" ? await object.json() : JSON.parse(await object.text());
  } catch {
    return null;
  }
}
__name(loadJson2, "loadJson");
async function saveJson2(r2, key, value) {
  if (!r2?.put) throw new Error("PAGES_RESPONSE_R2 binding is required");
  await r2.put(key, JSON.stringify(value), { httpMetadata: { contentType: "application/json; charset=utf-8" } });
}
__name(saveJson2, "saveJson");
async function collectRegionalServiceToR2(service, env, observedAt = Date.now(), fetchImpl = fetch, collectorOptions = {}) {
  const collector = REGIONAL_MUSIC_SERVICE_COLLECTORS_BY_ID[service];
  if (!collector) throw new Error(`unknown regional music service: ${service}`);
  const previous = await loadJson2(env?.PAGES_RESPONSE_R2, regionalSnapshotKey(service));
  if (Number(previous?.updated_at) > Number(observedAt)) {
    return { service, snapshot_status: previous.state?.status, snapshot_day: previous.day, skipped: true, reason: "stale-source-observation" };
  }
  const snapshot = await collectRegionalR2Snapshot({
    service,
    collect: /* @__PURE__ */ __name((collectorEnv, now, collectFetch) => collector(collectorEnv, now, collectFetch, collectorOptions), "collect"),
    previous,
    now: observedAt,
    fetchImpl,
    bindings: { MINUTE_DB: env?.MINUTE_DB }
  });
  await saveJson2(env.PAGES_RESPONSE_R2, regionalDayKey(service, snapshot.day), snapshot);
  await saveJson2(env.PAGES_RESPONSE_R2, regionalSnapshotKey(service), snapshot);
  let japaneseChartHistoryChanged = false;
  if (service === "kkbox" && snapshot.state?.status !== "error") {
    const records = kkboxHistoryRecordsFromSnapshot(snapshot);
    if (records.length) {
      const historyResult = await upsertKkboxJapaneseHistoryArtifacts({
        load: /* @__PURE__ */ __name((key) => loadJson2(env?.PAGES_RESPONSE_R2, key), "load"),
        save: /* @__PURE__ */ __name((key, value) => saveJson2(env?.PAGES_RESPONSE_R2, key, value), "save"),
        records,
        updatedAt: observedAt
      });
      japaneseChartHistoryChanged = historyResult.changed;
    }
  }
  const published = await publishMusicServiceReadModel(env, service, observedAt);
  return {
    service,
    snapshot_status: snapshot.state?.status || "error",
    snapshot_day: snapshot.day,
    ...service === "kkbox" ? { japanese_chart_history_changed: japaneseChartHistoryChanged } : {},
    published
  };
}
__name(collectRegionalServiceToR2, "collectRegionalServiceToR2");
function qqCycleKey(timestamp = Date.now()) {
  const jst = new Date(Number(timestamp) + 9 * 60 * 6e4);
  let daysSinceThursday = (jst.getUTCDay() - 4 + 7) % 7;
  if (daysSinceThursday === 0 && jst.getUTCHours() < 18) daysSinceThursday = 7;
  return new Date(Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate() - daysSinceThursday)).toISOString().slice(0, 10);
}
__name(qqCycleKey, "qqCycleKey");
function fingerprint(entries = []) {
  return [...entries].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || String(a.track_id).localeCompare(String(b.track_id))).map((row) => `${row.position ?? ""}:${row.track_id ?? ""}`).join("|");
}
__name(fingerprint, "fingerprint");
function previousToplistState(snapshot, playlistId) {
  const playlist = (snapshot?.playlists || []).find((row) => row.service_playlist_id === playlistId);
  const memberships = (snapshot?.playlist_memberships || []).filter((row) => row.service_playlist_id === playlistId).map((row) => ({ track_id: row.service_track_id, position: row.position }));
  return { provider_update_time: playlist?.provider_update_time ?? null, fingerprint: fingerprint(memberships) };
}
__name(previousToplistState, "previousToplistState");
function changed(previous, chart) {
  const nextFingerprint = fingerprint(chart?.entries || []);
  if (!previous?.provider_update_time && !previous?.fingerprint) return true;
  if (chart?.update_time && previous?.provider_update_time && chart.update_time !== previous.provider_update_time) return true;
  return Boolean(nextFingerprint) && nextFingerprint !== previous?.fingerprint;
}
__name(changed, "changed");
async function collectQqToplistKind(kind, env, observedAt, fetchImpl = fetch) {
  const isJapan = kind === "japan";
  const markerKey = `regional-music/qq_music/${isJapan ? "japan" : "anime"}-toplist-update.json`;
  const cycle = qqCycleKey(observedAt);
  const marker = await loadJson2(env.PAGES_RESPONSE_R2, markerKey);
  if (marker?.version === 1 && marker.cycle === cycle && marker.status === "updated") {
    return { kind, status: "already_updated", cycle, entries: marker.entries ?? null };
  }
  const previous = await loadJson2(env.PAGES_RESPONSE_R2, regionalSnapshotKey("qq_music"));
  const playlistId = isJapan ? QQ_JAPAN_TOPLIST_PLAYLIST_ID : QQ_ANIME_TOPLIST_PLAYLIST_ID;
  const chart = isJapan ? await fetchQqJapanToplist(fetchImpl) : await fetchQqAnimeToplist(fetchImpl);
  if (!changed(previousToplistState(previous, playlistId), chart)) {
    return { kind, status: "not_updated", cycle, provider_update_time: chart.update_time ?? null, entries: chart.entries.length };
  }
  const collect = /* @__PURE__ */ __name(async (snapshotEnv) => {
    if (isJapan) await saveQqJapanToplist(snapshotEnv, chart, observedAt);
    else await saveQqAnimeToplist(snapshotEnv, chart, observedAt);
    await saveRegionalCollectorState(snapshotEnv, {
      service: "qq_music",
      status: "ok",
      last_attempt_at: observedAt,
      last_success_at: observedAt,
      last_error_class: null,
      last_error_message: null,
      entity_counts: { [isJapan ? "japan_chart_entries" : "anime_chart_entries"]: chart.entries.length },
      updated_at: observedAt
    });
  }, "collect");
  const snapshot = await collectRegionalR2Snapshot({
    service: "qq_music",
    collect,
    previous,
    now: observedAt,
    fetchImpl,
    bindings: { MINUTE_DB: env?.MINUTE_DB }
  });
  if (snapshot.state?.status !== "ok") throw new Error(snapshot.state?.last_error_message || `QQ ${kind} toplist snapshot failed`);
  await saveJson2(env.PAGES_RESPONSE_R2, regionalDayKey("qq_music", snapshot.day), snapshot);
  await saveJson2(env.PAGES_RESPONSE_R2, regionalSnapshotKey("qq_music"), snapshot);
  const period = qqIsoWeekPeriod(/* @__PURE__ */ new Date(`${cycle}T00:00:00Z`));
  const record = isJapan ? qqJapanHistoryRecord(period, { ...chart, provider_period: period }, observedAt) : qqAnimeHistoryRecord(period, { ...chart, provider_period: period }, observedAt);
  const io = {
    load: /* @__PURE__ */ __name((key) => loadJson2(env.PAGES_RESPONSE_R2, key), "load"),
    save: /* @__PURE__ */ __name((key, value) => saveJson2(env.PAGES_RESPONSE_R2, key, value), "save"),
    record,
    updatedAt: observedAt
  };
  if (isJapan) await upsertQqJapanHistoryArtifacts(io);
  else await upsertQqAnimeHistoryArtifacts(io);
  await publishAllMusicServiceReadModels(env, observedAt);
  const nextMarker = {
    version: 1,
    cycle,
    status: "updated",
    provider_update_time: chart.update_time ?? null,
    fingerprint: fingerprint(chart.entries),
    entries: chart.entries.length,
    collected_at: observedAt,
    published_at: Date.now()
  };
  await saveJson2(env.PAGES_RESPONSE_R2, markerKey, nextMarker);
  return { kind, status: "updated", cycle, entries: chart.entries.length };
}
__name(collectQqToplistKind, "collectQqToplistKind");
async function collectQqToplistsToR2(env, observedAt = Date.now(), fetchImpl = fetch) {
  const results = [];
  for (const kind of ["japan", "anime"]) results.push(await collectQqToplistKind(kind, env, observedAt, fetchImpl));
  return results;
}
__name(collectQqToplistsToR2, "collectQqToplistsToR2");
async function collectKugouAcgToR2(env, observedAt = Date.now(), fetchImpl = fetch) {
  const result = await collectLatestKugouAcgHistory({
    load: /* @__PURE__ */ __name((key) => loadJson2(env?.PAGES_RESPONSE_R2, key), "load"),
    save: /* @__PURE__ */ __name((key, value) => saveJson2(env?.PAGES_RESPONSE_R2, key, value), "save"),
    fetchImpl,
    now: observedAt
  });
  if (result.changed) await publishAllMusicServiceReadModels(env, observedAt);
  return result;
}
__name(collectKugouAcgToR2, "collectKugouAcgToR2");
async function collectKugouJapanChartToR2(env, observedAt = Date.now(), fetchImpl = fetch, publishReadModel = publishMusicServiceReadModel) {
  const collectedAt = Math.max(Number(observedAt) || 0, Date.now());
  const result = await collectLatestKugouJapanHistory({
    load: /* @__PURE__ */ __name((key) => loadJson2(env?.PAGES_RESPONSE_R2, key), "load"),
    save: /* @__PURE__ */ __name((key, value) => saveJson2(env?.PAGES_RESPONSE_R2, key, value), "save"),
    fetchImpl,
    now: collectedAt
  });
  if (result.stale) {
    throw new Error(`Kugou Japan chart source regressed to ${result.period}; stored period is ${result.stored_period}`);
  }
  if (result.changed) await publishReadModel(env, "kugou_music", collectedAt);
  return result;
}
__name(collectKugouJapanChartToR2, "collectKugouJapanChartToR2");
async function runRegionalScheduledJob(cron, env, observedAt = Date.now(), fetchImpl = fetch, dependencies = {}) {
  if (cron === KKBOX_WEEKLY_CRON) return collectRegionalServiceToR2("kkbox", env, observedAt, fetchImpl);
  if (cron === QQ_WEEKLY_CRON) return collectRegionalServiceToR2("qq_music", env, observedAt, fetchImpl);
  if (cron === KUGOU_WEEKDAY_CRON) {
    const collectService = dependencies.collectRegionalServiceToR2 || collectRegionalServiceToR2;
    const collectJapanChart = dependencies.collectKugouJapanChartToR2 || collectKugouJapanChartToR2;
    const result = await collectService("kugou_music", env, observedAt, fetchImpl);
    const japanChart = await collectJapanChart(env, observedAt, fetchImpl, dependencies.publishReadModel);
    return { ...result, japan_chart: japanChart };
  }
  if (cron === KUGOU_ACG_WEEKLY_CRON) return collectKugouAcgToR2(env, observedAt, fetchImpl);
  if (cron === QQ_TOPLIST_POLL_CRON) return collectQqToplistsToR2(env, observedAt, fetchImpl);
  throw new Error(`unsupported regional scheduled cron: ${cron || "(empty)"}`);
}
__name(runRegionalScheduledJob, "runRegionalScheduledJob");

// src/regional-music-service-entry.js
var REGIONAL_MUSIC_ALLOWED_CRONS = Object.freeze([
  YOUTUBE_MUSIC_DAILY_CRON,
  REGIONAL_MUSIC_DAILY_CRON,
  ...REGIONAL_SCHEDULED_JOB_CRONS
]);
var YOUTUBE_MUSIC_QUEUE_MESSAGE_TYPE = "youtube-music-collect";
async function runScheduled(controller, env, ctx) {
  if (controller?.cron === YOUTUBE_MUSIC_DAILY_CRON) {
    const scheduledAt = Number(controller.scheduledTime) || Date.now();
    if (!env?.REGIONAL_MUSIC_QUEUE?.send) throw new Error("REGIONAL_MUSIC_QUEUE binding is required");
    for (const canonicalArtist of Object.keys(YOUTUBE_MUSIC_ARTISTS)) {
      await env.REGIONAL_MUSIC_QUEUE.send({
        message_type: YOUTUBE_MUSIC_QUEUE_MESSAGE_TYPE,
        message_version: 1,
        scheduled_at: scheduledAt,
        canonical_artist: canonicalArtist
      }, { contentType: "json" });
    }
    return { queued: true, scheduled_at: scheduledAt, artists: Object.keys(YOUTUBE_MUSIC_ARTISTS).length };
  }
  if (REGIONAL_SCHEDULED_JOB_CRONS.includes(controller?.cron)) {
    const scheduledAt = Number(controller?.scheduledTime) || Date.now();
    const run = runRegionalScheduledJob(controller.cron, env, scheduledAt);
    if (ctx?.waitUntil) ctx.waitUntil(run);
    return run;
  }
  return regional_music_entry_default.scheduled(controller, env, ctx);
}
__name(runScheduled, "runScheduled");
function backfillErrorDetail(error) {
  return [
    error?.name,
    error?.message,
    error?.cause?.message || error?.cause,
    error?.stack
  ].filter(Boolean).map(String).join(" | ").slice(0, 3e3);
}
__name(backfillErrorDetail, "backfillErrorDetail");
async function recordKugouBackfillFailure(env, body, error) {
  if (!env?.PAGES_RESPONSE_R2?.put) return;
  const updatedAt = Date.now();
  await env.PAGES_RESPONSE_R2.put(KUGOU_ACG_HISTORY_PROGRESS_KEY, JSON.stringify({
    version: 1,
    status: "error",
    complete: false,
    updated_at: updatedAt,
    start_date: String(body?.start_date || KUGOU_ACG_BACKFILL_DEFAULT_START),
    requested_at: Number(body?.requested_at) || null,
    last_error: backfillErrorDetail(error)
  }), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
}
__name(recordKugouBackfillFailure, "recordKugouBackfillFailure");
async function runRegionalMusicServiceQueue(batch, env, context2, dependencies = {}) {
  const messages = batch?.messages || [];
  const message = messages[0];
  if (message?.body?.message_type === YOUTUBE_MUSIC_QUEUE_MESSAGE_TYPE) {
    const body2 = message.body;
    if (body2.message_version !== 1 || !Number.isSafeInteger(body2.scheduled_at) || body2.scheduled_at <= 0) {
      message.ack?.();
      return { skipped: true, reason: "invalid-youtube-message" };
    }
    const collect = dependencies.collectServiceToR2 || collectRegionalServiceToR2;
    const signal = AbortSignal.timeout(6e5);
    const fetchCollector = /* @__PURE__ */ __name((url, init = {}) => globalThis.fetch(url, {
      ...init,
      signal: init.signal ? AbortSignal.any([init.signal, signal]) : signal
    }), "fetchCollector");
    const result = await collect("youtube_music", env, body2.scheduled_at, fetchCollector, { canonicalArtist: body2.canonical_artist || null });
    if (!result.skipped && result.snapshot_status !== "ok") throw new Error("YouTube Music collector did not complete successfully; retained data and failure state have been published");
    message.ack?.();
    return result;
  }
  if (!message || message?.body?.message_type !== KUGOU_ACG_BACKFILL_MESSAGE_TYPE) {
    const delegate = dependencies.delegateQueue || regional_music_entry_default.queue;
    return delegate(batch, env, context2);
  }
  const body = message.body || {};
  const runBackfill = dependencies.runBackfill || runKugouAcgBackfillBatch;
  const publishReadModel = dependencies.publishReadModel || publishMusicServiceReadModel;
  const sendContinuation = dependencies.sendContinuation || (async (nextBody) => {
    if (!env?.REGIONAL_MUSIC_QUEUE?.send) throw new Error("REGIONAL_MUSIC_QUEUE binding is required");
    await env.REGIONAL_MUSIC_QUEUE.send(nextBody, { contentType: "json", delaySeconds: 1 });
  });
  const startDate = String(body.start_date || KUGOU_ACG_BACKFILL_DEFAULT_START);
  const batchSize = Number(body.batch_size) || KUGOU_ACG_BACKFILL_BATCH_SIZE;
  try {
    const result = await runBackfill(env, {
      startDate,
      batchSize,
      now: Date.now()
    }, globalThis.fetch);
    await publishReadModel(env, "kugou_music", Date.now());
    if (!result.complete) {
      await sendContinuation({
        message_type: KUGOU_ACG_BACKFILL_MESSAGE_TYPE,
        message_version: 1,
        start_date: startDate,
        batch_size: batchSize,
        requested_at: Number(body.requested_at) || Date.now()
      });
    }
    console.log(JSON.stringify({ event: "kugou_acg_backfill_batch_complete", ...result }));
    message.ack?.();
    return result;
  } catch (error) {
    await recordKugouBackfillFailure(env, body, error).catch((recordError) => {
      console.error(JSON.stringify({
        event: "kugou_acg_backfill_failure_record_failed",
        error: String(recordError?.message || recordError).slice(0, 800)
      }));
    });
    console.error(JSON.stringify({
      event: "kugou_acg_backfill_batch_failed",
      start_date: startDate,
      error: backfillErrorDetail(error)
    }));
    throw error;
  }
}
__name(runRegionalMusicServiceQueue, "runRegionalMusicServiceQueue");
var regional_music_service_entry_default = {
  scheduled: runScheduled,
  queue: runRegionalMusicServiceQueue,
  async fetch(request, env) {
    const internal = await handleInternalScheduled(
      request,
      env,
      runScheduled,
      YOUTUBE_MUSIC_DAILY_CRON,
      REGIONAL_MUSIC_ALLOWED_CRONS
    );
    if (internal) return internal;
    return new Response("Not found", { status: 404 });
  }
};
export {
  KUGOU_ACG_BACKFILL_MESSAGE_TYPE,
  REGIONAL_MUSIC_ALLOWED_CRONS,
  YOUTUBE_MUSIC_QUEUE_MESSAGE_TYPE,
  regional_music_service_entry_default as default,
  runRegionalMusicServiceQueue
};
//# sourceMappingURL=regional-music-service-entry.js.map
