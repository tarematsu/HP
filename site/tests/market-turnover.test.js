import assert from 'node:assert/strict';
import test from 'node:test';
import { parseTokyoMarketTurnoverHtml } from '../functions/api/market-turnover.js';

test('Tokyo market turnover combines three markets and converts 百万円 to 兆円', () => {
  const html = '<table><tr><th>date</th><th>Prime</th><th>diff</th><th>pct</th><th>Standard</th><th>diff</th><th>pct</th><th>Growth</th></tr>'
    + '<tr><td>2026年12月3日</td><td>8,680,029</td><td>-23,983</td><td>-0.28%</td><td>140,542</td><td>-24,644</td><td>-14.92%</td><td>179,053</td></tr></table>';
  const result = parseTokyoMarketTurnoverHtml(html);
  assert.equal(result.items.length, 1);
  assert.equal(result.latest.date, '2026-12-03');
  assert.equal(result.latest.value, 8.9996);
  assert.equal(result.latest.prime, 8680029);
  assert.equal(result.latest.standard, 140542);
  assert.equal(result.latest.growth, 179053);
});
test('Tokyo market turnover rejects pages without dated market rows', () => {
  assert.throws(() => parseTokyoMarketTurnoverHtml('<table><tr><td>no data</td></tr></table>'));
});
