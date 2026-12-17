import { canonicalRegionalArtist, REGIONAL_MUSIC_ARTISTS } from './regional-music-service-registry.js';
import { KUGOU_JAPAN_CHART_COVERAGE } from './kugou-japan-chart-history.js';
import {
  kugouArtistCandidates,
  kugouDateFromVolume as dateFromVolume,
  kugouFetchJson,
  kugouHistoryRecord,
  kugouHistoryRows,
  kugouParseSongs,
  kugouSongsUrl,
  kugouVolumeUrl,
} from './kugou-chart-shared.js';

export const KUGOU_JAPAN_CHART_RANK_ID = 31312;
export const KUGOU_JAPAN_CHART_HISTORY_VIEW_KEY = 'regional-music/kugou_music/japan-chart-history/view.json';
export const KUGOU_JAPAN_CHART_TARGETS = Object.freeze(Object.keys(REGIONAL_MUSIC_ARTISTS));

function validDate(value) {
  const text = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const parsed = new Date(`${text}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text;
}

function issueNumber(volume) {
  for (const value of [volume?.issue, volume?.volname, volume?.voltitle]) {
    const text = String(value || '').trim();
    if (dateFromVolume(text)) continue;
    const match = text.match(/(\d{1,3})(?:期)?$/);
    const number = Number(match?.[1]);
    if (Number.isInteger(number) && number >= 1 && number <= 999) return number;
  }
  return null;
}

export function kugouJapanVolumeList(payload) {
  const groups = Array.isArray(payload?.data?.info) ? payload.data.info : [];
  const volumes = [];
  const seen = new Set();
  for (const group of groups) {
    for (const volume of Array.isArray(group?.vols) ? group.vols : []) {
      const volid = String(volume?.volid ?? '').trim();
      if (!volid || seen.has(volid)) continue;
      const publishedAt = [volume?.voltime, volume?.outer_text, volume?.volname, volume?.voltitle].map(dateFromVolume).find(validDate) || '';
      if (!publishedAt) continue;
      seen.add(volid);
      volumes.push({
        period:publishedAt,
        published_at:publishedAt,
        issue:issueNumber(volume),
        volid,
        volname:volume?.volname ?? null,
        voltitle:volume?.voltitle ?? null,
      });
    }
  }
  return volumes.sort((a, b) => {
    const dateOrder = b.published_at.localeCompare(a.published_at);
    if (dateOrder) return dateOrder;
    const numericOrder = Number(b.volid) - Number(a.volid);
    return Number.isFinite(numericOrder) ? numericOrder : String(b.volid).localeCompare(String(a.volid));
  });
}

function canonicalArtistFromEntry(entry) {
  for (const candidate of kugouArtistCandidates(entry)) {
    for (const name of String(candidate).split(/[、,，&;|]/u)) {
      const canonical = canonicalRegionalArtist(name);
      if (canonical) return canonical;
    }
  }
  return null;
}

function nextDate(value) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function kugouJapanVolumeUrl() {
  return kugouVolumeUrl(KUGOU_JAPAN_CHART_RANK_ID);
}

export function kugouJapanSongsUrl(volid) {
  return kugouSongsUrl(KUGOU_JAPAN_CHART_RANK_ID, volid);
}

function fetchJson(fetchImpl, url) {
  return kugouFetchJson(fetchImpl, url, {
    label: 'Kugou Japan chart',
    referer: 'http://m.kugou.com/',
    userAgent: 'Mozilla/5.0',
  });
}

export function parseKugouJapanSongs(payload) {
  return kugouParseSongs(payload, canonicalArtistFromEntry, { dedupe: true });
}

export function kugouJapanHistoryRecord(volume, entries, collectedAt = Date.now()) {
  if (!validDate(volume?.published_at) || !volume?.volid) {
    throw new Error('Kugou Japan chart volume is incomplete');
  }
  return kugouHistoryRecord({
    chart: 'japan_new_song_chart',
    rankId: KUGOU_JAPAN_CHART_RANK_ID,
    period: volume.published_at,
    publishedAt: volume.published_at,
    issue: volume.issue ?? null,
    volid: volume.volid,
    collectedAt,
    targets: KUGOU_JAPAN_CHART_TARGETS,
    entries,
  });
}

export function kugouJapanHistoryRows(record) {
  return kugouHistoryRows(record);
}

export function kugouJapanHistoryViewFromRecord(existing, record, updatedAt = Date.now()) {
  const history = (Array.isArray(existing?.history) ? existing.history : [])
    .filter((item) => item?.published_at !== record.published_at);
  history.push(...kugouJapanHistoryRows(record));
  history.sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || ''))
    || Number(a.rank) - Number(b.rank)
    || String(a.canonical_artist || '').localeCompare(String(b.canonical_artist || '')));
  const latestRankIn = record.entries.length
    ? record.published_at
    : existing?.coverage?.latest_rank_in || KUGOU_JAPAN_CHART_COVERAGE.latest_rank_in;
  return {
    version:1,
    service:'kugou_music',
    chart:'japan_new_song_chart',
    rank_id:KUGOU_JAPAN_CHART_RANK_ID,
    updated_at:Number(updatedAt),
    checked_at:Number(updatedAt),
    latest_volid:record.volid,
    coverage:{
      ...KUGOU_JAPAN_CHART_COVERAGE,
      ...(existing?.coverage || {}),
      latest_available:record.published_at,
      latest_checked:nextDate(record.published_at),
      latest_rank_in:latestRankIn,
      entries:Number(KUGOU_JAPAN_CHART_COVERAGE.entries || 0) + history.length,
    },
    history,
  };
}

export async function collectLatestKugouJapanHistory({ load, save, fetchImpl = fetch, now = Date.now() }) {
  const volumes = kugouJapanVolumeList(await fetchJson(fetchImpl, kugouJapanVolumeUrl()));
  const latest = volumes[0];
  if (!latest) throw new Error('Kugou Japan chart returned no date-based volumes');

  const existing = await load(KUGOU_JAPAN_CHART_HISTORY_VIEW_KEY);
  const staticLatest = String(KUGOU_JAPAN_CHART_COVERAGE.latest_available || '').slice(0, 10);
  const storedLatest = String(existing?.coverage?.latest_available || staticLatest).slice(0, 10);
  if (latest.published_at < storedLatest) {
    return { changed:false, stale:true, period:latest.published_at, stored_period:storedLatest, volid:latest.volid };
  }
  if (latest.published_at === storedLatest && (!existing || String(existing.latest_volid || '') === latest.volid)) {
    return { changed:false, period:latest.published_at, volid:latest.volid, entries:0 };
  }

  const songsPayload = await fetchJson(fetchImpl, kugouJapanSongsUrl(latest.volid));
  const sourceRows = songsPayload?.data?.info;
  if (!Array.isArray(sourceRows) || sourceRows.length === 0) {
    throw new Error('Kugou Japan chart returned an empty song list');
  }
  const entries = parseKugouJapanSongs(songsPayload);
  const record = kugouJapanHistoryRecord(latest, entries, now);
  const view = kugouJapanHistoryViewFromRecord(existing, record, now);
  await save(KUGOU_JAPAN_CHART_HISTORY_VIEW_KEY, view);
  return {
    changed:true,
    period:record.period,
    volid:record.volid,
    source_rows:sourceRows.length,
    entries:record.entries.length,
    view,
  };
}
