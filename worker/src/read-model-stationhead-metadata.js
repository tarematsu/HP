import { loadReadModelTrackMetadata } from './read-model-metadata-indexed.js';
import {
  sanitizeMetadataRow,
  trackArtistValue,
  trackNeedsHydration,
  trackTitleValue,
} from './track-metadata-quality.js';
import { text, integerOrNull as integer } from './shared-utils.js';

function positiveInteger(value) {
  const parsed = integer(value);
  return parsed != null && parsed > 0 ? parsed : null;
}

function normalizedIsrc(value) {
  return String(value || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function placeholders(count) {
  return Array.from({ length: count }, () => '?').join(',');
}

function missingSchema(error) {
  return /no such table|no such column/i.test(String(error?.message || error));
}

function mergeRow(current, rawRow) {
  const row = sanitizeMetadataRow(rawRow);
  if (!row) return current;
  if (!current) return { ...row };
  return {
    ...row,
    ...current,
    track_id: positiveInteger(current.track_id) ?? positiveInteger(row.track_id),
    position: integer(current.position) ?? integer(row.position),
    queue_track_id: integer(current.queue_track_id) ?? integer(row.queue_track_id),
    stationhead_track_id: integer(current.stationhead_track_id)
      ?? integer(row.stationhead_track_id),
    spotify_id: text(current.spotify_id) || text(row.spotify_id),
    isrc: normalizedIsrc(current.isrc) || normalizedIsrc(row.isrc) || null,
    title: trackTitleValue(current.title) || trackTitleValue(row.title),
    artist: trackArtistValue(current.artist) || trackArtistValue(row.artist),
    album_name: text(current.album_name) || text(row.album_name),
    thumbnail_url: text(current.thumbnail_url) || text(row.thumbnail_url),
    fetched_at: Math.max(Number(current.fetched_at || 0), Number(row.fetched_at || 0)) || null,
  };
}

async function stationheadRows(db, stationheadTrackIds, includeTrackId = true) {
  if (!db?.prepare || !stationheadTrackIds.length) return [];
  try {
    const statement = db.prepare(`SELECT ${includeTrackId ? 'id' : 'NULL'} AS track_id,
        stationhead_track_id,spotify_id,isrc,
        NULL AS title,NULL AS artist,NULL AS album_name,NULL AS thumbnail_url,
        last_seen_at AS fetched_at
      FROM sh_tracks
      WHERE stationhead_track_id IN (${placeholders(stationheadTrackIds.length)})
      ORDER BY last_seen_at DESC`).bind(...stationheadTrackIds);
    if (typeof statement?.all !== 'function') return [];
    const result = await statement.all();
    return result?.results || [];
  } catch (error) {
    if (missingSchema(error)) return [];
    throw error;
  }
}

// `source` selects the physical schema, independently of includeTrackId:
// MINUTE_DB stores queue revisions (sh_queue_items there is a VIEW that ranks
// every complete revision before the current-queue filter can apply), while
// BUDDIES_DB stores sh_queue_items as a plain table.
async function latestQueueIdentityRows(db, positions, { source, includeTrackId = true } = {}) {
  if (!db?.prepare || !positions.length) return [];
  if (source !== 'minute' && source !== 'buddies') {
    throw new TypeError(`latestQueueIdentityRows: unknown source ${String(source)}`);
  }
  const latestQueue = `latest_queue AS (
        SELECT station_id,start_time
        FROM sh_queue_current
        WHERE station_id IS NOT NULL AND start_time IS NOT NULL
        ORDER BY observed_at DESC
        LIMIT 1
      )`;
  // Direct form of the MINUTE sh_queue_items VIEW (migration 066), bounded to
  // the current station/start_time before ranking: same partition/order, rn=1
  // is the latest complete revision per channel, observed_at=effective_at and
  // the item columns map 1:1.
  const sql = source === 'minute'
    ? `WITH ${latestQueue},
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
      SELECT ${includeTrackId ? 'i.track_id' : 'NULL'} AS track_id,
        i.position,i.queue_track_id,i.stationhead_track_id,i.spotify_id,i.isrc,
        NULL AS title,NULL AS artist,NULL AS album_name,NULL AS thumbnail_url,
        r.effective_at AS fetched_at
      FROM ranked r
      JOIN sh_queue_revision_items i ON i.revision_id=r.id
      WHERE r.rn=1 AND i.position IN (${placeholders(positions.length)})
      ORDER BY r.effective_at DESC`
    : `WITH ${latestQueue}
      SELECT ${includeTrackId ? 'q.track_id' : 'NULL'} AS track_id,
        q.position,q.queue_track_id,q.stationhead_track_id,q.spotify_id,q.isrc,
        NULL AS title,NULL AS artist,NULL AS album_name,NULL AS thumbnail_url,
        q.observed_at AS fetched_at
      FROM latest_queue l
      JOIN sh_queue_items q
        ON q.station_id=l.station_id AND q.start_time=l.start_time
      WHERE q.position IN (${placeholders(positions.length)})
      ORDER BY q.observed_at DESC`;
  try {
    const statement = db.prepare(sql).bind(...positions);
    if (typeof statement?.all !== 'function') return [];
    const result = await statement.all();
    return result?.results || [];
  } catch (error) {
    if (missingSchema(error)) return [];
    throw error;
  }
}

function collectKeys(tracks, limit) {
  const trackIds = new Set();
  const spotifyIds = new Set();
  const isrcs = new Set();
  const stationheadTrackIds = new Set();
  const positions = new Set();
  for (let index = 0; index < (tracks || []).length; index += 1) {
    const track = tracks[index];
    if (!track || !trackNeedsHydration(track)) continue;
    const trackId = positiveInteger(track.track_id);
    const spotifyId = text(track.spotify_id);
    const isrc = normalizedIsrc(track.isrc);
    const stationheadTrackId = positiveInteger(track.stationhead_track_id);

    if (trackIds.size < limit && trackId != null) trackIds.add(trackId);
    if (spotifyIds.size < limit && spotifyId) spotifyIds.add(spotifyId);
    if (isrcs.size < limit && isrc) isrcs.add(isrc);
    if (stationheadTrackIds.size < limit && stationheadTrackId != null) {
      stationheadTrackIds.add(stationheadTrackId);
    }
    if (trackId == null && !spotifyId && !isrc && stationheadTrackId == null && positions.size < limit) {
      positions.add(integer(track.position) ?? index);
    }
    if (trackIds.size === limit
        && spotifyIds.size === limit
        && isrcs.size === limit
        && stationheadTrackIds.size === limit
        && positions.size === limit) break;
  }
  return { trackIds, spotifyIds, isrcs, stationheadTrackIds, positions };
}

function mergeIdentityRows(rows) {
  const byStationhead = new Map();
  for (const rawRow of rows || []) {
    const id = positiveInteger(rawRow?.stationhead_track_id);
    if (id == null) continue;
    byStationhead.set(id, mergeRow(byStationhead.get(id), rawRow));
  }
  return [...byStationhead.values()];
}

function mergeQueueIdentityRows(rows) {
  const byPosition = new Map();
  for (const rawRow of rows || []) {
    const position = integer(rawRow?.position);
    if (position == null) continue;
    byPosition.set(position, mergeRow(byPosition.get(position), rawRow));
  }
  return [...byPosition.values()];
}

function enrichIdentityRows(identityRows, metadataRows) {
  const byTrackId = new Map();
  const bySpotify = new Map();
  const byIsrc = new Map();
  for (const row of metadataRows || []) {
    const trackId = positiveInteger(row?.track_id);
    const spotifyId = text(row?.spotify_id);
    const isrc = normalizedIsrc(row?.isrc);
    if (trackId != null) byTrackId.set(trackId, mergeRow(byTrackId.get(trackId), row));
    if (spotifyId) bySpotify.set(spotifyId, mergeRow(bySpotify.get(spotifyId), row));
    if (isrc) byIsrc.set(isrc, mergeRow(byIsrc.get(isrc), row));
  }
  return identityRows.map((row) => {
    const byTrackRow = byTrackId.get(positiveInteger(row?.track_id));
    const byIsrcRow = byIsrc.get(normalizedIsrc(row?.isrc));
    const bySpotifyRow = bySpotify.get(text(row?.spotify_id));
    let enriched = row;
    if (byTrackRow) enriched = mergeRow(enriched, byTrackRow);
    if (bySpotifyRow) enriched = mergeRow(enriched, bySpotifyRow);
    if (byIsrcRow) enriched = mergeRow(enriched, byIsrcRow);
    return enriched;
  });
}

export async function loadPlaybackReadModelTrackMetadata(env, tracks, limit = 80) {
  const boundedLimit = Math.max(1, Math.trunc(Number(limit) || 80));
  const keys = collectKeys(tracks, boundedLimit);
  if (!keys.trackIds.size && !keys.spotifyIds.size && !keys.isrcs.size
      && !keys.stationheadTrackIds.size && !keys.positions.size) return [];

  const positions = [...keys.positions];
  const localQueueRows = await latestQueueIdentityRows(
    env?.MINUTE_DB, positions, { source: 'minute', includeTrackId: true },
  );
  const sourceQueueRows = env?.BUDDIES_DB && env.BUDDIES_DB !== env.MINUTE_DB
    ? await latestQueueIdentityRows(
      env.BUDDIES_DB, positions, { source: 'buddies', includeTrackId: false },
    )
    : [];
  const queueIdentityRows = mergeQueueIdentityRows([...localQueueRows, ...sourceQueueRows]);
  for (const row of queueIdentityRows) {
    const trackId = positiveInteger(row.track_id);
    const stationheadTrackId = positiveInteger(row.stationhead_track_id);
    const spotifyId = text(row.spotify_id);
    const isrc = normalizedIsrc(row.isrc);
    if (trackId != null && keys.trackIds.size < boundedLimit) keys.trackIds.add(trackId);
    if (stationheadTrackId != null && keys.stationheadTrackIds.size < boundedLimit) {
      keys.stationheadTrackIds.add(stationheadTrackId);
    }
    if (spotifyId && keys.spotifyIds.size < boundedLimit) keys.spotifyIds.add(spotifyId);
    if (isrc && keys.isrcs.size < boundedLimit) keys.isrcs.add(isrc);
  }

  const stationheadIds = [...keys.stationheadTrackIds];
  const localIdentityRows = await stationheadRows(env?.MINUTE_DB, stationheadIds, true);
  const sourceIdentityRows = env?.BUDDIES_DB && env.BUDDIES_DB !== env.MINUTE_DB
    ? await stationheadRows(env.BUDDIES_DB, stationheadIds, false)
    : [];
  const stationheadIdentityRows = mergeIdentityRows([...localIdentityRows, ...sourceIdentityRows]);

  for (const row of stationheadIdentityRows) {
    const trackId = positiveInteger(row.track_id);
    const spotifyId = text(row.spotify_id);
    const isrc = normalizedIsrc(row.isrc);
    if (trackId != null && keys.trackIds.size < boundedLimit) keys.trackIds.add(trackId);
    if (spotifyId && keys.spotifyIds.size < boundedLimit) keys.spotifyIds.add(spotifyId);
    if (isrc && keys.isrcs.size < boundedLimit) keys.isrcs.add(isrc);
  }

  const metadataRows = (keys.trackIds.size || keys.spotifyIds.size || keys.isrcs.size)
    ? await loadReadModelTrackMetadata(
      env,
      [...keys.spotifyIds],
      [...keys.isrcs],
      [...keys.trackIds],
    )
    : [];
  const identityRows = [...queueIdentityRows, ...stationheadIdentityRows];
  const enrichedIdentityRows = enrichIdentityRows(identityRows, metadataRows);
  return [...enrichedIdentityRows, ...metadataRows];
}

export function attachPlaybackReadModelTrackMetadata(queue, rows = []) {
  if (!queue?.tracks?.length || !rows?.length) return queue;

  const byTrackId = new Map();
  const byPosition = new Map();
  const byQueueTrack = new Map();
  const byStationhead = new Map();
  const bySpotify = new Map();
  const byIsrc = new Map();
  for (const rawRow of rows) {
    const row = sanitizeMetadataRow(rawRow);
    const trackId = positiveInteger(row?.track_id);
    const position = integer(row?.position);
    const queueTrackId = integer(row?.queue_track_id);
    const stationheadTrackId = positiveInteger(row?.stationhead_track_id);
    const spotifyId = text(row?.spotify_id);
    const isrc = normalizedIsrc(row?.isrc);
    if (trackId != null) byTrackId.set(trackId, mergeRow(byTrackId.get(trackId), row));
    if (position != null) byPosition.set(position, mergeRow(byPosition.get(position), row));
    if (queueTrackId != null) byQueueTrack.set(queueTrackId, mergeRow(byQueueTrack.get(queueTrackId), row));
    if (stationheadTrackId != null) {
      byStationhead.set(stationheadTrackId, mergeRow(byStationhead.get(stationheadTrackId), row));
    }
    if (spotifyId) bySpotify.set(spotifyId, mergeRow(bySpotify.get(spotifyId), row));
    if (isrc) byIsrc.set(isrc, mergeRow(byIsrc.get(isrc), row));
  }

  let changed = false;
  const tracks = queue.tracks.map((track, index) => {
    if (!track || typeof track !== 'object') return track;
    const trackId = positiveInteger(track.track_id);
    const position = integer(track.position) ?? index;
    const queueTrackId = integer(track.queue_track_id);
    const stationheadTrackId = positiveInteger(track.stationhead_track_id);
    const spotifyId = text(track.spotify_id);
    const isrc = normalizedIsrc(track.isrc);

    let metadata = mergeRow(null, trackId == null ? null : byTrackId.get(trackId));
    metadata = mergeRow(metadata, byPosition.get(position));
    const lookupQueueTrackId = queueTrackId ?? integer(metadata?.queue_track_id);
    if (lookupQueueTrackId != null) metadata = mergeRow(metadata, byQueueTrack.get(lookupQueueTrackId));
    const lookupStationheadTrackId = stationheadTrackId ?? positiveInteger(metadata?.stationhead_track_id);
    if (lookupStationheadTrackId != null) {
      metadata = mergeRow(metadata, byStationhead.get(lookupStationheadTrackId));
    }
    const lookupIsrc = isrc || normalizedIsrc(metadata?.isrc);
    if (lookupIsrc) metadata = mergeRow(metadata, byIsrc.get(lookupIsrc));
    const lookupSpotifyId = spotifyId || text(metadata?.spotify_id);
    if (lookupSpotifyId) metadata = mergeRow(metadata, bySpotify.get(lookupSpotifyId));
    if (!metadata) return track;

    const title = trackTitleValue(track.title) || trackTitleValue(metadata.title);
    const artist = trackArtistValue(track.artist) || trackArtistValue(metadata.artist);
    const albumName = text(track.album_name) || text(metadata.album_name);
    const thumbnailUrl = text(track.thumbnail_url) || text(metadata.thumbnail_url);
    const resolvedTrackId = trackId ?? positiveInteger(metadata.track_id);
    const resolvedQueueTrackId = queueTrackId ?? integer(metadata.queue_track_id);
    const resolvedStationheadTrackId = stationheadTrackId ?? positiveInteger(metadata.stationhead_track_id);
    const resolvedSpotifyId = spotifyId || text(metadata.spotify_id);
    const resolvedIsrc = isrc || normalizedIsrc(metadata.isrc) || null;
    const identityChanged = (resolvedTrackId != null && resolvedTrackId !== trackId)
      || (resolvedQueueTrackId != null && resolvedQueueTrackId !== queueTrackId)
      || (resolvedStationheadTrackId != null && resolvedStationheadTrackId !== stationheadTrackId)
      || (resolvedSpotifyId != null && resolvedSpotifyId !== spotifyId)
      || (resolvedIsrc != null && resolvedIsrc !== isrc);

    if (title === track.title
        && artist === track.artist
        && albumName === track.album_name
        && thumbnailUrl === track.thumbnail_url
        && !identityChanged) return track;

    changed = true;
    const result = {
      ...track,
      title,
      artist,
      album_name: albumName,
      thumbnail_url: thumbnailUrl,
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
