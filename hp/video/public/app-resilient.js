import { adminFetch, ensureViewerAdminTokenPrompt, readAdminToken } from './admin-token.js';
import { createFeedSeed } from './feed-shuffle.js';
import {
  createPlaybackBag,
  parsePlaybackBag,
  playbackBagAfterIndex,
  restorePlaybackBagItems
} from './playback-bag.js';
import { normalizeOrientation } from './video-orientation.js';
import {
  currentLandscapeLayout,
  gestureAxes,
  gestureAxisDelta,
  hiddenTransform,
  transitionTransform
} from './gesture-layout.js';

const player = document.querySelector('#player');
const videos = [document.querySelector('#videoA'), document.querySelector('#videoB')];
const loader = document.querySelector('#loader');
const message = document.querySelector('#message');
const orientationFilter = document.querySelector('#orientationFilter');
const orientationButtons = [...orientationFilter.querySelectorAll('[data-orientation]')];

const LOAD_TIMEOUT_MS = 8000;
const MAX_SKIP_ATTEMPTS = 12;
const PLAYBACK_BAG_KEY = 'video-scraper-playback-bag-v1';
const RECENT_PLAYBACK_KEY = 'video-scraper-recent-playback-v1';
const MAX_RECENT_PLAYBACK = 40;
const ORIENTATION_KEY = 'video-scraper-orientation';
const NEXT_EVENT_NAME = 'videoscraper:next';
const ADMIN_TOKEN_CHANGE_EVENT = 'videoscraper:admin-token-change';
const FEED_PAGE_SIZE = 2000;
// Memory care: the offscreen slot used to buffer the whole next
// file (preload='auto' with no cap), so two full videos were held
// at once. Cap the preloaded head to a few seconds -- enough for a
// swipe to land on moving frames, after which playback buffering
// takes over -- scaled by device memory. 0 means metadata only.
const DEVICE_MEMORY_GB = Number(globalThis.navigator?.deviceMemory) || 4;
const PRELOAD_BUFFER_SECONDS = DEVICE_MEMORY_GB <= 2 ? 0
  : DEVICE_MEMORY_GB <= 4 ? 6 : 10;
// Do not start preloading the instant a video activates: quick
// swipes would otherwise spin up a second full download that is
// thrown away, doubling peak buffer churn.
const PRELOAD_DELAY_MS = 1200;
const MEMORY_PRESSURE_EVENT_NAME = 'videoscraper:memory-pressure';

function setMessage(text = '') {
  message.textContent = text;
  message.hidden = !text;
}

function setLoading(active) {
  loader.hidden = !active;
}

function playbackFailureMessage() {
  return 'この動画は再生できません。BAD登録またはスワイプで次へ進めます';
}

function readOrientationPreference() {
  // In the Android app every launch starts on the vertical tab in
  // portrait; horizontal/anime (landscape) is entered only by tapping
  // its tab, never restored from the previous session.
  if (globalThis.VideoPlayerNative?.lockOrientation) return 'vertical';
  try {
    return normalizeOrientation(localStorage.getItem(ORIENTATION_KEY));
  } catch {
    return 'vertical';
  }
}

const state = {
  seed: 1,
  items: [],
  activeSlot: 0,
  activeIndex: -1,
  slotIndexes: [-1, -1],
  slotPromises: [null, null],
  slotTokens: [0, 0],
  failedIndexes: new Set(),
  muted: true,
  moving: false,
  pointerStart: null,
  orientation: readOrientationPreference(),
  feedGeneration: 0,
  preloadTimer: null
};

function playbackBagStorageKey() {
  return `${PLAYBACK_BAG_KEY}:${state.orientation}`;
}

function readPlaybackBag() {
  try {
    return parsePlaybackBag(localStorage.getItem(playbackBagStorageKey()));
  } catch {
    return null;
  }
}

function writePlaybackBag(bag) {
  try {
    localStorage.setItem(playbackBagStorageKey(), JSON.stringify(bag));
  } catch {}
}

