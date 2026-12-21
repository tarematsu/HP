import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import {
  FELIS_PHRASES,
  FELIS_SPOTS,
  contextFromPayload,
  isQuietHour,
  nextSpot,
  pickPhrase,
} from '../public/felis.js';

const html = await readFile(new URL('../public/panel.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../public/panel.css', import.meta.url), 'utf8');
const felisJs = await readFile(new URL('../public/felis.js', import.meta.url), 'utf8');

test('felis shell is wired into the panel under the strict CSP', () => {
  assert.match(html, /id="felis"/);
  assert.match(html, /<img src="\/felis\/felis\.webp"/);
  assert.match(html, /<script type="module" src="\/felis\.js"><\/script>/);
  assert.doesNotMatch(html, /<style(?:\s|>)/i);
  // Blink / mouth overlays exist and motion stays subtle.
  assert.match(css, /\.felisLid/);
  assert.match(css, /#felis\.blinking \.felisLid/);
  assert.match(css, /\.felisMouth/);
  assert.match(css, /prefers-reduced-motion/);
});

test('avatar asset stays light for the 4GB kiosk', async () => {
  const { size } = await stat(new URL('../public/felis/felis.webp', import.meta.url));
  assert.ok(size < 120_000, `felis.webp is ${size} bytes`);
});

test('phrase bank ids are unique and clip-safe', () => {
  const ids = FELIS_PHRASES.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const phrase of FELIS_PHRASES) {
    assert.match(phrase.id, /^[a-z0-9-]+$/);
    assert.ok(phrase.text.length > 0 && phrase.text.length <= 40);
  }
  // Speech plays pre-generated clips only; no TTS model
  // runs in the browser.
  assert.match(felisJs, /\/felis\/voice\/\$\{id\}\.opus/);
});

test('every phrase has a light pre-generated voice clip', async () => {
  let total = 0;
  for (const phrase of FELIS_PHRASES) {
    const { size } = await stat(
      new URL(`../public/felis/voice/${phrase.id}.opus`, import.meta.url),
    );
    assert.ok(size > 1000, `${phrase.id}.opus is ${size} bytes`);
    total += size;
  }
  // The whole bank stays far below the ~10MB a browser-side
  // chibi-tts + chibi-yomi runtime would download.
  assert.ok(total < 400_000, `voice bank is ${total} bytes`);
});

test('quiet hours cover the night-shift sleep window', () => {
  assert.equal(isQuietHour(11), false);
  assert.equal(isQuietHour(12), true);
  assert.equal(isQuietHour(19), true);
  assert.equal(isQuietHour(20), false);
  assert.equal(isQuietHour(3), false);
});

test('context picks urgent lines first', () => {
  const base = { hour: 22, co2: 600, rainPop: 0, cardTotalYen: 5000, playing: false };
  assert.equal(pickPhrase({ ...base, co2: 1240 }), 'co2-high');
  assert.equal(pickPhrase({ ...base, hour: 11 }), 'sleep-soon');
  assert.equal(pickPhrase({ ...base, hour: 20 }), 'wake');
  assert.equal(pickPhrase({ ...base, rainPop: 80 }), 'rain');
  assert.equal(pickPhrase({ ...base, cardTotalYen: 26000 }), 'card-tight');
  const idle = pickPhrase({ ...base, random: () => 0 });
  assert.ok(FELIS_PHRASES.some((p) => p.id === idle));
});

test('context is read from the existing dashboard payload', () => {
  const context = contextFromPayload({
    environment: { history: [{ co2: 700 }, { co2: null }, { co2: 1100 }] },
    weather: { startHour: 22, hourly: { 22: { pop: 10 }, 23: { pop: 70 }, 0: { pop: 20 } } },
    card: { monthTotalYen: 21778 },
    stationhead: { playing: true },
  }, new Date(2026, 11, 21, 22, 30));
  assert.deepEqual(context, {
    hour: 22, co2: 1100, rainPop: 70, cardTotalYen: 21778, playing: true,
  });
  assert.deepEqual(contextFromPayload(null, new Date(2026, 11, 21, 3, 0)), {
    hour: 3, co2: null, rainPop: null, cardTotalYen: null, playing: false,
  });
});

test('felis wanders between spots instead of staying fixed', () => {
  assert.ok(FELIS_SPOTS.length >= 5);
  const ids = new Set(FELIS_SPOTS.map((s) => s.id));
  assert.equal(ids.size, FELIS_SPOTS.length);
  for (const spot of FELIS_SPOTS) {
    assert.ok(spot.ax >= 0 && spot.ax <= 1);
    // Never the top strip: the clock stays uncovered.
    assert.ok(spot.ay >= 0.35 && spot.ay <= 1);
  }
  // She always moves somewhere new, on both sides.
  for (let i = 0; i < 50; i += 1) {
    assert.notEqual(nextSpot('home').id, 'home');
  }
  assert.ok(FELIS_SPOTS.some((s) => s.ax < 0.4));
  assert.ok(FELIS_SPOTS.some((s) => s.ax > 0.6));
  // Glide + facing flip + bubble side are wired in CSS/JS.
  assert.match(css, /#felis\.flip \.felisFlip/);
  assert.match(css, /#felis\.side-left \.felisBubble/);
  assert.match(felisJs, /function wander\(\)/);
});
