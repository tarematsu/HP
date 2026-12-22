import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  estimateYen,
  latestEnvironment,
  weatherSymbol,
  widgetMode,
  yen,
  youtubeEmbedUrl,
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

test('media is YouTube only; no TVer/X/Stationhead cards', async () => {
  // 2026-12-22: YouTube fixed, TVer deleted, X auto-like
  // moved to its own small browser window, Stationhead
  // panel deleted. No rotation, no tabs.
  for (const id of ['youtubeCard',
    'weatherCard', 'roomCard', 'energyCard']) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  for (const gone of ['tverCard', 'xCard', 'stationheadCard',
    'cardCard', 'newsCard', 'unpair']) {
    assert.doesNotMatch(html, new RegExp(gone), gone);
    assert.doesNotMatch(css, new RegExp(gone), gone);
  }
  assert.match(css, /"weather \. media"/);
  assert.doesNotMatch(css, /mediaTabs|mediaTab/);
  assert.match(youtubeEmbedUrl(),
    /youtube-nocookie\.com\/embed\/videoseries\?list=PLMWqSdpIVl30/);
  assert.match(youtubeEmbedUrl(), /autoplay=1&mute=1/);
  const js = await readFile(new URL('../public/panel.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /tver|stationhead|syndication/i);
});

test('tauri widget mode splits felis, cards and media windows', () => {
  assert.equal(widgetMode('?widget=felis'), 'felis');
  assert.equal(widgetMode('?widget=cards'), 'cards');
  assert.equal(widgetMode('?widget=media'), 'media');
  assert.equal(widgetMode(''), '');
  assert.equal(widgetMode('?widget=nope'), '');
  assert.match(css, /body\[data-widget="felis"\] \{ background: transparent/);
  assert.match(css, /body\[data-widget="media"\] \.mediaCard iframe/);
});
