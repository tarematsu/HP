import { text, objectValue as object } from './shared-utils.js';

const MAX_TRACKS = 500;

function deepValues(value, visit, depth = 0) {
  if (depth > 20 || value === null || value === undefined) return;
  if (Array.isArray(value)) {
    for (const child of value) deepValues(child, visit, depth + 1);
    return;
  }
  const entry = object(value);
  if (!entry) return;
  visit(entry);
  for (const child of Object.values(entry)) deepValues(child, visit, depth + 1);
}

function stringValue(value) {
  if (typeof value === 'string') return text(value);
  const entry = object(value);
  return text(entry?.text ?? entry?.value ?? entry?.label ?? entry?.title);
}

function idFromUrl(value, kind = 'tracks') {
  const input = text(value);
  if (!input) return null;
  const match = input.match(new RegExp(`/${kind}/([A-Za-z0-9]+)`, 'i'));
  return match?.[1] || null;
}

function amazonTrackId(node) {
  const storageKey = text(node?.iconButton?.observer?.storageKey ?? node?.observer?.storageKey);
  if (storageKey) {
    const parts = storageKey.split(':').filter(Boolean);
    if (parts.length >= 2 && /^[A-Za-z0-9]+$/.test(parts.at(-1))) return parts.at(-1);
  }
  for (const value of [
    node?.deeplink,
    node?.url,
    node?.href,
    node?.primaryTextLink?.deeplink,
    node?.secondaryTextLink?.deeplink,
  ]) {
    const id = idFromUrl(value);
    if (id) return id;
  }
  const type = text(node?.type ?? node?.contentType ?? node?.entityType)?.toLowerCase() || '';
  if (type.includes('track') || type.includes('song')) {
    for (const value of [node?.id, node?.asin, node?.trackId, node?.track_id]) {
      const id = text(value);
      if (id && /^[A-Za-z0-9]+$/.test(id)) return id;
    }
  }
  return null;
}

function normalizedIsrc(value) {
  const isrc = text(value)?.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || null;
  return isrc && /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(isrc) ? isrc : null;
}

function isrcFromNode(node) {
  for (const key of ['isrc', 'ISRC', 'isrcCode', 'isrc_code']) {
    const direct = normalizedIsrc(node?.[key]);
    if (direct) return direct;
  }
  return null;
}

function artistFromNode(node) {
  const direct = stringValue(node?.artist ?? node?.artistName ?? node?.artist_name);
  if (direct) return direct;
  const secondary = stringValue(node?.secondaryText ?? node?.secondaryText1 ?? node?.subtitle);
  if (secondary) return secondary;
  const artists = Array.isArray(node?.artists) ? node.artists : [];
  const names = artists.map((artist) => stringValue(artist?.name ?? artist)).filter(Boolean);
  return names.length ? names.join(', ') : null;
}

function titleFromNode(node) {
  const direct = stringValue(node?.title ?? node?.name ?? node?.primaryText);
  return direct?.replace(/^\d+\.\s*/u, '') || null;
}

function albumFromNode(node) {
  return stringValue(node?.album?.name ?? node?.albumName ?? node?.album_name);
}

function imageFromNode(node) {
  const image = node?.image ?? node?.cover ?? node?.artwork;
  if (typeof image === 'string') return text(image);
  return text(image?.url ?? image?.src ?? image?.uri);
}

function extractFromJson(root) {
  const tracks = [];
  const seen = new Set();
  deepValues(root, (node) => {
    const amazonMusicId = amazonTrackId(node);
    if (!amazonMusicId || seen.has(amazonMusicId)) return;
    const title = titleFromNode(node);
    const artist = artistFromNode(node);
    const isrc = isrcFromNode(node);
    if (!title && !artist && !isrc) return;
    seen.add(amazonMusicId);
    tracks.push({
      amazon_music_id: amazonMusicId,
      title,
      artist,
      album: albumFromNode(node),
      image: imageFromNode(node),
      isrc,
    });
  });
  return tracks;
}

function embeddedJsonDocuments(html) {
  const documents = [];
  for (const match of String(html || '').matchAll(/<script[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      documents.push(JSON.parse(match[1]));
    } catch {
      // Ignore non-JSON application/json blocks.
    }
  }
  return documents;
}

function htmlTrackFallback(html) {
  const tracks = [];
  const seen = new Set();
  for (const match of String(html || '').matchAll(/(?:href|url)=["'][^"']*\/tracks\/([A-Za-z0-9]+)[^"']*["']/gi)) {
    const id = match[1];
    if (!seen.has(id)) {
      seen.add(id);
      tracks.push({ amazon_music_id: id, title: null, artist: null, album: null, image: null, isrc: null });
    }
  }
  return tracks;
}

export function extractAmazonMusicTracks(value) {
  const tracks = typeof value === 'string'
    ? embeddedJsonDocuments(value).flatMap(extractFromJson)
    : extractFromJson(value);
  const seen = new Set();
  const unique = tracks.filter((track) => {
    if (!track.amazon_music_id || seen.has(track.amazon_music_id)) return false;
    seen.add(track.amazon_music_id);
    return true;
  });
  if (unique.length || typeof value !== 'string') return unique.slice(0, MAX_TRACKS);
  return htmlTrackFallback(value).slice(0, MAX_TRACKS);
}

