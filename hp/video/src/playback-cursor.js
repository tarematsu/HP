const CURSOR_PATTERN = /^([01])\.([0-9]{1,10})\.([0-9]{1,20})$/;

export function parsePlaybackCursor(value) {
  const text = String(value || '');
  if (!text || text === 'start') return null;
  const match = CURSOR_PATTERN.exec(text);
  if (!match) return null;
  const phase = Number(match[1]);
  const shuffleKey = Number(match[2]);
  const videoId = Number(match[3]);
  if (!Number.isSafeInteger(shuffleKey) || !Number.isSafeInteger(videoId)) return null;
  return { phase, shuffleKey, videoId };
}

export function encodePlaybackCursor(phase, row) {
  return `${phase}.${Math.trunc(Number(row.shuffleKey) || 0)}.${Math.trunc(Number(row.id) || 0)}`;
}
