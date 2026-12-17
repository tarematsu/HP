// Shared normalization helpers used by both collector/ (Node.js CLI) and
// worker/src (Cloudflare Worker). These are pure, value-based functions with
// no dependency on either runtime's environment (no `process.env`, no
// Workers `env` bindings) so they can be safely imported from both.

export function finiteNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function positiveNumber(value, fallback) {
  const n = Number(value ?? fallback);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function highResolutionArtwork(url) {
  return url
    ? String(url)
      .replace(/\/\d+x\d+bb\./, '/600x600bb.')
      .replace(/\/\d+x\d+-\d+\./, '/600x600-75.')
    : null;
}

export function cleanSpotifyTitle(rawTitle) {
  const cleaned = String(rawTitle || '')
    .replace(/\s*\|\s*Spotify\s*$/i, '')
    .replace(/\s*-\s*song and lyrics by\s*/i, ' \u2014 ')
    .trim();
  const parts = cleaned.split(/\s+[\u2014\u2013]\s+/);
  const title = parts[0] || rawTitle || null;
  const artist = parts.length > 1 ? parts.slice(1).join(' \u2014 ') : null;
  const displayTitle = cleaned || rawTitle || null;
  return {
    title,
    artist,
    // Both casings are provided: collector call sites read `display_title`,
    // worker call sites read `displayTitle`.
    display_title: displayTitle,
    displayTitle,
  };
}


export function formatNogizakaBroadcastContent(event) {
  const raw = String(event?.event_name || event?.title || '')
    .replace(/[「」]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  const underLive = raw.match(/(\d+(?:st|nd|rd|th))(?:SG)?\s*アンダーライブ/iu);
  if (underLive) return `${underLive[1]} アンダーライブ セットリスト`;
  const cleaned = raw
    .replace(/\s*Stationhead\s*(?:リスニングパーティー|Listening Party)?.*$/iu, '')
    .replace(/\s*リスニングパーティー.*$/u, '')
    .replace(/\s*開催決定[！!。]?\s*$/u, '')
    .trim();
  return cleaned || '乃木坂46 公式リスパ';
}
