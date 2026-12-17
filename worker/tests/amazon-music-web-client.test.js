import assert from 'node:assert/strict';
import test from 'node:test';

import { extractAmazonMusicTracks } from '../src/amazon-music-web-client.js';

test('Amazon Music extractor preserves response order as popularity order', () => {
  const payload = {
    methods: [{
      template: {
        followerCount: 53124,
        widgets: [{
          header: 'Top Songs',
          items: [
            {
              primaryText: { text: '1. Song A' },
              secondaryText: '櫻坂46',
              iconButton: { observer: { storageKey: 'ALBUM1:TRACKA' } },
            },
            {
              primaryText: { text: '2. Song B' },
              secondaryText: '櫻坂46',
              primaryTextLink: { deeplink: '/tracks/TRACKB/song-b' },
            },
          ],
        }],
      },
    }],
  };
  const tracks = extractAmazonMusicTracks(payload);
  assert.deepEqual(tracks.map((track) => track.amazon_music_id), ['TRACKA', 'TRACKB']);
  assert.deepEqual(tracks.map((track) => track.title), ['Song A', 'Song B']);
});

test('embedded application/json is usable for public popular ranking fallback', () => {
  const html = `<html><script type="application/json">${JSON.stringify({
    items: [{
      type: 'track',
      id: 'POPULAR1',
      title: 'Popular Song',
      artist: '櫻坂46',
    }],
  })}</script></html>`;
  assert.deepEqual(extractAmazonMusicTracks(html), [{
    amazon_music_id: 'POPULAR1',
    title: 'Popular Song',
    artist: '櫻坂46',
    album: null,
    image: null,
    isrc: null,
  }]);
});

