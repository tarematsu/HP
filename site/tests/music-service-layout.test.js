import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const shell = (name) => readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8');
const spotify = shell('spotify-shell.js');
const apple = shell('apple-music-shell.js');
const amazon = shell('amazon-music-shell.js');
const youtube = shell('youtube-music-shell.js');
const kkbox = shell('kkbox-shell.js');
const qq = shell('qq-music-shell.js');
const kugou = shell('kugou-music-shell.js');
const commonShell = shell('music-service-shell.js');
const commonRuntime = shell('music-service-runtime-common.js');
const playlistRuntime = shell('music-service-playlists.js');

const serviceShells = [spotify, apple, amazon, youtube, kkbox, qq, kugou];

test('all music subscription views mount through one shared shell contract', () => {
  for (const source of serviceShells) {
    assert.match(source, /mountMusicServiceView/);
    assert.match(source, /musicServiceSection|musicServiceRegionalChartPair/);
    assert.doesNotMatch(source, /mountDashboardShell|dashboardNotice|dashboardTable/);
  }
  assert.match(commonShell, /export function mountMusicServiceView/);
  assert.doesNotMatch(commonShell, /regional-music\.css|loadRegionalMusicReadModel/i);
});

test('every service owns its own metadata identity', () => {
  for (const [source, valueId] of [
    [spotify, 'spotifyUpdatedAt'],
    [apple, 'appleUpdatedAt'],
    [amazon, 'amazonUpdatedAt'],
    [youtube, 'youtubeMusicUpdated'],
    [kkbox, 'kkboxUpdatedAt'],
    [qq, 'qqMusicUpdatedAt'],
    [kugou, 'kugouMusicUpdatedAt'],
  ]) {
    assert.match(source, new RegExp(`valueId: '${valueId}'`));
  }
  assert.match(commonRuntime, /export const MUSIC_SERVICE_CADENCE/);
  assert.doesNotMatch(commonRuntime, /REGIONAL_MUSIC_CADENCE|loadRegionalMusicReadModel/);
});

test('service shells retain only data-specific section definitions', () => {
  for (const source of serviceShells) {
    assert.match(source, /musicServiceTable|musicServiceRankingHistoryTable|musicServiceRegionalChartPair/);
    assert.doesNotMatch(source, /dashboardSummary|dashboardSummaryItem|dashboardDataCard|dashboardChartCard/);
  }
});

test('all service filters use the shared filter primitive', () => {
  for (const source of [spotify, apple, amazon, kkbox, qq, kugou]) {
    assert.match(source, /musicServiceFilterTabs|musicServiceSakamichiFilter|musicServiceRegionalChartPair/);
    assert.doesNotMatch(source, /dashboardModeTabs/);
  }
  assert.match(commonShell, /dashboardModeTabs/);
});

test('playlist detail stays lazy and loads from the playlist APIs', () => {
  assert.match(amazon, /loadMusicServicePlaylists\?\.\('amazon'\)/);
  assert.doesNotMatch(spotify, /playlistModuleUrl|loadMusicServicePlaylists|spotifyPlaylistMount/);
  for (const api of ['spotify-playlists', 'amazon-music-playlists', 'apple-music-playlists']) {
    assert.match(playlistRuntime, new RegExp(`'/api/${api}'`));
  }
  assert.doesNotMatch(playlistRuntime, /dashboardDataCard/);
});
