import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseOpenInterestRows } from '../functions/api/market-open-interest.js';
import vm from 'node:vm';

const core = readFileSync(new URL('../public/native-market-chart-core.js', import.meta.url), 'utf8');
const context = {};
vm.runInNewContext(core, context);
const normalize = context.NikkeiVolatilityForecast.normalizeOpenInterest;

test('JPX open interest rows aggregate call and put positions across the nearest three expiries', () => {
  const rows = [
    ['202612', '残高', '行使価格', '残高'],
    ['202612', 100, 60000, 80],
    ['', 120, 60125, 90],
    ['', 80, 60250, 110],
    ['', 70, 60375, 60],
    ['', 50, 60500, 40],
    ['202701', 30, 60000, 20],
    ['', 25, 60125, 35],
    ['', 20, 60250, 15],
    ['', 15, 60375, 10],
    ['', 10, 60500, 5],
    ['202702', 5, 60000, 8],
    ['', 4, 60125, 3],
    ['', 3, 60250, 2],
    ['', 2, 60375, 1],
    ['', 1, 60500, 0],
    ['202703', 999, 60000, 999],
    ['', 999, 60125, 999],
    ['', 999, 60250, 999],
    ['', 999, 60375, 999],
    ['', 999, 60500, 999],
  ];
  const result = parseOpenInterestRows(rows);
  assert.deepEqual(result.expiryMonths, ['202612', '202701', '202702']);
  assert.equal(result.items.length, 5);
  assert.deepEqual(result.items[0], {
    strike: 60000,
    callOpenInterest: 135,
    putOpenInterest: 108,
    netDifference: 27,
  });
  assert.equal(result.items[1].netDifference, 21);
});

test('JPX open interest parser rejects incomplete worksheets rather than fabricating bars', () => {
  assert.throws(() => parseOpenInterestRows([['行使価格', '残高']]), /strike column/);
});

test('open interest normalization sorts strikes and derives the single-bar signed difference', () => {
  const result = normalize({
    source: 'JPX',
    sourceDate: '20261202',
    expiryMonths: ['202612', '202701', '202702'],
    items: [
      { strike: 60125, callOpenInterest: 100, putOpenInterest: 160, netDifference: 999 },
      { strike: 60000, callOpenInterest: 240, putOpenInterest: 80 },
      { strike: 60250, callOpenInterest: -1, putOpenInterest: 1 },
    ],
  });
  assert.equal(result.sourceDate, '20261202');
  assert.deepEqual(Array.from(result.items, (item) => item.strike), [60000, 60125]);
  assert.equal(result.items[0].netDifference, 160);
  assert.equal(result.items[1].netDifference, -60);
});

test('native chart requests JPX open interest and draws bars from a fixed zero origin to the left', () => {
  const chart = readFileSync(new URL('../public/native-market-chart.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../public/native-market-chart.html', import.meta.url), 'utf8');
  assert.match(chart, /market-open-interest/);
  assert.match(chart, /normalizeOpenInterest/);
  assert.match(chart, /oiOriginX-barWidth/);
  assert.match(chart, /netDifference>=0\?'#3985c8':'#e58b48'/);
  assert.match(html, /建玉差分・右端0/);
});
