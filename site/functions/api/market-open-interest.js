const JPX_BASE = 'https://www.jpx.co.jp/markets/derivatives/trading-volume/tvdivq00000014nn-att/';
const FILE_PATTERNS = [
  (date) => date + 'open_interest.xlsx',
  (date) => date + '_market_data_whole_day.xlsx',
  (date) => date + '_market_data_daytime.xlsx',
];

function xmlDecode(value) {
  return String(value || '').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity) => {
    if (entity[0] === '#') {
      const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[entity.toLowerCase()] || '';
  });
}

function zipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (offset) => view.getUint16(offset, true);
  const u32 = (offset) => view.getUint32(offset, true);
  let end = -1;
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65557); offset -= 1) {
    if (u32(offset) === 0x06054b50) { end = offset; break; }
  }
  if (end < 0) throw new Error('JPX Excel ZIP directory not found');
  const count = u16(end + 10);
  let cursor = u32(end + 16);
  const entries = new Map();
  for (let index = 0; index < count; index += 1) {
    if (u32(cursor) !== 0x02014b50) throw new Error('Invalid JPX Excel ZIP directory');
    const method = u16(cursor + 10);
    const compressedSize = u32(cursor + 20);
    const nameLength = u16(cursor + 28);
    const extraLength = u16(cursor + 30);
    const commentLength = u16(cursor + 32);
    const localOffset = u32(cursor + 42);
    const name = new TextDecoder().decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    entries.set(name, { method, compressedSize, localOffset });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function readZipEntry(bytes, entries, name) {
  const entry = entries.get(name);
  if (!entry) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.localOffset;
  if (view.getUint32(offset, true) !== 0x04034b50) throw new Error('Invalid JPX Excel ZIP entry');
  const nameLength = view.getUint16(offset + 26, true);
  const extraLength = view.getUint16(offset + 28, true);
  const start = offset + 30 + nameLength + extraLength;
  const compressed = bytes.slice(start, start + entry.compressedSize);
  if (entry.method === 0) return compressed;
  if (entry.method !== 8 || typeof DecompressionStream !== 'function') throw new Error('Unsupported JPX Excel compression');
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function xmlText(bytes) {
  return new TextDecoder('utf-8').decode(bytes);
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  return Array.from(xml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g), (match) =>
    Array.from(match[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g), (part) => xmlDecode(part[1])).join(''),
  );
}

function columnIndex(reference) {
  const letters = String(reference || '').match(/^[A-Z]+/i)?.[0]?.toUpperCase() || '';
  let result = 0;
  for (const letter of letters) result = result * 26 + letter.charCodeAt(0) - 64;
  return result - 1;
}

function parseWorksheetRows(xml, sharedStrings) {
  const rows = [];
  for (const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cellMatch[1];
      const ref = attrs.match(/\br="([^"]+)"/)?.[1];
      const type = attrs.match(/\bt="([^"]+)"/)?.[1] || '';
      const index = columnIndex(ref);
      if (index < 0) continue;
      const value = cellMatch[2].match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let parsed = value == null ? '' : xmlDecode(value);
      if (type === 's' && value != null) parsed = sharedStrings[Number(value)] ?? '';
      else if (type === 'inlineStr') parsed = xmlDecode((cellMatch[2].match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/)?.[1]) || '');
      else if (type !== 'str' && value != null && parsed.trim() !== '' && Number.isFinite(Number(parsed))) parsed = Number(parsed);
      row[index] = parsed;
    }
    rows.push(row);
  }
  return rows;
}

function isStrikeValue(value) {
  const number = numericValue(value);
  return number != null && number >= 10000 && number <= 100000 && number % 25 === 0;
}

function parseMonth(value) {
  const match = String(value ?? '').match(/^(20\d{2})\/?(0[1-9]|1[0-2])$/);
  return match ? match[1] + match[2] : null;
}