function readRecentPlaybackIds() {
  try {
    const stored = JSON.parse(localStorage.getItem(RECENT_PLAYBACK_KEY) || '[]');
    return Array.isArray(stored)
      ? stored.filter((id) => typeof id === 'string' && id).slice(-MAX_RECENT_PLAYBACK)
      : [];
  } catch {
    return [];
  }
}

function rememberRecentPlayback(index) {
  const id = state.items[index]?.id;
  if (id === null || id === undefined) return;
  const normalizedId = String(id);
  const recent = readRecentPlaybackIds().filter((entry) => entry !== normalizedId);
  recent.push(normalizedId);
  try {
    localStorage.setItem(RECENT_PLAYBACK_KEY, JSON.stringify(recent.slice(-MAX_RECENT_PLAYBACK)));
  } catch {}
}

function persistPlaybackProgress(index) {
  writePlaybackBag(playbackBagAfterIndex(state.items, index, state.seed));
  rememberRecentPlayback(index);
}

function rememberOrientation() {
  try {
    localStorage.setItem(ORIENTATION_KEY, state.orientation);
  } catch {}
}

function updateOrientationControls() {
  for (const button of orientationButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.orientation === state.orientation));
  }
}

function setActiveItem(index) {
  state.activeIndex = index;
  const item = state.items[index] || null;
  player.dataset.activeMediaUrl = item?.mediaUrl || '';
  player.dataset.activeVideoId = item?.id === undefined ? '' : String(item.id);
}

function clearActiveItem() {
  state.activeIndex = -1;
  player.dataset.activeMediaUrl = '';
  player.dataset.activeVideoId = '';
}

function orientationEmptyMessage() {
  if (state.orientation === 'vertical') return '縦動画が見つかりません';
  if (state.orientation === 'horizontal') return '横動画が見つかりません';
  if (state.orientation === 'vertical-past') return '旧縦動画が見つかりません';
  if (state.orientation === 'horizontal-past') return '旧横動画が見つかりません';
  if (state.orientation === 'anime') return 'ア動画はまだ登録されていません';
  return '動画がまだありません';
}

async function fetchFeed(generation, seed) {
  const matches = [];
  const seenIds = new Set();
  const seenCursors = new Set();
  let cursor = 'start';

  while (cursor) {
    if (generation !== state.feedGeneration) return [];
    if (seenCursors.has(cursor)) throw new Error('動画一覧のカーソルが循環しました');
    seenCursors.add(cursor);

    const params = new URLSearchParams({
      seed: String(seed),
      cursor,
      limit: String(FEED_PAGE_SIZE),
      orientation: state.orientation,
      scope: 'all'
    });
    const response = await adminFetch(`/api/videos?${params}`, {
      cache: 'no-store',
      credentials: 'same-origin'
    }, {
      reason: '動画を表示するにはADMIN_TOKENが必要です。'
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.items)) throw new Error('動画一覧を読み込めませんでした');

    for (const item of data.items) {
      const id = item?.id === undefined || item?.id === null ? '' : String(item.id);
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      // Keep only what playback needs; 2000 full rows (with
      // classification etc.) are dead weight for the session.
      if (typeof item.mediaUrl === 'string' && item.mediaUrl) {
        matches.push({ id, mediaUrl: item.mediaUrl });
      }
    }
    cursor = typeof data.nextCursor === 'string' && data.nextCursor
      ? data.nextCursor
      : null;
  }

  if (!matches.length) throw new Error(orientationEmptyMessage());
  return matches;
}

