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
const BLOCK_BUTTON_TEXT = 'NG';
const PENDING_BLOCKS_KEY = 'video-scraper-pending-blocks-v1';
const BLOCKED_KEYS_KEY = 'video-scraper-blocked-keys-v1';
const MAX_PENDING_BLOCKS = 100;
const MAX_BLOCKED_KEYS = 500;

function readStoredList(key, max) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed)
      ? parsed.filter((value) => typeof value === 'string' && value).slice(-max)
      : [];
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

async function blockMediaUrl(mediaUrl) {
  const init = {
    method: 'POST',
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      [BLOCK_ACTION_HEADER]: 'block'
    },
    body: JSON.stringify({ mediaUrl })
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

  if (!response.ok || !result.ok || result.localOnly) {
    const error = new Error(result.error || `HTTP ${response.status}`);
    error.status = response.status;
    error.retryable = Boolean(result.retryable);
    throw error;
  }

  return result;
}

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
  const flushPendingBlocks = async () => {
    if (flushingPending) return;
    flushingPending = true;
    try {
      for (const mediaUrl of pendingBlocks()) {
        try {
          await blockMediaUrl(mediaUrl);
          removePendingBlock(mediaUrl);
        } catch (error) {
          // 400/404 mean the video is gone/invalid: drop, do not retry.
          if (error?.status === 400 || error?.status === 404) {
            removePendingBlock(mediaUrl);
            continue;
          }
          break;
        }
      }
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
  blockButton.addEventListener('click', async (event) => {
    event.stopPropagation();
    const video = activeVideo();
    const mediaUrl = video?.currentSrc || video?.src || player.dataset.activeMediaUrl || '';
    if (!mediaUrl || blockButton.disabled) return;

    const key = videoSessionKey(mediaUrl);
    blockButton.disabled = true;
    blockButton.textContent = '…';

    try {
      await blockMediaUrl(mediaUrl);
      removePendingBlock(mediaUrl);
      rememberBlocked(key);
      blockButton.textContent = BLOCK_BUTTON_TEXT;
      setTimeout(() => {
        blockButton.textContent = BLOCK_BUTTON_TEXT;
        blockButton.disabled = false;
      }, 700);
      advanceVideo();
    } catch (error) {
      const message = String(error?.message || error);
      if (isRetryableBlockError(error) && !/auth|token|unauthorized/i.test(message)) {
        // Server could not persist it now (e.g. D1 daily limit):
        // queue locally, skip the video, and retry in the background.
        queuePendingBlock(mediaUrl);
        rememberBlocked(key);
        blockButton.textContent = BLOCK_BUTTON_TEXT;
        blockButton.disabled = false;
        advanceVideo();
        return;
      }
      blockButton.textContent = /auth|token|unauthorized/i.test(message) ? 'AUTH' : 'ERR';
      setTimeout(() => {
        blockButton.textContent = BLOCK_BUTTON_TEXT;
        blockButton.disabled = false;
      }, 1200);
    }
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
