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

function jpxRow(product, contract, strike, spot, callIv, putIv) {
  return [
    product, 'OOP', contract, String(strike), '',
    '131234567', '0000100.0000', '0000120.0000', '110.00',
    String(callIv), '141234567', '0000110.0000', '0000130.0000',
    '105.00', String(putIv), String(spot), '0.25',
  ].join(',');
}

function csv() {
  return [
    jpxRow('NK225MWE', '20261204', 60000, 60600, 0.28, 0.32),
    jpxRow('NK225E', '20261204', 60625, 60600, 0.24, 0.28),
    jpxRow('NK225E', '202612', 60625, 60600, 0.27, 0.31),
    jpxRow('TOPIXE', '202612', 60625, 60600, 0.4, 0.4),
  ].join('\n');
}

test('JPX parser keeps Nikkei 225 monthly and dated mini expirations only', () => {
  const rows = expectedMove.parseJpxOptionsCsv(csv(), '2026-12-01');
  assert.equal(rows.length, 3);
  assert.deepEqual(Array.from(rows, (row) => row.expiry), [
    '2026-12-04',
    '2026-12-04',
    '2026-12-11',
  ]);
  assert.equal(rows[0].spot, 60600);
  assert.equal(rows[0].iv, 0.3);
  assert.equal(rows[1].iv, 0.26);
  assert.equal(rows[2].iv, 0.29);
});

test('expected-move cone uses the lowest ATM IV across series sharing an expiry', () => {
  const result = expectedMove.buildExpectedMove(csv(), '2026-12-01', 30);
  assert.equal(result.spot, 60600);
  assert.equal(result.expiries.length, 2);
  assert.equal(result.expiries[0].expiry, '2026-12-04');
  assert.equal(result.expiries[0].days, 3);
  assert.ok(result.expiries[0].upper > result.spot);
  assert.ok(result.expiries[0].lower < result.spot);
  assert.equal(Object.hasOwn(result.expiries[0], 'iv'), false);
  assert.ok(result.expiries[1].upper > result.expiries[0].upper);
});

test('expected-move cone rejects missing or stale option data instead of inventing a range', () => {
  assert.throws(() => expectedMove.parseJpxOptionsCsv('', '2026-12-01'), /rows unavailable/);
  const stale = jpxRow('NK225E', '202612', 60625, 60600, 0.27, 0.31);
  assert.throws(
    () => expectedMove.buildExpectedMove(stale, '2026-12-12', 30),
    /rows unavailable/,
  );
});
