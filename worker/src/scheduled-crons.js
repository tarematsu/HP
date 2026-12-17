export const CRON_DISPATCHER_CRON = '* * * * *';
export const NOGIZAKA_CRON = '* * * * *';
export const OHISAMA_CRON = '*/5 * * * *';
export const SPOTIFY_PLAYCOUNT_CRON = '0 * * * *';
export const SPOTIFY_EDITORIAL_PLAYLISTS_CRON = '20 22 * * *';
export const AMAZON_MUSIC_CRON = '0,10,15,20,30,40,50 * * * *';
export const MUSIC_PLAYLIST_REFRESH_CRON = '0 5,17 * * *';
export const YOUTUBE_MUSIC_DAILY_CRON = '0 15 * * *';
export const REGIONAL_MUSIC_DAILY_CRON = '0 21 * * *';
// Weekly provider periods close on Thursday; collect Saturday 00:00 JST.
export const KKBOX_WEEKLY_CRON = '0 15 * * 5';
export const QQ_WEEKLY_CRON = '0 9 * * 4';
export const KUGOU_WEEKDAY_CRON = '30 2 * * 1-5';
export const KUGOU_ACG_WEEKLY_CRON = '40 2 * * 3';
export const QQ_TOPLIST_POLL_CRON = '30 9-21 * * 4';
export const HISTORY_READ_MODEL_RECOVERY_CRON = '*/5 * * * *';
export const STATIONHEAD_FOLLOWERS_CRON = '0 15 * * *';
export const STATIONHEAD_LEADERBOARD_CRON = '17 12 * * 1';

// Publish after the final UTC-day minute has settled, but before the 00:17 UTC
// production visual audit starts checking the completed day.
export const DAILY_SUMMARY_PUBLICATION_CRON = '6 0 * * *';
