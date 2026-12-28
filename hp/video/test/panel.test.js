import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  backgroundTint,
  dailyBackground,
  estimateYen,
  jstDateKey,
  latestEnvironment,
  mainChatMessages,
  roomHistory72,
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
  assert.match(button, /top: /);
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
  // along the bottom with no name plate, date over clock
  // centred at the top, and the weekly token pill is gone
  // (the daily graph card remains). Card interiors are
  // styled in panel.css, or they collapse into a
  // scrolling vertical list.
  for (const id of ['weatherCard', 'roomCard', 'energyCard', 'chatCard',
    'clock', 'dateLine', 'dateClock', 'tokenCard',
    'panelSettingsButton']) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  for (const gone of ['youtubeCard', 'tverCard', 'xCard',
    'stationheadCard', 'cardCard', 'newsCard', 'unpair',
    'mediaCard']) {
    assert.doesNotMatch(html, new RegExp(gone), gone);
    assert.doesNotMatch(css, new RegExp(gone), gone);
  }
  assert.match(css, /"energy mainchat room"/);
  assert.match(css, /"token mainchat weather"/);
  assert.match(css, /--card-w: 22rem;/);
  assert.match(css, /grid-template-columns: var\(--card-w\) 1fr var\(--card-w\);/);
  assert.doesNotMatch(html, /chatNamePlate/);
  assert.doesNotMatch(css, /\.chatNamePlate \{/);
  assert.match(css, /#chatLog \{[^}]*height: calc\(1\.28rem \* 1\.65 \* 2\);/s);
  assert.match(css, /#panelSettingsButton \{[^}]*left: /s);
  assert.match(css, /header \{[^}]*grid-template-columns: 1fr auto 1fr/s);
  assert.match(css, /#dateClock \{ text-align: center; \}/);
  assert.doesNotMatch(html, /id="tokenUsage"/);
  // Dialogue bar: white translucent, in front of Felis.
  // It must live OUTSIDE #panel in the DOM: #panel
  // (position:relative, z-index 1) is a stacking
  // context, so a fixed child still renders behind
  // #felis (z-index 10) whatever its own z-index.
  assert.match(css, /#chatCard \{[^}]*position: fixed;[^}]*z-index: 20;[^}]*background: rgb\(255 255 255 \/ \.55\);/s);
  assert.ok(html.indexOf('id="chatCard"')
    > html.indexOf('</main>'),
    'chatCard must be outside #panel');
  assert.ok(html.indexOf('id="chatCard"')
    > html.indexOf('id="felis"'),
    'chatCard must come after #felis in the DOM');
  // Her lines are centred, and overflowing lines fade
  // at the top edge of the two-line frame.
  assert.match(css, /\.chatMsg \{[^}]*text-align: center;/s);
  assert.match(css, /#chatLog\.overflowing \{[^}]*mask-image: linear-gradient/s);
  // Every panel is white translucent; the background
  // tint only washes a faint cast into the white.
  assert.match(css, /--panel-tint:/);
  assert.match(css, /rgb\(var\(--panel-tint\) \/ \.55\)/);
  assert.match(css, /--text: #26303c;/);
  for (const cls of ['hours', 'hour', 'big', 'sub', 'chart',
    'energySummary', 'plugs']) {
    assert.match(css, new RegExp(`\\.${cls} \\b|\\.${cls} \\{|\\.${cls},`), cls);
  }
  const js = await readFile(new URL('../public/panel.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /youtube-nocookie|initMedia|tver|stationhead|syndication/i);
  assert.match(js, /\/v1\/token-usage/);
  // Today's bar grows hourly and is highlighted
  // (2026-12-26); past days stay frozen upstream.
  assert.match(js, /tokenBarToday/);
  assert.match(css, /\.tokenBarToday \.tokenBarFill/);
  const felisJs = await readFile(
    new URL('../public/felis.js', import.meta.url), 'utf8');
  // Felis's lines stack in the dialogue tab (earlier
  // ones slide up and fade), and the user's speech is
  // not rendered there.
  assert.match(felisJs, /chatLog\.append\(msg\)/);
  assert.match(felisJs, /'overflowing'/);
  assert.match(felisJs, /function showUserChat\(\) \{ \/\* not shown/);
});

test('background tint washes the extracted colour into white', () => {
  // Maple-red background: tint keeps the red cast but is
  // near-white for dark text; deep carries more colour,
  // soft less.
  const red = new Uint8ClampedArray(48 * 32 * 4);
  for (let i = 0; i < red.length; i += 4) {
    red[i] = 220; red[i + 1] = 110; red[i + 2] = 90; red[i + 3] = 255;
  }
  const picked = backgroundTint(red);
  assert.ok(picked.tint[0] > picked.tint[1]
    && picked.tint[1] > picked.tint[2], 'red cast kept');
  const lum = 0.2126 * picked.tint[0] + 0.7152 * picked.tint[1]
    + 0.0722 * picked.tint[2];
  assert.ok(lum > 215, `tint luminance ${lum} too dark`);
  assert.ok(picked.deep[0] < picked.tint[0]
    && picked.soft[0] > picked.tint[0]);
  // Pale sky stays near-white; empty input is null.
  const sky = new Uint8ClampedArray([200, 220, 245, 255]);
  assert.ok(backgroundTint(sky).tint[2] > 240);
  assert.equal(backgroundTint(new Uint8ClampedArray(0)), null);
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

test('room history keeps the last 72 hours, sorted', () => {
  const now = Date.UTC(2026, 11, 24, 3, 0);
  const points = roomHistory72([
    { t: now - 73 * 3600_000, co2: 900, temperature: 20, humidity: 50 },
    { t: now - 3600_000, co2: 1200, temperature: 21, humidity: 55 },
    { t: now - 72 * 3600_000, co2: 800, temperature: 19, humidity: 48 },
    { t: 'x', co2: 1 },
    null,
  ], now);
  assert.equal(points.length, 2);
  assert.equal(points[0].co2, 800);
  assert.equal(points[1].temperature, 21);
});

test('main chat card shows recent main-chat exchange only', () => {
  assert.match(html, /id="mainChatCard"/);
  assert.match(css, /#mainChatCard \{[^}]*grid-area: mainchat/s);
  const messages = mainChatMessages({ messages: [
    { role: 'user', id: 'u1', text: 'おにぎり食べる', ts: 1 },
    { role: 'sakura', id: 's1', text: '出さない', ts: 2 },
    { role: 'workers', id: 'w1', text: '出さない', ts: 3 },
    { role: 'felis', id: 'f1', ts: 4,
      text: 'いいね [画像](sandbox://workspace/x.png) sandbox://workspace/y.png' },
    { role: 'felis', id: 'f1', text: 'いいね、ゆっくりね', ts: 4 },
  ] });
  assert.deepEqual(messages.map((m) => m.text),
    ['おにぎり食べる', 'いいね、ゆっくりね']);
});
