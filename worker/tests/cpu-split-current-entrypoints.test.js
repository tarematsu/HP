import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { processOptimizedMinuteEnrichment } from '../src/minute-enrichment-optimized-entry.js';
import { readModelNeedsHydration } from '../src/read-model-metadata-plan.js';
import { processTrackMetadataTask } from '../src/track-metadata-entry.js';

test('read-model hydration is deferred only for incomplete track presentation', () => {
  assert.equal(readModelNeedsHydration({ queue: { value: { tracks: [] } } }), false);
  assert.equal(readModelNeedsHydration({
    queue: {
      value: {
        tracks: [{
          spotify_id: 'spotify-complete',
          title: 'Song',
          artist: 'Artist',
          album_name: 'Album',
          thumbnail_url: 'image',
        }],
      },
    },
  }), false);
  assert.equal(readModelNeedsHydration({
    queue: {
      value: {
        tracks: [{
          spotify_id: 'spotify-incomplete',
          title: 'Song',
          artist: null,
          album_name: 'Album',
          thumbnail_url: 'image',
        }],
      },
    },
  }), true);
});

test('track metadata Worker routes committed and read-model tasks without widening payloads', async () => {
  const calls = [];
  const job = { jobId: 'minute-fact:1:2', payload: { queue: { tracks: [] } } };
  const committed = await processTrackMetadataTask({}, {
    message_type: 'stationhead-track-metadata',
    message_version: 1,
    task: 'committed-enrichment',
    job,
  }, {
    async runCommittedSpotifyMetadataEnrichment(_env, jobs) {
      calls.push({ kind: 'committed', jobs });
      return 0;
    },
    async repairCommittedPlaybackReadModels() {},
    async enqueueCommittedIsrcStage(enqueuedJob) {
      calls.push({ kind: 'isrc', job: enqueuedJob });
    },
  });
  const hydrated = await processTrackMetadataTask({}, {
    message_type: 'stationhead-track-metadata',
    message_version: 1,
    task: 'read-model-hydration',
    job_id: 'read-model:1:2',
    read_model: { queue: { value: null } },
  }, {
    async resolveReadModelTitleArtistIdentity(_env, readModel) { return readModel; },
    async prepareReadModelForWrite(_env, readModel) { return readModel; },
    async enqueueReadModelStage(task, readModel, body) {
      calls.push({ kind: 'read-model', task, readModel, jobId: body.job_id });
    },
  });

  assert.deepEqual(committed, {
    task: 'committed-enrichment',
    job_id: job.jobId,
    pending: true,
    next_task: 'committed-enrichment-isrc',
  });
  assert.deepEqual(hydrated, {
    task: 'read-model-hydration',
    job_id: 'read-model:1:2',
    pending: true,
    next_task: 'read-model-write',
  });
  assert.equal(calls[0].jobs[0], job);
  assert.equal(calls[1].job, job);
  assert.equal(calls[2].jobId, 'read-model:1:2');
});

test('optimized enrichment routes current stages and rejects retired fallbacks', async () => {
  let routed = 0;
  const result = await processOptimizedMinuteEnrichment({}, { stage: 'playback' }, {
    processMinutePlaybackResolve: async () => {
      routed += 1;
      return { stage: 'playback', pending: true };
    },
  });
  assert.equal(routed, 1);
  assert.equal(result.pending, true);
  await assert.rejects(
    () => processOptimizedMinuteEnrichment({}, { stage: 'buddy-playback' }),
    /unsupported minute enrichment stage/,
  );
});

test('retired split entrypoints are physically absent', () => {
  for (const path of [
    '../src/buddy-playback-entry.js',
    '../src/host-monitor-entry.js',
    '../src/minute-enrichment-entry.js',
    '../src/minute-rebuild-entry.js',
    '../src/minute-facts-backfill-stages.js',
    '../src/minute-facts-backfill.js',
    '../src/read-model-entry.js',
  ]) {
    assert.equal(existsSync(new URL(path, import.meta.url)), false, path);
  }
});
