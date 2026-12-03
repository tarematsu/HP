import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const core = readFileSync(
  new URL('../public/native-market-chart-core.js', import.meta.url),
  'utf8',
);
const context = {};
vm.runInNewContext(core, context);
const expectedMove = context.NikkeiVolatilityForecast;

function sampleBars(count = 26) {
  const bars = [];
  let close = 60000;
  for (let index = 0; index < count; index += 1) {
    if (index > 0) close *= index % 2 ? 1.01 : 0.99;
    const date = new Date(Date.UTC(2026, 10, 1 + index)).toISOString().slice(0, 10);
    bars.push({ date, close });
    bars.push({ date, close: close * 1.001 });
  }
  return bars;
}

test('realized volatility uses the latest 20 daily log returns and annualizes by 252 sessions', () => {
  const result = expectedMove.calculateRealizedVolatility(sampleBars(), 20);
  assert.equal(result.lookbackSessions, 20);
  assert.ok(result.annualizedVol > 0);
  assert.equal(result.sourceDate, '2026-11-26');
  assert.ok(result.spot > 0);
});

test('expected-move cone creates 1/3/6-month one-sigma price bands from options IV', () => {
  const result = expectedMove.buildExpectedMove(sampleBars(), 180, { annualizedVol: 0.25, indexValue: 25, sourceDate: '2026-11-26' });
  assert.equal(result.expiries.length, 3);
  assert.deepEqual(
    Array.from(result.expiries, (point) => point.days),
    [30, 90, 180],
  );
  assert.equal(result.expiries[0].targetDate, '2026-12-26');
  assert.equal(result.annualizedVol, 0.25);
  assert.equal(result.volatilityIndex, 25);
  assert.match(result.volatilitySource, /Nikkei 225 VI/);
  assert.ok(result.expiries[0].upper > result.spot);
  assert.ok(result.expiries[0].lower < result.spot);
  assert.ok(result.expiries[2].upper > result.expiries[0].upper);
});

test('options-based forecast rejects missing implied volatility instead of falling back to realized volatility', () => {
  assert.throws(
    () => expectedMove.buildExpectedMove(sampleBars(), 30),
    /日経225 VI/,
  );
});

const chartScript = readFileSync(
  new URL('../public/native-market-chart.js', import.meta.url),
  'utf8',
);
const chartHtml = readFileSync(
  new URL('../public/native-market-chart.html', import.meta.url),
  'utf8',
);

test('chart settings persist range, sigma and selected forecast horizon in origin localStorage', () => {
  assert.match(chartScript, /nikkei-market-chart-settings-v1/);
  assert.ok(chartScript.includes('window.localStorage.getItem(SETTINGS_KEY)'));
  assert.ok(chartScript.includes('window.localStorage.setItem(SETTINGS_KEY'));
  assert.ok(chartScript.includes('saved.range'));
  assert.match(chartScript, /'1mo','3mo','6mo','1y','2y','5y','10y'/);
  assert.match(chartScript, /\[30,90,180\]/);
  for (const days of [30, 90, 180]) assert.match(chartHtml, new RegExp('data-days="' + days + '"'));
  assert.match(chartHtml, /1か月/);
  assert.match(chartHtml, /3か月/);
  assert.match(chartHtml, /6か月/);
  assert.ok(chartScript.includes('saved.sigma'));
  assert.ok(chartScript.includes('saved.selectedDays'));
  assert.ok(chartScript.includes('selectedDays=point.days;saveSettings()'));
});
