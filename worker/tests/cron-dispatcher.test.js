import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  amazonMusicDue,
  CRON_DISPATCHER_CRON,
  HISTORY_READ_MODEL_RECOVERY_CRON,
  KKBOX_WEEKLY_CRON,
  SPOTIFY_EDITORIAL_PLAYLISTS_CRON,
  runCronDispatcher,
} from '../src/cron-dispatcher-entry.js';

const config = JSON.parse(readFileSync(new URL('../wrangler.cron-dispatcher.jsonc', import.meta.url), 'utf8'));

function scheduledService(name, calls) {
  return {
    async fetch(url, init) {
      calls.push({ name, url, body: JSON.parse(init.body) });
      return Response.json({ ok: true });
    },
  };
}

function doNamespace(name, calls) {
  return {
    getByName(instance) {
      return {
        async fetch(url, init = {}) {
          calls.push({
            name,
            instance,
            url,
            body: init.body ? JSON.parse(init.body) : undefined,
          });
          return new Response('ok');
        },
      };
    },
  };
}

function env(calls) {
  return {
    NOGIZAKA_SCHEDULED: scheduledService('nogizaka', calls),
    OHISAMA_SCHEDULED: scheduledService('ohisama', calls),
    SPOTIFY_PLAYCOUNT_SCHEDULED: scheduledService('spotify', calls),
    AMAZON_MUSIC_SCHEDULED: scheduledService('amazon', calls),
    REGIONAL_MUSIC_SCHEDULED: scheduledService('regional', calls),
    SCHEDULED_COLLECTION_JOBS: scheduledService('collection-jobs', calls),
    HOMEPANEL_SCHEDULER_COORDINATOR: doNamespace('homepanel-scheduler', calls),
    HOMEPANEL_VIDEO_FEED_COORDINATOR: doNamespace('homepanel-video', calls),
  };
}

test('generic dispatcher is the only shared Cron owner and has no data bindings', () => {
  assert.equal(config.name, 'sh-cron-dispatcher');
  assert.equal(config.main, 'src/cron-dispatcher-entry.js');
  assert.deepEqual(config.triggers?.crons, [CRON_DISPATCHER_CRON]);
  assert.equal(config.d1_databases, undefined);
  assert.equal(config.r2_buckets, undefined);
  assert.equal(config.queues, undefined);
  assert.deepEqual(config.services, [
    { binding: 'NOGIZAKA_SCHEDULED', service: 'sh-nogizaka46smej' },
    { binding: 'OHISAMA_SCHEDULED', service: 'sh-ohisama-collector' },
    { binding: 'SPOTIFY_PLAYCOUNT_SCHEDULED', service: 'sh-spotify-playcount-collector' },
    { binding: 'AMAZON_MUSIC_SCHEDULED', service: 'sh-amazon-music-collector' },
    { binding: 'REGIONAL_MUSIC_SCHEDULED', service: 'sh-regional-music-collector' },
    { binding: 'SCHEDULED_COLLECTION_JOBS', service: 'sh-scheduled-collection-jobs' },
  ]);
  assert.deepEqual(config.durable_objects.bindings.map(({ name, script_name }) => ({ name, script_name })), [
    { name: 'HOMEPANEL_SCHEDULER_COORDINATOR', script_name: 'homepanel-cloud' },
    { name: 'HOMEPANEL_VIDEO_FEED_COORDINATOR', script_name: 'homepanel-cloud' },
  ]);
});

test('minute routing staggers Ohisama and grants a bounded retry after Buddies', async () => {
  const calls = [];
  await runCronDispatcher({ scheduledTime: Date.UTC(2026, 9, 4, 10, 2) }, env(calls));
  assert.deepEqual(calls.map(({ name }) => name), ['ohisama', 'nogizaka']);
  assert.equal(calls[0].body.cron, '*/5 * * * *');

  calls.length = 0;
  await runCronDispatcher({ scheduledTime: Date.UTC(2026, 9, 4, 10, 1) }, env(calls));
  assert.deepEqual(calls.map(({ name }) => name), ['ohisama', 'nogizaka']);
});

test('Spotify editorial playlists keep one daily slot without the old hourly OAuth retries', async () => {
  const calls = [];
  await runCronDispatcher({ scheduledTime: Date.UTC(2026, 9, 4, 22, 20) }, env(calls));
  const playlistDispatches = calls.filter(({ name, body }) => name === 'spotify' && body.cron === SPOTIFY_EDITORIAL_PLAYLISTS_CRON);
  assert.equal(playlistDispatches.length, 1);

  calls.length = 0;
  await runCronDispatcher({ scheduledTime: Date.UTC(2026, 9, 4, 23, 20) }, env(calls));
  assert.equal(calls.some(({ name }) => name === 'spotify'), false);
});

test('Amazon and Apple dispatcher window preserves 05:00 and 06:00 JST schedules', () => {
  const at = (hour, minute) => Date.UTC(2026, 9, 4, hour, minute);
  assert.equal(amazonMusicDue(at(20, 0)), true);
  assert.equal(amazonMusicDue(at(20, 10)), true);
  assert.equal(amazonMusicDue(at(21, 0)), true);
  assert.equal(amazonMusicDue(at(21, 15)), false);
  assert.equal(amazonMusicDue(at(23, 50)), true);
  assert.equal(amazonMusicDue(at(0, 0)), false);
  // Continues dispatch all day for chain-death recovery.
  assert.equal(amazonMusicDue(at(0, 10)), true);
  assert.equal(amazonMusicDue(at(12, 40)), true);
});

