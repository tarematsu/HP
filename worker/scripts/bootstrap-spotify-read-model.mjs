import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  spotifyArtistChartSql,
  spotifyMonthlyListenersSql,
  spotifyReadModelAll,
  spotifyReadModelWindowStart,
  spotifyTrendSql,
} from 'sh-shared/spotify-read-model.mjs';
import { pagesR2ResponseKey } from '../src/pages-response-r2.js';
import {
  loadSpotifyLatestDetailRows,
  spotifyLatestSnapshotDatesSql,
} from '../src/spotify-read-model-detail.js';
import { createWranglerRemoteD1 } from './remote-d1-adapter.mjs';
import { runWranglerSync } from './wrangler-command.mjs';

const workerRoot = resolve(import.meta.dirname, '..');
const wrangler = (args, options = {}) => runWranglerSync(args, {
  cwd: workerRoot,
  stdio: options.capture === false ? 'inherit' : ['ignore', 'pipe', 'pipe'],
});
const wranglerScript = resolve(workerRoot, 'node_modules/wrangler/bin/wrangler.js');
const otherDatabase = process.env.OTHER_DATABASE_NAME || 'stationhead-other';
const responseBucket = process.env.PAGES_RESPONSE_BUCKET || 'sh-pages-responses';

export const SPOTIFY_READ_MODEL_KEY = 'spotify-playcounts';
export const SPOTIFY_RENDERER_REVISION = 'spotify-event-v3';

const RESPONSE_HEADERS = Object.freeze({
  'content-type': 'application/json; charset=utf-8',
  'x-content-type-options': 'nosniff',
  vary: 'accept-encoding',
});

function rows(result) {
  return Array.isArray(result?.results) ? result.results : [];
}

function remoteOtherDb() {
  return createWranglerRemoteD1({
    database: otherDatabase,
    cwd: workerRoot,
    wranglerScript,
    tempPrefix: '.spotify-read-model-bootstrap-',
  });
}

function groupSnapshotDates(model) {
  return {
    sakurazaka46: model.groups?.sakurazaka46?.snapshot_date ?? null,
    nogizaka46: model.groups?.nogizaka46?.snapshot_date ?? null,
    hinatazaka46: model.groups?.hinatazaka46?.snapshot_date ?? null,
  };
}

function monthlyListenerRevision(monthlyListenerRows) {
  let latestDate = '';
  let latestCollectedAt = 0;
  for (const row of monthlyListenerRows || []) {
    const date = String(row?.snapshot_date || '');
    const collectedAt = Number(row?.collected_at || 0);
    if (date > latestDate) latestDate = date;
    if (Number.isFinite(collectedAt) && collectedAt > latestCollectedAt) latestCollectedAt = collectedAt;
  }
  return `${latestDate}:${latestCollectedAt}:${monthlyListenerRows?.length || 0}`;
}

export async function loadSpotifyReadModelFromD1(db, now = Date.now()) {
  const windowStart = spotifyReadModelWindowStart(now);
  const [latestRows, trendResult, artistChartResult, monthlyListenersResult] = await Promise.all([
    loadSpotifyLatestDetailRows(db),
    db.prepare(spotifyTrendSql(windowStart)).all(),
    db.prepare(spotifyArtistChartSql(windowStart)).all(),
    db.prepare(spotifyMonthlyListenersSql(windowStart)).all(),
  ]);
  return {
    ...spotifyReadModelAll(latestRows, rows(trendResult), rows(artistChartResult)),
    monthly_listener_rows: rows(monthlyListenersResult),
  };
}

export function spotifyBootstrapEnvelope(model, now = Date.now()) {
  const body = JSON.stringify({ ok: true, ...model });
  const snapshots = groupSnapshotDates(model);
  const sourceRevision = [
    'spotify-event',
    snapshots.sakurazaka46 ?? '',
    snapshots.nogizaka46 ?? '',
    snapshots.hinatazaka46 ?? '',
    model.artist_chart?.latest_chart_date ?? '',
    model.artist_chart?.latest_observed_at ?? '',
    monthlyListenerRevision(model.monthly_listener_rows),
    `w${spotifyReadModelWindowStart(now)}`,
  ].join(':');
  const updatedAt = Number(now);
  return {
    version: 1,
    status: 200,
    headers: RESPONSE_HEADERS,
    updated_at: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
    cadence_seconds: 0,
    source_revision: sourceRevision,
    renderer_revision: SPOTIFY_RENDERER_REVISION,
    body,
  };
}

