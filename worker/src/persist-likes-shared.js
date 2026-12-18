import { num } from '../../packages/sh-shared/api-utils.mjs';
import {
  normalizedTrackIsrc,
  normalizedTrackSpotifyId,
  observationTrackKey,
} from '../../packages/sh-shared/d1-lean-ingest.mjs';
import { JSON_QUEUE_SEND_OPTIONS } from './shared-utils.js';

const EMPTY_TRACKS = Object.freeze([]);

export function uniqueNumbers(values) {
  const seen = new Set();
  const result = [];
  for (const value of values || []) {
    const number = num(value);
    if (number == null || seen.has(number)) continue;
    seen.add(number);
    result.push(number);
  }
  return result;
}

export function analyzeQueueIdentity(tracks) {
  const trackKeys = new Set();
  const isrcs = new Set();
  const spotifyIds = new Set();
  for (const track of Array.isArray(tracks) ? tracks : EMPTY_TRACKS) {
    const isrc = normalizedTrackIsrc(track);
    if (isrc) isrcs.add(isrc);
    const spotifyId = normalizedTrackSpotifyId(track);
    if (!isrc && spotifyId) spotifyIds.add(spotifyId);
    const trackKey = observationTrackKey(track);
    if (trackKey) trackKeys.add(trackKey);
  }
  return {
    trackKeys: [...trackKeys],
    isrcs: [...isrcs],
    spotifyIds: [...spotifyIds],
  };
}

export function compactMaterializationData(data, analysis) {
  const tracks = Array.isArray(data?.tracks) ? data.tracks : EMPTY_TRACKS;
  return {
    station_id: data?.station_id ?? null,
    queue_id: data?.queue_id ?? null,
    start_time: data?.start_time ?? null,
    source_structural_hash: data?.source_structural_hash ?? analysis?.source_structural_hash ?? null,
    source_likes_hash: data?.source_likes_hash ?? analysis?.source_likes_hash ?? null,
    total_track_count: Number(data?.total_track_count || tracks.length || 0),
    materialized_track_count: Number(data?.materialized_track_count || tracks.length || 0),
  };
}

export async function sendContinuation(env, message, dependencies) {
  if (dependencies?.sendPersistenceContinuation) {
    await dependencies.sendPersistenceContinuation(message);
    return true;
  }
  if (!env?.PERSIST_QUEUE?.send) return false;
  await env.PERSIST_QUEUE.send(message, JSON_QUEUE_SEND_OPTIONS);
  return true;
}
