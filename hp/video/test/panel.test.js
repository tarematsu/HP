import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  estimateYen,
  latestEnvironment,
  weatherSymbol,
  widgetMode,
  yen,
} from '../public/panel.js';

const html = await readFile(new URL('../public/panel.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../public/panel.css', import.meta.url), 'utf8');

test('panel shell keeps the strict CSP contract', () => {
  assert.doesNotMatch(html, /<style(?:\s|>)/i);
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/i);
  assert.match(html, /<link rel="stylesheet" href="\/panel\.css">/);
  assert.match(html, /<script type="module" src="\/panel\.js"><\/script>/);
});

test('pairing form sits in a corner above the centre Felis', () => {
  // Felis is a fixed centre overlay (z-index 10) even before
  // pairing; a centred form ends up under her and untappable.
  const pairing = css.match(/#pairing \{([^}]*)\}/)[1];
  assert.match(pairing, /position: fixed/);
  assert.match(pairing, /left: /);
  assert.match(pairing, /bottom: /);
  const z = Number(pairing.match(/z-index: (\d+)/)[1]);
  const felisZ = Number(css.match(/#felis \{[^}]*z-index: (\d+)/)[1]);
  assert.ok(z > felisZ, `pairing z ${z} must clear felis z ${felisZ}`);
});

test('reload button sits in a corner above the centre Felis', async () => {
  // Remote reload over SSH proved unreliable on the kiosk,
  // so the page carries its own tap-to-reload button.
  assert.match(html, /id="panelReloadButton"/);
  const button = css.match(/#panelReloadButton \{([^}]*)\}/)[1];
  assert.match(button, /position: fixed/);
  assert.match(button, /right: /);
  assert.match(button, /bottom: /);
  const z = Number(button.match(/z-index: (\d+)/)[1]);
  const felisZ = Number(css.match(/#felis \{[^}]*z-index: (\d+)/)[1]);
  assert.ok(z > felisZ, `reload z ${z} must clear felis z ${felisZ}`);
  const js = await readFile(new URL('../public/panel.js', import.meta.url), 'utf8');
  assert.match(js, /panelReloadButton/);
  assert.match(js, /location\.replace\(url\)/);
});

test('electricity estimate matches the native tariff math', () => {
  // 211 kWh, fallback tariff: basic 36.90*30 + tier1 120*19.95
  // + tier2 91*25.15 + 211*(8.44+4.18) = 1107+2394+2288.65+2662.82
  assert.equal(Math.round(estimateYen(211, {})), 8452);
  assert.equal(estimateYen(0, {}), null);
  assert.equal(estimateYen(null, {}), null);
  // Cloud tariff fields win per-field over the fallback.
  const custom = estimateYen(100, { basicYenPerDay30A: 0, fuelAdjustmentYenPerKwh: 0, renewableLevyYenPerKwh: 0 });
  assert.equal(Math.round(custom), 1995);
  // Invalid fields fall back instead of poisoning the estimate.
  assert.equal(Math.round(estimateYen(211, { tier1YenPerKwh: 99999 })), 8452);
});

test('weather symbols and latest environment point', () => {
  assert.equal(weatherSymbol('100'), '☀');
  assert.equal(weatherSymbol('200'), '☁');
  assert.equal(weatherSymbol('300'), '☂');
  assert.equal(weatherSymbol(''), '・');
  assert.deepEqual(latestEnvironment({
    history: [
      { t: 1, co2: 600, temperature: 20, humidity: 40 },
      { t: 2, co2: null, temperature: null, humidity: null },
    ],
  }), { t: 1, co2: 600, temperature: 20, humidity: 40 });
  assert.equal(latestEnvironment({ history: [] }), null);
  assert.equal(yen(21778), '¥21,778');
  assert.equal(yen(null), '--');
});

test('no media cards; dashboard left, chat right', async () => {
  // 2026-12-22: YouTube panel deleted (TVer/X/Stationhead
  // already gone). The three dashboard cards concentrate
  // on the left and the conversation chat is fixed on the
  // right. Card interiors are styled in panel.css, or they
  // collapse into a scrolling vertical list.
  for (const id of ['weatherCard', 'roomCard', 'energyCard', 'chatCard']) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  for (const gone of ['youtubeCard', 'tverCard', 'xCard',
    'stationheadCard', 'cardCard', 'newsCard', 'unpair',
    'mediaCard']) {
    assert.doesNotMatch(html, new RegExp(gone), gone);
    assert.doesNotMatch(css, new RegExp(gone), gone);
  }
  assert.match(css, /"weather \. chat"/);
  assert.match(css, /"room \. chat"/);
  assert.match(css, /"energy \. chat"/);
  for (const cls of ['hours', 'hour', 'big', 'sub', 'chart',
    'energySummary', 'plugs']) {
    assert.match(css, new RegExp(`\\.${cls} \\b|\\.${cls} \\{|\\.${cls},`), cls);
  }
  const js = await readFile(new URL('../public/panel.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /youtube-nocookie|initMedia|tver|stationhead|syndication/i);
});

test('tauri widget mode splits felis and cards windows', () => {
  assert.equal(widgetMode('?widget=felis'), 'felis');
  assert.equal(widgetMode('?widget=cards'), 'cards');
  assert.equal(widgetMode('?widget=media'), '');
  assert.equal(widgetMode(''), '');
  assert.equal(widgetMode('?widget=nope'), '');
  assert.match(css, /body\[data-widget="felis"\] \{ background: transparent/);
});
