import { aliasObservationIsFresh, checkpointTrackStatement, TRACK_SEEN_CHECKPOINT_MS } from './minute-track-write-statements.js';
import {
  aliasKey,
  buildTrackDescriptor,
  chunks,
  integer,
  text,
  unique,
} from './minute-facts-track-descriptor.js';

const D1_BATCH_SIZE = 35;
const SLOW_STAGE_MS = 250;

export async function timedStage(stage, context, operation) {
  const startedAt = Date.now();
  let outcome = 'success';
  try {
    return await operation();
  } catch (error) {
    outcome = 'error';
    throw error;
  } finally {
    const durationMs = Date.now() - startedAt;
    if (outcome === 'error' || durationMs >= SLOW_STAGE_MS) {
      console.log(JSON.stringify({
        event: 'minute_fact_stage_timing',
        stage,
        outcome,
        duration_ms: durationMs,
        channel_id: context?.channelId ?? null,
        minute_at: context?.minuteAt ?? null,
        queue_tracks: context?.queueTracks ?? 0,
        revision_id: context?.revisionId ?? null,
      }));
    }
  }
}

export async function batchRun(db, statements, chunkSize = D1_BATCH_SIZE) {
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
    artist: text(existing.artist) || text(row?.artist),
  });
}

async function loadTrackMetadataFromDb(db, ids, metadata) {
  if (!db || !ids.length) return metadata;
  for (const part of chunks(ids)) {
    const placeholders = part.map(() => '?').join(',');
    try {
      const result = await db.prepare(`SELECT spotify_id,title,artist FROM sh_track_metadata
        WHERE spotify_id IN (${placeholders})`).bind(...part).all();
      for (const row of result.results || []) mergeTrackMetadata(metadata, row);
    } catch {
      return metadata;
    }
  }
  return metadata;
}

async function loadTrackMetadata(db, fallbackDb, tracks) {
  const ids = unique((tracks || [])
    .filter((track) => !text(track?.title) || !text(track?.artist ?? track?.artist_name))
    .map((track) => text(track?.spotify_id)));
  if (!ids.length) return new Map();

  const metadata = await loadTrackMetadataFromDb(db, ids, new Map());
  if (!fallbackDb || fallbackDb === db) return metadata;

  const incomplete = ids.filter((spotifyId) => {
    const row = metadata.get(spotifyId);
    return !text(row?.title) || !text(row?.artist);
  });
  return loadTrackMetadataFromDb(fallbackDb, incomplete, metadata);
}

