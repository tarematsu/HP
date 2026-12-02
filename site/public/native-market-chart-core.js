(function(root) {
  'use strict';

  function dailyCloses(bars) {
    const byDate = new Map();
    for (const bar of bars || []) {
      if (!bar || typeof bar.date !== 'string' || !Number.isFinite(Number(bar.close)) || Number(bar.close) <= 0) continue;
      byDate.set(bar.date, Number(bar.close));
    }
    return Array.from(byDate, ([date, close]) => ({ date, close }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  function calculateRealizedVolatility(bars, lookbackSessions) {
    const lookback = Math.max(10, Math.min(120, Number(lookbackSessions) || 20));
    const closes = dailyCloses(bars);
    if (closes.length < lookback + 1) {
      throw new Error('過去' + lookback + '営業日の終値データが不足しています');
    }
    const returns = [];
    for (let i = closes.length - lookback; i < closes.length; i += 1) {
      returns.push(Math.log(closes[i].close / closes[i - 1].close));
    }
    const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
    const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1);
    const annualizedVol = Math.sqrt(variance) * Math.sqrt(252);
    if (!Number.isFinite(annualizedVol) || annualizedVol <= 0 || annualizedVol > 3) {
      throw new Error('実現ボラティリティを計算できません');
    }
    return { annualizedVol, sourceDate: closes[closes.length - 1].date, spot: closes[closes.length - 1].close, lookbackSessions: lookback };
  }

  function addDays(date, days) {
    const value = new Date(date + 'T00:00:00Z');
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10);
  }

  function buildExpectedMove(bars, horizonDays) {
    const horizon = Math.max(7, Math.min(90, Number(horizonDays) || 30));
    const reference = calculateRealizedVolatility(bars, 20);
    const targets = [7, 14, 21, horizon].filter((days, index, values) => days <= horizon && values.indexOf(days) === index);
    const expiries = targets.map((days) => {
      const move = reference.spot * reference.annualizedVol * Math.sqrt(days / 365);
      return {
        targetDate: addDays(reference.sourceDate, days),
        days,
        upper: Number((reference.spot + move).toFixed(2)),
        lower: Number((reference.spot - move).toFixed(2)),
      };
    });
    return {
      sourceDate: reference.sourceDate,
      spot: reference.spot,
      annualizedVol: Number(reference.annualizedVol.toFixed(4)),
      lookbackSessions: reference.lookbackSessions,
      expiries,
    };
  }

  root.NikkeiOptionsExpectedMove = Object.freeze({
    dailyCloses,
    calculateRealizedVolatility,
    buildExpectedMove,
  });
})(typeof window !== 'undefined' ? window : globalThis);
