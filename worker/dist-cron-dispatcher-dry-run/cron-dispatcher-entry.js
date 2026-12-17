var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/internal-scheduled-dispatch.js
var INTERNAL_SCHEDULED_PATH = "/__internal/scheduled";
var JSON_HEADERS = Object.freeze({ "content-type": "application/json" });
function normalizedScheduledTime(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : Date.now();
}
__name(normalizedScheduledTime, "normalizedScheduledTime");
async function dispatchScheduledService(service, cron, scheduledTime) {
  if (!service?.fetch) throw new Error("scheduled service binding is missing");
  const response = await service.fetch(`https://scheduler.internal${INTERNAL_SCHEDULED_PATH}`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({
      cron,
      scheduled_time: normalizedScheduledTime(scheduledTime)
    })
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`scheduled service failed (${response.status}): ${detail.slice(0, 500)}`);
  }
  return response.json().catch(() => ({ ok: true }));
}
__name(dispatchScheduledService, "dispatchScheduledService");

// src/scheduled-crons.js
var CRON_DISPATCHER_CRON = "* * * * *";
var NOGIZAKA_CRON = "* * * * *";
var OHISAMA_CRON = "*/5 * * * *";
var SPOTIFY_PLAYCOUNT_CRON = "0 * * * *";
var SPOTIFY_EDITORIAL_PLAYLISTS_CRON = "20 22 * * *";
var AMAZON_MUSIC_CRON = "0,10,15,20,30,40,50 * * * *";
var MUSIC_PLAYLIST_REFRESH_CRON = "0 5,17 * * *";
var YOUTUBE_MUSIC_DAILY_CRON = "0 15 * * *";
var KKBOX_WEEKLY_CRON = "0 15 * * 5";
var QQ_WEEKLY_CRON = "0 9 * * 4";
var KUGOU_WEEKDAY_CRON = "30 2 * * 1-5";
var KUGOU_ACG_WEEKLY_CRON = "40 2 * * 3";
var QQ_TOPLIST_POLL_CRON = "30 9-21 * * 4";
var HISTORY_READ_MODEL_RECOVERY_CRON = "*/5 * * * *";
var STATIONHEAD_FOLLOWERS_CRON = "0 15 * * *";
var STATIONHEAD_LEADERBOARD_CRON = "17 12 * * 1";
var DAILY_SUMMARY_PUBLICATION_CRON = "6 0 * * *";

// src/spotify-playcount-timing.js
var SPOTIFY_FAST_RETRY_END_HOUR_JST = 5;
function spotifyJstHour(timestamp = Date.now()) {
  const date = new Date(timestamp);
  return (date.getUTCHours() + 9) % 24;
}
__name(spotifyJstHour, "spotifyJstHour");
function spotifyUtcMinute(timestamp = Date.now()) {
  return new Date(timestamp).getUTCMinutes();
}
__name(spotifyUtcMinute, "spotifyUtcMinute");
function isSpotifyFastRetryWindow(timestamp = Date.now()) {
  return spotifyJstHour(timestamp) < SPOTIFY_FAST_RETRY_END_HOUR_JST;
}
__name(isSpotifyFastRetryWindow, "isSpotifyFastRetryWindow");
function shouldDispatchSpotifyPlaycount(timestamp = Date.now()) {
  const minute = spotifyUtcMinute(timestamp);
  return minute === 0 || isSpotifyFastRetryWindow(timestamp) && minute % 10 === 0;
}
__name(shouldDispatchSpotifyPlaycount, "shouldDispatchSpotifyPlaycount");

