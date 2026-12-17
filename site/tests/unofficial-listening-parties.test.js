import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const viewSource = await read('../public/unofficial-listening-parties.js');
const stationheadModelSource = await read('../public/stationhead-channel-model.js');
const metricsSource = await read('../public/dashboard-metrics.js');
const tabsSource = await read('../public/dashboard-tabs.js');
const historyEntry = await read('../public/history/history-main.js');

const eventRows = [...viewSource.matchAll(/^  \['\d{4}\/\d{2}\/\d{2}'.+?\],$/gm)].map(([row]) => row);

test('official and unofficial listening parties share one top-level リスパ label', () => {
  assert.match(stationheadModelSource, /value: 'broadcasts', label: 'リスパ'/);
  assert.doesNotMatch(stationheadModelSource, /label: '(?:Listening Party|リスニングパーティ)'/);
  assert.doesNotMatch(viewSource, /button\.dataset\.view = 'unofficial'|button\.textContent = '非公式リスパ'/);
});

test('unofficial listening party list is appended below the shared official view', () => {
  assert.match(viewSource, /getElementById\('historyView'\)/);
  assert.match(viewSource, /history\.append\(section\)/);
  assert.match(viewSource, /<h2>非公式リスパ一覧<\/h2>/);
  assert.doesNotMatch(viewSource, /長さ|duration|最大同接/);
});

test('unofficial list contains collaborations only and stores the shared type once', () => {
  assert.equal(eventRows.length, 22);
  assert.equal((viewSource.match(/type: 'コラボ'/g) || []).length, 1);
  assert.doesNotMatch(viewSource, /type: '単独'/);
  assert.doesNotMatch(viewSource, /東京ドーム公演セトリ再現|Addiction.+配信記念リスニング|妄想W-KEYAKI FES\.2026/);
});

test('collaboration rows retain formal hosting channel names', () => {
  for (const place of [
    'BUDDIES STATIONHEAD', 'LOCKEY Stationhead', 'MINIチャンネル', 'Team IMP.',
    'FELIX STREAM STATION', 'WithUチャンネル', 'Ohisama CH.', "乃木坂46fan's Stationhead",
  ]) assert.ok(viewSource.includes(place), place);
  assert.doesNotMatch(viewSource, /BUDDIESチャンネル|Buddiesチャンネル|Ohisamaチャンネル|imp714p/);
  assert.match(viewSource, /#坂道Stationhead DAY1/);
  assert.match(viewSource, /#ケヤキダービー/);
});

test('rows build X announcement URLs from compact account and status metadata', () => {
  assert.match(viewSource, /X_ACCOUNTS = Object\.freeze\(\['skr_Stationhead', 'saku_saka46', 'HNZ_Stationhead', 'ohisama_discord'\]\)/);
  assert.match(viewSource, /source: `https:\/\/x\.com\/\$\{X_ACCOUNTS\[accountIndex\]\}\/status\/\$\{statusId\}`/);
  assert.doesNotMatch(viewSource, /note\.com|sourceLabel|告知記事/);
  assert.match(viewSource, /sourceLink\.rel = 'noopener noreferrer'/);
});

test('unofficial list follows the broadcasts route and stays out of the initial entry', () => {
  assert.match(viewSource, /location\.hash === '#broadcasts'/);
  assert.match(viewSource, /!historyView\.hidden/);
  assert.match(viewSource, /new MutationObserver\(syncTab\)/);
  assert.doesNotMatch(viewSource, /#modeTabs|TAB_LABEL/);
  assert.match(tabsSource, /'first-week', 'unofficial', 'monthly', 'daily', 'weekly'/);
  assert.doesNotMatch(metricsSource, /import '.\/unofficial-listening-parties\.js/);
  assert.match(historyEntry, /unofficial-listening-parties\.js/);
});
