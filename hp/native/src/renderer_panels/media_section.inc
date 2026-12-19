// Media-panel composition wrapper. Playback policies remain fixed constexpr
// scripts while this layer provides trusted WebView2 input, page-specific
// routing and event-driven wakeups for the low-frequency native watchdogs.
#include "media_tver_episode_loop_policy.inc"
#include "media_tver_playback_policy.inc"
#define kNativeMediaTverForceFullscreenAdSafeScript \
  kNativeMediaTverForceFullscreenAnyMediaScript
#include "media_trusted_input.inc"
#undef kNativeMediaTverForceFullscreenAdSafeScript
#include "media_youtube_policy.inc"
#include "media_youtube_control_recovery.inc"
#include "media_youtube_playall_reliable.inc"

namespace {
constexpr wchar_t kNativeMediaNoopScript[] = L"null";
constexpr wchar_t kNativeMediaTverUnexpectedPageScript[] =
    LR"JS((() => 'restart')())JS";
constexpr wchar_t kNativeMediaCursorSuppressionScript[] = LR"JS(
(() => {
  const id = '__homePanelMediaCursorStyle';
  const root = document.head || document.documentElement;
  if (root && !document.getElementById(id)) {
    const style = document.createElement('style');
    style.id = id;
    style.textContent = '* { cursor:none !important; }';
    root.appendChild(style);
  }
  return true;
})()
)JS";

void NativeMediaTverBeginQueuePhase(
    HWND hostWindow,
    const std::shared_ptr<std::atomic<bool>>& alive) noexcept;
void NativeMediaTverEndQueuePhase() noexcept;
std::wstring NativeMediaTverCurrentEpisodeUrl(
    HWND hostWindow,
    const std::shared_ptr<std::atomic<bool>>& alive) noexcept;
void NativeMediaTverMarkNavigationStarted(std::wstring_view url) noexcept;
void NativeMediaTverMarkMediaReady(std::wstring_view source) noexcept;
void NativeMediaTverMarkStartupProgress(std::wstring_view source) noexcept;
bool NativeMediaTverStartupExpired(
    std::wstring_view source, ULONGLONG now) noexcept;
bool NativeMediaTverAdvanceEpisode(std::wstring_view source) noexcept;
bool NativeMediaTverRejectCurrentEpisode(std::wstring_view source) noexcept;

const wchar_t* ResolveNativeMediaPolicyScript(
    const wchar_t* script, ICoreWebView2* webview, HWND hostWindow,
    const std::shared_ptr<std::atomic<bool>>& alive) noexcept;
HRESULT ExecuteNativeMediaPolicyScript(
    ICoreWebView2* webview, HWND hostWindow,
    const std::shared_ptr<std::atomic<bool>>& alive,
    const wchar_t* script,
    ICoreWebView2ExecuteScriptCompletedHandler* handler) noexcept;
}  // namespace

#include "media_section_base.inc"

#include "media_tver_cloud_feed_native.inc"
#include "media_tver_cloud_queue_refresh.inc"

