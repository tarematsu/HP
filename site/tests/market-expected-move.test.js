import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildExpectedMove,
  loadExpectedMove,
  onRequest,
  parseJpxOptionsCsv,
} from '../functions/api/market-expected-move.js';

function jpxRow(product, contract, strike, spot, callIv, putIv) {
  return [
    product, 'OOP', contract, String(strike), '',
    '131234567', '0000100.0000', '0000120.0000', '110.00',
    String(callIv), '141234567', '0000110.0000', '0000130.0000',
    '105.00', String(putIv), String(spot), '0.25',
  ].join(',');
}

function csv(date = '2026-12-01') {
  return [
    jpxRow('NK225MWE', '20261204', 60000, 60600, 0.28, 0.32),
    jpxRow('NK225E', '20261204', 60625, 60600, 0.24, 0.28),
    jpxRow('NK225E', '202612', 60625, 60600, 0.27, 0.31),
    jpxRow('TOPIXE', '202612', 60625, 60600, 0.4, 0.4),
  ].join('\n');
}

test('JPX parser keeps Nikkei 225 monthly and dated mini expirations only', () => {
  const rows = parseJpxOptionsCsv(csv(), '2026-12-01');
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((row) => row.expiry), ['2026-12-04', '2026-12-11']);
  assert.equal(rows[0].spot, 60600);
  assert.equal(rows[0].iv, 0.3);
  assert.equal(rows[1].iv, 0.26);
  assert.equal(rows[2].iv, 0.29);
});

test('expected-move points use ATM IV, actual expiry dates and square-root-of-time scaling', () => {
  const rows = parseJpxOptionsCsv(csv(), '2026-12-01');
  const result = buildExpectedMove(rows, '2026-12-01', { horizonDays: 90 });
  assert.equal(result.spot, 60600);
  assert.equal(result.expiries.length, 2);
  assert.equal(result.expiries[0].days, 3);
  assert.equal(result.expiries[0].iv, 0.26);
  assert.ok(result.expiries[0].upper > result.spot);
  assert.ok(result.expiries[0].lower < result.spot);
  assert.ok(result.expiries[1].upper > result.expiries[0].upper);
});

test('loader skips unpublished JPX dates and returns derived cone data without option-chain rows', async () => {
  const calls = [];
  const fetchImpl = async (input) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    if (url.pathname.endsWith('ose20261203tp.csv') || url.pathname.endsWith('ose20261202tp.csv')) {
      return new Response('not published', { status: 404 });
    }
    return new Response(new TextEncoder().encode(csv()), {
      status: 200,
      headers: { 'content-type': 'text/csv' },
    });
  };
  const result = await loadExpectedMove({
    now: new Date('2026-12-03T00:00:00.000Z'),
    fetchImpl,
    horizonDays: 90,
  });
  assert.equal(result.ok, true);
  assert.equal(result.sourceDate, '2026-12-01');
  assert.equal(result.expiries.length, 2);
  assert.equal(Object.hasOwn(result, 'options'), false);
  assert.equal(Object.hasOwn(result.expiries[0], 'iv'), false);
  assert.equal(calls.length, 3);
});

test('expected-move endpoint supports CORS preflight and rejects non-GET requests', async () => {
  const options = await onRequest({
    request: new Request('https://example.test/api/market-expected-move', { method: 'OPTIONS' }),
  });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get('access-control-allow-origin'), '*');
  const post = await onRequest({
    request: new Request('https://example.test/api/market-expected-move', { method: 'POST' }),
  });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('access-control-allow-origin'), '*');
});
