-- Exact duplicates of UNIQUE/PK indexes; they only amplify writes.
DROP INDEX IF EXISTS idx_sh_host_queue_items_session;
DROP INDEX IF EXISTS idx_regional_music_artist_profiles_service_id;
DROP INDEX IF EXISTS idx_sh_sakurazaka_track_metadata_session;
