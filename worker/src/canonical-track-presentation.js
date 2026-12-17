// Direct equivalent of the sh_track_canonical_metadata view's track branch
// (facts-migrations/067). Filtering the UNION view by track_id/isrc does not
// push predicates into the dictionary branch, so D1 scans the whole
// dictionary (plus correlated NOT EXISTS probes) per lookup. Querying the
// track branch directly keeps reads O(requested keys) via PK/index joins.
// Column expressions must stay identical to the view definition.
export function canonicalTrackPresentationSql(whereClause) {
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
