import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  dailyBackground,
  estimateYen,
  jstDateKey,
  latestEnvironment,
  tokenUsageLabel,
  weatherSymbol,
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

test('no media cards; common-size cards, dialogue bar bottom', async () => {
  // 2026-12-24 layout: the four info cards share the
  // room/CO2 card's size (--card-w x --card-h), the
  // conversation is a full-width two-line dialogue bar
  // along the bottom with no name plate, and date/time,
  // weekly token usage and the settings gear cluster
  // top-right. Card interiors are styled in panel.css,
  // or they collapse into a scrolling vertical list.
  for (const id of ['weatherCard', 'roomCard', 'energyCard', 'chatCard',
    'clock', 'dateLine', 'tokenUsage', 'panelSettingsButton']) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  for (const gone of ['youtubeCard', 'tverCard', 'xCard',
    'stationheadCard', 'cardCard', 'newsCard', 'unpair',
    'mediaCard']) {
    assert.doesNotMatch(html, new RegExp(gone), gone);
    assert.doesNotMatch(css, new RegExp(gone), gone);
  }
  assert.match(css, /"energy \. room"/);
  assert.match(css, /"token \. weather"/);
  assert.match(css, /--card-w: 22rem;/);
  assert.match(css, /grid-template-columns: var\(--card-w\) 1fr var\(--card-w\);/);
  assert.doesNotMatch(html, /chatNamePlate/);
  assert.doesNotMatch(css, /\.chatNamePlate \{/);
  assert.match(css, /#chatLog \{[^}]*height: calc\(1\.28rem \* 1\.65 \* 2\);/s);
  assert.match(css, /#panelSettingsButton \{[^}]*right: /s);
  assert.match(css, /header \{[^}]*justify-content: flex-end/s);
  for (const cls of ['hours', 'hour', 'big', 'sub', 'chart',
    'energySummary', 'plugs']) {
    assert.match(css, new RegExp(`\\.${cls} \\b|\\.${cls} \\{|\\.${cls},`), cls);
  }
  const js = await readFile(new URL('../public/panel.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /youtube-nocookie|initMedia|tver|stationhead|syndication/i);
  assert.match(js, /\/v1\/token-usage/);
  const felisJs = await readFile(
    new URL('../public/felis.js', import.meta.url), 'utf8');
  // Only Felis's latest message: the log is replaced, and
  // the user's speech is not rendered in the dialogue tab.
  assert.match(felisJs, /chatLog\.replaceChildren\(\)/);
  assert.match(felisJs, /function showUserChat\(\) \{ \/\* not shown/);
});

test('token usage label', () => {
  assert.equal(tokenUsageLabel({ weeklyPercent: 100, extraPercent: 10 }),
    '今週 100%・追加 10%');
  assert.equal(tokenUsageLabel({ weeklyPercent: 42.4 }), '今週 42%');
  assert.equal(tokenUsageLabel({}), '');
  assert.equal(tokenUsageLabel(null), '');
});

test('daily background is a stable date-seeded pool draw', async () => {
  const pool = ['/panel-bg.svg',
    'http://127.0.0.1:17321/panel-bg/2026-12-25-a.webp',
    'http://127.0.0.1:17321/panel-bg/2026-12-26-b.webp',
    'https://evil.example/x.webp',
    'http://127.0.0.1:17321/panel-bg/../secret.webp', 42];
  // Same JST day always draws the same saved background.
  assert.equal(dailyBackground(pool, '2026-12-24'),
    dailyBackground(pool, '2026-12-24'));
  // Over a month every saved entry is drawn at least once
  // (long-term random across the saved pool); the SVG
  // fallback leaves the draw once saved images exist, and
  // foreign or traversing entries are never drawn.
  const drawn = new Set();
  for (let day = 1; day <= 31; day += 1) {
    drawn.add(dailyBackground(pool,
      `2027-01-${String(day).padStart(2, '0')}`));
  }
  assert.deepEqual([...drawn].sort(), pool.slice(1, 3).sort());
  assert.equal(dailyBackground([], '2026-12-24'), '');
  assert.equal(jstDateKey(new Date('2026-12-24T15:30:00Z')),
    '2026-12-25');
  // Backgrounds live on the tablet, not in the repo: the
  // panel reads the pool from the bridge on loopback.
  const js = await readFile(new URL('../public/panel.js', import.meta.url), 'utf8');
  assert.match(js, /127\.0\.0\.1:17321\/panel-bg\/manifest\.json/);
  assert.match(css, /--panel-bg-image/);
});
