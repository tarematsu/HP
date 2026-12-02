(function(root) {
  'use strict';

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
    const result = Number(String(value == null ? '' : value).trim());
    return Number.isFinite(result) ? result : null;
  }

  function parseJpxOptionsCsv(csv, sourceDate) {
    const rows = [];
    const lines = String(csv || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    for (const line of lines) {
      if (!line.trim()) continue;
      const columns = line.split(',');
      if (columns.length < 17) continue;
      const product = String(columns[0] || '').trim();
      const optionType = String(columns[1] || '').trim();
      if ((product !== 'NK225E' && product !== 'NK225MWE') || optionType !== 'OOP') continue;
      const expiry = expiryFromContract(String(columns[2] || '').trim());
      const strike = numeric(columns[3]);
      const callIv = numeric(columns[9]);
      const putIv = numeric(columns[14]);
      // JPX's current CSV labels the Nikkei close as BaseVolatility (field 16).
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

  function buildExpectedMove(csv, sourceDate, horizonDays) {
    const horizon = Math.max(7, Math.min(365, Number(horizonDays) || 30));
    const rows = parseJpxOptionsCsv(csv, sourceDate);
    const spot = rows[0].spot;
    const byExpiry = new Map();
    for (const row of rows) {
      const days = Math.round((Date.parse(row.expiry + 'T00:00:00Z') - Date.parse(sourceDate + 'T00:00:00Z')) / 86400000);
      if (days <= 0 || days > horizon) continue;
      if (!byExpiry.has(row.expiry)) byExpiry.set(row.expiry, []);
      byExpiry.get(row.expiry).push(row);
    }
    const expiries = [];
    for (const [expiry, contracts] of byExpiry) {
      const bySeries = new Map();
      for (const row of contracts) {
        if (!bySeries.has(row.product)) bySeries.set(row.product, []);
        bySeries.get(row.product).push(row);
      }
      const seriesAtmIvs = [];
      for (const seriesRows of bySeries.values()) {
        const nearest = Math.min(...seriesRows.map((row) => Math.abs(row.strike - spot)));
        const atm = seriesRows.filter((row) => Math.abs(row.strike - spot) <= nearest + 0.001);
        seriesAtmIvs.push(Math.min(...atm.map((row) => row.iv)));
      }
      // One point per expiry; when monthly and mini series overlap, use the lowest ATM IV.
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

  root.NikkeiOptionsExpectedMove = Object.freeze({
    parseJpxOptionsCsv,
    buildExpectedMove,
  });
})(typeof window !== 'undefined' ? window : globalThis);