// src/cron-dispatcher-entry.js
function scheduledTimestamp(controller) {
  const value = Number(controller?.scheduledTime);
  return Number.isFinite(value) && value >= 0 ? value : Date.now();
}
__name(scheduledTimestamp, "scheduledTimestamp");
function utcParts(timestamp) {
  const date = new Date(timestamp);
  return { day: date.getUTCDay(), hour: date.getUTCHours(), minute: date.getUTCMinutes() };
}
__name(utcParts, "utcParts");
function amazonMusicDue(timestamp) {
  const { hour, minute } = utcParts(timestamp);
  if (hour === 20 && minute === 0) return true;
  if (hour === 21 && minute === 0) return true;
  return hour >= 20 && hour <= 23 && [10, 20, 30, 40, 50].includes(minute);
}
__name(amazonMusicDue, "amazonMusicDue");
async function dispatchHomePanel(env) {
  const scheduler = env?.HOMEPANEL_SCHEDULER_COORDINATOR;
  if (!scheduler?.getByName) throw new Error("HomePanel Durable Object binding unavailable: global");
  const schedulerResponse = await scheduler.getByName("global").fetch("https://scheduler.internal/wake", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ names: ["radar"] })
  });
  if (!schedulerResponse.ok) throw new Error(`HomePanel global dispatch failed (${schedulerResponse.status})`);
  try {
    await schedulerResponse.body?.cancel();
  } catch {
  }
  await Promise.all([
    [env?.HOMEPANEL_VIDEO_FEED_COORDINATOR, "video-liveness", "https://homepanel.internal/video-liveness-run"],
    [env?.HOMEPANEL_VIDEO_FEED_COORDINATOR, "tver-feed-refresh", "https://homepanel.internal/tver-feed-refresh-run"]
  ].map(async ([namespace, name, url]) => {
    if (!namespace?.getByName) throw new Error(`HomePanel Durable Object binding unavailable: ${name}`);
    const response = await namespace.getByName(name).fetch(url, { method: "POST" });
    if (!response.ok) throw new Error(`HomePanel ${name} dispatch failed (${response.status})`);
    try {
      await response.body?.cancel();
    } catch {
    }
  }));
}
__name(dispatchHomePanel, "dispatchHomePanel");
var due = {
  always: /* @__PURE__ */ __name(() => true, "always"),
  ohisama: /* @__PURE__ */ __name(({ minute }) => minute % 5 === 1 || minute % 5 === 2, "ohisama"),
  spotifyPlaycount: /* @__PURE__ */ __name((_parts, timestamp) => shouldDispatchSpotifyPlaycount(timestamp), "spotifyPlaycount"),
  spotifyEditorialPlaylists: /* @__PURE__ */ __name(({ hour, minute }) => hour === 22 && minute === 20, "spotifyEditorialPlaylists"),
  amazon: /* @__PURE__ */ __name((_parts, timestamp) => amazonMusicDue(timestamp), "amazon"),
  playlists: /* @__PURE__ */ __name(({ hour, minute }) => minute === 0 && [5, 17].includes(hour), "playlists"),
  daily15: /* @__PURE__ */ __name(({ hour, minute }) => hour === 15 && minute === 0, "daily15"),
  kkbox: /* @__PURE__ */ __name(({ day, hour, minute }) => day === 5 && hour === 15 && minute === 0, "kkbox"),
  qqWeekly: /* @__PURE__ */ __name(({ day, hour, minute }) => day === 4 && hour === 9 && minute === 0, "qqWeekly"),
  kugou: /* @__PURE__ */ __name(({ day, hour, minute }) => day >= 1 && day <= 5 && hour === 2 && minute === 30, "kugou"),
  kugouAcg: /* @__PURE__ */ __name(({ day, hour, minute }) => day === 3 && hour === 2 && minute === 40, "kugouAcg"),
  qqToplists: /* @__PURE__ */ __name(({ day, hour, minute }) => day === 4 && hour >= 9 && hour <= 21 && minute === 30, "qqToplists"),
  dailySummary: /* @__PURE__ */ __name(({ hour, minute }) => hour === 0 && minute === 6, "dailySummary"),
  leaderboard: /* @__PURE__ */ __name(({ day, hour, minute }) => day === 1 && hour === 12 && minute === 17, "leaderboard"),
  // Offset from Ohisama (+1/+2) so recovery does not stack on its slot.
  historyRecovery: /* @__PURE__ */ __name(({ minute }) => minute % 5 === 3, "historyRecovery")
};
var JOBS = Object.freeze([
  // Recovery only: the normal Stationhead leaderboard path reconciles revisions immediately after collection.
  ["pages-history-recovery", "SCHEDULED_COLLECTION_JOBS", HISTORY_READ_MODEL_RECOVERY_CRON, due.historyRecovery],
  // Lower-priority Stationhead work is serialized only in overlapping slots.
  // +2 minute is a retry probe only when the +1 slot deferred to Buddies.
  ["ohisama", "OHISAMA_SCHEDULED", OHISAMA_CRON, due.ohisama],
  ["nogizaka46smej", "NOGIZAKA_SCHEDULED", NOGIZAKA_CRON, due.always],
  ["spotify-playcount", "SPOTIFY_PLAYCOUNT_SCHEDULED", SPOTIFY_PLAYCOUNT_CRON, due.spotifyPlaycount],
  ["spotify-editorial-playlists", "SPOTIFY_PLAYCOUNT_SCHEDULED", SPOTIFY_EDITORIAL_PLAYLISTS_CRON, due.spotifyEditorialPlaylists],
  ["amazon-apple-music", "AMAZON_MUSIC_SCHEDULED", AMAZON_MUSIC_CRON, due.amazon],
  ["music-playlist-refresh", "AMAZON_MUSIC_SCHEDULED", MUSIC_PLAYLIST_REFRESH_CRON, due.playlists],
  ["youtube-music", "REGIONAL_MUSIC_SCHEDULED", YOUTUBE_MUSIC_DAILY_CRON, due.daily15],
  ["stationhead-followers", "SCHEDULED_COLLECTION_JOBS", STATIONHEAD_FOLLOWERS_CRON, due.daily15],
  ["kkbox", "REGIONAL_MUSIC_SCHEDULED", KKBOX_WEEKLY_CRON, due.kkbox],
  ["qq-music", "REGIONAL_MUSIC_SCHEDULED", QQ_WEEKLY_CRON, due.qqWeekly],
  ["kugou-music", "REGIONAL_MUSIC_SCHEDULED", KUGOU_WEEKDAY_CRON, due.kugou],
  ["kugou-acg", "REGIONAL_MUSIC_SCHEDULED", KUGOU_ACG_WEEKLY_CRON, due.kugouAcg],
  ["qq-toplists", "REGIONAL_MUSIC_SCHEDULED", QQ_TOPLIST_POLL_CRON, due.qqToplists],
  ["daily-summary-publication", "SCHEDULED_COLLECTION_JOBS", DAILY_SUMMARY_PUBLICATION_CRON, due.dailySummary],
  ["stationhead-leaderboard", "SCHEDULED_COLLECTION_JOBS", STATIONHEAD_LEADERBOARD_CRON, due.leaderboard]
]);
async function runCronDispatcher(controller, env) {
  const scheduledAt = scheduledTimestamp(controller);
  const parts = utcParts(scheduledAt);
  const jobs = JOBS.filter(([, , , isDue]) => isDue(parts, scheduledAt));
  const ohisamaDue = jobs.some(([name]) => name === "ohisama");
  let ohisamaTask = null;
  const tasks = jobs.map(([name, binding, cron]) => {
    const dispatch = /* @__PURE__ */ __name(() => dispatchScheduledService(env?.[binding], cron, scheduledAt), "dispatch");
    const task = name === "nogizaka46smej" && ohisamaDue ? ohisamaTask.catch(() => {
    }).then(dispatch) : dispatch();
    if (name === "ohisama") ohisamaTask = task;
    return [name, task];
  });
  if (parts.minute === 0) tasks.push(["homepanel", dispatchHomePanel(env)]);
  const settled = await Promise.allSettled(tasks.map(([, promise]) => promise));
  const failures = [];
  const results = {};
  settled.forEach((result, index) => {
    const name = tasks[index][0];
    if (result.status === "fulfilled") results[name] = result.value ?? true;
    else failures.push({ name, error: String(result.reason?.message || result.reason).slice(0, 800) });
  });
  if (failures.length) {
    console.error(JSON.stringify({ event: "cron_dispatch_failed", scheduled_at: scheduledAt, failures }));
    throw new AggregateError(failures.map(({ error }) => new Error(error)), "cron dispatcher target failure");
  }
  return { scheduled_at: scheduledAt, results };
}
__name(runCronDispatcher, "runCronDispatcher");
var cron_dispatcher_entry_default = {
  scheduled(controller, env, ctx) {
    if (controller?.cron && controller.cron !== CRON_DISPATCHER_CRON) return;
    const run = runCronDispatcher(controller, env);
    if (ctx?.waitUntil) ctx.waitUntil(run);
    else return run;
  }
};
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
  amazonMusicDue,
  cron_dispatcher_entry_default as default,
  runCronDispatcher
};
//# sourceMappingURL=cron-dispatcher-entry.js.map
