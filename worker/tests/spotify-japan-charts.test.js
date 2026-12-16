import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  SPOTIFY_JP_CHARTS,
  SPOTIFY_CHART_SOURCES,
  SPOTIFY_EDITORIAL_PLAYLISTS,
  spotifyChartModelKey,
} from '../../packages/sh-shared/spotify-charts.mjs';
import {
  enqueueJapanCharts,
  processJapanChartMessage,
  SPOTIFY_CHART_WORK,
} from '../src/spotify-japan-charts.js';
import { PUBLIC_R2_MODEL_KEYS, modelMaximumAge } from '../src/pages-response-models.js';
import { materializedApiKey } from '../../packages/sh-shared/api-contract.mjs';
import {
  enqueueSpotifyScheduledDispatch,
  processSpotifyScheduledDispatchEntry,
} from '../src/spotify-scheduled-queue.js';
import { SPOTIFY_EDITORIAL_PLAYLISTS_CRON } from '../src/scheduled-crons.js';

function noIoEnv() {
  const fail = () => { throw new Error('Paused chart work must perform no I/O'); };
  return {
    PAGES_RESPONSE_R2: { get: fail, put: fail, delete: fail },
    SPOTIFY_PLAYCOUNT_QUEUE: { send: fail },
  };
}

test('all five official Japan chart jobs are acknowledged without network, R2, D1 or Queue work', async () => {
  assert.deepEqual(SPOTIFY_JP_CHARTS.map(item => item.id), [
    'artist-jp-daily', 'artist-jp-weekly', 'regional-jp-daily',
    'regional-jp-weekly', 'album-jp-weekly',
  ]);
  for (const spec of SPOTIFY_JP_CHARTS) {
    for (const mode of ['latest', 'history', 'publish']) {
      let acked = 0;
      let retried = 0;
      await processJapanChartMessage({
        body: { message_type: SPOTIFY_CHART_WORK, message_version: 1, chart_id: spec.id, mode },
        ack: () => { acked++; },
        retry: () => { retried++; },
      }, noIoEnv(), { fetchImpl: () => { throw new Error('Spotify fetch must not run'); } });
      assert.equal(acked, 1, `${spec.id} ${mode} must be discarded`);
      assert.equal(retried, 0);
    }
  }
});

test('scheduled Japan chart collection enqueues only the sixteen public editorial playlists', async () => {
  const messages = [];
  await enqueueJapanCharts({
    SPOTIFY_PLAYCOUNT_QUEUE: { async send(body) { messages.push(body); } },
  }, 1792108800000);
  assert.deepEqual(messages.map(item => item.chart_id), SPOTIFY_EDITORIAL_PLAYLISTS.map(item => item.id));
  assert.equal(messages.length, 16);
  assert.equal(messages.some(item => SPOTIFY_JP_CHARTS.some(spec => spec.id === item.chart_id)), false);
  assert.equal(SPOTIFY_CHART_SOURCES.length, 21);
});

test('the former chart Cron now schedules only editorial playlists; stale dispatches are acknowledged', async () => {
  const messages = [];
  const env = { SPOTIFY_PLAYCOUNT_QUEUE: { async send(body) { messages.push(body); } } };
  const request = new Request('https://worker.example/__internal/scheduled', {
    method: 'POST',
    body: JSON.stringify({ cron: SPOTIFY_EDITORIAL_PLAYLISTS_CRON, scheduled_time: Date.now() }),
  });
  const response = await enqueueSpotifyScheduledDispatch(request, env);
  assert.equal(response.status, 200);
  assert.deepEqual(messages.map(item => item.chart_id), SPOTIFY_EDITORIAL_PLAYLISTS.map(item => item.id));
  assert.equal(messages.length, 16);
  assert.equal(messages.some(item => item.message_type === 'spotify-scheduled-dispatch'), false);

  let acked = 0;
  let retried = 0;
  const result = await processSpotifyScheduledDispatchEntry({
    body: { message_type: 'spotify-scheduled-dispatch', message_version: 1, cron: SPOTIFY_EDITORIAL_PLAYLISTS_CRON },
    ack: () => { acked++; },
    retry: () => { retried++; },
  }, env, { runSpotifyScheduledWork: () => { throw new Error('must not run'); } });
  assert.equal(result.ignored, 1);
  assert.equal(acked, 1);
  assert.equal(retried, 0);
});

test('historical chart URLs remain readable while retired Viral chart keys stay rejected', () => {
  assert.equal(materializedApiKey('https://example.test/api/spotify-charts?chart=regional-jp-daily&year=2026'),
    'spotify-charts:regional-jp-daily:2026');
  assert.equal(materializedApiKey('https://example.test/api/spotify-charts?chart=bad&year=2026'), null);
  assert.equal(materializedApiKey('https://example.test/api/spotify-charts?chart=viral-jp-daily&year=2026'), null);
  assert.equal(spotifyChartModelKey('viral-jp-weekly', '2026'), null);
  assert.equal(PUBLIC_R2_MODEL_KEYS.has('spotify-charts:viral-jp-daily:2026'), false);
  for (const key of ['spotify-charts', 'spotify-charts:album-jp-weekly:2021']) {
    assert.equal(PUBLIC_R2_MODEL_KEYS.has(key), true);
    assert.equal(modelMaximumAge(key, {}), Number.MAX_SAFE_INTEGER);
  }
});

test('manual recovery entry point is a no-op and pause workflows cannot execute jobs', () => {
  const script = readFileSync(new URL('../scripts/diagnose-spotify-artist-chart-actions.mjs', import.meta.url), 'utf8');
  assert.match(script, /intentionally disabled/i);
  assert.doesNotMatch(script, /fetch\(|\.send\(/);
  for (const path of [
    '../../.github/workflows/backfill-spotify-japan-charts.yml',
    '../../.github/workflows/diagnose-spotify-japan-charts.yml',
    '../../.github/workflows/collect-spotify-chart-now.yml',
    '../../.github/workflows/collect-spotify-artist-chart.yml',
  ]) {
    const workflow = readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.match(workflow, /if: false/);
  }
});
