import { canonicalizeAppleMusicPlaylistPresentation } from './apple-music-playlist-canonical-presentation.js';
import {
  APPLE_MUSIC_PLAYLIST_BATCH_SIZE,
  collectAppleMusicPlaylists,
} from './apple-music-playlist-collector.js';
import {
  AMAZON_MUSIC_TRACK_PLAYLIST_BATCH_SIZE,
  collectAmazonMusicTrackPlaylists,
} from './amazon-music-track-playlist-collector.js';
import { amazonMusicTrackPlaylistFetch } from './amazon-music-track-playlist-fetch.js';
import { publishAmazonMusicTrackPlaylistModel } from './amazon-music-track-playlist-publisher.js';
import { MUSIC_PLAYLIST_REFRESH_CRON } from './scheduled-crons.js';
import {
  SPOTIFY_PLAYLIST_BATCH_SIZE,
  collectSpotifyPlaylists,
} from './spotify-playlist-collector.js';

export { MUSIC_PLAYLIST_REFRESH_CRON };

// A full sweep is ~680 Apple playlists / ~860 Amazon tracks at 2 per batch,
// so the chain cap must exceed ~450 batches or a run can never complete.
// Each batch is a separate queue invocation; per-invocation CPU is what the
// 50ms exceededCpu cap applies to, so batches stay small and intermediate
// batches defer full-model publication to the final batches.
const MAX_BATCHES = 600;
export const MUSIC_PLAYLIST_QUEUE_TYPES = Object.freeze([
  'spotify-playlists',
  'apple-playlists',
  'amazon-track-playlists',
]);

function nextMessage(message, handled, target) {
  const processed = Math.max(0, Number(message?.processed) || 0) + Math.max(0, Number(handled) || 0);
  const batch = Math.max(0, Number(message?.batch) || 0) + 1;
  return {
    ...message,
    processed,
    target: Math.max(Number(message?.target) || 0, Number(target) || 0),
    batch,
  };
}

function shouldContinue(message) {
  return message.batch < MAX_BATCHES && message.processed < message.target;
}

// Publish the full public model only near the end of a sweep: when the
// remaining work fits in about two batches. The two-batch margin means the
// model is still refreshed even if the target grows slightly or the chain
// ends a batch earlier than estimated.
function deferPublish(message, batchSize) {
  const target = Number(message?.target) || 0;
  const processed = Number(message?.processed) || 0;
  return target > 0 && processed + batchSize * 2 < target;
}

async function enqueueNext(env, message) {
  if (!env?.MUSIC_PLAYLIST_QUEUE?.send) throw new Error('MUSIC_PLAYLIST_QUEUE producer binding is required');
  await env.MUSIC_PLAYLIST_QUEUE.send(message);
}

async function runSpotify(env, message) {
  const first = Number(message?.batch || 0) === 0;
  // Like Apple/Amazon, intermediate batches only advance the sweep
  // state; the full model (canonicalize D1 reads + 2 extra R2 puts)
  // is published on the final batches. The first batch also defers:
  // its target is still unknown, so deferPublish cannot tell whether
  // more batches follow.
  const defer = first || deferPublish(message, SPOTIFY_PLAYLIST_BATCH_SIZE);
  const result = await collectSpotifyPlaylists(env, Date.now(), fetch, {
    discover: first,
    publish: !defer,
  });
  const next = nextMessage(message, result?.scanned_playlists, result?.known_playlists);
  if (shouldContinue(next)) {
    await enqueueNext(env, next);
  } else if (defer) {
    // The chain ended on a deferred batch (tiny sweep, or the batch
    // cap): guarantee the final publish in its own invocation
    // instead of leaving the public model stale until the next sweep.
    await enqueueNext(env, {
      message_type: 'spotify-playlists-publish',
      run_id: message?.run_id,
      batch: next.batch,
      processed: next.processed,
      target: next.target,
    });
  }
  return { ...result, processed: next.processed, target: next.target, batches: next.batch, complete: !shouldContinue(next) };
}

async function runSpotifyPublish(env, message) {
  const result = await collectSpotifyPlaylists(env, Date.now(), fetch, {
    discover: false,
    publish: true,
  });
  return {
    ...result,
    processed: Number(message?.processed) || 0,
    target: Number(message?.target) || 0,
    batches: Number(message?.batch) || 0,
    complete: true,
  };
}