namespace {
bool NativeMediaReadWebViewSource(
    ICoreWebView2* webview, std::wstring& source) noexcept {
  if (!webview) return false;
  LPWSTR rawSource = nullptr;
  if (FAILED(webview->get_Source(&rawSource)) || !rawSource) return false;
  source.assign(rawSource);
  CoTaskMemFree(rawSource);
  return true;
}

bool NativeMediaWebViewSourceContains(
    ICoreWebView2* webview, std::wstring_view needle) noexcept {
  std::wstring source;
  return NativeMediaReadWebViewSource(webview, source) &&
         source.find(needle) != std::wstring::npos;
}

std::wstring_view NativeMediaTverEpisodeIdFromUrl(
    std::wstring_view url) noexcept {
  static constexpr std::wstring_view marker = L"tver.jp/episodes/";
  const size_t markerAt = url.find(marker);
  if (markerAt == std::wstring_view::npos) return {};
  const size_t start = markerAt + marker.size();
  if (start >= url.size()) return {};
  size_t end = url.find_first_of(L"/?#", start);
  if (end == std::wstring_view::npos) end = url.size();
  return end > start ? url.substr(start, end - start) : std::wstring_view{};
}

struct NativeMediaWatchdogExecutionState {
  std::mutex mutex;
  HWND hostWindow = nullptr;
  UINT_PTR timerId = 0;
  uint64_t generation = 0;
  ULONGLONG startedTick = 0;
  bool inFlight = false;
};

NativeMediaWatchdogExecutionState& NativeMediaWatchdogState() noexcept {
  static NativeMediaWatchdogExecutionState state;
  return state;
}

uint64_t NativeMediaBeginWatchdogExecution(
    HWND hostWindow, UINT_PTR timerId) noexcept {
  auto& state = NativeMediaWatchdogState();
  std::lock_guard lock(state.mutex);
  if (++state.generation == 0) ++state.generation;
  state.hostWindow = hostWindow;
  state.timerId = timerId;
  state.startedTick = std::max<ULONGLONG>(1, GetTickCount64());
  state.inFlight = true;
  return state.generation;
}

bool NativeMediaFinishWatchdogExecution(
    HWND hostWindow, uint64_t generation) noexcept {
  auto& state = NativeMediaWatchdogState();
  std::lock_guard lock(state.mutex);
  if (!state.inFlight || state.hostWindow != hostWindow ||
      state.generation != generation) return false;
  state.inFlight = false;
  state.startedTick = 0;
  return true;
}

bool NativeMediaWatchdogExecutionTimedOut(
    HWND hostWindow, UINT_PTR timerId) noexcept {
  auto& state = NativeMediaWatchdogState();
  std::lock_guard lock(state.mutex);
  if (!state.inFlight || state.hostWindow != hostWindow ||
      state.timerId != timerId || state.startedTick == 0) return false;
  const ULONGLONG now = std::max<ULONGLONG>(1, GetTickCount64());
  if (now - state.startedTick < kNativeMediaWatchdogExecutionTimeoutMs) return false;
  if (++state.generation == 0) ++state.generation;
  state.inFlight = false;
  state.startedTick = 0;
  return true;
}

void NativeMediaForgetWatchdogExecution(HWND hostWindow) noexcept {
  auto& state = NativeMediaWatchdogState();
  std::lock_guard lock(state.mutex);
  if (state.hostWindow != hostWindow) return;
  if (++state.generation == 0) ++state.generation;
  state.hostWindow = nullptr;
  state.timerId = 0;
  state.startedTick = 0;
  state.inFlight = false;
}

bool NativeMediaProcessNeedsRecreate(
    COREWEBVIEW2_PROCESS_FAILED_KIND kind) noexcept {
  return kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED ||
         kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED ||
         kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE;
}

// This is a toggle shortcut, not an "enter fullscreen" command. Guard it
// immediately before the CDP input so late/redundant requests cannot exit
// fullscreen or send keystrokes to a different media phase.
void NativeMediaDispatchFullscreenKeyEvents(
    ICoreWebView2* webview, bool tver) noexcept {
  if (!webview) return;
  ComPtr<ICoreWebView2> view = webview;
  static constexpr wchar_t kYoutubeNeedsFullscreen[] = LR"JS(
(() => /^(www\.)?youtube\.com$/.test(location.hostname) &&
    location.pathname.startsWith('/watch') &&
    !document.fullscreenElement && !document.webkitFullscreenElement &&
    !document.msFullscreenElement)()
)JS";
  static constexpr wchar_t kTverNeedsFullscreen[] = LR"JS(
(() => location.hostname === 'tver.jp' &&
    location.pathname.startsWith('/episodes/') &&
    !document.fullscreenElement && !document.webkitFullscreenElement &&
    !document.msFullscreenElement)()
)JS";
  const wchar_t* check = tver
      ? kTverNeedsFullscreen : kYoutubeNeedsFullscreen;
  view->ExecuteScript(
      check,
      Callback<ICoreWebView2ExecuteScriptCompletedHandler>(
          [view, tver](HRESULT checkResult, LPCWSTR json) -> HRESULT {
            if (FAILED(checkResult) || !json ||
                std::wstring_view(json) != L"true") return S_OK;
            static constexpr wchar_t kKeyDown[] =
                L"{\"type\":\"keyDown\",\"key\":\"f\",\"code\":\"KeyF\","
                L"\"windowsVirtualKeyCode\":70,\"nativeVirtualKeyCode\":70}";
            static constexpr wchar_t kKeyUp[] =
                L"{\"type\":\"keyUp\",\"key\":\"f\",\"code\":\"KeyF\","
                L"\"windowsVirtualKeyCode\":70,\"nativeVirtualKeyCode\":70}";
            view->CallDevToolsProtocolMethod(
                L"Input.dispatchKeyEvent", kKeyDown,
                Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
                    [view, tver](HRESULT downResult, LPCWSTR) -> HRESULT {
                      if (FAILED(downResult) || !view) return S_OK;
                      const HRESULT upStarted = view->CallDevToolsProtocolMethod(
                          L"Input.dispatchKeyEvent", kKeyUp,
                          Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
                              [view, tver](HRESULT upResult, LPCWSTR) -> HRESULT {
                                if (tver && SUCCEEDED(upResult) && view) {
                                  view->ExecuteScript(
                                      kNativeMediaTverForceFullscreenAdSafeScript,
                                      nullptr);
                                }
                                return S_OK;
                              }).Get());
                      if (FAILED(upStarted) && tver && view) {
                        view->ExecuteScript(
                            kNativeMediaTverForceFullscreenAdSafeScript, nullptr);
                      }
                      return S_OK;
                    }).Get());
            return S_OK;
          }).Get());
}

