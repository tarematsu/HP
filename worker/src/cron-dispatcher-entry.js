import { dispatchScheduledService } from './internal-scheduled-dispatch.js';
import {
  AMAZON_MUSIC_CRON,
  DAILY_SUMMARY_PUBLICATION_CRON,
  CRON_DISPATCHER_CRON,
  HISTORY_READ_MODEL_RECOVERY_CRON,
  KKBOX_WEEKLY_CRON,
  KUGOU_ACG_WEEKLY_CRON,
  KUGOU_WEEKDAY_CRON,
  MUSIC_PLAYLIST_REFRESH_CRON,
  NOGIZAKA_CRON,
  OHISAMA_CRON,
  QQ_TOPLIST_POLL_CRON,
  QQ_WEEKLY_CRON,
  SPOTIFY_EDITORIAL_PLAYLISTS_CRON,
  SPOTIFY_PLAYCOUNT_CRON,
  STATIONHEAD_FOLLOWERS_CRON,
  STATIONHEAD_LEADERBOARD_CRON,
  YOUTUBE_MUSIC_DAILY_CRON,
} from './scheduled-crons.js';
import { shouldDispatchSpotifyPlaycount } from './spotify-playcount-timing.js';

export {
  AMAZON_MUSIC_CRON,
  CRON_DISPATCHER_CRON,
  HISTORY_READ_MODEL_RECOVERY_CRON,
  KKBOX_WEEKLY_CRON,
  KUGOU_ACG_WEEKLY_CRON,
  KUGOU_WEEKDAY_CRON,
  MUSIC_PLAYLIST_REFRESH_CRON,
  NOGIZAKA_CRON,
  OHISAMA_CRON,
  QQ_TOPLIST_POLL_CRON,
  QQ_WEEKLY_CRON,
  SPOTIFY_EDITORIAL_PLAYLISTS_CRON,
  SPOTIFY_PLAYCOUNT_CRON,
  STATIONHEAD_FOLLOWERS_CRON,
  STATIONHEAD_LEADERBOARD_CRON,
  YOUTUBE_MUSIC_DAILY_CRON,
};

function scheduledTimestamp(controller) {
  const value = Number(controller?.scheduledTime);
  return Number.isFinite(value) && value >= 0 ? value : Date.now();
}

function utcParts(timestamp) {
  const date = new Date(timestamp);
  return { day: date.getUTCDay(), hour: date.getUTCHours(), minute: date.getUTCMinutes() };
}

export function amazonMusicDue(timestamp) {
  const { hour, minute } = utcParts(timestamp);
  if (hour === 20 && minute === 0) return true;
  if (hour === 21 && minute === 0) return true;
  // Daily-50k continues run all day (see amazonMusicDueTasks) so a dead
  // queue chain resumes within 10 minutes at any hour.
  return [10, 20, 30, 40, 50].includes(minute);
}

async function dispatchHomePanel(env) {
  const scheduler = env?.HOMEPANEL_SCHEDULER_COORDINATOR;
  if (!scheduler?.getByName) throw new Error('HomePanel Durable Object binding unavailable: global');
  const schedulerResponse = await scheduler.getByName('global').fetch('https://scheduler.internal/wake', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ names: ['radar'] }),
  });
  if (!schedulerResponse.ok) throw new Error(`HomePanel global dispatch failed (${schedulerResponse.status})`);
  try { await schedulerResponse.body?.cancel(); } catch {}
  await Promise.all([
    [env?.HOMEPANEL_VIDEO_FEED_COORDINATOR, 'video-liveness', 'https://homepanel.internal/video-liveness-run'],
    [env?.HOMEPANEL_VIDEO_FEED_COORDINATOR, 'tver-feed-refresh', 'https://homepanel.internal/tver-feed-refresh-run'],
  ].map(async ([namespace, name, url]) => {
    if (!namespace?.getByName) throw new Error(`HomePanel Durable Object binding unavailable: ${name}`);
    const response = await namespace.getByName(name).fetch(url, { method: 'POST' });
    if (!response.ok) throw new Error(`HomePanel ${name} dispatch failed (${response.status})`);
    try { await response.body?.cancel(); } catch {}
  }));
}

const due = {
  always: () => true,
  ohisama: ({ minute }) => minute % 5 === 1 || minute % 5 === 2,
  spotifyPlaycount: (_parts, timestamp) => shouldDispatchSpotifyPlaycount(timestamp),
  spotifyEditorialPlaylists: ({ hour, minute }) => hour === 22 && minute === 20,
  amazon: (_parts, timestamp) => amazonMusicDue(timestamp),
  playlists: ({ hour, minute }) => minute === 0 && [5, 17].includes(hour),
  daily15: ({ hour, minute }) => hour === 15 && minute === 0,
  kkbox: ({ day, hour, minute }) => day === 5 && hour === 15 && minute === 0,
  qqWeekly: ({ day, hour, minute }) => day === 4 && hour === 9 && minute === 0,
  kugou: ({ day, hour, minute }) => day >= 1 && day <= 5 && hour === 2 && minute === 30,
  kugouAcg: ({ day, hour, minute }) => day === 3 && hour === 2 && minute === 40,
  qqToplists: ({ day, hour, minute }) => day === 4 && hour >= 9 && hour <= 21 && minute === 30,
  dailySummary: ({ hour, minute }) => hour === 0 && minute === 6,
  leaderboard: ({ day, hour, minute }) => day === 1 && hour === 12 && minute === 17,
  // Offset from Ohisama (+1/+2) so recovery does not stack on its slot.
  historyRecovery: ({ minute }) => minute % 5 === 3,
};

