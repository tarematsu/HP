var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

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
function safePositiveIntegerOrNull(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
__name(safePositiveIntegerOrNull, "safePositiveIntegerOrNull");
function integerOrNull(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}
__name(integerOrNull, "integerOrNull");
function safeIntegerOrNull(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}
__name(safeIntegerOrNull, "safeIntegerOrNull");
async function getJson(r2, key) {
  if (typeof r2?.get !== "function") return null;
  const stored = await r2.get(key);
  if (!stored) return null;
  try {
    if (typeof stored.json === "function") return await stored.json();
    if (typeof stored.text === "function") return JSON.parse(await stored.text());
  } catch {
    return null;
  }
  return null;
}
__name(getJson, "getJson");
function jstDate(now = Date.now()) {
  const date = new Date(Number(now) + 9 * 60 * 6e4);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}
__name(jstDate, "jstDate");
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
async function putJson(r2, key, value, metadata) {
  const body = JSON.stringify(value);
  const entries = metadata ? Object.entries(metadata) : [];
  await r2.put(key, body, {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
    ...entries.length ? { customMetadata: Object.fromEntries(entries.map(([name, item]) => [name, String(item)])) } : {}
  });
  return body.length;
}
__name(putJson, "putJson");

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
function positiveInteger(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
__name(positiveInteger, "positiveInteger");
function text2(value) {
  const normalized = String(value ?? "").trim();
  return normalized || null;
}
__name(text2, "text");
function normalizedIsrc(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase() || null;
}
__name(normalizedIsrc, "normalizedIsrc");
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
  const trackIds = [...new Set([...direct, ...viaDictionary].map((row) => positiveInteger(row?.track_id)).filter(Boolean))];
  return canonicalRowsByTrackIds(db, trackIds, chunkSize);
}
__name(canonicalRowsByIsrcs, "canonicalRowsByIsrcs");
function canonicalRow(row) {
  if (!row || typeof row !== "object") return null;
  const trackId = positiveInteger(row.track_id);
  if (trackId == null) return null;
  return {
    track_id: trackId,
    stationhead_track_id: positiveInteger(row.stationhead_track_id),
    isrc: normalizedIsrc(row.isrc),
    spotify_id: text2(row.spotify_id),
    title: text2(row.title),
    artist: text2(row.artist),
    thumbnail_url: text2(row.thumbnail_url)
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
  const direct = indexes.byTrackId.get(positiveInteger(row?.track_id));
  if (direct) return direct;
  const stationhead = indexes.byStationhead.get(positiveInteger(row?.stationhead_track_id));
  if (stationhead) return stationhead;
  const isrc = normalizedIsrc(row?.isrc);
  if (isrc && indexes.byIsrc.has(isrc)) return indexes.byIsrc.get(isrc);
  const spotifyId = text2(row?.spotify_id);
  return spotifyId ? indexes.bySpotify.get(spotifyId) || null : null;
}
__name(preferredCanonical, "preferredCanonical");
function applyCanonical(row, canonical) {
  if (!canonical) return row;
  const nextTrackId = canonical.track_id;
  const nextTitle = canonical.title || row?.title || null;
  const nextArtist = canonical.artist || row?.artist || null;
  const nextThumbnailUrl = canonical.thumbnail_url || row?.thumbnail_url || null;
  const nextIsrc = canonical.isrc || normalizedIsrc(row?.isrc) || null;
  const nextSpotifyId = canonical.spotify_id || text2(row?.spotify_id);
  if (positiveInteger(row?.track_id) === nextTrackId && (row?.title || null) === nextTitle && (row?.artist || null) === nextArtist && (row?.thumbnail_url || null) === nextThumbnailUrl && normalizedIsrc(row?.isrc) === nextIsrc && text2(row?.spotify_id) === nextSpotifyId) return row;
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
  const isrcs = [...new Set(dictionaryRows.map((row) => normalizedIsrc(row?.isrc)).filter(Boolean))];
  if (!isrcs.length) return [];
  const aliasRows = await queryChunked(
    db,
    isrcs,
    (chunk) => `SELECT track_id,alias_value AS isrc
      FROM sh_track_aliases
      WHERE alias_type='isrc' AND alias_value IN (${placeholders(chunk.length)})`,
    chunkSize
  );
  const trackByIsrc = new Map(aliasRows.map((row) => [normalizedIsrc(row?.isrc), positiveInteger(row?.track_id)]).filter(([isrc, trackId]) => isrc && trackId != null));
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
      const isrc = normalizedIsrc(row?.isrc);
      const trackId = positiveInteger(row?.track_id);
      if (isrc && trackId != null) trackByIsrc.set(isrc, trackId);
    }
  }
  return dictionaryRows.flatMap((row) => {
    const aliasValue = text2(row?.alias_value);
    const trackId = trackByIsrc.get(normalizedIsrc(row?.isrc));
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
  const directValues = new Set(direct.map((row) => text2(row?.alias_value)).filter(Boolean));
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
    ...aliases.map((row) => text2(row?.alias_value)).filter(Boolean)
  ]);
  const unresolvedDictionary = spotifyIds.filter((spotifyId) => !resolvedValues.has(spotifyId));
  if (!unresolvedDictionary.length) return [...direct, ...aliases];
  const dictionary = await dictionarySpotifyIdentityMappings(db, unresolvedDictionary, chunkSize);
  return [...direct, ...aliases, ...dictionary];
}
__name(spotifyIdentityMappings, "spotifyIdentityMappings");
function applySpotifyIdentityMappings(indexes, mappings) {
  for (const mapping of mappings) {
    const aliasValue = text2(mapping?.alias_value);
    const trackId = positiveInteger(mapping?.track_id);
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
    const trackIds = [...new Set(unresolved.map((row) => positiveInteger(row?.track_id)).filter(Boolean))];
    const stationheadIds = [...new Set(unresolved.filter((row) => positiveInteger(row?.track_id) == null).map((row) => positiveInteger(row?.stationhead_track_id)).filter(Boolean))];
    const stationheadMappings = await queryChunked(
      db,
      stationheadIds,
      (chunk) => `SELECT id AS track_id,stationhead_track_id
        FROM sh_tracks WHERE stationhead_track_id IN (${placeholders(chunk.length)})`,
      boundedChunkSize
    );
    const stationheadByTrackId = /* @__PURE__ */ new Map();
    for (const mapping of stationheadMappings) {
      const mappedTrackId = positiveInteger(mapping?.track_id);
      const stationheadTrackId = positiveInteger(mapping?.stationhead_track_id);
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
      stationhead_track_id: stationheadByTrackId.get(positiveInteger(row?.track_id)) || null
    })));
    indexes = canonicalIndexes(canonicalRows);
    unresolved = unresolvedRows(rows, indexes);
    const isrcs = [...new Set(unresolved.map((row) => normalizedIsrc(row?.isrc)).filter(Boolean))];
    if (isrcs.length) {
      canonicalRows.push(...await canonicalRowsByIsrcs(db, isrcs, boundedChunkSize));
      indexes = canonicalIndexes(canonicalRows);
    }
    unresolved = unresolvedRows(rows, indexes);
    const spotifyIds = [...new Set(unresolved.map((row) => text2(row?.spotify_id)).filter(Boolean))];
    if (spotifyIds.length) {
      const spotifyMappings = await spotifyIdentityMappings(db, spotifyIds, boundedChunkSize);
      const mappedTrackIds = [...new Set(spotifyMappings.map((row) => positiveInteger(row?.track_id)).filter(Boolean))].filter((trackId) => !indexes.byTrackId.has(trackId));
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

// src/amazon-music-canonical-metadata.js
var CANONICAL_METADATA_CHUNK_SIZE = 80;
async function loadAmazonMusicCanonicalMetadata(db, trackIdByAmazonId) {
  if (!db?.prepare || !(trackIdByAmazonId instanceof Map) || !trackIdByAmazonId.size) return /* @__PURE__ */ new Map();
  const trackIds = [...new Set([...trackIdByAmazonId.values()].map((value) => Number(value)).filter((value) => Number.isSafeInteger(value) && value > 0))];
  const metadata = /* @__PURE__ */ new Map();
  for (let offset = 0; offset < trackIds.length; offset += CANONICAL_METADATA_CHUNK_SIZE) {
    const part = trackIds.slice(offset, offset + CANONICAL_METADATA_CHUNK_SIZE);
    const placeholders4 = part.map(() => "?").join(",");
    const rows = await db.prepare(canonicalTrackPresentationSql(`t.id IN (${placeholders4})`)).bind(...part).all();
    for (const row of rows?.results || []) {
      const trackId = Number(row?.track_id);
      if (!Number.isSafeInteger(trackId) || trackId <= 0) continue;
      metadata.set(trackId, {
        title: text(row?.title),
        artist: text(row?.artist)
      });
    }
  }
  return metadata;
}
__name(loadAmazonMusicCanonicalMetadata, "loadAmazonMusicCanonicalMetadata");

// src/amazon-music-pipeline.js
function labelAmazonMusicVariants(tracks) {
  return (Array.isArray(tracks) ? tracks : []).map((track) => {
    const title = text(track?.title) || "\u66F2\u540D\u4E0D\u660E";
    const album = text(track?.album);
    return {
      ...track,
      display_title: album && album !== title ? `${title} (${album})` : title
    };
  });
}
__name(labelAmazonMusicVariants, "labelAmazonMusicVariants");
function addAmazonMusicRankChanges(tracks, history, snapshotDate) {
  const time = Date.parse(`${snapshotDate}T00:00:00Z`);
  if (!Number.isFinite(time)) return tracks;
  const previousDate = new Date(time - 864e5).toISOString().slice(0, 10);
  const previous = (Array.isArray(history) ? history : []).find((item) => item?.snapshot_date === previousDate);
  const previousRanks = /* @__PURE__ */ new Map();
  for (const track of Array.isArray(previous?.tracks) ? previous.tracks : []) {
    const id = text(track?.amazon_music_id);
    const rank = safeIntegerOrNull(track?.amazon_rank);
    if (id && rank != null && rank > 0) previousRanks.set(id, rank);
  }
  return (Array.isArray(tracks) ? tracks : []).map((track) => {
    const id = text(track?.amazon_music_id);
    const rank = safeIntegerOrNull(track?.amazon_rank);
    const previousRank = previousRanks.get(id);
    return {
      ...track,
      rank_change: id && rank != null && rank > 0 && previousRank != null ? previousRank - rank : null
    };
  });
}
__name(addAmazonMusicRankChanges, "addAmazonMusicRankChanges");

// src/amazon-music-web-client.js
var MAX_TRACKS = 500;
function deepValues(value, visit, depth = 0) {
  if (depth > 20 || value === null || value === void 0) return;
  if (Array.isArray(value)) {
    for (const child of value) deepValues(child, visit, depth + 1);
    return;
  }
  const entry = objectValue(value);
  if (!entry) return;
  visit(entry);
  for (const child of Object.values(entry)) deepValues(child, visit, depth + 1);
}
__name(deepValues, "deepValues");
function stringValue(value) {
  if (typeof value === "string") return text(value);
  const entry = objectValue(value);
  return text(entry?.text ?? entry?.value ?? entry?.label ?? entry?.title);
}
__name(stringValue, "stringValue");
function idFromUrl(value, kind = "tracks") {
  const input = text(value);
  if (!input) return null;
  const match = input.match(new RegExp(`/${kind}/([A-Za-z0-9]+)`, "i"));
  return match?.[1] || null;
}
__name(idFromUrl, "idFromUrl");
function amazonTrackId(node) {
  const storageKey = text(node?.iconButton?.observer?.storageKey ?? node?.observer?.storageKey);
  if (storageKey) {
    const parts = storageKey.split(":").filter(Boolean);
    if (parts.length >= 2 && /^[A-Za-z0-9]+$/.test(parts.at(-1))) return parts.at(-1);
  }
  for (const value of [
    node?.deeplink,
    node?.url,
    node?.href,
    node?.primaryTextLink?.deeplink,
    node?.secondaryTextLink?.deeplink
  ]) {
    const id = idFromUrl(value);
    if (id) return id;
  }
  const type = text(node?.type ?? node?.contentType ?? node?.entityType)?.toLowerCase() || "";
  if (type.includes("track") || type.includes("song")) {
    for (const value of [node?.id, node?.asin, node?.trackId, node?.track_id]) {
      const id = text(value);
      if (id && /^[A-Za-z0-9]+$/.test(id)) return id;
    }
  }
  return null;
}
__name(amazonTrackId, "amazonTrackId");
function normalizedIsrc2(value) {
  const isrc = text(value)?.replace(/[^A-Za-z0-9]/g, "").toUpperCase() || null;
  return isrc && /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(isrc) ? isrc : null;
}
__name(normalizedIsrc2, "normalizedIsrc");
function isrcFromNode(node) {
  for (const key of ["isrc", "ISRC", "isrcCode", "isrc_code"]) {
    const direct = normalizedIsrc2(node?.[key]);
    if (direct) return direct;
  }
  return null;
}
__name(isrcFromNode, "isrcFromNode");
function artistFromNode(node) {
  const direct = stringValue(node?.artist ?? node?.artistName ?? node?.artist_name);
  if (direct) return direct;
  const secondary = stringValue(node?.secondaryText ?? node?.secondaryText1 ?? node?.subtitle);
  if (secondary) return secondary;
  const artists = Array.isArray(node?.artists) ? node.artists : [];
  const names = artists.map((artist) => stringValue(artist?.name ?? artist)).filter(Boolean);
  return names.length ? names.join(", ") : null;
}
__name(artistFromNode, "artistFromNode");
function titleFromNode(node) {
  const direct = stringValue(node?.title ?? node?.name ?? node?.primaryText);
  return direct?.replace(/^\d+\.\s*/u, "") || null;
}
__name(titleFromNode, "titleFromNode");
function albumFromNode(node) {
  return stringValue(node?.album?.name ?? node?.albumName ?? node?.album_name);
}
__name(albumFromNode, "albumFromNode");
function imageFromNode(node) {
  const image = node?.image ?? node?.cover ?? node?.artwork;
  if (typeof image === "string") return text(image);
  return text(image?.url ?? image?.src ?? image?.uri);
}
__name(imageFromNode, "imageFromNode");
function extractFromJson(root) {
  const tracks = [];
  const seen = /* @__PURE__ */ new Set();
  deepValues(root, (node) => {
    const amazonMusicId2 = amazonTrackId(node);
    if (!amazonMusicId2 || seen.has(amazonMusicId2)) return;
    const title = titleFromNode(node);
    const artist = artistFromNode(node);
    const isrc = isrcFromNode(node);
    if (!title && !artist && !isrc) return;
    seen.add(amazonMusicId2);
    tracks.push({
      amazon_music_id: amazonMusicId2,
      title,
      artist,
      album: albumFromNode(node),
      image: imageFromNode(node),
      isrc
    });
  });
  return tracks;
}
__name(extractFromJson, "extractFromJson");
function embeddedJsonDocuments(html) {
  const documents = [];
  for (const match of String(html || "").matchAll(/<script[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      documents.push(JSON.parse(match[1]));
    } catch {
    }
  }
  return documents;
}
__name(embeddedJsonDocuments, "embeddedJsonDocuments");
function htmlTrackFallback(html) {
  const tracks = [];
  const seen = /* @__PURE__ */ new Set();
  for (const match of String(html || "").matchAll(/(?:href|url)=["'][^"']*\/tracks\/([A-Za-z0-9]+)[^"']*["']/gi)) {
    const id = match[1];
    if (!seen.has(id)) {
      seen.add(id);
      tracks.push({ amazon_music_id: id, title: null, artist: null, album: null, image: null, isrc: null });
    }
  }
  return tracks;
}
__name(htmlTrackFallback, "htmlTrackFallback");
function extractAmazonMusicTracks(value) {
  const tracks = typeof value === "string" ? embeddedJsonDocuments(value).flatMap(extractFromJson) : extractFromJson(value);
  const seen = /* @__PURE__ */ new Set();
  const unique2 = tracks.filter((track) => {
    if (!track.amazon_music_id || seen.has(track.amazon_music_id)) return false;
    seen.add(track.amazon_music_id);
    return true;
  });
  if (unique2.length || typeof value !== "string") return unique2.slice(0, MAX_TRACKS);
  return htmlTrackFallback(value).slice(0, MAX_TRACKS);
}
__name(extractAmazonMusicTracks, "extractAmazonMusicTracks");

// src/amazon-music-rank-monitor.js
var AMAZON_HOST = "music.amazon.co.jp";
var AMAZON_ORIGIN = `https://${AMAZON_HOST}`;
var CONFIG_URL = `${AMAZON_ORIGIN}/config.json?skipToken=false&clientApplication=skyfire`;
var WEB_SKILL_BASE = "https://fe.web.skill.music.a2z.com/api";
var CATALOG_SKILL_BASE = "https://fe.mesk.skill.music.a2z.com/api";
var OVERALL_CHART_PAGE_URL = `${AMAZON_ORIGIN}/popular/songs/browsePanel/popularTracks`;
var OVERALL_CHART_INITIAL_URL = `${CATALOG_SKILL_BASE}/showChartsWidget?genreTitle=browsePanel&genreId=popularTracks&widgetId=top-songs&userHash=%7B%22level%22%3A%22LIBRARY_MEMBER%22%7D`;
var USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
var RETRY_ATTEMPTS = 6;
var AMAZON_MUSIC_TOP_SCAN_RANK = 500;
var AMAZON_MUSIC_TOP_STATE_KEY = "amazon-music/rank-monitor/top-500.json";
function deepValues2(value, visit, depth = 0) {
  if (depth > 20 || value === null || value === void 0) return;
  if (Array.isArray(value)) {
    for (const child of value) deepValues2(child, visit, depth + 1);
    return;
  }
  const entry = objectValue(value);
  if (!entry) return;
  visit(entry);
  for (const child of Object.values(entry)) deepValues2(child, visit, depth + 1);
}
__name(deepValues2, "deepValues");
function nextChartsWidgetUrl(document) {
  let found = null;
  deepValues2(document, (node) => {
    if (found) return;
    for (const value of Object.values(node)) {
      if (typeof value !== "string" || !value.includes("/api/showChartsWidget?") || !value.includes("widgetId=top-songs") || !value.includes("next=")) continue;
      try {
        found = new URL(value, CATALOG_SKILL_BASE).toString();
        return;
      } catch {
      }
    }
  });
  return found;
}
__name(nextChartsWidgetUrl, "nextChartsWidgetUrl");
function isErrorOnlyPayload(document) {
  let hasContent = false;
  let hasError = false;
  deepValues2(document, (node) => {
    const iface = text(node?.interface) || "";
    if (iface.includes("DetailTemplateInterface") || iface.includes("VerticalListTemplateInterface") || iface.includes("TrackListTemplateInterface")) hasContent = true;
    const message = text(node?.message);
    if (message && /アクションを完了できません|unable to complete|service error/i.test(message)) hasError = true;
  });
  return hasError && !hasContent;
}
__name(isErrorOnlyPayload, "isErrorOnlyPayload");
function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
__name(sleep, "sleep");
async function responseJson(response, label) {
  if (!response.ok) throw new Error(`${label} failed with HTTP ${response.status}`);
  const value = await response.json();
  if (!objectValue(value)) throw new Error(`${label} returned a non-object payload`);
  return value;
}
__name(responseJson, "responseJson");
async function amazonConfig(fetchImpl) {
  const response = await fetchImpl(CONFIG_URL, {
    method: "POST",
    headers: {
      accept: "*/*",
      "accept-language": "ja-JP,ja;q=0.9,en;q=0.5",
      "user-agent": USER_AGENT,
      referer: `${AMAZON_ORIGIN}/`
    }
  });
  return responseJson(response, "Amazon Music config");
}
__name(amazonConfig, "amazonConfig");
function outerHeaders() {
  return {
    accept: "*/*",
    "accept-language": "ja-JP,ja;q=0.9,en;q=0.5",
    "content-type": "text/plain;charset=UTF-8",
    origin: AMAZON_ORIGIN,
    referer: `${AMAZON_ORIGIN}/`,
    "user-agent": USER_AGENT
  };
}
__name(outerHeaders, "outerHeaders");
function amazonHeaders(configuration, pageUrl = OVERALL_CHART_PAGE_URL) {
  const csrf = objectValue(configuration?.csrf) || {};
  return {
    "x-amzn-authentication": JSON.stringify({
      interface: "ClientAuthenticationInterface.v1_0.ClientTokenElement",
      accessToken: configuration?.accessToken || ""
    }),
    "x-amzn-device-model": "WEBPLAYER",
    "x-amzn-device-width": "1920",
    "x-amzn-device-family": "WebPlayer",
    "x-amzn-device-id": configuration?.deviceId || "",
    "x-amzn-user-agent": USER_AGENT,
    "x-amzn-session-id": configuration?.sessionId || "",
    "x-amzn-device-height": "1080",
    "x-amzn-request-id": crypto.randomUUID(),
    "x-amzn-device-language": "ja_JP",
    "x-amzn-currency-of-preference": "JPY",
    "x-amzn-os-version": "1.0",
    "x-amzn-application-version": configuration?.version || "",
    "x-amzn-device-time-zone": "UTC",
    "x-amzn-timestamp": String(Date.now()),
    "x-amzn-csrf": JSON.stringify({
      interface: "CSRFInterface.v1_0.CSRFHeaderElement",
      token: csrf.token || "",
      timestamp: csrf.ts == null ? "" : String(csrf.ts),
      rndNonce: csrf.rnd == null ? "" : String(csrf.rnd)
    }),
    "x-amzn-music-domain": AMAZON_HOST,
    "x-amzn-page-url": pageUrl,
    "x-amzn-feature-flags": "hd-supported,uhd-supported"
  };
}
__name(amazonHeaders, "amazonHeaders");
async function primeWebPlayer(fetchImpl, configuration) {
  const artistId = "B08P3RHP1P";
  const pageUrl = `${AMAZON_ORIGIN}/artists/${artistId}`;
  const response = await fetchImpl(`${WEB_SKILL_BASE}/showHome`, {
    method: "POST",
    headers: outerHeaders(),
    body: JSON.stringify({
      deeplink: JSON.stringify({
        interface: "DeeplinkInterface.v1_0.DeeplinkClientInformation",
        deeplink: `/artists/${artistId}`
      }),
      headers: JSON.stringify(amazonHeaders(configuration, pageUrl))
    })
  });
  await responseJson(response, "Amazon Music /showHome");
}
__name(primeWebPlayer, "primeWebPlayer");
async function fetchChartPage(fetchImpl, configuration, url) {
  for (let attempt = 0; attempt < RETRY_ATTEMPTS; attempt += 1) {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: outerHeaders(),
      body: JSON.stringify({ headers: JSON.stringify(amazonHeaders(configuration)) })
    });
    if (response.status === 429) {
      await sleep(Math.min(15e3, 1e3 * 2 ** attempt));
      continue;
    }
    const document = await responseJson(response, "Amazon Music overall chart");
    if (isErrorOnlyPayload(document)) throw new Error("Amazon Music overall chart returned an error template");
    return document;
  }
  throw new Error("Amazon Music overall chart rate-limit retries exhausted");
}
__name(fetchChartPage, "fetchChartPage");
async function scanAmazonChart(fetchImpl = fetch, options = {}) {
  const startRank = Math.max(0, Number(options.startRank) || 0);
  const stopRank = Math.max(startRank + 1, Number(options.stopRank) || AMAZON_MUSIC_TOP_SCAN_RANK);
  const maxPages = Math.max(1, Number(options.maxPages) || 100);
  const pacingWindowMs = Math.max(0, Number(options.pacingWindowMs) || 0);
  const nowImpl = typeof options.nowImpl === "function" ? options.nowImpl : Date.now;
  const sleepImpl = typeof options.sleepImpl === "function" ? options.sleepImpl : sleep;
  const configuration = await amazonConfig(fetchImpl);
  await primeWebPlayer(fetchImpl, configuration);
  const tracks = [];
  const seenUrls = /* @__PURE__ */ new Set();
  const seenTrackIds = /* @__PURE__ */ new Set();
  const pacingStartedAt = nowImpl();
  let url = text(options.startUrl) || OVERALL_CHART_INITIAL_URL;
  let scannedTracks = startRank;
  let pagesScanned = 0;
  let exhausted = false;
  while (scannedTracks < stopRank && pagesScanned < maxPages) {
    if (!url || seenUrls.has(url)) {
      exhausted = true;
      break;
    }
    if (pacingWindowMs > 0 && pagesScanned > 0 && maxPages > 1) {
      const targetElapsedMs = Math.floor(pagesScanned * pacingWindowMs / (maxPages - 1));
      const elapsedMs = Math.max(0, nowImpl() - pacingStartedAt);
      const delayMs = targetElapsedMs - elapsedMs;
      if (delayMs > 0) await sleepImpl(delayMs);
    }
    seenUrls.add(url);
    const document = await fetchChartPage(fetchImpl, configuration, url);
    pagesScanned += 1;
    const fresh = extractAmazonMusicTracks(document).filter((track) => {
      const id = text(track?.amazon_music_id);
      if (!id || seenTrackIds.has(id)) return false;
      seenTrackIds.add(id);
      return true;
    });
    if (!fresh.length) {
      exhausted = true;
      break;
    }
    for (const track of fresh) {
      if (scannedTracks >= stopRank) break;
      scannedTracks += 1;
      tracks.push({ ...track, rank: scannedTracks });
    }
    const next = nextChartsWidgetUrl(document);
    if (scannedTracks >= stopRank) {
      url = next;
      break;
    }
    if (!next || seenUrls.has(next)) {
      exhausted = true;
      url = null;
      break;
    }
    url = next;
  }
  return {
    tracks,
    scanned_tracks: scannedTracks,
    pages_scanned: pagesScanned,
    continuation_url: exhausted ? null : url,
    exhausted,
    pacing_window_ms: pacingWindowMs
  };
}
__name(scanAmazonChart, "scanAmazonChart");
async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((item) => item.toString(16).padStart(2, "0")).join("");
}
__name(sha256, "sha256");
function rankSignature(tracks) {
  return tracks.map((track) => `${track.rank}:${track.amazon_music_id}`).join("|");
}
__name(rankSignature, "rankSignature");
function changedPositions(previous = [], current = []) {
  const prior = new Map(previous.map((track) => [Number(track.rank), text(track.amazon_music_id)]));
  const next = new Map(current.map((track) => [Number(track.rank), text(track.amazon_music_id)]));
  let changed = 0;
  for (let rank = 1; rank <= AMAZON_MUSIC_TOP_SCAN_RANK; rank += 1) {
    if ((prior.get(rank) || null) !== (next.get(rank) || null)) changed += 1;
  }
  return changed;
}
__name(changedPositions, "changedPositions");
async function saveChartUpdate(db, observedAt, previousHash, currentHash, changedCount) {
  if (!db?.prepare) return false;
  await db.prepare(`INSERT OR IGNORE INTO amazon_music_chart_change_events
    (observed_at, chart_key, previous_hash, current_hash, changed_positions)
    VALUES (?, 'jp-popular-songs', ?, ?, ?)`).bind(observedAt, previousHash, currentHash, changedCount).run();
  return true;
}
__name(saveChartUpdate, "saveChartUpdate");
async function monitorAmazonTop500(env, observedAt = Date.now(), fetchImpl = fetch) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (!r2?.put) throw new Error("PAGES_RESPONSE_R2 binding is required");
  const scan = await scanAmazonChart(fetchImpl, {
    startRank: 0,
    stopRank: AMAZON_MUSIC_TOP_SCAN_RANK,
    maxPages: 60
  });
  if (scan.scanned_tracks < AMAZON_MUSIC_TOP_SCAN_RANK) {
    throw new Error(`Amazon top-500 scan incomplete: ${scan.scanned_tracks}`);
  }
  const previous = await getJson(r2, AMAZON_MUSIC_TOP_STATE_KEY);
  const currentHash = await sha256(rankSignature(scan.tracks));
  const previousHash = text(previous?.hash);
  const updated = Boolean(previousHash && previousHash !== currentHash);
  const changedCount = updated ? changedPositions(previous?.tracks, scan.tracks) : 0;
  if (updated) await saveChartUpdate(env?.MINUTE_DB, observedAt, previousHash, currentHash, changedCount);
  await putJson(r2, AMAZON_MUSIC_TOP_STATE_KEY, {
    observed_at: observedAt,
    hash: currentHash,
    tracks: scan.tracks.map(({ rank, amazon_music_id }) => ({ rank, amazon_music_id }))
  });
  return {
    ok: true,
    scanned_tracks: scan.scanned_tracks,
    pages_scanned: scan.pages_scanned,
    initialized: !previousHash,
    updated,
    changed_positions: changedCount
  };
}
__name(monitorAmazonTop500, "monitorAmazonTop500");

