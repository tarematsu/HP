import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  FREE_READ_ROWS_PER_DAY as FREE_READ_ROWS,
  FREE_WRITE_ROWS_PER_DAY as FREE_WRITE_ROWS,
  TARGET_RATIO,
  addUsage,
  emptyUsage,
  fetchD1AnalyticsGroups,
  percentage,
  referencedD1Databases,
  requireCloudflareCredentials,
} from './cloudflare-d1-usage-common.mjs';

const TARGET_READ_ROWS = FREE_READ_ROWS * TARGET_RATIO;
const TARGET_WRITE_ROWS = FREE_WRITE_ROWS * TARGET_RATIO;
const { token, accountId } = requireCloudflareCredentials();

const outputDir = path.resolve(process.env.D1_USAGE_OUTPUT_DIR || 'd1-usage');
await mkdir(outputDir, { recursive: true });

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function shiftUtcDate(date, days) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

const query = `query D1DailyUsage($accountTag: string!, $start: Date!, $end: Date!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      d1AnalyticsAdaptiveGroups(
        limit: 10000
        filter: { date_geq: $start, date_leq: $end }
        orderBy: [date_ASC]
      ) {
        sum {
          readQueries
          writeQueries
          rowsRead
          rowsWritten
          queryBatchResponseBytes
        }
        dimensions {
          date
          databaseId
        }
      }
    }
  }
}`;

const now = new Date();
const today = isoDate(now);
const yesterday = isoDate(shiftUtcDate(now, -1));
const start = isoDate(shiftUtcDate(now, -7));
const referenced = await referencedD1Databases({ token, accountId });
const groups = await fetchD1AnalyticsGroups({ token, query, variables: { accountTag: accountId, start, end: today } });
const databaseNames = new Map([...referenced.values()].map(({ id, name }) => [id, name]));

const daily = new Map();
const databaseDaily = new Map();
for (let cursor = new Date(`${start}T00:00:00Z`); isoDate(cursor) <= today; cursor = shiftUtcDate(cursor, 1)) {
  daily.set(isoDate(cursor), emptyUsage({ date: isoDate(cursor) }));
}
for (const group of groups) {
  const date = String(group.dimensions?.date || '');
  const databaseId = String(group.dimensions?.databaseId || '');
  if (!referenced.has(databaseId)) continue;
  const values = group.sum || {};
  const total = daily.get(date) || emptyUsage({ date });
  addUsage(total, values);
  daily.set(date, total);
  const dbKey = `${date}:${databaseId}`;
  const db = databaseDaily.get(dbKey) || emptyUsage({
    date,
    databaseId,
    databaseName: databaseNames.get(databaseId) || databaseId,
  });
  addUsage(db, values);
  databaseDaily.set(dbKey, db);
}

const completeDays = [...daily.values()].filter((item) => item.date < today).sort((a, b) => a.date.localeCompare(b.date));
const lastSeven = completeDays.slice(-7);
const latestComplete = daily.get(yesterday) || emptyUsage({ date: yesterday });
const currentPartial = daily.get(today) || emptyUsage({ date: today });
const elapsedHours = Math.max(1, now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600);
const projectionFactor = Math.min(24, 24 / elapsedHours);
const projectedToday = {
  date: today,
  rowsRead: Math.round(currentPartial.rowsRead * projectionFactor),
  rowsWritten: Math.round(currentPartial.rowsWritten * projectionFactor),
  readQueries: Math.round(currentPartial.readQueries * projectionFactor),
  writeQueries: Math.round(currentPartial.writeQueries * projectionFactor),
};

function average(key) {
  return lastSeven.length ? Math.round(lastSeven.reduce((sum, day) => sum + day[key], 0) / lastSeven.length) : 0;
}
function maximum(key) {
  return lastSeven.length ? Math.max(...lastSeven.map((day) => day[key])) : 0;
}

const sevenDayAverage = {
  rowsRead: average('rowsRead'),
  rowsWritten: average('rowsWritten'),
  readQueries: average('readQueries'),
  writeQueries: average('writeQueries'),
};
const sevenDayMaximum = {
  rowsRead: maximum('rowsRead'),
  rowsWritten: maximum('rowsWritten'),
  readQueries: maximum('readQueries'),
  writeQueries: maximum('writeQueries'),
};
const planningEstimate = {
  rowsRead: Math.max(latestComplete.rowsRead, sevenDayAverage.rowsRead, projectedToday.rowsRead),
  rowsWritten: Math.max(latestComplete.rowsWritten, sevenDayAverage.rowsWritten, projectedToday.rowsWritten),
};
const latestDatabaseRows = [...databaseDaily.values()]
  .filter((item) => item.date === yesterday)
  .sort((a, b) => (b.rowsRead + b.rowsWritten) - (a.rowsRead + a.rowsWritten));

