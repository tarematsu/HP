export function spotifyArtistDailyRefreshStatements(db, snapshotDate, updatedAt = Date.now()) {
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
        )`)
      .bind(snapshotDate, snapshotDate),
    // MATERIALIZED: daily_base feeds totals, both rankings and both
    // release-candidate branches; without it SQLite inlines the daily
    // scan + target seeks once per reference (five times). The CROSS
    // JOINs below pin the join order so materialization does not flip
    // the alias/canonical-release branches into full scans.
    db.prepare(`WITH daily_base AS MATERIALIZED (
        SELECT
          d.snapshot_date,
          target.artist_key,
          d.track_id,
          d.playcount,
          d.delta,
          d.collected_at,
          d.is_carried_forward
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
        CROSS JOIN sh_spotify_track_aliases alias ON alias.canonical_track_id=base.track_id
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
          COUNT(*) AS track_count,
          SUM(CASE WHEN COALESCE(is_carried_forward,0)=0 THEN 1 ELSE 0 END)
            AS actual_track_count,
          MAX(CASE WHEN COALESCE(is_carried_forward,0)=0 THEN collected_at END)
            AS actual_collected_at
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
        CROSS JOIN canonical_release release ON release.canonical_track_id=base.track_id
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
        top10_delta,top10_year_delta,actual_track_count,actual_collected_at
      )
      SELECT
        totals.snapshot_date,
        totals.artist_key,
        totals.total_delta,
        totals.track_count,
        ?,
        top10_all.top10_delta,
        top10_year.top10_year_delta,
        totals.actual_track_count,
        totals.actual_collected_at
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
        actual_track_count=excluded.actual_track_count,
        actual_collected_at=excluded.actual_collected_at,
        updated_at=excluded.updated_at
      WHERE sh_spotify_artist_daily.total_delta IS NOT excluded.total_delta
        OR sh_spotify_artist_daily.track_count IS NOT excluded.track_count
        OR sh_spotify_artist_daily.top10_delta IS NOT excluded.top10_delta
        OR sh_spotify_artist_daily.top10_year_delta IS NOT excluded.top10_year_delta
        OR sh_spotify_artist_daily.actual_track_count IS NOT excluded.actual_track_count
        OR sh_spotify_artist_daily.actual_collected_at IS NOT excluded.actual_collected_at`)
      .bind(snapshotDate, updatedAt),
  ];
}

// In-memory equivalent of the refresh statements above for the finalize
// path, where the adjusted daily rows are already known. Re-reading the
// just-written daily rows joined with track targets, tracks, releases and
// aliases (recomputed for totals, both rankings and release candidates)
// costs far more D1 rows than the two narrow metadata fetches the caller
// still needs (track artists and canonical release dates). The caller must
// guarantee the adjusted rows are the complete daily set for the date;
// otherwise it falls back to spotifyArtistDailyRefreshStatements.
function compareRankedRows(left, right) {
  if ((left.delta == null) !== (right.delta == null)) return left.delta == null ? 1 : -1;
  if (left.delta !== right.delta) return right.delta - left.delta;
  if (left.playcount !== right.playcount) return right.playcount - left.playcount;
  return left.track_id < right.track_id ? -1 : left.track_id > right.track_id ? 1 : 0;
}

export function spotifyArtistDailyRanking(adjustedRows, artistKeysByTrack) {
  const ranked = new Map();
  for (const row of adjustedRows || []) {
    for (const artistKey of artistKeysByTrack?.get(row.track_id) || []) {
      if (!ranked.has(artistKey)) ranked.set(artistKey, []);
      ranked.get(artistKey).push(row);
    }
  }
  for (const rows of ranked.values()) rows.sort(compareRankedRows);
  return ranked;
}

function top10Delta(rows) {
  let sum = null;
  for (const row of rows.slice(0, 10)) {
    if (row.delta != null) sum = (sum ?? 0) + row.delta;
  }
  return sum;
}

// Tracks whose canonical release date must still be fetched before the
// current-year top 10 is exact: per artist, walk the ranking until ten
// current-year tracks are confirmed (anything ranked below them cannot
// enter the year top 10) or the ranking is exhausted.
export function spotifyCanonicalReleasePendingTracks(
  rankedByArtist, canonicalReleaseDateByTrack, fetchedTrackIds, snapshotDate, chunkSize = 60,
) {
  const snapshotYear = String(snapshotDate).slice(0, 4);
  const pending = new Set();
  for (const rows of rankedByArtist.values()) {
    let confirmedYear = 0;
    let artistPending = 0;
    for (const row of rows) {
      if (confirmedYear >= 10) break;
      if (!fetchedTrackIds.has(row.track_id)) {
        if (artistPending >= chunkSize) break;
        pending.add(row.track_id);
        artistPending += 1;
        continue;
      }
      const releaseDate = canonicalReleaseDateByTrack.get(row.track_id);
      if (releaseDate != null && String(releaseDate).slice(0, 4) === snapshotYear) confirmedYear += 1;
    }
  }
  return [...pending];
}

export function computeSpotifyArtistDailyRows(
  adjustedRows, artistKeysByTrack, canonicalReleaseDateByTrack, snapshotDate,
) {
  const snapshotYear = String(snapshotDate).slice(0, 4);
  const ranked = spotifyArtistDailyRanking(adjustedRows, artistKeysByTrack);
  return [...ranked.entries()].map(([artistKey, rows]) => {
    let totalDelta = null;
    for (const row of rows) {
      if (row.delta != null) totalDelta = (totalDelta ?? 0) + row.delta;
    }
    const yearRows = rows.filter((row) => {
      const releaseDate = canonicalReleaseDateByTrack?.get(row.track_id);
      return releaseDate != null && String(releaseDate).slice(0, 4) === snapshotYear;
    });
    // Actual-collection evidence for the observability audit: carried-
    // forward rows must never count as a fresh source observation.
    let actualTrackCount = 0;
    let actualCollectedAt = null;
    for (const row of rows) {
      if (Number(row.is_carried_forward || 0) !== 0) continue;
      actualTrackCount += 1;
      const collectedAt = Number(row.collected_at);
      if (Number.isFinite(collectedAt)) {
        actualCollectedAt = actualCollectedAt == null
          ? collectedAt : Math.max(actualCollectedAt, collectedAt);
      }
    }
    return {
      artist_key: artistKey,
      total_delta: totalDelta,
      track_count: rows.length,
      top10_delta: top10Delta(rows),
      top10_year_delta: top10Delta(yearRows),
      actual_track_count: actualTrackCount,
      actual_collected_at: actualCollectedAt,
    };
  }).sort((left, right) => (left.artist_key < right.artist_key ? -1 : 1));
}

export function spotifyArtistDailyComputedStatements(db, snapshotDate, computedRows, updatedAt = Date.now()) {
  if (!Array.isArray(computedRows) || !computedRows.length) {
    throw new Error('Spotify computed artist daily has no rows');
  }
  const artistKeys = JSON.stringify(computedRows.map((row) => row.artist_key));
  const values = JSON.stringify(computedRows.map((row) => [
    row.artist_key, row.total_delta, row.track_count, row.top10_delta, row.top10_year_delta,
    row.actual_track_count ?? null, row.actual_collected_at ?? null,
  ]));
  return [
    db.prepare(`DELETE FROM sh_spotify_artist_daily
      WHERE snapshot_date=?
        AND artist_key NOT IN (SELECT value FROM json_each(?))`)
      .bind(snapshotDate, artistKeys),
    db.prepare(`INSERT INTO sh_spotify_artist_daily (
        snapshot_date,artist_key,total_delta,track_count,updated_at,
        top10_delta,top10_year_delta,actual_track_count,actual_collected_at
      )
      SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),
        json_extract(value,'$[2]'),?,json_extract(value,'$[3]'),json_extract(value,'$[4]'),
        json_extract(value,'$[5]'),json_extract(value,'$[6]')
      FROM json_each(?)
      WHERE 1
      ON CONFLICT(snapshot_date,artist_key) DO UPDATE SET
        total_delta=excluded.total_delta,
        track_count=excluded.track_count,
        top10_delta=excluded.top10_delta,
        top10_year_delta=excluded.top10_year_delta,
        actual_track_count=excluded.actual_track_count,
        actual_collected_at=excluded.actual_collected_at,
        updated_at=excluded.updated_at
      WHERE sh_spotify_artist_daily.total_delta IS NOT excluded.total_delta
        OR sh_spotify_artist_daily.track_count IS NOT excluded.track_count
        OR sh_spotify_artist_daily.top10_delta IS NOT excluded.top10_delta
        OR sh_spotify_artist_daily.top10_year_delta IS NOT excluded.top10_year_delta
        OR sh_spotify_artist_daily.actual_track_count IS NOT excluded.actual_track_count
        OR sh_spotify_artist_daily.actual_collected_at IS NOT excluded.actual_collected_at`)
      .bind(snapshotDate, updatedAt, values),
  ];
}
