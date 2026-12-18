// Document-start viewport contract for the native YouTube/TVer media cell.
// The WebView2 controller already fills the HWND; this policy makes the page
// viewport use that same rectangle and prevents document chrome from adding
// margins or scrollbars around the player.
//
// Robustness: SPA navigations (YouTube/TVer) replace the player element and
// can drop injected styles, which left white letterbox bars around a small
// centered video. A persistent, throttled observer therefore re-mounts the
// stylesheet and re-attaches the fill class to the current player whenever
// either goes missing, instead of relying on a one-shot injection or on
// fragile coordinate clicks on the fullscreen button.
//
// X is deliberately excluded: the startup X phase (anime collection and
// Following like automation) needs the normal timeline layout and window
// scrolling. Applying the black fill CSS there covered the timeline with a
// fixed black player overlay and overflow:hidden stopped window.scrollBy.
namespace {
constexpr wchar_t kNativeMediaViewportPolicyScript[] = LR"JS(
(() => {
  const host = location.hostname;
  const youtube = /^(www\.)?youtube\.com$/.test(host);
  const tver = host === 'tver.jp' || host.endsWith('.tver.jp');
  if (!youtube && !tver) return false;
  if (window.__homePanelNativeMediaViewportInstalled) return true;
  window.__homePanelNativeMediaViewportInstalled = true;

  const id = '__homePanelNativeMediaViewport';
  const baseCss = [
    'html,body{box-sizing:border-box!important;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;margin:0!important;padding:0!important;overflow:hidden!important;background:#000!important;scrollbar-width:none!important;}',
    'html::-webkit-scrollbar,body::-webkit-scrollbar,*::-webkit-scrollbar{display:none!important;width:0!important;height:0!important;}'
  ].join('');
  const youtubeCss = [
    'ytd-app,#content,#page-manager,ytd-watch-flexy,#columns,#primary,#player,#player-container-outer,#player-container-inner,#movie_player{box-sizing:border-box!important;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;}',
    '#movie_player{position:fixed!important;inset:0!important;z-index:2147483000!important;background:#000!important;}',
    // YouTube's player JS letterboxes by writing inline left/top offsets on
    // the container and video. Forcing only width/height left those offsets
    // in place, pushing the (now full-height) video down and leaving a
    // black bar at the top of the pane. Pin position and offsets too.
    '#movie_player .html5-video-container,#movie_player video{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;transform:none!important;background:#000!important;}',
    '#movie_player video{display:block!important;object-fit:cover!important;object-position:center center!important;}'
  ].join('');
  const playerCss = [
    '.homepanel-native-media-player{position:fixed!important;inset:0!important;z-index:2147483000!important;box-sizing:border-box!important;width:100vw!important;height:100vh!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;background:#000!important;}',
    '.homepanel-native-media-player video{position:absolute!important;inset:0!important;display:block!important;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;transform:none!important;object-fit:cover!important;object-position:center center!important;background:#000!important;}'
  ].join('');
  const cssText = baseCss + (youtube ? youtubeCss : '') + playerCss;

  const mount = () => {
    const root = document.head || document.documentElement;
    if (!root) return false;
    let style = document.getElementById(id);
    if (!style) {
      style = document.createElement('style');
      style.id = id;
      root.appendChild(style);
    }
    if (style.textContent !== cssText) style.textContent = cssText;
    return true;
  };

  const attachPlayer = () => {
    if (!tver) return true;
    const video = document.querySelector('video');
    if (!video) return false;
    const player = video.closest(
        '[data-testid*="player" i],[class*="player" i],[id*="player" i]') ||
        video.parentElement;
    if (!player) return false;
    if (!player.classList.contains('homepanel-native-media-player')) {
      player.classList.add('homepanel-native-media-player');
    }
    // Kill white letterbox from page ancestors around the fixed player.
    for (let node = player.parentElement; node && node !== document.body;
         node = node.parentElement) {
      if (node.style.getPropertyValue('background') !== 'rgb(0, 0, 0)') {
        node.style.setProperty('background', '#000', 'important');
      }
      if (node.style.getPropertyValue('margin') !== '0px') {
        node.style.setProperty('margin', '0', 'important');
      }
      if (node.style.getPropertyValue('padding') !== '0px') {
        node.style.setProperty('padding', '0', 'important');
      }
    }
    return true;
  };

  const apply = () => { mount(); attachPlayer(); };
  apply();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply, { once: true });
  }
  // Persistent watchdog: SPA player/style replacement re-triggers apply().
  // Throttled so busy timelines do not cause layout thrash; the checks are
  // two cheap DOM lookups when everything is already in place.
  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => { scheduled = false; apply(); }, 250);
  };
  // YouTube/TVer mutate their DOM constantly (chat, progress, recommendations).
  // Scheduling apply() for every mutation batch meant up to four style/DOM
  // checks per second for the whole session. Only mutations that can actually
  // break the policy matter: removal of our stylesheet, or (TVer) a new
  // video element that needs the player class. YouTube player replacement is
  // handled by the CSS selectors themselves, and SPA navigation/resize still
  // re-apply explicitly below.
  const mutationMatters = records => {
    for (const record of records) {
      for (const node of record.removedNodes || []) {
        if (node instanceof Element &&
            (node.id === id || node.querySelector?.('#' + id))) return true;
      }
      if (tver) {
        for (const node of record.addedNodes || []) {
          if (node instanceof Element &&
              (node.tagName === 'VIDEO' || node.querySelector?.('video'))) {
            return true;
          }
        }
      }
    }
    return false;
  };
  const startObserver = () => {
    if (!document.documentElement) return;
    new MutationObserver(records => {
      if (mutationMatters(records)) schedule();
    }).observe(document.documentElement, {
      childList: true, subtree: true
    });
  };
  document.addEventListener('yt-navigate-finish', schedule);
  window.addEventListener('popstate', schedule);
  startObserver();
  if (!document.documentElement) {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true });
  }
  window.addEventListener('resize', schedule);
  return true;
})()
)JS";
}  // namespace