void NativeMediaRequestTverBrowserFullscreen(
    ICoreWebView2* webview) noexcept {
  if (!webview) return;
  ComPtr<ICoreWebView2> view = webview;
  static constexpr wchar_t kRequest[] = LR"JSON({"expression":"(async()=>{const videos=document.querySelectorAll('video');const video=videos.length===1?videos[0]:(Array.from(videos).find(v=>{const r=v.getBoundingClientRect();const s=getComputedStyle(v);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden';})||videos[0]||null);if(!video)return false;if(document.fullscreenElement||document.webkitFullscreenElement||document.msFullscreenElement)return true;const target=video.closest('[data-testid*=player i],[class*=player i],[id*=player i]')||video.parentElement||video;const request=target.requestFullscreen||target.webkitRequestFullscreen||target.msRequestFullscreen;if(typeof request!=='function')return false;try{const pending=request.call(target);if(pending&&typeof pending.then==='function')await pending;return !!(document.fullscreenElement||document.webkitFullscreenElement||document.msFullscreenElement);}catch(_){return false;}})()","userGesture":true,"awaitPromise":true,"returnByValue":true})JSON";
  const HRESULT started = view->CallDevToolsProtocolMethod(
      L"Runtime.evaluate", kRequest,
      Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
          [view](HRESULT result, LPCWSTR json) -> HRESULT {
            const bool entered = SUCCEEDED(result) && json &&
                std::wstring_view(json).find(L"\"value\":true") !=
                    std::wstring_view::npos;
            if (entered) {
              view->ExecuteScript(
                  kNativeMediaTverForceFullscreenAdSafeScript, nullptr);
            } else {
              NativeMediaDispatchFullscreenKeyEvents(view.Get(), true);
            }
            return S_OK;
          }).Get());
  if (FAILED(started)) NativeMediaDispatchFullscreenKeyEvents(view.Get(), true);
}

// The browser Fullscreen API is the primary path for YouTube. Chromium's
// trusted F key is only a fallback: YouTube can ignore it when WebView2 is
// hidden, focus moved, or the player shortcuts are disabled.
void NativeMediaDispatchYoutubeFullscreenFallbackKey(
    ICoreWebView2* webview) noexcept {
  if (!webview) return;
  ComPtr<ICoreWebView2> view = webview;
  static constexpr wchar_t kYoutubeFocus[] = LR"JS(
(() => {
  // An asynchronous fullscreen request or a trusted player click may have
  // succeeded while CDP was finishing. Never toggle a fullscreen video off.
  if (document.fullscreenElement || document.webkitFullscreenElement ||
      document.msFullscreenElement) return false;
  if (!/^(www\.)?youtube\.com$/.test(location.hostname) ||
      !location.pathname.startsWith('/watch')) return false;
  const target = document.querySelector('#movie_player') ||
      document.querySelector('video');
  if (!(target instanceof HTMLElement)) return false;
  if (!target.hasAttribute('tabindex'))
    target.setAttribute('tabindex', '-1');
  try { target.focus({ preventScroll: true }); }
  catch (_) { try { target.focus(); } catch (_) {} }
  return true;
})()
)JS";
  const HRESULT focusStarted = view->ExecuteScript(
      kYoutubeFocus,
      Callback<ICoreWebView2ExecuteScriptCompletedHandler>(
          [view](HRESULT result, LPCWSTR json) -> HRESULT {
            if (SUCCEEDED(result) && json &&
                std::wstring_view(json) == L"true") {
              NativeMediaDispatchFullscreenKeyEvents(view.Get(), false);
            }
            return S_OK;
          }).Get());
  // A failed focus script cannot guarantee the current fullscreen state.
  // Let the next watchdog retry the browser API instead of blindly toggling.
  static_cast<void>(focusStarted);
}

void NativeMediaRequestYoutubeBrowserFullscreen(
    ICoreWebView2* webview) noexcept {
  if (!webview) return;
  ComPtr<ICoreWebView2> view = webview;
  static constexpr wchar_t kRequest[] = LR"JSON({"expression":"(async()=>{if(!(location.hostname==='youtube.com'||location.hostname==='www.youtube.com')||!location.pathname.startsWith('/watch'))return false;const player=document.querySelector('#movie_player');if(!player)return false;if(document.fullscreenElement||document.webkitFullscreenElement||document.msFullscreenElement)return true;const request=player.requestFullscreen||player.webkitRequestFullscreen||player.msRequestFullscreen;if(typeof request!=='function')return false;try{const pending=request.call(player);if(pending&&typeof pending.then==='function')await pending;return !!(document.fullscreenElement||document.webkitFullscreenElement||document.msFullscreenElement);}catch(_){return false;}})()","userGesture":true,"awaitPromise":true,"returnByValue":true})JSON";
  const HRESULT started = view->CallDevToolsProtocolMethod(
      L"Runtime.evaluate", kRequest,
      Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
          [view](HRESULT result, LPCWSTR json) -> HRESULT {
            const bool entered = SUCCEEDED(result) && json &&
                std::wstring_view(json).find(L"\"value\":true") !=
                    std::wstring_view::npos;
            if (!entered)
              NativeMediaDispatchYoutubeFullscreenFallbackKey(view.Get());
            return S_OK;
          }).Get());
  if (FAILED(started))
    NativeMediaDispatchYoutubeFullscreenFallbackKey(view.Get());
}

void NativeMediaDispatchFullscreenKey(
    ICoreWebView2* webview, bool tver) noexcept {
  if (!webview) return;
  if (tver) {
    NativeMediaRequestTverBrowserFullscreen(webview);
  } else {
    NativeMediaRequestYoutubeBrowserFullscreen(webview);
  }
}

bool NativeMediaDispatchTrustedCssClick(
    ICoreWebView2* webview, double x, double y) noexcept {
  if (!webview || x != x || y != y || x < 0.0 || y < 0.0 ||
      x > 10000.0 || y > 10000.0) return false;
  const ULONGLONG clickToken = NativeMediaAcquireTrustedClick();
  if (clickToken == 0) return false;
  try {
    ComPtr<ICoreWebView2> view = webview;
    const std::wstring moved =
        NativeMediaTrustedMouseParams(L"mouseMoved", x, y, false);
    const HRESULT dispatched = view->CallDevToolsProtocolMethod(
        L"Input.dispatchMouseEvent", moved.c_str(),
        Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
            [view, x, y, clickToken](HRESULT moveResult, LPCWSTR) -> HRESULT {
              if (FAILED(moveResult) || !view) {
                NativeMediaReleaseTrustedClick(clickToken);
                return S_OK;
              }
              const std::wstring pressed =
                  NativeMediaTrustedMouseParams(L"mousePressed", x, y, true);
              const HRESULT pressDispatched = view->CallDevToolsProtocolMethod(
                  L"Input.dispatchMouseEvent", pressed.c_str(),
                  Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
                      [view, x, y, clickToken](
                          HRESULT pressedResult, LPCWSTR) -> HRESULT {
                        if (FAILED(pressedResult) || !view) {
                          NativeMediaReleaseTrustedClick(clickToken);
                          return S_OK;
                        }
                        const std::wstring released =
                            NativeMediaTrustedMouseParams(
                                L"mouseReleased", x, y, false);
                        const HRESULT releaseDispatched =
                            view->CallDevToolsProtocolMethod(
                                L"Input.dispatchMouseEvent", released.c_str(),
                                Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
                                    [clickToken](HRESULT, LPCWSTR) -> HRESULT {
                                      NativeMediaReleaseTrustedClick(clickToken);
                                      return S_OK;
                                    }).Get());
                        if (FAILED(releaseDispatched))
                          NativeMediaReleaseTrustedClick(clickToken);
                        return S_OK;
                      }).Get());
              if (FAILED(pressDispatched))
                NativeMediaReleaseTrustedClick(clickToken);
              return S_OK;
            }).Get());
    if (FAILED(dispatched)) NativeMediaReleaseTrustedClick(clickToken);
    return SUCCEEDED(dispatched);
  } catch (...) {
    NativeMediaReleaseTrustedClick(clickToken);
    return false;
  }
}

