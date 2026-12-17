import {
  SPOTIFY_DETAIL_ARTISTS,
  spotifyLatestDetailSql,
} from 'sh-shared/spotify-read-model.mjs';

export { spotifyLatestDetailSql };

const DEFAULT_ARTIST_KEYS = Object.freeze(SPOTIFY_DETAIL_ARTISTS.map((artist) => artist.key));
const ALLOWED_ARTIST_KEYS = new Set(DEFAULT_ARTIST_KEYS);

function rows(result) {
  return Array.isArray(result?.results) ? result.results : [];
}

function normalizedArtistKeys(values) {
  const source = Array.isArray(values) && values.length ? values : DEFAULT_ARTIST_KEYS;
  return [...new Set(source
    .map((value) => String(value || '').trim().toLowerCase())
    .filter((value) => ALLOWED_ARTIST_KEYS.has(value)))];
}

export function spotifyLatestSnapshotDatesSql(artistCount = DEFAULT_ARTIST_KEYS.length) {
  const count = Math.max(1, Math.trunc(Number(artistCount) || DEFAULT_ARTIST_KEYS.length));
  // The date-first primary key can stop at the newest matching row instead
  // of aggregating every historical summary for all configured artists.
  return `WITH requested(artist_key) AS (
      VALUES ${Array.from({ length: count }, () => '(?)').join(',')}
    )
    SELECT requested.artist_key,(
      SELECT daily.snapshot_date FROM sh_spotify_artist_daily AS daily
      WHERE daily.artist_key=requested.artist_key
      ORDER BY daily.snapshot_date DESC LIMIT 1
    ) AS snapshot_date
    FROM requested`;
}


async function all(db, sql, bindings = []) {
  const statement = db.prepare(sql);
  const prepared = bindings.length && typeof statement?.bind === 'function'
    ? statement.bind(...bindings)
    : statement;
  if (typeof prepared?.all !== 'function') return { results: [] };
  return prepared.all();
}

export async function loadSpotifyLatestDetailRows(db, artistKeys = DEFAULT_ARTIST_KEYS) {
  if (!db?.prepare) return [];
  const keys = normalizedArtistKeys(artistKeys);
  if (!keys.length) return [];

  const latestResult = await all(db, spotifyLatestSnapshotDatesSql(keys.length), keys);
  const latestByArtist = new Map(rows(latestResult)
    .map((row) => [
      String(row?.artist_key || '').trim().toLowerCase(),
      String(row?.snapshot_date || '').trim(),
    ])
    .filter(([artistKey, snapshotDate]) => (
      ALLOWED_ARTIST_KEYS.has(artistKey)
      && /^\d{4}-\d{2}-\d{2}$/.test(snapshotDate)
    )));

  const detailSql = spotifyLatestDetailSql();
  const detailResults = await Promise.all(keys.map(async (artistKey) => {
    const snapshotDate = latestByArtist.get(artistKey);
    if (!snapshotDate) return [];
    const result = await all(db, detailSql, [snapshotDate, artistKey]);
    return rows(result);
  }));
  return detailResults.flat();
}