async function runApple(env, message) {
  const first = Number(message?.batch || 0) === 0;
  // First batch only discovers seed links (9 large pages); scanning playlist
  // pages in the same invocation stacked both costs. Later batches skip
  // discovery and, until near the end, defer full-model publication.
  // force bypasses the daily gate for chain continuation without the old
  // read/rewrite of the full state object before every batch.
  const result = await collectAppleMusicPlaylists(env, Date.now(), fetch, {
    discover: first,
    force: true,
    publish: !first && !deferPublish(message, APPLE_MUSIC_PLAYLIST_BATCH_SIZE),
    maxPlaylists: first ? 0 : APPLE_MUSIC_PLAYLIST_BATCH_SIZE,
  });
  const known = Number(result?.discovered_playlists || result?.known_playlists || 0);
  const next = nextMessage(message, result?.scanned_playlists, known);
  if (shouldContinue(next)) {
    await enqueueNext(env, next);
  } else {
    // Canonical presentation runs in its own invocation instead of stacking
    // on top of the final collection batch.
    await enqueueNext(env, {
      message_type: 'apple-playlists-canonicalize',
      run_id: message?.run_id,
      batch: next.batch,
      processed: next.processed,
      target: next.target,
    });
  }
  return { ...result, processed: next.processed, target: next.target, batches: next.batch, complete: !shouldContinue(next) };
}

async function runAmazon(env, message) {
  const observedAt = Date.now();
  const defer = deferPublish(message, AMAZON_MUSIC_TRACK_PLAYLIST_BATCH_SIZE);
  const { model, ...result } = await collectAmazonMusicTrackPlaylists(
    env,
    observedAt,
    amazonMusicTrackPlaylistFetch,
    undefined,
    { deferPublish: defer, returnModel: !defer },
  );
  if (!defer) await publishAmazonMusicTrackPlaylistModel(env, observedAt, model);
  const next = nextMessage(message, result?.batch_tracks, result?.total_tracks);
  const batchSize = Number(result?.batch_tracks || 0);
  const succeeded = Number(result?.succeeded || 0);
  const failed = Number(result?.failed || 0);
  const unavailable = batchSize > 0 && succeeded <= 0 && failed >= batchSize;
  if (!unavailable && shouldContinue(next)) await enqueueNext(env, next);
  return { ...result, processed: next.processed, target: next.target, batches: next.batch, complete: unavailable || !shouldContinue(next), upstream_unavailable: unavailable };
}

export async function startMusicPlaylistRefresh(env, scheduledAt = Date.now()) {
  if (!env?.MUSIC_PLAYLIST_QUEUE?.send) throw new Error('MUSIC_PLAYLIST_QUEUE producer binding is required');
  const runId = Number(scheduledAt) || Date.now();
  await Promise.all(MUSIC_PLAYLIST_QUEUE_TYPES.map((type) => env.MUSIC_PLAYLIST_QUEUE.send({
    message_type: type,
    run_id: runId,
    batch: 0,
    processed: 0,
    target: 0,
  })));
  return { queued: MUSIC_PLAYLIST_QUEUE_TYPES.length, run_id: runId };
}

export async function runMusicPlaylistQueue(batch, env) {
  for (const message of batch?.messages || []) {
    const body = message?.body || {};
    let result;
    if (body.message_type === 'spotify-playlists') result = await runSpotify(env, body);
    else if (body.message_type === 'spotify-playlists-publish') result = await runSpotifyPublish(env, body);
    else if (body.message_type === 'apple-playlists') result = await runApple(env, body);
    else if (body.message_type === 'apple-playlists-canonicalize') {
      result = await canonicalizeAppleMusicPlaylistPresentation(env, Date.now(), { force: true });
    } else if (body.message_type === 'amazon-track-playlists') result = await runAmazon(env, body);
    else throw new Error(`unknown music playlist queue message: ${body.message_type || '(empty)'}`);
    console.log(JSON.stringify({ event: 'music-playlist-refresh-batch', type: body.message_type, run_id: body.run_id, result }));
    message.ack?.();
  }
}
