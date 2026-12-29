import { adminFetch, clearAdminToken, ensureViewerAdminTokenPrompt, requestAdminToken } from './admin-token.js';
import { clampSeekTime } from './player-display.js';
import {
  currentLandscapeLayout,
  gestureAxes,
  gestureAxisDelta,
  seekGestureDeltaSeconds
} from './gesture-layout.js';

const SEEK_THRESHOLD_PX = 12;
const NEXT_EVENT_NAME = 'videoscraper:next';
const BLOCK_ACTION_HEADER = 'x-videoscraper-action';
const PENDING_BLOCKS_KEY = 'video-scraper-pending-blocks-v1';
const BLOCKED_KEYS_KEY = 'video-scraper-blocked-keys-v1';
const MAX_PENDING_BLOCKS = 100;
const MAX_BLOCKED_KEYS = 500;

function readStoredList(key, max) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(parsed)) return [];
    // xxx-reset-v1: drop oversized/duplicate entries so
    // corrupt stored NG state self-heals on read.
    const seen = new Set();
    const values = [];
    for (const value of parsed) {
      if (typeof value !== 'string' || !value
        || value.length > 2048 || seen.has(value)) continue;
      seen.add(value);
      values.push(value);
    }
    return values.slice(-max);
  } catch {
    return [];
  }
}

function writeStoredList(key, values, max) {
  try {
    localStorage.setItem(key, JSON.stringify(values.slice(-max)));
  } catch {}
}

// NG registrations that the server could not persist yet (e.g. D1
// daily-limit 503) are queued locally and retried until they land, so
// the button never just shows ERR and loses the registration.
export function queuePendingBlock(mediaUrl) {
  const pending = readStoredList(PENDING_BLOCKS_KEY, MAX_PENDING_BLOCKS);
  if (!pending.includes(mediaUrl)) pending.push(mediaUrl);
  writeStoredList(PENDING_BLOCKS_KEY, pending, MAX_PENDING_BLOCKS);
  return pending;
}

export function pendingBlocks() {
  return readStoredList(PENDING_BLOCKS_KEY, MAX_PENDING_BLOCKS);
}

function removePendingBlock(mediaUrl) {
  writeStoredList(
    PENDING_BLOCKS_KEY,
    pendingBlocks().filter((value) => value !== mediaUrl),
    MAX_PENDING_BLOCKS
  );
}

export function isRetryableBlockError(error) {
  if (error?.retryable) return true;
  const status = Number(error?.status || 0);
  // Network failures carry no status; 5xx are transient server states.
  return status === 0 || status >= 500;
}

