const INDEX_SYMBOL = '^N225';
const RANGE_DAYS = Object.freeze({ '1mo': 30, '3mo': 90, '6mo': 180, '1y': 365, '2y': 730, '5y': 1825, '10y': 3650 });

export function parseYahooHourlyBars(payload) {
  const result = payload?.chart?.result?.[0];
  const timestamps = result?.timestamp;
  const quote = result?.indicators?.quote?.[0];
  if (!Array.isArray(timestamps) || !quote) {
    throw new Error(payload?.chart?.error?.description || 'Nikkei hourly data unavailable');
  }
  const bars = [];
  for (let index = 0; index < timestamps.length; index += 1) {
    const time = Number(timestamps[index]);
    const rawValues = [quote.open?.[index], quote.high?.[index], quote.low?.[index], quote.close?.[index]];
    if (rawValues.some((value) => value == null)) continue;
    const values = rawValues.map(Number);
    if (values.some((value) => !Number.isFinite(value)) || !Number.isFinite(time) || values[3] <= 0) continue;
    bars.push({ time, open: values[0], high: values[1], low: values[2], close: values[3] });
  }
  if (bars.length < 20) throw new Error('Nikkei hourly history is incomplete');
  return bars;
}

async function fetchNikkeiBars(range, interval, fetchImpl) {
  let lastError;
  for (const host of ['query1.finance.yahoo.com', 'query2.finance.yahoo.com']) {
    const url = 'https://' + host + '/v8/finance/chart/' + encodeURIComponent(INDEX_SYMBOL)
      + '?range=' + range + '&interval=' + interval + '&includePrePost=false';
    try {
      const response = await fetchImpl(url, {
        headers: {
          accept: 'application/json',
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
        },
      });
      if (!response.ok) throw new Error('Yahoo chart source returned HTTP ' + response.status);
      return parseYahooHourlyBars(await response.json());
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('Nikkei hourly data unavailable');
}

export async function loadNikkeiIndex(range = '6mo', options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const selectedRange = RANGE_DAYS[range] ? range : '6mo';
  const daily = RANGE_DAYS[selectedRange] > 180;
  const bars = await fetchNikkeiBars(selectedRange, daily ? '1d' : '1h', fetchImpl);
  return {
    ok: true,
    range: selectedRange,
    interval: daily ? '1d' : '1h',
    generatedAt: (options.now || new Date()).toISOString(),
    ...(daily ? { indexDaily: bars } : { indexHourly: bars }),
    source: 'Yahoo Finance chart endpoint (unofficial)',
  };
}

function jsonResponse(payload, status = 200) {
  return Response.json(payload, {
    status,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, OPTIONS',
      'access-control-allow-headers': 'content-type',
      'cache-control': status === 200 ? 'public, max-age=0, s-maxage=300' : 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

export async function onRequest(context) {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, OPTIONS',
        'access-control-allow-headers': 'content-type',
        'cache-control': 'no-store',
      },
    });
  }
  if (context.request.method !== 'GET') return jsonResponse({ ok: false, error: 'method-not-allowed' }, 405);
  const range = new URL(context.request.url).searchParams.get('range') || '6mo';
  try {
    return jsonResponse(await loadNikkeiIndex(range));
  } catch (error) {
    console.error(JSON.stringify({
      event: 'market_nikkei_index_failed',
      range,
      error: String(error?.message || error).slice(0, 300),
    }));
    return jsonResponse({ ok: false, error: 'nikkei-index-unavailable' }, 502);
  }
}
