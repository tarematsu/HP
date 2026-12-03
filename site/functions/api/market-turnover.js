const SOURCE_URL = 'https://stock-marketdata.com/trading-value.html';

function cleanCell(value) {
  return String(value || '').replace(/<br\s*\/?\s*>/gi, ' ').replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, ' ').trim();
}
function numberCell(value) {
  const normalized = cleanCell(value).replace(/[,，\s]/g, '');
  if (!normalized || normalized === '-' || normalized === '－') return null;
  const number = Number(normalized);
  return Number.isFinite(number) && number >= 0 ? number : null;
}
export function parseTokyoMarketTurnoverHtml(html) {
  const rows = [];
  for (const match of String(html || '').matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = Array.from(match[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi), cell => cleanCell(cell[1]));
    if (cells.length < 8) continue;
    const dateMatch = cells[0].match(/(20\d{2})年\s*(\d{1,2})月\s*(\d{1,2})日/);
    if (!dateMatch) continue;
    const values = [numberCell(cells[1]), numberCell(cells[4]), numberCell(cells[7])];
    if (values.some(value => value == null)) continue;
    const date = dateMatch[1] + '-' + dateMatch[2].padStart(2, '0') + '-' + dateMatch[3].padStart(2, '0');
    rows.push({ date, prime: values[0], standard: values[1], growth: values[2],
      value: Number(((values[0] + values[1] + values[2]) / 1000000).toFixed(4)) });
  }
  const unique = new Map(rows.map(item => [item.date, item]));
  const items = Array.from(unique.values()).sort((a,b) => a.date.localeCompare(b.date)).slice(-250);
  if (!items.length) throw new Error('Tokyo Stock Exchange turnover rows not found');
  return { ok: true, source: '株式マーケットデータ（JPX公表値を掲載）', sourceUrl: SOURCE_URL,
    unit: 'JPY trillion', items, latest: items[items.length - 1] };
}
export async function loadTokyoMarketTurnover(fetchImpl = fetch) {
  const response = await fetchImpl(SOURCE_URL, { headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error('Tokyo turnover source returned HTTP ' + response.status);
  return parseTokyoMarketTurnoverHtml(await response.text());
}
function jsonResponse(payload, status = 200) {
  return Response.json(payload, { status, headers: {
    'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, OPTIONS',
    'cache-control': status === 200 ? 'public, max-age=0, s-maxage=900' : 'no-store',
    'x-content-type-options': 'nosniff',
  }});
}
export async function onRequest(context) {
  if (context.request.method === 'OPTIONS') return new Response(null, { status: 204,
    headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' } });
  if (context.request.method !== 'GET') return jsonResponse({ ok: false, error: 'method-not-allowed' }, 405);
  try { return jsonResponse(await loadTokyoMarketTurnover()); }
  catch (error) {
    console.error(JSON.stringify({ event: 'market_tokyo_turnover_failed', error: String(error?.message || error).slice(0,300) }));
    return jsonResponse({ ok: false, error: 'tokyo-market-turnover-unavailable' }, 502);
  }
}