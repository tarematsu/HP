import assert from 'node:assert/strict';
import test from 'node:test';

import {
  loadMarket43Bull,
  onRequest,
  parseRakutenFundRows,
  parseYahooHourlyBars,
} from '../functions/api/market-43bull.js';

function rakutenRow(date, nav) {
  const [year, month, day] = date.split('-').map(Number);
  return '<tr><td>' + year + '年' + month + '月' + day + '日</td><td>' +
    nav.toLocaleString('en-US') + '.00円</td><td>+100円</td></tr>';
}

function businessDates(start, count) {
  const result = [];
  const date = new Date(start + 'T00:00:00Z');
  while (result.length < count) {
    const day = date.getUTCDay();
    if (day !== 0 && day !== 6) result.push(date.toISOString().slice(0, 10));
    date.setUTCDate(date.getUTCDate() - 1);
  }
  return result;
}

function fundPage(dates, offset) {
  return '<html><table><tbody>' + dates.map((date, index) =>
    rakutenRow(date, 50000 + offset + index * 100)).join('') + '</tbody></table></html>';
}

function yahooPayload(count = 30) {
  const timestamp = [], open = [], high = [], low = [], close = [];
  const start = Math.floor(Date.parse('2026-11-30T00:00:00Z') / 1000);
  for (let index = 0; index < count; index += 1) {
    timestamp.push(start + index * 3600);
    open.push(50000 + index * 10);
    high.push(50100 + index * 10);
    low.push(49900 + index * 10);
    close.push(50050 + index * 10);
  }
  return { chart: { result: [{
    timestamp,
    indicators: { quote: [{ open, high, low, close }] },
  }] } };
}

test('Rakuten NAV parser extracts official daily rows and ignores headers', () => {
  const rows = parseRakutenFundRows(
    '<table><tr><th>年月日</th><th>基準価額</th></tr>' +
    rakutenRow('2026-12-02', 58417) +
    rakutenRow('2026-12-01', 56872) +
    '</table>',
  );
  assert.deepEqual(rows, [
    { date: '2026-12-02', nav: 58417 },
    { date: '2026-12-01', nav: 56872 },
  ]);
});

test('Yahoo hourly parser skips null bars and returns valid OHLC only', () => {
  const payload = yahooPayload(22);
  payload.chart.result[0].indicators.quote[0].close[2] = null;
  const bars = parseYahooHourlyBars(payload);
  assert.equal(bars.length, 21);
  assert.equal(bars[0].close, 50050);
  assert.equal(bars[2].time, payload.chart.result[0].timestamp[3]);
});

test('market loader paginates Rakuten history and fetches Nikkei hourly bars', async () => {
  const firstDates = businessDates('2026-12-02', 20);
  const secondDates = businessDates('2026-11-04', 20);
  const calls = [];
  const fetchImpl = async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    if (url.hostname.includes('finance.yahoo.com')) {
      return Response.json(yahooPayload());
    }
    const date = url.searchParams.get('date');
    return new Response(
      date === '2026 12 3' ? fundPage(firstDates, 0) : fundPage(secondDates, 2000),
      { status: 200, headers: { 'content-type': 'text/html' } },
    );
  };
  const payload = await loadMarket43Bull('1mo', {
    now: new Date('2026-12-03T00:00:00.000Z'),
    fetchImpl,
  });
  assert.equal(payload.ok, true);
  assert.equal(payload.range, '1mo');
  assert.ok(payload.fundNav.length >= 20);
  assert.equal(payload.indexHourly.length, 30);
  assert.equal(calls.filter((url) => url.hostname.includes('rakuten-sec.co.jp')).length, 2);
  assert.equal(payload.sources.fund, 'Rakuten Securities official historical NAV');
});

test('market endpoint supports CORS preflight and rejects non-GET requests', async () => {
  const options = await onRequest({ request: new Request('https://example.test/api/market-43bull', { method: 'OPTIONS' }) });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get('access-control-allow-origin'), '*');
  const post = await onRequest({ request: new Request('https://example.test/api/market-43bull', { method: 'POST' }) });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('access-control-allow-origin'), '*');
});