function numericValue(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value ?? '').replace(/[,，\s]/g, '');
  if (!text || text === '-' || text === '－') return 0;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

export function parseOpenInterestRows(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('JPX options worksheet is empty');
  const width = Math.max(...rows.map((row) => row?.length || 0));
  let strikeColumn = -1;
  let strikeStart = -1;
  let bestRun = 0;
  for (let column = 0; column < width; column += 1) {
    let run = 0;
    let first = -1;
    for (let index = 0; index < rows.length; index += 1) {
      const value = numericValue(rows[index]?.[column]);
      if (isStrikeValue(value)) {
        if (run === 0) first = index;
        run += 1;
        if (run > bestRun) { bestRun = run; strikeColumn = column; strikeStart = first; }
      } else run = 0;
    }
  }
  if (strikeColumn < 0 || bestRun < 5) throw new Error('JPX options strike column not found');

  let callColumn = -1;
  let putColumn = -1;
  let monthColumn = -1;
  for (let rowIndex = Math.max(0, strikeStart - 10); rowIndex < strikeStart; rowIndex += 1) {
    const row = rows[rowIndex] || [];
    row.forEach((value, column) => {
      if (typeof value === 'string' && /残高/.test(value)) {
        if (column < strikeColumn && (callColumn < 0 || column > callColumn)) callColumn = column;
        if (column > strikeColumn && (putColumn < 0 || column < putColumn)) putColumn = column;
      }
    });
  }
  if (callColumn < 0) callColumn = strikeColumn - 1;
  if (putColumn < 0) putColumn = strikeColumn + 1;

  const monthCounts = new Map();
  for (const row of rows) {
    for (let column = 0; column < strikeColumn; column += 1) {
      const month = parseMonth(row?.[column]);
      if (month) monthCounts.set(column, (monthCounts.get(column) || 0) + 1);
    }
  }
  if (monthCounts.size) monthColumn = Array.from(monthCounts).sort((a, b) => b[1] - a[1])[0][0];

  const rowsByMonth = new Map();
  let currentMonth = null;
  for (let index = strikeStart; index < rows.length; index += 1) {
    const row = rows[index] || [];
    if (monthColumn >= 0) currentMonth = parseMonth(row[monthColumn]) || currentMonth;
    const strike = numericValue(row[strikeColumn]);
    if (!isStrikeValue(strike)) continue;
    const call = numericValue(row[callColumn]);
    const put = numericValue(row[putColumn]);
    if (call == null || put == null) continue;
    const month = currentMonth || 'unknown';
    if (!rowsByMonth.has(month)) rowsByMonth.set(month, new Map());
    const map = rowsByMonth.get(month);
    const previous = map.get(strike) || { strike, callOpenInterest: 0, putOpenInterest: 0 };
    previous.callOpenInterest += call;
    previous.putOpenInterest += put;
    map.set(strike, previous);
  }

  const expiryMonths = Array.from(rowsByMonth.keys()).filter((month) => month !== 'unknown').sort().slice(0, 3);
  const selectedMonths = expiryMonths.length ? expiryMonths : Array.from(rowsByMonth.keys());
  const combined = new Map();
  for (const month of selectedMonths) {
    for (const [strike, value] of rowsByMonth.get(month) || []) {
      const previous = combined.get(strike) || { strike, callOpenInterest: 0, putOpenInterest: 0 };
      previous.callOpenInterest += value.callOpenInterest;
      previous.putOpenInterest += value.putOpenInterest;
      combined.set(strike, previous);
    }
  }
  const items = Array.from(combined.values()).map((item) => ({
    ...item,
    netDifference: item.callOpenInterest - item.putOpenInterest,
  })).sort((a, b) => a.strike - b.strike);
  if (!items.length) throw new Error('JPX options open interest rows not found');
  return { items, expiryMonths: selectedMonths.filter((month) => month !== 'unknown') };
}

