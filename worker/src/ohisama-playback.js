import { requireStationheadSourceProfile } from '../../packages/sh-shared/stationhead-source.mjs';
import { extractQueue } from './collector-payload.js';
import { materializeCurrentPlaybackWindow } from './queue-materialization.js';
import { publishStationheadPlaybackDay } from './stationhead-playback-publication.js';
import {
  playbackDailyPublic,
  stationheadPlaybackTrackKey as trackKey,
  transitionedStationheadTracks as transitionedOhisamaTracks,
  stationheadPlaybackInteger as integer,
  stationheadPlaybackText as text,
} from './stationhead-playback-core.js';
import { canonicalizeStationheadPlayback } from './stationhead-playback-identity.js';
import { publishStationheadLikesReadModel } from './stationhead-likes-read-model.js';
import {
  loadStationheadPlaybackState,
  planStationheadPlaybackDaily,
  runStationheadPlaybackStatements,
  saveStationheadPlaybackState,
} from './stationhead-playback-store.js';
export const OHISAMA_PLAYBACK_HOT_STATE_KEY = requireStationheadSourceProfile('ohisama').playbackHotKey;

function publicTrack(track, eventKey, expectedStartAt, current = false) {
  const spotifyId = text(track?.spotify_id);
  return {
    event_key: eventKey,
    track_key: trackKey(track),
    position: integer(track?.position),
    queue_track_id: integer(track?.queue_track_id),
    stationhead_track_id: integer(track?.stationhead_track_id),
    spotify_id: spotifyId,
    isrc: text(track?.isrc)?.toUpperCase() || null,
    title: text(track?.title || track?.display_title),
    artist: text(track?.artist),
    thumbnail_url: text(track?.thumbnail_url, 2_048),
    duration_ms: Math.max(0, integer(track?.duration_ms) || 0),
    bite_count: integer(track?.bite_count),
    expected_start_at: integer(expectedStartAt),
    ...(spotifyId ? { spotify_url: `https://open.spotify.com/track/${spotifyId}` } : {}),
    ...(current ? { is_current: true } : {}),
  };
}

export function resolveOhisamaPlaybackWindow(channel, stationId, observedAt) {
  const sourceQueue = extractQueue(channel, stationId);
  const tracks = Array.isArray(sourceQueue?.tracks) ? sourceQueue.tracks : [];
  if (!sourceQueue || !tracks.length) {
    return {
      queue: [],
      queue_status: null,
      queue_revision: '',
    };
  }

  const queue = materializeCurrentPlaybackWindow(sourceQueue, observedAt, 6);
  const sourceStart = integer(queue?.source_start_time ?? sourceQueue.start_time);
  const paused = Boolean(queue?.is_paused);
  const visible = (Array.isArray(queue?.tracks) ? queue.tracks : []).map((track, offset) => {
    const position = integer(track?.position) ?? offset;
    const identity = trackKey(track) || `position:${position}`;
    const eventKey = [
      queue.queue_id ?? '',
      sourceStart ?? '',
      position,
      track.queue_track_id ?? '',
      identity,
    ].join(':');
    return publicTrack(track, eventKey, track?.expected_start_at, offset === 0);
  });
  const current = visible[0] || null;
  const duration = Math.max(0, integer(current?.duration_ms) || 0);
  const currentStart = integer(current?.expected_start_at);
  const progressMs = currentStart == null
    ? 0
    : Math.max(0, duration ? Math.min(duration, observedAt - currentStart) : 0);
  const remainingTotal = Math.max(0, integer(queue?.total_track_count) || visible.length);
  const currentPosition = integer(current?.position) ?? 0;

  return {
    queue: visible,
    queue_status: {
      is_paused: paused,
      playing: visible.length > 0 && !paused,
      current_index: visible.length ? 0 : -1,
      progress_ms: progressMs,
      anchor_at: currentStart ?? observedAt - progressMs,
      total_items: remainingTotal,
      returned_items: visible.length,
      loaded_items: visible.length,
      has_more: remainingTotal > visible.length,
    },
    queue_revision: `${queue.queue_id ?? ''}:${sourceStart ?? ''}:${currentPosition}:${visible.length}`,
  };
}

export { transitionedOhisamaTracks };

function likeStatements(db, stationId, track, observedAt) {
  const count = integer(track?.bite_count);
  const trackId = integer(track?.track_id);
  if (trackId == null || count == null) return [];
  // Observation only: the R2 hot state/read model carry the current value,
  // and rebuild-ohisama-track-history derives the latest metadata from
  // observations, so a current-value mirror duplicated each change.
  const observation = db.prepare(`INSERT OR REPLACE INTO sh_track_like_observations(
      station_id,track_id,track_key,spotify_id,isrc,title,artist,like_count,observed_at
    ) VALUES(?,?,?,?,?,?,?,?,?)`)
    .bind(stationId, trackId, track.track_key, track.spotify_id || null, track.isrc || null,
      track.title || null, track.artist || null, count, observedAt);
  return [observation];
}