const JOBS = Object.freeze([
  // Recovery only: the normal Stationhead leaderboard path reconciles revisions immediately after collection.
  ['pages-history-recovery', 'SCHEDULED_COLLECTION_JOBS', HISTORY_READ_MODEL_RECOVERY_CRON, due.historyRecovery],
  // Lower-priority Stationhead work is serialized only in overlapping slots.
  // +2 minute is a retry probe only when the +1 slot deferred to Buddies.
  ['ohisama', 'OHISAMA_SCHEDULED', OHISAMA_CRON, due.ohisama],
  ['nogizaka46smej', 'NOGIZAKA_SCHEDULED', NOGIZAKA_CRON, due.always],
  ['spotify-playcount', 'SPOTIFY_PLAYCOUNT_SCHEDULED', SPOTIFY_PLAYCOUNT_CRON, due.spotifyPlaycount],
  ['spotify-editorial-playlists', 'SPOTIFY_PLAYCOUNT_SCHEDULED', SPOTIFY_EDITORIAL_PLAYLISTS_CRON, due.spotifyEditorialPlaylists],
  ['amazon-apple-music', 'AMAZON_MUSIC_SCHEDULED', AMAZON_MUSIC_CRON, due.amazon],
  ['music-playlist-refresh', 'AMAZON_MUSIC_SCHEDULED', MUSIC_PLAYLIST_REFRESH_CRON, due.playlists],
  ['youtube-music', 'REGIONAL_MUSIC_SCHEDULED', YOUTUBE_MUSIC_DAILY_CRON, due.daily15],
  ['stationhead-followers', 'SCHEDULED_COLLECTION_JOBS', STATIONHEAD_FOLLOWERS_CRON, due.daily15],
  ['kkbox', 'REGIONAL_MUSIC_SCHEDULED', KKBOX_WEEKLY_CRON, due.kkbox],
  ['qq-music', 'REGIONAL_MUSIC_SCHEDULED', QQ_WEEKLY_CRON, due.qqWeekly],
  ['kugou-music', 'REGIONAL_MUSIC_SCHEDULED', KUGOU_WEEKDAY_CRON, due.kugou],
  ['kugou-acg', 'REGIONAL_MUSIC_SCHEDULED', KUGOU_ACG_WEEKLY_CRON, due.kugouAcg],
  ['qq-toplists', 'REGIONAL_MUSIC_SCHEDULED', QQ_TOPLIST_POLL_CRON, due.qqToplists],
  ['daily-summary-publication', 'SCHEDULED_COLLECTION_JOBS', DAILY_SUMMARY_PUBLICATION_CRON, due.dailySummary],
  ['stationhead-leaderboard', 'SCHEDULED_COLLECTION_JOBS', STATIONHEAD_LEADERBOARD_CRON, due.leaderboard],
]);

export async function runCronDispatcher(controller, env) {
  const scheduledAt = scheduledTimestamp(controller);
  const parts = utcParts(scheduledAt);
  const jobs = JOBS.filter(([, , , isDue]) => isDue(parts, scheduledAt));
  const ohisamaDue = jobs.some(([name]) => name === 'ohisama');
  let ohisamaTask = null;
  const tasks = jobs.map(([name, binding, cron]) => {
    const dispatch = () => dispatchScheduledService(env?.[binding], cron, scheduledAt);
    // Buddies is already prioritized by its Durable Object. When both lower
    // sources are due, Nogizaka must not start ahead of Ohisama. Never block
    // its dispatch if Ohisama fails: all failures are reported independently.
    const task = name === 'nogizaka46smej' && ohisamaDue
      ? ohisamaTask.catch(() => {}).then(dispatch)
      : dispatch();
    if (name === 'ohisama') ohisamaTask = task;
    return [name, task];
  });
  if (parts.minute === 0) tasks.push(['homepanel', dispatchHomePanel(env)]);
  const settled = await Promise.allSettled(tasks.map(([, promise]) => promise));
  const failures = [];
  const results = {};
  settled.forEach((result, index) => {
    const name = tasks[index][0];
    if (result.status === 'fulfilled') results[name] = result.value ?? true;
    else failures.push({ name, error: String(result.reason?.message || result.reason).slice(0, 800) });
  });
  if (failures.length) {
    console.error(JSON.stringify({ event: 'cron_dispatch_failed', scheduled_at: scheduledAt, failures }));
    throw new AggregateError(failures.map(({ error }) => new Error(error)), 'cron dispatcher target failure');
  }
  return { scheduled_at: scheduledAt, results };
}

export default {
  scheduled(controller, env, ctx) {
    if (controller?.cron && controller.cron !== CRON_DISPATCHER_CRON) return;
    const run = runCronDispatcher(controller, env);
    if (ctx?.waitUntil) ctx.waitUntil(run);
    else return run;
  },
};