// src/amazon-music-top500-history.js
var AMAZON_MUSIC_TOP_CHECK_HISTORY_KEY = "amazon-music/rank-monitor/top-500-check-history.json";
var AMAZON_MUSIC_TOP_CHECK_HISTORY_DAYS = 30;
var AMAZON_MUSIC_TOP_CHECK_HISTORY_MAX = 800;
function integer(value) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}
__name(integer, "integer");
function normalizedStatus(result) {
  if (result?.status === "error") return "error";
  if (result?.initialized) return "initialized";
  return result?.updated ? "updated" : "unchanged";
}
__name(normalizedStatus, "normalizedStatus");
async function recordAmazonTop500Check(env, observedAt = Date.now(), result = {}) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (!r2?.put) throw new Error("PAGES_RESPONSE_R2 binding is required");
  const time = integer(observedAt) ?? Date.now();
  const previous = await getJson(r2, AMAZON_MUSIC_TOP_CHECK_HISTORY_KEY);
  const cutoff = time - AMAZON_MUSIC_TOP_CHECK_HISTORY_DAYS * 864e5;
  const checks = (Array.isArray(previous?.checks) ? previous.checks : []).filter((item) => {
    const at = integer(item?.observed_at);
    return at != null && at >= cutoff && at !== time;
  });
  const entry = {
    observed_at: time,
    status: normalizedStatus(result),
    changed_positions: Math.max(0, integer(result?.changed_positions) ?? 0),
    scanned_tracks: Math.max(0, integer(result?.scanned_tracks) ?? 0),
    pages_scanned: Math.max(0, integer(result?.pages_scanned) ?? 0)
  };
  if (entry.status === "error") {
    entry.error = String(result?.error || "unknown error").slice(0, 240);
  }
  checks.push(entry);
  checks.sort((left, right) => Number(left.observed_at) - Number(right.observed_at));
  const retained = checks.slice(-AMAZON_MUSIC_TOP_CHECK_HISTORY_MAX);
  await putJson(r2, AMAZON_MUSIC_TOP_CHECK_HISTORY_KEY, {
    version: 1,
    retention_days: AMAZON_MUSIC_TOP_CHECK_HISTORY_DAYS,
    updated_at: time,
    checks: retained
  });
  return {
    check_history_recorded: true,
    check_status: entry.status,
    check_history_entries: retained.length
  };
}
__name(recordAmazonTop500Check, "recordAmazonTop500Check");