async function loadPlaybackRound(generation, forceNewRound = false) {
  const savedBag = readPlaybackBag();
  const continueRound = !forceNewRound
    && savedBag
    && savedBag.remainingIds.length > 0;
  const fetchSeed = continueRound ? savedBag.seed : createFeedSeed();
  const fetchedItems = await fetchFeed(generation, fetchSeed);
  if (generation !== state.feedGeneration) return null;

  if (continueRound) {
    const restoredItems = restorePlaybackBagItems(fetchedItems, savedBag);
    if (restoredItems.length) {
      state.seed = savedBag.seed;
      writePlaybackBag({
        ...savedBag,
        remainingIds: restoredItems.map((item) => String(item.id))
      });
      return restoredItems;
    }
  }

  const seed = continueRound ? createFeedSeed() : fetchSeed;
  const bag = createPlaybackBag(
    fetchedItems,
    seed,
    savedBag?.lastPlayedId || null,
    MAX_SKIP_ATTEMPTS,
    readRecentPlaybackIds()
  );
  state.seed = seed;
  writePlaybackBag(bag);
  return restorePlaybackBagItems(fetchedItems, bag);
}

function resetSlot(slot) {
  state.slotTokens[slot] += 1;
  state.slotPromises[slot] = null;
  state.slotIndexes[slot] = -1;
  const video = videos[slot];
  video.pause();
  video.classList.remove('is-active', 'is-moving');
  video.style.transform = hiddenTransform(currentLandscapeLayout());
  video.removeAttribute('src');
  video.load();
}

function resetPlaybackForMissingAuth() {
  state.feedGeneration += 1;
  state.items = [];
  state.failedIndexes.clear();
  state.moving = false;
  clearActiveItem();
  resetSlot(0);
  resetSlot(1);
  setLoading(false);
  setMessage('');
}

async function ensurePlaybackAuth() {
  const token = readAdminToken() || await ensureViewerAdminTokenPrompt();
  if (token) return true;
  resetPlaybackForMissingAuth();
  return false;
}

function bufferedAheadSeconds(video) {
  try {
    let ahead = 0;
    for (let i = 0; i < video.buffered.length; i += 1) {
      ahead = Math.max(ahead, video.buffered.end(i) - video.currentTime);
    }
    return ahead;
  } catch {
    return 0;
  }
}

// Stop the offscreen slot fetching once its head buffer reaches
// the cap; switching preload to 'none' halts further download
// while keeping what is already buffered for the swipe.
function enforcePreloadCap(video, slot) {
  if (slot === state.activeSlot) return;
  if (PRELOAD_BUFFER_SECONDS > 0
    && bufferedAheadSeconds(video) >= PRELOAD_BUFFER_SECONDS) {
    video.preload = 'none';
  }
}

function waitForVideo(video, url, token, slot, preloadOnly = false) {
  return new Promise((resolve) => {
    let settled = false;
    let cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener('loadeddata', onFrame);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('error', onError);
      video.removeEventListener('progress', onProgress);
      video.removeEventListener('abort', onError);
    };
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(ok && token === state.slotTokens[slot]);
    };
    const onProgress = () => {
      if (!preloadOnly) return;
      enforcePreloadCap(video, slot);
      if (video.preload === 'none'
        && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        finish(true);
      }
    };
    const onReady = () => { enforcePreloadCap(video, slot); finish(true); };
    const onError = () => finish(false);
    // First frame alone stalls as a still thumbnail; prefer canplay,
    // but do not block a slow network forever once a frame exists.
    let frameTimer = null;
    const onFrame = () => {
      if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) finish(true);
      else if (!frameTimer) frameTimer = setTimeout(() => finish(!video.error), 1200);
    };
    const timer = setTimeout(() => {
      finish(video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !video.error);
    }, LOAD_TIMEOUT_MS);
    const baseCleanup = cleanup;
    cleanup = () => { clearTimeout(frameTimer); baseCleanup(); };

    video.addEventListener('loadeddata', onFrame);
    video.addEventListener('progress', onProgress);
    video.addEventListener('canplay', onReady, { once: true });
    video.addEventListener('error', onError, { once: true });
    video.addEventListener('abort', onError, { once: true });
    // The offscreen slot buffers only the head of the next video
    // (PRELOAD_BUFFER_SECONDS, enforced on progress below and by
    // the persistent progress handler) so a swipe switches to
    // moving frames without holding a second full file.
    video.preload = preloadOnly && PRELOAD_BUFFER_SECONDS === 0
      ? 'metadata' : 'auto';
    video.muted = state.muted;
    if (video.getAttribute('src') !== url) {
      video.src = url;
      video.load();
    } else if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      finish(true);
    } else if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      onFrame();
    }
  });
}

