LR"JS(
(() => {
  if (location.hostname !== 'tver.jp' ||
      !location.pathname.startsWith('/episodes/')) return null;

  const state = window.__homePanelTverRuntime ||
      (window.__homePanelTverRuntime = {});
  const post = message => {
    try { window.chrome?.webview?.postMessage(message); }
    catch (_) {}
  };
  const wake = (delay = 80) => {
    // DOM mutations may arrive in bursts. Keep the earliest pending wake
    // rather than resetting the same timer on every unrelated mutation.
    const dueAt = Date.now() + delay;
    if (state.wakeTimer && state.wakeDueAt <= dueAt) return;
    if (state.wakeTimer) clearTimeout(state.wakeTimer);
    state.wakeDueAt = dueAt;
    state.wakeTimer = setTimeout(() => {
      state.wakeTimer = null;
      state.wakeDueAt = 0;
      post('homepanel:tver-wake');
    }, delay);
  };
  const recheck = () => wake(2000);
  const wakeForPlayerMutation = () => {
    // TVer can churn player CSS classes throughout playback. Preserve the
    // first immediate check and an eventual trailing check, but cap subsequent
    // DOM-only wakes to one per 250 ms without a second observer/timer.
    const observedAt = Date.now();
    const untilEligible = Number(state.nextPlayerMutationWakeAt || 0) - observedAt;
    const delay = untilEligible > 0 && untilEligible <= 250
        ? untilEligible : 0;
    if (delay === 0) state.nextPlayerMutationWakeAt = observedAt + 250;
    wake(delay);
  };
  const now = Date.now();

  const valid = element => Boolean(
      element?.isConnected && !element.disabled &&
      element.getAttribute?.('aria-disabled') !== 'true');
  const text = element => (
      element?.getAttribute?.('aria-label') ||
      element?.getAttribute?.('title') ||
      element?.getAttribute?.('data-testid') ||
      element?.textContent || '')
      .replace(/\s+/g, ' ').trim();
  const visible = element => {
    if (!valid(element)) return false;
    for (let node = element; node && node !== document.body;
         node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' ||
          Number(style.opacity) <= 0.05 ||
          node.getAttribute?.('aria-hidden') === 'true') return false;
    }
    const rect = element.getBoundingClientRect?.();
    return Boolean(rect && rect.width > 0 && rect.height > 0);
  };

  // A single video is selected even if not visible in the existing fallback,
  // so do not compute ancestor styles/geometry merely to select it.
  const videos = document.querySelectorAll('video');
  let video = videos[0] || null;
  if (videos.length > 1) {
    for (const candidate of videos) {
      if (visible(candidate)) { video = candidate; break; }
    }
  }

  let questionnaire = null;
  // Media events arrive throughout normal playback. A global dialog query
  // on every progress wake is wasted work, but a visible questionnaire needs
  // uninterrupted input/retry and an interrupted player needs immediate checks.
  const scanQuestionnaire = !video || video.paused || video.ended ||
      state.questionnaireActive ||
      !state.questionnaireCheckedAt || now < state.questionnaireCheckedAt ||
      now - state.questionnaireCheckedAt >= 5 * 1000;
  if (scanQuestionnaire) {
    state.questionnaireCheckedAt = now;
    for (const dialog of document.querySelectorAll('[role="dialog"]')) {
      if (dialog.querySelector('form[id^="questionnaire-"]') ||
          /アンケート/.test(dialog.getAttribute('aria-label') || '') ||
          /アンケート/.test(dialog.textContent || '')) {
        questionnaire = dialog;
        break;
      }
    }
    state.questionnaireActive = Boolean(questionnaire);
  }
)JS" LR"JS(  // Definite unplayable signals skip the episode immediately instead of
  // waiting out the startup watchdog. Only dialog/overlay text counts:
  // the same words in related-episode listings must not reject this one.
  const reportUnplayable = () => {
    if (!state.unplayableReported && !state.mediaInitSent) {
      state.unplayableReported = true;
      post('homepanel:tver-unplayable');
    }
    return 'recovery';
  };
  // Startup is visibly progressing (questionnaire autofill, poster,
  // preroll, buffering) but actual playback has not been reported yet.
  // Tell native to extend its inactivity window instead of reloading a
  // playable episode mid-startup; native caps the total extension.
  const reportStartupProgress = () => {
    if (state.mediaInitSent) return;
    if (state.startupProgressAt && now - state.startupProgressAt < 2000) {
      return;
    }
    state.startupProgressAt = now;
    post('homepanel:tver-startup-progress');
  };
  if (!state.mediaInitSent && !questionnaire &&
      (!state.unplayableCheckedAt ||
       now - state.unplayableCheckedAt >= 1000)) {
    state.unplayableCheckedAt = now;
    for (const dialog of document.querySelectorAll(
        '[role="dialog"],[aria-modal="true"]')) {
      if (!visible(dialog)) continue;
      if (/配信(は|が)?終了|視聴できません|再生できません|この番組は現在/.test(
              dialog.textContent || '')) {
        return reportUnplayable();
      }
    }
  }
  if (questionnaire) {
    // A questionnaire means playback has not started. Do not report
    // media-init here, but autofill is startup progress: report it so the
    // native watchdog does not reload mid-questionnaire. Native caps the
    // extension, so an unanswerable questionnaire still skips eventually.
    reportStartupProgress();
    const form = questionnaire.querySelector('form[id^="questionnaire-"]');
    const storageKey = 'homepanel:tver:questionnaire:v1';
    const readFields = () => {
      const year = form?.querySelector('[name="birthYear"]')?.value || '';
      const month = form?.querySelector('[name="birthMonth"]')?.value || '';
      const postCode = form?.querySelector('[name="postCode"]')?.value || '';
      const genderCode = form?.querySelector('[role="radio"][aria-checked="true"]')
          ?.getAttribute('value') || '';
      return { year, month, postCode, genderCode };
    };
    const validFields = fields => fields &&
        /^\d{4}$/.test(fields.year) && Number(fields.year) >= 1900 &&
        Number(fields.year) <= new Date().getFullYear() &&
        /^(?:0?[1-9]|1[0-2])$/.test(fields.month) &&
        /^\d{7}$/.test(fields.postCode) &&
        ['1','2','9'].includes(fields.genderCode);
    if (form && state.questionnaireCaptureForm !== form) {
      state.questionnaireCaptureForm = form;
      state.questionnaireFilledForm = null;
      state.questionnaireSubmitCount = 0;
      form.addEventListener('submit', () => {
        const fields = readFields();
        if (validFields(fields)) {
          try { localStorage.setItem(storageKey, JSON.stringify(fields)); }
          catch (_) {}
        }
      }, true);
    }
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(storageKey) || 'null'); }
    catch (_) {}
    if (form && validFields(saved)) {
      if (state.questionnaireFilledForm !== form) {
        for (const [name, value] of [
          ['birthYear', saved.year], ['birthMonth', saved.month],
          ['postCode', saved.postCode]
        ]) {
          const input = form.querySelector(`[name="${name}"]`);
          if (!input) continue;
          const setter = Object.getOwnPropertyDescriptor(
              HTMLInputElement.prototype, 'value')?.set;
          if (setter) setter.call(input, value);
          else input.value = value;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        state.questionnaireFilledForm = form;
        state.questionnaireFilledAt = Date.now();
        wake(350);
        return 'recovery';
      }
      const fields = readFields();
      if (fields.genderCode !== saved.genderCode) {
        const gender = Array.from(form.querySelectorAll('[role="radio"]'))
            .find(option => option.getAttribute('value') === saved.genderCode);
        const rect = gender?.getBoundingClientRect();
        const x = rect && rect.left + rect.width / 2;
        const y = rect && rect.top + rect.height / 2;
        if (rect?.width > 0 && rect.height > 0 &&
            x >= 0 && y >= 0 && x < innerWidth && y < innerHeight &&
            (!state.questionnaireLastGenderClickAt ||
             Date.now() - state.questionnaireLastGenderClickAt >= 1000)) {
          state.questionnaireLastGenderClickAt = Date.now();
          return [x, y];
        }
        recheck();
        return 'recovery';
      }
)JS" LR"JS(      const submit = Array.from(questionnaire.querySelectorAll('button[type="submit"][form]'))
          .find(button => button.getAttribute('form') === form.id);
      const rect = submit?.getBoundingClientRect();
      const x = rect && rect.left + rect.width / 2;
      const y = rect && rect.top + rect.height / 2;
      if (validFields(fields) && fields.year === saved.year &&
          fields.month === saved.month && fields.postCode === saved.postCode &&
          fields.genderCode === saved.genderCode && submit && !submit.disabled &&
          rect.width > 0 && rect.height > 0 &&
          x >= 0 && y >= 0 && x < innerWidth && y < innerHeight &&
          Date.now() - state.questionnaireFilledAt >= 300 &&
          (!state.questionnaireLastSubmitAt ||
           Date.now() - state.questionnaireLastSubmitAt >= 2000) &&
          state.questionnaireSubmitCount < 3) {
        state.questionnaireLastSubmitAt = Date.now();
        state.questionnaireSubmitCount++;
        return [x, y];
      }
    }
    recheck();
    return 'recovery';
  }
)JS" LR"JS(

  const posterPlay = document.getElementById?.('episode-play');
  if (visible(posterPlay)) {
    // Poster visible = not playing yet, but the episode page loaded and
    // is one click from playback; that is startup progress, not a hang.
    reportStartupProgress();
    const rect = posterPlay.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    if (x >= 0 && y >= 0 && x < innerWidth && y < innerHeight &&
        (!state.posterLastClickAt || now - state.posterLastClickAt >= 2000)) {
      state.posterLastClickAt = now;
      return [x, y];
    }
    recheck();
    return 'recovery';
  }
  if (!video) {
    recheck();
    return 'recovery';
  }

  const player = video.closest(
      '[data-testid*="player" i],[class*="player" i],[id*="player" i]') ||
      video.parentElement || video;
  const fullscreen = () => Boolean(
      document.fullscreenElement || document.webkitFullscreenElement ||
      document.msFullscreenElement);
  const mediaKey = () => (video.currentSrc || video.src || '').trim();
  const duration = () => Number.isFinite(video.duration) && video.duration > 0
      ? video.duration : 0;
  const currentTime = () => Number.isFinite(video.currentTime) && video.currentTime >= 0
      ? video.currentTime : 0;

  const lockedEpisodePath = state.lockedEpisodePath || location.pathname;
  state.lockedEpisodePath = lockedEpisodePath;
  const differentEpisode = value => {
    if (value == null || value === '') return false;
    try {
      const target = new URL(String(value), location.href);
      return target.origin === location.origin &&
          target.pathname.startsWith('/episodes/') &&
          target.pathname !== lockedEpisodePath;
    } catch (_) {
      return false;
    }
  };
  if (!state.routeGuardInstalled) {
    state.routeGuardInstalled = true;
    for (const methodName of ['pushState', 'replaceState']) {
      const original = history[methodName];
      if (typeof original !== 'function') continue;
      history[methodName] = function(stateValue, title, url) {
        if (differentEpisode(url)) return;
        return original.apply(this, arguments);
      };
    }
    document.addEventListener('click', event => {
      const element = event.target instanceof Element ? event.target : null;
      const anchor = element?.closest?.('a[href]');
      if (!anchor || !differentEpisode(anchor.href)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  }

  const controlSelector =
      'button,[role="button"],[role="menuitem"],[role="option"],'
      + '[role="radio"],[aria-label],[title],[data-testid]';
  // Keep the native NodeList instead of allocating an Array during ad and
  // playback recovery probes. Quality-menu selection builds its own shortlist.
  const controls = () => player.querySelectorAll(controlSelector);
  const explicitAd = () => {
    const skipPattern = /(?:広告|CM).{0,14}スキップ|^スキップ$|skip\s+(?:this\s+)?ad/i;
    // This runs on media timeupdate as well as watchdog wakes. Most player
    // controls are not ad buttons: avoid getComputedStyle / geometry (and
    // temporary Array copies) unless a cheap label test first matches.
    for (const element of player.querySelectorAll(controlSelector)) {
      if (skipPattern.test(text(element)) && visible(element)) return true;
    }
    const selectors = [
      '[aria-label*="広告"]','[title*="広告"]',
      '[aria-label*="CM"]','[title*="CM"]',
      '[data-testid*="advert" i]','[data-testid*="commercial" i]',
      '[class*="advert" i]','[class*="commercial" i]',
      '[id*="advert" i]','[id*="commercial" i]'
    ];
    const adLabelPattern =
        /広告|(?:^|\s)CM(?:\s|$|[:：\d])|Advertisement|Ad break/i;
    for (const element of player.querySelectorAll(selectors.join(','))) {
      const value = text(element);
      if (value.length <= 180 && adLabelPattern.test(value) && visible(element)) {
        return true;
      }
    }
    return false;
  };
  const ad = () => {
    const length = duration();
    const shortMedia = length >= 5 && length <= 65;
    return shortMedia || explicitAd();
  };
  const adForProgress = key => {
    // timeupdate may fire several times per second throughout a TVer episode.
    // Keep the exact ad classifier but reuse its result for up to 1.5 seconds;
    // native event/DOM wakes still run ad() immediately, and a new media
    // source invalidates this cache on its very first timeupdate.
    const checkedAt = Date.now();
    if (state.progressAdVideo !== video || state.progressAdSource !== key ||
        !state.progressAdCheckedAt || checkedAt < state.progressAdCheckedAt ||
        checkedAt - state.progressAdCheckedAt >= 1500) {
      state.progressAdVideo = video;
      state.progressAdSource = key;
      state.progressAdCheckedAt = checkedAt;
      state.progressAdActive = ad();
    }
    return state.progressAdActive;
  };
)JS" LR"JS(

  const actionLane = action => {
    if (action === 'skip-ad' || action.startsWith('survey-')) return 'ad';
    return 'control';
  };
  const actionState = action => {
    const lanes = state.actionLanes || (state.actionLanes = {});
    const key = actionLane(action);
    return lanes[key] || (lanes[key] = {});
  };
  const arm = (element, action, cooldownMs) => {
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
    const inPlayer = player.contains?.(element) || false;
    for (let node = element; node && node !== player.parentElement;
         node = node.parentElement) {
      remember(node);
      if (!inPlayer || node === player) break;
    }

    const center = () => {
      const rect = element.getBoundingClientRect?.();
      const x = Number(rect?.left) + Number(rect?.width) / 2;
      const y = Number(rect?.top) + Number(rect?.height) / 2;
      if (!rect || rect.width <= 0 || rect.height <= 0 ||
          !Number.isFinite(x) || !Number.isFinite(y) ||
          x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
      return { x, y };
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

    const cleanup = () => {
      element.removeEventListener('click', onClick, true);
      for (const entry of touched.reverse()) {
        if (!entry.node.isConnected) continue;
        if (entry.pointerValue) {
          entry.node.style.setProperty(
              'pointer-events', entry.pointerValue, entry.pointerPriority);
        } else entry.node.style.removeProperty('pointer-events');
        if (entry.visibilityValue) {
          entry.node.style.setProperty(
              'visibility', entry.visibilityValue, entry.visibilityPriority);
        } else entry.node.style.removeProperty('visibility');
        if (entry.overflowValue) {
          entry.node.style.setProperty(
              'overflow', entry.overflowValue, entry.overflowPriority);
        } else entry.node.style.removeProperty('overflow');
      }
      if (element.isConnected) {
        element.style.cssText = targetCss;
        if (targetHidden === null) element.removeAttribute('aria-hidden');
        else element.setAttribute('aria-hidden', targetHidden);
      }
      if (lane.cleanup === cleanup) lane.cleanup = null;
    };
    function onClick(event) {
      const accepted = valid(element) &&
          (action !== 'skip-ad' || (visible(element) && ad())) &&
          (action !== 'play' || (!ad() && video.paused && !video.ended));
      if (!accepted) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      setTimeout(cleanup, 0);
    }

    if (!point) {
      cleanup();
      return null;
    }
    lane.action = action;
    lane.actionAt = now;
    element.addEventListener('click', onClick, true);
    lane.cleanup = cleanup;
    setTimeout(cleanup, 1400);
    return [point.x, point.y];
  };

  const requestFullscreen = () => {
    if (fullscreen()) {
      state.fullscreenCornerTapAt = 0;
      return null;
    }
    // CDP's requestFullscreen runs asynchronously after the settings bridge
    // posts the native message. Do not immediately click the player UI: an
    // overlapping click could toggle fullscreen back off.
    if (state.currentSettingsFullscreenRequestAt &&
        now - state.currentSettingsFullscreenRequestAt < 1500) {
      wake(1500);
      return 'recovery';
    }
    if (state.fullscreenCornerTapAt &&
        now - state.fullscreenCornerTapAt < 1400) {
      wake(1400);
      return 'recovery';
    }
    // The right-bottom video pixel is not a stable fullscreen button on the
    // redesigned player. Only dispatch trusted clicks to named controls.
    const fullscreenSelector = [
      'button[aria-label*="全画面"]', 'button[title*="全画面"]',
      '[role="button"][aria-label*="全画面"]',
      'button[aria-label*="fullscreen" i]',
      'button[title*="fullscreen" i]',
      '[role="button"][aria-label*="fullscreen" i]',
      '[data-testid*="fullscreen" i]'
    ].join(',');
    for (const element of document.querySelectorAll(fullscreenSelector)) {
      const name = [element.getAttribute?.('aria-label'),
          element.getAttribute?.('title'),
          element.getAttribute?.('data-testid')].filter(Boolean).join(' ');
      if (/全画面を終了|全画面解除|exit.fullscreen|退出全画面/i.test(name) ||
          !visible(element)) continue;
      const action = arm(element, 'fullscreen', 1400);
      if (!action) continue;
      state.fullscreenCornerTapAt = now;
      wake(1500);
      return action;
    }
    // No identifiable fullscreen control: retry browser fullscreen through
    // the native user-gesture bridge, never click a guessed seek/play target.
    if (!state.currentSettingsFullscreenRequestAt ||
        now - state.currentSettingsFullscreenRequestAt >= 3000) {
      state.currentSettingsFullscreenRequestAt = now;
      post('homepanel:tver-fullscreen-key');
    }
    wake(1500);
    return 'recovery';
  };
)JS" LR"JS(

  const bindVideo = () => {
    if (state.video === video) return;
    if (state.video) {
      state.mediaKey = null;
      // A video-element swap on the same episode (preroll to program) must
      // not re-arm the unplayable checks or forget that playback started;
      // only a different episode path resets those latches.
      if (state.mediaInitPath !== location.pathname) {
        state.mediaInitSent = false;
        state.unplayableReported = false;
      }
      state.programPlayedSeconds = 0;
    }
    state.videoAbort?.abort();
    state.videoAbort = new AbortController();
    state.video = video;
    const handler = event => {
      if (event.type === 'timeupdate') {
        const at = currentTime();
        const delta = at - Number(state.programLastProgressTime || 0);
        const key = mediaKey();
        if (key === state.programKey && !video.paused &&
            delta > 0 && delta <= 5 && !adForProgress(key)) {
          state.programPlayedSeconds += delta;
        }
        state.programLastProgressTime = at;
        return;
      }
      if (event.type === 'ended') {
        const key = mediaKey();
        const length = duration();
        const at = currentTime();
        if (key && key === state.programKey && !ad() && length > 65 &&
            state.programStartedAt && Date.now() - state.programStartedAt >= 30000 &&
            state.programPlayedSeconds >= 60 &&
            at >= Math.max(3, length - 10)) {
          state.programEndPending = true;
        }
      }
      wake(event.type === 'waiting' || event.type === 'stalled' ? 0 : 80);
    };
    for (const name of [
      'playing','pause','waiting','stalled','ended','error',
      'loadedmetadata','durationchange','emptied','ratechange','timeupdate'
    ]) {
      video.addEventListener(name, handler, {
        passive: true, signal: state.videoAbort.signal
      });
    }
  };

  if (state.player !== player) {
    if (state.player) state.mediaKey = null;
    state.playerObserver?.disconnect();
    state.pageAbort?.abort();
    state.videoAbort?.abort();
    for (const lane of Object.values(state.actionLanes || {})) lane.cleanup?.();
    state.actionLanes = {};
    state.player = player;
    state.video = null;
    state.nextPlayerMutationWakeAt = 0;
    state.pageAbort = new AbortController();
    state.playerObserver = new MutationObserver(wakeForPlayerMutation);
    state.playerObserver.observe(player, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class','disabled','aria-disabled','aria-hidden']
    });
    document.addEventListener('fullscreenchange', () => wake(0), {
      capture: true, signal: state.pageAbort.signal
    });
  }
  bindVideo();

  // Only actual playback disarms the native startup watchdog. A black or
  // paused player (login wall, questionnaire, dead stream) must keep the
  // startup timeout so the queue can skip the episode.
  if (!state.mediaInitSent && !video.paused && !video.ended &&
      video.readyState >= 2) {
    state.mediaInitSent = true;
    state.mediaInitPath = location.pathname;
    post('homepanel:tver-media-init');
  }

  const key = mediaKey();
  if (state.mediaKey !== key) {
    state.mediaKey = key;
    state.mediaStartedAt = now;
    state.mediaOrigin = currentTime();
    state.qualityApplied = false;
    state.qualityLastAttemptAt = 0;
    state.programEndPending = false;
    state.programCandidateKey = '';
    state.programKey = '';
    state.programStartedAt = 0;
    state.programPlayedSeconds = 0;
    state.programLastProgressTime = currentTime();
    state.fullscreenCornerTapAt = 0;
  }

  const adActive = ad();
  // Preroll in a separate element, buffering with data, or playing short
  // of readyState 2 are all startup progress, not a dead player.
  if (!state.mediaInitSent &&
      (adActive || !video.paused || video.readyState >= 1 ||
       video.networkState === 2)) {
    reportStartupProgress();
  }
  state.progressAdVideo = video;
  state.progressAdSource = key;
  state.progressAdCheckedAt = now;
  state.progressAdActive = adActive;
  if (!adActive && key && !video.paused && !video.ended) {
    if (!state.programCandidateKey || state.programCandidateKey !== key) {
      state.programCandidateKey = key;
      state.programCandidateOrigin = currentTime();
    }
    if (duration() > 65 && (currentTime() >=
        Number(state.programCandidateOrigin || 0) + 1)) {
      if (state.programKey !== key) {
        state.programStartedAt = now;
        state.programPlayedSeconds = 0;
        state.programLastProgressTime = currentTime();
      }
      state.programKey = key;
    }
  }

  if (state.programEndPending && !state.endReported) {
    state.endReported = true;
    post('homepanel:tver-ended');
    return 'recovery';
  }

  for (const root of document.querySelectorAll(
      '[role="dialog"],[aria-modal="true"]')) {
    if (!valid(root) || root.querySelector('form[id^="questionnaire-"]') ||
        /アンケート/.test(root.textContent || '')) continue;
    let close = null;
    for (const element of root.querySelectorAll(
        'button,[role="button"],[aria-label],[title]')) {
      if (!valid(element) ||
          !/^(閉じる|とじる|close|dismiss)$/i.test(text(element))) continue;
      close = element;
      break;
    }
    if (close) {
      const action = arm(close, 'dialog-close', 500);
      if (action) return action;
    }
  }

  if (adActive) {
    const skipPattern = /(?:広告|CM).{0,14}スキップ|^スキップ$|skip\s+(?:this\s+)?ad/i;
    let skip = null;
    for (const element of controls()) {
      // Do not walk computed styles/ancestor geometry for unrelated buttons.
      if (!skipPattern.test(text(element)) || !visible(element)) continue;
      skip = element;
      break;
    }
    if (skip) {
      const action = arm(skip, 'skip-ad', 600);
      if (action) return action;
    }
    if (!fullscreen()) return requestFullscreen();
    recheck();
    return 'recovery';
  }

  try {
    // Avoid redundant native property writes and ratechange wakeups on each
    // healthy probe; restore values if the site or an ad resets them.
    if (video.defaultPlaybackRate !== 1.75) video.defaultPlaybackRate = 1.75;
    if (video.playbackRate !== 1.75) video.playbackRate = 1.75;
    if (video.muted) video.muted = false;
    if (video.volume !== 1.0) video.volume = 1.0;
  } catch (_) {}

)JS" LR"JS(  if (video.error) {
    // Decode / unsupported-source errors before playback starts cannot
    // recover by reloading; reject now. Network errors and ad errors keep
    // the reload path, and errors after playback started only restart.
    const code = Number(video.error.code || 0);
    if (!adActive && !state.mediaInitSent && (code === 3 || code === 4)) {
      return reportUnplayable();
    }
    return 'restart';
  }
  if (video.paused && !video.ended) {
    try { video.play()?.catch?.(() => {}); }
    catch (_) {}
    const playPattern = /^(再生|play)$/i;
    let play = null;
    for (const element of controls()) {
      if (!valid(element) || !playPattern.test(text(element))) continue;
      play = element;
      break;
    }
    if (play) {
      const action = arm(play, 'play', 1200);
      if (action) return action;
    }
    recheck();
    return 'recovery';
  }

  if (!state.qualityApplied) {
    const candidates = Array.from(controls()).filter(valid);
    const portalOptions = state.qualityLastAttemptAt ? Array.from(
      document.querySelectorAll(
        '[role="menu"] [role="menuitem"], [role="menu"] [role="radio"], '
        + '[role="dialog"] [role="option"], [role="listbox"] [role="option"]')) : [];
    const low = [...candidates, ...portalOptions].find(element =>
      /^(低|低画質|low)(?:[（(](?:選択中|設定中)[）)])?$/i
        .test(text(element).trim()) && visible(element)) || null;
    if (low) {
      const selected = low.getAttribute('aria-checked') === 'true' ||
          low.getAttribute('aria-selected') === 'true' ||
          low.getAttribute('data-state') === 'checked' ||
          /選択中|設定中/.test(text(low));
      if (selected) state.qualityApplied = true;
      else {
        const action = arm(low, 'quality-low', 700);
        if (action) return action;
      }
    } else {
      const menu = candidates.find(element =>
        /^(画質|画質設定|設定|quality|quality settings|settings)$/i
          .test(text(element))) || null;
      if (menu && (!state.qualityLastAttemptAt ||
                   now - state.qualityLastAttemptAt >= 1200)) {
        const action = arm(menu, 'quality-menu', 700);
        if (action) {
          state.qualityLastAttemptAt = now;
          return action;
        }
      }
    }
  }

  if (!state.qualityApplied) recheck();
  if (!fullscreen()) return requestFullscreen();

  return null;
})()
)JS"