async function loadAliasMap(db, descriptors, observations) {
  const groups = new Map();
  for (const descriptor of descriptors) {
    for (const alias of descriptor.aliases) {
      if (!groups.has(alias.type)) groups.set(alias.type, new Set());
      groups.get(alias.type).add(alias.value);
    }
  }
  const resultMap = new Map();
  for (const [type, valuesSet] of groups) {
    const values = [...valuesSet];
    for (const part of chunks(values)) {
      const placeholders = part.map(() => '?').join(',');
      const result = await db.prepare(`SELECT alias_type,alias_value,track_id,last_seen_at FROM sh_track_aliases
        WHERE alias_type=? AND alias_value IN (${placeholders})`).bind(type, ...part).all();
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
  const allowed = new Set(['canonical_key', 'isrc', 'spotify_id']);
  if (!allowed.has(column)) throw new Error(`unsupported track lookup column: ${column}`);
  const resultMap = new Map();
  for (const part of chunks(unique(values))) {
    if (!part.length) continue;
    const placeholders = part.map(() => '?').join(',');
    const result = await db.prepare(`SELECT id,${column} AS lookup_value FROM sh_tracks
      WHERE ${column} IN (${placeholders})`).bind(...part).all();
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

export async function resolveTracksBulk(db, oldDb, tracks, observedAt, context = {}) {
  if (!Array.isArray(tracks) || !tracks.length) return [];
  const metadata = await timedStage('load_track_metadata', context, () => loadTrackMetadata(db, oldDb, tracks));
  const descriptors = (tracks || []).map((track, index) => buildTrackDescriptor(
    track,
    metadata.get(String(track?.spotify_id || '')) || {},
    index,
  ));

  const observations = new Map();
  const aliases = await timedStage('load_track_aliases', context, () => loadAliasMap(db, descriptors, observations));
  const emptyMap = new Map();
  assignKnownTrackIds(descriptors, { aliases, isrc: emptyMap, spotify: emptyMap, canonical: emptyMap });
  const withoutAliases = descriptors.filter((track) => track.trackId == null);
  const [isrc, spotify, canonical] = await timedStage('load_track_identities', context, () => Promise.all([
    loadTrackColumnMap(db, 'isrc', withoutAliases.map((track) => track.isrc)),
    loadTrackColumnMap(db, 'spotify_id', withoutAliases.map((track) => track.spotify_id)),
    loadTrackColumnMap(db, 'canonical_key', withoutAliases.map((track) => track.canonicalKey)),
  ]));
  assignKnownTrackIds(descriptors, { aliases, isrc, spotify, canonical });

  const unresolvedByCanonical = new Map();
  for (const descriptor of descriptors) {
    if (descriptor.trackId == null && descriptor.canonicalKey && !unresolvedByCanonical.has(descriptor.canonicalKey)) {
      unresolvedByCanonical.set(descriptor.canonicalKey, descriptor);
    }
  }
  const unresolved = [...unresolvedByCanonical.values()];
  if (unresolved.length) {
    await timedStage('insert_missing_tracks', context, () => batchRun(db, unresolved.map((track) => db.prepare(`INSERT OR IGNORE INTO sh_tracks(
        canonical_key,isrc,spotify_id,stationhead_track_id,title,artist,first_seen_at,last_seen_at
      ) VALUES(?,?,?,?,?,?,?,?)`).bind(
      track.canonicalKey,
      track.isrc,
      track.spotify_id,
      track.stationhead_track_id,
      track.title,
      track.artist,
      observedAt,
      observedAt,
    ))));

    const [createdCanonical, createdIsrc, createdSpotify] = await timedStage(
      'reload_inserted_tracks',
      context,
      () => Promise.all([
        loadTrackColumnMap(db, 'canonical_key', unresolved.map((track) => track.canonicalKey)),
        loadTrackColumnMap(db, 'isrc', unresolved.map((track) => track.isrc)),
        loadTrackColumnMap(db, 'spotify_id', unresolved.map((track) => track.spotify_id)),
      ]),
    );
    assignKnownTrackIds(descriptors, {
      aliases,
      isrc: new Map([...isrc, ...createdIsrc]),
      spotify: new Map([...spotify, ...createdSpotify]),
      canonical: new Map([...canonical, ...createdCanonical]),
    });
  }

  const representativeById = new Map();
  for (const descriptor of descriptors) {
    if (Number.isFinite(descriptor.trackId) && !representativeById.has(descriptor.trackId)) {
      representativeById.set(descriptor.trackId, descriptor);
    }
  }
  const updates = [...representativeById.values()].map((track) => (
    checkpointTrackStatement(db, track, observedAt)
  ));

  const aliasStatements = [];
  const seenAliases = new Set();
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
        WHERE excluded.last_seen_at-sh_track_aliases.last_seen_at>=?`)
        .bind(alias.type, alias.value, descriptor.trackId, observedAt, observedAt, TRACK_SEEN_CHECKPOINT_MS));
    }
  }
  await timedStage('update_tracks_and_aliases', context, () => batchRun(db, [...updates, ...aliasStatements]));
  return descriptors;
}

export function missingRevisionPositions(tracks, existingRows = []) {
  const existing = new Set((existingRows || []).map((row) => integer(row.position)).filter((value) => value != null));
  return (tracks || []).filter((track) => !existing.has(integer(track.position)));
}

