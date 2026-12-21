import {
  continueAmazonDaily50kScan,
  startAmazonDaily50kScan,
} from './amazon-music-daily-50k.js';
import { canonicalizeAppleMusicPresentation } from './apple-music-canonical-presentation.js';
import { collectAppleMusicSnapshot } from './apple-music-collector.js';
import { collectAdditionalAppleMusicArtists } from './apple-music-sakamichi-collector.js';
import { appleMusicFetch } from './apple-music-fetch.js';
import { handleInternalScheduled } from './internal-scheduled-dispatch.js';
import {
  MUSIC_PLAYLIST_REFRESH_CRON,
  runMusicPlaylistQueue,
  startMusicPlaylistRefresh,
} from './music-playlist-refresh-queue.js';
import {
  amazonMusicServiceEnv,
  persistAmazonMusicModelToOther,
  persistAppleMusicModelToOther,
} from './music-service-other-store.js';
import { AMAZON_MUSIC_CRON } from './scheduled-crons.js';
import { enqueueAmazonMusicScan, consumeAmazonMusicScans } from './amazon-music-scan-queue.js';

export { AMAZON_MUSIC_CRON };

export const AMAZON_MUSIC_ALLOWED_CRONS = Object.freeze([
  AMAZON_MUSIC_CRON,
  MUSIC_PLAYLIST_REFRESH_CRON,
]);

function loggedRun(label, operation, { fatal = false } = {}) {
  return operation()
    .then((result) => {
      console.log(JSON.stringify({ event: `${label}-complete`, ...result }));
      return result;
    })
    .catch((error) => {
      console.error(`${label}-failed`, {
        error: String(error?.stack || error?.message || error).slice(0, 1200),
      });
      if (fatal) throw error;
      return null;
    });
}

async function collectAppleMusic(env, scheduledTime) {
  const result = await collectAppleMusicSnapshot(env, scheduledTime, appleMusicFetch);
  const presentation = await canonicalizeAppleMusicPresentation(env, scheduledTime, {
    force: Boolean(result?.changed || result?.migrated_track_ids),
  });
  if (presentation?.updated) result.canonical_presentation = presentation;

  const sakamichi = await collectAdditionalAppleMusicArtists(
    env,
    scheduledTime,
    appleMusicFetch,
    { primaryResult: result },
  );
  if (sakamichi) result.sakamichi_artists = sakamichi;

  if (
    result?.changed
    || result?.migrated_track_ids
    || presentation?.presentation_changed
    || sakamichi?.changed
  ) {
    result.other_db = await persistAppleMusicModelToOther(env, scheduledTime);
  }
  return result;
}

async function runAmazon50k(env, scheduledTime, { start = false, checkMode = 'full' } = {}) {
  const serviceEnv = amazonMusicServiceEnv(env);
  const result = start
    ? await startAmazonDaily50kScan(serviceEnv, scheduledTime)
    : await continueAmazonDaily50kScan(serviceEnv, scheduledTime, fetch, { checkMode });
  if (result?.complete) result.other_db = await persistAmazonMusicModelToOther(env, scheduledTime);
  return result;
}

export function amazonMusicDueTasks(scheduledTime) {
  const date = new Date(Number(scheduledTime) || Date.now());
  const hour = date.getUTCHours();
  const minute = date.getUTCMinutes();
  return {
    apple: hour === 21 && minute === 0,
    daily50kStart: hour === 20 && minute === 0,
    // Continue all day, not just 05:00-08:00 JST: if the queue chain
    // dies (CPU cap, DLQ) after the morning window, the scan otherwise
    // stays stranded until the next day's start replaces it. A continue
    // with no active scan is a cheap skipped R2 read.
    daily50kContinue: [10, 20, 30, 40, 50].includes(minute),
  };
}

function scheduledRuns(env, scheduledTime) {
  const due = amazonMusicDueTasks(scheduledTime);
  const runs = [];
  if (due.daily50kStart) {
    runs.push(enqueueAmazonMusicScan(env, scheduledTime, true));
  } else if (due.daily50kContinue) {
    runs.push(enqueueAmazonMusicScan(env, scheduledTime));
  }
  if (due.apple) {
    runs.push(loggedRun('apple-music-collection', () => collectAppleMusic(env, scheduledTime)));
  }
  return runs;
}

async function runScheduled(controller, env, ctx) {
  const scheduledTime = Number(controller?.scheduledTime) || Date.now();
  if (controller?.cron === MUSIC_PLAYLIST_REFRESH_CRON) {
    const run = startMusicPlaylistRefresh(env, scheduledTime);
    if (ctx?.waitUntil) ctx.waitUntil(run);
    else await run;
    return { scheduled_time: scheduledTime, playlist_refresh: true };
  }
  const run = Promise.all(scheduledRuns(env, scheduledTime));
  if (ctx?.waitUntil) ctx.waitUntil(run);
  else await run;
  return { scheduled_time: scheduledTime };
}

export default {
  scheduled: runScheduled,
  async queue(batch, env) {
    const messages = await consumeAmazonMusicScans(batch, env, runAmazon50k);
    if (messages.length) return runMusicPlaylistQueue({ ...batch, messages }, env);
  },
  async fetch(request, env) {
    const internal = await handleInternalScheduled(
      request,
      env,
      runScheduled,
      AMAZON_MUSIC_CRON,
      AMAZON_MUSIC_ALLOWED_CRONS,
    );
    if (internal) return internal;
    return new Response('Not found', { status: 404 });
  },
};

