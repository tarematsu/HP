import assert from 'node:assert/strict';
import test from 'node:test';

import {
  loadNikkeiIndex,
  onRequest,
  parseYahooOhlcBars,
} from '../functions/api/market-index.js';

function yahooPayload(count = 24) {
  const timestamp = [], open = [], high = [], low = [], close = [];
  const start = Math.floor(Date.parse('2026-12-01T00:00:00Z') / 1000);
  for (let index = 0; index < count; index += 1) {
    timestamp.push(start + index * 3600);
    open.push(60000 + index * 10);
    high.push(60100 + index * 10);
    low.push(59900 + index * 10);
    close.push(60050 + index * 10);
  }
  return { chart: { result: [{
    timestamp,
    indicators: { quote: [{ open, high, low, close }] },
  }] } };
}

test('Yahoo parser returns valid Nikkei hourly OHLC and skips incomplete bars', () => {
  const payload = yahooPayload();
  payload.chart.result[0].indicators.quote[0].close[3] = null;
  payload.chart.result[0].indicators.quote[0].open[4] = null;
  const bars = parseYahooOhlcBars(payload);
  assert.equal(bars.length, 22);
  assert.equal(bars[0].close, 60050);
});

test('index loader fetches hourly Nikkei data without fund comparison data', async () => {
  const calls = [];
  const fetchImpl = async (input) => {
    calls.push(String(input));
    return Response.json(yahooPayload());
  };
  const result = await loadNikkeiIndex('3mo', {
    now: new Date('2026-12-03T00:00:00.000Z'),
    fetchImpl,
  });
  assert.equal(result.ok, true);
  assert.equal(result.range, '3mo');
  assert.equal(result.indexHourly.length, 24);
  assert.equal(Object.hasOwn(result, 'fundNav'), false);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /range=3mo/);
});

test('all multi-year Nikkei chart ranges use daily OHLC data', async () => {
  for (const range of ['1y', '2y', '5y', '10y']) {
    const calls = [];
    const fetchImpl = async (input) => { calls.push(String(input)); return Response.json(yahooPayload(260)); };
    const result = await loadNikkeiIndex(range, { fetchImpl });
    assert.equal(result.ok, true);
    assert.equal(result.range, range);
    assert.equal(result.interval, '1d');
    assert.equal(result.indexDaily.length, 260);
    assert.equal(Object.hasOwn(result, 'indexHourly'), false);
    assert.match(calls[0], new RegExp('range=' + range + '&interval=1d'));
  }
});

test('index endpoint supports CORS preflight and rejects non-GET requests', async () => {
  const options = await onRequest({
    request: new Request('https://example.test/api/market-index', { method: 'OPTIONS' }),
  });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get('access-control-allow-origin'), '*');
  const post = await onRequest({
    request: new Request('https://example.test/api/market-index', { method: 'POST' }),
  });
  assert.equal(post.status, 405);
});

// Regression suite is also run against the post-SQLite-fix main branch.