async function loadSlot(slot, index, preloadOnly = false) {
  if (!state.items.length) return false;
  const normalizedIndex = ((index % state.items.length) + state.items.length) % state.items.length;
  const video = videos[slot];
  if (state.failedIndexes.has(normalizedIndex)) return false;
  if (state.slotIndexes[slot] === normalizedIndex && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA && !video.error) return true;
  if (state.slotIndexes[slot] === normalizedIndex && state.slotPromises[slot]) return state.slotPromises[slot];

  // Reuse a preloaded element for the same video instead of
  // discarding its buffer and reloading from scratch on swipe.
  const reuse = state.slotIndexes[slot] === normalizedIndex
    && video.getAttribute('src') === state.items[normalizedIndex].mediaUrl
    && !video.error;
  if (!reuse) resetSlot(slot);
  const token = state.slotTokens[slot];
  state.slotIndexes[slot] = normalizedIndex;
  const promise = waitForVideo(video, state.items[normalizedIndex].mediaUrl, token, slot, preloadOnly)
    .then((ok) => {
      if (ok) state.failedIndexes.delete(normalizedIndex);
      else if (token === state.slotTokens[slot]) {
        state.failedIndexes.add(normalizedIndex);
        resetSlot(slot);
      }
      return ok;
    })
    .finally(() => {
      if (token === state.slotTokens[slot]) state.slotPromises[slot] = null;
    });
  state.slotPromises[slot] = promise;
  return promise;
}

function prepareFailedSlot(slot, index) {
  if (!state.items.length || index === null) return null;
  const normalizedIndex = ((index % state.items.length) + state.items.length) % state.items.length;
  resetSlot(slot);
  const video = videos[slot];
  state.slotIndexes[slot] = normalizedIndex;
  video.preload = 'metadata';
  video.muted = state.muted;
  video.src = state.items[normalizedIndex].mediaUrl;
  video.load();
  return normalizedIndex;
}

async function findPlayable(slot, startIndex, preloadOnly = false) {
  const normalizedStart = Math.max(0, Math.trunc(Number(startIndex) || 0));
  if (normalizedStart >= state.items.length) return { index: null, playable: false };
  const attempts = Math.min(MAX_SKIP_ATTEMPTS, state.items.length - normalizedStart);
  let lastFailedIndex = null;
  for (let offset = 0; offset < attempts; offset += 1) {
    const index = normalizedStart + offset;
    lastFailedIndex = index;
    if (state.failedIndexes.has(index)) continue;
    if (await loadSlot(slot, index, preloadOnly)) return { index, playable: true };
  }
  return { index: lastFailedIndex, playable: false };
}

async function startVideo(video) {
  video.muted = state.muted;
  try {
    await video.play();
    return true;
  } catch {
    return false;
  }
}

function activateSlot(slot, index) {
  state.activeSlot = slot;
  // The capped preload head is in hand; let normal playback
  // buffering continue from there.
  videos[slot].preload = 'auto';
  setActiveItem(index);
  const video = videos[slot];
  video.style.transform = 'translate(0, 0)';
  video.classList.add('is-active');
}

function cancelPreloadTimer() {
  if (state.preloadTimer !== null) {
    clearTimeout(state.preloadTimer);
    state.preloadTimer = null;
  }
}