void NativeMediaEnsureEventWakeBridge(
    ICoreWebView2* webview, HWND hostWindow,
    const std::shared_ptr<std::atomic<bool>>& alive) noexcept {
  static ComPtr<ICoreWebView2> installedWebview;
  static EventRegistrationToken installedToken{};
  static EventRegistrationToken installedProcessFailedToken{};
  static EventRegistrationToken installedNavigationStartingToken{};
  if (!webview || !hostWindow || !IsWindow(hostWindow) || !alive) return;
  if (installedWebview.Get() == webview && installedToken.value != 0 &&
      installedNavigationStartingToken.value != 0) return;

  if (installedWebview && installedToken.value != 0)
    installedWebview->remove_WebMessageReceived(installedToken);
  if (installedWebview && installedProcessFailedToken.value != 0)
    installedWebview->remove_ProcessFailed(installedProcessFailedToken);
  if (installedWebview && installedNavigationStartingToken.value != 0)
    installedWebview->remove_NavigationStarting(installedNavigationStartingToken);
  installedWebview.Reset();
  installedToken = {};
  installedProcessFailedToken = {};
  installedNavigationStartingToken = {};

  ComPtr<ICoreWebView2Settings> settings;
  if (FAILED(webview->get_Settings(&settings)) || !settings ||
      FAILED(settings->put_IsWebMessageEnabled(TRUE))) return;

  EventRegistrationToken token{};
  const auto safeAlive = alive;
  const HRESULT registered = webview->add_WebMessageReceived(
      Callback<ICoreWebView2WebMessageReceivedEventHandler>(
          [hostWindow, safeAlive](
              ICoreWebView2* sender,
              ICoreWebView2WebMessageReceivedEventArgs* args) -> HRESULT {
            if (!safeAlive->load(std::memory_order_acquire) || !sender || !args ||
                !hostWindow || !IsWindow(hostWindow)) return S_OK;
            LPWSTR rawMessage = nullptr;
            if (FAILED(args->TryGetWebMessageAsString(&rawMessage)) || !rawMessage)
              return S_OK;
            // Keep WebView2 COM strings in RAII owners; borrowed string views
            // avoid copying each message and URL during repeated media wakes.
            const std::unique_ptr<wchar_t, decltype(&CoTaskMemFree)> messageOwner(
                rawMessage, &CoTaskMemFree);
            const std::wstring_view message(rawMessage);
            // Many pages can post unrelated WebView2 messages. Reject them
            // before get_Source() allocates a COM URL buffer. For every
            // recognized operation, retain the original origin/route checks.
            const bool mediaMessage = message == L"homepanel:youtube-fullscreen-key" ||
                message == L"homepanel:youtube-wake" ||
                message == L"homepanel:tver-fullscreen-key" ||
                message == L"homepanel:tver-media-init" ||
                message == L"homepanel:tver-startup-progress" ||
                message == L"homepanel:tver-ended" ||
                message == L"homepanel:tver-unplayable" ||
                message == L"homepanel:tver-wake" ||
                message.starts_with(L"homepanel:x-like:");
            if (!mediaMessage) return S_OK;
            LPWSTR rawSource = nullptr;
            if (FAILED(sender->get_Source(&rawSource)) || !rawSource) return S_OK;
            const std::unique_ptr<wchar_t, decltype(&CoTaskMemFree)> sourceOwner(
                rawSource, &CoTaskMemFree);
            const std::wstring_view source(rawSource);
            const auto sourceContains = [source](std::wstring_view needle) {
              return source.find(needle) != std::wstring_view::npos;
            };

            unsigned long long statusId = 0;
            int x = -1;
            int y = -1;
            if (sourceContains(L"x.com/home") &&
                swscanf_s(rawMessage, L"homepanel:x-like:%llu:%d:%d",
                          &statusId, &x, &y) == 3 &&
                statusId != 0 && x >= 0 && y >= 0 && x <= 10000 && y <= 10000) {
              NativeMediaDispatchTrustedCssClick(
                  sender, static_cast<double>(x), static_cast<double>(y));
            } else if (message == L"homepanel:youtube-fullscreen-key" &&
                       sourceContains(L"youtube.com/watch") &&
                       sourceContains(L"list=PLMWqSdpIVl30")) {
              NativeMediaDispatchFullscreenKey(sender, false);
            } else if (message == L"homepanel:tver-fullscreen-key" &&
                       sourceContains(L"tver.jp/episodes/")) {
              NativeMediaDispatchFullscreenKey(sender, true);
            } else if (message == L"homepanel:youtube-wake" &&
                       sourceContains(L"youtube.com/watch") &&
                       sourceContains(L"list=PLMWqSdpIVl30")) {
              PostMessageW(hostWindow, WM_TIMER,
                           kNativeMediaYoutubeWatchdogTimer, 0);
            } else if (message == L"homepanel:tver-media-init" &&
                       sourceContains(L"tver.jp/episodes/")) {
              NativeMediaTverMarkMediaReady(source);
              NativeMediaTrustedWake(hostWindow, sender, nullptr);
              PostMessageW(hostWindow, WM_TIMER,
                           kNativeMediaTverWatchdogTimer, 0);
            } else if (message == L"homepanel:tver-startup-progress" &&
                       sourceContains(L"tver.jp/episodes/")) {
              NativeMediaTverMarkStartupProgress(source);
            } else if (message == L"homepanel:tver-ended" &&
                       sourceContains(L"tver.jp/episodes/")) {
              if (NativeMediaTverAdvanceEpisode(source))
                PostMessageW(hostWindow, WM_TIMER,
                             kNativeMediaNavigationRetryTimer, 0);
            } else if (message == L"homepanel:tver-unplayable" &&
                       sourceContains(L"tver.jp/episodes/")) {
              if (NativeMediaTverRejectCurrentEpisode(source))
                PostMessageW(hostWindow, WM_TIMER,
                             kNativeMediaNavigationRetryTimer, 0);
            } else if (message == L"homepanel:tver-wake" &&
                       sourceContains(L"tver.jp/episodes/")) {
              PostMessageW(hostWindow, WM_TIMER,
                           kNativeMediaTverWatchdogTimer, 0);
            }
            return S_OK;
          }).Get(),
      &token);
  if (FAILED(registered)) return;

  EventRegistrationToken navigationStartingToken{};
  const HRESULT navigationRegistered = webview->add_NavigationStarting(
      Callback<ICoreWebView2NavigationStartingEventHandler>(
          [hostWindow, safeAlive](
              ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs* args)
              -> HRESULT {
            if (!safeAlive->load(std::memory_order_acquire) || !args ||
                !hostWindow || !IsWindow(hostWindow)) return S_OK;
            LPWSTR rawUri = nullptr;
            if (FAILED(args->get_Uri(&rawUri)) || !rawUri) return S_OK;
            const std::unique_ptr<wchar_t, decltype(&CoTaskMemFree)> uriOwner(
                rawUri, &CoTaskMemFree);
            const std::wstring_view requested(rawUri);
            const std::wstring_view requestedId =
                NativeMediaTverEpisodeIdFromUrl(requested);
            if (requestedId.empty()) return S_OK;
            const std::wstring expected =
                NativeMediaTverCurrentEpisodeUrl(hostWindow, safeAlive);
            const std::wstring_view expectedId =
                NativeMediaTverEpisodeIdFromUrl(expected);
            if (expectedId.empty() || requestedId == expectedId) return S_OK;
            args->put_Cancel(TRUE);
            PostMessageW(hostWindow, WM_TIMER,
                         kNativeMediaTverWatchdogTimer, 0);
            return S_OK;
          }).Get(),
      &navigationStartingToken);

  EventRegistrationToken processFailedToken{};
  const HRESULT processRegistered = webview->add_ProcessFailed(
      Callback<ICoreWebView2ProcessFailedEventHandler>(
          [hostWindow, safeAlive](
              ICoreWebView2*, ICoreWebView2ProcessFailedEventArgs* args)
              -> HRESULT {
            if (!safeAlive->load(std::memory_order_acquire) || !args ||
                !hostWindow || !IsWindow(hostWindow)) return S_OK;
            COREWEBVIEW2_PROCESS_FAILED_KIND kind{};
            if (FAILED(args->get_ProcessFailedKind(&kind)) ||
                !NativeMediaProcessNeedsRecreate(kind)) return S_OK;
            PostMessageW(hostWindow, kNativeMediaRecreateMessage, 0, 0);
            return S_OK;
          }).Get(),
      &processFailedToken);

  installedWebview = webview;
  installedToken = token;
  if (SUCCEEDED(navigationRegistered))
    installedNavigationStartingToken = navigationStartingToken;
  if (SUCCEEDED(processRegistered)) installedProcessFailedToken = processFailedToken;
}

