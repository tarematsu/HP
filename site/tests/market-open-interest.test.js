import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { parseOpenInterestRows, parseXlsxOpenInterest } from '../functions/api/market-open-interest.js';
import vm from 'node:vm';

const core = readFileSync(new URL('../public/native-market-chart-core.js', import.meta.url), 'utf8');
const context = {};
vm.runInNewContext(core, context);
const normalize = context.NikkeiVolatilityForecast.normalizeOpenInterest;

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = Buffer.from(name);
    const data = Buffer.from(content);
    const compressed = deflateRawSync(data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    localParts.push(local, nameBytes, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBytes);
    offset += local.length + nameBytes.length + compressed.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

function cell(reference, value, type = '') {
  const typeAttribute = type ? ` t="${type}"` : '';
  return `<c r="${reference}"${typeAttribute}><v>${value}</v></c>`;
}


test('JPX XLSX parser reads workbook relationships, shared strings, and deflated worksheet data', async () => {
  const shared = ['202612', '残高', '行使価格']
    .map((value) => `<si><t>${value}</t></si>`).join('');
  const rows = [
    `<row r="1">${cell('A1', 0, 's')}${cell('B1', 1, 's')}${cell('C1', 2, 's')}${cell('D1', 1, 's')}</row>`,
    `<row r="2">${cell('A2', 0, 's')}${cell('B2', 100)}${cell('C2', 60000)}${cell('D2', 80)}</row>`,
    ...[60125, 60250, 60375, 60500].map((strike, index) =>
      `<row r="${index + 3}">${cell(`B${index + 3}`, 90 - index * 10)}${cell(`C${index + 3}`, strike)}${cell(`D${index + 3}`, 70 - index * 10)}</row>`),
  ].join('');
  const zip = makeZip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="market_data_OP" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': `<sst>${shared}</sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${rows}</sheetData></worksheet>`,
  });
  const parsed = await parseXlsxOpenInterest(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength));
  assert.deepEqual(parsed.expiryMonths, ['202612']);
  assert.equal(parsed.items.length, 5);
  assert.equal(parsed.items[0].netDifference, 20);
});

test('JPX open interest rows aggregate call and put positions across the nearest three expiries', () => {
  const rows = [
    ['202612', '残高', '行使価格', '残高'],
    ['202612', 100, 60000, 80],
    ['', 120, 60125, 90],
    ['', 80, 60250, 110],
    ['', 70, 60375, 60],
    ['', 50, 60500, 40],
    ['202701', 30, 60000, 20],
    ['', 25, 60125, 35],
    ['', 20, 60250, 15],
    ['', 15, 60375, 10],
    ['', 10, 60500, 5],
    ['202702', 5, 60000, 8],
    ['', 4, 60125, 3],
    ['', 3, 60250, 2],
    ['', 2, 60375, 1],
    ['', 1, 60500, 0],
    ['202703', 999, 60000, 999],
    ['', 999, 60125, 999],
    ['', 999, 60250, 999],
    ['', 999, 60375, 999],
    ['', 999, 60500, 999],
  ];
  const result = parseOpenInterestRows(rows);
  assert.deepEqual(result.expiryMonths, ['202612', '202701', '202702']);
  assert.equal(result.items.length, 5);
  assert.deepEqual(result.items[0], {
    strike: 60000,
    callOpenInterest: 135,
    putOpenInterest: 108,
    netDifference: 27,
  });
  assert.equal(result.items[1].netDifference, 21);
});

test('JPX open interest parser rejects incomplete worksheets rather than fabricating bars', () => {
  assert.throws(() => parseOpenInterestRows([['行使価格', '残高']]), /strike column/);
});

test('open interest normalization sorts strikes and derives the single-bar signed difference', () => {
  const result = normalize({
    source: 'JPX',
    sourceDate: '20261202',
    expiryMonths: ['202612', '202701', '202702'],
    items: [
      { strike: 60125, callOpenInterest: 100, putOpenInterest: 160, netDifference: 999 },
      { strike: 60000, callOpenInterest: 240, putOpenInterest: 80 },
      { strike: 60250, callOpenInterest: -1, putOpenInterest: 1 },
    ],
  });
  assert.equal(result.sourceDate, '20261202');
  assert.deepEqual(Array.from(result.items, (item) => item.strike), [60000, 60125]);
  assert.equal(result.items[0].netDifference, 160);
  assert.equal(result.items[1].netDifference, -60);
});

test('native chart requests JPX open interest and draws bars from a fixed zero origin to the left', () => {
  const chart = readFileSync(new URL('../public/native-market-chart.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../public/native-market-chart.html', import.meta.url), 'utf8');
  assert.match(chart, /market-open-interest/);
  assert.match(chart, /normalizeOpenInterest/);
  assert.match(chart, /oiOriginX-barWidth/);
  assert.match(chart, /netDifference>=0\?'#3985c8':'#e58b48'/);
  assert.match(html, /建玉差分・右端0/);
});
