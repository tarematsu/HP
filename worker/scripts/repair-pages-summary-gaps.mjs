import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

import { createWranglerRemoteD1 } from './remote-d1-adapter.mjs';
import { repairZeroStreamSummaries } from './repair-zero-stream-summaries.mjs';
import {
  DAILY_SUMMARY_AGGREGATE_SQL,
  MINUTE_DAILY_SUMMARY_SQL,
  SUMMARY_BOUNDARIES_SQL,
  upsertSummaryRow,
} from '../../packages/sh-shared/rollup-summary-sql.mjs';

const DAY_MS = 86_400_000;
const DEFAULT_DAILY_LOOKBACK_DAYS = 45;
const DEFAULT_WEEKLY_LOOKBACK_DAYS = 300;
const DEFAULT_MONTHLY_LOOKBACK_MONTHS = 12;

function isoDay(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function dayStart(value) {
  return Date.parse(`${value}T00:00:00Z`);
}

function previousDayKey(now) {
  const current = new Date(now);
  const today = Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), current.getUTCDate());
  return isoDay(today - DAY_MS);
}

function completedDailyKeys(now, lookbackDays) {
  const last = dayStart(previousDayKey(now));
  const count = Math.max(1, Math.trunc(Number(lookbackDays) || DEFAULT_DAILY_LOOKBACK_DAYS));
  const keys = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) keys.push(isoDay(last - offset * DAY_MS));
  return keys;
}

function mondayKey(timestamp) {
  const date = new Date(timestamp);
  const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const day = new Date(start).getUTCDay();
  return isoDay(start - ((day + 6) % 7) * DAY_MS);
}

function completedWeeklyRanges(now, lookbackDays) {
  const currentMonday = dayStart(mondayKey(now));
  const first = currentMonday - Math.max(7, Number(lookbackDays) || DEFAULT_WEEKLY_LOOKBACK_DAYS) * DAY_MS;
  const ranges = [];
  for (let start = dayStart(mondayKey(first)); start + 7 * DAY_MS <= currentMonday; start += 7 * DAY_MS) {
    const startKey = isoDay(start);
    ranges.push({ key: startKey, startKey, endKey: isoDay(start + 7 * DAY_MS) });
  }
  return ranges;
}

function monthKey(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function addMonths(date, amount) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + amount, 1));
}

function completedMonthlyRanges(now, lookbackMonths) {
  const current = new Date(now);
  const currentMonth = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 1));
  const count = Math.max(1, Math.trunc(Number(lookbackMonths) || DEFAULT_MONTHLY_LOOKBACK_MONTHS));
  const ranges = [];
  for (let offset = count; offset >= 1; offset -= 1) {
    const start = addMonths(currentMonth, -offset);
    const end = addMonths(start, 1);
    ranges.push({ key: monthKey(start), startKey: `${monthKey(start)}-01`, endKey: `${monthKey(end)}-01` });
  }
  return ranges;
}

async function existingKeys(db, table, from, to) {
  const result = await db.prepare(`SELECT period_key FROM ${table} WHERE period_key>=? AND period_key<? ORDER BY period_key ASC`)
    .bind(from, to).all();
  return new Set((result.results || []).map((row) => String(row.period_key)));
}

async function upsertSummary(db, table, key, aggregate, boundaries, now, qualityFlags) {
  return upsertSummaryRow(db, table, key, aggregate, boundaries, now, qualityFlags, () => {
    const sampleCount = Number(aggregate.sample_count || 0);
    const reliableSampleCount = Number(aggregate.reliable_sample_count ?? sampleCount);
    if (table === 'sh_daily_summary' && (!Number.isInteger(sampleCount) || sampleCount < 1 || sampleCount > 1440
        || !Number.isInteger(reliableSampleCount) || reliableSampleCount < 0 || reliableSampleCount > sampleCount)) {
      throw new Error(`gap repair refused invalid daily counts for ${key}: ${sampleCount}/${reliableSampleCount}`);
    }
  });
}

async function repairDaily(minuteDb, otherDb, now, lookbackDays) {
  const keys = completedDailyKeys(now, lookbackDays);
  const existing = await existingKeys(otherDb, 'sh_daily_summary', keys[0], isoDay(dayStart(keys.at(-1)) + DAY_MS));
  const repaired = [];
  const unavailable = [];
  for (const key of keys) {
    if (existing.has(key)) continue;
    const start = dayStart(key);
    const summary = await minuteDb.prepare(MINUTE_DAILY_SUMMARY_SQL).bind(start, start + DAY_MS).first();
    if (!summary || Number(summary.sample_count || 0) < 1) {
      unavailable.push(key);
      continue;
    }
    if (await upsertSummary(otherDb, 'sh_daily_summary', key, summary, summary, now, '["pages_gap_repair"]')) repaired.push(key);
  }
  return { repaired, unavailable };
}

async function repairAggregateMode(otherDb, table, ranges, now) {
  if (!ranges.length) return { repaired: [] };
  const existing = await existingKeys(otherDb, table, ranges[0].key, ranges.at(-1).key < '9999' ? `${ranges.at(-1).key}~` : '9999');
  const repaired = [];
  for (const range of ranges) {
    if (existing.has(range.key)) continue;
    const [aggregate, boundaries] = await Promise.all([
      otherDb.prepare(DAILY_SUMMARY_AGGREGATE_SQL).bind(range.startKey, range.endKey).first(),
      otherDb.prepare(SUMMARY_BOUNDARIES_SQL).bind(range.startKey, range.endKey).first(),
    ]);
    if (!aggregate || Number(aggregate.sample_count || 0) < 1) continue;
    if (await upsertSummary(otherDb, table, range.key, aggregate, boundaries, now, '["pages_gap_repair"]')) repaired.push(range.key);
  }
  return { repaired };
}

export async function repairPagesSummaryGaps({
  minuteDb,
  otherDb,
  now = Date.now(),
  dailyLookbackDays = DEFAULT_DAILY_LOOKBACK_DAYS,
  weeklyLookbackDays = DEFAULT_WEEKLY_LOOKBACK_DAYS,
  monthlyLookbackMonths = DEFAULT_MONTHLY_LOOKBACK_MONTHS,
} = {}) {
  if (!minuteDb || !otherDb) throw new Error('minuteDb and otherDb are required');
  const daily = await repairDaily(minuteDb, otherDb, now, dailyLookbackDays);
  const weekly = await repairAggregateMode(
    otherDb,
    'sh_weekly_summary',
    completedWeeklyRanges(now, weeklyLookbackDays),
    now,
  );
  const monthly = await repairAggregateMode(
    otherDb,
    'sh_monthly_summary',
    completedMonthlyRanges(now, monthlyLookbackMonths),
    now,
  );
  return { ok: true, daily, weekly, monthly };
}

async function main() {
  const minuteDb = createWranglerRemoteD1({
    database: process.env.FACTS_DATABASE_NAME || 'stationhead-minute',
  });
  const otherDb = createWranglerRemoteD1({
    database: process.env.OTHER_DATABASE_NAME || 'stationhead-other',
  });
  if (process.env.PAGES_STREAM_ZERO_REPAIR_ENABLED === 'true') {
    const repair = await repairZeroStreamSummaries({ minuteDb, otherDb });
    console.log(JSON.stringify({ event: 'zero_stream_summary_repair', ...repair }));
  }
  const result = await repairPagesSummaryGaps({ minuteDb, otherDb });
  console.log(JSON.stringify({ event: 'pages_summary_gap_repair', ...result }));
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) await main();