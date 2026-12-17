import { text, safeIntegerOrNull as integer } from './shared-utils.js';

export function labelAmazonMusicVariants(tracks) {
  return (Array.isArray(tracks) ? tracks : []).map((track) => {
    const title = text(track?.title) || '曲名不明';
    const album = text(track?.album);
    return {
      ...track,
      display_title: album && album !== title ? `${title} (${album})` : title,
    };
  });
}

export function addAmazonMusicRankChanges(tracks, history, snapshotDate) {
  const time = Date.parse(`${snapshotDate}T00:00:00Z`);
  if (!Number.isFinite(time)) return tracks;
  const previousDate = new Date(time - 86_400_000).toISOString().slice(0, 10);
  const previous = (Array.isArray(history) ? history : [])
    .find((item) => item?.snapshot_date === previousDate);
  const previousRanks = new Map();
  for (const track of Array.isArray(previous?.tracks) ? previous.tracks : []) {
    const id = text(track?.amazon_music_id);
    const rank = integer(track?.amazon_rank);
    if (id && rank != null && rank > 0) previousRanks.set(id, rank);
  }
  return (Array.isArray(tracks) ? tracks : []).map((track) => {
    const id = text(track?.amazon_music_id);
    const rank = integer(track?.amazon_rank);
    const previousRank = previousRanks.get(id);
    return {
      ...track,
      rank_change: id && rank != null && rank > 0 && previousRank != null
        ? previousRank - rank
        : null,
    };
  });
}

