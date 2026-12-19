// Unified YouTube runtime: keep script compact to avoid MSVC C2026.
namespace {
constexpr wchar_t kNativeMediaYoutubeControlRecoveryScript[] = LR"JS(
(() => {
  if (!/^(www\.)?youtube\.com$/.test(location.hostname) ||
    !location.pathname.startsWith('/watch')) return null;
  if (typeof window.__homePanelYoutubeProbe === 'function')
    return window.__homePanelYoutubeProbe();
  // The document-start script installs one reusable probe per document.
  // Native watchdog calls normally send only the tiny dispatch script.
  // Page-lifetime helpers: avoid recreating timers, selectors and utility
  // closures on each native watchdog/event probe.
  const state = window.__homePanelYoutubeRuntime ||
    (window.__homePanelYoutubeRuntime = {});
  const postWake = () => {
    try { window.chrome?.webview?.postMessage('homepanel:youtube-wake'); }
    catch (_) {}
  };
  const wake = (delay = 80) => {
    const dueAt = Date.now() + delay;
    if (state.wakeTimer && state.wakeDueAt <= dueAt) return;
    clearTimeout(state.wakeTimer);
    state.wakeDueAt = dueAt;
    state.wakeTimer = setTimeout(() => {
    state.wakeTimer = null;
    state.wakeDueAt = 0;
    postWake();
    }, delay);
  };
  const recheck = () => wake(2000);
  const valid = element => Boolean(
    element?.isConnected && !element.disabled &&
    element.getAttribute?.('aria-disabled') !== 'true');
  const text = element => (
    element?.getAttribute?.('aria-label') ||
    element?.getAttribute?.('title') || element?.textContent || '')
    .replace(/\s+/g, ' ').trim();
  const surveySelector =
    '.ytp-ad-survey,.ytp-ad-feedback-dialog,yt-survey-renderer,ytd-survey-renderer';
  const skipSelector =
    '.ytp-ad-skip-button,.ytp-ad-skip-button-modern,.ytp-skip-ad-button,'
    + '.videoAdUiSkipButton,[class*="ytp-ad-skip"],[aria-label*="Skip ad" i],'
    + '[aria-label*="広告をスキップ"],[aria-label*="広告を飛ばす"]';
  const surveyDialogSelector = surveySelector + ',[role="dialog"]';
  // Keep high-frequency mutation monitoring specific to Skip Ad controls.
  const adControlSelector = skipSelector;
)JS" LR"JS(
  const actionLane = action => {
    if (action === 'fullscreen') return 'fullscreen';
    if (action === 'skip-ad' || action.startsWith('survey-')) return 'ad';
    return 'control';
  };
  const actionState = action => {
    const lanes = state.actionLanes || (state.actionLanes = {});
    const key = actionLane(action);
    return lanes[key] || (lanes[key] = {});
  };
  const probe = () => {
  // Consume the pending mutation wake even if the dialog/error path returns
  // before the ad observer is reached. Never suppress future Skip Ad changes.
  if (state.adMutationWakePending) state.adMutationWakePending = false;
  // Reuse the stable player root even during dense ad wake bursts.
  // SPA navigation explicitly invalidates the root; a detached player
  // is always rediscovered before installing new observers.
  const player = !state.playerNeedsRefresh && state.player?.isConnected &&
      state.player.id === 'movie_player'
    ? state.player : document.querySelector('#movie_player');
  state.playerNeedsRefresh = false;
  if (!player) {
    recheck();
    return 'recovery';
  }

  const ad = () => player.classList.contains('ad-showing') ||
    player.classList.contains('ad-interrupting');
  // Player CSS flags can remain stale across SPA transitions; only the
  // browser fullscreen element proves that the video is actually fullscreen.
  const fullscreen = () => Boolean(
    document.fullscreenElement || document.webkitFullscreenElement ||
    document.msFullscreenElement);
  const arm = (element, action, cooldownMs) => {
    const now = Date.now();
    const lane = actionState(action);
    if (!valid(element) ||
      (lane.action === action && now - Number(lane.actionAt || 0) < cooldownMs)) {
    return null;
    }
    lane.cleanup?.();
    const targetCss = element.style.cssText;
    const targetHidden = element.getAttribute('aria-hidden');
    const touched = [];
    const remember = node => {
    if (!node?.style) return;
    touched.push({
      node,
      pointerValue: node.style.getPropertyValue('pointer-events'),
      pointerPriority: node.style.getPropertyPriority('pointer-events'),
      visibilityValue: node.style.getPropertyValue('visibility'),
      visibilityPriority: node.style.getPropertyPriority('visibility'),
      overflowValue: node.style.getPropertyValue('overflow'),
      overflowPriority: node.style.getPropertyPriority('overflow')
    });
    node.style.setProperty('pointer-events', 'auto', 'important');
    node.style.setProperty('overflow', 'visible', 'important');
    if (getComputedStyle(node).visibility === 'hidden') {
      node.style.setProperty('visibility', 'visible', 'important');
    }
    };
    for (let node = element; node && node !== player.parentElement;
       node = node.parentElement) {
    remember(node);
    if (node === player) break;
    }
    const center = () => {
    const rect = element.getBoundingClientRect?.();
    const x = Number(rect?.left) + Number(rect?.width) / 2;
    const y = Number(rect?.top) + Number(rect?.height) / 2;
    if (!rect || rect.width <= 0 || rect.height <= 0 ||
        !Number.isFinite(x) || !Number.isFinite(y) ||
        x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) {
      return null;
    }
    return { rect, x, y };
    };
    const hitOwnControl = point => {
    if (!point) return false;
    const hit = document.elementFromPoint(point.x, point.y);
    return Boolean(hit && (hit === element || element.contains(hit)));
    };
    let point = center();
    if (!hitOwnControl(point)) {
    element.style.cssText +=
        ';position:fixed!important;left:calc(50vw - 48px)!important;'
        + 'top:calc(50vh - 48px)!important;width:96px!important;height:96px!important;'
        + 'margin:0!important;padding:0!important;transform:none!important;'
        + 'opacity:0.001!important;visibility:visible!important;display:block!important;'
        + 'pointer-events:auto!important;z-index:2147483647!important';
    element.removeAttribute('aria-hidden');
    point = center();
    }
    if (!point) {
    for (const entry of touched.reverse()) {
      if (entry.pointerValue) {
        entry.node.style.setProperty(
            'pointer-events', entry.pointerValue, entry.pointerPriority);
      } else {
        entry.node.style.removeProperty('pointer-events');
      }
      if (entry.visibilityValue) {
        entry.node.style.setProperty(
            'visibility', entry.visibilityValue, entry.visibilityPriority);
      } else {
        entry.node.style.removeProperty('visibility');
      }
      if (entry.overflowValue) {
        entry.node.style.setProperty(
            'overflow', entry.overflowValue, entry.overflowPriority);
      } else {
        entry.node.style.removeProperty('overflow');
      }
    }
    element.style.cssText = targetCss;
    if (targetHidden === null) element.removeAttribute('aria-hidden');
    else element.setAttribute('aria-hidden', targetHidden);
    return null;
    }
    lane.action = action;
    lane.actionAt = now;
    let timer = 0;
    const guardedEventTypes = ['pointerdown', 'mousedown', 'mouseup', 'click'];
    const guardClick = event => {
    const eventX = Number(event.clientX);
    const eventY = Number(event.clientY);
    if (!Number.isFinite(eventX) || !Number.isFinite(eventY) ||
        Math.abs(eventX - point.x) > 1 || Math.abs(eventY - point.y) > 1) {
      return;
    }
    if (valid(element) && hitOwnControl(point)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    setTimeout(cleanup, 0);
    };
    const cleanup = () => {
    clearTimeout(timer);
    element.removeEventListener('click', onClick, true);
    for (const type of guardedEventTypes) {
      document.removeEventListener(type, guardClick, true);
    }
    for (const entry of touched.reverse()) {
      if (!entry.node.isConnected) continue;
      if (entry.pointerValue) {
        entry.node.style.setProperty(
            'pointer-events', entry.pointerValue, entry.pointerPriority);
      } else {
        entry.node.style.removeProperty('pointer-events');
      }
      if (entry.visibilityValue) {
        entry.node.style.setProperty(
            'visibility', entry.visibilityValue, entry.visibilityPriority);
      } else {
        entry.node.style.removeProperty('visibility');
      }
      if (entry.overflowValue) {
        entry.node.style.setProperty(
            'overflow', entry.overflowValue, entry.overflowPriority);
      } else {
        entry.node.style.removeProperty('overflow');
      }
    }
    if (element.isConnected) {
      element.style.cssText = targetCss;
      if (targetHidden === null) element.removeAttribute('aria-hidden');
      else element.setAttribute('aria-hidden', targetHidden);
    }
    if (lane.cleanup === cleanup) lane.cleanup = null;
    };
    function onClick(event) {
    // Only Play needs media state; ad, dialog and fullscreen clicks do not.
)JS" LR"JS(    const playVideo = action === 'play' ? player.querySelector('video') : null;
    const accepted = valid(element) && hitOwnControl(point) &&
        (action !== 'skip-ad' || ad()) &&
        (action !== 'play' || (!ad() && playVideo?.paused && !playVideo.ended)) &&
        (action !== 'fullscreen' || !fullscreen());
    if (!accepted) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    setTimeout(cleanup, 0);
    }
    for (const type of guardedEventTypes) {
    document.addEventListener(type, guardClick, true);
    }
    element.addEventListener('click', onClick, true);
    lane.cleanup = cleanup;
    timer = setTimeout(cleanup, 1400);
    return [point.x, point.y];
  };
)JS" LR"JS(
  const dismissMessageDialog = () => {
    // Confirmation prompts are exceptionally rare during the 50-60 minute
    // YouTube phase. Do not observe every popup mutation or scan on ad wakes.
    // Recheck absent dialogs once per 5 minutes; an active dialog gets a
    // shorter 30s retry window so a missed trusted click can recover.
    const now = Date.now();
    const interval = state.dialogActive ? 30 * 1000 : 5 * 60 * 1000;
    if (state.dialogCheckedAt > 0 && now >= state.dialogCheckedAt &&
        now - state.dialogCheckedAt < interval) return null;
    state.dialogCheckedAt = now;
    state.dialogActive = false;
    const popup = state.popup?.isConnected ? state.popup :
      document.querySelector('ytd-popup-container');
    if (!popup) { state.popup = null; return null; }
    state.popup = popup;
    for (const root of popup.querySelectorAll(
      'tp-yt-paper-dialog[opened],[role="dialog"]:not([aria-hidden="true"]),'
      + 'yt-confirm-dialog-renderer,ytd-confirm-dialog-renderer')) {
    if (!root.getClientRects().length || root.matches(surveySelector) ||
        root.querySelector(surveySelector)) continue;
    // Only a visible dialog enters the shorter retry cadence.
    state.dialogActive = true;
    const dialogText = text(root);
    const continueDialog =
        /(視聴を続けていますか|動画がまもなく一時停止されます|動画が一時停止されました[。.!！]?\s*続きを視聴しますか|still watching|continue watching)/i
            .test(dialogText);
    let keepWatching = null;
    let close = null;
    for (const element of root.querySelectorAll(
        'button,tp-yt-paper-button,[role="button"],[aria-label],[title]')) {
      if (!valid(element)) continue;
      const label = text(element);
      const keepLabel = continueDialog && !keepWatching &&
          /^(はい|yes|続ける|視聴を続ける|continue|continue watching)$/i.test(label);
      const closeLabel = !close && /^(閉じる|close)$/i.test(label);
      if (!keepLabel && !closeLabel) continue;
      if (!element.getClientRects().length) continue;
      if (keepLabel) keepWatching = element;
      if (closeLabel) close = element;
      if (close && (!continueDialog || keepWatching)) break;
    }
    if (keepWatching) {
      return arm(keepWatching, 'dialog-continue-watching', 1000);
    }
    if (close) return arm(close, 'dialog-close', 500);
    }
    return null;
  };
  const bindVideo = (refresh = false) => {
    // Stable playback reuses its bound media node. SPA navigation explicitly
    // refreshes the selection, and detach/move falls back to a DOM query.
    const cached = state.video;
    if (!refresh && cached?.isConnected && player.contains(cached)) return cached;
    const video = player.querySelector('video');
    if (!video || cached === video) return video;
    state.videoAbort?.abort();
    state.videoAbort = new AbortController();
    state.video = video;
    const handler = event => wake(
      event.type === 'waiting' || event.type === 'stalled' ? 0 : 80);
    for (const name of ['playing', 'pause', 'waiting', 'stalled', 'ended', 'error']) {
    video.addEventListener(name, handler, {
      passive: true, signal: state.videoAbort.signal
    });
    }
    wake(0);
    return video;
  };
  // A short-lived snapshot avoids a full-player selector on every ad wake.
  // Relevant mutations invalidate it; the 1.5s fallback discovers controls
  // whose attributes changed without a subscribed observer.
  const scanAdCandidates = () => {
    const now = Date.now();
    if (state.adCandidates && !state.adCandidatesDirty &&
        now >= state.adCandidatesAt &&
        now - state.adCandidatesAt < 1500) return state.adCandidates;
    state.adCandidates = player.querySelectorAll(adControlSelector);
    state.adCandidatesAt = now;
    state.adCandidatesDirty = false;
    return state.adCandidates;
  };
  const syncAdObserver = active => {
    if (!active) {
      // Most watchdog probes run with no ad. Avoid repeatedly tearing down
      // already-empty observer state and rewriting cache fields.
      if (!state.adObserver && !state.adControlObserver &&
          !state.adCandidates) return;
      state.adObserver?.disconnect();
      state.adControlObserver?.disconnect();
      state.adObserver = null;
      state.adControlObserver = null;
      state.adObservedNodes = null;
      state.refreshAdAttributes = null;
      state.adMutationWakePending = false;
      state.adCandidates = null;
      state.adCandidatesDirty = true;
      state.adCandidatesAt = 0;
      return;
    }
    if (state.adObserver) {
      // Reconcile mutated controls once on the next native probe rather than
      // scanning/rebinding observers inside a burst of MutationObserver events.
      if (state.adCandidatesDirty) state.refreshAdAttributes?.();
      return;
    }
    if (typeof MutationObserver !== 'function') return;
    // Observe child-list changes across the player, but watch class/ARIA
    // attributes only on actionable ad controls and their ancestor chain.
    // YouTube's unrelated UI classes change frequently during ad playback.
    const adSelector = adControlSelector;
    const relatedAdNode = (node, deep = false) =>
      node?.nodeType === 1 && node !== player && !!(
        node.matches?.(adSelector) || node.closest?.(adSelector) ||
        (deep && node.firstElementChild && node.querySelector?.(adSelector)));
    const wakeForAdMutation = () => {
      if (state.adMutationWakePending) return;
      state.adMutationWakePending = true;
      wake(180);
    };
    state.adControlObserver = new MutationObserver(wakeForAdMutation);
    const observeAdAttributes = () => {
      const nodes = new Set();
      for (const control of scanAdCandidates()) {
        for (let node = control; node && node !== player;
             node = node.parentElement) {
          nodes.add(node);
        }
      }
      const previous = state.adObservedNodes;
      if (previous?.size === nodes.size &&
          [...nodes].every(node => previous.has(node))) return;
      state.adControlObserver.disconnect();
      for (const node of nodes) {
        state.adControlObserver.observe(node, {
          attributes: true,
          attributeFilter: ['disabled', 'aria-disabled', 'aria-hidden', 'class']
        });
      }
      state.adObservedNodes = nodes;
    };
    state.refreshAdAttributes = observeAdAttributes;
    state.adObserver = new MutationObserver(records => {
      if (state.adMutationWakePending) return;
      for (const record of records) {
        if (record.type !== 'childList') continue;
        let relevant = relatedAdNode(record.target);
        if (!relevant) {
          for (const node of record.addedNodes) {
            if (relatedAdNode(node, true)) { relevant = true; break; }
          }
        }
        if (!relevant) {
          for (const node of record.removedNodes) {
            if (relatedAdNode(node, true)) { relevant = true; break; }
          }
        }
        if (!relevant) continue;
        state.adCandidatesDirty = true;
        // Once scheduled, later child/attribute notifications need no DOM walk.
        wakeForAdMutation();
        return;
      }
    });
    state.adObserver.observe(player, { childList: true, subtree: true });
    observeAdAttributes();
  };
)JS" LR"JS(
  if (state.player !== player) {
    state.pageAbort?.abort();
    state.videoAbort?.abort();
    state.classObserver?.disconnect();
    state.popup = null;
    state.dialogActive = false;
    state.dialogCheckedAt = 0;
    state.surveyCheckedAt = 0;
    state.surveySelected = false;
    state.surveyFollowupUntil = 0;
    state.adObserver?.disconnect();
    state.adControlObserver?.disconnect();
    state.adObserver = null;
    state.adControlObserver = null;
    state.adObservedNodes = null;
    state.refreshAdAttributes = null;
    state.adMutationWakePending = false;
    state.adCandidates = null;
    state.adCandidatesDirty = true;
    state.adCandidatesAt = 0;
    state.actionCleanup?.();
    for (const lane of Object.values(state.actionLanes || {})) lane.cleanup?.();
    state.actionLanes = {};
    state.player = player;
    state.video = null;
    state.pageAbort = new AbortController();
    // Ignore cosmetic player class churn; only these flags affect recovery.
    const watchedClassFlags = () =>
      (ad() ? 1 : 0) |
      (fullscreen() ? 2 : 0) |
      (player.classList.contains('ytp-error') ? 4 : 0);
    state.watchedClassFlags = watchedClassFlags();
    state.classObserver = new MutationObserver(() => {
      const flags = watchedClassFlags();
      if (flags === state.watchedClassFlags) return;
      state.watchedClassFlags = flags;
      wake((flags & 5) ? 0 : 80);
    });
    state.classObserver.observe(player, {
    attributes: true, attributeFilter: ['class']
    });
    // YouTube can emit several SPA events in the same JS task. Refresh
    // the media binding once per burst without deferring past this turn.
    let pageStateQueued = false;
    const pageState = () => {
    if (pageStateQueued) return;
    pageStateQueued = true;
    queueMicrotask(() => {
      pageStateQueued = false;
      if (state.player !== player) return;
      state.playerNeedsRefresh = true;
      state.adCandidatesDirty = true;
      // Retain the five-minute dialog budget across SPA video changes.
      // Real player/document replacement already resets this in lifecycle.
      bindVideo(true);
      wake(0);
    });
    };
    for (const name of ['yt-navigate-finish', 'yt-page-data-updated']) {
    document.addEventListener(name, pageState, {
      capture: true, signal: state.pageAbort.signal
    });
    }
    // Fullscreen changes require a status wake, not a video DOM rebind.
    document.addEventListener('fullscreenchange', () => {
      if (state.player === player) wake(0);
    }, { capture: true, signal: state.pageAbort.signal });

  }
  const video = bindVideo();
  const dialogAction = dismissMessageDialog();
  if (dialogAction) return dialogAction;
  if (video?.error || player.classList.contains('ytp-error')) return 'reload';
  const now = Date.now();
  const href = location.href;
  if (state.cachedPageHref !== href) {
    const search = new URL(href).searchParams;
    state.cachedVideoId = search.get('v') || '';
    state.cachedPlaylistId = search.get('list') || '';
    state.cachedPageHref = href;
  }
  const videoKey = state.cachedVideoId || video?.currentSrc || '';
  const playlistId = state.cachedPlaylistId || '';
  if (state.videoKey !== videoKey) {
    Object.assign(state, {
    videoKey, qualityApplied: false, captionsApplied: false,
    fullscreenApplied: false, fullscreenKeyRequestedAt: 0,
    pausedSince: 0, directPlayRequestedAt: 0,
    lastCurrentTime: -1, lastProgressAt: now, nextRequestedAt: 0
    });
  }
  const armFullscreen = () => {
    const canonical = player.querySelector('.ytp-fullscreen-button');
    const canonicalAction = arm(canonical, 'fullscreen', 1200);
    if (canonicalAction) return canonicalAction;
    const fullscreenPattern = /(全画面|fullscreen|full screen)/i;
    for (const fallback of player.querySelectorAll(
      'button,[role="button"],[aria-label],[title]')) {
    if (fallback !== canonical && valid(fallback) &&
        fullscreenPattern.test(text(fallback))) {
      return arm(fallback, 'fullscreen', 1200);
    }
    }
    return null;
  };
  const requestFullscreen = () => {
    if (fullscreen()) {
    state.fullscreenKeyRequestedAt = 0;
    return null;
    }
    const lastRequest = Number(state.fullscreenKeyRequestedAt || 0);
    const age = now - lastRequest;
    // A failed WebView2 fullscreen request must remain retryable. The old
    // single-shot request left all later attempts to the often-hidden UI.
    if (!lastRequest || age < 0 || age >= 6000) {
    state.fullscreenKeyRequestedAt = now;
    wake(1200);
    try { window.chrome?.webview?.postMessage('homepanel:youtube-fullscreen-key'); }
    catch (_) {}
    return 'recovery';
    }
    // Give Runtime.evaluate and the keyboard fallback time to complete.
    // An immediate button click can toggle fullscreen back off.
    if (age < 1200) {
    wake(1200 - age);
    return 'recovery';
    }
    const fallback = armFullscreen();
    if (fallback) return fallback;
    recheck();
    return 'recovery';
  };
  const adActive = ad();
  syncAdObserver(adActive);
  if (!adActive && state.adActive) {
    // Do this before fullscreen restoration can return early: a long ad
    // must not be mistaken for a stalled content video.
    state.lastProgressAt = now;
    state.lastCurrentTime = -1;
    state.nextRequestedAt = 0;
  }
  state.fullscreenApplied = fullscreen();
  if (state.fullscreenApplied) state.fullscreenKeyRequestedAt = 0;
  if (!adActive && !state.fullscreenApplied && !video?.paused) {
    return requestFullscreen();
  }
 )JS" LR"JS(
  if (adActive) {
    state.adActive = true;
    // Surveys are rare. Query their subtree at most once every 5 minutes
    // across ads and playlist SPA changes, not on each Skip Ad wake.
    // Only a just-started option/submit interaction gets a bounded followup.
    const surveyFollowup = state.surveySelected &&
      now < Number(state.surveyFollowupUntil || 0);
    if (state.surveySelected && !surveyFollowup) {
      state.surveySelected = false;
      state.surveyFollowupUntil = 0;
    }
    if (surveyFollowup || !state.surveyCheckedAt ||
        now < state.surveyCheckedAt ||
        now - state.surveyCheckedAt >= 5 * 60 * 1000) {
      state.surveyCheckedAt = now;
      const submitPattern = /^(送信|回答を送信|submit|send)$/i;
      for (const root of player.querySelectorAll(surveyDialogSelector)) {
        if (!valid(root)) continue;
        let submit = null;
        let firstOption = null;
        let secondOption = null;
        for (const element of root.querySelectorAll(
            'button,tp-yt-paper-button,[role="button"],[role="radio"]')) {
          if (!valid(element)) continue;
          const label = text(element);
          if (!submit && submitPattern.test(label)) submit = element;
          if (!/^(閉じる|キャンセル|cancel|close|skip|スキップ)$/i.test(label)) {
            if (!firstOption) firstOption = element;
            else if (!secondOption) secondOption = element;
          }
          if (submit && firstOption && (firstOption !== submit || secondOption)) break;
        }
        const option = firstOption === submit ? secondOption : firstOption;
        if (submit && option) {
          if (!state.surveySelected) {
            const action = arm(option, 'survey-option', 500);
            if (action) {
              state.surveySelected = true;
              state.surveyFollowupUntil = now + 15000;
              return action;
            }
          } else {
            const action = arm(submit, 'survey-submit', 500);
            if (action) {
              state.surveySelected = false;
              state.surveyFollowupUntil = 0;
              return action;
            }
          }
        }
      }
    }
    // Skip Ad retains the fast event-driven observer and 1.5s cache.
    let target = null;
    for (const element of scanAdCandidates()) {
      if (valid(element)) { target = element; break; }
    }
    if (target) {
      const action = arm(target, 'skip-ad', 600);
      if (action) return action;
      // An actionable button can temporarily be in its click cooldown or
      // fail geometry validation. Do not accidentally treat that as 60s healthy
      // playback; keep retrying until the button is clicked or disappears.
      wake(1000);
      return 'recovery';
    }
    if (!fullscreen()) return requestFullscreen();
    // Skip/ad state observers wake promptly on actionable changes. Poll
    // unskippable ads less often when no event arrives.
    wake(5000);
    return 'recovery';
  }
  state.adActive = false;
  state.surveySelected = false;
  state.surveyFollowupUntil = 0;
)JS" LR"JS(
  const currentTime = Number(video?.currentTime);
  if (Number.isFinite(currentTime)) {
    if (state.lastCurrentTime < 0 || currentTime > state.lastCurrentTime + 0.25 ||
      currentTime + 2 < state.lastCurrentTime) {
    state.lastProgressAt = now;
    state.nextRequestedAt = 0;
    }
    state.lastCurrentTime = currentTime;
  }
  const advance = () => {
    if (now - state.nextRequestedAt < 8000) {
    recheck();
    return 'recovery';
    }
    state.nextRequestedAt = now;
    const candidate = new URL(
      player.querySelector('.ytp-next-button[href]')?.href || location.href);
    if (candidate.pathname === '/watch' && candidate.searchParams.get('v') &&
      candidate.searchParams.get('list') === playlistId &&
      candidate.href !== location.href) {
    location.assign(candidate.href);
    return 'recovery';
    }
    try {
    if (typeof player.nextVideo === 'function') {
      player.nextVideo();
      recheck();
      return 'recovery';
    }
    } catch (_) {}
    return arm(player.querySelector('.ytp-next-button'), 'next', 3000) || 'reload';
  };
  if (video?.ended) return advance();
  if (video?.paused && !video.ended) {
    if (!state.pausedSince) state.pausedSince = now;
    if (!state.directPlayRequestedAt) {
    state.directPlayRequestedAt = now;
    try { video.play()?.catch?.(() => {}); } catch (_) {}
    wake(1200);
    return 'recovery';
    }
    const directPlayAge = now - state.directPlayRequestedAt;
    if (directPlayAge < 1200) {
    wake(Math.max(80, 1200 - directPlayAge));
    return 'recovery';
    }
    const action = arm(player.querySelector('.ytp-play-button'), 'play', 1500);
    if (action) return action;
    if (now - state.pausedSince >= 10 * 1000) return advance();
    recheck();
    return 'recovery';
  }
  if (video) {
    state.pausedSince = 0;
    state.directPlayRequestedAt = 0;
    if (now - state.lastProgressAt >= 30 * 1000) return advance();
  }
  if (!state.qualityApplied) {
    const preferredQuality = 'medium';
    let applied = false;
    try {
    if (typeof player.setPlaybackQualityRange === 'function') {
      player.setPlaybackQualityRange(preferredQuality, preferredQuality);
      applied = true;
    }
    if (typeof player.setPlaybackQuality === 'function') {
      player.setPlaybackQuality(preferredQuality);
      applied = true;
    }
    } catch (_) {}
    state.qualityApplied = applied;
  }
  if (!state.captionsApplied) {
    const captions = player.querySelector('.ytp-subtitles-button');
    if (captions?.getAttribute('aria-pressed') === 'true') {
    return arm(captions, 'captions-off', 800) || 'recovery';
    }
    try {
    if (typeof player.setOption === 'function') player.setOption('captions', 'track', {});
    state.captionsApplied = true;
    } catch (_) {}
  }
  state.fullscreenApplied = fullscreen();
  if (state.fullscreenApplied) {
    state.fullscreenKeyRequestedAt = 0;
    return null;
  }
  return requestFullscreen();
  };
  window.__homePanelYoutubeProbe = probe;
  return probe();
})()
)JS";
constexpr wchar_t kNativeMediaYoutubeCachedProbeScript[] = LR"JS(
(() => {
  const probe = window.__homePanelYoutubeProbe;
  return typeof probe === 'function' ? probe() : 'bootstrap';
})()
)JS";
}  // namespace
