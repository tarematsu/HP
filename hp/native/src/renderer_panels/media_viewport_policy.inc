// Document-start viewport contract for the native YouTube/TVer media cell.
// The WebView2 controller already fills the HWND; this policy makes the page
// viewport use that same rectangle and prevents document chrome from adding
// margins or scrollbars around the player.
namespace {
constexpr wchar_t kNativeMediaViewportPolicyScript[] = LR"JS(
(() => {
  const host = location.hostname;
  const youtube = /^(www\.)?youtube\.com$/.test(host);
  const tver = host === 'tver.jp' || host.endsWith('.tver.jp');
  const x = host === 'x.com' || host === 'www.x.com';
  if (!youtube && !tver && !x) return false;

  const id = '__homePanelNativeMediaViewport';
  const mount = () => {
    const root = document.head || document.documentElement;
    if (!root) return false;
    let style = document.getElementById(id);
    if (!style) {
      style = document.createElement('style');
      style.id = id;
      root.appendChild(style);
    }
    const baseCss = [
      'html,body{box-sizing:border-box!important;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;margin:0!important;padding:0!important;overflow:hidden!important;background:#000!important;scrollbar-width:none!important;}',
      'html::-webkit-scrollbar,body::-webkit-scrollbar,*::-webkit-scrollbar{display:none!important;width:0!important;height:0!important;}'
    ].join('');
    const youtubeCss = [
      'ytd-app,#content,#page-manager,ytd-watch-flexy,#columns,#primary,#player,#player-container-outer,#player-container-inner,#movie_player{box-sizing:border-box!important;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;}',
      '#movie_player{position:fixed!important;inset:0!important;z-index:2147483000!important;background:#000!important;}',
      '#movie_player .html5-video-container,#movie_player video{width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;background:#000!important;}',
      '#movie_player video{object-fit:cover!important;}'
    ].join('');
    const playerCss = [
      '.homepanel-native-media-player{position:fixed!important;inset:0!important;z-index:2147483000!important;box-sizing:border-box!important;width:100vw!important;height:100vh!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;background:#000!important;}',
      '.homepanel-native-media-player video{display:block!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;object-fit:cover!important;object-position:center center!important;background:#000!important;}'
    ].join('');
    style.textContent = baseCss + (youtube ? youtubeCss : '') + playerCss;
    return true;
  };

  mount();
  if (tver || x) {
    const attachPlayer = () => {
      const video = document.querySelector('video');
      if (!video) return false;
      const player = video.closest(
          x
            ? '[data-testid="videoPlayer"],[data-testid*="videoPlayer" i],[class*="videoPlayer" i],[class*="player" i]'
            : '[data-testid*="player" i],[class*="player" i],[id*="player" i]') ||
          video.parentElement;
      if (!player) return false;
      player.classList.add('homepanel-native-media-player');
      if (x) video.style.setProperty('object-fit', 'cover', 'important');
      return true;
    };
    if (!attachPlayer() && document.documentElement) {
      const observer = new MutationObserver(() => {
        if (attachPlayer()) observer.disconnect();
      });
      observer.observe(document.documentElement, { childList:true, subtree:true });
      window.addEventListener('pagehide', () => observer.disconnect(), { once:true });
    }
  }
  return true;
})()
)JS";
}  // namespace
