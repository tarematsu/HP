import { enabled, positiveInteger } from './shared-utils.js';
export function stationheadPlaybackEnabled(env = {}) {
  return enabled(
    env.STATIONHEAD_R2_PLAYBACK_ENABLED
      ?? env.BUDDIES_R2_PLAYBACK_ENABLED,
  );
}

export function stationheadPlaybackVisibleTracks(env = {}, fallback = 6) {
  return positiveInteger(
    env.STATIONHEAD_PLAYBACK_VISIBLE_TRACKS
      ?? env.BUDDIES_PLAYBACK_VISIBLE_TRACKS,
    fallback,
    20,
  );
}
