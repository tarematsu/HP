import assert from 'node:assert/strict';
import test from 'node:test';

import {
  queueNeedsPreservation,
  readModelNeedsHydration,
} from '../src/read-model-metadata-plan.js';

const readModelNeedsPreservation = (model) => queueNeedsPreservation(model?.queue?.value);

function completeTrack(index) {
  return {
    spotify_id: `spotify-${index}`,
    title: `Song ${index}`,
    artist: `Artist ${index}`,
    album_name: `Album ${index}`,
    thumbnail_url: `https://example.test/${index}.jpg`,
  };
}

function readModelWithTracks(tracks) {
  return {
    channel: { channel_id: 10, observed_at: 123, presentation: {} },
    queue: {
      station_id: 20,
      queue_id: 30,
      start_time: 100,
      is_paused: false,
      value: { tracks },
    },
    collector: {
      collector_id: 'cloudflare-worker',
      last_run_at: 123,
      last_success_at: 123,
      last_error_present: false,
      updated_at: 123,
    },
  };
}

test('read-model metadata scans distinguish hydration from preservation', () => {
  const complete = Array.from({ length: 40 }, (_, index) => completeTrack(index));
  const completeModel = readModelWithTracks(complete);
  assert.equal(readModelNeedsHydration(completeModel), false);
  assert.equal(readModelNeedsPreservation(completeModel), false);

  const incomplete = complete.slice();
  incomplete[31] = { ...incomplete[31], thumbnail_url: null };
  assert.equal(readModelNeedsHydration(readModelWithTracks(incomplete)), true);
  assert.equal(readModelNeedsPreservation(readModelWithTracks(incomplete)), true);

  const albumOnly = complete.slice();
  albumOnly[17] = { ...albumOnly[17], album_name: null };
  assert.equal(readModelNeedsHydration(readModelWithTracks(albumOnly)), false);
  assert.equal(readModelNeedsPreservation(readModelWithTracks(albumOnly)), true);

  const unidentified = [{ title: null, artist: null, album_name: null, thumbnail_url: null }, null];
  assert.equal(readModelNeedsHydration(readModelWithTracks(unidentified)), false);
  assert.equal(readModelNeedsPreservation(readModelWithTracks(unidentified)), true);
  assert.equal(readModelNeedsHydration({ queue: { value: { tracks: [] } } }), false);
  assert.equal(readModelNeedsPreservation({ queue: { value: { tracks: [] } } }), false);
  assert.equal(readModelNeedsHydration(null), false);
  assert.equal(readModelNeedsPreservation(null), false);
});
