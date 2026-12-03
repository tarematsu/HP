import assert from 'node:assert/strict';
import test from 'node:test';

import {
  loadNikkeiVolatility,
  onRequest,
  parseNikkeiVolatilityHtml,
} from '../functions/api/market-volatility.js';

const fixture = `<!doctype html><html><body>
<h1>Nikkei Stock Average Volatility Index</h1>
<div class="value">31.25</div>
<div class="change">-5.59% -1.85 Dec/02/2026(15:50)</div>
</body></html>`;

test('Nikkei VI parser extracts the official 30-day options-implied volatility', () => {
  const result = parseNikkeiVolatilityHtml(fixture);
  assert.equal(result.ok, true);
  assert.equal(result.indexValue, 31.25);
  assert.equal(result.annualizedVol, 0.3125);
  assert.equal(result.sourceDate, '2026-12-02');
  assert.match(result.source, /OSE Nikkei 225 option OTM prices/);
});

test('Nikkei VI parser rejects missing or invalid source values', () => {
  assert.throws(() => parseNikkeiVolatilityHtml('<h1>Other index</h1>'), /heading not found/);
  assert.throws(() => parseNikkeiVolatilityHtml('<h1>Nikkei Stock Average Volatility Index</h1>n/a'), /value not found/);
});

test('Nikkei VI loader fetches the official Nikkei index profile', async () => {
  let requested = '';
  const result = await loadNikkeiVolatility(async (url) => {
    requested = String(url);
    return new Response(fixture, { status: 200, headers: { 'content-type': 'text/html' } });
  });
  assert.equal(result.indexValue, 31.25);
  assert.match(requested, /idx=nk225vi/);
});

test('Nikkei VI endpoint supports preflight and rejects non-GET requests', async () => {
  const options = await onRequest({
    request: new Request('https://example.test/api/market-volatility', { method: 'OPTIONS' }),
  });
  assert.equal(options.status, 204);
  const post = await onRequest({
    request: new Request('https://example.test/api/market-volatility', { method: 'POST' }),
  });
  assert.equal(post.status, 405);
});
