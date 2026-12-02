const JPX_OPTIONS_URL = 'https://www.jpx.co.jp/automation/markets/derivatives/option-price/files/ose{date}tp.csv';

function jstDate(date = new Date()) {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function dateKey(date) {
  return date.replaceAll('-', '');
}

function shiftDate(date, days) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function secondFriday(contractMonth) {
  const year = Number(contractMonth.slice(0, 4));
  const month = Number(contractMonth.slice(4, 6));
  const first = new Date(Date.UTC(year, month - 1, 1));
  const firstFriday = 1 + ((5 - first.getUTCDay() + 7) % 7);
  return year + '-' + String(month).padStart(2, '0') + '-' + String(firstFriday + 7).padStart(2, '0');
}

function expiryFromContract(contractMonth) {
  if (/^\d{8}$/.test(contractMonth)) {
    return contractMonth.slice(0, 4) + '-' + contractMonth.slice(4, 6) + '-' + contractMonth.slice(6, 8);
  }
  if (/^\d{6}$/.test(contractMonth)) return secondFriday(contractMonth);
  return null;
}

function numeric(value) {
  const result = Number(String(value ?? '').trim());
  return Number.isFinite(result) ? result : null;
}

export function parseJpxOptionsCsv(csv, sourceDate) {
  const lines = String(csv || '').replace(/^\uFEFF/, '').split(/\r?\n/);
  const rows = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const columns = line.split(',');
    if (columns.length < 17) continue;
    const product = String(columns[0] || '').trim();
    if (product !== 'NK225E' && product !== 'NK225MWE') continue;
    const contractMonth = String(columns[2] || '').trim();
    const expiry = expiryFromContract(contractMonth);
    const strike = numeric(columns[3]);
    const callIv = numeric(columns[9]);
    const putIv = numeric(columns[14]);
    // In the current JPX CSV layout, BaseVolatility (column 16) carries
    // the Nikkei 225 close; Delta (column 17) carries the base volatility.
    const spot = numeric(columns[15]);
    if (!expiry || expiry <= sourceDate || !strike || !spot || spot < 1000) continue;
    const validIvs = [callIv, putIv].filter((value) => value !== null && value >= 0.03 && value <= 3);
    if (!validIvs.length) continue;
    rows.push({
      product,
      expiry,
      strike,
      spot,
      iv: Number((validIvs.reduce((sum, value) => sum + value, 0) / validIvs.length).toFixed(4)),
    });
  }
  if (!rows.length) throw new Error('JPX Nikkei option rows unavailable');
  return rows;
}

export function buildExpectedMove(rows, sourceDate, options = {}) {
  const horizonDays = Math.max(7, Math.min(365, Number(options.horizonDays) || 30));
  const spotValues = rows.map((row) => row.spot).filter((value) => Number.isFinite(value) && value > 0);
  if (!spotValues.length) throw new Error('Nikkei spot reference unavailable');
  const spot = spotValues[0];
  const byExpiry = new Map();
  for (const row of rows) {
    if (row.expiry <= sourceDate) continue;
    const days = Math.round((Date.parse(row.expiry + 'T00:00:00Z') - Date.parse(sourceDate + 'T00:00:00Z')) / 86400000);
    if (days <= 0 || days > horizonDays) continue;
    if (!byExpiry.has(row.expiry)) byExpiry.set(row.expiry, []);
    byExpiry.get(row.expiry).push(row);
  }
  const expiries = [];
  for (const [expiry, contracts] of byExpiry) {
    const rowsBySeries = new Map();
    for (const row of contracts) {
      if (!rowsBySeries.has(row.product)) rowsBySeries.set(row.product, []);
      rowsBySeries.get(row.product).push(row);
    }
    const seriesAtmIvs = [];
    for (const seriesRows of rowsBySeries.values()) {
      const nearestStrike = Math.min(...seriesRows.map((row) => Math.abs(row.strike - spot)));
      const atmRows = seriesRows.filter((row) => Math.abs(row.strike - spot) <= nearestStrike + 0.001);
      seriesAtmIvs.push(Math.min(...atmRows.map((row) => row.iv)));
    }
    // Match TradingView's duplicate-expiration handling: retain the lowest ATM IV across series.
    const iv = Math.min(...seriesAtmIvs);
    const days = Math.round((Date.parse(expiry + 'T00:00:00Z') - Date.parse(sourceDate + 'T00:00:00Z')) / 86400000);
    const move = spot * iv * Math.sqrt(days / 365);
    expiries.push({
      expiry,
      days,
      iv: Number(iv.toFixed(4)),
      upper: Number((spot + move).toFixed(2)),
      lower: Number((spot - move).toFixed(2)),
    });
  }
  expiries.sort((a, b) => a.expiry.localeCompare(b.expiry));
  if (!expiries.length) throw new Error('No listed Nikkei option expirations within the selected horizon');
  return { sourceDate, spot, expiries };
}

async function fetchLatestJpxOptions(now, fetchImpl) {
  const today = jstDate(now);
  for (let offset = 0; offset <= 10; offset += 1) {
    const candidate = shiftDate(today, -offset);
    const weekday = new Date(candidate + 'T00:00:00Z').getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    const url = JPX_OPTIONS_URL.replace('{date}', dateKey(candidate));
    try {
      const response = await fetchImpl(url, {
        headers: {
          accept: 'text/csv,text/plain,*/*',
          referer: 'https://www.jpx.co.jp/markets/derivatives/option-price/',
          'user-agent': 'Mozilla/5.0 (compatible; NativeMarketChart/1.0)',
        },
      });
      if (!response.ok) continue;
      const bytes = await response.arrayBuffer();
      const csv = new TextDecoder('shift_jis').decode(bytes);
      const rows = parseJpxOptionsCsv(csv, candidate);
      return { date: candidate, rows };
    } catch {
      // JPX does not publish files on weekends, holidays or before its daily update.
    }
  }
  throw new Error('Latest JPX Nikkei options file unavailable');
}

function jsonResponse(payload, status = 200) {
  return Response.json(payload, {
    status,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, OPTIONS',
      'access-control-allow-headers': 'content-type',
      'cache-control': status === 200 ? 'public, max-age=0, s-maxage=1800' : 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

export async function loadExpectedMove(options = {}) {
  const now = options.now || new Date();
  const fetchImpl = options.fetchImpl || fetch;
  const horizonDays = Math.max(7, Math.min(365, Number(options.horizonDays) || 90));
  const { date, rows } = await fetchLatestJpxOptions(now, fetchImpl);
  const cone = buildExpectedMove(rows, date, { horizonDays });
  return {
    ok: true,
    sourceDate: cone.sourceDate,
    spot: cone.spot,
    expiries: cone.expiries.map(({ expiry, days, upper, lower }) => ({ expiry, days, upper, lower })),
    horizonDays,
    standardDeviation: 1,
    source: 'JPX Nikkei 225 options theoretical-price CSV',
    sourceType: 'daily settlement snapshot; not real-time',
    generatedAt: now.toISOString(),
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
  if (context.request.method !== 'GET') return jsonResponse({ ok: false, error: 'method-not-allowed' }, 405);
  try {
    const url = new URL(context.request.url);
    const horizonDays = Math.min(365, Math.max(7, Number(url.searchParams.get('horizon') || 30)));
    return jsonResponse(await loadExpectedMove({ horizonDays }));
  } catch (error) {
    console.error(JSON.stringify({
      event: 'market_expected_move_failed',
      error: String(error?.message || error).slice(0, 300),
    }));
    return jsonResponse({ ok: false, error: 'expected-move-unavailable' }, 502);
  }
}
