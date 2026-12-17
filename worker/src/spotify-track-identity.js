import { attachStationheadTrackIds } from './spotify-stationhead-identity.js';
import { chunks, safePositiveIntegerOrNull as positiveInteger } from './shared-utils.js';

const QUERY_CHUNK_SIZE = 80;
const WRITE_CHUNK_SIZE = 50;
const IDENTITY_SEEN_REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const LEGACY_ALIAS_BOOTSTRAP_KEY = 'legacy-alias-bootstrap-v1';
const LEGACY_ALIAS_BOOTSTRAP_WINDOW = 100;
let aliasBootstrapComplete = false;
// Isolate-level alias cache: hourly collection re-resolves the same
// tracks, and each IN lookup reads ~24 rows. Entries expire at the
// earlier of 1h and the 7-day seen-refresh boundary, so the refresh
// throttle is never extended. Keyed by db to avoid cross-DB leakage.
const ALIAS_CACHE_TTL_MS = 60 * 60 * 1000;
const ALIAS_CACHE_MAX = 5000;
const aliasCacheByDb = new WeakMap();
function aliasCache(db) {
  let cache = aliasCacheByDb.get(db);
  if (!cache) { cache = new Map(); aliasCacheByDb.set(db, cache); }
  return cache;
}
function cacheAlias(db, sourceTrackId, alias, seenAt) {
  const cache = aliasCache(db);
  if (cache.size >= ALIAS_CACHE_MAX) cache.clear();
  const refreshAt = Number(alias.lastSeenAt || 0) + IDENTITY_SEEN_REFRESH_MS;
  cache.set(sourceTrackId, { ...alias, expiresAt: Math.min(Number(seenAt) + ALIAS_CACHE_TTL_MS, refreshAt) });
}

function normalizedText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/\s+/gu, ' ')
    .trim();
}

function normalizedArtistIds(artistsJson) {
  let artists;
  try {
    artists = JSON.parse(String(artistsJson || '[]'));
  } catch {
    artists = [];
  }
  return [...new Set(
    (Array.isArray(artists) ? artists : [])
      .map((artist) => (typeof artist === 'string' ? artist : artist?.id))
      .map((id) => String(id || '').trim())
      .filter(Boolean),
  )].sort();
}

function rowsOf(result) {
  return Array.isArray(result?.results) ? result.results : [];
}

async function batchWrites(db, statements) {
  for (const group of chunks(statements, WRITE_CHUNK_SIZE)) {
    if (group.length) await db.batch(group);
  }
}

export function spotifySongKey(track) {
  const sourceTrackId = String(track?.track_id || '').trim();
  const name = normalizedText(track?.name);
  const artistIds = normalizedArtistIds(track?.artists_json);
  if (!name || !artistIds.length) {
    return `track:v2:${sourceTrackId}`;
  }
  return `song:v2:${name}\u001f${artistIds.join(',')}`;
}

// Use a covering source-id index: both the alias identity and its freshness
// timestamp are returned without a second table-body lookup.
export function spotifyKnownAliasStatement(db, sourceTrackIds) {
  if (!Array.isArray(sourceTrackIds) || !sourceTrackIds.length || sourceTrackIds.length > QUERY_CHUNK_SIZE) {
    throw new RangeError('Spotify alias lookup requires 1-80 source track IDs');
  }
  const placeholders = sourceTrackIds.map(() => '?').join(',');
  return db.prepare(`SELECT
      source_track_id,song_key,canonical_track_id,last_seen_at
    FROM sh_spotify_track_aliases INDEXED BY idx_sh_spotify_track_aliases_source_cover
    WHERE source_track_id IN (${placeholders})`)
    .bind(...sourceTrackIds);
}

