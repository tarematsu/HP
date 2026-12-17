import assert from 'node:assert/strict';
import test from 'node:test';

import { preserveReadModelTrackMetadata } from '../src/minute-facts-read-model.js';

test('same-queue updates preserve complete metadata from the previous minute read model', () => {
  const next = {
    tracks: [{ position: 0, spotify_id: 'sp1', title: null, artist: null, thumbnail_url: null }],
  };
  const previous = {
    tracks: [{ position: 0, spotify_id: 'sp1', title: 'Song', artist: 'Artist', thumbnail_url: 'cover' }],
  };
  const stable = preserveReadModelTrackMetadata(next, previous);
  assert.deepEqual(stable.tracks[0], {
    position: 0,
    spotify_id: 'sp1',
    title: 'Song',
    artist: 'Artist',
    album_name: null,
    thumbnail_url: 'cover',
  });
});

test('previous metadata is not copied to a different track at the same position', () => {
  const next = {
    tracks: [{ position: 0, spotify_id: 'sp2', title: null, artist: null, thumbnail_url: null }],
  };
  const previous = {
    tracks: [{ position: 0, spotify_id: 'sp1', title: 'Old', artist: 'Old', thumbnail_url: 'old' }],
  };
  assert.equal(preserveReadModelTrackMetadata(next, previous), next);
});