const report = {
  generatedAt: now.toISOString(),
  scope: 'repository-referenced-databases',
  window: { start, end: today, latestCompleteDate: yesterday },
  limits: {
    free: { rowsRead: FREE_READ_ROWS, rowsWritten: FREE_WRITE_ROWS },
    targetRatio: TARGET_RATIO,
    target: { rowsRead: TARGET_READ_ROWS, rowsWritten: TARGET_WRITE_ROWS },
  },
  accounts: [{ id: accountId, name: null }],
  databases: [...referenced.values()].map((database) => ({ ...database, accountId })),
  latestComplete,
  currentPartial,
  projectedToday,
  sevenDayAverage,
  sevenDayMaximum,
  planningEstimate,
  targetUtilization: {
    rowsReadPercent: percentage(planningEstimate.rowsRead, TARGET_READ_ROWS),
    rowsWrittenPercent: percentage(planningEstimate.rowsWritten, TARGET_WRITE_ROWS),
  },
  targetHeadroom: {
    rowsRead: TARGET_READ_ROWS - planningEstimate.rowsRead,
    rowsWritten: TARGET_WRITE_ROWS - planningEstimate.rowsWritten,
  },
  daily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)),
  latestCompleteByDatabase: latestDatabaseRows,
};

await writeFile(path.join(outputDir, 'summary.json'), `${JSON.stringify(report, null, 2)}\n`);
await writeFile(path.join(outputDir, 'databases.json'), `${JSON.stringify(report.databases, null, 2)}\n`);

const fmt = new Intl.NumberFormat('en-US');
const lines = [
  '# D1 daily usage',
  '',
  `Generated: ${report.generatedAt}`,
  'Scope: D1 databases referenced by this repository',
  '',
  '| Metric | Free limit | 100% target | Latest complete day | 7-day average | 7-day maximum | Projected today | Planning estimate | Target utilization |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
  `| Rows read | ${fmt.format(FREE_READ_ROWS)} | ${fmt.format(TARGET_READ_ROWS)} | ${fmt.format(latestComplete.rowsRead)} | ${fmt.format(sevenDayAverage.rowsRead)} | ${fmt.format(sevenDayMaximum.rowsRead)} | ${fmt.format(projectedToday.rowsRead)} | ${fmt.format(planningEstimate.rowsRead)} | ${percentage(planningEstimate.rowsRead, TARGET_READ_ROWS).toFixed(1)}% |`,
  `| Rows written | ${fmt.format(FREE_WRITE_ROWS)} | ${fmt.format(TARGET_WRITE_ROWS)} | ${fmt.format(latestComplete.rowsWritten)} | ${fmt.format(sevenDayAverage.rowsWritten)} | ${fmt.format(sevenDayMaximum.rowsWritten)} | ${fmt.format(projectedToday.rowsWritten)} | ${fmt.format(planningEstimate.rowsWritten)} | ${percentage(planningEstimate.rowsWritten, TARGET_WRITE_ROWS).toFixed(1)}% |`,
  '',
  `Planning headroom: ${fmt.format(report.targetHeadroom.rowsRead)} read rows/day and ${fmt.format(report.targetHeadroom.rowsWritten)} written rows/day.`,
  '',
  `## ${yesterday} by database`,
  '',
  '| Database | Rows read | Rows written | Read queries | Write queries |',
  '|---|---:|---:|---:|---:|',
  ...latestDatabaseRows.map((item) => `| ${item.databaseName} | ${fmt.format(item.rowsRead)} | ${fmt.format(item.rowsWritten)} | ${fmt.format(item.readQueries)} | ${fmt.format(item.writeQueries)} |`),
  '',
];
await writeFile(path.join(outputDir, 'summary.md'), `${lines.join('\n')}\n`);
console.log(JSON.stringify({
  latestComplete,
  sevenDayAverage,
  sevenDayMaximum,
  projectedToday,
  planningEstimate,
  targetUtilization: report.targetUtilization,
  targetHeadroom: report.targetHeadroom,
}));