// src/minute-facts-track-descriptor.js
function normalizedIsrc3(value) {
  return text(value)?.toUpperCase() || null;
}
__name(normalizedIsrc3, "normalizedIsrc");
function normalizedLegacyTrack(title, artist) {
  const titleKey = text(title)?.toLowerCase() || "";
  const artistKey2 = text(artist)?.toLowerCase() || "";
  return titleKey || artistKey2 ? `${titleKey}${artistKey2}` : null;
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
  const amazonMusicId2 = text(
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
    amazonMusicId2 ? { type: "amazon_music_id", value: amazonMusicId2 } : null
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

// src/minute-track-resolution-optimized.js
var D1_SAFE_BOUND_PARAMETERS = 80;
var IDENTITY_BINDINGS_PER_DESCRIPTOR = 4;
var TRACK_INSERT_BINDINGS = 8;
var TRACK_UPDATE_BINDINGS = 8;
var ALIAS_UPSERT_BINDINGS = 6;
var ALIAS_VALUE_CHUNK_SIZE = D1_SAFE_BOUND_PARAMETERS - 1;
var IDENTITY_DESCRIPTOR_CHUNK_SIZE = Math.floor(
  D1_SAFE_BOUND_PARAMETERS / IDENTITY_BINDINGS_PER_DESCRIPTOR
);
var TRACK_INSERT_BATCH_LIMIT = Math.floor(D1_SAFE_BOUND_PARAMETERS / TRACK_INSERT_BINDINGS);
var TRACK_UPDATE_BATCH_LIMIT = Math.floor(D1_SAFE_BOUND_PARAMETERS / TRACK_UPDATE_BINDINGS);
var ALIAS_UPSERT_BATCH_LIMIT = Math.floor(D1_SAFE_BOUND_PARAMETERS / ALIAS_UPSERT_BINDINGS);
function normalizedIsrc4(value) {
  return text(value)?.toUpperCase() || null;
}
__name(normalizedIsrc4, "normalizedIsrc");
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
__name(mergeMetadata, "mergeMetadata");
async function metadataRows(db, spotifyIds) {
  if (!db?.prepare || !spotifyIds.length) return [];
  const rows = [];
  for (const part of chunks2(spotifyIds)) {
    const placeholders4 = part.map(() => "?").join(",");
    const result = await db.prepare(`SELECT spotify_id,title,artist
      FROM sh_track_metadata WHERE spotify_id IN (${placeholders4})`).bind(...part).all();
    rows.push(...result.results || []);
  }
  return rows;
}
__name(metadataRows, "metadataRows");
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
__name(loadUnresolvedMetadata, "loadUnresolvedMetadata");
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
__name(aliasPairs, "aliasPairs");
function aliasValuesByType(descriptors) {
  const grouped = /* @__PURE__ */ new Map();
  for (const alias of aliasPairs(descriptors)) {
    const values = grouped.get(alias.type) || [];
    values.push(alias.value);
    grouped.set(alias.type, values);
  }
  return grouped;
}
__name(aliasValuesByType, "aliasValuesByType");
async function loadAliasMap(db, descriptors, observations) {
  const result = /* @__PURE__ */ new Map();
  for (const [aliasType, values] of aliasValuesByType(descriptors)) {
    for (const part of chunks2(values, ALIAS_VALUE_CHUNK_SIZE)) {
      const placeholders4 = part.map(() => "?").join(",");
      const rows = await db.prepare(`SELECT alias_type,alias_value,track_id,last_seen_at
        FROM sh_track_aliases
        WHERE alias_type=? AND alias_value IN (${placeholders4})`).bind(aliasType, ...part).all();
      for (const row of rows.results || []) {
        const key = aliasKey(row.alias_type, row.alias_value);
        result.set(key, integerOrNull(row.track_id));
        observations.set(key, row);
      }
    }
  }
  return result;
}
__name(loadAliasMap, "loadAliasMap");
async function addUnaliasedIsrcRows(db, descriptors, aliases) {
  const missing = descriptors.filter((descriptor) => descriptor.isrc && !aliases.has(aliasKey("isrc", normalizedIsrc4(descriptor.isrc))) && (descriptor.aliases || []).some((alias) => aliases.has(aliasKey(alias.type, alias.value))));
  if (!missing.length) return aliases;
  const identities = await loadTrackIdentityMap(db, missing);
  for (const descriptor of missing) {
    const key = aliasKey("isrc", normalizedIsrc4(descriptor.isrc));
    if (identities.has(key)) aliases.set(key, identities.get(key));
  }
  return aliases;
}
__name(addUnaliasedIsrcRows, "addUnaliasedIsrcRows");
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
__name(assignAliases, "assignAliases");
function identityQuery(descriptors) {
  const canonicalKeys = unique(descriptors.map((value) => text(value.canonicalKey)));
  const isrcs = unique(descriptors.map((value) => normalizedIsrc4(value.isrc)));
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
__name(identityQuery, "identityQuery");
function addTrackIdentityRows(map, rows) {
  for (const row of rows || []) {
    const id = integerOrNull(row.id);
    if (id == null) continue;
    if (row.canonical_key) map.set(`canonical:${row.canonical_key}`, id);
    const isrc = normalizedIsrc4(row.isrc);
    if (isrc) map.set(aliasKey("isrc", isrc), id);
    const spotifyId = text(row.spotify_id);
    if (spotifyId) map.set(aliasKey("spotify_id", spotifyId), id);
    const stationheadId = integerOrNull(row.stationhead_track_id);
    if (stationheadId != null) map.set(aliasKey("stationhead_track_id", String(stationheadId)), id);
  }
}
__name(addTrackIdentityRows, "addTrackIdentityRows");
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
__name(loadTrackIdentityMap, "loadTrackIdentityMap");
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
__name(assignTrackRows, "assignTrackRows");
async function runStatementBatches(db, statements, statementLimit) {
  for (const part of chunks2(statements, statementLimit)) {
    if (part.length) await db.batch(part);
  }
}
__name(runStatementBatches, "runStatementBatches");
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
__name(insertTracks, "insertTracks");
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
__name(persistTrackAliases, "persistTrackAliases");
async function runSubstage(name, operation) {
  try {
    return await operation();
  } catch (error) {
    const wrapped = new Error(`${name}: ${String(error?.message || error)}`);
    wrapped.cause = error;
    throw wrapped;
  }
}
__name(runSubstage, "runSubstage");
async function resolveTracksAliasFirst(db, fallbackDb, tracks, observedAt) {
  if (!Array.isArray(tracks) || !tracks.length) return [];
  const observations = /* @__PURE__ */ new Map();
  let descriptors = tracks.map((track, index) => buildTrackDescriptor(track, {}, index));
  assignAliases(descriptors, await runSubstage(
    "load_alias_map_initial",
    async () => addUnaliasedIsrcRows(db, descriptors, await loadAliasMap(db, descriptors, observations))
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
      async () => addUnaliasedIsrcRows(db, enrichedUnresolved, await loadAliasMap(db, enrichedUnresolved, observations))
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
__name(resolveTracksAliasFirst, "resolveTracksAliasFirst");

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
function normalizedText(value) {
  return String(value ?? "").trim();
}
__name(normalizedText, "normalizedText");
function trackTitleValue(value) {
  const text3 = normalizedText(value);
  if (!text3) return null;
  return TITLE_PLACEHOLDERS.has(text3.normalize("NFKC").toLowerCase()) ? null : text3;
}
__name(trackTitleValue, "trackTitleValue");
function trackArtistValue(value) {
  const text3 = normalizedText(value);
  if (!text3) return null;
  return ARTIST_PLACEHOLDERS.has(text3.normalize("NFKC").toLowerCase()) ? null : text3;
}
__name(trackArtistValue, "trackArtistValue");

// src/track-title-artist-identity.js
var QUERY_BINDING_CHUNK_SIZE = 79;
function normalizedIsrc5(value) {
  const normalized = String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(normalized) ? normalized : null;
}
__name(normalizedIsrc5, "normalizedIsrc");
function normalizedName(value, type) {
  const usable = type === "title" ? trackTitleValue(value) : trackArtistValue(value);
  if (!usable) return null;
  return usable.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}
__name(normalizedName, "normalizedName");
function trackTitleArtistKey(value) {
  const title = normalizedName(value?.title, "title");
  const artist = normalizedName(value?.artist, "artist");
  return title && artist ? `${title}${artist}` : null;
}
__name(trackTitleArtistKey, "trackTitleArtistKey");
function titleVariants(tracks, limit) {
  const result = /* @__PURE__ */ new Set();
  for (const track of tracks || []) {
    if (result.size >= limit * 2) break;
    const title = trackTitleValue(track?.title);
    const artist = trackArtistValue(track?.artist);
    if (!title || !artist) continue;
    if (text(track?.spotify_id) || normalizedIsrc5(track?.isrc)) continue;
    result.add(title);
    result.add(title.normalize("NFKC"));
  }
  return [...result].filter(Boolean).slice(0, limit * 2);
}
__name(titleVariants, "titleVariants");
function placeholders2(count) {
  return Array.from({ length: count }, () => "?").join(",");
}
__name(placeholders2, "placeholders");
function missingSchema(error) {
  return /no such table|no such column/i.test(String(error?.message || error));
}
__name(missingSchema, "missingSchema");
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
__name(safeRows, "safeRows");
async function primaryCandidateRows(db, titles) {
  const rows = [];
  for (let offset = 0; offset < titles.length; offset += QUERY_BINDING_CHUNK_SIZE) {
    const part = titles.slice(offset, offset + QUERY_BINDING_CHUNK_SIZE);
    const marks = placeholders2(part.length);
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
__name(primaryCandidateRows, "primaryCandidateRows");
async function canonicalCandidateRows(db, titles) {
  return primaryCandidateRows(db, titles);
}
__name(canonicalCandidateRows, "canonicalCandidateRows");
async function fallbackTitleCandidateRows(db, titles) {
  const rows = [];
  for (let offset = 0; offset < titles.length; offset += QUERY_BINDING_CHUNK_SIZE) {
    const part = titles.slice(offset, offset + QUERY_BINDING_CHUNK_SIZE);
    const marks = placeholders2(part.length);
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
__name(fallbackTitleCandidateRows, "fallbackTitleCandidateRows");
async function metadataRowsByIdentity(db, resolvedRows) {
  const spotifyIds = [...new Set((resolvedRows || []).filter((row) => !text(row?.thumbnail_url)).map((row) => text(row?.spotify_id)).filter(Boolean))];
  const isrcs = [...new Set((resolvedRows || []).filter((row) => !text(row?.thumbnail_url)).map((row) => normalizedIsrc5(row?.isrc)).filter(Boolean))];
  const rows = [];
  for (let offset = 0; offset < spotifyIds.length; offset += QUERY_BINDING_CHUNK_SIZE) {
    const part = spotifyIds.slice(offset, offset + QUERY_BINDING_CHUNK_SIZE);
    rows.push(...await safeRows(db, `SELECT spotify_id,isrc,title,artist,
        thumbnail_url,fetched_at
      FROM sh_track_metadata
      WHERE spotify_id IN (${placeholders2(part.length)})`, part));
  }
  for (let offset = 0; offset < isrcs.length; offset += QUERY_BINDING_CHUNK_SIZE) {
    const part = isrcs.slice(offset, offset + QUERY_BINDING_CHUNK_SIZE);
    rows.push(...await safeRows(db, `SELECT NULL AS spotify_id,isrc,title,artist,
        thumbnail_url,fetched_at
      FROM sh_isrc_metadata
      WHERE isrc IN (${placeholders2(part.length)})`, part));
  }
  return rows;
}
__name(metadataRowsByIdentity, "metadataRowsByIdentity");
function requestedKeys(tracks, limit) {
  const result = /* @__PURE__ */ new Map();
  for (const track of tracks || []) {
    if (result.size >= limit) break;
    if (text(track?.spotify_id) || normalizedIsrc5(track?.isrc)) continue;
    const key = trackTitleArtistKey(track);
    if (!key || result.has(key)) continue;
    result.set(key, {
      title: trackTitleValue(track?.title),
      artist: trackArtistValue(track?.artist)
    });
  }
  return result;
}
__name(requestedKeys, "requestedKeys");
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
    const isrcs = new Set(matches.map((row) => normalizedIsrc5(row?.isrc)).filter(Boolean));
    const spotifyId = spotifyIds.size === 1 ? [...spotifyIds][0] : null;
    const isrc = isrcs.size === 1 ? [...isrcs][0] : null;
    if (!spotifyId && !isrc) continue;
    const compatible = matches.filter((row) => {
      const rowSpotify = text(row?.spotify_id);
      const rowIsrc = normalizedIsrc5(row?.isrc);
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
__name(resolveRows, "resolveRows");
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
__name(loadTitleArtistIdentityRows, "loadTitleArtistIdentityRows");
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
    if (text(track.spotify_id) || normalizedIsrc5(track.isrc)) return track;
    const row = byKey.get(trackTitleArtistKey(track));
    if (!row) return track;
    const spotifyId = text(row.spotify_id);
    const isrc = normalizedIsrc5(row.isrc);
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
__name(attachTitleArtistIdentity, "attachTitleArtistIdentity");

// src/amazon-music-track-identity.js
var AMAZON_ALIAS_TYPE = "amazon_music_id";
var ALIAS_LOOKUP_CHUNK_SIZE = 79;
var TRACK_LOOKUP_CHUNK_SIZE = 79;
var REPAIR_BATCH_SIZE = 20;
var TITLE_ARTIST_LOOKUP_CHUNK_SIZE = 40;
function normalizedIsrc6(value) {
  return text(value)?.toUpperCase() || null;
}
__name(normalizedIsrc6, "normalizedIsrc");
function normalizedIdentityText(value) {
  return text(value)?.normalize("NFKC").replace(/\s+/g, " ").toLowerCase() || null;
}
__name(normalizedIdentityText, "normalizedIdentityText");
function amazonMusicId(track = {}) {
  return text(
    track.amazonMusicId ?? track.amazon_music_id ?? track.amazonTrackId ?? track.amazon_track_id
  );
}
__name(amazonMusicId, "amazonMusicId");
function normalizedTrack(track = {}, position = 0) {
  return {
    position,
    amazon_music_id: amazonMusicId(track),
    isrc: normalizedIsrc6(track.isrc),
    title: text(track.title),
    artist: text(track.artist)
  };
}
__name(normalizedTrack, "normalizedTrack");
async function loadKnownAmazonAliases(db, amazonIds) {
  const result = /* @__PURE__ */ new Map();
  for (const part of chunks2([...new Set(amazonIds.filter(Boolean))], ALIAS_LOOKUP_CHUNK_SIZE)) {
    const placeholders4 = part.map(() => "?").join(",");
    const rows = await db.prepare(`SELECT alias_value,track_id
      FROM sh_track_aliases
      WHERE alias_type='${AMAZON_ALIAS_TYPE}'
        AND alias_value IN (${placeholders4})`).bind(...part).all();
    for (const row of rows?.results || []) {
      const id = Number(row?.track_id);
      const value = text(row?.alias_value);
      if (value && Number.isSafeInteger(id) && id > 0) result.set(value, id);
    }
  }
  return result;
}
__name(loadKnownAmazonAliases, "loadKnownAmazonAliases");
async function loadKnownTrackRows(db, trackIds) {
  const result = /* @__PURE__ */ new Map();
  const ids = [...new Set(trackIds.map((value) => Number(value)).filter((value) => Number.isSafeInteger(value) && value > 0))];
  for (const part of chunks2(ids, TRACK_LOOKUP_CHUNK_SIZE)) {
    const placeholders4 = part.map(() => "?").join(",");
    const rows = await db.prepare(`SELECT id,title,artist,isrc
      FROM sh_tracks WHERE id IN (${placeholders4})`).bind(...part).all();
    for (const row of rows?.results || []) {
      const id = Number(row?.id);
      if (Number.isSafeInteger(id) && id > 0) result.set(id, row);
    }
  }
  return result;
}
__name(loadKnownTrackRows, "loadKnownTrackRows");
function compatibleKnownTrack(track, known) {
  if (!known) return true;
  const incomingTitle = normalizedIdentityText(track?.title);
  const knownTitle = normalizedIdentityText(known?.title);
  if (incomingTitle && knownTitle && incomingTitle !== knownTitle) return false;
  const incomingArtist = normalizedIdentityText(track?.artist);
  const knownArtist = normalizedIdentityText(known?.artist);
  if (incomingArtist && knownArtist && incomingArtist !== knownArtist) return false;
  return true;
}
__name(compatibleKnownTrack, "compatibleKnownTrack");
async function hydrateUniqueIsrcFromLocalMetadata(db, tracks) {
  const candidates = tracks.filter((track) => !track.trackId && !track.isrc && track.title && track.artist);
  if (!candidates.length) return;
  const rows = [];
  for (const part of chunks2(candidates, TITLE_ARTIST_LOOKUP_CHUNK_SIZE)) {
    rows.push(...await loadTitleArtistIdentityRows(db, part, part.length));
  }
  if (!rows.length) return;
  const hydrated = attachTitleArtistIdentity(candidates, rows);
  const byPosition = new Map(hydrated.filter((track) => normalizedIsrc6(track?.isrc)).map((track) => [track.position, normalizedIsrc6(track.isrc)]));
  for (const track of tracks) {
    const isrc = byPosition.get(track.position);
    if (isrc) track.isrc = isrc;
  }
}
__name(hydrateUniqueIsrcFromLocalMetadata, "hydrateUniqueIsrcFromLocalMetadata");
async function repairAmazonAliasConflicts(db, resolved, observedAt) {
  const statements = resolved.filter((track) => track.amazon_music_id && Number.isSafeInteger(Number(track.trackId))).map((track) => {
    const trackId = Number(track.trackId);
    return db.prepare(`UPDATE sh_track_aliases SET
          track_id=?,last_seen_at=MAX(last_seen_at,?)
        WHERE alias_type='${AMAZON_ALIAS_TYPE}' AND alias_value=? AND track_id<>?`).bind(trackId, observedAt, track.amazon_music_id, trackId);
  });
  for (const part of chunks2(statements, REPAIR_BATCH_SIZE)) {
    if (part.length) await db.batch(part);
  }
}
__name(repairAmazonAliasConflicts, "repairAmazonAliasConflicts");
async function resolveAmazonMusicTracks(db, tracks, observedAt = Date.now()) {
  if (!db?.prepare || !Array.isArray(tracks) || !tracks.length) return [];
  const normalized = tracks.map((track, index) => normalizedTrack(track, index));
  const knownAliases = await loadKnownAmazonAliases(
    db,
    normalized.map((track) => track.amazon_music_id)
  );
  const knownTrackRows = await loadKnownTrackRows(db, [...knownAliases.values()]);
  const result = normalized.map((track) => {
    const trackId = track.amazon_music_id ? knownAliases.get(track.amazon_music_id) ?? null : null;
    const known = trackId == null ? null : knownTrackRows.get(Number(trackId));
    return {
      ...track,
      trackId: trackId != null && compatibleKnownTrack(track, known) ? trackId : null
    };
  });
  await hydrateUniqueIsrcFromLocalMetadata(db, result);
  const firstSeenWithIsrc = [];
  const firstSeenIndexes = [];
  for (let index = 0; index < result.length; index += 1) {
    const track = result[index];
    if (!track.amazon_music_id || !track.isrc) continue;
    firstSeenIndexes.push(index);
    firstSeenWithIsrc.push(track);
  }
  if (firstSeenWithIsrc.length) {
    const resolved = await resolveTracksAliasFirst(db, null, firstSeenWithIsrc, observedAt);
    await repairAmazonAliasConflicts(db, resolved, observedAt);
    for (let offset = 0; offset < resolved.length; offset += 1) {
      result[firstSeenIndexes[offset]] = resolved[offset];
    }
  }
  return result;
}
__name(resolveAmazonMusicTracks, "resolveAmazonMusicTracks");

// src/amazon-music-title-tracks.js
var TITLES = Object.freeze({
  "\u4E43\u6728\u574246": ["\u3050\u308B\u3050\u308B\u30AB\u30FC\u30C6\u30F3", "\u304A\u3044\u3067\u30B7\u30E3\u30F3\u30D7\u30FC", "\u8D70\u308C!Bicycle", "\u5236\u670D\u306E\u30DE\u30CD\u30AD\u30F3", "\u541B\u306E\u540D\u306F\u5E0C\u671B", "\u30AC\u30FC\u30EB\u30BA\u30EB\u30FC\u30EB", "\u30D0\u30EC\u30C3\u30BF", "\u6C17\u3065\u3044\u305F\u3089\u7247\u60F3\u3044", "\u590F\u306EFree&Easy", "\u4F55\u5EA6\u76EE\u306E\u9752\u7A7A\u304B?", "\u547D\u306F\u7F8E\u3057\u3044", "\u592A\u967D\u30CE\u30C3\u30AF", "\u4ECA\u3001\u8A71\u3057\u305F\u3044\u8AB0\u304B\u304C\u3044\u308B", "\u30CF\u30EB\u30B8\u30AA\u30F3\u304C\u54B2\u304F\u9803", "\u88F8\u8DB3\u3067Summer", "\u30B5\u30E8\u30CA\u30E9\u306E\u610F\u5473", "\u30A4\u30F3\u30D5\u30EB\u30A8\u30F3\u30B5\u30FC", "\u9003\u3052\u6C34", "\u3044\u3064\u304B\u3067\u304D\u308B\u304B\u3089\u4ECA\u65E5\u3067\u304D\u308B", "\u30B7\u30F3\u30AF\u30ED\u30CB\u30B7\u30C6\u30A3", "\u30B8\u30B3\u30C1\u30E5\u30FC\u3067\u884C\u3053\u3046!", "\u5E30\u308A\u9053\u306F\u9060\u56DE\u308A\u3057\u305F\u304F\u306A\u308B", "Sing Out!", "\u591C\u660E\u3051\u307E\u3067\u5F37\u304C\u3089\u306A\u304F\u3066\u3082\u3044\u3044", "\u3057\u3042\u308F\u305B\u306E\u4FDD\u8B77\u8272", "\u50D5\u306F\u50D5\u3092\u597D\u304D\u306B\u306A\u308B", "\u3054\u3081\u3093\u306DFingers crossed", "\u541B\u306B\u53F1\u3089\u308C\u305F", "Actually...", "\u597D\u304D\u3068\u3044\u3046\u306E\u306F\u30ED\u30C3\u30AF\u3060\u305C\uFF01", "\u3053\u3053\u306B\u306F\u306A\u3044\u3082\u306E", "\u4EBA\u306F\u5922\u3092\u4E8C\u5EA6\u898B\u308B", "\u304A\u3072\u3068\u308A\u3055\u307E\u5929\u56FD", "Monopoly", "\u30C1\u30E3\u30F3\u30B9\u306F\u5E73\u7B49", "\u30C1\u30FC\u30C8\u30C7\u30A4", "\u6B69\u9053\u6A4B", "\u30CD\u30FC\u30D6\u30EB\u30AA\u30EC\u30F3\u30B8", "Same numbers", "\u30D3\u30EA\u30E4\u30CB", "\u6700\u5F8C\u306B\u968E\u6BB5\u3092\u99C6\u3051\u4E0A\u304C\u3063\u305F\u306E\u306F\u3044\u3064\u3060\uFF1F", "\u662F\u975E\u306B\u53CA\u3070\u305A"],
  "\u6AFB\u574246": ["Nobody's fault", "BAN", "\u6D41\u308C\u5F3E", "\u4E94\u6708\u96E8\u3088", "\u685C\u6708", "Start over!", "\u627F\u8A8D\u6B32\u6C42", "\u4F55\u6B73\u306E\u9803\u306B\u623B\u308A\u305F\u3044\u306E\u304B\uFF1F", "\u81EA\u696D\u81EA\u5F97", "I want tomorrow to come", "UDAGAWA GENERATION", "Make or Break", "Unhappy birthday\u69CB\u6587", "The growing up train", "Lonesome rabbit", "What's \u201CKAZOKU\u201D?", "\u611BMUST BE"],
  "\u65E5\u5411\u574246": ["\u30AD\u30E5\u30F3", "\u30C9\u30EC\u30DF\u30BD\u30E9\u30B7\u30C9", "\u3053\u3093\u306A\u306B\u597D\u304D\u306B\u306A\u3063\u3061\u3083\u3063\u3066\u3044\u3044\u306E\uFF1F", "\u30BD\u30F3\u30CA\u30B3\u30C8\u30CA\u30A4\u30E8", "\u541B\u3057\u304B\u52DD\u305F\u3093", "\u3063\u3066\u304B", "\u50D5\u306A\u3093\u304B", "\u6708\u3068\u661F\u304C\u8E0A\u308BMidnight", "One choice", "Am I ready?", "\u541B\u306F\u30CF\u30CB\u30FC\u30C7\u30E5\u30FC", "\u7D76\u5BFE\u7684\u7B2C\u516D\u611F", "\u5352\u696D\u5199\u771F\u3060\u3051\u304C\u77E5\u3063\u3066\u308B", "Love yourself!", "\u304A\u9858\u3044\u30D0\u30C3\u30CF\uFF01", "\u30AF\u30EA\u30D5\u30CF\u30F3\u30AC\u30FC", "Kind of love", "\u30A4\u30C1\u30E3\u30A4\u30C1\u30E3\u866B"]
});
var normalize = /* @__PURE__ */ __name((value) => String(value || "").normalize("NFKC").toLocaleLowerCase("ja").replace(/[\p{P}\p{S}\s]+/gu, ""), "normalize");
var KEYS = new Map(Object.entries(TITLES).map(([group, titles]) => [group, new Set(titles.map(normalize))]));
function isAmazonMusicTitleTrack(track) {
  return Boolean(KEYS.get(String(track?.group_name || "").trim())?.has(normalize(track?.title)));
}
__name(isAmazonMusicTitleTrack, "isAmazonMusicTitleTrack");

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
function pagesR2ResponseKey(modelKey2) {
  const key = normalizedModelKey(modelKey2);
  return key ? `${R2_RESPONSE_KEY_PREFIX}${encodeURIComponent(key)}.json` : null;
}
__name(pagesR2ResponseKey, "pagesR2ResponseKey");
async function saveMaterializedR2Response(r2, modelKey2, body, status, headers, now, cadenceSeconds, metadata = {}) {
  const key = pagesR2ResponseKey(modelKey2);
  if (!key || typeof r2?.put !== "function") return null;
  if (modelKey2 === "followers") {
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

// src/amazon-music-daily-50k.js
var AMAZON_MUSIC_DAILY_SCAN_TARGET_RANK = 5e4;
var AMAZON_MUSIC_DAILY_SCAN_PAGES_PER_RUN = 20;
var AMAZON_MUSIC_DAILY_SCAN_PACING_WINDOW_MS = 12e3;
var AMAZON_MUSIC_DAILY_SCAN_STATE_KEY = "amazon-music/rank-monitor/daily-50k.json";
var AMAZON_MUSIC_DAILY_SCAN_HISTORY_KEY = "amazon-music/rank-monitor/daily-50k-history.json";
var AMAZON_MUSIC_READ_MODEL_KEY = "amazon-music/read-model/latest.json";
var AMAZON_MUSIC_PAGES_MODEL_KEY = "amazon-music";
var READ_MODEL_HISTORY_DAYS = 365;
var SCAN_HISTORY_LIMIT = 200;
var GROUP_NAMES = /* @__PURE__ */ new Set(["\u4E43\u6728\u574246", "\u6AFB\u574246", "\u65E5\u5411\u574246"]);
var GROUP_ALIASES = Object.freeze([
  ["\u6AFB\u574246", ["\u6AFB\u574246", "Sakurazaka46", "Sakurazaka 46"]],
  ["\u65E5\u5411\u574246", ["\u65E5\u5411\u574246", "Hinatazaka46", "Hinatazaka 46"]],
  ["\u4E43\u6728\u574246", ["\u4E43\u6728\u574246", "Nogizaka46", "Nogizaka 46"]]
]);
function canonicalGroup(artist) {
  const value = text(artist)?.normalize("NFKC").toLowerCase() || "";
  for (const [group, aliases] of GROUP_ALIASES) {
    if (aliases.some((alias) => value.includes(alias.normalize("NFKC").toLowerCase()))) return group;
  }
  return null;
}
__name(canonicalGroup, "canonicalGroup");
function groupTracks(rows) {
  return (Array.isArray(rows) ? rows : []).flatMap((track) => {
    const groupName = canonicalGroup(track?.artist);
    if (!groupName) return [];
    return [{ ...track, group_name: groupName }];
  });
}
__name(groupTracks, "groupTracks");
function cycleMap(state) {
  const result = /* @__PURE__ */ new Map();
  for (const track of Array.isArray(state?.cycle_tracks) ? state.cycle_tracks : []) {
    const id = text(track?.amazon_music_id);
    if (id) result.set(id, track);
  }
  return result;
}
__name(cycleMap, "cycleMap");
async function recordScanEvent(r2, entry) {
  const previous = await getJson(r2, AMAZON_MUSIC_DAILY_SCAN_HISTORY_KEY);
  const events = Array.isArray(previous?.events) ? previous.events : [];
  events.push({ version: 1, ...entry });
  const retained = events.filter((item) => Number.isFinite(Number(item?.observed_at))).sort((a, b) => Number(a.observed_at) - Number(b.observed_at)).slice(-SCAN_HISTORY_LIMIT);
  await putJson(r2, AMAZON_MUSIC_DAILY_SCAN_HISTORY_KEY, {
    version: 1,
    updated_at: Number(entry?.observed_at) || Date.now(),
    events: retained
  });
  return retained.length;
}
__name(recordScanEvent, "recordScanEvent");
function shouldRestartAmazonDaily50k(state, currentTop500Hash) {
  const baseline = text(state?.baseline_top500_hash);
  const current = text(currentTop500Hash);
  return Boolean(state?.status === "active" && baseline && current && baseline !== current);
}
__name(shouldRestartAmazonDaily50k, "shouldRestartAmazonDaily50k");
async function observeTop500(env, observedAt, fetchImpl) {
  const result = await monitorAmazonTop500(env, observedAt, fetchImpl);
  await recordAmazonTop500Check(env, observedAt, result);
  const snapshot = await getJson(env?.PAGES_RESPONSE_R2, AMAZON_MUSIC_TOP_STATE_KEY);
  return { ...result, hash: text(snapshot?.hash) };
}
__name(observeTop500, "observeTop500");
async function resolveTrackIds(db, observedTracks, previousTracks, observedAt) {
  const ids = /* @__PURE__ */ new Map();
  for (const track of previousTracks) {
    const id = text(track?.amazon_music_id);
    const trackId = safeIntegerOrNull(track?.track_id);
    if (id && trackId != null) ids.set(id, trackId);
  }
  if (!db?.prepare || !observedTracks.length) return ids;
  const resolved = await resolveAmazonMusicTracks(db, observedTracks, observedAt);
  for (const item of resolved) {
    const id = text(item?.amazon_music_id);
    if (!id) continue;
    const trackId = safeIntegerOrNull(item?.trackId);
    if (trackId != null) ids.set(id, trackId);
    else ids.delete(id);
  }
  return ids;
}
__name(resolveTrackIds, "resolveTrackIds");
function historyPoint(snapshotDate, observedAt, tracks) {
  return {
    snapshot_date: snapshotDate,
    observed_at: observedAt,
    follower_count: null,
    tracks: tracks.map((track) => ({
      amazon_music_id: track.amazon_music_id,
      track_id: track.track_id ?? null,
      group_name: track.group_name ?? null,
      amazon_rank: safeIntegerOrNull(track.amazon_rank)
    }))
  };
}
__name(historyPoint, "historyPoint");
async function publishCompletedScan(env, state, observedAt) {
  const r2 = env?.PAGES_RESPONSE_R2;
  const previousModel = await getJson(r2, AMAZON_MUSIC_READ_MODEL_KEY);
  if (Number(previousModel?.observed_at) > Number(observedAt)) return { published: false, reason: "stale-observation" };
  const previousTracks = Array.isArray(previousModel?.tracks) ? previousModel.tracks : [];
  const observedTracks = [...cycleMap(state).values()].filter((track) => GROUP_NAMES.has(text(track?.group_name))).filter((track) => text(track?.amazon_music_id) && safeIntegerOrNull(track?.rank) != null);
  const trackIdByAmazonId = await resolveTrackIds(env?.MINUTE_DB, observedTracks, previousTracks, observedAt);
  const canonicalMetadata = await loadAmazonMusicCanonicalMetadata(env?.MINUTE_DB, trackIdByAmazonId);
  const byId = /* @__PURE__ */ new Map();
  for (const track of previousTracks) {
    const id = text(track?.amazon_music_id);
    const groupName = text(track?.group_name);
    if (!id || !GROUP_NAMES.has(groupName)) continue;
    byId.set(id, {
      ...track,
      amazon_music_id: id,
      group_name: groupName,
      amazon_rank: null
    });
  }
  for (const track of observedTracks) {
    const id = text(track?.amazon_music_id);
    if (!id) continue;
    const current = byId.get(id) || null;
    const trackId = trackIdByAmazonId.get(id) ?? safeIntegerOrNull(current?.track_id) ?? null;
    const canonical = trackId == null ? null : canonicalMetadata.get(Number(trackId));
    const next = {
      amazon_music_id: id,
      track_id: trackId,
      group_name: text(track?.group_name) || current?.group_name || null,
      title: canonical?.title || current?.title || text(track?.title) || "\u66F2\u540D\u4E0D\u660E",
      album: text(track?.album) || current?.album || null,
      image: text(track?.image) || current?.image || null,
      amazon_rank: safeIntegerOrNull(track?.rank)
    };
    byId.set(id, { ...next, is_title_track: isAmazonMusicTitleTrack(next) });
  }
  const snapshotDate = jstDate(observedAt);
  const tracks = addAmazonMusicRankChanges(
    labelAmazonMusicVariants([...byId.values()]),
    previousModel?.history,
    snapshotDate
  ).sort((left, right) => {
    const lr = safeIntegerOrNull(left?.amazon_rank) ?? Number.MAX_SAFE_INTEGER;
    const rr = safeIntegerOrNull(right?.amazon_rank) ?? Number.MAX_SAFE_INTEGER;
    return lr - rr || String(left?.group_name || "").localeCompare(String(right?.group_name || ""), "ja") || String(left?.title || "").localeCompare(String(right?.title || ""), "ja");
  });
  const history = (Array.isArray(previousModel?.history) ? previousModel.history : []).filter((item) => /^\d{4}-\d{2}-\d{2}$/.test(String(item?.snapshot_date || ""))).filter((item) => item.snapshot_date !== snapshotDate).slice(-(READ_MODEL_HISTORY_DAYS - 1));
  history.push(historyPoint(snapshotDate, observedAt, tracks));
  const model = {
    version: 4,
    source: "amazon-music-jp-overall-50k-sakamichi",
    artist_id: null,
    artist_name: "\u5742\u90533\u30B0\u30EB\u30FC\u30D7",
    artists: ["\u4E43\u6728\u574246", "\u6AFB\u574246", "\u65E5\u5411\u574246"],
    snapshot_date: snapshotDate,
    observed_at: observedAt,
    follower: null,
    track_count: tracks.length,
    tracks,
    history,
    scan: {
      scan_id: state.scan_id,
      scanned_tracks: safeIntegerOrNull(state.scanned_tracks) || 0,
      target_rank: AMAZON_MUSIC_DAILY_SCAN_TARGET_RANK,
      complete: true,
      exhausted: Boolean(state.exhausted),
      restarts: safeIntegerOrNull(state.restarts) || 0
    }
  };
  await putJson(r2, AMAZON_MUSIC_READ_MODEL_KEY, model);
  const objectKey = pagesR2ResponseKey(AMAZON_MUSIC_PAGES_MODEL_KEY);
  if (!objectKey) throw new Error("Amazon Music public read-model key is unavailable");
  await putJson(r2, objectKey, {
    version: 1,
    status: 200,
    headers: PUBLIC_HEADERS,
    updated_at: observedAt,
    cadence_seconds: 86400,
    source_revision: `amazon-music-50k:${state.scan_id}:${state.scanned_tracks}:${observedAt}`,
    renderer_revision: "amazon-music-50k-v1",
    body: JSON.stringify({ ok: true, ...model })
  });
  return { published: true, tracks: tracks.length, ranked_tracks: tracks.filter((track) => safeIntegerOrNull(track?.amazon_rank) != null).length };
}
__name(publishCompletedScan, "publishCompletedScan");
function freshState({ observedAt, topHash, previous, reason }) {
  const restarts = reason === "top-500-update" ? Math.max(0, safeIntegerOrNull(previous?.restarts) || 0) + 1 : 0;
  return {
    version: 1,
    status: "active",
    scan_id: `${Number(observedAt) || Date.now()}${restarts ? `-r${restarts}` : ""}`,
    snapshot_date: jstDate(observedAt),
    started_at: observedAt,
    updated_at: observedAt,
    baseline_top500_hash: text(topHash),
    scanned_tracks: 0,
    next_url: null,
    complete: false,
    exhausted: false,
    cycle_tracks: [],
    restarts,
    start_reason: reason
  };
}
__name(freshState, "freshState");
async function startAmazonDaily50kScan(env, observedAt = Date.now(), fetchImpl = fetch) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (!r2?.put) throw new Error("PAGES_RESPONSE_R2 binding is required");
  const previous = await getJson(r2, AMAZON_MUSIC_DAILY_SCAN_STATE_KEY);
  if (Number(previous?.started_at) > Number(observedAt)) return { ok: true, skipped: true, reason: "stale-scan-trigger" };
  if (Number(previous?.started_at) === Number(observedAt)) return continueAmazonDaily50kScan(env, observedAt, fetchImpl);
  if (previous?.publication_pending) await continueAmazonDaily50kScan(env, observedAt, fetchImpl);
  const top = await observeTop500(env, observedAt, fetchImpl);
  const state = freshState({ observedAt, topHash: top.hash, previous, reason: "daily-05-jst" });
  await putJson(r2, AMAZON_MUSIC_DAILY_SCAN_STATE_KEY, state);
  await recordScanEvent(r2, {
    event: "started",
    observed_at: observedAt,
    scan_id: state.scan_id,
    reason: "daily-05-jst",
    target_rank: AMAZON_MUSIC_DAILY_SCAN_TARGET_RANK,
    pages_per_run: AMAZON_MUSIC_DAILY_SCAN_PAGES_PER_RUN,
    replaced_scan_id: previous?.status === "active" ? text(previous?.scan_id) : null,
    replaced_scanned_tracks: previous?.status === "active" ? safeIntegerOrNull(previous?.scanned_tracks) : null
  });
  return continueAmazonDaily50kScan(env, observedAt, fetchImpl, { skipTop500Check: true });
}
__name(startAmazonDaily50kScan, "startAmazonDaily50kScan");
async function continueAmazonDaily50kScan(env, observedAt = Date.now(), fetchImpl = fetch, { skipTop500Check = false } = {}) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (!r2?.put) throw new Error("PAGES_RESPONSE_R2 binding is required");
  let state = await getJson(r2, AMAZON_MUSIC_DAILY_SCAN_STATE_KEY);
  if (state && Number(observedAt) < Math.max(Number(state.started_at) || 0, Number(state.updated_at) || 0)) {
    return { ok: true, skipped: true, reason: "stale-scan-trigger" };
  }
  if (state?.complete && state?.publication_pending) {
    const published2 = await publishCompletedScan(env, state, Number(state.updated_at) || observedAt);
    await putJson(r2, AMAZON_MUSIC_DAILY_SCAN_STATE_KEY, { ...state, publication_pending: false });
    return { ok: true, skipped: false, scan_id: state.scan_id, scanned_tracks: state.scanned_tracks, complete: true, published: published2 };
  }
  if (!state || state.status !== "active") {
    if (state?.complete && Number(state.updated_at) === Number(observedAt)) {
      return { ok: true, skipped: true, complete: true, reason: "scan-already-complete", scan_id: state.scan_id, scanned_tracks: state.scanned_tracks };
    }
    return { ok: true, skipped: true, reason: "no-active-daily-50k-scan" };
  }
  if (!skipTop500Check) {
    const top = await observeTop500(env, observedAt, fetchImpl);
    if (shouldRestartAmazonDaily50k(state, top.hash)) {
      const abandoned = state;
      state = freshState({ observedAt, topHash: top.hash, previous: state, reason: "top-500-update" });
      await putJson(r2, AMAZON_MUSIC_DAILY_SCAN_STATE_KEY, state);
      await recordScanEvent(r2, {
        event: "restarted",
        observed_at: observedAt,
        scan_id: state.scan_id,
        reason: "top-500-update",
        changed_positions: Number(top.changed_positions) || 0,
        abandoned_scan_id: text(abandoned?.scan_id),
        abandoned_scanned_tracks: safeIntegerOrNull(abandoned?.scanned_tracks) || 0,
        target_rank: AMAZON_MUSIC_DAILY_SCAN_TARGET_RANK,
        pages_per_run: AMAZON_MUSIC_DAILY_SCAN_PAGES_PER_RUN
      });
    }
  }
  const startRank = Math.max(0, safeIntegerOrNull(state.scanned_tracks) || 0);
  const startUrl = startRank > 0 ? text(state.next_url) : null;
  if (startRank > 0 && !startUrl) throw new Error("Amazon 50k continuation URL is missing");
  const scan = await scanAmazonChart(fetchImpl, {
    startRank,
    startUrl,
    stopRank: AMAZON_MUSIC_DAILY_SCAN_TARGET_RANK,
    maxPages: AMAZON_MUSIC_DAILY_SCAN_PAGES_PER_RUN,
    pacingWindowMs: AMAZON_MUSIC_DAILY_SCAN_PACING_WINDOW_MS
  });
  const tracks = cycleMap(state);
  for (const track of groupTracks(scan.tracks)) {
    const id = text(track?.amazon_music_id);
    if (id) tracks.set(id, track);
  }
  const complete = scan.scanned_tracks >= AMAZON_MUSIC_DAILY_SCAN_TARGET_RANK || scan.exhausted;
  state = {
    ...state,
    updated_at: observedAt,
    scanned_tracks: scan.scanned_tracks,
    next_url: complete ? null : scan.continuation_url,
    complete,
    publication_pending: complete,
    exhausted: scan.exhausted,
    cycle_tracks: [...tracks.values()].sort((a, b) => Number(a.rank) - Number(b.rank)),
    status: complete ? "complete" : "active"
  };
  await putJson(r2, AMAZON_MUSIC_DAILY_SCAN_STATE_KEY, state);
  let published = null;
  if (complete) {
    published = await publishCompletedScan(env, state, observedAt);
    await putJson(r2, AMAZON_MUSIC_DAILY_SCAN_STATE_KEY, { ...state, publication_pending: false });
    await recordScanEvent(r2, {
      event: "completed",
      observed_at: observedAt,
      scan_id: state.scan_id,
      scanned_tracks: state.scanned_tracks,
      target_rank: AMAZON_MUSIC_DAILY_SCAN_TARGET_RANK,
      exhausted: Boolean(state.exhausted),
      restarts: safeIntegerOrNull(state.restarts) || 0
    });
  }
  return {
    ok: true,
    skipped: false,
    scan_id: state.scan_id,
    scanned_tracks: state.scanned_tracks,
    pages_scanned: scan.pages_scanned,
    complete,
    exhausted: scan.exhausted,
    restarts: safeIntegerOrNull(state.restarts) || 0,
    published
  };
}
__name(continueAmazonDaily50kScan, "continueAmazonDaily50kScan");

// src/apple-music-collector.js
var APPLE_MUSIC_ARTIST_ID = "1541126420";
var APPLE_MUSIC_PAGES_MODEL_KEY = "apple-music";
var APPLE_MUSIC_REGIONS = Object.freeze([
  Object.freeze({ code: "jp", label: "\u65E5\u672C" }),
  Object.freeze({ code: "tw", label: "\u53F0\u6E7E" }),
  Object.freeze({ code: "hk", label: "\u9999\u6E2F" }),
  Object.freeze({ code: "kr", label: "\u97D3\u56FD" }),
  Object.freeze({ code: "sg", label: "\u30B7\u30F3\u30AC\u30DD\u30FC\u30EB" }),
  Object.freeze({ code: "th", label: "\u30BF\u30A4" }),
  Object.freeze({ code: "us", label: "\u7C73\u56FD" })
]);
var ARTIST_PREFIX = `apple-music/artist/${APPLE_MUSIC_ARTIST_ID}/`;
var READ_MODEL_KEY = "apple-music/read-model/latest.json";
var HISTORY_DAYS = 120;
var TOP_SONG_LIMIT = 12;
var APPLE_MUSIC_BOOTSTRAP_URL = "https://music.apple.com/us/browse";
var CALIBRATION_MIN_DAYS = 4;
var CALIBRATION_MIN_REGION_CHANGES = 12;
var CALIBRATION_CONFIDENCE = 0.6;
var CALIBRATION_MAX_HOURLY_DAYS = 10;
var LEARNED_RETRY_HOURS = 3;
var DIFFUSE_PROBE_INTERVAL_HOURS = 3;
var CHANGE_EVENT_LIMIT = 256;
function normalizedIsrc7(value) {
  const parsed = text(value)?.toUpperCase().replace(/[-\s]/gu, "") || null;
  return parsed && /^[A-Z0-9]{12}$/u.test(parsed) ? parsed : null;
}
__name(normalizedIsrc7, "normalizedIsrc");
function songKey(value) {
  const title = text(value);
  if (!title) return null;
  return title.normalize("NFKC").toLocaleLowerCase("ja-JP").replace(/[\s\u00a0]+/gu, "").replace(/[‐‑‒–—―−]/gu, "-");
}
__name(songKey, "songKey");
function normalizedArtworkUrl(value) {
  const url = text(value);
  if (!url) return null;
  return url.replace("{w}", "300").replace("{h}", "300");
}
__name(normalizedArtworkUrl, "normalizedArtworkUrl");
function jstParts(now = Date.now()) {
  const date = new Date(Number(now) + 9 * 60 * 6e4);
  return {
    date: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`,
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes()
  };
}
__name(jstParts, "jstParts");
function appleMusicJstDate(now = Date.now()) {
  return jstParts(now).date;
}
__name(appleMusicJstDate, "appleMusicJstDate");
function appleMusicTopSongsUrl(regionCode, limit = TOP_SONG_LIMIT) {
  const code = String(regionCode || "jp").toLowerCase();
  const url = new URL(`https://api.music.apple.com/v1/catalog/${code}/artists/${APPLE_MUSIC_ARTIST_ID}/view/top-songs`);
  url.searchParams.set("limit", String(Math.max(1, Math.min(25, Number(limit) || TOP_SONG_LIMIT))));
  return url.toString();
}
__name(appleMusicTopSongsUrl, "appleMusicTopSongsUrl");
function appleMusicBundleUrls(html) {
  const urls = [];
  const seen = /* @__PURE__ */ new Set();
  const source = String(html || "");
  const regex = /<script[^>]+src=["']([^"']+\.js(?:\?[^"']*)?)["'][^>]*>/giu;
  for (const match of source.matchAll(regex)) {
    try {
      const url = new URL(match[1], "https://music.apple.com").toString();
      if (!url.startsWith("https://music.apple.com/")) continue;
      if (seen.has(url)) continue;
      seen.add(url);
      urls.push(url);
    } catch {
    }
  }
  return urls.sort((a, b) => {
    const aIndex = /\/assets\/index[-.]/u.test(a) ? 0 : 1;
    const bIndex = /\/assets\/index[-.]/u.test(b) ? 0 : 1;
    return aIndex - bIndex;
  });
}
__name(appleMusicBundleUrls, "appleMusicBundleUrls");
function jwtExpiryMs(token) {
  try {
    if (typeof atob !== "function") return Number.POSITIVE_INFINITY;
    const payload = String(token || "").split(".")[1];
    if (!payload) return 0;
    const padded = payload.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(payload.length / 4) * 4, "=");
    const decoded = JSON.parse(atob(padded));
    return Number(decoded?.exp) * 1e3;
  } catch {
    return 0;
  }
}
__name(jwtExpiryMs, "jwtExpiryMs");
function extractAppleMusicWebToken(source, now = Date.now()) {
  const tokens = String(source || "").match(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/gu) || [];
  return tokens.find((token) => jwtExpiryMs(token) > Number(now) + 6e4) || null;
}
__name(extractAppleMusicWebToken, "extractAppleMusicWebToken");
async function fetchAppleMusicWebToken(fetchImpl = fetch, now = Date.now()) {
  const bootstrap = await fetchImpl(APPLE_MUSIC_BOOTSTRAP_URL, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "user-agent": "Mozilla/5.0 AppleWebKit/537.36 Safari/537.36"
    }
  });
  if (!bootstrap?.ok) throw new Error(`Apple Music bootstrap HTTP ${bootstrap?.status || 0}`);
  const html = await bootstrap.text();
  const inlineToken = extractAppleMusicWebToken(html, now);
  if (inlineToken) return inlineToken;
  const bundleUrls = appleMusicBundleUrls(html).slice(0, 8);
  if (!bundleUrls.length) throw new Error("Apple Music web bundle URL was not found");
  for (const url of bundleUrls) {
    const response = await fetchImpl(url, {
      headers: {
        accept: "*/*",
        referer: "https://music.apple.com/",
        "user-agent": "Mozilla/5.0 AppleWebKit/537.36 Safari/537.36"
      }
    });
    if (!response?.ok) continue;
    const token = extractAppleMusicWebToken(await response.text(), now);
    if (token) return token;
  }
  throw new Error("Apple Music web token was not found");
}
__name(fetchAppleMusicWebToken, "fetchAppleMusicWebToken");
function pushUniqueTrack(tracks, seen, track) {
  const key = songKey(track?.title);
  if (!key || seen.has(key)) return;
  seen.add(key);
  tracks.push({ ...track, song_key: key, rank: tracks.length + 1 });
}
__name(pushUniqueTrack, "pushUniqueTrack");
function normalizeAppleMusicTopSongs(payload) {
  const seen = /* @__PURE__ */ new Set();
  const tracks = [];
  for (const item of Array.isArray(payload?.data) ? payload.data : []) {
    const attributes = item?.attributes || {};
    if (!attributes?.name) continue;
    pushUniqueTrack(tracks, seen, {
      apple_music_id: text(item?.id),
      track_id: null,
      title: text(attributes.name),
      album: text(attributes.albumName),
      artist: text(attributes.artistName),
      artwork: normalizedArtworkUrl(attributes?.artwork?.url),
      url: text(attributes.url),
      release_date: text(attributes.releaseDate),
      isrc: normalizedIsrc7(attributes.isrc)
    });
  }
  return tracks.slice(0, TOP_SONG_LIMIT);
}
__name(normalizeAppleMusicTopSongs, "normalizeAppleMusicTopSongs");
async function fetchAppleMusicTopSongs(region, token, fetchImpl) {
  if (!token) throw new Error("Apple Music web token unavailable");
  const response = await fetchImpl(appleMusicTopSongsUrl(region.code), {
    headers: {
      accept: "application/json",
      authorization: `Bearer ${token}`,
      origin: "https://music.apple.com",
      referer: `https://music.apple.com/${region.code}/artist/-/${APPLE_MUSIC_ARTIST_ID}`,
      "user-agent": "Mozilla/5.0 AppleWebKit/537.36 Safari/537.36"
    }
  });
  if (!response?.ok) throw new Error(`Apple Music ${region.code} top-songs HTTP ${response?.status || 0}`);
  const tracks = normalizeAppleMusicTopSongs(await response.json());
  if (!tracks.length) throw new Error(`Apple Music ${region.code} top-songs returned no tracks`);
  return tracks;
}
__name(fetchAppleMusicTopSongs, "fetchAppleMusicTopSongs");
async function fetchAppleMusicRegion(region, { token, fetchImpl = fetch } = {}) {
  return {
    code: region.code,
    label: region.label,
    source: "apple-music-web-top-songs",
    tracks: await fetchAppleMusicTopSongs(region, token, fetchImpl)
  };
}
__name(fetchAppleMusicRegion, "fetchAppleMusicRegion");
function trackIdentityKey(track) {
  const appleId = text(track?.apple_music_id);
  if (appleId) return `apple:${appleId}`;
  if (typeof track?.track_id === "string" && track.track_id) return `apple:${track.track_id}`;
  const isrc = normalizedIsrc7(track?.isrc);
  if (isrc) return `isrc:${isrc}`;
  return track?.song_key ? `title:${track.song_key}` : null;
}
__name(trackIdentityKey, "trackIdentityKey");
function regionSignature(region) {
  return (Array.isArray(region?.tracks) ? region.tracks : []).slice(0, TOP_SONG_LIMIT).map((track) => `${Number(track?.rank) || 0}:${trackIdentityKey(track) || ""}`).join("|");
}
__name(regionSignature, "regionSignature");
function regionMap(regions) {
  return new Map((Array.isArray(regions) ? regions : []).map((region) => [region.code, region]));
}
__name(regionMap, "regionMap");
function changedAppleMusicRegions(previousRegions, nextRegions) {
  const previous = regionMap(previousRegions);
  return (Array.isArray(nextRegions) ? nextRegions : []).filter((region) => regionSignature(previous.get(region.code)) !== regionSignature(region)).map((region) => region.code);
}
__name(changedAppleMusicRegions, "changedAppleMusicRegions");
function hasLegacyTrackIds(model) {
  for (const region of Array.isArray(model?.regions) ? model.regions : []) {
    for (const track of Array.isArray(region?.tracks) ? region.tracks : []) {
      if (track?.apple_music_id == null || track?.track_id != null && !Number.isSafeInteger(Number(track.track_id))) return true;
    }
  }
  return false;
}
__name(hasLegacyTrackIds, "hasLegacyTrackIds");
function measurementEvents(value) {
  return (Array.isArray(value) ? value : []).filter((event) => Number.isFinite(Number(event?.observed_at)) && /^\d{4}-\d{2}-\d{2}$/u.test(String(event?.jst_date || ""))).slice(-CHANGE_EVENT_LIMIT);
}
__name(measurementEvents, "measurementEvents");
function measurementHistogram(events) {
  const histogram = Array.from({ length: 24 }, () => 0);
  let total = 0;
  for (const event of events) {
    const hour = Number(event?.jst_hour);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) continue;
    const weight = Math.max(1, Array.isArray(event?.regions) ? event.regions.length : 1);
    histogram[hour] += weight;
    total += weight;
  }
  let bestHour = null;
  let bestCount = 0;
  histogram.forEach((count, hour) => {
    if (count > bestCount) {
      bestHour = hour;
      bestCount = count;
    }
  });
  return {
    histogram,
    total,
    best_hour: bestHour,
    confidence: total > 0 ? bestCount / total : 0
  };
}
__name(measurementHistogram, "measurementHistogram");
function deriveAppleMusicMeasurement(previousMeasurement, now = Date.now(), changedRegions = [], baseline = false) {
  const observedAt = Number(now) || Date.now();
  const parts = jstParts(observedAt);
  const previous = previousMeasurement && typeof previousMeasurement === "object" ? previousMeasurement : {};
  const startedAt = Number(previous.started_at) || observedAt;
  const events = measurementEvents(previous.change_events);
  if (!baseline && changedRegions.length) {
    events.push({
      observed_at: observedAt,
      jst_date: parts.date,
      jst_hour: parts.hour,
      jst_minute: parts.minute,
      regions: [...new Set(changedRegions)].sort()
    });
  }
  const boundedEvents = events.slice(-CHANGE_EVENT_LIMIT);
  const distinctDays = new Set(boundedEvents.map((event) => event.jst_date)).size;
  const ageDays = Math.max(1, Math.floor((observedAt - startedAt) / 864e5) + 1);
  const distribution = measurementHistogram(boundedEvents);
  const learned = distinctDays >= CALIBRATION_MIN_DAYS && distribution.total >= CALIBRATION_MIN_REGION_CHANGES && distribution.best_hour != null && distribution.confidence >= CALIBRATION_CONFIDENCE;
  let mode = "calibrating";
  if (learned) mode = "learned";
  else if (ageDays > CALIBRATION_MAX_HOURLY_DAYS) mode = "diffuse";
  const detectedHour = learned ? distribution.best_hour : null;
  const recommendedHour = detectedHour == null ? null : (detectedHour + 1) % 24;
  return {
    version: 1,
    mode,
    started_at: startedAt,
    age_days: ageDays,
    change_days: distinctDays,
    region_change_samples: distribution.total,
    confidence: Number(distribution.confidence.toFixed(3)),
    detected_update_hour_jst: detectedHour,
    recommended_collect_hour_jst: recommendedHour,
    recommended_collect_time_jst: recommendedHour == null ? null : `${String(recommendedHour).padStart(2, "0")}:15`,
    last_change_at: boundedEvents.at(-1)?.observed_at ?? previous.last_change_at ?? null,
    change_events: boundedEvents
  };
}
__name(deriveAppleMusicMeasurement, "deriveAppleMusicMeasurement");
function appleMusicProbePlan(model, now = Date.now()) {
  if (!model?.regions?.length) {
    return { due: true, reason: "bootstrap", measurement: deriveAppleMusicMeasurement(model?.measurement, now, [], true) };
  }
  const measurement = deriveAppleMusicMeasurement(model?.measurement, now);
  const { date, hour } = jstParts(now);
  if (measurement.mode === "calibrating") {
    return { due: true, reason: "hourly-calibration", measurement };
  }
  if (measurement.mode === "diffuse") {
    return {
      due: hour % DIFFUSE_PROBE_INTERVAL_HOURS === 0,
      reason: hour % DIFFUSE_PROBE_INTERVAL_HOURS === 0 ? "diffuse-probe" : "diffuse-skip",
      measurement
    };
  }
  const recommendedHour = Number(measurement.recommended_collect_hour_jst);
  const dueHours = Array.from({ length: LEARNED_RETRY_HOURS }, (_, offset) => (recommendedHour + offset) % 24);
  const latestDate = String(model?.snapshot_date || "");
  const lastChange = Number(measurement.last_change_at);
  if (latestDate === date && Number.isFinite(lastChange)) {
    const changedAt = jstParts(lastChange);
    if (changedAt.date === date && dueHours.includes(changedAt.hour)) {
      return { due: false, reason: "already-updated-today", measurement };
    }
  }
  const due = dueHours.includes(hour);
  return { due, reason: due ? "learned-window" : "outside-learned-window", measurement };
}
__name(appleMusicProbePlan, "appleMusicProbePlan");
function uniqueTracksByIsrc(regions) {
  const byIsrc = /* @__PURE__ */ new Map();
  for (const region of Array.isArray(regions) ? regions : []) {
    for (const track of Array.isArray(region?.tracks) ? region.tracks : []) {
      const isrc = normalizedIsrc7(track?.isrc);
      if (isrc && !byIsrc.has(isrc)) byIsrc.set(isrc, track);
    }
  }
  return byIsrc;
}
__name(uniqueTracksByIsrc, "uniqueTracksByIsrc");
async function selectTrackIdsByIsrc(db, isrcs) {
  if (!isrcs.length) return /* @__PURE__ */ new Map();
  const placeholders4 = isrcs.map(() => "?").join(",");
  const result = await db.prepare(`SELECT id,isrc FROM sh_tracks WHERE isrc IN (${placeholders4})
      UNION ALL
      SELECT track_id AS id,alias_value AS isrc FROM sh_track_aliases
      WHERE alias_type='isrc' AND alias_value IN (${placeholders4})`).bind(...isrcs, ...isrcs).all();
  const found = /* @__PURE__ */ new Map();
  for (const row of result.results || []) {
    const isrc = normalizedIsrc7(row?.isrc);
    const id = Number(row?.id);
    if (isrc && Number.isSafeInteger(id) && !found.has(isrc)) found.set(isrc, id);
  }
  return found;
}
__name(selectTrackIdsByIsrc, "selectTrackIdsByIsrc");
async function resolveAppleMusicTrackIds(db, regions, previousMap = {}, observedAt = Date.now()) {
  const cached = /* @__PURE__ */ new Map();
  for (const [isrcValue, idValue] of Object.entries(previousMap || {})) {
    const isrc = normalizedIsrc7(isrcValue);
    const id = Number(idValue);
    if (isrc && Number.isSafeInteger(id)) cached.set(isrc, id);
  }
  const tracksByIsrc = uniqueTracksByIsrc(regions);
  const unresolved = [...tracksByIsrc.keys()].filter((isrc) => !cached.has(isrc));
  let reads = 0;
  let writes = 0;
  let created = 0;
  if (unresolved.length && db?.prepare) {
    const existing = await selectTrackIdsByIsrc(db, unresolved);
    reads += 1;
    for (const [isrc, id] of existing) cached.set(isrc, id);
    const missing = unresolved.filter((isrc) => !cached.has(isrc));
    if (missing.length) {
      const statements = missing.map((isrc) => {
        const track = tracksByIsrc.get(isrc);
        return db.prepare(`INSERT OR IGNORE INTO sh_tracks(
            canonical_key,isrc,spotify_id,stationhead_track_id,title,artist,first_seen_at,last_seen_at
          ) VALUES(?,?,NULL,NULL,?,?,?,?)`).bind(`isrc:${isrc}`, isrc, text(track?.title), text(track?.artist), observedAt, observedAt);
      });
      if (typeof db.batch === "function") await db.batch(statements);
      else for (const statement of statements) await statement.run();
      writes += statements.length;
      const inserted = await selectTrackIdsByIsrc(db, missing);
      reads += 1;
      created += inserted.size;
      for (const [isrc, id] of inserted) cached.set(isrc, id);
    }
  }
  for (const region of Array.isArray(regions) ? regions : []) {
    for (const track of Array.isArray(region?.tracks) ? region.tracks : []) {
      const isrc = normalizedIsrc7(track?.isrc);
      track.isrc = isrc;
      track.track_id = isrc ? cached.get(isrc) ?? null : null;
    }
  }
  return {
    track_ids_by_isrc: Object.fromEntries([...cached.entries()].sort(([a], [b]) => a.localeCompare(b))),
    d1_reads: reads,
    d1_writes: writes,
    tracks_created: created,
    unresolved_tracks: [...tracksByIsrc.keys()].filter((isrc) => !cached.has(isrc))
  };
}
__name(resolveAppleMusicTrackIds, "resolveAppleMusicTrackIds");
function carryFailedRegions(fetchedRegions, previousRegions, failedRegions) {
  const fetched = regionMap(fetchedRegions);
  const previous = regionMap(previousRegions);
  const failedCodes = new Set((failedRegions || []).map((item) => item.code));
  return APPLE_MUSIC_REGIONS.flatMap((definition) => {
    if (fetched.has(definition.code)) return [fetched.get(definition.code)];
    if (failedCodes.has(definition.code) && previous.has(definition.code)) {
      return [{ ...previous.get(definition.code), stale: true }];
    }
    return [];
  });
}
__name(carryFailedRegions, "carryFailedRegions");
function historyPoint2(snapshot) {
  return {
    snapshot_date: snapshot.snapshot_date,
    observed_at: snapshot.observed_at,
    regions: Object.fromEntries(snapshot.regions.map((region) => [
      region.code,
      region.tracks.slice(0, TOP_SONG_LIMIT).map((track) => ({
        song_key: track.song_key,
        track_id: Number.isSafeInteger(Number(track.track_id)) ? Number(track.track_id) : null,
        apple_music_id: text(track.apple_music_id),
        rank: track.rank
      }))
    ]))
  };
}
__name(historyPoint2, "historyPoint");
function migrateHistoryTrackIds(history, regions) {
  const identityBySongKey = /* @__PURE__ */ new Map();
  for (const region of Array.isArray(regions) ? regions : []) {
    for (const track of Array.isArray(region?.tracks) ? region.tracks : []) {
      if (!track?.song_key || !Number.isSafeInteger(Number(track?.track_id))) continue;
      identityBySongKey.set(track.song_key, {
        track_id: Number(track.track_id),
        apple_music_id: text(track.apple_music_id)
      });
    }
  }
  return (Array.isArray(history) ? history : []).map((point) => ({
    ...point,
    regions: Object.fromEntries(Object.entries(point?.regions || {}).map(([code, tracks]) => [
      code,
      (Array.isArray(tracks) ? tracks : []).map((track) => {
        const identity = identityBySongKey.get(track?.song_key);
        return identity ? { ...track, ...identity } : track;
      })
    ]))
  }));
}
__name(migrateHistoryTrackIds, "migrateHistoryTrackIds");
function buildAppleMusicReadModel(snapshot, previousModel = null) {
  const previousHistory = migrateHistoryTrackIds(previousModel?.history, snapshot.regions);
  const history = previousHistory.filter((point) => /^\d{4}-\d{2}-\d{2}$/u.test(String(point?.snapshot_date || ""))).filter((point) => point.snapshot_date !== snapshot.snapshot_date);
  history.push(historyPoint2(snapshot));
  history.sort((a, b) => String(a.snapshot_date).localeCompare(String(b.snapshot_date)));
  return {
    version: 2,
    source: snapshot.source,
    artist_id: snapshot.artist_id,
    artist_name: "\u6AFB\u574246",
    snapshot_date: snapshot.snapshot_date,
    observed_at: snapshot.observed_at,
    regions: snapshot.regions,
    failed_regions: snapshot.failed_regions,
    measurement: snapshot.measurement,
    track_ids_by_isrc: snapshot.track_ids_by_isrc || previousModel?.track_ids_by_isrc || {},
    history: history.slice(-HISTORY_DAYS)
  };
}
__name(buildAppleMusicReadModel, "buildAppleMusicReadModel");
async function publishReadModel(r2, model, observedAt) {
  const body = JSON.stringify({ ok: true, ...model });
  const objectKey = pagesR2ResponseKey(APPLE_MUSIC_PAGES_MODEL_KEY);
  if (!objectKey) throw new Error("Apple Music public read-model key is unavailable");
  await saveMaterializedR2Response(
    r2,
    APPLE_MUSIC_PAGES_MODEL_KEY,
    body,
    200,
    PUBLIC_HEADERS,
    observedAt,
    0,
    { source_revision: `apple-music:${model.snapshot_date}:${observedAt}`, renderer_revision: "apple-music-v2" }
  );
  return { objectKey, bytes: body.length };
}
__name(publishReadModel, "publishReadModel");
async function persistModel(r2, model, observedAt, { writeSnapshot = true } = {}) {
  let bytesWritten = 0;
  if (writeSnapshot) {
    bytesWritten += await putJson(r2, `${ARTIST_PREFIX}daily/${model.snapshot_date}.json`, model, {
      snapshotDate: model.snapshot_date,
      observedAt
    });
    bytesWritten += await putJson(r2, `${ARTIST_PREFIX}latest.json`, model, {
      snapshotDate: model.snapshot_date,
      observedAt
    });
  }
  bytesWritten += await putJson(r2, READ_MODEL_KEY, model, {
    snapshotDate: model.snapshot_date,
    observedAt
  });
  const published = await publishReadModel(r2, model, observedAt);
  bytesWritten += published.bytes;
  return { bytesWritten, objectKey: published.objectKey };
}
__name(persistModel, "persistModel");
async function collectAppleMusicSnapshot(env, now = Date.now(), fetchImpl = fetch) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (typeof r2?.put !== "function") throw new Error("PAGES_RESPONSE_R2 binding is required");
  const observedAt = Number(now) || Date.now();
  const previousModel = await getJson(r2, READ_MODEL_KEY);
  const plan = appleMusicProbePlan(previousModel, observedAt);
  if (!plan.due) {
    return {
      ok: true,
      skipped: true,
      reason: plan.reason,
      measurement: plan.measurement,
      d1_reads: 0,
      d1_writes: 0,
      bytes_written: 0
    };
  }
  const token = await fetchAppleMusicWebToken(fetchImpl, observedAt);
  const settled = await Promise.allSettled(
    APPLE_MUSIC_REGIONS.map((region) => fetchAppleMusicRegion(region, { token, fetchImpl }))
  );
  const fetchedRegions = [];
  const failedRegions = [];
  settled.forEach((result, index) => {
    const region = APPLE_MUSIC_REGIONS[index];
    if (result.status === "fulfilled") fetchedRegions.push(result.value);
    else failedRegions.push({
      code: region.code,
      label: region.label,
      error: String(result.reason?.message || result.reason || "unknown error").slice(0, 240)
    });
  });
  if (!fetchedRegions.length) throw new Error("Apple Music collection failed for every region");
  const baseline = !(Array.isArray(previousModel?.regions) && previousModel.regions.length);
  const changedRegions = baseline ? [] : changedAppleMusicRegions(previousModel.regions, fetchedRegions);
  const migrationRequired = hasLegacyTrackIds(previousModel);
  const rankingChanged = baseline || changedRegions.length > 0;
  if (!rankingChanged && !migrationRequired) {
    const measurement2 = deriveAppleMusicMeasurement(previousModel?.measurement, observedAt);
    const modeChanged = measurement2.mode !== previousModel?.measurement?.mode || measurement2.recommended_collect_time_jst !== previousModel?.measurement?.recommended_collect_time_jst;
    if (modeChanged) {
      const model2 = { ...previousModel, measurement: measurement2 };
      const persisted2 = await persistModel(r2, model2, observedAt, { writeSnapshot: false });
      return {
        ok: true,
        changed: false,
        schedule_updated: true,
        measurement: measurement2,
        regions: fetchedRegions.length,
        failed_regions: failedRegions.map((item) => item.code),
        d1_reads: 0,
        d1_writes: 0,
        bytes_written: persisted2.bytesWritten,
        pages_object_key: persisted2.objectKey
      };
    }
    return {
      ok: true,
      changed: false,
      schedule_updated: false,
      measurement: measurement2,
      regions: fetchedRegions.length,
      failed_regions: failedRegions.map((item) => item.code),
      d1_reads: 0,
      d1_writes: 0,
      bytes_written: 0
    };
  }
  const resolution = await resolveAppleMusicTrackIds(
    env?.MINUTE_DB,
    fetchedRegions,
    previousModel?.track_ids_by_isrc,
    observedAt
  );
  const regions = carryFailedRegions(fetchedRegions, previousModel?.regions, failedRegions);
  const snapshotDate = rankingChanged ? appleMusicJstDate(observedAt) : previousModel.snapshot_date;
  const measurement = deriveAppleMusicMeasurement(
    previousModel?.measurement,
    observedAt,
    changedRegions,
    baseline
  );
  const snapshot = {
    version: 2,
    source: "apple-music-web-top-songs",
    artist_id: APPLE_MUSIC_ARTIST_ID,
    artist_name: "\u6AFB\u574246",
    snapshot_date: snapshotDate,
    observed_at: observedAt,
    regions,
    failed_regions: failedRegions,
    measurement,
    track_ids_by_isrc: resolution.track_ids_by_isrc
  };
  const model = buildAppleMusicReadModel(snapshot, previousModel);
  const persisted = await persistModel(r2, model, observedAt, { writeSnapshot: true });
  return {
    ok: true,
    changed: rankingChanged,
    migrated_track_ids: migrationRequired,
    changed_regions: changedRegions,
    snapshot_date: snapshotDate,
    source: snapshot.source,
    regions: regions.length,
    failed_regions: failedRegions.map((item) => item.code),
    measurement,
    d1_reads: resolution.d1_reads,
    d1_writes: resolution.d1_writes,
    tracks_created: resolution.tracks_created,
    unresolved_tracks: resolution.unresolved_tracks,
    bytes_written: persisted.bytesWritten,
    pages_object_key: persisted.objectKey
  };
}
__name(collectAppleMusicSnapshot, "collectAppleMusicSnapshot");

// src/apple-music-canonical-presentation.js
var READ_MODEL_KEY2 = "apple-music/read-model/latest.json";
var ARTIST_PREFIX2 = `apple-music/artist/${APPLE_MUSIC_ARTIST_ID}/`;
var PRESENTATION_VERSION = 1;
var REFRESH_INTERVAL_MS = 24 * 60 * 6e4;
function flattenRegions(regions) {
  const normalized = Array.isArray(regions) ? regions : [];
  const counts = normalized.map((region) => Array.isArray(region?.tracks) ? region.tracks.length : 0);
  const tracks = normalized.flatMap((region) => Array.isArray(region?.tracks) ? region.tracks : []);
  return { normalized, counts, tracks };
}
__name(flattenRegions, "flattenRegions");
function rebuiltRegions(regions, counts, tracks) {
  let offset = 0;
  return regions.map((region, index) => {
    const count = counts[index] || 0;
    const next = tracks.slice(offset, offset + count);
    offset += count;
    return { ...region, tracks: next };
  });
}
__name(rebuiltRegions, "rebuiltRegions");
function presentationTrack(original, canonical) {
  const title = text(canonical?.title) || text(original?.title);
  const artist = text(canonical?.artist) || text(original?.artist);
  if (title === text(original?.title) && artist === text(original?.artist)) return original;
  return {
    ...original,
    title,
    artist
  };
}
__name(presentationTrack, "presentationTrack");
function dueForRefresh(model, now, force) {
  if (force) return true;
  if (Number(model?.canonical_presentation_version) !== PRESENTATION_VERSION) return true;
  const checkedAt = Number(model?.canonical_presentation_checked_at);
  return !Number.isFinite(checkedAt) || checkedAt <= 0 || Number(now) - checkedAt >= REFRESH_INTERVAL_MS;
}
__name(dueForRefresh, "dueForRefresh");
async function publishModel(r2, model, observedAt) {
  const body = JSON.stringify({ ok: true, ...model });
  const key = pagesR2ResponseKey(APPLE_MUSIC_PAGES_MODEL_KEY);
  if (!key) throw new Error("Apple Music public read-model key is unavailable");
  await saveMaterializedR2Response(
    r2,
    APPLE_MUSIC_PAGES_MODEL_KEY,
    body,
    200,
    PUBLIC_HEADERS,
    observedAt,
    0,
    { source_revision: `apple-music:${model.snapshot_date}:${observedAt}:canonical-${PRESENTATION_VERSION}`, renderer_revision: "apple-music-v2" }
  );
  return key;
}
__name(publishModel, "publishModel");
async function canonicalizeAppleMusicPresentation(env, now = Date.now(), { force = false } = {}) {
  const r2 = env?.PAGES_RESPONSE_R2;
  const db = env?.MINUTE_DB;
  if (typeof r2?.get !== "function" || typeof r2?.put !== "function") {
    return { updated: false, presentation_changed: false, reason: "r2-missing" };
  }
  if (!db?.prepare || typeof db.batch !== "function") {
    return { updated: false, presentation_changed: false, reason: "d1-missing" };
  }
  const observedAt = Number(now) || Date.now();
  const model = await getJson(r2, READ_MODEL_KEY2);
  if (!model?.regions?.length) {
    return { updated: false, presentation_changed: false, reason: "model-empty" };
  }
  if (!dueForRefresh(model, observedAt, force)) {
    return { updated: false, presentation_changed: false, reason: "fresh" };
  }
  const { normalized: regions, counts, tracks } = flattenRegions(model.regions);
  if (!tracks.length) {
    return { updated: false, presentation_changed: false, reason: "tracks-empty" };
  }
  const canonicalTracks = await canonicalizeTrackRows(db, tracks);
  if (!Array.isArray(canonicalTracks) || canonicalTracks.length !== tracks.length) {
    throw new Error("Apple Music canonical track result length mismatch");
  }
  let presentationChanged = false;
  const presentedTracks = canonicalTracks.map((canonical, index) => {
    const original = tracks[index];
    const presented = presentationTrack(original, canonical);
    if (presented !== original) presentationChanged = true;
    return presented;
  });
  const nextModel = {
    ...model,
    canonical_presentation_version: PRESENTATION_VERSION,
    canonical_presentation_checked_at: observedAt,
    regions: rebuiltRegions(regions, counts, presentedTracks)
  };
  const metadata = {
    snapshotDate: nextModel.snapshot_date || "",
    observedAt
  };
  await putJson(r2, READ_MODEL_KEY2, nextModel, metadata);
  if (nextModel.snapshot_date) {
    await putJson(r2, `${ARTIST_PREFIX2}latest.json`, nextModel, metadata);
    await putJson(r2, `${ARTIST_PREFIX2}daily/${nextModel.snapshot_date}.json`, nextModel, metadata);
  }
  const publicKey = await publishModel(r2, nextModel, observedAt);
  return {
    updated: true,
    presentation_changed: presentationChanged,
    canonical_presentation_version: PRESENTATION_VERSION,
    regions: regions.length,
    tracks: tracks.length,
    pages_object_key: publicKey
  };
}
__name(canonicalizeAppleMusicPresentation, "canonicalizeAppleMusicPresentation");

// src/apple-music-sakamichi-collector.js
var APPLE_MUSIC_ARTISTS = Object.freeze([
  Object.freeze({ key: "sakurazaka46", id: APPLE_MUSIC_ARTIST_ID, name: "\u6AFB\u574246" }),
  Object.freeze({ key: "nogizaka46", id: "571990937", name: "\u4E43\u6728\u574246" }),
  Object.freeze({ key: "hinatazaka46", id: "1456116642", name: "\u65E5\u5411\u574246" })
]);
var READ_MODEL_KEY3 = "apple-music/read-model/latest.json";
var HISTORY_DAYS2 = 120;
var TOP_SONG_LIMIT2 = 12;
function modelKey(artist) {
  return `apple-music/artist/${artist.id}/latest.json`;
}
__name(modelKey, "modelKey");
function dailyKey(artist, snapshotDate) {
  return `apple-music/artist/${artist.id}/daily/${snapshotDate}.json`;
}
__name(dailyKey, "dailyKey");
function trackIdentity(track) {
  const appleId = text(track?.apple_music_id);
  if (appleId) return `apple:${appleId}`;
  const trackId = Number(track?.track_id);
  if (Number.isSafeInteger(trackId)) return `track:${trackId}`;
  return `title:${text(track?.song_key) || text(track?.title) || ""}`;
}
__name(trackIdentity, "trackIdentity");
function regionsSignature(regions) {
  return (Array.isArray(regions) ? regions : []).map((region) => `${region?.code || ""}:${(Array.isArray(region?.tracks) ? region.tracks : []).slice(0, TOP_SONG_LIMIT2).map((track) => `${Number(track?.rank) || 0}:${trackIdentity(track)}`).join("|")}`).join("||");
}
__name(regionsSignature, "regionsSignature");
function historyPoint3(model) {
  return {
    snapshot_date: model.snapshot_date,
    observed_at: model.observed_at,
    regions: Object.fromEntries((model.regions || []).map((region) => [
      region.code,
      (region.tracks || []).slice(0, TOP_SONG_LIMIT2).map((track) => ({
        song_key: track.song_key,
        track_id: Number.isSafeInteger(Number(track.track_id)) ? Number(track.track_id) : null,
        apple_music_id: text(track.apple_music_id),
        rank: Number(track.rank) || null,
        title: text(track.title)
      }))
    ]))
  };
}
__name(historyPoint3, "historyPoint");
function buildArtistModel(artist, regions, failedRegions, previousModel, observedAt, trackIdsByIsrc) {
  const baseline = !(Array.isArray(previousModel?.regions) && previousModel.regions.length);
  const changed = baseline || regionsSignature(previousModel?.regions) !== regionsSignature(regions);
  const snapshotDate = changed ? appleMusicJstDate(observedAt) : previousModel.snapshot_date;
  const history = Array.isArray(previousModel?.history) ? [...previousModel.history] : [];
  const model = {
    version: 1,
    source: "apple-music-web-top-songs",
    artist_key: artist.key,
    artist_id: artist.id,
    artist_name: artist.name,
    snapshot_date: snapshotDate,
    observed_at: changed ? observedAt : Number(previousModel?.observed_at) || observedAt,
    regions,
    failed_regions: failedRegions,
    track_ids_by_isrc: trackIdsByIsrc || previousModel?.track_ids_by_isrc || {},
    history
  };
  if (changed) {
    model.history = history.filter((point) => /^\d{4}-\d{2}-\d{2}$/u.test(String(point?.snapshot_date || ""))).filter((point) => point.snapshot_date !== snapshotDate);
    model.history.push(historyPoint3(model));
    model.history.sort((a, b) => String(a.snapshot_date).localeCompare(String(b.snapshot_date)));
    model.history = model.history.slice(-HISTORY_DAYS2);
  }
  return { model, changed, baseline };
}
__name(buildArtistModel, "buildArtistModel");
function artistView(artist, model) {
  return {
    key: artist.key,
    artist_key: artist.key,
    artist_id: artist.id,
    artist_name: artist.name,
    snapshot_date: model?.snapshot_date || null,
    observed_at: model?.observed_at || null,
    regions: Array.isArray(model?.regions) ? model.regions : [],
    failed_regions: Array.isArray(model?.failed_regions) ? model.failed_regions : [],
    history: Array.isArray(model?.history) ? model.history : []
  };
}
__name(artistView, "artistView");
function primaryView(primaryModel) {
  const artist = APPLE_MUSIC_ARTISTS[0];
  return artistView(artist, primaryModel || {});
}
__name(primaryView, "primaryView");
function artistTopSongsUrl(artist, regionCode) {
  const code = String(regionCode || "jp").toLowerCase();
  const url = new URL(`https://api.music.apple.com/v1/catalog/${code}/artists/${artist.id}/view/top-songs`);
  url.searchParams.set("limit", String(TOP_SONG_LIMIT2));
  return url.toString();
}
__name(artistTopSongsUrl, "artistTopSongsUrl");
async function fetchArtistRegion(artist, region, token, fetchImpl) {
  const response = await fetchImpl(artistTopSongsUrl(artist, region.code), {
    headers: {
      accept: "application/json",
      authorization: `Bearer ${token}`,
      origin: "https://music.apple.com",
      referer: `https://music.apple.com/${region.code}/artist/-/${artist.id}`,
      "user-agent": "Mozilla/5.0 AppleWebKit/537.36 Safari/537.36"
    }
  });
  if (!response?.ok) throw new Error(`Apple Music ${artist.key}/${region.code} top-songs HTTP ${response?.status || 0}`);
  const tracks = normalizeAppleMusicTopSongs(await response.json()).map((track) => ({
    ...track,
    artist_key: artist.key,
    artist_id: artist.id,
    artist_name: artist.name
  }));
  if (!tracks.length) throw new Error(`Apple Music ${artist.key}/${region.code} top-songs returned no tracks`);
  return {
    code: region.code,
    label: region.label,
    source: "apple-music-web-top-songs",
    tracks
  };
}
__name(fetchArtistRegion, "fetchArtistRegion");
function carryFailedRegions2(artist, previousModel, fetchedRegions, failedRegions) {
  const fetched = new Map(fetchedRegions.map((region) => [region.code, region]));
  const previous = new Map((previousModel?.regions || []).map((region) => [region.code, region]));
  const failed = new Set(failedRegions.map((item) => item.code));
  return APPLE_MUSIC_REGIONS.flatMap((definition) => {
    if (fetched.has(definition.code)) return [fetched.get(definition.code)];
    if (failed.has(definition.code) && previous.has(definition.code)) {
      return [{ ...previous.get(definition.code), stale: true, stale_artist: artist.key }];
    }
    return [];
  });
}
__name(carryFailedRegions2, "carryFailedRegions");
async function canonicalizeRegions(db, regions) {
  if (!db?.prepare || typeof db.batch !== "function") return regions;
  const counts = regions.map((region) => region.tracks?.length || 0);
  const tracks = regions.flatMap((region) => region.tracks || []);
  if (!tracks.length) return regions;
  const canonical = await canonicalizeTrackRows(db, tracks);
  if (!Array.isArray(canonical) || canonical.length !== tracks.length) return regions;
  let offset = 0;
  return regions.map((region, index) => {
    const next = canonical.slice(offset, offset + counts[index]).map((track, trackIndex) => ({
      ...region.tracks[trackIndex],
      title: text(track?.title) || region.tracks[trackIndex]?.title,
      artist: text(track?.artist) || region.tracks[trackIndex]?.artist
    }));
    offset += counts[index];
    return { ...region, tracks: next };
  });
}
__name(canonicalizeRegions, "canonicalizeRegions");
async function collectArtist(env, artist, token, observedAt, fetchImpl, previousModel, sharedTrackMap) {
  const settled = await Promise.allSettled(
    APPLE_MUSIC_REGIONS.map((region) => fetchArtistRegion(artist, region, token, fetchImpl))
  );
  const fetchedRegions = [];
  const failedRegions = [];
  settled.forEach((result, index) => {
    const region = APPLE_MUSIC_REGIONS[index];
    if (result.status === "fulfilled") fetchedRegions.push(result.value);
    else failedRegions.push({
      code: region.code,
      label: region.label,
      artist_key: artist.key,
      artist_name: artist.name,
      error: String(result.reason?.message || result.reason || "unknown error").slice(0, 240)
    });
  });
  if (!fetchedRegions.length && !previousModel?.regions?.length) {
    throw new Error(`Apple Music ${artist.name} collection failed for every region`);
  }
  let regions = carryFailedRegions2(artist, previousModel, fetchedRegions, failedRegions);
  const resolution = await resolveAppleMusicTrackIds(
    env?.MINUTE_DB,
    regions,
    { ...sharedTrackMap || {}, ...previousModel?.track_ids_by_isrc || {} },
    observedAt
  );
  regions = await canonicalizeRegions(env?.MINUTE_DB, regions);
  const built = buildArtistModel(
    artist,
    regions,
    failedRegions,
    previousModel,
    observedAt,
    resolution.track_ids_by_isrc
  );
  return {
    ...built,
    resolution,
    fetched_regions: fetchedRegions.length,
    failed_region_codes: failedRegions.map((item) => item.code)
  };
}
__name(collectArtist, "collectArtist");
async function persistArtistModel(r2, artist, result, observedAt) {
  if (!result?.changed && !result?.baseline) return 0;
  const metadata = {
    snapshotDate: result.model.snapshot_date || "",
    observedAt,
    artist: artist.key
  };
  let bytes = 0;
  bytes += await putJson(r2, modelKey(artist), result.model, metadata);
  if (result.model.snapshot_date) {
    bytes += await putJson(r2, dailyKey(artist, result.model.snapshot_date), result.model, metadata);
  }
  return bytes;
}
__name(persistArtistModel, "persistArtistModel");
async function publishCombinedModel(r2, primaryModel, secondaryModels, observedAt) {
  const artists = [
    primaryView(primaryModel),
    ...APPLE_MUSIC_ARTISTS.slice(1).map((artist) => artistView(artist, secondaryModels.get(artist.key)))
  ];
  const combined = {
    ...primaryModel,
    artist_count: artists.length,
    artist_names: artists.map((artist) => artist.artist_name),
    artists
  };
  await putJson(r2, READ_MODEL_KEY3, combined, {
    snapshotDate: combined.snapshot_date || "",
    observedAt
  });
  const publicKey = pagesR2ResponseKey(APPLE_MUSIC_PAGES_MODEL_KEY);
  if (!publicKey) throw new Error("Apple Music public read-model key is unavailable");
  const body = JSON.stringify({ ok: true, ...combined });
  await saveMaterializedR2Response(
    r2,
    APPLE_MUSIC_PAGES_MODEL_KEY,
    body,
    200,
    PUBLIC_HEADERS,
    observedAt,
    0,
    {
      source_revision: `apple-music:sakamichi:${combined.snapshot_date || "none"}:${observedAt}`,
      renderer_revision: "apple-music-v3"
    }
  );
  return { combined, publicKey, bytes: body.length };
}
__name(publishCombinedModel, "publishCombinedModel");
async function collectAdditionalAppleMusicArtists(env, observedAt = Date.now(), fetchImpl = fetch, { primaryResult = null } = {}) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (typeof r2?.get !== "function" || typeof r2?.put !== "function") {
    throw new Error("PAGES_RESPONSE_R2 binding is required");
  }
  const now = Number(observedAt) || Date.now();
  const secondaryArtists = APPLE_MUSIC_ARTISTS.slice(1);
  const previousEntries = await Promise.all(secondaryArtists.map(async (artist) => [artist.key, await getJson(r2, modelKey(artist))]));
  const previousModels = new Map(previousEntries);
  const hasBaseline = secondaryArtists.every((artist) => previousModels.get(artist.key)?.regions?.length);
  if (primaryResult?.skipped && hasBaseline) {
    return { ok: true, skipped: true, reason: primaryResult.reason || "primary-skipped", artists: secondaryArtists.length };
  }
  const token = await fetchAppleMusicWebToken(fetchImpl, now);
  const sharedTrackMap = {};
  for (const model of previousModels.values()) Object.assign(sharedTrackMap, model?.track_ids_by_isrc || {});
  const collected = /* @__PURE__ */ new Map();
  let d1Reads = 0;
  let d1Writes = 0;
  let tracksCreated = 0;
  let bytesWritten = 0;
  for (const artist of secondaryArtists) {
    const result = await collectArtist(
      env,
      artist,
      token,
      now,
      fetchImpl,
      previousModels.get(artist.key),
      sharedTrackMap
    );
    collected.set(artist.key, result.model);
    Object.assign(sharedTrackMap, result.resolution.track_ids_by_isrc || {});
    d1Reads += result.resolution.d1_reads || 0;
    d1Writes += result.resolution.d1_writes || 0;
    tracksCreated += result.resolution.tracks_created || 0;
    bytesWritten += await persistArtistModel(r2, artist, result, now);
  }
  const primaryModel = await getJson(r2, READ_MODEL_KEY3);
  if (!primaryModel?.regions?.length) throw new Error("Primary Apple Music read model unavailable");
  const secondaryChanged = secondaryArtists.some((artist) => {
    const previous = previousModels.get(artist.key);
    const next = collected.get(artist.key);
    return !previous?.regions?.length || regionsSignature(previous.regions) !== regionsSignature(next?.regions);
  });
  const alreadyCombined = Array.isArray(primaryModel?.artists) && APPLE_MUSIC_ARTISTS.every((artist) => primaryModel.artists.some((item) => item?.key === artist.key));
  let published = null;
  if (secondaryChanged || primaryResult?.changed || primaryResult?.migrated_track_ids || !alreadyCombined) {
    published = await publishCombinedModel(r2, primaryModel, collected, now);
    bytesWritten += published.bytes;
  }
  return {
    ok: true,
    changed: secondaryChanged,
    artists: secondaryArtists.map((artist) => ({
      key: artist.key,
      name: artist.name,
      snapshot_date: collected.get(artist.key)?.snapshot_date || null,
      regions: collected.get(artist.key)?.regions?.length || 0,
      failed_regions: collected.get(artist.key)?.failed_regions?.map((item) => item.code) || []
    })),
    d1_reads: d1Reads,
    d1_writes: d1Writes,
    tracks_created: tracksCreated,
    bytes_written: bytesWritten,
    pages_object_key: published?.publicKey || null
  };
}
__name(collectAdditionalAppleMusicArtists, "collectAdditionalAppleMusicArtists");

// src/apple-music-fetch.js
var APPLE_MUSIC_WEB_ORIGIN = "https://music.apple.com";
var APPLE_MUSIC_API_HOST = "api.music.apple.com";
var APPLE_MUSIC_BOOTSTRAP_PATH = "/us/browse";
var APPLE_MUSIC_BOOTSTRAP_CANDIDATES = Object.freeze([
  "https://music.apple.com/",
  "https://music.apple.com/us/new"
]);
var JWT_PATTERN = /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/u;
var SCRIPT_PATTERN = /<script[^>]+src=["']([^"']+\.js(?:\?[^"']*)?)["'][^>]*>/giu;
function requestUrl(input) {
  if (typeof input === "string") return new URL(input);
  if (input instanceof URL) return new URL(input.toString());
  return new URL(input.url);
}
__name(requestUrl, "requestUrl");
function bundlePriority(value) {
  try {
    const pathname = new URL(value, APPLE_MUSIC_WEB_ORIGIN).pathname;
    if (/\/assets\/index[~.-]/u.test(pathname)) return 0;
    if (/\/assets\/index/u.test(pathname)) return 1;
    if (/\/assets\//u.test(pathname)) return 2;
  } catch {
  }
  return 3;
}
__name(bundlePriority, "bundlePriority");
function prioritizeAppleMusicBundles(html) {
  const source = String(html || "");
  const seen = /* @__PURE__ */ new Set();
  const scripts = [];
  let order = 0;
  for (const match of source.matchAll(SCRIPT_PATTERN)) {
    const src = match[1];
    if (!src || seen.has(src)) continue;
    seen.add(src);
    scripts.push({ src, priority: bundlePriority(src), order: order++ });
  }
  if (!scripts.length) return source;
  scripts.sort((a, b) => a.priority - b.priority || a.order - b.order);
  const prefix = scripts.slice(0, 16).map(({ src }) => `<script src="${src.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"><\/script>`).join("");
  return `${prefix}${source}`;
}
__name(prioritizeAppleMusicBundles, "prioritizeAppleMusicBundles");
function hasBootstrapMaterial(html) {
  const source = String(html || "");
  return JWT_PATTERN.test(source) || /<script[^>]+src=["'][^"']+\.js(?:\?[^"']*)?["']/iu.test(source);
}
__name(hasBootstrapMaterial, "hasBootstrapMaterial");
function responseFrom(response, body) {
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers
  });
}
__name(responseFrom, "responseFrom");
async function fetchBootstrap(baseFetch, originalInput, init) {
  const originalUrl = requestUrl(originalInput).toString();
  const candidates = [.../* @__PURE__ */ new Set([...APPLE_MUSIC_BOOTSTRAP_CANDIDATES, originalUrl])];
  let lastResponse = null;
  for (const url of candidates) {
    let response;
    try {
      response = await baseFetch(url, init);
    } catch {
      continue;
    }
    lastResponse = response;
    if (!response?.ok) continue;
    const html = await response.text();
    const prioritized = prioritizeAppleMusicBundles(html);
    if (hasBootstrapMaterial(prioritized)) return responseFrom(response, prioritized);
  }
  if (lastResponse) return lastResponse;
  return baseFetch(originalInput, init);
}
__name(fetchBootstrap, "fetchBootstrap");
function retryHeaders(input, init) {
  const headers = new Headers(input instanceof Request ? input.headers : void 0);
  const override = new Headers(init?.headers || void 0);
  for (const [name, value] of override) headers.set(name, value);
  headers.set("origin", "https://apple.com");
  headers.set("referer", "https://music.apple.com/");
  return headers;
}
__name(retryHeaders, "retryHeaders");
function createAppleMusicFetch(baseFetch = fetch) {
  return /* @__PURE__ */ __name(async function appleMusicFetch2(input, init = {}) {
    const url = requestUrl(input);
    if (url.origin === APPLE_MUSIC_WEB_ORIGIN && url.pathname === APPLE_MUSIC_BOOTSTRAP_PATH) {
      return fetchBootstrap(baseFetch, input, init);
    }
    const response = await baseFetch(input, init);
    if (url.hostname !== APPLE_MUSIC_API_HOST || ![401, 403].includes(Number(response?.status))) {
      return response;
    }
    return baseFetch(input, {
      ...init,
      headers: retryHeaders(input, init)
    });
  }, "appleMusicFetch");
}
__name(createAppleMusicFetch, "createAppleMusicFetch");
var appleMusicFetch = createAppleMusicFetch();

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

// src/playlist-collector-state.js
async function fetchPlaylistHtml(fetchImpl, url, { label, userAgent }) {
  const response = await fetchImpl(url, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "accept-language": "ja-JP,ja;q=0.9,en;q=0.5",
      "user-agent": userAgent
    },
    redirect: "follow"
  });
  if (!response?.ok) throw new Error(`${label} page HTTP ${response?.status || 0}: ${url}`);
  return response.text();
}
__name(fetchPlaylistHtml, "fetchPlaylistHtml");
function createPlaylistCollectorState({ canonicalPlaylistUrl: canonicalPlaylistUrl3, playlistIdFromUrl: playlistIdFromUrl3, maxKnownPlaylists }) {
  function stateEntries3(state) {
    const map = /* @__PURE__ */ new Map();
    for (const entry of Array.isArray(state?.playlists) ? state.playlists : []) {
      const url = canonicalPlaylistUrl3(entry?.url);
      if (!url) continue;
      map.set(url, {
        url,
        id: playlistIdFromUrl3(url),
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
  __name(stateEntries3, "stateEntries");
  function upsertDiscovery3(map, url, now, priority) {
    const canonical = canonicalPlaylistUrl3(url);
    if (!canonical) return;
    const existing = map.get(canonical);
    if (existing) {
      existing.priority = Math.min(existing.priority ?? 999999, priority);
      return;
    }
    if (map.size >= maxKnownPlaylists) return;
    map.set(canonical, {
      url: canonical,
      id: playlistIdFromUrl3(canonical),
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
  __name(upsertDiscovery3, "upsertDiscovery");
  function selectBatch3(entries, limit) {
    const values = entries instanceof Map ? [...entries.values()] : Array.isArray(entries) ? entries : [];
    return values.sort((a, b) => {
      const aNever = a.last_scanned_at ? 1 : 0;
      const bNever = b.last_scanned_at ? 1 : 0;
      if (aNever !== bNever) return aNever - bNever;
      return (a.last_scanned_at || 0) - (b.last_scanned_at || 0) || (a.tracks?.length ? 0 : 1) - (b.tracks?.length ? 0 : 1) || (a.priority || 999999) - (b.priority || 999999) || String(a.url).localeCompare(String(b.url));
    }).slice(0, Math.max(0, Number(limit) || 0));
  }
  __name(selectBatch3, "selectBatch");
  return { stateEntries: stateEntries3, upsertDiscovery: upsertDiscovery3, selectBatch: selectBatch3 };
}
__name(createPlaylistCollectorState, "createPlaylistCollectorState");

// src/apple-music-playlist-collector.js
var APPLE_MUSIC_PLAYLIST_PAGES_MODEL_KEY = "apple-music-playlists";
var APPLE_MUSIC_PLAYLIST_ARTISTS = Object.freeze([
  Object.freeze({ key: "sakurazaka46", id: "1541126420", name: "\u6AFB\u574246", aliases: Object.freeze(["\u6AFB\u574246", "Sakurazaka46"]) }),
  Object.freeze({ key: "nogizaka46", id: "571990937", name: "\u4E43\u6728\u574246", aliases: Object.freeze(["\u4E43\u6728\u574246", "Nogizaka46"]) }),
  Object.freeze({ key: "hinatazaka46", id: "1456116642", name: "\u65E5\u5411\u574246", aliases: Object.freeze(["\u65E5\u5411\u574246", "Hinatazaka46"]) })
]);
var PRIMARY_ARTIST = APPLE_MUSIC_PLAYLIST_ARTISTS[0];
var STATE_KEY = "apple-music/playlists/state.json";
var LATEST_KEY = "apple-music/playlists/latest.json";
var APPLE_MODEL_KEY = "apple-music/read-model/latest.json";
var APPLE_MUSIC_PLAYLIST_BATCH_SIZE = 2;
var MAX_PLAYLISTS_PER_RUN = APPLE_MUSIC_PLAYLIST_BATCH_SIZE;
var MAX_KNOWN_PLAYLISTS = 900;
var { stateEntries, upsertDiscovery, selectBatch } = createPlaylistCollectorState({
  canonicalPlaylistUrl,
  playlistIdFromUrl,
  maxKnownPlaylists: MAX_KNOWN_PLAYLISTS
});
var fetchHtml = /* @__PURE__ */ __name((fetchImpl, url) => fetchPlaylistHtml(fetchImpl, url, {
  label: "Apple Music",
  userAgent: "Mozilla/5.0 AppleWebKit/537.36 Safari/537.36"
}), "fetchHtml");
var MAX_RELATED_LINKS_PER_PAGE = 12;
var APPLE_MUSIC_PLAYLIST_SEEDS = Object.freeze([
  "https://music.apple.com/jp/artist/-/1541126420",
  "https://music.apple.com/jp/artist/-/571990937",
  "https://music.apple.com/jp/artist/-/1456116642",
  "https://music.apple.com/jp/search?term=%E6%AB%BB%E5%9D%8246",
  "https://music.apple.com/jp/search?term=%E4%B9%83%E6%9C%A8%E5%9D%8246",
  "https://music.apple.com/jp/search?term=%E6%97%A5%E5%90%91%E5%9D%8246",
  "https://music.apple.com/jp/room/6503392297",
  "https://music.apple.com/jp/new/top-charts/playlists",
  "https://music.apple.com/jp/genre/j-pop/27"
]);
function normalizeArtistName(value) {
  return String(value || "").normalize("NFKC").replace(/[\s\u00a0]+/gu, "").toLocaleLowerCase("ja-JP");
}
__name(normalizeArtistName, "normalizeArtistName");
function artistFromIdentity({ ids = [], names = [], urls = [] } = {}) {
  const idSet = new Set(ids.map((value) => String(value || "").trim()).filter(Boolean));
  const normalizedNames = new Set(names.map(normalizeArtistName).filter(Boolean));
  for (const artist of APPLE_MUSIC_PLAYLIST_ARTISTS) {
    if (idSet.has(artist.id)) return artist;
    if (urls.some((url) => String(url || "").includes(`/${artist.id}`))) return artist;
    if (artist.aliases.some((alias) => normalizedNames.has(normalizeArtistName(alias)))) return artist;
  }
  return null;
}
__name(artistFromIdentity, "artistFromIdentity");
function playlistIdFromUrl(value) {
  const match = String(value || "").match(/\/(pl\.[A-Za-z0-9]+)(?:[/?#]|$)/u);
  return match?.[1] || null;
}
__name(playlistIdFromUrl, "playlistIdFromUrl");
function songIdFromUrl(value) {
  const raw = text(value);
  if (!raw) return null;
  try {
    const url = new URL(raw, "https://music.apple.com");
    const item = url.searchParams.get("i");
    if (/^\d+$/u.test(String(item || ""))) return String(item);
    const match = url.pathname.match(/\/(?:song|album)\/[^/]+\/(\d+)$/u);
    return match?.[1] || null;
  } catch {
    return null;
  }
}
__name(songIdFromUrl, "songIdFromUrl");
function canonicalPlaylistUrl(value) {
  const raw = decodeHtml(value);
  try {
    const url = new URL(raw, "https://music.apple.com");
    if (url.hostname !== "music.apple.com") return null;
    const id = playlistIdFromUrl(url.toString());
    if (!id) return null;
    url.protocol = "https:";
    url.hostname = "music.apple.com";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}
__name(canonicalPlaylistUrl, "canonicalPlaylistUrl");
function extractAppleMusicPlaylistLinks(html) {
  let source = String(html || "");
  if (source.includes("\\/")) source = source.replaceAll("\\/", "/");
  if (source.includes("\\u002F")) source = source.replaceAll("\\u002F", "/");
  const seen = /* @__PURE__ */ new Set();
  const links = [];
  const patterns = [
    /href=["']([^"']*\/playlist\/[^"']*\/pl\.[A-Za-z0-9]+[^"']*)["']/giu,
    /(https:\/\/music\.apple\.com\/[a-z]{2}\/playlist\/[^"'<>\s]*\/pl\.[A-Za-z0-9]+[^"'<>\s]*)/giu
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const candidate = String(match[1] || match[0] || "");
      const url = canonicalPlaylistUrl(candidate);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      links.push(url);
    }
  }
  return links;
}
__name(extractAppleMusicPlaylistLinks, "extractAppleMusicPlaylistLinks");
function jsonLdDocuments(html) {
  const documents = [];
  const regex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/giu;
  for (const match of String(html || "").matchAll(regex)) {
    for (const candidate of [String(match[1] || ""), decodeHtml(match[1])]) {
      try {
        documents.push(JSON.parse(candidate));
        break;
      } catch {
      }
    }
  }
  return documents;
}
__name(jsonLdDocuments, "jsonLdDocuments");
function serializedServerDocuments(html) {
  const documents = [];
  const regex = /<script[^>]+id=["']serialized-server-data["'][^>]*>([\s\S]*?)<\/script>/giu;
  for (const match of String(html || "").matchAll(regex)) {
    const raw = String(match[1] || "").trim();
    if (!raw) continue;
    for (const candidate of [raw, decodeHtml(raw)]) {
      try {
        documents.push(JSON.parse(candidate));
        break;
      } catch {
      }
    }
  }
  return documents;
}
__name(serializedServerDocuments, "serializedServerDocuments");
function schemaTypes(value) {
  return Array.isArray(value) ? value.map(String) : [String(value || "")];
}
__name(schemaTypes, "schemaTypes");
function isMusicRecording(node) {
  return node && typeof node === "object" && schemaTypes(node["@type"]).includes("MusicRecording");
}
__name(isMusicRecording, "isMusicRecording");
function artistDetails(value) {
  const values = Array.isArray(value) ? value : [value];
  const names = [];
  const urls = [];
  for (const item of values) {
    if (typeof item === "string") {
      names.push(item);
      continue;
    }
    if (!item || typeof item !== "object") continue;
    if (text(item.name)) names.push(text(item.name));
    const url = text(item.url || item["@id"]);
    if (url) urls.push(url);
  }
  return { names, urls };
}
__name(artistDetails, "artistDetails");
function targetArtist(recording) {
  const details = artistDetails(recording?.byArtist || recording?.artist || recording?.creator);
  return artistFromIdentity(details);
}
__name(targetArtist, "targetArtist");
function normalizedTrackTitle(value) {
  const valueText = text(value);
  return valueText ? valueText.normalize("NFKC").toLocaleLowerCase("ja-JP").replace(/[\s\u00a0]+/gu, "") : null;
}
__name(normalizedTrackTitle, "normalizedTrackTitle");
function pushTrackCandidate(tracks, seen, { artist, appleMusicId, title, url, position }) {
  if (!artist) return;
  const idKey = appleMusicId ? `id:${appleMusicId}` : null;
  const normalizedTitle2 = normalizedTrackTitle(title);
  const titleKey = normalizedTitle2 ? `title:${artist.key}:${normalizedTitle2}` : null;
  if (!idKey && !titleKey) return;
  if (idKey && seen.has(idKey) || titleKey && seen.has(titleKey)) return;
  if (idKey) seen.add(idKey);
  if (titleKey) seen.add(titleKey);
  tracks.push({
    apple_music_id: appleMusicId || null,
    title: text(title),
    url: text(url),
    position: Number.isInteger(Number(position)) && Number(position) > 0 ? Number(position) : tracks.length + 1,
    artist_key: artist.key,
    artist_id: artist.id,
    artist_name: artist.name
  });
}
__name(pushTrackCandidate, "pushTrackCandidate");
function recordTrack(tracks, seen, recording, position = null) {
  if (!isMusicRecording(recording)) return;
  const artist = targetArtist(recording);
  if (!artist) return;
  const url = text(recording.url || recording["@id"]);
  pushTrackCandidate(tracks, seen, {
    artist,
    appleMusicId: songIdFromUrl(url),
    title: text(recording.name),
    url,
    position
  });
}
__name(recordTrack, "recordTrack");
function collectRecordings(node, tracks, seen, inheritedPosition = null) {
  if (Array.isArray(node)) {
    node.forEach((item, index) => collectRecordings(item, tracks, seen, inheritedPosition ?? index + 1));
    return;
  }
  if (!node || typeof node !== "object") return;
  if (node.item && isMusicRecording(node.item)) {
    recordTrack(tracks, seen, node.item, node.position ?? inheritedPosition);
  } else if (isMusicRecording(node)) {
    recordTrack(tracks, seen, node, node.position ?? inheritedPosition);
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === "item" && isMusicRecording(value)) continue;
    collectRecordings(value, tracks, seen, inheritedPosition);
  }
}
__name(collectRecordings, "collectRecordings");
function serializedTrackArtist(item) {
  if (!item || typeof item !== "object") return null;
  const ids = [item.artistId, item.artistID].filter(Boolean);
  const artistFields = Object.entries(item).filter(([key]) => /artist/iu.test(key)).flatMap(([, value]) => nestedStrings(value, 4));
  return artistFromIdentity({ ids, names: artistFields, urls: artistFields });
}
__name(serializedTrackArtist, "serializedTrackArtist");
function firstSerializedTrackUrl(item) {
  const queue = [{ value: item, depth: 0 }];
  for (let head = 0; head < queue.length; head += 1) {
    const { value, depth } = queue[head];
    if (depth > 5 || value === null || value === void 0) continue;
    if (typeof value === "string") {
      if ((value.includes("music.apple.com") || value.startsWith("/")) && songIdFromUrl(value)) {
        try {
          return new URL(value, "https://music.apple.com").toString();
        } catch {
        }
      }
      continue;
    }
    if (Array.isArray(value)) {
      value.forEach((child) => queue.push({ value: child, depth: depth + 1 }));
      continue;
    }
    if (typeof value === "object") {
      Object.values(value).forEach((child) => queue.push({ value: child, depth: depth + 1 }));
    }
  }
  return null;
}
__name(firstSerializedTrackUrl, "firstSerializedTrackUrl");
function serializedTrackId(item, url) {
  const fromUrl = songIdFromUrl(url);
  if (fromUrl) return fromUrl;
  for (const key of ["songId", "songID", "adamId", "adamID", "contentId", "id"]) {
    const value = text(item?.[key]);
    if (/^\d+$/u.test(String(value || ""))) return value;
  }
  return null;
}
__name(serializedTrackId, "serializedTrackId");
function recordSerializedTrack(tracks, seen, item, position) {
  const artist = serializedTrackArtist(item);
  if (!artist) return;
  const url = firstSerializedTrackUrl(item);
  pushTrackCandidate(tracks, seen, {
    artist,
    appleMusicId: serializedTrackId(item, url),
    title: text(item?.title || item?.name),
    url,
    position
  });
}
__name(recordSerializedTrack, "recordSerializedTrack");
function collectSerializedTracks(node, tracks, seen) {
  if (Array.isArray(node)) {
    node.forEach((item) => collectSerializedTracks(item, tracks, seen));
    return;
  }
  if (!node || typeof node !== "object") return;
  if (node.itemKind === "trackLockup" && Array.isArray(node.items)) {
    node.items.forEach((item, index) => recordSerializedTrack(tracks, seen, item, index + 1));
  }
  for (const value of Object.values(node)) collectSerializedTracks(value, tracks, seen);
}
__name(collectSerializedTracks, "collectSerializedTracks");
function firstSchemaValue(documents, keys) {
  const queue = [...documents];
  for (let head = 0; head < queue.length; head += 1) {
    const node = queue[head];
    if (Array.isArray(node)) {
      queue.push(...node);
      continue;
    }
    if (!node || typeof node !== "object") continue;
    for (const key of keys) {
      const value = node[key];
      if (typeof value === "string" && text(value)) return text(value);
      if (value && typeof value === "object" && text(value.name)) return text(value.name);
    }
    queue.push(...Object.values(node).filter((value) => value && typeof value === "object"));
  }
  return null;
}
__name(firstSchemaValue, "firstSchemaValue");
function metaContent(html, property) {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`, "iu"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`, "iu")
  ];
  for (const pattern of patterns) {
    const match = String(html || "").match(pattern);
    if (match?.[1]) return decodeHtml(match[1]);
  }
  return null;
}
__name(metaContent, "metaContent");
function cleanedPlaylistTitle(value) {
  return text(value)?.replace(/\s*[-–—]?\s*プレイリスト\s*[-–—]?\s*Apple\s*Music.*$/iu, "").replace(/\s*[-–—]?\s*Playlist\s*[-–—]?\s*Apple\s*Music.*$/iu, "").trim() || null;
}
__name(cleanedPlaylistTitle, "cleanedPlaylistTitle");
function parseAppleMusicPlaylistPage(html, sourceUrl) {
  const url = canonicalPlaylistUrl(sourceUrl);
  const id = playlistIdFromUrl(url);
  if (!url || !id) return null;
  const documents = jsonLdDocuments(html);
  const tracks = [];
  const seen = /* @__PURE__ */ new Set();
  collectRecordings(documents, tracks, seen);
  for (const document of serializedServerDocuments(html)) collectSerializedTracks(document, tracks, seen);
  const name = cleanedPlaylistTitle(
    firstSchemaValue(documents, ["name"]) || metaContent(html, "og:title") || metaContent(html, "twitter:title")
  );
  const curator = firstSchemaValue(documents, ["author", "creator", "provider"]);
  const artwork = metaContent(html, "og:image") || metaContent(html, "twitter:image");
  return {
    id,
    name: name || id,
    curator,
    url,
    artwork: text(artwork),
    tracks,
    related_urls: extractAppleMusicPlaylistLinks(html).filter((item) => item !== url).slice(0, MAX_RELATED_LINKS_PER_PAGE)
  };
}
__name(parseAppleMusicPlaylistPage, "parseAppleMusicPlaylistPage");
function appleArtistModels(appleModel) {
  if (Array.isArray(appleModel?.artists) && appleModel.artists.length) return appleModel.artists;
  return [{
    key: PRIMARY_ARTIST.key,
    artist_key: PRIMARY_ARTIST.key,
    artist_id: appleModel?.artist_id || PRIMARY_ARTIST.id,
    artist_name: appleModel?.artist_name || PRIMARY_ARTIST.name,
    regions: Array.isArray(appleModel?.regions) ? appleModel.regions : []
  }];
}
__name(appleArtistModels, "appleArtistModels");
function currentTrackMetadata(appleModel) {
  const byAppleId = /* @__PURE__ */ new Map();
  for (const artistModel of appleArtistModels(appleModel)) {
    const identity = artistFromIdentity({
      ids: [artistModel?.artist_id],
      names: [artistModel?.artist_name]
    }) || APPLE_MUSIC_PLAYLIST_ARTISTS.find((artist) => artist.key === artistModel?.key || artist.key === artistModel?.artist_key) || PRIMARY_ARTIST;
    for (const region of Array.isArray(artistModel?.regions) ? artistModel.regions : []) {
      for (const track of Array.isArray(region?.tracks) ? region.tracks : []) {
        const appleId = text(track?.apple_music_id);
        if (!appleId || byAppleId.has(appleId)) continue;
        const trackId = Number(track?.track_id);
        byAppleId.set(appleId, {
          track_id: Number.isSafeInteger(trackId) ? trackId : null,
          title: text(track?.title),
          artist_key: identity.key,
          artist_id: identity.id,
          artist_name: identity.name
        });
      }
    }
  }
  return byAppleId;
}
__name(currentTrackMetadata, "currentTrackMetadata");
function trackArtist(track, known) {
  return artistFromIdentity({
    ids: [track?.artist_id, known?.artist_id],
    names: [track?.artist_name, known?.artist_name]
  }) || APPLE_MUSIC_PLAYLIST_ARTISTS.find((artist) => artist.key === track?.artist_key || artist.key === known?.artist_key) || PRIMARY_ARTIST;
}
__name(trackArtist, "trackArtist");
function publicModel(entries, appleModel, observedAt, seedResults, scannedCount) {
  const canonical = currentTrackMetadata(appleModel);
  const matchedPlaylists = [...entries.values()].filter((entry) => Array.isArray(entry.tracks) && entry.tracks.length).map((entry) => ({
    id: entry.id,
    name: entry.name || entry.id,
    curator: entry.curator,
    url: entry.url,
    artwork: entry.artwork,
    last_scanned_at: entry.last_scanned_at,
    tracks: entry.tracks.map((track) => {
      const known = canonical.get(text(track.apple_music_id));
      const artist = trackArtist(track, known);
      return {
        apple_music_id: text(track.apple_music_id),
        track_id: known?.track_id ?? (Number.isSafeInteger(Number(track?.track_id)) ? Number(track.track_id) : null),
        title: known?.title || text(track.title) || "\u66F2\u540D\u4E0D\u660E",
        position: Number(track.position) || null,
        url: text(track.url),
        artist_key: artist.key,
        artist_id: artist.id,
        artist_name: artist.name
      };
    })
  })).sort((a, b) => String(a.name).localeCompare(String(b.name), "ja"));
  const grouped = /* @__PURE__ */ new Map();
  for (const playlist of matchedPlaylists) {
    for (const track of playlist.tracks) {
      const key = track.track_id != null ? `track:${track.track_id}` : track.apple_music_id ? `apple:${track.apple_music_id}` : `title:${track.artist_key}:${normalizedTrackTitle(track.title)}`;
      if (!grouped.has(key)) {
        grouped.set(key, {
          key,
          track_id: track.track_id,
          apple_music_id: track.apple_music_id,
          title: track.title,
          artist_key: track.artist_key,
          artist_id: track.artist_id,
          artist_name: track.artist_name,
          playlists: []
        });
      }
      grouped.get(key).playlists.push({
        id: playlist.id,
        name: playlist.name,
        curator: playlist.curator,
        url: playlist.url,
        position: track.position
      });
    }
  }
  const tracks = [...grouped.values()].sort((a, b) => a.title.localeCompare(b.title, "ja"));
  const matchedTracksByArtist = Object.fromEntries(APPLE_MUSIC_PLAYLIST_ARTISTS.map((artist) => [
    artist.key,
    tracks.filter((track) => track.artist_key === artist.key).length
  ]));
  return {
    version: 2,
    source: "music.apple.com-public-pages",
    artist_id: PRIMARY_ARTIST.id,
    artist_name: PRIMARY_ARTIST.name,
    artists: APPLE_MUSIC_PLAYLIST_ARTISTS.map(({ key, id, name }) => ({ key, artist_id: id, artist_name: name })),
    observed_at: observedAt,
    scan_date: jstDate(observedAt),
    coverage: {
      seed_pages: APPLE_MUSIC_PLAYLIST_SEEDS.length,
      seed_pages_succeeded: seedResults.filter((item) => item.ok).length,
      known_playlists: entries.size,
      scanned_this_run: scannedCount,
      matched_playlists: matchedPlaylists.length,
      matched_tracks_by_artist: matchedTracksByArtist
    },
    playlists: matchedPlaylists,
    tracks
  };
}
__name(publicModel, "publicModel");
async function publishReadModel2(r2, model, observedAt) {
  const body = JSON.stringify({ ok: true, ...model });
  const objectKey = pagesR2ResponseKey(APPLE_MUSIC_PLAYLIST_PAGES_MODEL_KEY);
  if (!objectKey) throw new Error("Apple Music playlist public read-model key is unavailable");
  await saveMaterializedR2Response(
    r2,
    APPLE_MUSIC_PLAYLIST_PAGES_MODEL_KEY,
    body,
    200,
    PUBLIC_HEADERS,
    observedAt,
    86400,
    { source_revision: `apple-music-playlists:${model.scan_date}:${observedAt}`, renderer_revision: "apple-music-playlists-v3" }
  );
  return { objectKey, bytes: body.length };
}
__name(publishReadModel2, "publishReadModel");
function matchedCounts(entries) {
  let matchedPlaylists = 0;
  const seen = /* @__PURE__ */ new Set();
  const byArtist = Object.fromEntries(APPLE_MUSIC_PLAYLIST_ARTISTS.map((artist) => [artist.key, 0]));
  for (const entry of entries.values()) {
    if (!Array.isArray(entry.tracks) || !entry.tracks.length) continue;
    matchedPlaylists += 1;
    for (const track of entry.tracks) {
      const key = text(track.apple_music_id) ? `apple:${text(track.apple_music_id)}` : `title:${track.artist_key || PRIMARY_ARTIST.key}:${normalizedTrackTitle(track.title)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (track.artist_key in byArtist) byArtist[track.artist_key] += 1;
    }
  }
  return { matchedPlaylists, matchedTracks: seen.size, matchedTracksByArtist: byArtist };
}
__name(matchedCounts, "matchedCounts");
async function collectAppleMusicPlaylists(env, now = Date.now(), fetchImpl = fetch, { discover = true, force = false, publish = true, maxPlaylists = MAX_PLAYLISTS_PER_RUN } = {}) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (typeof r2?.put !== "function") throw new Error("PAGES_RESPONSE_R2 binding is required");
  const observedAt = Number(now) || Date.now();
  const date = jstDate(observedAt);
  const previousState = await getJson(r2, STATE_KEY);
  if (!force && previousState?.scan_date === date) {
    return {
      ok: true,
      skipped: true,
      reason: "already-scanned-today",
      scan_date: date,
      known_playlists: Array.isArray(previousState?.playlists) ? previousState.playlists.length : 0,
      pages_written: 0
    };
  }
  const entries = stateEntries(previousState);
  const seedSettled = discover ? await Promise.allSettled(
    APPLE_MUSIC_PLAYLIST_SEEDS.map(async (url, seedIndex) => ({
      url,
      seedIndex,
      html: await fetchHtml(fetchImpl, url)
    }))
  ) : [];
  const seedResults = discover ? [] : Array.isArray(previousState?.seeds) ? previousState.seeds : [];
  seedSettled.forEach((result, seedIndex) => {
    if (result.status === "fulfilled") {
      const links = extractAppleMusicPlaylistLinks(result.value.html);
      links.forEach((url, linkIndex) => upsertDiscovery(
        entries,
        url,
        observedAt,
        linkIndex * APPLE_MUSIC_PLAYLIST_SEEDS.length + seedIndex
      ));
      seedResults.push({ url: APPLE_MUSIC_PLAYLIST_SEEDS[seedIndex], ok: true, discovered: links.length });
    } else {
      seedResults.push({
        url: APPLE_MUSIC_PLAYLIST_SEEDS[seedIndex],
        ok: false,
        error: String(result.reason?.message || result.reason || "unknown error").slice(0, 240)
      });
    }
  });
  if (!entries.size) throw new Error("Apple Music playlist discovery returned no playlist links");
  const candidates = selectBatch(entries, maxPlaylists);
  const scanned = await Promise.all(candidates.map(async (entry) => {
    try {
      const html = await fetchHtml(fetchImpl, entry.url);
      return { entry, parsed: parseAppleMusicPlaylistPage(html, entry.url), error: null };
    } catch (error) {
      return { entry, parsed: null, error: String(error?.message || error || "unknown error").slice(0, 240) };
    }
  }));
  scanned.forEach((result) => {
    if (result.parsed) {
      const { entry, parsed } = result;
      Object.assign(entry, {
        id: parsed.id,
        name: parsed.name,
        curator: parsed.curator,
        artwork: parsed.artwork,
        last_scanned_at: observedAt,
        last_match_at: parsed.tracks.length ? observedAt : entry.last_match_at,
        last_error: null,
        tracks: parsed.tracks
      });
      parsed.related_urls.forEach((url, index) => {
        upsertDiscovery(entries, url, observedAt, (entry.priority || 999999) + 100 + index);
      });
    } else {
      result.entry.last_scanned_at = observedAt;
      result.entry.last_error = result.error || "playlist parse failed";
    }
  });
  const state = {
    version: 2,
    source: "music.apple.com-public-pages",
    artist_id: PRIMARY_ARTIST.id,
    artist_ids: APPLE_MUSIC_PLAYLIST_ARTISTS.map((artist) => artist.id),
    scan_date: date,
    observed_at: observedAt,
    seeds: seedResults,
    playlists: [...entries.values()].slice(0, MAX_KNOWN_PLAYLISTS)
  };
  if (!publish) {
    const counts = matchedCounts(entries);
    const bytesWritten2 = await putJson(r2, STATE_KEY, state, { scanDate: date, observedAt });
    return {
      ok: true,
      skipped: false,
      scan_date: date,
      discovered_playlists: entries.size,
      scanned_playlists: candidates.length,
      matched_playlists: counts.matchedPlaylists,
      matched_tracks: counts.matchedTracks,
      matched_tracks_by_artist: counts.matchedTracksByArtist,
      bytes_written: bytesWritten2,
      pages_object_key: pagesR2ResponseKey(APPLE_MUSIC_PLAYLIST_PAGES_MODEL_KEY)
    };
  }
  const appleModel = await getJson(r2, APPLE_MODEL_KEY);
  const model = publicModel(entries, appleModel, observedAt, seedResults, candidates.length);
  let bytesWritten = 0;
  bytesWritten += await putJson(r2, LATEST_KEY, model, { scanDate: date, observedAt });
  const published = await publishReadModel2(r2, model, observedAt);
  bytesWritten += published.bytes;
  bytesWritten += await putJson(r2, STATE_KEY, state, { scanDate: date, observedAt });
  return {
    ok: true,
    skipped: false,
    scan_date: date,
    discovered_playlists: entries.size,
    scanned_playlists: candidates.length,
    matched_playlists: model.playlists.length,
    matched_tracks: model.tracks.length,
    matched_tracks_by_artist: model.coverage.matched_tracks_by_artist,
    bytes_written: bytesWritten,
    pages_object_key: published.objectKey
  };
}
__name(collectAppleMusicPlaylists, "collectAppleMusicPlaylists");

// src/apple-music-playlist-canonical-presentation.js
var LATEST_KEY2 = "apple-music/playlists/latest.json";
var PRESENTATION_VERSION2 = 2;
var REFRESH_INTERVAL_MS2 = 12 * 60 * 6e4;
var LOOKUP_CHUNK_SIZE2 = 70;
var PRIMARY_ARTIST_KEY = "sakurazaka46";
var PRIMARY_ARTIST_NAME = "\u6AFB\u574246";
function normalizedTitle(value) {
  return String(value || "").normalize("NFKC").toLocaleLowerCase("ja-JP").replace(/[\s\u00a0]+/gu, "").trim();
}
__name(normalizedTitle, "normalizedTitle");
function artistKey(track) {
  return text(track?.artist_key) || PRIMARY_ARTIST_KEY;
}
__name(artistKey, "artistKey");
function artistName(track) {
  return text(track?.artist_name) || text(track?.artist) || PRIMARY_ARTIST_NAME;
}
__name(artistName, "artistName");
function sourceKey(track) {
  const appleId = text(track?.apple_music_id);
  if (appleId) return `apple:${appleId}`;
  const title = normalizedTitle(track?.title);
  return title ? `title:${artistKey(track)}:${title}` : null;
}
__name(sourceKey, "sourceKey");
function placeholders3(count) {
  return Array.from({ length: count }, () => "?").join(",");
}
__name(placeholders3, "placeholders");
async function loadAppleTrackRefs(db, appleIds) {
  if (!db?.prepare || !appleIds.length) return /* @__PURE__ */ new Map();
  const result = /* @__PURE__ */ new Map();
  for (let offset = 0; offset < appleIds.length; offset += LOOKUP_CHUNK_SIZE2) {
    const part = appleIds.slice(offset, offset + LOOKUP_CHUNK_SIZE2);
    const rows = await db.prepare(`SELECT source_track_id,track_id
      FROM music_service_track_refs
      WHERE service='apple_music' AND source_track_id IN (${placeholders3(part.length)})`).bind(...part).all();
    for (const row of rows?.results || []) {
      const appleId = text(row?.source_track_id);
      const trackId = safePositiveIntegerOrNull(row?.track_id);
      if (appleId && trackId != null) result.set(appleId, trackId);
    }
  }
  return result;
}
__name(loadAppleTrackRefs, "loadAppleTrackRefs");
function uniqueSourceTracks(model) {
  const unique2 = /* @__PURE__ */ new Map();
  for (const playlist of Array.isArray(model?.playlists) ? model.playlists : []) {
    for (const track of Array.isArray(playlist?.tracks) ? playlist.tracks : []) {
      const key = sourceKey(track);
      if (!key || unique2.has(key)) continue;
      unique2.set(key, {
        apple_music_id: text(track?.apple_music_id),
        track_id: safePositiveIntegerOrNull(track?.track_id),
        title: text(track?.title),
        artist_key: artistKey(track),
        artist_id: text(track?.artist_id),
        artist_name: artistName(track),
        artist: artistName(track)
      });
    }
  }
  return unique2;
}
__name(uniqueSourceTracks, "uniqueSourceTracks");
function applyCanonicalTrack(track, canonical) {
  if (!canonical) return track;
  const trackId = safePositiveIntegerOrNull(canonical?.track_id) ?? safePositiveIntegerOrNull(track?.track_id);
  const title = text(canonical?.title) || text(track?.title) || "\u66F2\u540D\u4E0D\u660E";
  if (trackId === safePositiveIntegerOrNull(track?.track_id) && title === text(track?.title)) return track;
  return {
    ...track,
    track_id: trackId,
    title
  };
}
__name(applyCanonicalTrack, "applyCanonicalTrack");
function rebuildReverseIndex(playlists) {
  const grouped = /* @__PURE__ */ new Map();
  for (const playlist of playlists) {
    for (const track of Array.isArray(playlist?.tracks) ? playlist.tracks : []) {
      const trackId = safePositiveIntegerOrNull(track?.track_id);
      const appleId = text(track?.apple_music_id);
      const title = text(track?.title) || "\u66F2\u540D\u4E0D\u660E";
      const key = trackId != null ? `track:${trackId}` : appleId ? `apple:${appleId}` : `title:${artistKey(track)}:${normalizedTitle(title)}`;
      if (!grouped.has(key)) {
        grouped.set(key, {
          key,
          track_id: trackId,
          apple_music_id: appleId,
          title,
          artist_key: artistKey(track),
          artist_id: text(track?.artist_id),
          artist_name: artistName(track),
          playlists: []
        });
      }
      grouped.get(key).playlists.push({
        id: playlist.id,
        name: playlist.name,
        curator: playlist.curator,
        url: playlist.url,
        position: track.position
      });
    }
  }
  return [...grouped.values()].sort((a, b) => a.title.localeCompare(b.title, "ja"));
}
__name(rebuildReverseIndex, "rebuildReverseIndex");
function dueForRefresh2(model, now, force) {
  if (force) return true;
  if (Number(model?.canonical_presentation_version) !== PRESENTATION_VERSION2) return true;
  const checkedAt = Number(model?.canonical_presentation_checked_at);
  return !Number.isFinite(checkedAt) || checkedAt <= 0 || Number(now) - checkedAt >= REFRESH_INTERVAL_MS2;
}
__name(dueForRefresh2, "dueForRefresh");
async function publishModel2(r2, model, observedAt) {
  const body = JSON.stringify({ ok: true, ...model });
  const key = pagesR2ResponseKey(APPLE_MUSIC_PLAYLIST_PAGES_MODEL_KEY);
  if (!key) throw new Error("Apple Music playlist public read-model key is unavailable");
  await saveMaterializedR2Response(
    r2,
    APPLE_MUSIC_PLAYLIST_PAGES_MODEL_KEY,
    body,
    200,
    PUBLIC_HEADERS,
    observedAt,
    43200,
    { source_revision: `apple-music-playlists:${model.scan_date}:${observedAt}:canonical-${PRESENTATION_VERSION2}`, renderer_revision: "apple-music-playlists-v3" }
  );
  return key;
}
__name(publishModel2, "publishModel");
async function canonicalizeAppleMusicPlaylistPresentation(env, now = Date.now(), { force = false } = {}) {
  const r2 = env?.PAGES_RESPONSE_R2;
  const minuteDb = env?.MINUTE_DB;
  if (typeof r2?.get !== "function" || typeof r2?.put !== "function") {
    return { updated: false, presentation_changed: false, reason: "r2-missing" };
  }
  if (!minuteDb?.prepare || typeof minuteDb.batch !== "function") {
    return { updated: false, presentation_changed: false, reason: "minute-db-missing" };
  }
  const observedAt = Number(now) || Date.now();
  const model = await getJson(r2, LATEST_KEY2);
  if (!model?.playlists?.length) {
    return { updated: false, presentation_changed: false, reason: "model-empty" };
  }
  if (!dueForRefresh2(model, observedAt, force)) {
    return { updated: false, presentation_changed: false, reason: "fresh" };
  }
  const unique2 = uniqueSourceTracks(model);
  if (!unique2.size) {
    return { updated: false, presentation_changed: false, reason: "tracks-empty" };
  }
  const appleIds = [...new Set([...unique2.values()].map((track) => track.apple_music_id).filter(Boolean))];
  const sourceRefs = await loadAppleTrackRefs(env?.OTHER_DB, appleIds);
  let sourceTracks = [...unique2.values()].map((track) => ({
    ...track,
    track_id: safePositiveIntegerOrNull(track.track_id) ?? sourceRefs.get(track.apple_music_id) ?? null
  }));
  const titleIdentityRows = await loadTitleArtistIdentityRows(
    minuteDb,
    sourceTracks,
    Math.max(80, sourceTracks.length),
    { canonicalOnly: true }
  );
  sourceTracks = attachTitleArtistIdentity(sourceTracks, titleIdentityRows);
  const canonicalTracks = await canonicalizeTrackRows(minuteDb, sourceTracks);
  if (!Array.isArray(canonicalTracks) || canonicalTracks.length !== sourceTracks.length) {
    throw new Error("Apple Music playlist canonical track result length mismatch");
  }
  const canonicalByKey = /* @__PURE__ */ new Map();
  [...unique2.keys()].forEach((key, index) => canonicalByKey.set(key, canonicalTracks[index]));
  let presentationChanged = false;
  const playlists = model.playlists.map((playlist) => ({
    ...playlist,
    tracks: (Array.isArray(playlist?.tracks) ? playlist.tracks : []).map((track) => {
      const next = applyCanonicalTrack(track, canonicalByKey.get(sourceKey(track)));
      if (next !== track) presentationChanged = true;
      return next;
    })
  }));
  const tracks = rebuildReverseIndex(playlists);
  if (JSON.stringify(tracks) !== JSON.stringify(model.tracks || [])) presentationChanged = true;
  const nextModel = {
    ...model,
    canonical_presentation_version: PRESENTATION_VERSION2,
    canonical_presentation_checked_at: observedAt,
    playlists,
    tracks
  };
  await putJson(r2, LATEST_KEY2, nextModel, {
    scanDate: nextModel.scan_date || "",
    observedAt
  });
  const publicKey = await publishModel2(r2, nextModel, observedAt);
  return {
    updated: true,
    presentation_changed: presentationChanged,
    canonical_presentation_version: PRESENTATION_VERSION2,
    playlists: playlists.length,
    tracks: tracks.length,
    source_refs: sourceRefs.size,
    title_identity_rows: titleIdentityRows.length,
    pages_object_key: publicKey
  };
}
__name(canonicalizeAppleMusicPlaylistPresentation, "canonicalizeAppleMusicPlaylistPresentation");

// src/amazon-music-track-playlist-collector.js
var AMAZON_HOST2 = "music.amazon.co.jp";
var AMAZON_ORIGIN2 = `https://${AMAZON_HOST2}`;
var CONFIG_URL2 = `${AMAZON_ORIGIN2}/config.json?skipToken=false&clientApplication=skyfire`;
var WEB_SKILL_BASE2 = "https://fe.web.skill.music.a2z.com/api";
var CATALOG_SKILL_BASE2 = "https://fe.mesk.skill.music.a2z.com/api";
var USER_HASH = JSON.stringify({ level: "LIBRARY_MEMBER" });
var USER_AGENT2 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
var PRIME_ARTIST_ID = "B08P3RHP1P";
var SOURCE_MODEL_KEY = "amazon-music/read-model/latest.json";
var AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY = "amazon-music/track-playlists/state.json";
var AMAZON_MUSIC_TRACK_PLAYLIST_MODEL_KEY = "amazon-music/track-playlists/latest.json";
var AMAZON_MUSIC_TRACK_PLAYLIST_BATCH_SIZE = 2;
var cachedConfig = null;
var configExpiresAt = 0;
var primePromise = null;
function integer2(value) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}
__name(integer2, "integer");
function stringValue2(value) {
  if (typeof value === "string") return text(value);
  const entry = objectValue(value);
  return text(entry?.text ?? entry?.value ?? entry?.label ?? entry?.title);
}
__name(stringValue2, "stringValue");
function deepValues3(value, visit, depth = 0) {
  if (depth > 22 || value === null || value === void 0) return false;
  if (Array.isArray(value)) {
    for (const child of value) if (deepValues3(child, visit, depth + 1)) return true;
    return false;
  }
  const entry = objectValue(value);
  if (!entry) return false;
  if (visit(entry)) return true;
  for (const child of Object.values(entry)) if (deepValues3(child, visit, depth + 1)) return true;
  return false;
}
__name(deepValues3, "deepValues");
function playlistIdFromDeeplink(value) {
  const match = String(value || "").match(/\/(?:user-)?playlists\/([A-Za-z0-9_-]+)/iu);
  return match?.[1] || null;
}
__name(playlistIdFromDeeplink, "playlistIdFromDeeplink");
function catalogPlaylistId(strings) {
  for (const value of strings) {
    if (!String(value).includes("/api/showCatalogPlaylist?")) continue;
    try {
      const url = new URL(value, CATALOG_SKILL_BASE2);
      const id = text(url.searchParams.get("id"));
      if (id) return id;
    } catch {
    }
  }
  return null;
}
__name(catalogPlaylistId, "catalogPlaylistId");
var IMAGE_URL_PATTERN = /^https:\/\/[^\s]+(?:jpg|jpeg|png|webp)(?:\?|$)/iu;
function subtreeFirsts(value, budget, cache, stringCache) {
  if (budget < 0 || value === null || value === void 0) return null;
  if (typeof value === "string") {
    let firsts2 = stringCache.get(value);
    if (!firsts2) {
      firsts2 = {
        deeplink: value.includes("playlists/") && playlistIdFromDeeplink(value) ? value : null,
        catalogId: catalogPlaylistId([value]),
        image: value.startsWith("https://") && IMAGE_URL_PATTERN.test(value) ? value : null
      };
      stringCache.set(value, firsts2);
    }
    return firsts2;
  }
  if (typeof value !== "object") return null;
  let byBudget = cache.get(value);
  if (byBudget?.has(budget)) return byBudget.get(budget);
  const firsts = { deeplink: null, catalogId: null, image: null };
  const children = Array.isArray(value) ? value : Object.values(value);
  for (const child of children) {
    const childFirsts = subtreeFirsts(child, budget - 1, cache, stringCache);
    if (!childFirsts) continue;
    firsts.deeplink ??= childFirsts.deeplink;
    firsts.catalogId ??= childFirsts.catalogId;
    firsts.image ??= childFirsts.image;
    if (firsts.deeplink && firsts.catalogId && firsts.image) break;
  }
  if (!byBudget) {
    byBudget = /* @__PURE__ */ new Map();
    cache.set(value, byBudget);
  }
  byBudget.set(budget, firsts);
  return firsts;
}
__name(subtreeFirsts, "subtreeFirsts");
function imageFromNode2(node, subtreeImage) {
  const direct = node?.image ?? node?.cover ?? node?.artwork;
  if (typeof direct === "string") return text(direct);
  const entry = objectValue(direct);
  if (entry) return text(entry.url ?? entry.src ?? entry.uri);
  return subtreeImage || null;
}
__name(imageFromNode2, "imageFromNode");
function extractAmazonTrackRelatedPlaylists(document) {
  const byId = /* @__PURE__ */ new Map();
  const cache = /* @__PURE__ */ new WeakMap();
  const stringCache = /* @__PURE__ */ new Map();
  deepValues3(document, (node) => {
    const firsts = subtreeFirsts(node, 12, cache, stringCache);
    const deeplink = firsts?.deeplink;
    const publicId = playlistIdFromDeeplink(deeplink);
    if (!publicId) return;
    const candidate = {
      playlist_id: publicId,
      catalog_id: firsts.catalogId,
      name: stringValue2(node?.primaryText ?? node?.title ?? node?.headerText),
      curator: stringValue2(node?.secondaryText ?? node?.subtitle),
      image: imageFromNode2(node, firsts.image),
      url: new URL(deeplink, AMAZON_ORIGIN2).toString()
    };
    const previous = byId.get(publicId);
    if (!previous) {
      byId.set(publicId, candidate);
      return;
    }
    byId.set(publicId, {
      playlist_id: publicId,
      catalog_id: previous.catalog_id || candidate.catalog_id,
      name: previous.name || candidate.name,
      curator: previous.curator || candidate.curator,
      image: previous.image || candidate.image,
      url: previous.url || candidate.url
    });
  });
  return [...byId.values()];
}
__name(extractAmazonTrackRelatedPlaylists, "extractAmazonTrackRelatedPlaylists");
function relatedPlaylistsUrl(document, currentUrl = null) {
  let found = null;
  deepValues3(document, (node) => {
    if (found) return true;
    for (const value of Object.values(node)) {
      if (typeof value !== "string" || !value.includes("/api/cosmicTrack/showTrackDetailSeeMore?") || !value.includes("pageType=related-playlists")) continue;
      try {
        const url = new URL(value, CATALOG_SKILL_BASE2).toString();
        if (url !== currentUrl) found = url;
      } catch {
      }
    }
  });
  return found;
}
__name(relatedPlaylistsUrl, "relatedPlaylistsUrl");
async function responseJson2(response, label) {
  if (!response.ok) throw new Error(`${label} failed with HTTP ${response.status}`);
  const value = await response.json();
  if (!objectValue(value)) throw new Error(`${label} returned a non-object payload`);
  return value;
}
__name(responseJson2, "responseJson");
async function config(fetchImpl) {
  const now = Date.now();
  if (cachedConfig && now < configExpiresAt) return cachedConfig;
  const response = await fetchImpl(CONFIG_URL2, {
    method: "POST",
    headers: {
      accept: "*/*",
      "accept-language": "ja-JP,ja;q=0.9,en;q=0.5",
      "user-agent": USER_AGENT2,
      referer: `${AMAZON_ORIGIN2}/`
    }
  });
  cachedConfig = await responseJson2(response, "Amazon Music config");
  configExpiresAt = now + 30 * 6e4;
  primePromise = null;
  return cachedConfig;
}
__name(config, "config");
function amazonHeaders2(configuration, pageUrl) {
  const csrf = objectValue(configuration?.csrf) || {};
  return {
    "x-amzn-authentication": JSON.stringify({
      interface: "ClientAuthenticationInterface.v1_0.ClientTokenElement",
      accessToken: configuration?.accessToken || ""
    }),
    "x-amzn-device-model": "WEBPLAYER",
    "x-amzn-device-width": "1920",
    "x-amzn-device-family": "WebPlayer",
    "x-amzn-device-id": configuration?.deviceId || "",
    "x-amzn-user-agent": USER_AGENT2,
    "x-amzn-session-id": configuration?.sessionId || "",
    "x-amzn-device-height": "1080",
    "x-amzn-request-id": crypto.randomUUID(),
    "x-amzn-device-language": "ja_JP",
    "x-amzn-currency-of-preference": "JPY",
    "x-amzn-os-version": "1.0",
    "x-amzn-application-version": configuration?.version || "",
    "x-amzn-device-time-zone": "UTC",
    "x-amzn-timestamp": String(Date.now()),
    "x-amzn-csrf": JSON.stringify({
      interface: "CSRFInterface.v1_0.CSRFHeaderElement",
      token: csrf.token || "",
      timestamp: csrf.ts == null ? "" : String(csrf.ts),
      rndNonce: csrf.rnd == null ? "" : String(csrf.rnd)
    }),
    "x-amzn-music-domain": AMAZON_HOST2,
    "x-amzn-referer": "",
    "x-amzn-affiliate-tags": "",
    "x-amzn-ref-marker": "",
    "x-amzn-page-url": pageUrl,
    "x-amzn-weblab-id-overrides": "",
    "x-amzn-video-player-token": "",
    "x-amzn-feature-flags": "hd-supported,uhd-supported",
    "x-amzn-has-profile-id": "",
    "x-amzn-age-band": ""
  };
}
__name(amazonHeaders2, "amazonHeaders");
function outerHeaders2() {
  return {
    accept: "*/*",
    "accept-language": "ja-JP,ja;q=0.9,en;q=0.5",
    "content-type": "text/plain;charset=UTF-8",
    origin: AMAZON_ORIGIN2,
    referer: `${AMAZON_ORIGIN2}/`,
    "user-agent": USER_AGENT2
  };
}
__name(outerHeaders2, "outerHeaders");
async function postAmazon(fetchImpl, url, request, pageUrl) {
  const configuration = await config(fetchImpl);
  const response = await fetchImpl(url, {
    method: "POST",
    headers: outerHeaders2(),
    body: JSON.stringify({
      ...request,
      headers: JSON.stringify(amazonHeaders2(configuration, pageUrl))
    })
  });
  return responseJson2(response, `Amazon Music ${new URL(url).pathname}`);
}
__name(postAmazon, "postAmazon");
async function primeWebPlayer2(fetchImpl) {
  if (primePromise) return primePromise;
  primePromise = (async () => {
    const pageUrl = `${AMAZON_ORIGIN2}/artists/${PRIME_ARTIST_ID}`;
    const deeplink = JSON.stringify({
      interface: "DeeplinkInterface.v1_0.DeeplinkClientInformation",
      deeplink: `/artists/${PRIME_ARTIST_ID}`
    });
    return postAmazon(fetchImpl, `${WEB_SKILL_BASE2}/showHome`, { deeplink }, pageUrl);
  })().catch((error) => {
    primePromise = null;
    throw error;
  });
  return primePromise;
}
__name(primeWebPlayer2, "primeWebPlayer");
async function fetchTrackRelatedPlaylists(trackId, fetchImpl = fetch) {
  await primeWebPlayer2(fetchImpl);
  const pageUrl = `${AMAZON_ORIGIN2}/tracks/${encodeURIComponent(trackId)}`;
  const detail = await postAmazon(fetchImpl, `${CATALOG_SKILL_BASE2}/cosmicTrack/displayCatalogTrack`, {
    id: trackId,
    userHash: USER_HASH
  }, pageUrl);
  const byId = new Map(extractAmazonTrackRelatedPlaylists(detail).map((item) => [item.playlist_id, item]));
  let url = relatedPlaylistsUrl(detail);
  const seen = /* @__PURE__ */ new Set();
  for (let page = 0; page < 10 && url && !seen.has(url); page += 1) {
    seen.add(url);
    const document = await postAmazon(fetchImpl, url, {}, pageUrl);
    for (const item of extractAmazonTrackRelatedPlaylists(document)) byId.set(item.playlist_id, item);
    url = relatedPlaylistsUrl(document, url);
  }
  return [...byId.values()];
}
__name(fetchTrackRelatedPlaylists, "fetchTrackRelatedPlaylists");
function selectAmazonTrackPlaylistBatch(tracks, state = {}, limit = AMAZON_MUSIC_TRACK_PLAYLIST_BATCH_SIZE) {
  const previous = objectValue(state?.tracks) || {};
  const unique2 = /* @__PURE__ */ new Map();
  for (const track of Array.isArray(tracks) ? tracks : []) {
    const id = text(track?.amazon_music_id);
    if (!id || unique2.has(id)) continue;
    unique2.set(id, track);
  }
  return [...unique2.values()].map((track) => ({
    track,
    attemptedAt: integer2(previous[text(track?.amazon_music_id)]?.last_attempt_at) ?? 0,
    rank: integer2(track?.amazon_rank) ?? Number.MAX_SAFE_INTEGER
  })).sort((left, right) => left.attemptedAt - right.attemptedAt || left.rank - right.rank).slice(0, Math.max(0, Number(limit) || 0)).map((entry) => entry.track);
}
__name(selectAmazonTrackPlaylistBatch, "selectAmazonTrackPlaylistBatch");
function mergePlaylistHistory(previous, current, now) {
  const old = new Map((Array.isArray(previous) ? previous : []).map((item) => [text(item?.playlist_id), item]));
  return current.map((item) => ({
    ...item,
    first_seen_at: integer2(old.get(item.playlist_id)?.first_seen_at) ?? now,
    last_seen_at: now
  }));
}
__name(mergePlaylistHistory, "mergePlaylistHistory");
function publicTrackRecord(track, entry) {
  return {
    amazon_music_id: text(track?.amazon_music_id),
    track_id: integer2(track?.track_id),
    group_name: text(track?.group_name),
    title: text(track?.title),
    album: text(track?.album),
    amazon_rank: integer2(track?.amazon_rank),
    checked_at: integer2(entry?.checked_at),
    last_attempt_at: integer2(entry?.last_attempt_at),
    status: text(entry?.status) || "pending",
    playlist_count: Array.isArray(entry?.playlists) ? entry.playlists.length : 0,
    playlists: Array.isArray(entry?.playlists) ? entry.playlists : [],
    ...entry?.error ? { error: text(entry.error) } : {}
  };
}
__name(publicTrackRecord, "publicTrackRecord");
async function collectAmazonMusicTrackPlaylists(env, observedAt = Date.now(), fetchImpl = fetch, lookup = fetchTrackRelatedPlaylists, { deferPublish: deferPublish2 = false, returnModel = false } = {}) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (!r2?.get || !r2?.put) throw new Error("PAGES_RESPONSE_R2 binding is required");
  const now = integer2(observedAt) ?? Date.now();
  const model = await getJson(r2, SOURCE_MODEL_KEY);
  const tracks = Array.isArray(model?.tracks) ? model.tracks : [];
  if (!tracks.length) throw new Error("Amazon Music Sakamichi read model is empty");
  const state = await getJson(r2, AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY) || { version: 1, tracks: {} };
  if (!objectValue(state.tracks)) state.tracks = {};
  const batch = selectAmazonTrackPlaylistBatch(tracks, state);
  let succeeded = 0;
  let failed = 0;
  for (const track of batch) {
    const id = text(track?.amazon_music_id);
    const previous = objectValue(state.tracks[id]) || {};
    try {
      const playlists = await lookup(id, fetchImpl);
      state.tracks[id] = {
        track_id: integer2(track?.track_id),
        group_name: text(track?.group_name),
        title: text(track?.title),
        album: text(track?.album),
        checked_at: now,
        last_attempt_at: now,
        status: "ok",
        playlists: mergePlaylistHistory(previous.playlists, playlists, now)
      };
      succeeded += 1;
    } catch (error) {
      state.tracks[id] = {
        ...previous,
        track_id: integer2(track?.track_id),
        group_name: text(track?.group_name),
        title: text(track?.title),
        album: text(track?.album),
        last_attempt_at: now,
        status: "error",
        error: String(error?.message || error).slice(0, 300)
      };
      failed += 1;
    }
  }
  state.version = 1;
  state.updated_at = now;
  state.source_model_updated_at = integer2(model?.observed_at ?? model?.updated_at);
  await putJson(r2, AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY, state);
  if (deferPublish2) {
    let total = 0;
    let checked2 = 0;
    for (const track of tracks) {
      const id = text(track?.amazon_music_id);
      if (!id) continue;
      total += 1;
      if (integer2(state.tracks[id]?.checked_at) != null) checked2 += 1;
    }
    return {
      handled: true,
      batch_tracks: batch.length,
      succeeded,
      failed,
      total_tracks: total,
      checked_tracks: checked2,
      pending_tracks: Math.max(0, total - checked2)
    };
  }
  const publicTracks = tracks.filter((track) => text(track?.amazon_music_id)).map((track) => publicTrackRecord(track, state.tracks[text(track.amazon_music_id)]));
  const checked = publicTracks.filter((track) => track.checked_at != null).length;
  const errors = publicTracks.filter((track) => track.status === "error").length;
  const latest = {
    version: 1,
    source: "amazon-music-track-related-playlists",
    observed_at: now,
    source_model_observed_at: integer2(model?.observed_at ?? model?.updated_at),
    coverage: {
      total_tracks: publicTracks.length,
      checked_tracks: checked,
      pending_tracks: Math.max(0, publicTracks.length - checked),
      error_tracks: errors,
      batch_size: AMAZON_MUSIC_TRACK_PLAYLIST_BATCH_SIZE
    },
    tracks: publicTracks
  };
  await putJson(r2, AMAZON_MUSIC_TRACK_PLAYLIST_MODEL_KEY, latest);
  return {
    handled: true,
    batch_tracks: batch.length,
    succeeded,
    failed,
    total_tracks: publicTracks.length,
    checked_tracks: checked,
    pending_tracks: Math.max(0, publicTracks.length - checked),
    ...returnModel ? { model: latest } : {}
  };
}
__name(collectAmazonMusicTrackPlaylists, "collectAmazonMusicTrackPlaylists");

// src/amazon-music-track-playlist-fetch.js
function requestUrl2(input) {
  if (typeof input === "string" || input instanceof URL) return new URL(input);
  return new URL(input.url);
}
__name(requestUrl2, "requestUrl");
function requestMethod(input, init) {
  return String(init?.method || input?.method || "GET").toUpperCase();
}
__name(requestMethod, "requestMethod");
function jsonBody(value) {
  if (typeof value !== "string" || !value.trim()) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
__name(jsonBody, "jsonBody");
function queryObject(searchParams) {
  const result = {};
  for (const [key, value] of searchParams.entries()) result[key] = value;
  return result;
}
__name(queryObject, "queryObject");
function normalizeAmazonTrackPlaylistActionRequest(input, init = {}) {
  const url = requestUrl2(input);
  if (requestMethod(input, init) !== "POST" || url.pathname !== "/api/cosmicTrack/showTrackDetailSeeMore" || !url.search) return null;
  const body = jsonBody(init?.body);
  return {
    url: `${url.origin}${url.pathname}`,
    init: {
      ...init,
      body: JSON.stringify({
        ...queryObject(url.searchParams),
        ...body
      })
    }
  };
}
__name(normalizeAmazonTrackPlaylistActionRequest, "normalizeAmazonTrackPlaylistActionRequest");
async function amazonMusicTrackPlaylistFetch(input, init = {}, fetchImpl = fetch) {
  const normalized = normalizeAmazonTrackPlaylistActionRequest(input, init);
  if (!normalized) return fetchImpl(input, init);
  return fetchImpl(normalized.url, normalized.init);
}
__name(amazonMusicTrackPlaylistFetch, "amazonMusicTrackPlaylistFetch");

// src/amazon-music-track-playlist-publisher.js
var AMAZON_MUSIC_TRACK_PLAYLIST_PAGES_MODEL_KEY = "amazon-music-playlists";
async function readJson(r2, key) {
  const object = await r2?.get?.(key);
  if (!object) return null;
  try {
    if (typeof object.json === "function") return await object.json();
    if (typeof object.text === "function") return JSON.parse(await object.text());
  } catch {
    return null;
  }
  return null;
}
__name(readJson, "readJson");
async function publishAmazonMusicTrackPlaylistModel(env, observedAt = Date.now(), modelOverride = null) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (typeof r2?.get !== "function" || typeof r2?.put !== "function") {
    throw new Error("PAGES_RESPONSE_R2 binding is required");
  }
  const model = modelOverride || await readJson(r2, AMAZON_MUSIC_TRACK_PLAYLIST_MODEL_KEY);
  if (!model) return { published: false, reason: "model-empty" };
  const now = Number(observedAt) || Date.now();
  const key = pagesR2ResponseKey(AMAZON_MUSIC_TRACK_PLAYLIST_PAGES_MODEL_KEY);
  if (!key) throw new Error("Amazon Music playlist public read-model key is unavailable");
  const body = JSON.stringify({ ok: true, ...model });
  const envelope = {
    version: 1,
    status: 200,
    headers: PUBLIC_HEADERS,
    updated_at: now,
    cadence_seconds: 12 * 60 * 60,
    source_revision: `amazon-music-playlists:${Number(model?.observed_at || now)}`,
    renderer_revision: "amazon-music-playlists-v1",
    body
  };
  await r2.put(key, JSON.stringify(envelope), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
  return {
    published: true,
    pages_object_key: key,
    tracks: Array.isArray(model?.tracks) ? model.tracks.length : 0
  };
}
__name(publishAmazonMusicTrackPlaylistModel, "publishAmazonMusicTrackPlaylistModel");

// src/scheduled-crons.js
var AMAZON_MUSIC_CRON = "0,10,15,20,30,40,50 * * * *";
var MUSIC_PLAYLIST_REFRESH_CRON = "0 5,17 * * *";

// src/spotify-playcount-common.js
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
var STUCK_ATTEMPT_MS = 50 * 60 * 1e3;

// src/spotify-monthly-listeners.js
var SPOTIFY_MONTHLY_LISTENER_ARTISTS = Object.freeze([
  ...SPOTIFY_TARGET_ARTISTS,
  Object.freeze({
    artist_key: "sakamichi-selection",
    artist_name: "\u5742\u9053\u9078\u629C",
    spotify_artist_id: "44VXOtivzQwdqj1Xs80SaX"
  })
]);

// src/spotify-playlist-collector.js
var SPOTIFY_PLAYLIST_PAGES_MODEL_KEY = "spotify-playlists";
var SPOTIFY_PLAYLIST_STATE_KEY = "spotify/playlists/state.json";
var SPOTIFY_PLAYLIST_MODEL_KEY = "spotify/playlists/latest.json";
var SPOTIFY_PLAYLIST_BATCH_SIZE = 5;
var TARGET_ARTIST_ID = "0Ti7MfCiVVQAK8zLSiqlto";
var TARGET_ARTIST_NAME = "\u6AFB\u574246";
var MAX_KNOWN_PLAYLISTS2 = 600;
var { stateEntries: stateEntries2, upsertDiscovery: upsertDiscovery2, selectBatch: selectBatch2 } = createPlaylistCollectorState({
  canonicalPlaylistUrl: canonicalPlaylistUrl2,
  playlistIdFromUrl: playlistIdFromUrl2,
  maxKnownPlaylists: MAX_KNOWN_PLAYLISTS2
});
var fetchHtml2 = /* @__PURE__ */ __name((fetchImpl, url) => fetchPlaylistHtml(fetchImpl, url, {
  label: "Spotify",
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36"
}), "fetchHtml");
var MAX_RELATED_LINKS_PER_PAGE2 = 20;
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
function playlistIdFromUrl2(value) {
  const match = String(value || "").match(/\/(?:embed\/)?playlist\/([A-Za-z0-9]{22})(?:[/?#]|$)/u);
  return match?.[1] || null;
}
__name(playlistIdFromUrl2, "playlistIdFromUrl");
function canonicalPlaylistUrl2(value) {
  const raw = decodeHtml(String(value || "").replaceAll("\\/", "/"));
  try {
    const url = new URL(raw, "https://open.spotify.com");
    if (url.hostname !== "open.spotify.com") return null;
    const id = playlistIdFromUrl2(url.pathname);
    return id ? `https://open.spotify.com/playlist/${id}` : null;
  } catch {
    return null;
  }
}
__name(canonicalPlaylistUrl2, "canonicalPlaylistUrl");
function embedPlaylistUrl(id) {
  return `https://open.spotify.com/embed/playlist/${encodeURIComponent(id)}`;
}
__name(embedPlaylistUrl, "embedPlaylistUrl");
function extractSpotifyPlaylistLinks(html) {
  const source = String(html || "").replaceAll("\\/", "/").replaceAll("\\u002F", "/");
  const seen = /* @__PURE__ */ new Set();
  const links = [];
  const patterns = [
    /href=["']([^"']*\/(?:embed\/)?playlist\/[A-Za-z0-9]{22}[^"']*)["']/giu,
    /(https:\/\/open\.spotify\.com\/(?:embed\/)?playlist\/[A-Za-z0-9]{22}[^"'<>\s]*)/giu,
    /(\/(?:embed\/)?playlist\/[A-Za-z0-9]{22}(?:[/?#][^"'<>\s]*)?)/giu
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const candidate = String(match[1] || match[0] || "");
      const url = canonicalPlaylistUrl2(candidate);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      links.push(url);
    }
  }
  return links;
}
__name(extractSpotifyPlaylistLinks, "extractSpotifyPlaylistLinks");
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
function targetTrack(row) {
  const strings = nestedStrings(row, 12);
  if (strings.some((value) => String(value).includes(`spotify:artist:${TARGET_ARTIST_ID}`) || String(value).includes(`/artist/${TARGET_ARTIST_ID}`))) return true;
  return strings.some((value) => {
    const normalized = normalizedArtist(value);
    return normalized === "\u6AFB\u574246" || normalized === "sakurazaka46" || normalized.includes("sakurazaka46");
  });
}
__name(targetTrack, "targetTrack");
function firstImageUrl(value) {
  return nestedStrings(value, 12).find((item) => /^https:\/\/[^\s]+(?:jpg|jpeg|png|webp)(?:\?|$)/iu.test(item)) || null;
}
__name(firstImageUrl, "firstImageUrl");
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
function parseSpotifyPlaylistEmbed(html, sourceUrl) {
  const url = canonicalPlaylistUrl2(sourceUrl);
  const id = playlistIdFromUrl2(url);
  if (!url || !id) return null;
  const document = nextData(html);
  if (!document) return null;
  const entity = findEntityWithTrackList(document);
  if (!entity) return null;
  const tracks = [];
  const seen = /* @__PURE__ */ new Set();
  for (const [index, row] of entity.trackList.entries()) {
    if (!row || typeof row !== "object" || !targetTrack(row)) continue;
    const spotifyId = spotifyTrackId(row);
    const title = rowTitle(row);
    const key = spotifyId ? `spotify:${spotifyId}` : title ? `title:${title}` : null;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    tracks.push({
      spotify_id: spotifyId,
      title,
      artist: rowArtist(row) || TARGET_ARTIST_NAME,
      position: index + 1,
      url: spotifyId ? `https://open.spotify.com/track/${spotifyId}` : null
    });
  }
  return {
    id,
    name: text(entity?.title ?? entity?.name) || id,
    curator: text(entity?.subtitle ?? entity?.owner?.name ?? entity?.ownerName),
    url,
    artwork: firstImageUrl(entity),
    tracks,
    related_urls: extractSpotifyPlaylistLinks(html).filter((item) => item !== url).slice(0, MAX_RELATED_LINKS_PER_PAGE2)
  };
}
__name(parseSpotifyPlaylistEmbed, "parseSpotifyPlaylistEmbed");
async function canonicalizePlaylistTracks(db, playlists) {
  const flattened = [];
  const counts = [];
  for (const playlist of playlists) {
    const tracks = Array.isArray(playlist?.tracks) ? playlist.tracks : [];
    counts.push(tracks.length);
    flattened.push(...tracks.map((track) => ({
      ...track,
      spotify_id: text(track?.spotify_id),
      title: text(track?.title),
      artist: text(track?.artist)
    })));
  }
  if (!flattened.length) return playlists;
  const canonical = await canonicalizeTrackRows(db, flattened);
  let offset = 0;
  return playlists.map((playlist, index) => {
    const count = counts[index];
    const tracks = canonical.slice(offset, offset + count);
    offset += count;
    return { ...playlist, tracks };
  });
}
__name(canonicalizePlaylistTracks, "canonicalizePlaylistTracks");
async function publicModel2(entries, env, observedAt, seedResults, scannedCount) {
  let matchedPlaylists = [...entries.values()].filter((entry) => Array.isArray(entry.tracks) && entry.tracks.length).map((entry) => ({
    id: entry.id,
    name: entry.name || entry.id,
    curator: entry.curator,
    url: entry.url,
    artwork: entry.artwork,
    last_scanned_at: entry.last_scanned_at,
    tracks: entry.tracks.map((track) => ({
      spotify_id: text(track.spotify_id),
      track_id: safePositiveIntegerOrNull(track.track_id),
      title: text(track.title) || "\u66F2\u540D\u4E0D\u660E",
      artist: text(track.artist) || TARGET_ARTIST_NAME,
      position: Number(track.position) || null,
      url: text(track.url)
    }))
  }));
  matchedPlaylists = await canonicalizePlaylistTracks(env?.MINUTE_DB, matchedPlaylists);
  matchedPlaylists.sort((a, b) => String(a.name).localeCompare(String(b.name), "ja"));
  const grouped = /* @__PURE__ */ new Map();
  for (const playlist of matchedPlaylists) {
    for (const track of playlist.tracks) {
      const key = safePositiveIntegerOrNull(track.track_id) != null ? `track:${safePositiveIntegerOrNull(track.track_id)}` : track.spotify_id ? `spotify:${track.spotify_id}` : `title:${track.title}`;
      if (!grouped.has(key)) {
        grouped.set(key, {
          key,
          track_id: safePositiveIntegerOrNull(track.track_id),
          spotify_id: text(track.spotify_id),
          title: text(track.title) || "\u66F2\u540D\u4E0D\u660E",
          artist: text(track.artist) || TARGET_ARTIST_NAME,
          playlists: []
        });
      }
      grouped.get(key).playlists.push({
        id: playlist.id,
        name: playlist.name,
        curator: playlist.curator,
        url: playlist.url,
        position: track.position
      });
    }
  }
  return {
    version: 1,
    source: "open.spotify.com-public-pages",
    artist_id: TARGET_ARTIST_ID,
    artist_name: TARGET_ARTIST_NAME,
    observed_at: observedAt,
    scan_date: jstDate(observedAt),
    coverage: {
      seed_pages: SPOTIFY_PLAYLIST_DISCOVERY_SEEDS.length,
      seed_pages_succeeded: seedResults.filter((item) => item.ok).length,
      bootstrap_playlists: SPOTIFY_PLAYLIST_BOOTSTRAP_URLS.length,
      known_playlists: entries.size,
      scanned_this_run: scannedCount,
      matched_playlists: matchedPlaylists.length
    },
    playlists: matchedPlaylists,
    tracks: [...grouped.values()].sort((a, b) => String(a.title).localeCompare(String(b.title), "ja"))
  };
}
__name(publicModel2, "publicModel");
async function publishReadModel3(r2, model, observedAt) {
  const body = JSON.stringify({ ok: true, ...model });
  const objectKey = pagesR2ResponseKey(SPOTIFY_PLAYLIST_PAGES_MODEL_KEY);
  if (!objectKey) throw new Error("Spotify playlist public read-model key is unavailable");
  const envelope = {
    version: 1,
    status: 200,
    headers: PUBLIC_HEADERS,
    updated_at: observedAt,
    cadence_seconds: 43200,
    source_revision: `spotify-playlists:${model.scan_date}:${observedAt}`,
    renderer_revision: "spotify-playlists-v1",
    body
  };
  await r2.put(objectKey, JSON.stringify(envelope), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
  return { objectKey, bytes: body.length };
}
__name(publishReadModel3, "publishReadModel");
async function collectSpotifyPlaylists(env, now = Date.now(), fetchImpl = fetch, { discover = true } = {}) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (typeof r2?.get !== "function" || typeof r2?.put !== "function") {
    throw new Error("PAGES_RESPONSE_R2 binding is required");
  }
  const observedAt = Number(now) || Date.now();
  const entries = stateEntries2(await getJson(r2, SPOTIFY_PLAYLIST_STATE_KEY));
  const previousState = await getJson(r2, SPOTIFY_PLAYLIST_STATE_KEY);
  let seedResults = Array.isArray(previousState?.seeds) ? previousState.seeds : [];
  if (discover) {
    SPOTIFY_PLAYLIST_BOOTSTRAP_URLS.forEach((url, index) => upsertDiscovery2(entries, url, observedAt, index));
    const settled = await Promise.allSettled(SPOTIFY_PLAYLIST_DISCOVERY_SEEDS.map(async (url, seedIndex) => ({
      url,
      seedIndex,
      html: await fetchHtml2(fetchImpl, url)
    })));
    seedResults = [];
    settled.forEach((result, seedIndex) => {
      if (result.status === "fulfilled") {
        const links = extractSpotifyPlaylistLinks(result.value.html);
        links.forEach((url, linkIndex) => upsertDiscovery2(entries, url, observedAt, 1e3 + seedIndex * 1e3 + linkIndex));
        seedResults.push({ url: SPOTIFY_PLAYLIST_DISCOVERY_SEEDS[seedIndex], ok: true, discovered: links.length });
      } else {
        seedResults.push({
          url: SPOTIFY_PLAYLIST_DISCOVERY_SEEDS[seedIndex],
          ok: false,
          error: String(result.reason?.message || result.reason || "unknown error").slice(0, 240)
        });
      }
    });
  }
  if (!entries.size) throw new Error("Spotify playlist discovery returned no playlist links");
  const candidates = selectBatch2(entries, SPOTIFY_PLAYLIST_BATCH_SIZE);
  const scanned = await Promise.all(candidates.map(async (entry) => {
    try {
      const html = await fetchHtml2(fetchImpl, embedPlaylistUrl(entry.id));
      return { entry, parsed: parseSpotifyPlaylistEmbed(html, entry.url), error: null };
    } catch (error) {
      return { entry, parsed: null, error: String(error?.message || error || "unknown error").slice(0, 240) };
    }
  }));
  scanned.forEach((result) => {
    if (result.parsed) {
      const { entry, parsed } = result;
      Object.assign(entry, {
        id: parsed.id,
        name: parsed.name,
        curator: parsed.curator,
        artwork: parsed.artwork,
        last_scanned_at: observedAt,
        last_match_at: parsed.tracks.length ? observedAt : entry.last_match_at,
        last_error: null,
        tracks: parsed.tracks
      });
      parsed.related_urls.forEach((url, index) => {
        upsertDiscovery2(entries, url, observedAt, (entry.priority || 999999) + 100 + index);
      });
    } else {
      result.entry.last_scanned_at = observedAt;
      result.entry.last_error = result.error || "playlist parse failed";
    }
  });
  const state = {
    version: 1,
    source: "open.spotify.com-public-pages",
    artist_id: TARGET_ARTIST_ID,
    scan_date: jstDate(observedAt),
    observed_at: observedAt,
    seeds: seedResults,
    playlists: [...entries.values()].slice(0, MAX_KNOWN_PLAYLISTS2)
  };
  const model = await publicModel2(entries, env, observedAt, seedResults, candidates.length);
  let bytesWritten = 0;
  bytesWritten += await putJson(r2, SPOTIFY_PLAYLIST_MODEL_KEY, model, { scanDate: model.scan_date, observedAt });
  const published = await publishReadModel3(r2, model, observedAt);
  bytesWritten += published.bytes;
  bytesWritten += await putJson(r2, SPOTIFY_PLAYLIST_STATE_KEY, state, { scanDate: model.scan_date, observedAt });
  return {
    ok: true,
    service: "spotify",
    scan_date: model.scan_date,
    discovered: discover,
    known_playlists: entries.size,
    scanned_playlists: candidates.length,
    matched_playlists: model.playlists.length,
    matched_tracks: model.tracks.length,
    bytes_written: bytesWritten,
    pages_object_key: published.objectKey
  };
}
__name(collectSpotifyPlaylists, "collectSpotifyPlaylists");

// src/music-playlist-refresh-queue.js
var MAX_BATCHES = 600;
var MUSIC_PLAYLIST_QUEUE_TYPES = Object.freeze([
  "spotify-playlists",
  "apple-playlists",
  "amazon-track-playlists"
]);
function nextMessage(message, handled, target) {
  const processed = Math.max(0, Number(message?.processed) || 0) + Math.max(0, Number(handled) || 0);
  const batch = Math.max(0, Number(message?.batch) || 0) + 1;
  return {
    ...message,
    processed,
    target: Math.max(Number(message?.target) || 0, Number(target) || 0),
    batch
  };
}
__name(nextMessage, "nextMessage");
function shouldContinue(message) {
  return message.batch < MAX_BATCHES && message.processed < message.target;
}
__name(shouldContinue, "shouldContinue");
function deferPublish(message, batchSize) {
  const target = Number(message?.target) || 0;
  const processed = Number(message?.processed) || 0;
  return target > 0 && processed + batchSize * 2 < target;
}
__name(deferPublish, "deferPublish");
async function enqueueNext(env, message) {
  if (!env?.MUSIC_PLAYLIST_QUEUE?.send) throw new Error("MUSIC_PLAYLIST_QUEUE producer binding is required");
  await env.MUSIC_PLAYLIST_QUEUE.send(message);
}
__name(enqueueNext, "enqueueNext");
async function runSpotify(env, message) {
  const first = Number(message?.batch || 0) === 0;
  const result = await collectSpotifyPlaylists(env, Date.now(), fetch, { discover: first });
  const next = nextMessage(message, result?.scanned_playlists, result?.known_playlists);
  if (shouldContinue(next)) await enqueueNext(env, next);
  return { ...result, processed: next.processed, target: next.target, batches: next.batch, complete: !shouldContinue(next) };
}
__name(runSpotify, "runSpotify");
async function runApple(env, message) {
  const first = Number(message?.batch || 0) === 0;
  const result = await collectAppleMusicPlaylists(env, Date.now(), fetch, {
    discover: first,
    force: true,
    publish: !first && !deferPublish(message, APPLE_MUSIC_PLAYLIST_BATCH_SIZE),
    maxPlaylists: first ? 0 : APPLE_MUSIC_PLAYLIST_BATCH_SIZE
  });
  const known = Number(result?.discovered_playlists || result?.known_playlists || 0);
  const next = nextMessage(message, result?.scanned_playlists, known);
  if (shouldContinue(next)) {
    await enqueueNext(env, next);
  } else {
    await enqueueNext(env, {
      message_type: "apple-playlists-canonicalize",
      run_id: message?.run_id,
      batch: next.batch,
      processed: next.processed,
      target: next.target
    });
  }
  return { ...result, processed: next.processed, target: next.target, batches: next.batch, complete: !shouldContinue(next) };
}
__name(runApple, "runApple");
async function runAmazon(env, message) {
  const observedAt = Date.now();
  const defer = deferPublish(message, AMAZON_MUSIC_TRACK_PLAYLIST_BATCH_SIZE);
  const { model, ...result } = await collectAmazonMusicTrackPlaylists(
    env,
    observedAt,
    amazonMusicTrackPlaylistFetch,
    void 0,
    { deferPublish: defer, returnModel: !defer }
  );
  if (!defer) await publishAmazonMusicTrackPlaylistModel(env, observedAt, model);
  const next = nextMessage(message, result?.batch_tracks, result?.total_tracks);
  const batchSize = Number(result?.batch_tracks || 0);
  const succeeded = Number(result?.succeeded || 0);
  const failed = Number(result?.failed || 0);
  const unavailable = batchSize > 0 && succeeded <= 0 && failed >= batchSize;
  if (!unavailable && shouldContinue(next)) await enqueueNext(env, next);
  return { ...result, processed: next.processed, target: next.target, batches: next.batch, complete: unavailable || !shouldContinue(next), upstream_unavailable: unavailable };
}
__name(runAmazon, "runAmazon");
async function startMusicPlaylistRefresh(env, scheduledAt = Date.now()) {
  if (!env?.MUSIC_PLAYLIST_QUEUE?.send) throw new Error("MUSIC_PLAYLIST_QUEUE producer binding is required");
  const runId = Number(scheduledAt) || Date.now();
  await Promise.all(MUSIC_PLAYLIST_QUEUE_TYPES.map((type) => env.MUSIC_PLAYLIST_QUEUE.send({
    message_type: type,
    run_id: runId,
    batch: 0,
    processed: 0,
    target: 0
  })));
  return { queued: MUSIC_PLAYLIST_QUEUE_TYPES.length, run_id: runId };
}
__name(startMusicPlaylistRefresh, "startMusicPlaylistRefresh");
async function runMusicPlaylistQueue(batch, env) {
  for (const message of batch?.messages || []) {
    const body = message?.body || {};
    let result;
    if (body.message_type === "spotify-playlists") result = await runSpotify(env, body);
    else if (body.message_type === "apple-playlists") result = await runApple(env, body);
    else if (body.message_type === "apple-playlists-canonicalize") {
      result = await canonicalizeAppleMusicPlaylistPresentation(env, Date.now(), { force: true });
    } else if (body.message_type === "amazon-track-playlists") result = await runAmazon(env, body);
    else throw new Error(`unknown music playlist queue message: ${body.message_type || "(empty)"}`);
    console.log(JSON.stringify({ event: "music-playlist-refresh-batch", type: body.message_type, run_id: body.run_id, result }));
    message.ack?.();
  }
}
__name(runMusicPlaylistQueue, "runMusicPlaylistQueue");

// src/music-service-other-store.js
var REFRESH_MS = 24 * 60 * 6e4;
var BATCH_SIZE = 40;
var APPLE_MODEL_KEY2 = "apple-music/read-model/latest.json";
var AMAZON_MODEL_KEY = "amazon-music/read-model/latest.json";
var AMAZON_OTHER_TABLES = Object.freeze([
  "amazon_music_chart_change_events"
]);
async function runBatches(db, statements) {
  if (!db?.prepare || !statements.length) return;
  for (const part of chunks(statements, BATCH_SIZE)) {
    if (typeof db.batch === "function") await db.batch(part);
    else for (const statement of part) await statement.run();
  }
}
__name(runBatches, "runBatches");
async function persistMusicServiceTrackRefs(db, service, tracks, observedAt = Date.now()) {
  if (!db?.prepare) return 0;
  const now = Number(observedAt) || Date.now();
  const unique2 = /* @__PURE__ */ new Map();
  for (const track of tracks || []) {
    const sourceTrackId = text(track?.source_track_id);
    const trackId = safePositiveIntegerOrNull(track?.track_id);
    if (!sourceTrackId || trackId == null) continue;
    unique2.set(sourceTrackId, trackId);
  }
  const statements = [...unique2].map(([sourceTrackId, trackId]) => db.prepare(`INSERT INTO music_service_track_refs(
      service,source_track_id,track_id,first_seen_at,last_seen_at
    ) VALUES(?,?,?,?,?)
    ON CONFLICT(service,source_track_id) DO UPDATE SET
      track_id=excluded.track_id,
      last_seen_at=excluded.last_seen_at
    WHERE music_service_track_refs.track_id<>excluded.track_id
       OR music_service_track_refs.last_seen_at<=excluded.last_seen_at-?`).bind(service, sourceTrackId, trackId, now, now, REFRESH_MS));
  await runBatches(db, statements);
  return statements.length;
}
__name(persistMusicServiceTrackRefs, "persistMusicServiceTrackRefs");
function appleArtistModels2(model) {
  const artists = Array.isArray(model?.artists) ? model.artists.filter(Boolean) : [];
  if (artists.length) return artists;
  return [{
    key: "sakurazaka46",
    artist_key: "sakurazaka46",
    artist_name: text(model?.artist_name) || "\u6AFB\u574246",
    snapshot_date: model?.snapshot_date || null,
    observed_at: model?.observed_at || null,
    regions: Array.isArray(model?.regions) ? model.regions : []
  }];
}
__name(appleArtistModels2, "appleArtistModels");
function latestAppleSnapshotDate(model) {
  const dates = appleArtistModels2(model).map((artist) => text(artist?.snapshot_date)).filter((date) => /^\d{4}-\d{2}-\d{2}$/u.test(date));
  return dates.sort().at(-1) || text(model?.snapshot_date);
}
__name(latestAppleSnapshotDate, "latestAppleSnapshotDate");
function latestAppleObservedAt(model, fallback) {
  const values = [
    Number(model?.observed_at),
    ...appleArtistModels2(model).map((artist) => Number(artist?.observed_at)),
    Number(fallback)
  ].filter((value) => Number.isFinite(value) && value > 0);
  return values.length ? Math.max(...values) : Date.now();
}
__name(latestAppleObservedAt, "latestAppleObservedAt");
function appleCurrentRows(model) {
  const refs = [];
  const byRegion = /* @__PURE__ */ new Map();
  for (const artistModel of appleArtistModels2(model)) {
    const artistKey2 = text(artistModel?.key || artistModel?.artist_key) || "sakurazaka46";
    for (const region of Array.isArray(artistModel?.regions) ? artistModel.regions : []) {
      const code = text(region?.code);
      if (!code) continue;
      if (!byRegion.has(code)) byRegion.set(code, []);
      const ranks = byRegion.get(code);
      for (const track of Array.isArray(region?.tracks) ? region.tracks : []) {
        const trackId = safePositiveIntegerOrNull(track?.track_id);
        const appleId = text(track?.apple_music_id);
        const rank = safePositiveIntegerOrNull(track?.rank);
        if (trackId == null || rank == null) continue;
        ranks.push({ artist_key: artistKey2, track_id: trackId, rank });
        if (appleId) refs.push({ source_track_id: appleId, track_id: trackId });
      }
    }
  }
  const snapshots = [...byRegion].map(([regionCode, ranks]) => ({
    region_code: regionCode,
    ranks: ranks.sort((a, b) => String(a.artist_key).localeCompare(String(b.artist_key)) || a.rank - b.rank)
  })).sort((a, b) => a.region_code.localeCompare(b.region_code));
  return { refs, snapshots };
}
__name(appleCurrentRows, "appleCurrentRows");
async function persistAppleMusicModelToOther(env, observedAt = Date.now()) {
  const db = env?.OTHER_DB;
  if (!db?.prepare) return { persisted: false, reason: "other-db-missing" };
  const model = await getJson(env?.PAGES_RESPONSE_R2, APPLE_MODEL_KEY2);
  const snapshotDate = latestAppleSnapshotDate(model);
  if (!snapshotDate) return { persisted: false, reason: "model-missing" };
  const now = latestAppleObservedAt(model, observedAt);
  const { refs, snapshots } = appleCurrentRows(model);
  await persistMusicServiceTrackRefs(db, "apple_music", refs, now);
  const statements = snapshots.map((snapshot) => db.prepare(`INSERT INTO apple_music_rank_snapshots(
      snapshot_date,region_code,observed_at,ranks_json
    ) VALUES(?,?,?,?)
    ON CONFLICT(snapshot_date,region_code) DO UPDATE SET
      observed_at=excluded.observed_at,ranks_json=excluded.ranks_json
    WHERE apple_music_rank_snapshots.ranks_json<>excluded.ranks_json
       OR apple_music_rank_snapshots.observed_at<excluded.observed_at`).bind(snapshotDate, snapshot.region_code, now, JSON.stringify(snapshot.ranks)));
  await runBatches(db, statements);
  return { persisted: true, refs: refs.length, snapshots: statements.length, snapshot_date: snapshotDate };
}
__name(persistAppleMusicModelToOther, "persistAppleMusicModelToOther");
function amazonCurrentRows(model) {
  const refs = [];
  const ranks = [];
  for (const track of Array.isArray(model?.tracks) ? model.tracks : []) {
    const trackId = safePositiveIntegerOrNull(track?.track_id);
    const amazonId = text(track?.amazon_music_id);
    const rank = safePositiveIntegerOrNull(track?.amazon_rank);
    if (amazonId && trackId != null) refs.push({ source_track_id: amazonId, track_id: trackId });
    if (amazonId && rank != null) {
      ranks.push({ source_track_id: amazonId, track_id: trackId, rank });
    }
  }
  ranks.sort((a, b) => a.rank - b.rank || String(a.source_track_id).localeCompare(String(b.source_track_id)));
  return { refs, ranks };
}
__name(amazonCurrentRows, "amazonCurrentRows");
async function persistAmazonMusicModelToOther(env, observedAt = Date.now()) {
  const db = env?.OTHER_DB;
  if (!db?.prepare) return { persisted: false, reason: "other-db-missing" };
  const model = await getJson(env?.PAGES_RESPONSE_R2, AMAZON_MODEL_KEY);
  const snapshotDate = text(model?.snapshot_date);
  if (!snapshotDate) return { persisted: false, reason: "model-missing" };
  if (model?.scan && model.scan.complete === false) {
    return { persisted: false, reason: "scan-incomplete" };
  }
  const now = Number(model?.observed_at) || Number(observedAt) || Date.now();
  const { refs, ranks } = amazonCurrentRows(model);
  await persistMusicServiceTrackRefs(db, "amazon_music", refs, now);
  await db.prepare(`INSERT INTO amazon_music_rank_snapshots(
      snapshot_date,observed_at,ranks_json
    ) VALUES(?,?,?)
    ON CONFLICT(snapshot_date) DO UPDATE SET
      observed_at=excluded.observed_at,ranks_json=excluded.ranks_json
    WHERE amazon_music_rank_snapshots.ranks_json<>excluded.ranks_json
       OR amazon_music_rank_snapshots.observed_at<excluded.observed_at`).bind(snapshotDate, now, JSON.stringify(ranks)).run();
  return { persisted: true, refs: refs.length, ranked_tracks: ranks.length };
}
__name(persistAmazonMusicModelToOther, "persistAmazonMusicModelToOther");
function amazonOtherSql(sql) {
  const value = String(sql || "").toLowerCase();
  return AMAZON_OTHER_TABLES.some((table) => value.includes(table));
}
__name(amazonOtherSql, "amazonOtherSql");
function wrapStatement(statement, target) {
  if (!statement) return statement;
  const wrapped = {
    __music_service_target: target,
    __music_service_statement: statement,
    bind(...values) {
      return wrapStatement(statement.bind(...values), target);
    }
  };
  for (const method of ["all", "first", "run", "raw"]) {
    if (typeof statement?.[method] === "function") {
      wrapped[method] = (...args) => statement[method](...args);
    }
  }
  return wrapped;
}
__name(wrapStatement, "wrapStatement");
function createAmazonMusicDbRouter(minuteDb, otherDb) {
  if (!minuteDb?.prepare) return minuteDb;
  if (!otherDb?.prepare) return minuteDb;
  return {
    prepare(sql) {
      const target = amazonOtherSql(sql) ? "other" : "minute";
      const db = target === "other" ? otherDb : minuteDb;
      return wrapStatement(db.prepare(sql), target);
    },
    async batch(statements) {
      const indexed = (statements || []).map((statement, index) => ({
        index,
        target: statement?.__music_service_target || "minute",
        statement: statement?.__music_service_statement || statement
      }));
      const results = new Array(indexed.length);
      for (const target of ["minute", "other"]) {
        const group = indexed.filter((item) => item.target === target);
        if (!group.length) continue;
        const db = target === "other" ? otherDb : minuteDb;
        if (typeof db.batch === "function") {
          const batchResults = await db.batch(group.map((item) => item.statement));
          group.forEach((item, offset) => {
            results[item.index] = batchResults?.[offset];
          });
        } else {
          for (const item of group) results[item.index] = await item.statement.run();
        }
      }
      return results;
    }
  };
}
__name(createAmazonMusicDbRouter, "createAmazonMusicDbRouter");
function amazonMusicServiceEnv(env) {
  if (!env) return env;
  return {
    ...env,
    MINUTE_DB: createAmazonMusicDbRouter(env.MINUTE_DB, env.OTHER_DB)
  };
}
__name(amazonMusicServiceEnv, "amazonMusicServiceEnv");

// src/amazon-music-scan-queue.js
var AMAZON_SCAN_MESSAGE_TYPE = "amazon-daily-50k";
var AMAZON_SCAN_MAX_CHAIN = 100;
async function enqueueAmazonMusicScan(env, scheduledTime, start = false, chain = 0) {
  if (!env?.MUSIC_PLAYLIST_QUEUE?.send) throw new Error("Amazon scan Queue binding is missing");
  await env.MUSIC_PLAYLIST_QUEUE.send({ message_type: AMAZON_SCAN_MESSAGE_TYPE, message_version: 1, scheduled_time: scheduledTime, start, chain }, { contentType: "json" });
  return { queued: true };
}
__name(enqueueAmazonMusicScan, "enqueueAmazonMusicScan");
async function consumeAmazonMusicScans(batch, env, runScan) {
  const remaining = [];
  for (const entry of batch.messages || []) {
    const message = entry.body;
    if (message?.message_type !== AMAZON_SCAN_MESSAGE_TYPE) {
      remaining.push(entry);
      continue;
    }
    const chain = Number.isSafeInteger(message.chain) ? message.chain : 0;
    if (message.message_version !== 1 || !Number.isSafeInteger(message.scheduled_time) || message.scheduled_time <= 0 || typeof message.start !== "boolean" || chain < 0 || chain > AMAZON_SCAN_MAX_CHAIN) {
      entry.ack?.();
      continue;
    }
    try {
      const result = await runScan(env, message.scheduled_time, { start: message.start });
      if (result && !result.skipped && result.complete === false && chain < AMAZON_SCAN_MAX_CHAIN) {
        await enqueueAmazonMusicScan(env, message.scheduled_time + 1e3, false, chain + 1);
      }
      entry.ack?.();
    } catch (error) {
      console.error(JSON.stringify({ event: "amazon_scan_queue_failed", scheduled_time: message.scheduled_time, error: String(error.message || error).slice(0, 500) }));
      entry.retry?.();
    }
  }
  return remaining;
}
__name(consumeAmazonMusicScans, "consumeAmazonMusicScans");

// src/amazon-music-entry.js
var AMAZON_MUSIC_ALLOWED_CRONS = Object.freeze([
  AMAZON_MUSIC_CRON,
  MUSIC_PLAYLIST_REFRESH_CRON
]);
function loggedRun(label, operation, { fatal = false } = {}) {
  return operation().then((result) => {
    console.log(JSON.stringify({ event: `${label}-complete`, ...result }));
    return result;
  }).catch((error) => {
    console.error(`${label}-failed`, {
      error: String(error?.stack || error?.message || error).slice(0, 1200)
    });
    if (fatal) throw error;
    return null;
  });
}
__name(loggedRun, "loggedRun");
async function collectAppleMusic(env, scheduledTime) {
  const result = await collectAppleMusicSnapshot(env, scheduledTime, appleMusicFetch);
  const presentation = await canonicalizeAppleMusicPresentation(env, scheduledTime, {
    force: Boolean(result?.changed || result?.migrated_track_ids)
  });
  if (presentation?.updated) result.canonical_presentation = presentation;
  const sakamichi = await collectAdditionalAppleMusicArtists(
    env,
    scheduledTime,
    appleMusicFetch,
    { primaryResult: result }
  );
  if (sakamichi) result.sakamichi_artists = sakamichi;
  if (result?.changed || result?.migrated_track_ids || presentation?.presentation_changed || sakamichi?.changed) {
    result.other_db = await persistAppleMusicModelToOther(env, scheduledTime);
  }
  return result;
}
__name(collectAppleMusic, "collectAppleMusic");
async function runAmazon50k(env, scheduledTime, { start = false } = {}) {
  const serviceEnv = amazonMusicServiceEnv(env);
  const result = start ? await startAmazonDaily50kScan(serviceEnv, scheduledTime) : await continueAmazonDaily50kScan(serviceEnv, scheduledTime);
  if (result?.complete) result.other_db = await persistAmazonMusicModelToOther(env, scheduledTime);
  return result;
}
__name(runAmazon50k, "runAmazon50k");
function amazonMusicDueTasks(scheduledTime) {
  const date = new Date(Number(scheduledTime) || Date.now());
  const hour = date.getUTCHours();
  const minute = date.getUTCMinutes();
  return {
    apple: hour === 21 && minute === 0,
    daily50kStart: hour === 20 && minute === 0,
    daily50kContinue: hour >= 20 && hour <= 23 && [10, 20, 30, 40, 50].includes(minute)
  };
}
__name(amazonMusicDueTasks, "amazonMusicDueTasks");
function scheduledRuns(env, scheduledTime) {
  const due = amazonMusicDueTasks(scheduledTime);
  const runs = [];
  if (due.daily50kStart) {
    runs.push(enqueueAmazonMusicScan(env, scheduledTime, true));
  } else if (due.daily50kContinue) {
    runs.push(enqueueAmazonMusicScan(env, scheduledTime));
  }
  if (due.apple) {
    runs.push(loggedRun("apple-music-collection", () => collectAppleMusic(env, scheduledTime)));
  }
  return runs;
}
__name(scheduledRuns, "scheduledRuns");
async function runScheduled(controller, env, ctx) {
  const scheduledTime = Number(controller?.scheduledTime) || Date.now();
  if (controller?.cron === MUSIC_PLAYLIST_REFRESH_CRON) {
    const run2 = startMusicPlaylistRefresh(env, scheduledTime);
    if (ctx?.waitUntil) ctx.waitUntil(run2);
    else await run2;
    return { scheduled_time: scheduledTime, playlist_refresh: true };
  }
  const run = Promise.all(scheduledRuns(env, scheduledTime));
  if (ctx?.waitUntil) ctx.waitUntil(run);
  else await run;
  return { scheduled_time: scheduledTime };
}
__name(runScheduled, "runScheduled");
var amazon_music_entry_default = {
  scheduled: runScheduled,
  async queue(batch, env) {
    const messages = await consumeAmazonMusicScans(batch, env, runAmazon50k);
    if (messages.length) return runMusicPlaylistQueue({ ...batch, messages }, env);
  },
  async fetch(request, env) {
    const internal = await handleInternalScheduled(
      request,
      env,
      runScheduled,
      AMAZON_MUSIC_CRON,
      AMAZON_MUSIC_ALLOWED_CRONS
    );
    if (internal) return internal;
    return new Response("Not found", { status: 404 });
  }
};
export {
  AMAZON_MUSIC_ALLOWED_CRONS,
  AMAZON_MUSIC_CRON,
  amazonMusicDueTasks,
  amazon_music_entry_default as default
};
//# sourceMappingURL=amazon-music-entry.js.map