function preloadNext() {
  cancelPreloadTimer();
  if (!state.items.length || state.activeIndex < 0) return;
  const nextIndex = state.activeIndex + 1;
  if (nextIndex >= state.items.length) return;
  const generation = state.feedGeneration;
  state.preloadTimer = setTimeout(() => {
    state.preloadTimer = null;
    if (generation !== state.feedGeneration || state.moving) return;
    if (document.visibilityState !== 'visible') return;
    findPlayable(1 - state.activeSlot, nextIndex, true).catch(() => {});
  }, PRELOAD_DELAY_MS);
}

async function showFirst() {
  if (!await ensurePlaybackAuth()) return;
  cancelPreloadTimer();
  const generation = state.feedGeneration + 1;
  state.feedGeneration = generation;
  state.moving = true;
  state.items = [];
  state.failedIndexes.clear();
  clearActiveItem();
  resetSlot(0);
  resetSlot(1);
  setLoading(true);
  setMessage('');
  try {
    // A new page load (or orientation selection) always starts a fresh shuffle.
    const items = await loadPlaybackRound(generation, true);
    if (generation !== state.feedGeneration || !items) return;
    state.items = items;
    const result = await findPlayable(0, 0);
    if (generation !== state.feedGeneration) return;
    if (result.index === null) throw new Error('再生候補がありません');
    if (!result.playable) prepareFailedSlot(0, result.index);
    activateSlot(0, result.index);
    persistPlaybackProgress(result.index);
    setLoading(false);
    if (result.playable) {
      if (!await startVideo(videos[0])) setMessage(playbackFailureMessage());
    } else {
      setMessage(playbackFailureMessage());
    }
    preloadNext();
  } catch (error) {
    if (generation === state.feedGeneration) {
      setLoading(false);
      setMessage(error.message || '動画を読み込めませんでした');
    }
  } finally {
    if (generation === state.feedGeneration) state.moving = false;
  }
}

async function nextVideo(direction = -1) {
  if (!readAdminToken()) {
    resetPlaybackForMissingAuth();
    return;
  }
  if (state.moving || !state.items.length) return;
  cancelPreloadTimer();
  state.moving = true;
  setMessage('');
  const currentSlot = state.activeSlot;
  const nextSlot = 1 - currentSlot;
  const current = videos[currentSlot];
  const incoming = videos[nextSlot];
  const landscape = currentLandscapeLayout();
  const loaderTimer = setTimeout(() => setLoading(true), 250);
  try {
    const preloadedIndex = state.slotIndexes[nextSlot];
    let startIndex = preloadedIndex > state.activeIndex
      ? preloadedIndex
      : state.activeIndex + 1;

    if (startIndex >= state.items.length) {
      const generation = state.feedGeneration;
      const nextRoundItems = await loadPlaybackRound(generation, true);
      if (generation !== state.feedGeneration || !nextRoundItems) return;
      if (!nextRoundItems.length) {
        setMessage('次の再生候補がありません');
        return;
      }
      state.items = nextRoundItems;
      state.failedIndexes.clear();
      resetSlot(nextSlot);
      startIndex = 0;
    }

    const result = await findPlayable(nextSlot, startIndex);
    if (result.index === null) {
      setMessage('次の再生候補がありません');
      return;
    }
    clearTimeout(loaderTimer);
    if (!result.playable) prepareFailedSlot(nextSlot, result.index);
    // Start the incoming video before it slides in so the transition
    // shows moving frames, not a still first-frame thumbnail; the
    // current video keeps playing until the slide finishes.
    incoming.preload = 'auto';
    const playPromise = result.playable ? startVideo(incoming) : Promise.resolve(false);
    incoming.style.transform = transitionTransform(landscape, direction, true);
    incoming.classList.add('is-moving');
    current.classList.add('is-moving');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      incoming.style.transform = 'translate(0, 0)';
      current.style.transform = transitionTransform(landscape, direction, false);
    }));
    await new Promise((resolve) => setTimeout(resolve, 190));
    current.pause();
    current.classList.remove('is-active', 'is-moving');
    incoming.classList.remove('is-moving');
    incoming.classList.add('is-active');
    state.activeSlot = nextSlot;
    setActiveItem(result.index);
    persistPlaybackProgress(result.index);
    setLoading(false);
    if (result.playable) {
      if (!await playPromise) setMessage(playbackFailureMessage());
    } else {
      setMessage(playbackFailureMessage());
    }
    resetSlot(currentSlot);
    preloadNext();
  } finally {
    clearTimeout(loaderTimer);
    setLoading(false);
    state.moving = false;
  }
}

