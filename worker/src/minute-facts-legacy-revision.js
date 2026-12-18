import {
  bool,
  integer,
  text,
  timestampMs,
} from './minute-facts-normalize.js';

export const PLAYBACK_STATE_HEARTBEAT_MS = 20 * 60_000;

export async function updatePlaybackState(db, input) {
  const { channelId, sessionId, revisionId, queueStartTime, observedAt, isPaused } = input;
  const previous = Object.hasOwn(input, 'previous')
    ? input.previous
    : await db.prepare('SELECT * FROM sh_playback_current WHERE channel_id=?')
      .bind(channelId).first();
  const paused = bool(isPaused) === 1;
  const delayed = previous && observedAt < Number(previous.last_observed_at || 0);
  if (delayed) return { ...previous, current_position: null, delayed: true };

  const revisionChanged = Number(previous?.revision_id || 0) !== Number(revisionId || 0);
  const sameQueueInstance = Boolean(previous)
    && Number(previous.session_id || 0) === Number(sessionId || 0)
    && Number(previous.queue_start_time || 0) === Number(queueStartTime || 0);
  const resetPauseState = revisionChanged && !sameQueueInstance;
  let pausedTotal = resetPauseState ? 0 : Number(previous?.paused_total_ms || 0);
  let pauseStartedAt = resetPauseState ? (paused ? observedAt : null) : integer(previous?.pause_started_at);
  const wasPaused = resetPauseState ? false : Number(previous?.is_paused || 0) === 1;

  if (!resetPauseState && !wasPaused && paused) pauseStartedAt = observedAt;
  if (!resetPauseState && wasPaused && !paused) {
    if (pauseStartedAt != null) pausedTotal += Math.max(0, observedAt - pauseStartedAt);
    pauseStartedAt = null;
  }
  const activePause = paused && pauseStartedAt != null ? Math.max(0, observedAt - pauseStartedAt) : 0;
  const elapsed = queueStartTime == null
    ? null
    : Math.max(0, observedAt - queueStartTime - pausedTotal - activePause);
  let currentItem = null;
  let currentPosition = null;
  if (elapsed != null) {
    currentItem = await db.prepare(`SELECT position,track_id,schedule_valid
      FROM sh_queue_revision_items
      WHERE revision_id=? AND schedule_valid=1
        AND playback_offset_ms<=? AND playback_offset_ms+duration_ms>?
      ORDER BY position ASC LIMIT 1`).bind(revisionId, elapsed, elapsed).first();
    currentPosition = integer(currentItem?.position);
  }

  await db.prepare(`INSERT INTO sh_playback_current(
      channel_id,session_id,revision_id,queue_start_time,is_paused,paused_total_ms,
      pause_started_at,last_observed_at,current_position
    ) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(channel_id) DO UPDATE SET
      session_id=excluded.session_id,revision_id=excluded.revision_id,
      queue_start_time=excluded.queue_start_time,is_paused=excluded.is_paused,
      paused_total_ms=excluded.paused_total_ms,pause_started_at=excluded.pause_started_at,
      last_observed_at=excluded.last_observed_at,current_position=excluded.current_position
    WHERE excluded.last_observed_at>=sh_playback_current.last_observed_at
      AND (
        excluded.session_id IS NOT sh_playback_current.session_id
        OR excluded.revision_id IS NOT sh_playback_current.revision_id
        OR excluded.queue_start_time IS NOT sh_playback_current.queue_start_time
        OR excluded.is_paused IS NOT sh_playback_current.is_paused
        OR excluded.paused_total_ms IS NOT sh_playback_current.paused_total_ms
        OR excluded.pause_started_at IS NOT sh_playback_current.pause_started_at
        OR excluded.current_position IS NOT sh_playback_current.current_position
        OR excluded.last_observed_at-sh_playback_current.last_observed_at>=?
      )`).bind(
    channelId, sessionId, revisionId, queueStartTime, paused ? 1 : 0, pausedTotal,
    pauseStartedAt, observedAt, currentPosition, PLAYBACK_STATE_HEARTBEAT_MS,
  ).run();
  return {
    revision_id: revisionId,
    is_paused: paused ? 1 : 0,
    current_position: currentPosition,
    current_track_id: integer(currentItem?.track_id),
    current_schedule_valid: Number(currentItem?.schedule_valid || 0),
    delayed: false,
  };
}

export async function writeCurrentBite(db, input) {
  const { channelId, stationId, revisionId, position, observedAt, queue } = input;
  if (position == null) return null;
  const tracks = Array.isArray(queue?.tracks) ? queue.tracks : [];
  const indexedTrack = tracks[position];
  const sourceTrack = indexedTrack && (integer(indexedTrack.position) ?? position) === position
    ? indexedTrack
    : tracks.find((track, index) => (integer(track?.position) ?? index) === position);
  const biteCount = integer(sourceTrack?.bite_count);
  if (biteCount == null) return null;
  let trackId = integer(input.trackId);
  if (!Object.hasOwn(input, 'trackId')) {
    const item = await db.prepare(`SELECT track_id FROM sh_queue_revision_items
      WHERE revision_id=? AND position=?`).bind(revisionId, position).first();
    trackId = integer(item?.track_id);
  }
  const occurrenceKey = `revision:${revisionId}:${position}`;
  const trackKey = String(
    sourceTrack?.queue_track_id
      ?? sourceTrack?.stationhead_track_id
      ?? sourceTrack?.spotify_id
      ?? sourceTrack?.isrc
      ?? `track:${revisionId}:${position}`,
  );
  await db.prepare(`INSERT OR IGNORE INTO sh_track_counter_changes(
      observed_at,occurrence_key,channel_id,station_id,queue_id,queue_start_time,
      queue_position,queue_track_id,stationhead_track_id,spotify_id,isrc,
      queue_revision_id,track_id,track_key,count_value,source,source_record_id
    ) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
    WHERE ? IS NOT (
      SELECT count_value FROM sh_track_counter_current WHERE occurrence_key=?
    )
    AND NOT EXISTS (
      SELECT 1 FROM sh_queue_revision_items
      WHERE revision_id=? AND position=? AND bite_count=?
    )`).bind(
    integer(observedAt), occurrenceKey, integer(channelId), integer(stationId), integer(queue?.queue_id),
    timestampMs(queue?.start_time), integer(position), integer(sourceTrack?.queue_track_id),
    integer(sourceTrack?.stationhead_track_id), text(sourceTrack?.spotify_id),
    text(sourceTrack?.isrc), integer(revisionId), trackId, trackKey,
    biteCount, 'live_collector', `live:${channelId}:${revisionId}:${position}:${observedAt}:${biteCount}`,
    biteCount, occurrenceKey,
    integer(revisionId), integer(position), biteCount,
  ).run();
  return biteCount;
}
