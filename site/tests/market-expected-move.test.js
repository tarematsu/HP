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
const expectedMove = context.NikkeiOptionsExpectedMove;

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

test('expected-move cone creates 1-week through 1-month one-sigma price bands', () => {
  const result = expectedMove.buildExpectedMove(sampleBars(), 30);
  assert.equal(result.expiries.length, 4);
  assert.deepEqual(
    Array.from(result.expiries, (point) => point.days),
    [7, 14, 21, 30],
  );
  assert.equal(result.expiries[0].targetDate, '2026-12-03');
  assert.ok(result.expiries[0].upper > result.spot);
  assert.ok(result.expiries[0].lower < result.spot);
  assert.ok(result.expiries[3].upper > result.expiries[0].upper);
});

test('realized-volatility forecast rejects insufficient history rather than inventing a range', () => {
  assert.throws(
    () => expectedMove.buildExpectedMove(sampleBars(18), 30),
    /終値データが不足/,
  );
});