test('regional and Stationhead collection schedules are dispatched to target Workers', async () => {
  const calls = [];
  // Thursday 18:30 JST: QQ toplist poll, staggered after the 18:00 base collection.
  // The Amazon daily-50k continue also dispatches at :30 all day.
  await runCronDispatcher({ scheduledTime: Date.UTC(2026, 9, 8, 9, 30) }, env(calls));
  assert.deepEqual(calls.map(({ name }) => name), ['nogizaka', 'amazon', 'regional']);
  assert.equal(calls.at(-1).body.cron, '30 9-21 * * 4');

  calls.length = 0;
  // Monday 21:17 JST: weekly Stationhead leaderboard import.
  await runCronDispatcher({ scheduledTime: Date.UTC(2026, 9, 5, 12, 17) }, env(calls));
  assert.deepEqual(calls.map(({ name }) => name), ['ohisama', 'collection-jobs', 'nogizaka']);
  assert.equal(calls[0].body.cron, '*/5 * * * *');
  assert.equal(calls[1].body.cron, '17 12 * * 1');
});

test('KKBOX weekly collection runs after Thursday provider periods close', async () => {
  const calls = [];
  // Friday 15:00 UTC is Saturday 00:00 JST, after the weekly provider period closes.
  await runCronDispatcher({ scheduledTime: Date.UTC(2026, 10, 13, 15, 0) }, env(calls));
  assert.equal(KKBOX_WEEKLY_CRON, '0 15 * * 5');
  assert.equal(calls.filter(({ name, body }) => name === 'regional' && body.cron === KKBOX_WEEKLY_CRON).length, 1);

  calls.length = 0;
  // The former Sunday 15:00 UTC / Monday 00:00 JST slot must no longer collect KKBOX.
  await runCronDispatcher({ scheduledTime: Date.UTC(2026, 10, 8, 15, 0) }, env(calls));
  assert.equal(calls.some(({ name, body }) => name === 'regional' && body.cron === KKBOX_WEEKLY_CRON), false);
});

test('hourly HomePanel watchdog forces radar due without restoring a HomePanel Worker Cron', async () => {
  const calls = [];
  await runCronDispatcher({ scheduledTime: Date.UTC(2026, 9, 6, 14, 0) }, env(calls));
  const homePanelCalls = calls.filter((call) => call.name.startsWith('homepanel'));
  assert.equal(homePanelCalls.length, 3);
  assert.deepEqual(homePanelCalls[0], {
    name: 'homepanel-scheduler',
    instance: 'global',
    url: 'https://scheduler.internal/wake',
    body: { names: ['radar'] },
  });
  assert.equal(config.durable_objects.bindings[0].script_name, 'homepanel-cloud');
});

test('daily midnight JST dispatches followers and YouTube Music from the shared Worker', async () => {
  const calls = [];
  await runCronDispatcher({ scheduledTime: Date.UTC(2026, 9, 6, 15, 0) }, env(calls));
  const serviceCalls = calls.filter((call) => ['nogizaka', 'regional', 'collection-jobs'].includes(call.name));
  assert.deepEqual(serviceCalls.map(({ name }) => name), ['nogizaka', 'regional', 'collection-jobs']);
  assert.equal(serviceCalls[1].body.cron, '0 15 * * *');
  assert.equal(serviceCalls[2].body.cron, '0 15 * * *');
  assert.equal(calls.filter((call) => call.name.startsWith('homepanel')).length, 3);
});

test('daily summary publication is dispatched before the 09:17 JST visual audit', async () => {
  const calls = [];
  await runCronDispatcher({ scheduledTime: Date.UTC(2026, 9, 6, 0, 6) }, env(calls));
  const publication = calls.filter(({ body }) => body?.cron === '6 0 * * *');
  assert.equal(publication.length, 1);
  assert.equal(publication[0].name, 'collection-jobs');
});
test('overlapping Stationhead dispatch waits for Ohisama before Nogizaka, even on failure', async () => {
  const calls = [];
  let releaseOhisama;
  const active = env(calls);
  active.OHISAMA_SCHEDULED = {
    async fetch() {
      calls.push({ name: 'ohisama' });
      return new Promise(resolve => { releaseOhisama = resolve; });
    },
  };
  const pending = runCronDispatcher({ scheduledTime: Date.UTC(2026, 9, 4, 10, 1) }, active);
  await Promise.resolve();
  assert.deepEqual(calls.map(x => x.name), ['ohisama']);
  releaseOhisama(new Response('temporary failure', { status: 503 }));
  await assert.rejects(pending, /cron dispatcher target failure/);
  assert.deepEqual(calls.map(x => x.name), ['ohisama', 'nogizaka']);
});

test('history recovery is dispatched only on the +3 minute of each five', async () => {
  assert.equal(HISTORY_READ_MODEL_RECOVERY_CRON, '*/5 * * * *');
  for (const [minute, expected] of [[0, 0], [1, 0], [2, 0], [3, 1], [4, 0], [8, 1], [13, 1]]) {
    const calls = [];
    await runCronDispatcher({ scheduledTime: Date.UTC(2026, 9, 4, 10, minute) }, env(calls));
    const recovery = calls.filter(
      ({ name, body }) => name === 'collection-jobs' && body?.cron === HISTORY_READ_MODEL_RECOVERY_CRON,
    );
    assert.equal(recovery.length, expected, `minute ${minute}`);
  }
});