export function loadExistingSpotifyEnvelope() {
  const directory = mkdtempSync(join(workerRoot, '.spotify-read-model-existing-'));
  try {
    const path = join(directory, 'spotify-playcounts.json');
    const key = pagesR2ResponseKey(SPOTIFY_READ_MODEL_KEY);
    try {
      wrangler([
        'r2', 'object', 'get', `${responseBucket}/${key}`,
        '--remote', '--file', path,
      ]);
    } catch {
      return null;
    }
    try {
      const envelope = JSON.parse(readFileSync(path, 'utf8'));
      return envelope && typeof envelope === 'object' && !Array.isArray(envelope)
        ? envelope
        : null;
    } catch {
      return null;
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export function uploadSpotifyEnvelope(envelope) {
  const directory = mkdtempSync(join(workerRoot, '.spotify-read-model-bootstrap-upload-'));
  try {
    const path = join(directory, 'spotify-playcounts.json');
    writeFileSync(path, JSON.stringify(envelope), 'utf8');
    const key = pagesR2ResponseKey(SPOTIFY_READ_MODEL_KEY);
    wrangler([
      'r2', 'object', 'put', `${responseBucket}/${key}`,
      '--remote', '--file', path,
      '--content-type', 'application/json; charset=utf-8',
    ], { capture: false });
    return key;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function envelopeMatches(existing, next) {
  return Number(existing?.version) === 1
    && Number(existing?.status) === 200
    && existing?.body === next.body
    && existing?.source_revision === next.source_revision
    && existing?.renderer_revision === next.renderer_revision;
}


const DETAIL_ARTIST_KEYS = ['sakurazaka46', 'nogizaka46', 'hinatazaka46'];

function sourceRevisionFromParts({ snapshots, chartDate, chartObservedAt, monthlyRevision, now }) {
  return [
    'spotify-event',
    snapshots.sakurazaka46 ?? '',
    snapshots.nogizaka46 ?? '',
    snapshots.hinatazaka46 ?? '',
    chartDate ?? '',
    chartObservedAt ?? '',
    monthlyRevision,
    `w${spotifyReadModelWindowStart(now)}`,
  ].join(':');
}

// The R2 object may be a bootstrap envelope (source_revision field) or a
// raw payload published by the Worker (derive the revision from its
// fields). Either way the revision is comparable without D1 reads.
export function existingSpotifySourceRevision(existing, now = Date.now()) {
  if (!existing || typeof existing !== 'object') return null;
  if (typeof existing.source_revision === 'string' && existing.source_revision) {
    return existing.source_revision;
  }
  if (!existing.groups || !existing.artist_chart) return null;
  return sourceRevisionFromParts({
    snapshots: groupSnapshotDates(existing),
    chartDate: existing.artist_chart.latest_chart_date ?? null,
    chartObservedAt: existing.artist_chart.latest_observed_at ?? null,
    monthlyRevision: monthlyListenerRevision(existing.monthly_listener_rows),
    now,
  });
}

// Cheap source revision: latest snapshot date per detail artist, latest
// chart day, and monthly-listener aggregates. This reads orders of
// magnitude fewer rows than the full trend/chart/detail load, so deploy
// bootstraps can skip that load when R2 already matches D1. Any
// divergence from the full-load revision (e.g. a backfilled older chart
// observation) simply falls through to the full load.
export async function loadSpotifySourceRevision(db, now = Date.now()) {
  const [datesResult, chartRow, monthlyRow] = await Promise.all([
    db.prepare(spotifyLatestSnapshotDatesSql(DETAIL_ARTIST_KEYS.length))
      .bind(...DETAIL_ARTIST_KEYS).all(),
    db.prepare(`SELECT chart_date,MAX(observed_at) AS observed_at
      FROM sh_spotify_artist_chart_daily
      WHERE chart_date=(SELECT MAX(chart_date) FROM sh_spotify_artist_chart_daily)
      GROUP BY chart_date`).first(),
    db.prepare(`SELECT MAX(snapshot_date) AS snapshot_date,
        MAX(collected_at) AS collected_at,COUNT(*) AS row_count
      FROM sh_spotify_artist_monthly_listeners_daily`).first(),
  ]);
  const snapshots = { sakurazaka46: null, nogizaka46: null, hinatazaka46: null };
  for (const row of rows(datesResult)) {
    if (Object.hasOwn(snapshots, row?.artist_key)) {
      snapshots[row.artist_key] = row.snapshot_date || null;
    }
  }
  const monthlyRevision = `${monthlyRow?.snapshot_date || ''}:${Number(monthlyRow?.collected_at || 0)}:${Number(monthlyRow?.row_count || 0)}`;
  return {
    source_revision: sourceRevisionFromParts({
      snapshots,
      chartDate: chartRow?.chart_date ?? null,
      chartObservedAt: chartRow?.observed_at ?? null,
      monthlyRevision,
      now,
    }),
    snapshot_dates: snapshots,
    chart_date: chartRow?.chart_date ?? null,
    monthly_listener_revision: monthlyRevision,
  };
}

export async function bootstrapSpotifyReadModel(options = {}) {
  const db = options.db || remoteOtherDb();
  const loadModel = options.loadModel || loadSpotifyReadModelFromD1;
  const loadExisting = options.loadExistingEnvelope || loadExistingSpotifyEnvelope;
  const upload = options.uploadEnvelope || uploadSpotifyEnvelope;
  const now = options.now ?? Date.now();
  const existing = await loadExisting();
  // Repair workflows set SPOTIFY_BOOTSTRAP_FORCE=1: a repair can change
  // historical rows without moving the source revision, and its whole
  // point is to republish.
  const force = options.force ?? process.env.SPOTIFY_BOOTSTRAP_FORCE === '1';
  if (!force && existing) {
    const existingRevision = existingSpotifySourceRevision(existing, now);
    const revision = existingRevision
      ? await (options.loadSourceRevision || loadSpotifySourceRevision)(db, now).catch(() => null)
      : null;
    if (revision && revision.source_revision === existingRevision) {
      return {
        ok: true,
        event: 'spotify_read_model_bootstrap_complete',
        published: false,
        changed: false,
        skipped_full_load: true,
        object_key: null,
        source_revision: revision.source_revision,
        snapshot_date: revision.snapshot_dates.sakurazaka46,
        snapshot_dates: revision.snapshot_dates,
        chart_date: revision.chart_date,
        monthly_listener_revision: revision.monthly_listener_revision,
      };
    }
  }
  const model = await loadModel(db, now);
  const envelope = spotifyBootstrapEnvelope(model, now);
  const snapshots = groupSnapshotDates(model);

  if (envelopeMatches(existing, envelope)) {
    return {
      ok: true,
      event: 'spotify_read_model_bootstrap_complete',
      published: false,
      changed: false,
      object_key: null,
      source_revision: envelope.source_revision,
      snapshot_date: snapshots.sakurazaka46,
      snapshot_dates: snapshots,
      chart_date: model.artist_chart?.latest_chart_date ?? null,
      monthly_listener_revision: monthlyListenerRevision(model.monthly_listener_rows),
    };
  }

  const objectKey = await upload(envelope);
  return {
    ok: true,
    event: 'spotify_read_model_bootstrap_complete',
    published: true,
    changed: true,
    object_key: objectKey,
    source_revision: envelope.source_revision,
    snapshot_date: snapshots.sakurazaka46,
    snapshot_dates: snapshots,
    chart_date: model.artist_chart?.latest_chart_date ?? null,
    monthly_listener_revision: monthlyListenerRevision(model.monthly_listener_rows),
  };
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await bootstrapSpotifyReadModel()));
}