function toggleSoundOrPlay() {
  if (!readAdminToken()) return;
  if (state.activeIndex < 0) return;
  const video = videos[state.activeSlot];
  if (video.paused) {
    video.play().then(() => setMessage('')).catch(() => setMessage(playbackFailureMessage()));
    return;
  }
  state.muted = !state.muted;
  for (const item of videos) item.muted = state.muted;
}

function selectOrientation(value) {
  const orientation = normalizeOrientation(value);
  if (orientation === state.orientation) {
    // xxx-black-v1: tapping the current category is
    // the retry gesture when the feed failed / never
    // loaded; it used to do nothing on a black screen.
    if (!state.items.length && !state.moving) {
      showFirst().catch(() => {});
    }
    return;
  }
  state.orientation = orientation;
  rememberOrientation();
  // xxx-black-v1: tapping the error message retries a
// failed feed, or advances past an unplayable video.
message.addEventListener('click', () => {
  if (!state.items.length && !state.moving) {
    showFirst().catch(() => {});
  } else if (!state.moving) {
    nextVideo(-1).catch(() => {});
  }
});

updateOrientationControls();
  showFirst().catch(() => {});
}

function refreshInactiveTransforms() {
  const landscape = currentLandscapeLayout();
  videos.forEach((video, slot) => {
    if (slot !== state.activeSlot || !video.classList.contains('is-active')) {
      video.style.transform = hiddenTransform(landscape);
    }
  });
}

orientationFilter.addEventListener('pointerdown', (event) => event.stopPropagation());
orientationFilter.addEventListener('pointerup', (event) => event.stopPropagation());
orientationFilter.addEventListener('click', (event) => {
  event.stopPropagation();
  const novelButton = event.target.closest('[data-novel]');
  if (novelButton) {
    const bridge = globalThis.VideoPlayerNative;
    pausePlaybackForManga();
    if (typeof bridge?.openNovel === 'function') bridge.openNovel();
    else window.open('https://noc.syosetu.com/', '_blank', 'noopener');
    return;
  }
  const mangaButton = event.target.closest('[data-manga]');
  if (mangaButton) {
    // APK: native bridge opens manga in an injected WebView (layout CSS/JS).
    // Plain web: cross-origin rules block injection, so just open the site.
    const bridge = globalThis.VideoPlayerNative;
    const page = Number(mangaButton.dataset.manga) || 1;
    const urls = {
      1: 'https://nhentai.net/language/japanese/?sort=popular-week',
      2: 'https://www.mangalear.blog/',
      3: 'https://momon-ga.la/popularity/',
      // manga4-v1
      4: 'https://hitomi.la/popular/week-all.html'
    };
    // Leaving for manga stops playback and sound; on return the video
    // stays paused and muted until the user acts.
    pausePlaybackForManga();
    if (typeof bridge?.openMangaPage === 'function') bridge.openMangaPage(page);
    else if (page === 1 && typeof bridge?.openManga === 'function') bridge.openManga();
    else window.open(urls[page] || urls[1], '_blank', 'noopener');
    return;
  }
  const button = event.target.closest('[data-orientation]');
  if (button) selectOrientation(button.dataset.orientation);
});

player.addEventListener('pointerdown', (event) => {
  state.pointerStart = { x: event.clientX, y: event.clientY };
  player.setPointerCapture?.(event.pointerId);
});

