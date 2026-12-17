-- sh_track_plays readers seek period_key only; track_id/track_key indexes
-- amplify every playback-event insert.
DROP INDEX IF EXISTS idx_sh_track_plays_track_id;
DROP INDEX IF EXISTS idx_sh_track_plays_track_key;