export function videoSessionKey(value) {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}${url.search}`;
  } catch {
    return String(value || '');
  }
}

async function parseJsonResponse(response) {
  return response.json().catch(() => ({}));
}

// One request for the whole pending queue (chunked by the caller):
// the server queues every item to R2 in parallel and answers before
// the feed-snapshot rebuild, so a burst of NGs costs one round trip
// instead of one sequential POST per video. keepalive lets the
// registration finish even if the tab is locked or closed right
// after tapping NG.
async function blockMediaUrls(mediaUrls) {
  const init = {
    method: 'POST',
    cache: 'no-store',
    credentials: 'same-origin',
    keepalive: true,
    headers: {
      'content-type': 'application/json',
      [BLOCK_ACTION_HEADER]: 'block'
    },
    body: JSON.stringify({ mediaUrls })
  };

  let response = await adminFetch('/api/videos/block', init, {
    reason: 'NG登録をDBへ保存するにはADMIN_TOKENが必要です。'
  });
  let result = await parseJsonResponse(response);

  if (result.localOnly) {
    clearAdminToken();
    const token = await requestAdminToken({
      force: true,
      reason: 'ADMIN_TOKENが無効、または未設定です。再入力してください。'
    });
    if (!token) throw new Error('ADMIN_TOKEN未設定');

    response = await adminFetch('/api/videos/block', init, {
      reason: 'NG登録をDBへ保存するにはADMIN_TOKENが必要です。'
    });
    result = await parseJsonResponse(response);
  }

  // Partial success still reports which items landed (accepted) and
  // which are permanently invalid (rejected); the rest stay queued.
  if (Array.isArray(result.accepted) || Array.isArray(result.rejected)) {
    return {
      accepted: Array.isArray(result.accepted) ? result.accepted : [],
      rejected: Array.isArray(result.rejected) ? result.rejected : []
    };
  }

  if (!response.ok || !result.ok || result.localOnly) {
    const error = new Error(result.error || `HTTP ${response.status}`);
    error.status = response.status;
    error.retryable = Boolean(result.retryable);
    throw error;
  }

  return { accepted: mediaUrls, rejected: [] };
}

const BLOCK_BATCH_SIZE = 20;

function initialize() {
  const player = document.querySelector('#player');
  const blockButton = document.querySelector('#blockButton');
  const videos = [...document.querySelectorAll('#player > video')];
  if (!player || !blockButton || !videos.length) return;

  const locallyBlocked = new Set(readStoredList(BLOCKED_KEYS_KEY, MAX_BLOCKED_KEYS));
  const rememberBlocked = (key) => {
    locallyBlocked.add(key);
    writeStoredList(BLOCKED_KEYS_KEY, [...locallyBlocked], MAX_BLOCKED_KEYS);
  };
  let flushingPending = false;
  let flushAgain = false;
  const flushPendingBlocks = async () => {
    // A NG tapped while a flush is running must not wait for the
    // 5-minute interval: remember to run one more pass.
    if (flushingPending) {
      flushAgain = true;
      return;
    }
    flushingPending = true;
    try {
      do {
        flushAgain = false;
        const pending = pendingBlocks();
        if (!pending.length) break;
        let stalled = false;
        for (let offset = 0; offset < pending.length; offset += BLOCK_BATCH_SIZE) {
          const chunk = pending.slice(offset, offset + BLOCK_BATCH_SIZE);
          try {
            const { accepted, rejected } = await blockMediaUrls(chunk);
            for (const mediaUrl of [...accepted, ...rejected]) {
              removePendingBlock(mediaUrl);
            }
            // Anything neither accepted nor rejected stays queued
            // for the next interval / online retry.
            if (accepted.length + rejected.length < chunk.length) stalled = true;
          } catch (error) {
            // 400/404 mean the videos are gone/invalid: drop, do not retry.
            if (error?.status === 400 || error?.status === 404) {
              for (const mediaUrl of chunk) removePendingBlock(mediaUrl);
              continue;
            }
            stalled = true;
            break;
          }
        }
        if (stalled) break;
      } while (flushAgain);
    } finally {
      flushingPending = false;
    }
  };
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let seeking = false;

  const activeVideo = () => videos.find((video) => video.classList.contains('is-active')) || null;
  const isInteractive = (target) => target instanceof Element
    && Boolean(target.closest('#playbackControls, #orientationFilter, #centerPlayButton'));

  function resetGesture() {
    pointerId = null;
    seeking = false;
    player.classList.remove('is-orientation-seeking');
  }

  function advanceVideo() {
    window.dispatchEvent(new CustomEvent(NEXT_EVENT_NAME, {
      detail: { direction: -1 }
    }));
  }

  player.addEventListener('pointerdown', (event) => {
    if (isInteractive(event.target)) return;
    const video = activeVideo();
    if (!video) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    startTime = Number(video.currentTime) || 0;
    seeking = false;
  }, { capture: true });

  player.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointerId) return;
    const video = activeVideo();
    if (!video) return;

    const landscape = currentLandscapeLayout();
    const { nextAxis, seekAxis } = gestureAxes(landscape);
    const seekDelta = gestureAxisDelta(seekAxis, startX, startY, event.clientX, event.clientY);
    const nextDelta = gestureAxisDelta(nextAxis, startX, startY, event.clientX, event.clientY);

    if (!seeking) {
      if (Math.abs(seekDelta) < SEEK_THRESHOLD_PX) return;
      if (Math.abs(seekDelta) <= Math.abs(nextDelta) * 1.15) return;
      seeking = true;
      player.classList.add('is-orientation-seeking');
    }

    event.preventDefault();
    event.stopPropagation();
    const seconds = seekGestureDeltaSeconds(
      event.clientX - startX,
      event.clientY - startY,
      player.clientWidth || window.innerWidth,
      player.clientHeight || window.innerHeight,
      video.duration,
      landscape
    );
    try {
      video.currentTime = clampSeekTime(startTime, seconds, video.duration);
    } catch {}
  }, { capture: true, passive: false });

  player.addEventListener('pointerup', (event) => {
    if (event.pointerId !== pointerId) return;
    if (seeking) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    resetGesture();
  }, { capture: true });

  player.addEventListener('pointercancel', (event) => {
    if (event.pointerId === pointerId) resetGesture();
  }, { capture: true });

  blockButton.addEventListener('pointerdown', (event) => event.stopPropagation());
  blockButton.addEventListener('pointerup', (event) => event.stopPropagation());
  // NG is instant: record the block locally, move to the next video
  // in the same tap, and register with the server in the background.
  // The pending queue is durable (localStorage), so a failed or
  // interrupted registration is retried by the flush triggers below
  // and the video stays out of playback via the blocked-key record.
  let lastBlockKey = '';
  let lastBlockAt = 0;
  blockButton.addEventListener('click', (event) => {
    event.stopPropagation();
    const video = activeVideo();
    const mediaUrl = video?.currentSrc || video?.src || player.dataset.activeMediaUrl || '';
    if (!mediaUrl) return;

    const key = videoSessionKey(mediaUrl);
    const now = Date.now();
    // The slide takes ~200ms before the next video becomes active;
    // a second tap in that window would otherwise skip it too.
    if (key === lastBlockKey && now - lastBlockAt < 1000) return;
    lastBlockKey = key;
    lastBlockAt = now;

    queuePendingBlock(mediaUrl);
    rememberBlocked(key);
    advanceVideo();
    // If the advance was swallowed (e.g. a swipe transition was
    // already running), retry once the transition settles while
    // the NG'd video is still the active one.
    setTimeout(() => {
      const current = activeVideo();
      const currentUrl = current?.currentSrc || current?.src
        || player.dataset.activeMediaUrl || '';
      if (currentUrl && videoSessionKey(currentUrl) === key) advanceVideo();
    }, 450);
    void flushPendingBlocks();
  });

  for (const video of videos) {
    video.addEventListener('playing', () => {
      const key = videoSessionKey(video.currentSrc || video.src || player.dataset.activeMediaUrl);
      if (video === activeVideo() && locallyBlocked.has(key)) advanceVideo();
    });
  }

  void ensureViewerAdminTokenPrompt().catch(() => {});
  void flushPendingBlocks();
  window.addEventListener('online', () => { void flushPendingBlocks(); });
  setInterval(() => { void flushPendingBlocks(); }, 5 * 60_000);
}

if (typeof document !== 'undefined') initialize();