player.addEventListener('pointerup', (event) => {
  if (!state.pointerStart) return;
  const landscape = currentLandscapeLayout();
  const { nextAxis } = gestureAxes(landscape);
  const delta = gestureAxisDelta(nextAxis, state.pointerStart.x, state.pointerStart.y, event.clientX, event.clientY);
  state.pointerStart = null;
  if (Math.abs(delta) >= 45) nextVideo(delta).catch(() => {});
  else toggleSoundOrPlay();
});

player.addEventListener('pointercancel', () => {
  state.pointerStart = null;
});

window.addEventListener('keydown', (event) => {
  if (event.target instanceof Element && event.target.closest('#orientationFilter')) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === ' ') {
    event.preventDefault();
    nextVideo(event.key === 'ArrowUp' ? 1 : -1).catch(() => {});
  }
});

window.addEventListener(NEXT_EVENT_NAME, (event) => {
  nextVideo(Number(event.detail?.direction) || -1).catch(() => {});
});

window.addEventListener(ADMIN_TOKEN_CHANGE_EVENT, (event) => {
  if (!event.detail?.stored) {
    resetPlaybackForMissingAuth();
    return;
  }
  if (!state.items.length && !state.moving) showFirst().catch(() => {});
});

// Sound defaults off on load and on every return to the app; the mute
// button (player-display) toggles it during the session and volumechange
// keeps state.muted in sync so the next video inherits the session choice.
function resetSoundOff() {
  state.muted = true;
  for (const item of videos) item.muted = true;
}
function pausePlaybackForManga() {
  cancelPreloadTimer();
  resetSoundOff();
  videos.forEach((item, slot) => {
    item.pause();
    // Memory care: drop the preloaded offscreen buffer while reading
    // manga; the active video keeps its position, paused and muted.
    if (slot !== state.activeSlot) resetSlot(slot);
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') resetSoundOff();
  else {
    // Backgrounded: drop the offscreen preload buffer so parallel
    // apps get the memory back; active video keeps its position
    // but stops fetching ahead while hidden.
    cancelPreloadTimer();
    videos.forEach((item, slot) => {
      if (slot !== state.activeSlot) resetSlot(slot);
      else item.preload = 'none';
    });
  }
});
window.addEventListener('pageshow', resetSoundOff);
window.addEventListener('focus', resetSoundOff);
for (const video of videos) {
  video.addEventListener('volumechange', () => {
    state.muted = Boolean(videos[state.activeSlot]?.muted);
  });
}

window.addEventListener('resize', refreshInactiveTransforms);
screen.orientation?.addEventListener?.('change', refreshInactiveTransforms);

// Keep enforcing the preload cap after waitForVideo settles:
// canplay fires with only a second or two buffered, and without
// this the offscreen slot would keep downloading the whole file.
videos.forEach((video, slot) => {
  video.addEventListener('progress', () => enforcePreloadCap(video, slot));
});

// Native onTrimMemory forwards here: shed the offscreen buffer
// and stop the active video fetching ahead. The next swipe or
// activation reloads / resumes buffering as usual.
window.addEventListener(MEMORY_PRESSURE_EVENT_NAME, () => {
  cancelPreloadTimer();
  videos.forEach((video, slot) => {
    if (slot !== state.activeSlot) resetSlot(slot);
    else video.preload = 'none';
  });
});

videos.forEach((video, slot) => {
  video.addEventListener('waiting', () => {
    if (slot === state.activeSlot) setLoading(true);
  });
  video.addEventListener('playing', () => {
    if (slot === state.activeSlot) {
      setLoading(false);
      setMessage('');
    }
  });
  video.addEventListener('ended', () => {
    if (slot === state.activeSlot && !state.moving) nextVideo(-1).catch(() => {});
  });
  video.addEventListener('error', () => {
    if (slot === state.activeSlot && state.activeIndex >= 0 && !state.moving) {
      state.failedIndexes.add(state.activeIndex);
      setLoading(false);
      setMessage(playbackFailureMessage());
    }
  });
});

updateOrientationControls();
showFirst().catch(() => {});