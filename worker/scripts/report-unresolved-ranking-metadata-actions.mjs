import { resolve } from 'node:path';
import { createWranglerD1Executor, d1RowsFromWranglerJsonOutput as rows } from './wrangler-command.mjs';

const workerRoot = resolve(import.meta.dirname, '..');
const wrangler = createWranglerD1Executor({ cwd: workerRoot });
const factsDatabase = process.env.FACTS_DATABASE_NAME || 'stationhead-minute';

function query(sql) { return rows(wrangler(factsDatabase, sql)); }

const unresolved = query(`SELECT
  current.track_identity,
  current.track_id,
  current.title,
  current.artist,
  current.isrc,
  current.spotify_id,
  current.latest_like_count,
  current.latest_observed_at,
  tracks.title AS track_title,
  tracks.artist AS track_artist,
  tracks.isrc AS track_isrc,
  tracks.spotify_id AS track_spotify_id,
  metadata.title AS metadata_title,
  metadata.artist AS metadata_artist,
  metadata.source AS metadata_source
FROM sh_track_ranking_current current
LEFT JOIN sh_tracks tracks ON tracks.id=current.track_id
LEFT JOIN sh_track_metadata metadata ON metadata.spotify_id=COALESCE(NULLIF(TRIM(current.spotify_id),''),NULLIF(TRIM(tracks.spotify_id),''))
WHERE current.latest_like_count>0 AND (
  current.title IS NULL OR TRIM(current.title)='' OR LOWER(TRIM(current.title)) IN ('曲名不明','曲名…','曲名...','unknown','unknown title','_','-','—')
  OR current.artist IS NULL OR TRIM(current.artist)='' OR LOWER(TRIM(current.artist)) IN ('アーティスト不明','unknown','unknown artist','_','-','—')
)
ORDER BY current.latest_like_count DESC,current.latest_observed_at DESC,current.track_identity
LIMIT 20`);

console.log(JSON.stringify({ ok: true, unresolved_count: unresolved.length, unresolved }, null, 2));