export async function captureOhisamaPlayback(env, channel, collection, observedAt = Date.now()) {
  const db = env?.OHISAMA_DB;
  const catalogDb = env?.MINUTE_DB;
  const bucket = env?.PAGES_RESPONSE_R2;
  if (!db?.prepare) throw new Error('OHISAMA_DB binding is missing');
  if (!catalogDb?.prepare) throw new Error('MINUTE_DB binding is missing');

  const stationId = integer(collection?.station_id);
  const playback = resolveOhisamaPlaybackWindow(channel, stationId, observedAt);
  const loaded = await loadStationheadPlaybackState(bucket, OHISAMA_PLAYBACK_HOT_STATE_KEY);
  // Match Buddies: an inaccessible/corrupt R2 checkpoint is not an empty
  // playback history. Fail closed rather than replaying an already seen song.
  if (!loaded.available) {
    return {
      ...playback,
      transitions_written: 0,
      like_changes_written: 0,
      likes_published: false,
      state_saved: false,
      skipped: true,
      reason: 'playback-r2-unavailable',
    };
  }
  const previous = loaded.state;
  const previousAt = integer(previous?.updated_at);
  if (previousAt != null && previousAt > observedAt) {
    // Ignore out-of-order retries before writing plays, likes, or hot state.
    return {
      ...playback,
      transitions_written: 0,
      like_changes_written: 0,
      likes_published: false,
      state_saved: false,
      skipped: true,
      reason: 'stale-playback-observation',
    };
  }
  const canonicalState = await canonicalizeStationheadPlayback(
    catalogDb,
    null,
    playback.queue,
    previous,
    observedAt,
    { channelId: 'ohisama' },
  );
  playback.queue = canonicalState.tracks;
  const transitions = transitionedOhisamaTracks(previous?.queue, playback.queue, {
    previousObservedAt: previous?.updated_at,
    observedAt,
    previousPaused: Boolean(previous?.queue_status?.is_paused),
    currentPaused: Boolean(playback?.queue_status?.is_paused),
  });

  const { daily, completedDay, completedDays, statements } = planStationheadPlaybackDaily(
    db, stationId, canonicalState.daily, transitions, observedAt, 'Ohisama',
  );

  const likes = canonicalState.likes;
  let likeChanges = 0;
  for (const track of playback.queue) {
    const trackId = integer(track?.track_id);
    if (trackId == null || integer(track?.bite_count) == null) continue;
    const key = String(trackId);
    const previousLike = likes[key];
    if (integer(previousLike?.like_count) === integer(track.bite_count)) continue;
    likeChanges += 1;
    likes[key] = {
      track_id: trackId,
      track_key: track.track_key || previousLike?.track_key || null,
      spotify_id: track.spotify_id || previousLike?.spotify_id || null,
      isrc: track.isrc || previousLike?.isrc || null,
      title: track.title || previousLike?.title || null,
      artist: track.artist || previousLike?.artist || null,
      like_count: integer(track.bite_count),
      observed_at: observedAt,
    };
    statements.push(...likeStatements(db, stationId, track, observedAt));
  }

  await runStationheadPlaybackStatements(db, statements);
  // Publish only on a like change (or a retry of a failed publish);
  // unchanged runs settle the 6h cadence gate from R2 head metadata
  // instead of loading and recomputing the full ranking every run.
  const likesPublication = await publishStationheadLikesReadModel(
    bucket,
    'ohisama',
    likes,
    observedAt,
    { changed: likeChanges > 0 || Boolean(previous?.likes_publish_pending) },
  ).catch((error) => {
    console.warn(JSON.stringify({
      event: 'ohisama_likes_publication_failed',
      error: String(error?.message || error).slice(0, 500),
    }));
    return { published: false, reason: 'error' };
  });
  for (const day of completedDays) {
    await publishStationheadPlaybackDay(bucket, 'ohisama', day, observedAt);
  }
  if (transitions.length || completedDay) {
    await publishStationheadPlaybackDay(bucket, 'ohisama', playbackDailyPublic(daily), observedAt);
  }
  const state = {
    version: 2,
    updated_at: observedAt,
    station_id: stationId,
    queue: playback.queue,
    queue_status: playback.queue_status,
    queue_revision: playback.queue_revision,
    daily,
    likes,
    // A failed publish retries on the next run even without a new
    // like change; a cadence skip means the model is already fresh.
    likes_publish_pending: !likesPublication?.published
      && likesPublication?.reason !== 'cadence',
  };
  await saveStationheadPlaybackState(bucket, OHISAMA_PLAYBACK_HOT_STATE_KEY, state, observedAt);

  return {
    ...playback,
    daily: playbackDailyPublic(daily),
    completed_day: completedDay,
    likes: Object.values(likes)
      .sort((left, right) => (integer(right.like_count) || 0) - (integer(left.like_count) || 0)),
    transitions_written: transitions.length,
    like_changes_written: statements.length - transitions.length - completedDays.length,
    likes_published: Boolean(likesPublication?.published),
  };
}