// Group primary-key identity insertions into one SQLite statement per bounded
// chunk. Preserve first-seen canonical ownership and the existing seven-day
// throttle; real changes in song identity still flow through the alias mapping.
export function spotifySongIdentityBatchStatement(db, entries, seenAt) {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > WRITE_CHUNK_SIZE) {
    throw new RangeError('Spotify identity batch must contain 1-50 song keys');
  }
  return db.prepare(`INSERT INTO sh_spotify_song_identities (
      song_key,canonical_track_id,created_at,updated_at
    ) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),?,?
    FROM json_each(?) WHERE 1
    ON CONFLICT(song_key) DO UPDATE SET updated_at=MAX(
      sh_spotify_song_identities.updated_at,excluded.updated_at
    ) WHERE excluded.updated_at>=sh_spotify_song_identities.updated_at+?`)
    .bind(seenAt, seenAt, JSON.stringify(entries), IDENTITY_SEEN_REFRESH_MS);
}

async function readKnownAliases(db, keyedTracks, seenAt) {
  const sourceTrackIds = [...new Set(keyedTracks
    .map(({ track }) => String(track?.track_id || '').trim())
    .filter(Boolean))];
  const aliasBySourceTrackId = new Map();
  const cache = aliasCache(db);
  const misses = [];
  for (const id of sourceTrackIds) {
    const hit = cache.get(id);
    if (hit && Number(seenAt) < hit.expiresAt) aliasBySourceTrackId.set(id, hit);
    else { cache.delete(id); misses.push(id); }
  }
  for (const group of chunks(misses, QUERY_CHUNK_SIZE)) {
    const result = await spotifyKnownAliasStatement(db, group).all();
    for (const row of rowsOf(result)) {
      const alias = {
        songKey: String(row.song_key || ''),
        canonicalTrackId: String(row.canonical_track_id || ''),
        lastSeenAt: Number(row.last_seen_at || 0),
      };
      aliasBySourceTrackId.set(String(row.source_track_id), alias);
      if (alias.canonicalTrackId) cacheAlias(db, String(row.source_track_id), alias, seenAt);
    }
  }
  return aliasBySourceTrackId;
}

function canonicalizedTrack(track, canonicalTrackId, identityCached) {
  const artistIds = normalizedArtistIds(track?.artists_json);
  return {
    ...track,
    source_track_id: String(track.track_id),
    track_id: canonicalTrackId,
    artists_json: artistIds.length
      ? JSON.stringify(artistIds)
      : String(track?.artists_json || '[]'),
    identity_cached: identityCached,
  };
}

export async function resolveCanonicalSpotifyTracks(db, tracks, seenAt) {
  const keyedTracks = (tracks || []).map((track) => ({
    track,
    songKey: spotifySongKey(track),
  }));
  if (!keyedTracks.length) return [];

  const aliasBySourceTrackId = await readKnownAliases(db, keyedTracks, seenAt);
  const resolved = new Array(keyedTracks.length);
  const pending = [];
  const refreshCutoff = Number(seenAt) - IDENTITY_SEEN_REFRESH_MS;

  for (const [index, entry] of keyedTracks.entries()) {
    const sourceTrackId = String(entry.track?.track_id || '').trim();
    const alias = aliasBySourceTrackId.get(sourceTrackId);
    const stableAlias = alias
      && alias.songKey === entry.songKey
      && alias.canonicalTrackId
      && Number.isFinite(alias.lastSeenAt)
      && alias.lastSeenAt > refreshCutoff;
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
    track: identifiedTracks[index],
  }));

  const initialCanonicalByKey = new Map();
  for (const { track, songKey } of pendingKeyedTracks) {
    if (!initialCanonicalByKey.has(songKey)) {
      initialCanonicalByKey.set(songKey, String(track.track_id));
    }
  }

  const songIdentityStatements = chunks([...initialCanonicalByKey], WRITE_CHUNK_SIZE)
    .map((entries) => spotifySongIdentityBatchStatement(db, entries, seenAt));
  await batchWrites(db, songIdentityStatements);

  const canonicalByKey = new Map();
  const songKeys = [...initialCanonicalByKey.keys()];
  for (const group of chunks(songKeys, QUERY_CHUNK_SIZE)) {
    const placeholders = group.map(() => '?').join(',');
    const result = await db.prepare(`SELECT song_key,canonical_track_id
      FROM sh_spotify_song_identities WHERE song_key IN (${placeholders})`)
      .bind(...group).all();
    for (const row of rowsOf(result)) {
      canonicalByKey.set(String(row.song_key), String(row.canonical_track_id));
    }
  }
  if (canonicalByKey.size !== songKeys.length) {
    throw new Error('Spotify song identity resolution was incomplete');
  }

  await batchWrites(db, pendingKeyedTracks.map(({ track, songKey }) => {
    const sourceTrackId = String(track.track_id);
    const canonicalTrackId = canonicalByKey.get(songKey);
    const stationheadTrackId = positiveInteger(track?.stationhead_track_id);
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
          OR excluded.last_seen_at>=sh_spotify_track_aliases.last_seen_at+?`)
        .bind(sourceTrackId, songKey, canonicalTrackId, seenAt, seenAt, IDENTITY_SEEN_REFRESH_MS);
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
        OR excluded.last_seen_at>=sh_spotify_track_aliases.last_seen_at+?`)
      .bind(
        sourceTrackId, songKey, canonicalTrackId, stationheadTrackId,
        seenAt, seenAt, IDENTITY_SEEN_REFRESH_MS,
      );
  }));

  for (const { index, track, songKey } of pendingKeyedTracks) {
    resolved[index] = canonicalizedTrack(track, canonicalByKey.get(songKey), false);
    cacheAlias(db, String(track.track_id), {
      songKey, canonicalTrackId: canonicalByKey.get(songKey), lastSeenAt: Number(seenAt),
    }, seenAt);
  }
  return resolved;
}

