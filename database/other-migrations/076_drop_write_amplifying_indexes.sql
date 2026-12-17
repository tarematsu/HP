-- idx_sh_spotify_album_runs_status: every query seeks the PK
-- (snapshot_date, album_id) or its snapshot_date prefix; the status index
-- only amplifies the per-album progress upserts/deletes.
DROP INDEX IF EXISTS idx_sh_spotify_album_runs_status;
