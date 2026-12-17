// Leaf helpers shared by the Kugou ACG and Japan chart collectors. The two
// charts differ in period/issue semantics, artist matching, fetch headers
// and error labels; those stay in the per-chart modules, which re-export
// their historical names as thin wrappers over these helpers.

export function kugouDateFromVolume(value) {
  const text = String(value || '');
  const compact = text.match(/(?:^|\D)(20\d{2})(\d{2})(\d{2})(?:\D|$)/);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  const separated = text.match(/(?:^|\D)(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?:\D|$)/);
  if (!separated) return '';
  return `${separated[1]}-${String(Number(separated[2])).padStart(2, '0')}-${String(Number(separated[3])).padStart(2, '0')}`;
}

export function kugouVolumeUrl(rankId) {
  const params = new URLSearchParams({ rankid: String(rankId), ranktype: '1', plat: '0', with_rest_tag: '1' });
  return `http://mobilecdnbj.kugou.com/api/v3/rank/vol?${params}`;
}

export function kugouSongsUrl(rankId, volid) {
  const params = new URLSearchParams({
    rankid: String(rankId), volid: String(volid), pagesize: '100', page: '1',
    version: '9108', ranktype: '1', plat: '0', with_res_tag: '1',
  });
  return `http://mobilecdnbj.kugou.com/api/v3/rank/song?${params}`;
}

export function parseKugouApiJson(value) {
  const text = String(value ?? '')
    .replaceAll('<!--KG_TAG_RES_START-->', '')
    .replaceAll('<!--KG_TAG_RES_END-->', '')
    .trim();
  if (!text) throw new Error('Kugou ACG returned an empty response');
  return JSON.parse(text);
}

export async function kugouFetchJson(fetchImpl, url, { label, referer, userAgent }) {
  const response = await fetchImpl(url, {
    headers: { accept: 'application/json,text/plain,*/*', referer, 'user-agent': userAgent },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`${label} HTTP ${response.status}`);
  let payload;
  if (typeof response?.text === 'function') payload = parseKugouApiJson(await response.text());
  else if (typeof response?.json === 'function') payload = await response.json();
  else throw new Error(`${label} response body is unavailable`);
  if (Number(payload?.status) !== 1 || Number(payload?.errcode || 0) !== 0) {
    throw new Error(`${label} provider error`);
  }
  return payload;
}

export function kugouArtistCandidates(entry) {
  const filename = String(entry?.filename || entry?.FileName || '');
  const artistPart = filename.split(/\s+-\s+/, 1)[0] || '';
  return [
    artistPart,
    entry?.singername,
    entry?.SingerName,
    entry?.author_name,
    entry?.AuthorName,
    ...(Array.isArray(entry?.authors) ? entry.authors.flatMap((author) => [author?.author_name, author?.name]) : []),
  ].filter(Boolean);
}

export function kugouTitleFromEntry(entry) {
  const filename = String(entry?.filename || entry?.FileName || '').trim();
  const split = filename.match(/^.+?\s+-\s+(.+)$/u);
  return String(entry?.remark || entry?.songname || entry?.SongName || split?.[1] || filename || '').trim() || null;
}

export function kugouTrackIdFromEntry(entry) {
  const direct = entry?.album_audio_id ?? entry?.audio_id ?? entry?.Audioid ?? entry?.audioid;
  if (direct != null && String(direct)) return String(direct);
  const hash = entry?.hash || entry?.FileHash || entry?.filehash;
  return hash ? `hash:${String(hash).toUpperCase()}` : null;
}

// Japan dedupes repeated track ids; ACG historically does not.
export function kugouParseSongs(payload, canonicalArtistFromEntry, { dedupe = false } = {}) {
  const rows = Array.isArray(payload?.data?.info) ? payload.data.info : [];
  const seen = new Set();
  const parsed = [];
  rows.forEach((entry, index) => {
    const canonicalArtist = canonicalArtistFromEntry(entry);
    const trackId = kugouTrackIdFromEntry(entry);
    if (!canonicalArtist || !trackId || (dedupe && seen.has(trackId))) return;
    seen.add(trackId);
    parsed.push({
      position: index + 1,
      canonical_artist: canonicalArtist,
      track_id: trackId,
      title: kugouTitleFromEntry(entry),
      filename: entry?.filename || entry?.FileName || null,
      hash: entry?.hash || entry?.FileHash || entry?.filehash || null,
    });
  });
  return parsed;
}

export function kugouHistoryRecord({ chart, rankId, period, publishedAt, issue, volid, collectedAt, targets, entries }) {
  const filtered = (Array.isArray(entries) ? entries : [])
    .filter((entry) => targets.includes(entry.canonical_artist));
  return {
    version: 1,
    service: 'kugou_music',
    chart,
    rank_id: rankId,
    period,
    published_at: publishedAt,
    issue,
    volid: String(volid),
    collected_at: Number(collectedAt),
    source_url: `https://www.kugou.com/yy/rank/home/1-${rankId}.html?from=rank`,
    counts: Object.fromEntries(targets.map((artist) => [artist,
      filtered.filter((entry) => entry.canonical_artist === artist).length])),
    entries: filtered.map((entry) => ({
      position: Number(entry.position), canonical_artist: entry.canonical_artist,
      track_id: entry.track_id, title: entry.title ?? null,
      filename: entry.filename ?? null, hash: entry.hash ?? null,
    })),
  };
}

export function kugouHistoryRows(record) {
  return (Array.isArray(record?.entries) ? record.entries : []).map((entry) => ({
    period: record.period, published_at: record.published_at, issue: record.issue,
    volid: record.volid, canonical_artist: entry.canonical_artist,
    rank: Number(entry.position), title: entry.title ?? null, track_id: entry.track_id ?? null,
  }));
}
