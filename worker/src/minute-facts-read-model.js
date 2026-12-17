import { integer, safePositiveIntegerOrNull as positiveInteger } from './shared-utils.js';

function normalizedIsrc(value) {
  return String(value || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function sameTrackIdentity(left, right) {
  const leftTrackId = positiveInteger(left?.track_id);
  const rightTrackId = positiveInteger(right?.track_id);
  if (leftTrackId != null && rightTrackId != null) return leftTrackId === rightTrackId;
  const leftIsrc = normalizedIsrc(left?.isrc);
  const rightIsrc = normalizedIsrc(right?.isrc);
  if (leftIsrc && rightIsrc) return leftIsrc === rightIsrc;
  const leftSpotifyId = String(left?.spotify_id || '').trim();
  const rightSpotifyId = String(right?.spotify_id || '').trim();
  return Boolean(leftSpotifyId && rightSpotifyId && leftSpotifyId === rightSpotifyId);
}

export function preserveReadModelTrackMetadata(queue, previousQueue) {
  if (!queue?.tracks?.length || !previousQueue?.tracks?.length) return queue;
  const previousByPosition = new Map(previousQueue.tracks.map((track, index) => [
    integer(track?.position) ?? index,
    track,
  ]));
  let changed = false;
  const tracks = queue.tracks.map((track, index) => {
    const position = integer(track?.position) ?? index;
    const previous = previousByPosition.get(position);
    if (!previous || !sameTrackIdentity(track, previous)) return track;
    const trackId = positiveInteger(track.track_id) ?? positiveInteger(previous.track_id);
    const title = track.title || previous.title || null;
    const artist = track.artist || previous.artist || null;
    const albumName = track.album_name || previous.album_name || null;
    const thumbnailUrl = track.thumbnail_url || previous.thumbnail_url || null;
    if (trackId === positiveInteger(track.track_id)
      && title === track.title
      && artist === track.artist
      && albumName === track.album_name
      && thumbnailUrl === track.thumbnail_url) return track;
    changed = true;
    return {
      ...track,
      ...(trackId != null ? { track_id: trackId } : {}),
      title,
      artist,
      album_name: albumName,
      thumbnail_url: thumbnailUrl,
    };
  });
  return changed ? { ...queue, tracks } : queue;
}

