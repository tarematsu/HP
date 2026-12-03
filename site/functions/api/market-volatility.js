const NIKKEI_VI_URL = 'https://indexes.nikkei.co.jp/en/nkave/index/profile?cid=2&idx=nk225vi';

export function parseNikkeiVolatilityHtml(html) {
  const source = String(html || '');
  const heading = source.match(/<h1[^>]*>\s*Nikkei Stock Average Volatility Index\s*<\/h1>([\s\S]{0,1800})/i);
  if (!heading) throw new Error('Nikkei 225 VI heading not found');
  const text = heading[1]
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ');
  const valueMatch = text.match(/^\s*([0-9]{1,3}(?:\.[0-9]+)?)/);
  if (!valueMatch) throw new Error('Nikkei 225 VI value not found');
  const indexValue = Number(valueMatch[1]);
  if (!Number.isFinite(indexValue) || indexValue <= 0 || indexValue > 200) {
    throw new Error('Nikkei 225 VI value is outside the valid range');
  }
  const dateMatch = text.match(/([A-Za-z]{3})\/(\d{2})\/(\d{4})/);
  const month = dateMatch ? new Date(dateMatch[1] + ' 1, 2000 UTC').getUTCMonth() : null;
  const sourceDate = dateMatch ? new Date(Date.UTC(Number(dateMatch[3]), month, Number(dateMatch[2]))).toISOString().slice(0, 10) : null;
  return {
    ok: true,
    indexValue,
    annualizedVol: Number((indexValue / 100).toFixed(6)),
    sourceDate,
    source: 'Nikkei 225 VI (OSE Nikkei 225 option OTM prices; 30-day implied volatility)',
  };
}

export async function loadNikkeiVolatility(fetchImpl = fetch) {
  const response = await fetchImpl(NIKKEI_VI_URL, {
    headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0' },
  });
  if (!response.ok) throw new Error('Nikkei VI source returned HTTP ' + response.status);
  return parseNikkeiVolatilityHtml(await response.text());
}

function jsonResponse(payload, status = 200) {
  return Response.json(payload, {
    status,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, OPTIONS',
      'cache-control': status === 200 ? 'public, max-age=0, s-maxage=300' : 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

export async function onRequest(context) {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' } });
  }
  if (context.request.method !== 'GET') return jsonResponse({ ok: false, error: 'method-not-allowed' }, 405);
  try {
    return jsonResponse(await loadNikkeiVolatility());
  } catch (error) {
    console.error(JSON.stringify({
      event: 'market_nikkei_vi_failed',
      error: String(error?.message || error).slice(0, 300),
    }));
    return jsonResponse({ ok: false, error: 'nikkei-option-implied-volatility-unavailable' }, 502);
  }
}