export function resetSpotifyAliasBootstrapVerification() {
  aliasBootstrapComplete = false;
}

export async function bootstrapSpotifyTrackAliases(db, seenAt) {
  if (aliasBootstrapComplete) return 0;

  const state = await db.prepare(`SELECT cursor_track_id,is_complete
    FROM sh_spotify_maintenance_state WHERE maintenance_key=?`)
    .bind(LEGACY_ALIAS_BOOTSTRAP_KEY).first();
  if (!state) throw new Error('Spotify legacy alias bootstrap state is missing');
  if (Number(state.is_complete) === 1) {
    aliasBootstrapComplete = true;
    return 0;
  }

  const cursor = String(state.cursor_track_id || '');
  const result = await db.prepare(`SELECT
      track.track_id,track.name,track.duration_ms,track.artists_json,
      alias.source_track_id AS alias_track_id
    FROM sh_spotify_tracks track
    LEFT JOIN sh_spotify_track_aliases alias ON alias.source_track_id=track.track_id
    WHERE track.track_id>?
    ORDER BY track.track_id
    LIMIT ${LEGACY_ALIAS_BOOTSTRAP_WINDOW}`).bind(cursor).all();
  const window = rowsOf(result);
  const missing = window
    .filter((row) => !String(row.alias_track_id || '').trim())
    .map((row) => ({
      track_id: row.track_id,
      name: row.name,
      duration_ms: row.duration_ms,
      artists_json: row.artists_json,
    }));
  if (missing.length) await resolveCanonicalSpotifyTracks(db, missing, seenAt);

  const nextCursor = window.length ? String(window.at(-1).track_id || cursor) : cursor;
  const complete = window.length < LEGACY_ALIAS_BOOTSTRAP_WINDOW ? 1 : 0;
  await db.prepare(`UPDATE sh_spotify_maintenance_state SET
      cursor_track_id=CASE WHEN cursor_track_id<? THEN ? ELSE cursor_track_id END,
      is_complete=MAX(is_complete,?),updated_at=MAX(updated_at,?)
    WHERE maintenance_key=?`)
    .bind(nextCursor, nextCursor, complete, seenAt, LEGACY_ALIAS_BOOTSTRAP_KEY)
    .run();
  if (complete) aliasBootstrapComplete = true;
  return missing.length;
}
