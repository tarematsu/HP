import { canonicalTrackKey } from './canonical-track-rows.mjs';

function normalizedIsrc(value) {
  if (value == null || value === '') return null;
  const isrc = String(value).trim().toUpperCase();
  return isrc || null;
}

function normalizedSpotifyId(value) {
  if (value == null || value === '') return null;
  const spotifyId = String(value).trim();
  return spotifyId || null;
}

function likeIdentity(row) {
  return canonicalTrackKey(row);
}

// Keep the legacy query valid for older/minimal schemas that predate raw_json.
const TRACK_LIKE_REALTIME_SQL = `WITH prepared AS (
  SELECT
    id,strftime('%Y-%m-%d',observed_at/1000,'unixepoch') AS play_date,
    spotify_id,isrc,stationhead_track_id,queue_track_id,
    track_key,NULL AS title,NULL AS artist,like_count,observed_at,source
  FROM sh_track_like_observations
  WHERE observed_at>=? AND observed_at<?
    AND like_count IS NOT NULL
    AND track_key<>''
), ranked AS (
  SELECT prepared.*,
    ROW_NUMBER() OVER (
      PARTITION BY play_date,track_key
      ORDER BY observed_at DESC,id DESC
    ) AS row_rank
  FROM prepared
)
SELECT play_date,spotify_id,isrc,stationhead_track_id,queue_track_id,
  title,artist,like_count,observed_at,source
FROM ranked WHERE row_rank=1`;

// Buddies R2 playback observations carry display metadata inside raw_json.
const TRACK_LIKE_R2_REALTIME_SQL = `WITH prepared AS (
  SELECT
    id,strftime('%Y-%m-%d',observed_at/1000,'unixepoch') AS play_date,
    spotify_id,isrc,stationhead_track_id,queue_track_id,
    track_key,json_extract(raw_json,'$.title') AS title,
    json_extract(raw_json,'$.artist') AS artist,like_count,observed_at,source
  FROM sh_track_like_observations
  WHERE observed_at>=? AND observed_at<?
    AND like_count IS NOT NULL
    AND track_key<>''
), ranked AS (
  SELECT prepared.*,
    ROW_NUMBER() OVER (
      PARTITION BY play_date,track_key
      ORDER BY observed_at DESC,id DESC
    ) AS row_rank
  FROM prepared
)
SELECT play_date,spotify_id,isrc,stationhead_track_id,queue_track_id,
  title,artist,like_count,observed_at,source
FROM ranked WHERE row_rank=1`;

async function optionalRows(statement) {
  try {
    const result = await statement.all();
    return result.results || [];
  } catch (error) {
    if (/no such table|no such column/i.test(String(error?.message || ''))) return [];
    throw error;
  }
}

function compactTrackLikeSources(sources) {
  const compact = new Map();
  for (const rows of sources || []) {
    for (const row of rows || []) {
      const identity = likeIdentity(row);
      if (!identity || !row?.play_date) continue;
      const key = `${row.play_date}|${identity}`;
      const previous = compact.get(key);
      if (!previous || Number(row?.observed_at || 0) >= Number(previous?.observed_at || 0)) {
        compact.set(key, {
          ...row,
          isrc: normalizedIsrc(row.isrc),
          spotify_id: normalizedSpotifyId(row.spotify_id),
        });
      }
    }
  }
  return [...compact.values()].sort((left, right) =>
    Number(left?.observed_at || 0) - Number(right?.observed_at || 0));
}

export function trackLikeStatements(db, fromTs, toTs) {
  return [db.prepare(TRACK_LIKE_R2_REALTIME_SQL).bind(fromTs, toTs)];
}

export function compactTrackLikeBatchResults(results) {
  const [realtime] = results || [];
  return compactTrackLikeSources([realtime?.results || []]);
}

async function loadLegacyTrackLikeRows(db, fromTs, toTs) {
  return optionalRows(db.prepare(TRACK_LIKE_REALTIME_SQL).bind(fromTs, toTs));
}

async function loadTrackLikeRowsFallback(db, fromTs, toTs) {
  try {
    const result = await db.prepare(TRACK_LIKE_R2_REALTIME_SQL).bind(fromTs, toTs).all();
    return [result.results || []];
  } catch (error) {
    if (!/no such table|no such column/i.test(String(error?.message || ''))) throw error;
    return [await loadLegacyTrackLikeRows(db, fromTs, toTs)];
  }
}

export async function loadTrackLikeRows(db, fromTs, toTs) {
  let sources;
  if (typeof db.batch === 'function') {
    try {
      return compactTrackLikeBatchResults(await db.batch(trackLikeStatements(db, fromTs, toTs)));
    } catch (error) {
      if (!/no such table|no such column/i.test(String(error?.message || ''))) throw error;
      sources = [await loadLegacyTrackLikeRows(db, fromTs, toTs)];
    }
  } else {
    sources = await loadTrackLikeRowsFallback(db, fromTs, toTs);
  }
  return compactTrackLikeSources(sources);
}

function finiteLikeCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function attachCompactTrackLikes(trackRows, compactRows) {
  const likes = new Map();
  for (const row of compactRows || []) {
    const identity = likeIdentity(row);
    if (!identity || !row?.play_date) continue;
    const mapKey = `${row.play_date}|${identity}`;
    const previous = likes.get(mapKey);
    if (!previous || Number(row?.observed_at || 0) >= Number(previous?.observed_at || 0)) {
      likes.set(mapKey, row);
    }
  }

  return (trackRows || []).map((row) => {
    let likeCount = finiteLikeCount(row?.like_count);
    const identity = likeIdentity(row);
    if (identity && row?.play_date) {
      const match = likes.get(`${row.play_date}|${identity}`);
      const value = finiteLikeCount(match?.like_count);
      if (value != null) likeCount = value;
    }
    return { ...row, like_count: likeCount };
  });
}

