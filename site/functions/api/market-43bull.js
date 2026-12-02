const FUND_HISTORY_URL = 'https://www.rakuten-sec.co.jp/web/fund/detail/price.html';
const FUND_CODE = 'JP90C000CCD0';
const INDEX_SYMBOL = '^N225';
const RANGE_DAYS = Object.freeze({ '1mo': 30, '3mo': 90, '6mo': 180 });

function jstDateString(date = new Date()) {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function shiftDate(dateString, days) {
  const date = new Date(dateString + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dateQueryValue(dateString) {
  const [year, month, day] = dateString.split('-').map(Number);
  return year + ' ' + month + ' ' + day;
}

function cellText(value) {
  return String(value || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&yen;|&#165;/gi, '円')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseRakutenFundRows(html) {
  const rows = [];
  const seen = new Set();
  const tableRows = String(html || '').matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi);
  for (const match of tableRows) {
    const cells = [...match[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)]
      .map((cell) => cellText(cell[1]));
    if (cells.length < 2) continue;
    const dateMatch = cells[0].match(/(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/);
    const navMatch = cells[1].match(/([\d,]+(?:\.\d+)?)/);
    if (!dateMatch || !navMatch) continue;
    const date = dateMatch[1] + '-' + dateMatch[2].padStart(2, '0') + '-' + dateMatch[3].padStart(2, '0');
    const nav = Number(navMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(nav) || nav <= 0 || seen.has(date)) continue;
    seen.add(date);
    rows.push({ date, nav });
  }
  return rows;
}

export function parseYahooHourlyBars(payload) {
  const result = payload?.chart?.result?.[0];
  const timestamps = result?.timestamp;
  const quote = result?.indicators?.quote?.[0];
  if (!Array.isArray(timestamps) || !quote) {
    throw new Error(payload?.chart?.error?.description || 'Nikkei hourly data unavailable');
  }
  const bars = [];
  for (let index = 0; index < timestamps.length; index += 1) {
    const rawOpen = quote.open?.[index];
    const rawHigh = quote.high?.[index];
    const rawLow = quote.low?.[index];
    const rawClose = quote.close?.[index];
    const time = Number(timestamps[index]);
    if ([rawOpen, rawHigh, rawLow, rawClose].some((value) => value == null)) continue;
    const open = Number(rawOpen);
    const high = Number(rawHigh);
    const low = Number(rawLow);
    const close = Number(rawClose);
    if (![time, open, high, low, close].every(Number.isFinite) || close <= 0) continue;
    bars.push({ time, open, high, low, close });
  }
  if (bars.length < 20) throw new Error('Nikkei hourly history is incomplete');
  return bars;
}

async function fetchFundHistory(rangeDays, now, fetchImpl) {
  const cutoff = shiftDate(jstDateString(now), -rangeDays);
  let cursor = jstDateString(now);
  const values = new Map();
  const maxPages = Math.ceil(rangeDays / 20) + 3;
  let previousOldest = '';
  for (let page = 0; page < maxPages; page += 1) {
    const url = new URL(FUND_HISTORY_URL);
    url.searchParams.set('Code', FUND_CODE);
    url.searchParams.set('action', 'price');
    url.searchParams.set('date', dateQueryValue(cursor));
    url.searchParams.set('fundStart', '2015/10/07');
    const response = await fetchImpl(url, {
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      },
    });
    if (!response.ok) throw new Error('Rakuten NAV source returned HTTP ' + response.status);
    const rows = parseRakutenFundRows(await response.text());
    if (!rows.length) throw new Error('Rakuten NAV history could not be parsed');
    for (const row of rows) values.set(row.date, row.nav);
    const oldest = rows.reduce((value, row) => row.date < value ? row.date : value, rows[0].date);
    if (oldest <= cutoff || oldest === previousOldest) break;
    previousOldest = oldest;
    cursor = shiftDate(oldest, -1);
  }
  const series = [...values.entries()]
    .filter(([date]) => date >= cutoff)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, nav]) => ({ date, nav }));
  if (series.length < 10) throw new Error('Rakuten NAV history returned too few observations');
  return series;
}

async function fetchNikkeiHourly(range, fetchImpl) {
  const encodedSymbol = encodeURIComponent(INDEX_SYMBOL);
  let lastError;
  for (const host of ['query1.finance.yahoo.com', 'query2.finance.yahoo.com']) {
    const url = 'https://' + host + '/v8/finance/chart/' + encodedSymbol
      + '?range=' + range + '&interval=1h&includePrePost=false';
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

export async function loadMarket43Bull(range, options = {}) {
  const now = options.now || new Date();
  const fetchImpl = options.fetchImpl || fetch;
  const rangeDays = RANGE_DAYS[range] || RANGE_DAYS['6mo'];
  const [fundNav, indexHourly] = await Promise.all([
    fetchFundHistory(rangeDays, now, fetchImpl),
    fetchNikkeiHourly(range || '6mo', fetchImpl),
  ]);
  return {
    ok: true,
    range: RANGE_DAYS[range] ? range : '6mo',
    generatedAt: now.toISOString(),
    fundNav,
    indexHourly,
    sources: {
      fund: 'Rakuten Securities official historical NAV',
      index: 'Yahoo Finance chart endpoint (unofficial)',
    },
  };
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
  if (context.request.method !== 'GET') {
    return jsonResponse({ ok: false, error: 'method-not-allowed' }, 405);
  }
  const url = new URL(context.request.url);
  const requestedRange = url.searchParams.get('range');
  const range = RANGE_DAYS[requestedRange] ? requestedRange : '6mo';
  try {
    return jsonResponse(await loadMarket43Bull(range));
  } catch (error) {
    console.error(JSON.stringify({
      event: 'market_43bull_fetch_failed',
      range,
      error: String(error?.message || error).slice(0, 300),
    }));
    return jsonResponse({ ok: false, error: 'market-data-unavailable' }, 502);
  }
}