const wchar_t* ResolveNativeMediaPolicyScript(
    const wchar_t* script, ICoreWebView2* webview, HWND hostWindow,
    const std::shared_ptr<std::atomic<bool>>& alive) noexcept {
  if (script == kNativeMediaYoutubeCleanPlayerScript) {
    NativeMediaEnsureEventWakeBridge(webview, hostWindow, alive);
    return kNativeMediaNoopScript;
  }
  if (script == kNativeMediaXFollowingLikeScript.c_str())
    return kNativeMediaNoopScript;
  if (script == kNativeMediaTverWatchdogScript) {
    NativeMediaEnsureEventWakeBridge(webview, hostWindow, alive);
    if (NativeMediaWebViewSourceContains(webview, L"tver.jp/episodes/")) {
      NativeMediaTverPrepareCloudQueueRefresh(hostWindow, alive, false);
      return kNativeMediaTverCachedProbeScript;
    }
    return NativeMediaWebViewSourceContains(webview, L"tver.jp/")
        ? kNativeMediaTverUnexpectedPageScript : kNativeMediaNoopScript;
  }
  if (script == kNativeMediaYoutubeWatchdogScript)
    NativeMediaEnsureEventWakeBridge(webview, hostWindow, alive);
  return script;
}

HRESULT ExecuteNativeMediaPolicyScript(
    ICoreWebView2* webview, HWND hostWindow,
    const std::shared_ptr<std::atomic<bool>>& alive,
    const wchar_t* script,
    ICoreWebView2ExecuteScriptCompletedHandler* handler) noexcept {
  if (!webview || !script) return E_POINTER;
  const wchar_t* resolved =
      ResolveNativeMediaPolicyScript(script, webview, hostWindow, alive);
  if (!resolved) return E_POINTER;

  const UINT_PTR watchdogTimerId = script == kNativeMediaYoutubeWatchdogScript
      ? kNativeMediaYoutubeWatchdogTimer
      : script == kNativeMediaTverWatchdogScript ? kNativeMediaTverWatchdogTimer : 0;
  if (watchdogTimerId == 0 || !handler)
    return webview->ExecuteScript(resolved, handler);

  const uint64_t generation =
      NativeMediaBeginWatchdogExecution(hostWindow, watchdogTimerId);
  ComPtr<ICoreWebView2ExecuteScriptCompletedHandler> downstream = handler;
  const auto safeAlive = alive;
  const auto completed =
      Callback<ICoreWebView2ExecuteScriptCompletedHandler>(
          [hostWindow, safeAlive, downstream, generation](
              HRESULT result, LPCWSTR json) -> HRESULT {
            if (!NativeMediaFinishWatchdogExecution(hostWindow, generation)) return S_OK;
            if (safeAlive && safeAlive->load(std::memory_order_acquire) &&
                FAILED(result) && hostWindow && IsWindow(hostWindow))
              PostMessageW(hostWindow, kNativeMediaRecreateMessage, 0, 0);
            return downstream ? downstream->Invoke(result, json) : S_OK;
          });
  const HRESULT started = webview->ExecuteScript(resolved, completed.Get());
  if (FAILED(started)) {
    NativeMediaFinishWatchdogExecution(hostWindow, generation);
    if (safeAlive && safeAlive->load(std::memory_order_acquire) &&
        hostWindow && IsWindow(hostWindow))
      PostMessageW(hostWindow, kNativeMediaRecreateMessage, 0, 0);
  }
  return started;
}
}  // namespace