export async function parseXlsxOpenInterest(buffer) {
  const bytes = new Uint8Array(buffer);
  const entries = zipEntries(bytes);
  const workbookBytes = await readZipEntry(bytes, entries, 'xl/workbook.xml');
  const relsBytes = await readZipEntry(bytes, entries, 'xl/_rels/workbook.xml.rels');
  if (!workbookBytes || !relsBytes) throw new Error('JPX Excel workbook metadata missing');
  const workbook = xmlText(workbookBytes);
  const rels = xmlText(relsBytes);
  const targets = new Map(Array.from(rels.matchAll(/<Relationship\b([^>]*)\/>/g), (match) => {
    const id = match[1].match(/\bId="([^"]+)"/)?.[1];
    const target = match[1].match(/\bTarget="([^"]+)"/)?.[1];
    return [id, target];
  }).filter(([id, target]) => id && target));
  const sheets = Array.from(workbook.matchAll(/<sheet\b([^>]*)\/>/g), (match) => {
    const attrs = match[1];
    const name = attrs.match(/\bname="([^"]+)"/)?.[1] || '';
    const relation = attrs.match(/\br:id="([^"]+)"/)?.[1];
    let target = targets.get(relation) || '';
    if (target.startsWith('/')) target = target.slice(1);
    else if (!target.startsWith('xl/')) target = 'xl/' + target.replace(/^\.\//, '');
    return { name: xmlDecode(name), target };
  });
  const sheet = sheets.find((item) => /market_data_OP|オプション|option/i.test(item.name)) || sheets[0];
  if (!sheet?.target) throw new Error('JPX options worksheet not found');
  const sharedBytes = await readZipEntry(bytes, entries, 'xl/sharedStrings.xml');
  const shared = parseSharedStrings(sharedBytes ? xmlText(sharedBytes) : '');
  const sheetBytes = await readZipEntry(bytes, entries, sheet.target);
  if (!sheetBytes) throw new Error('JPX options worksheet data missing');
  return parseOpenInterestRows(parseWorksheetRows(xmlText(sheetBytes), shared));
}

function jstDateString(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return value.year + value.month + value.day;
}

function recentDates(now, count = 7) {
  const base = jstDateString(now);
  const year = Number(base.slice(0, 4));
  const month = Number(base.slice(4, 6)) - 1;
  const day = Number(base.slice(6, 8));
  const dates = [];
  for (let offset = 0; offset < count; offset += 1) {
    const date = new Date(Date.UTC(year, month, day - offset));
    if (date.getUTCDay() === 0 || date.getUTCDay() === 6) continue;
    dates.push(date.toISOString().slice(0, 10).replace(/-/g, ''));
  }
  return dates;
}

export async function loadMarketOpenInterest(fetchImpl = fetch, now = new Date()) {
  let lastError = null;
  for (const date of recentDates(now)) {
    for (const pattern of FILE_PATTERNS) {
      const url = JPX_BASE + pattern(date);
      try {
        const response = await fetchImpl(url, {
          headers: { accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/octet-stream', 'user-agent': 'Mozilla/5.0', referer: 'https://www.jpx.co.jp/markets/derivatives/trading-volume/' },
        });
        if (!response.ok) continue;
        const parsed = await parseXlsxOpenInterest(await response.arrayBuffer());
        return {
          ok: true,
          source: 'Japan Exchange Group (JPX)',
          sourceDate: date,
          expiryMonths: parsed.expiryMonths,
          items: parsed.items,
        };
      } catch (error) {
        lastError = error;
      }
    }
  }
  throw lastError || new Error('JPX open interest data unavailable');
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
    return jsonResponse(await loadMarketOpenInterest());
  } catch (error) {
    console.error(JSON.stringify({
      event: 'market_nikkei_open_interest_failed',
      error: String(error?.message || error).slice(0, 300),
    }));
    return jsonResponse({ ok: false, error: 'nikkei-option-open-interest-unavailable' }, 502);
  }
}
