#include "twivideo_collector.h"
#include "shared_webview_environment.h"
#include "twivideo_diagnostics.h"
#include "winhttp_helpers.h"
#include <algorithm>
#include <cwctype>
#include <set>
#include <thread>

namespace hp {
namespace {
constexpr std::array<const wchar_t*, 3> kCollectionUrls{
    L"https://twivideo.net/?trending",
    L"https://twivideo.net/?ranking",
    L"https://twivideo.net/?like",
};
constexpr wchar_t kMobileUserAgent[] =
    L"Mozilla/5.0 (Android 12; Mobile; rv:145.0) "
    L"Gecko/145.0 Firefox/145.0";
constexpr int64_t kTimeoutMs = 5LL * 60 * 1000;
constexpr size_t kMaxImportedVideoUrls = 200;

bool Alive(const std::shared_ptr<std::atomic<bool>>& value) {
  return value && value->load(std::memory_order_acquire);
}

bool IsAdvertisingResourceUrl(std::wstring_view url) {
  std::wstring value(url);
  std::transform(value.begin(), value.end(), value.begin(),
      [](wchar_t ch) { return static_cast<wchar_t>(std::towlower(ch)); });
  constexpr std::array<std::wstring_view, 25> kAdHosts{
      L"doubleclick.net", L"googlesyndication.com", L"googleadservices.com",
      L"adnxs.com", L"adsrvr.org", L"criteo.com", L"taboola.com",
      L"outbrain.com", L"pubmatic.com", L"openx.net", L"rubiconproject.com",
      L"smartadserver.com", L"advertising.com", L"adform.net",
      L"casalemedia.com", L"2mdn.net", L"yieldmo.com", L"zemanta.com",
      L"popin.cc", L"microad.jp", L"i-mobile.co.jp", L"nend.net",
      L"fluct.jp", L"geniee.jp", L"ad-stir.com"};
  for (const auto host : kAdHosts) {
    if (value.find(host) != std::wstring::npos) return true;
  }
  constexpr std::array<std::wstring_view, 8> kAdPaths{
      L"/ads/", L"/adserver/", L"/adservice/", L"/advertisement/",
      L"/advertising/", L"/banner_ad/", L"&ad_slot=", L"?ad_slot="};
  for (const auto path : kAdPaths) {
    if (value.find(path) != std::wstring::npos) return true;
  }
  return false;
}

bool IsAllowedTwivideoRedirectHost(std::wstring host) {
  std::transform(host.begin(), host.end(), host.begin(),
      [](wchar_t ch) { return static_cast<wchar_t>(std::towlower(ch)); });
  return host == L"twivideo.net" || host == L"www.twivideo.net" ||
         host == L"video.twimg.com";
}

bool ParseAllowedHttpsUrl(const std::wstring& url, std::wstring* host,
                           std::wstring* requestPath) {
  if (!host || !requestPath) return false;
  URL_COMPONENTS parts{sizeof(parts)};
  wchar_t hostBuffer[256]{};
  wchar_t pathBuffer[2048]{};
  wchar_t extraBuffer[2048]{};
  parts.lpszHostName = hostBuffer;
  parts.dwHostNameLength = _countof(hostBuffer);
  parts.lpszUrlPath = pathBuffer;
  parts.dwUrlPathLength = _countof(pathBuffer);
  parts.lpszExtraInfo = extraBuffer;
  parts.dwExtraInfoLength = _countof(extraBuffer);
  if (!WinHttpCrackUrl(url.c_str(), 0, 0, &parts) ||
      parts.nScheme != INTERNET_SCHEME_HTTPS ||
      parts.nPort != INTERNET_DEFAULT_HTTPS_PORT || !parts.dwHostNameLength) return false;
  *host = std::wstring(hostBuffer, parts.dwHostNameLength);
  std::transform(host->begin(), host->end(), host->begin(),
      [](wchar_t ch) { return static_cast<wchar_t>(std::towlower(ch)); });
  if (!IsAllowedTwivideoRedirectHost(*host)) return false;
  *requestPath = WinHttpRequestPathFromUrl(parts);
  return true;
}

bool ResolveTwivideoApiRedirect(const std::wstring& apiUrl,
                                std::wstring* finalUrl) {
  if (!finalUrl || !(apiUrl.starts_with(L"https://twivideo.net/api/video.php?id=") ||
      apiUrl.starts_with(L"https://www.twivideo.net/api/video.php?id="))) return false;
  for (const DWORD accessType : kWinHttpAccessTypes) {
    WinHttpHandle session(WinHttpOpen(kMobileUserAgent, accessType,
        WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0));
    if (!session) continue;
    WinHttpSetTimeouts(session, 5000, 5000, 5000, 5000);
    std::wstring currentUrl = apiUrl;
    bool retryWithDirectConnection = false;
    for (int redirect = 0; redirect <= 8; ++redirect) {
      std::wstring host, path;
      if (!ParseAllowedHttpsUrl(currentUrl, &host, &path)) return false;
      WinHttpHandle connection(WinHttpConnect(session, host.c_str(), INTERNET_DEFAULT_HTTPS_PORT, 0));
      if (!connection) { retryWithDirectConnection = true; break; }
      WinHttpHandle request(WinHttpOpenRequest(connection, L"GET", path.c_str(),
          nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES,
          WINHTTP_FLAG_SECURE));
      if (!request) { retryWithDirectConnection = true; break; }
      WinHttpSetTimeouts(request, 5000, 5000, 5000, 5000);
      DWORD redirectPolicy = WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
      if (!WinHttpSetOption(request, WINHTTP_OPTION_REDIRECT_POLICY,
                            &redirectPolicy, sizeof(redirectPolicy))) return false;
      constexpr wchar_t headers[] = L"Accept: */*\r\nRange: bytes=0-0\r\n";
      if (!WinHttpSendRequest(request, headers,
              static_cast<DWORD>(std::size(headers) - 1),
              WINHTTP_NO_REQUEST_DATA, 0, 0, 0) ||
          !WinHttpReceiveResponse(request, nullptr)) {
        retryWithDirectConnection = true;
        break;
      }
      DWORD status = 0, statusSize = sizeof(status);
      if (!WinHttpQueryHeaders(request,
              WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
              WINHTTP_HEADER_NAME_BY_INDEX, &status, &statusSize,
              WINHTTP_NO_HEADER_INDEX)) return false;
      if (status == 200 || status == 206) {
        if (host != L"video.twimg.com") return false;
        *finalUrl = currentUrl;
        return true;
      }
      if (status != 301 && status != 302 && status != 303 &&
          status != 307 && status != 308) return false;
      const std::wstring location = QueryHeaderValue(request, WINHTTP_QUERY_LOCATION);
      if (location.empty() || redirect == 8) return false;
      std::wstring nextUrl(4096, L'\0');
      DWORD nextLength = static_cast<DWORD>(nextUrl.size());
      if (FAILED(UrlCombineW(currentUrl.c_str(), location.c_str(),
                             nextUrl.data(), &nextLength, URL_DONT_SIMPLIFY))) return false;
      nextUrl.resize(wcsnlen(nextUrl.c_str(), nextUrl.size()));
      std::wstring nextHost, nextPath;
      if (!ParseAllowedHttpsUrl(nextUrl, &nextHost, &nextPath)) return false;
      currentUrl = std::move(nextUrl);
    }
    if (!retryWithDirectConnection) break;
  }
  return false;
}

HWND CreateCollectionHostWindow(HWND parent, const RECT& bounds) {
  if (!parent || !IsWindow(parent)) return nullptr;
  const int width = std::max<LONG>(1, bounds.right - bounds.left);
  const int height = std::max<LONG>(1, bounds.bottom - bounds.top);
  return CreateWindowExW(
      0, L"STATIC", L"",
      WS_CHILD | WS_CLIPSIBLINGS | WS_CLIPCHILDREN | SS_BLACKRECT,
      bounds.left, bounds.top, width, height, parent, nullptr,
      GetModuleHandleW(nullptr), nullptr);
}



}  // namespace


constexpr int64_t kResolvedUrlCacheTtlMs = 30LL * 24 * 60 * 60 * 1000;
constexpr size_t kResolvedUrlCacheMaxEntries = 1000;

fs::path ResolvedUrlCachePath(const fs::path& folder) {
  return folder / L"twivideo-resolved-cache.tsv";
}

// TSV rows: expiryUnixMs \t apiUrl \t finalUrl. URLs contain no tabs.
std::map<std::wstring, std::wstring> LoadResolvedUrlCache(
    const fs::path& folder, int64_t nowMs) {
  std::map<std::wstring, std::wstring> cache;
  std::ifstream input(ResolvedUrlCachePath(folder), std::ios::binary);
  std::string line;
  while (std::getline(input, line)) {
    const size_t first = line.find('\t');
    const size_t second = first == std::string::npos
        ? std::string::npos : line.find('\t', first + 1);
    if (second == std::string::npos) continue;
    int64_t expiry = 0;
    try { expiry = std::stoll(line.substr(0, first)); } catch (...) { continue; }
    if (expiry <= nowMs) continue;
    const std::wstring apiUrl =
        Utf8ToWide(line.substr(first + 1, second - first - 1));
    const std::wstring finalUrl = Utf8ToWide(line.substr(second + 1));
    std::wstring host, path;
    if (!ParseAllowedHttpsUrl(finalUrl, &host, &path) ||
        host != L"video.twimg.com") continue;
    cache[apiUrl] = finalUrl;
    if (cache.size() >= kResolvedUrlCacheMaxEntries) break;
  }
  return cache;
}

void SaveResolvedUrlCache(
    const fs::path& folder,
    const std::map<std::wstring, std::wstring>& cache, int64_t nowMs) {
  std::string text;
  size_t written = 0;
  for (const auto& [apiUrl, finalUrl] : cache) {
    if (written >= kResolvedUrlCacheMaxEntries) break;
    text += std::to_string(nowMs + kResolvedUrlCacheTtlMs);
    text.push_back('\t');
    text += WideToUtf8(apiUrl);
    text.push_back('\t');
    text += WideToUtf8(finalUrl);
    text.push_back('\n');
    ++written;
  }
  AtomicWriteText(ResolvedUrlCachePath(folder), text);
}

namespace {
void RecordTwivideo(const fs::path& folder, std::wstring_view message) noexcept {
  AppendTwivideoDiagnostic(folder / L"twivideo-collector.log", message);
}
}  // namespace

TwivideoCollector::TwivideoCollector(HWND window, fs::path userDataFolder,
                                     CloudClient& cloud, Logger& log)
    : window_(window), userDataFolder_(std::move(userDataFolder)),
      cloud_(cloud), log_(log) {
  collectionHostWindow_ = CreateCollectionHostWindow(window_, RECT{0, 0, 1, 1});
}

void TwivideoCollector::SetStatus(std::wstring text, bool completed) {
  if (statusText_ == text && (!completed || hideStatusAt_ > 0)) return;
  statusText_ = std::move(text);
  hideStatusAt_ = completed ? UnixMillis() + 10LL * 60LL * 1000LL : 0;
}

int64_t TwivideoCollector::NextWakeAt() const noexcept {
  int64_t next = timeoutAt_;
  if (started_ && !completed_) {
    const int64_t progressWake = UnixMillis() + 1000;
    next = next > 0 ? std::min(next, progressWake) : progressWake;
  }
  if (hideStatusAt_ > 0 && (next <= 0 || hideStatusAt_ < next)) next = hideStatusAt_;
  return next;
}

TwivideoCollector::~TwivideoCollector() { Stop(); }

void TwivideoCollector::Start(int64_t nowMs) {
  if (started_) return;
  started_ = true;
  alive_ = std::make_shared<std::atomic<bool>>(true);
  pageIndex_ = 0;
  completed_ = false;
  collectedUrls_.clear();
  collectedApiUrls_.clear();
  redirectResolution_.reset();
  resolving_ = false;
  if (!collectionHostWindow_ || !IsWindow(collectionHostWindow_)) {
    collectionHostWindow_ = CreateCollectionHostWindow(window_, RECT{0, 0, 1, 1});
  }
  if (!collectionHostWindow_ || !IsWindow(collectionHostWindow_)) {
    Fail(nowMs, L"collection-host-window-create-failed");
    return;
  }
  SetStatus(L"TwiVideo収集を開始");
  RecordTwivideo(userDataFolder_, L"background collection started");
  log_.Info(L"Twivideo background collection started");
  Begin(nowMs);
}

void TwivideoCollector::Stop() {
  if (alive_) alive_->store(false, std::memory_order_release);
  started_ = creating_ = running_ = false;
  ++generation_;
  timeoutAt_ = 0;
  completed_ = true;
  collectedUrls_.clear();
  collectedApiUrls_.clear();
  if (redirectResolution_) redirectResolution_->cancelled.store(true, std::memory_order_release);
  redirectResolution_.reset();
  resolving_ = false;
  CloseController();
  environment_.Reset();
  if (collectionHostWindow_ && IsWindow(collectionHostWindow_)) {
    DestroyWindow(collectionHostWindow_);
  }
  collectionHostWindow_ = nullptr;
  SetStatus(L"");
}

void TwivideoCollector::Tick(int64_t nowMs) {
  if (hideStatusAt_ > 0 && nowMs >= hideStatusAt_) {
    hideStatusAt_ = 0;
    SetStatus(L"");
  }
  if (!started_ || completed_) return;
  if (resolving_ && redirectResolution_) {
    const size_t attempted = redirectResolution_->attempted.load(std::memory_order_relaxed);
    const size_t resolved = redirectResolution_->resolved.load(std::memory_order_relaxed);
    const size_t failed = redirectResolution_->failed.load(std::memory_order_relaxed);
    SetStatus(L"動画URLを確認中 " + std::to_wstring(attempted) + L"/" +
        std::to_wstring(redirectResolution_->total) + L"\n成功 " +
        std::to_wstring(resolved) + L" / 失敗 " + std::to_wstring(failed));
    if (redirectResolution_->done.load(std::memory_order_acquire)) {
      FinishApiRedirectResolution();
      return;
    }
  }
  if ((creating_ || running_ || resolving_) && timeoutAt_ > 0 && nowMs >= timeoutAt_) {
    Fail(nowMs, L"collection-timeout");
  }
}

void TwivideoCollector::SetBounds(const RECT& bounds) {
  bounds_ = bounds;
}

void TwivideoCollector::Begin(int64_t nowMs) {
  if (!started_ || creating_ || running_) return;
  creating_ = true;
  timeoutAt_ = nowMs + kTimeoutMs;
  const uint64_t generation = ++generation_;
  const auto alive = alive_;
  log_.Info(L"Twivideo collection started on native mobile WebView2");
  RecordTwivideo(userDataFolder_, L"collection started; opening mobile WebView2 profile");
  SharedWebViewEnvironment::Instance().Acquire(
      userDataFolder_,
      [this, alive, generation](HRESULT result,
                                ICoreWebView2Environment* environment) {
        if (!Alive(alive) || !started_ || generation != generation_) return;
        if (FAILED(result) || !environment) {
          Fail(UnixMillis(), L"environment-create-failed");
          return;
        }
        environment_ = environment;
        CreateController(generation);
      });
}

void TwivideoCollector::CreateController(uint64_t generation) {
  if (!started_ || generation != generation_ || !environment_ ||
      !collectionHostWindow_ || !IsWindow(collectionHostWindow_)) return;
  ComPtr<ICoreWebView2Environment10> environment10;
  HRESULT result = environment_.As(&environment10);
  if (FAILED(result) || !environment10) {
    Fail(UnixMillis(), L"profile-controller-unavailable");
    return;
  }
  ComPtr<ICoreWebView2ControllerOptions> options;
  result = environment10->CreateCoreWebView2ControllerOptions(&options);
  if (FAILED(result) || !options) {
    Fail(UnixMillis(), L"profile-options-failed");
    return;
  }
  result = options->put_ProfileName(L"twivideo-mobile-v1");
  if (FAILED(result)) {
    Fail(UnixMillis(), L"profile-name-failed");
    return;
  }
  const auto alive = alive_;
  result = environment10->CreateCoreWebView2ControllerWithOptions(
      collectionHostWindow_, options.Get(),
      Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
          [this, alive, generation](HRESULT status,
                                    ICoreWebView2Controller* controller) -> HRESULT {
            if (!Alive(alive) || !started_ || generation != generation_) {
              if (controller) controller->Close();
              return S_OK;
            }
            creating_ = false;
            if (FAILED(status) || !controller) {
              Fail(UnixMillis(), L"controller-create-failed");
              return S_OK;
            }
            controller_ = controller;
            ConfigureAndNavigate(generation);
            return S_OK;
          }).Get());
  if (FAILED(result)) Fail(UnixMillis(), L"controller-create-start-failed");
}

void TwivideoCollector::ConfigureAndNavigate(uint64_t generation) {
  if (!started_ || generation != generation_ || !controller_) return;
  // Keep the collection WebView hidden and isolated from the dashboard.
  const RECT localBounds{0, 0, 1, 1};
  controller_->put_Bounds(localBounds);
  controller_->put_IsVisible(FALSE);
  if (FAILED(controller_->get_CoreWebView2(&webview_)) || !webview_) {
    Fail(UnixMillis(), L"webview-unavailable");
    return;
  }
  const HRESULT popupHandlerResult = webview_->add_NewWindowRequested(
      Callback<ICoreWebView2NewWindowRequestedEventHandler>(
          [](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args) -> HRESULT {
            if (args) args->put_Handled(TRUE);
            return S_OK;
          }).Get(), &newWindowToken_);
  RecordTwivideo(userDataFolder_, SUCCEEDED(popupHandlerResult)
      ? L"new-window popups blocked"
      : L"new-window popup handler registration failed hr=" +
          std::to_wstring(static_cast<unsigned long>(popupHandlerResult)));
  ComPtr<ICoreWebView2Settings> settings;
  if (SUCCEEDED(webview_->get_Settings(&settings)) && settings) {
    const HRESULT scriptResult = settings->put_IsScriptEnabled(TRUE);
    RecordTwivideo(userDataFolder_, SUCCEEDED(scriptResult)
        ? L"JavaScript explicitly enabled"
        : L"JavaScript enable failed hr=" + std::to_wstring(static_cast<unsigned long>(scriptResult)));
    ComPtr<ICoreWebView2Settings2> settings2;
    if (SUCCEEDED(settings.As(&settings2)) && settings2) {
      const HRESULT uaResult = settings2->put_UserAgent(kMobileUserAgent);
      if (FAILED(uaResult)) log_.Warn(L"Twivideo mobile User-Agent could not be applied");
    }
  } else {
    RecordTwivideo(userDataFolder_, L"WebView2 settings unavailable; JavaScript state could not be confirmed");
  }

  // Block every image request (including dynamically inserted GIFs and CSS
  // backgrounds), plus known ad-network resources of any type such as scripts,
  // stylesheets, frames, and animated creatives. Site/API/video traffic remains
  // available unless it matches an advertising endpoint.
  const HRESULT resourceFilterResult = webview_->AddWebResourceRequestedFilter(
      L"*", COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
  if (SUCCEEDED(resourceFilterResult)) {
    const HRESULT resourceHandlerResult = webview_->add_WebResourceRequested(
        Callback<ICoreWebView2WebResourceRequestedEventHandler>(
            [this, alive = alive_, generation](ICoreWebView2*,
                ICoreWebView2WebResourceRequestedEventArgs* args) -> HRESULT {
              if (!Alive(alive) || !started_ || generation != generation_ || !args) return S_OK;
              COREWEBVIEW2_WEB_RESOURCE_CONTEXT context{};
              if (FAILED(args->get_ResourceContext(&context))) return S_OK;
              ComPtr<ICoreWebView2WebResourceRequest> request;
              if (FAILED(args->get_Request(&request)) || !request) return S_OK;
              LPWSTR rawUri = nullptr;
              if (FAILED(request->get_Uri(&rawUri)) || !rawUri) return S_OK;
              const std::wstring uri(rawUri);
              CoTaskMemFree(rawUri);
              const bool block = context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE ||
                                 IsAdvertisingResourceUrl(uri);
              if (!block) return S_OK;
              ComPtr<ICoreWebView2WebResourceResponse> response;
              const HRESULT createResult = environment_->CreateWebResourceResponse(
                  nullptr, 204, L"No Content", L"Cache-Control: no-store\r\n",
                  &response);
              if (FAILED(createResult) || !response) return createResult;
              return args->put_Response(response.Get());
            }).Get(), &imageRequestToken_);
    RecordTwivideo(userDataFolder_, SUCCEEDED(resourceHandlerResult)
        ? L"all image requests and known ad-network resources blocked"
        : L"resource blocking handler registration failed hr=" +
            std::to_wstring(static_cast<unsigned long>(resourceHandlerResult)));
  } else {
    RecordTwivideo(userDataFolder_, L"resource blocking filter registration failed hr=" +
        std::to_wstring(static_cast<unsigned long>(resourceFilterResult)));
  }
  const auto alive = alive_;
  const HRESULT registered = webview_->add_NavigationCompleted(
      Callback<ICoreWebView2NavigationCompletedEventHandler>(
          [this, alive, generation](ICoreWebView2*,
                                    ICoreWebView2NavigationCompletedEventArgs* args)
              -> HRESULT {
            if (!Alive(alive) || !started_ || generation != generation_ || !args) return S_OK;
            BOOL success = FALSE;
            if (FAILED(args->get_IsSuccess(&success)) || !success) {
              Fail(UnixMillis(), pageIndex_ == 0 ? L"trending-navigation-failed" :
                  pageIndex_ == 1 ? L"ranking-navigation-failed" : L"like-navigation-failed");
              return S_OK;
            }
            RecordTwivideo(userDataFolder_, pageIndex_ == 0 ? L"trending page navigation completed" :
                pageIndex_ == 1 ? L"ranking page navigation completed" : L"like page navigation completed");
            RunCollectionScript(generation);
            return S_OK;
          }).Get(), &navigationToken_);
  if (FAILED(registered)) {
    Fail(UnixMillis(), L"navigation-handler-failed");
    return;
  }
  const HRESULT messageRegistered = webview_->add_WebMessageReceived(
      Callback<ICoreWebView2WebMessageReceivedEventHandler>(
          [this, alive, generation](ICoreWebView2*,
              ICoreWebView2WebMessageReceivedEventArgs* args) -> HRESULT {
            if (!Alive(alive) || !started_ || generation != generation_ || !args) return S_OK;
            LPWSTR message = nullptr;
            if (FAILED(args->TryGetWebMessageAsString(&message)) || !message) return S_OK;
            const std::wstring payload(message);
            CoTaskMemFree(message);
            if (payload.find(L"\"type\":\"progress\"") != std::wstring::npos) {
              try {
                const auto progress = winrt::Windows::Data::Json::JsonValue::Parse(payload).GetObject();
                const std::wstring stage = progress.GetNamedString(L"stage", L"").c_str();
                const std::wstring detail = progress.GetNamedString(L"detail", L"").c_str();
                SetStatus(stage + (detail.empty() ? L"" : L"\n" + detail));
              } catch (...) {}
              return S_OK;
            }
            Finish(generation, S_OK, payload.c_str());
            return S_OK;
          }).Get(), &messageToken_);
  if (FAILED(messageRegistered)) {
    Fail(UnixMillis(), L"web-message-handler-failed");
    return;
  }
  // Keep the site layout in a fixed portrait-phone viewport regardless of
  // the native app window or the collector host's physical aspect ratio.
  constexpr int kMobileViewportWidth = 480;
  constexpr int kMobileViewportHeight = 1040;
  const std::wstring deviceMetrics =
      L"{\"width\":" + std::to_wstring(kMobileViewportWidth) +
      L",\"height\":" + std::to_wstring(kMobileViewportHeight) +
      L",\"deviceScaleFactor\":3,\"mobile\":true}";
  const HRESULT emulation = webview_->CallDevToolsProtocolMethod(
      L"Emulation.setDeviceMetricsOverride",
      deviceMetrics.c_str(),
      Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
          [this, alive, generation](HRESULT status, LPCWSTR) -> HRESULT {
            if (!Alive(alive) || !started_ || generation != generation_) return S_OK;
            if (FAILED(status)) {
              log_.Warn(L"Twivideo device-metrics emulation unavailable; using controller viewport");
            }
            const HRESULT navigate = webview_->Navigate(kCollectionUrls[pageIndex_]);
            if (FAILED(navigate)) Fail(UnixMillis(), L"trending-navigation-start-failed");
            return S_OK;
          }).Get());
  if (FAILED(emulation)) {
    log_.Warn(L"Twivideo device-metrics command could not start; using controller viewport");
    const HRESULT navigate = webview_->Navigate(kCollectionUrls[pageIndex_]);
    if (FAILED(navigate)) Fail(UnixMillis(), L"trending-navigation-start-failed");
  }
}

void TwivideoCollector::RunCollectionScript(uint64_t generation) {
  if (!started_ || generation != generation_ || !webview_ || running_) return;
  running_ = true;
  RecordTwivideo(userDataFolder_, L"running DOM/API/video URL collection script");
  static const std::wstring script = [] {
    std::wstring value;
    value.reserve(9177);
    value += LR"JS(
(async () => {
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  function reportProgress(stage, detail = '') {
    try {
      chrome.webview.postMessage(JSON.stringify({
        type:'progress',
        stage:String(stage || ''),
        detail:String(detail || '')
      }));
    } catch (_) {}
  }
  const clean = value => String(value || '').replace(/\s+/g, ' ').trim();
  const unique = values => [...new Set(values.filter(Boolean))];
  function decodeEscapedText(value) {
    return String(value || '').replace(/\\u002F/gi, '/').replace(/\\\//g, '/')
      .replace(/&amp;/gi, '&').replace(/\\u0026/gi, '&').replace(/%2F/gi, '/')
      .replace(/%3A/gi, ':').replace(/%3F/gi, '?').replace(/%26/gi, '&').replace(/%3D/gi, '=');
  }
  function stripNoise(rawUrl, baseUrl) {
    if (!rawUrl) return null;
    const value = decodeEscapedText(rawUrl).replace(/[)\]}>,.;'"]+$/g, '').trim();
    try { const url = new URL(value, baseUrl || location.href); url.hash = ''; return url.toString(); }
    catch (_) { return null; }
  }
  function looksLikeVideoUrl(value) {
    if (!value) return false;
    const url = String(value), lower = url.toLowerCase();
    if (lower.startsWith('blob:') || lower.startsWith('data:')) return false;
    if (lower.includes('profile_images') || lower.includes('pbs.twimg.com')) return false;
    return /(?:video\.twimg\.com|\/ext_tw_video\/|\/amplify_video\/|\/tweet_video\/|\.mp4(?:[?#]|$)|\.m3u8(?:[?#]|$)|\.webm(?:[?#]|$)|\.mov(?:[?#]|$))/i.test(url);
  }
  function normalizeApiLink(raw) {
    try {
      const url = new URL(raw, location.href);
      if (!/(^|\.)twivideo\.net$/i.test(url.hostname) || url.pathname !== '/api/video.php') return null;
      const id = url.searchParams.get('id');
      return id ? url.origin + '/api/video.php?id=' + encodeURIComponent(id) : null;
    } catch (_) { return null; }
  }
  function getApiLinksFromText(value) {
    const source = decodeEscapedText(value), links = [];
    const pattern = /(?:https?:\/\/(?:www\.)?twivideo\.net)?\/api\/video\.php\?id=[A-Za-z0-9_-]+/gi;
    for (const match of source.matchAll(pattern)) { const link = normalizeApiLink(match[0]); if (link) links.push(link); }
    return links;
  }
  function getTwiVideoApiLinks(limit) {
    const links = [];
    for (const anchor of document.querySelectorAll('a[href]')) links.push(normalizeApiLink(anchor.getAttribute('href')));
    for (const element of document.querySelectorAll('[data-url], [data-src], [data-href], [onclick]')) {
      for (const attr of ['data-url', 'data-src', 'data-href', 'onclick']) links.push(...getApiLinksFromText(element.getAttribute(attr) || ''));
    }
    for (const scriptElement of document.scripts || []) links.push(...getApiLinksFromText(scriptElement.textContent || ''));
    links.push(...getApiLinksFromText(document.documentElement?.innerHTML || ''));
    try { for (const entry of performance.getEntriesByType('resource')) links.push(normalizeApiLink(entry.name)); } catch (_) {}
    return unique(links).slice(0, limit);
  }
  function extractUrlsFromText(value, baseUrl) {
    const source = decodeEscapedText(value), urls = [];
    const patterns = [/https?:\/\/[^"'\\\s<>]+/g, /https?:\\\/\\\/[^"'\\\s<>]+/g, /\/\/video\.twimg\.com\/[^"'\\\s<>]+/g];
    for (const pattern of patterns) for (const match of source.matchAll(pattern)) {
      const raw = match[0].startsWith('//') ? 'https:' + match[0] : match[0];
      const url = stripNoise(raw, baseUrl); if (looksLikeVideoUrl(url)) urls.push(url);
    }
    return unique(urls.map(url => stripNoise(url, baseUrl)));
  }
  function extractUrlsFromDocument(doc, baseUrl) {
    const urls = [];
    const attrTargets = [['video','src'],['video','currentSrc'],['source','src'],['a','href'],['iframe','src'],['embed','src'],['object','data'],
      ['meta[property="og:video"]','content'],['meta[property="og:video:url"]','content'],['meta[property="og:video:secure_url"]','content'],
      ['meta[name="twitter:player"]','content'],['meta[name="twitter:player:stream"]','content']];

)JS";
    value += LR"JS(
    for (const [selector, attr] of attrTargets) for (const element of doc.querySelectorAll(selector)) {
      const raw = attr === 'currentSrc' ? element.currentSrc : element.getAttribute(attr);
      const url = stripNoise(raw, baseUrl); if (looksLikeVideoUrl(url)) urls.push(url);
    }
    const dataAttrs = ['data-src','data-url','data-video','data-mp4','data-hls','data-playlist','data-original'];
    for (const element of doc.querySelectorAll(dataAttrs.map(attr => '[' + attr + ']').join(','))) for (const attr of dataAttrs) {
      const url = stripNoise(element.getAttribute(attr), baseUrl); if (looksLikeVideoUrl(url)) urls.push(url);
    }
    for (const scriptElement of doc.scripts || []) {
      urls.push(...extractUrlsFromText(scriptElement.textContent, baseUrl));
      const scriptSrc = stripNoise(scriptElement.getAttribute('src'), baseUrl); if (looksLikeVideoUrl(scriptSrc)) urls.push(scriptSrc);
    }
    urls.push(...extractUrlsFromText(doc.documentElement?.innerHTML || '', baseUrl));
    return unique(urls.map(url => stripNoise(url, baseUrl)));
  }
  function findLoadMoreControl() {
    const labels = ['もっと見る', '続きを読み込む', 'もっと読み込む'];
    const candidates = Array.from(document.querySelectorAll(
      'button,a,[role="button"],input[type="button"],input[type="submit"],[onclick],[tabindex]'
    ));
    const matches = [];
    for (const element of candidates) {
      const style = getComputedStyle(element), rect = element.getBoundingClientRect();
      const text = clean([element.innerText, element.textContent, element.value,
        element.getAttribute('aria-label')].filter(Boolean).join(' '));
      if (!text || !labels.some(label => text === label || text.includes(label))) continue;
      if (rect.width <= 0 || rect.height <= 0 || style.display === 'none' ||
          style.visibility === 'hidden' || Number(style.opacity) === 0 ||
          element.disabled || element.getAttribute('aria-disabled') === 'true') continue;
      const target = element.closest('button,a,[role=\"button\"],[onclick]') || element;
      matches.push({element: target, area: rect.width * rect.height, textLength: text.length});
    }
    matches.sort((a, b) => a.area - b.area || a.textLength - b.textLength);
    return matches[0]?.element || null;
  }
  function getScrollableTargets() {
    const root = document.scrollingElement || document.documentElement;
    const targets = root ? [root] : [];
    for (const element of document.querySelectorAll('body *')) {
      if (!element || element.clientHeight <= 0 ||
          element.scrollHeight <= element.clientHeight + 40) continue;
      const overflowY = getComputedStyle(element).overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') {
        targets.push(element);
      }
    }
    return unique(targets);
  }
  async function scrollPageToBottom() {
    let steps = 0, stableSteps = 0, movedSteps = 0;
    let previousHeight = -1;
    for (; steps < 60 && stableSteps < 4; steps += 1) {
      const targets = getScrollableTargets();
      let moved = false;
      for (const element of targets) {
        const maxTop = Math.max(0, element.scrollHeight - element.clientHeight);
        if (maxTop - element.scrollTop <= 24) continue;
        const delta = Math.max(320, Math.floor(element.clientHeight * 0.8));
        const nextTop = Math.min(maxTop, element.scrollTop + delta);
        if (element === (document.scrollingElement || document.documentElement)) {
          window.scrollTo({top: nextTop, behavior: 'instant'});
        } else {
          element.scrollTop = nextTop;
        }
        element.dispatchEvent(new Event('scroll', {bubbles: true}));
        moved = true;
        movedSteps += 1;
      }
      const root = document.scrollingElement || document.documentElement;
      const currentHeight = Math.max(root?.scrollHeight || 0, document.body?.scrollHeight || 0);
      if (currentHeight !== previousHeight) {
        previousHeight = currentHeight;
        stableSteps = 0;
      } else if (moved) {
        stableSteps = 0;
      } else {
        stableSteps += 1;
      }
      await sleep(250);
    }
    const root = document.scrollingElement || document.documentElement;
    return {steps, movedSteps, scrollableCount: getScrollableTargets().length,
      scrollTop: root?.scrollTop || 0, scrollHeight: Math.max(root?.scrollHeight || 0, document.body?.scrollHeight || 0)};
  }
  let domMutationCount = 0;
  const mutationObserver = typeof MutationObserver === 'function' && document.documentElement
    ? new MutationObserver(records => { domMutationCount += records.length; }) : null;
  if (mutationObserver) mutationObserver.observe(document.documentElement,
    {childList:true,subtree:true,attributes:true});
  function getVisibleButtonLabels() {
    return Array.from(document.querySelectorAll('button,a,[role="button"],input[type="button"],input[type="submit"]'))
      .filter(element => {
        const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
        return rect.width > 0 && rect.height > 0 && style.display !== 'none' &&
          style.visibility !== 'hidden' && !element.disabled;
      }).map(element => clean([element.innerText,element.textContent,element.value,
        element.getAttribute('aria-label'),element.getAttribute('title')].filter(Boolean).join(' ')))
      .filter(Boolean).slice(0,20);
  }
  function pageProgressMetrics() {
    const root = document.scrollingElement || document.documentElement;
    return {
      height: Math.max(root?.scrollHeight || 0, document.body?.scrollHeight || 0),
      apiLinks: getTwiVideoApiLinks(50).length,
      cards: document.querySelectorAll('a[href*="/api/video.php?id="]').length,
      textLength: document.body?.innerText?.length || 0,
      mutationCount: domMutationCount
    };
  }
  function hasPageProgress(before, after) {
    return after.height > before.height || after.apiLinks > before.apiLinks ||
      after.cards > before.cards || after.textLength > before.textLength ||
      after.mutationCount > before.mutationCount;
  }
  async function waitForPageProgress(before) {
    for (let attempt = 0; attempt < 16; attempt += 1) {
      await sleep(500);
      if (hasPageProgress(before, pageProgressMetrics())) return true;
    }
    return false;
  }
)JS";
    value += LR"JS(


  // Block popup windows at script level as a second line of defense.
  try {
    window.open = () => null;
    for (const method of ['alert','confirm','prompt']) window[method] = () => method === 'confirm' ? false : null;
    document.addEventListener('click', event => {
      const link = event.target?.closest?.('a[target="_blank"],a[rel~="external"]');
      if (!link) return;
      const href = String(link.href || '').toLowerCase();
      if (/ad|doubleclick|redirect|popup|sponsor|affiliate/.test(href)) {
        event.preventDefault(); event.stopImmediatePropagation();
      }
    }, true);
  } catch (_) {}
  const popupAdSelector = '[id*="popup-ad" i],[class*="popup-ad" i],[id*="interstitial" i],[class*="interstitial" i],[id*="ad-modal" i],[class*="ad-modal" i],[data-ad-popup]';
  const hidePopupAds = root => {
    if (!root || root.nodeType !== 1) return;
    const candidates = [];
    if (root.matches?.(popupAdSelector)) candidates.push(root);
    candidates.push(...(root.querySelectorAll?.(popupAdSelector) || []));
    for (const element of candidates) element.style.setProperty('display','none','important');
    const overlays = [root, ...(root.querySelectorAll?.('body *') || [])];
    for (const element of overlays) {
      if (!element || element.nodeType !== 1) continue;
      const style = getComputedStyle(element), rect = element.getBoundingClientRect();
      if (style.position !== 'fixed' || rect.width < innerWidth * .75 || rect.height < innerHeight * .65) continue;
      const marker = [element.id, element.className, element.getAttribute('aria-label'), element.getAttribute('title'), element.innerText?.slice(0,240)].join(' ').toLowerCase();
      if (/(広告|advert|sponsor|promotion|pr\b|ad[-_ ]?(popup|modal|overlay|interstitial))/i.test(marker)) element.style.setProperty('display','none','important');
    }
  };
  // Hide common ad slots even when the page inserts them after navigation.
  const adStyle = document.createElement('style');
  adStyle.textContent = 'ins.adsbygoogle,[id^="google_ads"],[id*="ad-container"],[class*="ad-slot"],[class*="ad_container"],[data-ad],[data-adunit],[aria-label*="広告"],[title*="広告"]{display:none!important;visibility:hidden!important;pointer-events:none!important;animation:none!important}';
  (document.head || document.documentElement).appendChild(adStyle);
  const hideDynamicAdSlots = root => {
    if (!root || root.nodeType !== 1) return;
    const selector = 'ins.adsbygoogle,[id^="google_ads"],[id*="ad-container"],[class*="ad-slot"],[class*="ad_container"],[data-ad],[data-adunit],[aria-label*="広告"],[title*="広告"]';
    if (root.matches?.(selector)) root.style.setProperty('display','none','important');
    for (const element of root.querySelectorAll?.(selector) || []) element.style.setProperty('display','none','important');
  };
  hideDynamicAdSlots(document.documentElement);
  hidePopupAds(document.documentElement);
  const adMutationObserver = new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) { hideDynamicAdSlots(node); hidePopupAds(node); }
  });
  adMutationObserver.observe(document.documentElement,{childList:true,subtree:true});
  const viewport = document.querySelector('meta[name="viewport"]') || document.createElement('meta');
  viewport.name='viewport'; viewport.content='width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover';
  if (!viewport.parentNode) document.head.appendChild(viewport);
  const pageLabel = location.search.includes('ranking') ? 'ランキング' :
    location.search.includes('like') ? 'いいね' : 'トレンド';
  reportProgress(pageLabel + '：ページ読み込み待ち');
  await sleep(1800);
  let clicks=0, apiLinks=getTwiVideoApiLinks(50), loadMoreStop='scroll-only';
  reportProgress(pageLabel + '：一覧を確認中', 'APIリンク ' + apiLinks.length + '件');
  let lastScroll={steps:0,scrollableCount:0,scrollTop:0,scrollHeight:0}, totalScrollSteps=0;
  reportProgress(pageLabel + '：最下部までスクロール中', '広告・ボタン操作なし');
  lastScroll=await scrollPageToBottom(); totalScrollSteps+=lastScroll.steps;
  await sleep(1200);
  lastScroll=await scrollPageToBottom(); totalScrollSteps+=lastScroll.steps;
  apiLinks=unique(apiLinks.concat(getTwiVideoApiLinks(50))).slice(0,50);
  const urls=new Set(), directUrls=extractUrlsFromDocument(document,location.href)
    .concat(extractUrlsFromText(document.documentElement?.innerHTML || '',location.href));
  try { for (const entry of performance.getEntriesByType('resource')) {
    const url=stripNoise(entry.name,location.href); if (looksLikeVideoUrl(url)) directUrls.push(url);
  }} catch (_) {}
  for (const url of unique(directUrls)) urls.add(url);
  reportProgress(pageLabel + '：APIリンクを収集', 'APIリンク ' + apiLinks.length + '件 / 直接検出 ' + urls.size + '件');

  chrome.webview.postMessage(JSON.stringify({ok:true,clicks,loadMoreStop,scrollSteps:totalScrollSteps,scrollableCount:lastScroll.scrollableCount,scrollTop:lastScroll.scrollTop,scrollHeight:lastScroll.scrollHeight,buttonLabels:getVisibleButtonLabels(),apiUrlCount:apiLinks.length,apiUrls:apiLinks.slice(0,50),attempted:0,resolvedPages:0,emptyPages:0,failedPages:0,statuses:[],errors:[],directUrlCount:unique(directUrls).length,urls:[...urls].slice(0,80)}));
})()
)JS";
    return value;
  }();
  const auto alive = alive_;
  const HRESULT result = webview_->ExecuteScript(
      script.c_str(),
      Callback<ICoreWebView2ExecuteScriptCompletedHandler>(
          [this, alive, generation](HRESULT status, LPCWSTR) -> HRESULT {
            if (!Alive(alive) || !started_ || generation != generation_) return S_OK;
            if (FAILED(status)) Fail(UnixMillis(), L"collection-script-start-failed");
            return S_OK;
          }).Get());
  if (FAILED(result)) {
    RecordTwivideo(userDataFolder_, L"ExecuteScript request failed hr=" +
        std::to_wstring(static_cast<unsigned long>(result)));
    Fail(UnixMillis(), L"collection-script-start-failed");
  } else {
    RecordTwivideo(userDataFolder_, L"ExecuteScript request accepted; JavaScript collection started");
  }
}

void TwivideoCollector::Finish(uint64_t generation, HRESULT result, LPCWSTR json) {
  if (!started_ || completed_ || generation != generation_) return;
  running_ = false;
  if (FAILED(result) || !json) { Fail(UnixMillis(), L"collection-script-failed"); return; }
  try {
    const auto value = winrt::Windows::Data::Json::JsonValue::Parse(json);
    const auto object = value.GetObject();
    if (!object.GetNamedBoolean(L"ok", false)) { Fail(UnixMillis(), L"collection-result-invalid"); return; }
    const auto array = object.GetNamedArray(L"urls");
    for (const auto& item : array) {
      if (item.ValueType() != winrt::Windows::Data::Json::JsonValueType::String) continue;
      const std::wstring url = item.GetString().c_str();
      if (collectedUrls_.size() < 240 &&
          (url.starts_with(L"https://video.twimg.com/") || url.starts_with(L"https://pbs.twimg.com/"))) collectedUrls_.insert(url);
    }
    if (object.HasKey(L"apiUrls") && object.GetNamedValue(L"apiUrls").ValueType() == winrt::Windows::Data::Json::JsonValueType::Array) {
      const auto apiUrls = object.GetNamedArray(L"apiUrls");
      for (uint32_t i = 0; i < apiUrls.Size(); ++i) {
        if (apiUrls.GetAt(i).ValueType() != winrt::Windows::Data::Json::JsonValueType::String) continue;
        const std::wstring apiUrl = apiUrls.GetAt(i).GetString().c_str();
        if (collectedApiUrls_.size() < 240 &&
            (apiUrl.starts_with(L"https://twivideo.net/api/video.php?id=") ||
             apiUrl.starts_with(L"https://www.twivideo.net/api/video.php?id="))) collectedApiUrls_.insert(apiUrl);
      }
    }
    const std::wstring pageName = pageIndex_ == 0 ? L"trending" :
        pageIndex_ == 1 ? L"ranking" : L"like";
    const int clicks = static_cast<int>(object.GetNamedNumber(L"clicks", 0));
    std::wstring loadMoreStop = L"unknown";
    if (object.HasKey(L"loadMoreStop") && object.GetNamedValue(L"loadMoreStop").ValueType() == winrt::Windows::Data::Json::JsonValueType::String)
      loadMoreStop = object.GetNamedString(L"loadMoreStop").c_str();
    const int scrollSteps = static_cast<int>(object.GetNamedNumber(L"scrollSteps", 0));
    const int scrollableCount = static_cast<int>(object.GetNamedNumber(L"scrollableCount", 0));
    const int scrollTop = static_cast<int>(object.GetNamedNumber(L"scrollTop", 0));
    const int scrollHeight = static_cast<int>(object.GetNamedNumber(L"scrollHeight", 0));
    const int apiCount = static_cast<int>(object.GetNamedNumber(L"apiUrlCount", 0));
    const int attempted = static_cast<int>(object.GetNamedNumber(L"attempted", 0));
    const int resolvedPages = static_cast<int>(object.GetNamedNumber(L"resolvedPages", 0));
    const int emptyPages = static_cast<int>(object.GetNamedNumber(L"emptyPages", 0));
    const int failedPages = static_cast<int>(object.GetNamedNumber(L"failedPages", 0));
    const int directCount = static_cast<int>(object.GetNamedNumber(L"directUrlCount", 0));
    RecordTwivideo(userDataFolder_, L"page processed page=" + pageName +
      L" clicks=" + std::to_wstring(clicks) + L" load_more_stop=" + loadMoreStop +
      L" scroll_steps=" + std::to_wstring(scrollSteps) + L" scrollable=" + std::to_wstring(scrollableCount) +
      L" scroll_top=" + std::to_wstring(scrollTop) + L" scroll_height=" + std::to_wstring(scrollHeight) +
      L" api_links=" + std::to_wstring(apiCount) +
      L" attempted=" + std::to_wstring(attempted) + L" resolved_pages=" + std::to_wstring(resolvedPages) +
      L" empty_pages=" + std::to_wstring(emptyPages) + L" failed_pages=" + std::to_wstring(failedPages) +
      L" direct_urls=" + std::to_wstring(directCount) + L" page_video_urls=" + std::to_wstring(array.Size()) +
      L" accumulated_video_urls=" + std::to_wstring(collectedUrls_.size()) + L" accumulated_api_urls=" + std::to_wstring(collectedApiUrls_.size()));
    if (object.HasKey(L"buttonLabels") && object.GetNamedValue(L"buttonLabels").ValueType() == winrt::Windows::Data::Json::JsonValueType::Array) {
      const auto labels = object.GetNamedArray(L"buttonLabels");
      std::wstring summary = pageName + L" visible button labels:";
      for (uint32_t i = 0; i < labels.Size(); ++i) {
        if (labels.GetAt(i).ValueType() == winrt::Windows::Data::Json::JsonValueType::String) {
          summary += L" [" + std::wstring(labels.GetAt(i).GetString().c_str()) + L"]";
        }
      }
      RecordTwivideo(userDataFolder_, summary);
    }
    if (object.HasKey(L"errors") && object.GetNamedValue(L"errors").ValueType() == winrt::Windows::Data::Json::JsonValueType::Array) {
      const auto errors = object.GetNamedArray(L"errors");
      for (uint32_t i = 0; i < errors.Size(); ++i) if (errors.GetAt(i).ValueType() == winrt::Windows::Data::Json::JsonValueType::String)
        RecordTwivideo(userDataFolder_, pageName + L" API error: " + std::wstring(errors.GetAt(i).GetString().c_str()));
    }
    if (object.HasKey(L"statuses") && object.GetNamedValue(L"statuses").ValueType() == winrt::Windows::Data::Json::JsonValueType::Array) {
      const auto statuses = object.GetNamedArray(L"statuses"); std::wstring summary = pageName + L" API HTTP statuses:";
      for (uint32_t i = 0; i < statuses.Size(); ++i) if (statuses.GetAt(i).ValueType() == winrt::Windows::Data::Json::JsonValueType::Number)
        summary += L" " + std::to_wstring(static_cast<int>(statuses.GetAt(i).GetNumber()));
      RecordTwivideo(userDataFolder_, summary);
    }
    SetStatus((pageIndex_ == 0 ? L"トレンド" : pageIndex_ == 1 ? L"ランキング" : L"いいね") +
        std::wstring(L"の収集完了\nAPI ") + std::to_wstring(apiCount) +
        L"件 / 動画URL " + std::to_wstring(array.Size()) + L"件");
    if (pageIndex_ + 1 < kCollectionUrls.size()) {
      ++pageIndex_; RecordTwivideo(userDataFolder_, L"switching background WebView to next collection page");
      const HRESULT nav = webview_->Navigate(kCollectionUrls[pageIndex_]);
      if (FAILED(nav)) Fail(UnixMillis(), pageIndex_ == 1 ? L"ranking-navigation-start-failed" : L"like-navigation-start-failed");
      return;
    }
    if (collectedUrls_.empty() && collectedApiUrls_.empty()) {
      Fail(UnixMillis(), L"no-video-or-api-urls-from-all-pages");
      return;
    }
    if (!collectedApiUrls_.empty()) {
      StartApiRedirectResolution(UnixMillis());
      return;
    }
    ImportCollectedUrls();
  } catch (...) { Fail(UnixMillis(), L"collection-result-parse-failed"); }
}

void TwivideoCollector::StartApiRedirectResolution(int64_t nowMs) {
  if (!started_ || completed_ || resolving_) return;
  // All pages are collected and redirect resolution is native HTTP, so the
  // hidden collection WebView (renderer process, page timers, network) can
  // be released now instead of staying resident until the next restart.
  CloseController();
  environment_.Reset();
  auto state = std::make_shared<TwivideoRedirectResolutionState>();
  redirectResolution_ = state;
  resolving_ = true;
  timeoutAt_ = nowMs + kTimeoutMs;
  resolvedUrlCache_ = LoadResolvedUrlCache(userDataFolder_, nowMs);
  std::vector<std::wstring> apiUrls;
  std::vector<std::wstring> cachedUrls;
  for (const auto& apiUrl : collectedApiUrls_) {
    const auto cached = resolvedUrlCache_.find(apiUrl);
    if (cached != resolvedUrlCache_.end()) cachedUrls.push_back(cached->second);
    else apiUrls.push_back(apiUrl);
  }
  state->total = collectedApiUrls_.size();
  state->resolved.store(cachedUrls.size(), std::memory_order_relaxed);
  {
    std::lock_guard lock(state->mutex);
    state->urls = cachedUrls;
  }
  if (apiUrls.empty()) {
    state->done.store(true, std::memory_order_release);
    RecordTwivideo(userDataFolder_,
        L"all API URLs served from resolved-url cache; no redirect GETs");
    return;
  }
  SetStatus(L"3ページの収集完了\nAPI URL " + std::to_wstring(apiUrls.size()) +
      L"件を動画URLへ変換中");
  RecordTwivideo(userDataFolder_, L"all three pages collected; starting native GET redirect resolution for " +
      std::to_wstring(apiUrls.size()) + L" API URLs");
  try {
    std::thread([state, apiUrls] {
      std::atomic<size_t> next{0};
      std::mutex resultsMutex;
      std::vector<std::wstring> resolvedUrls;
      std::vector<std::pair<std::wstring, std::wstring>> resolvedPairs;
      const auto resolveNext = [&] {
        for (;;) {
          if (state->cancelled.load(std::memory_order_acquire)) return;
          const size_t index = next.fetch_add(1, std::memory_order_relaxed);
          if (index >= apiUrls.size()) return;
          state->attempted.fetch_add(1, std::memory_order_relaxed);
          std::wstring finalUrl;
          if (ResolveTwivideoApiRedirect(apiUrls[index], &finalUrl)) {
            {
              std::lock_guard lock(resultsMutex);
              resolvedPairs.emplace_back(apiUrls[index], finalUrl);
              resolvedUrls.push_back(std::move(finalUrl));
            }
            state->resolved.fetch_add(1, std::memory_order_relaxed);
          } else {
            state->failed.fetch_add(1, std::memory_order_relaxed);
          }
        }
      };
      std::vector<std::thread> workers;
      const size_t workerCount = std::min<size_t>(8, apiUrls.size());
      try {
        for (size_t i = 1; i < workerCount; ++i) workers.emplace_back(resolveNext);
      } catch (...) {
        // The caller thread continues draining the queue if worker creation is constrained.
      }
      resolveNext();
      for (auto& worker : workers) if (worker.joinable()) worker.join();
      {
        std::lock_guard lock(state->mutex);
        state->urls.insert(state->urls.end(),
                           std::make_move_iterator(resolvedUrls.begin()),
                           std::make_move_iterator(resolvedUrls.end()));
        state->resolvedPairs = std::move(resolvedPairs);
        // Progress counters are updated atomically by the workers.
      }
      state->done.store(true, std::memory_order_release);
    }).detach();
  } catch (...) {
    resolving_ = false;
    redirectResolution_.reset();
    Fail(nowMs, L"native-redirect-worker-start-failed");
  }
}

void TwivideoCollector::FinishApiRedirectResolution() {
  if (!resolving_ || !redirectResolution_) return;
  std::vector<std::wstring> resolvedUrls;
  size_t attempted = 0;
  size_t failed = 0;
  {
    std::lock_guard lock(redirectResolution_->mutex);
    resolvedUrls = redirectResolution_->urls;
    attempted = redirectResolution_->attempted;
    failed = redirectResolution_->failed;
    for (const auto& [apiUrl, finalUrl] : redirectResolution_->resolvedPairs) {
      resolvedUrlCache_[apiUrl] = finalUrl;
    }
  }
  SaveResolvedUrlCache(userDataFolder_, resolvedUrlCache_, UnixMillis());
  std::set<std::wstring> finalUrls;
  for (const auto& url : resolvedUrls) {
    if (finalUrls.size() >= kMaxImportedVideoUrls) break;
    finalUrls.insert(url);
  }
  for (const auto& url : collectedUrls_) {
    if (finalUrls.size() >= kMaxImportedVideoUrls) break;
    finalUrls.insert(url);
  }
  collectedUrls_ = std::move(finalUrls);
  RecordTwivideo(userDataFolder_, L"native API GET redirect resolution completed attempted=" +
      std::to_wstring(attempted) + L" resolved=" + std::to_wstring(resolvedUrls.size()) +
      L" failed=" + std::to_wstring(failed));
  SetStatus(L"動画URLの変換完了\n成功 " + std::to_wstring(resolvedUrls.size()) +
      L" / 失敗 " + std::to_wstring(failed));
  log_.Info(L"Twivideo native redirects attempted=" + std::to_wstring(attempted) +
      L" resolved=" + std::to_wstring(resolvedUrls.size()) +
      L" failed=" + std::to_wstring(failed));
  resolving_ = false;
  redirectResolution_.reset();
  ImportCollectedUrls();
}

void TwivideoCollector::ImportCollectedUrls() {
  std::vector<std::wstring> urls;
  urls.reserve(std::min(kMaxImportedVideoUrls, collectedUrls_.size()));
  for (const auto& url : collectedUrls_) {
    if (urls.size() >= kMaxImportedVideoUrls) break;
    urls.push_back(url);
  }
  if (urls.empty()) {
    Fail(UnixMillis(), L"no-video-urls-after-native-redirect-resolution");
    return;
  }
  SetStatus(L"クラウド送信キューへ登録中\n動画URL " + std::to_wstring(urls.size()) + L"件");
  if (!cloud_.ImportTwivideoUrls(urls)) {
    Fail(UnixMillis(), L"cloud-import-queue-failed");
    return;
  }
  RecordTwivideo(userDataFolder_, L"all three pages completed; native redirect resolution finished; final_video_urls=" +
      std::to_wstring(urls.size()) + L"; sending one batch to cloud");
  completed_ = true;
  timeoutAt_ = 0;
  CloseController();
  environment_.Reset();
  SetStatus(L"収集完了\n動画URL " + std::to_wstring(urls.size()) +
      L"件をクラウド送信キューへ登録\n10分後に自動非表示", true);
  RecordTwivideo(userDataFolder_, L"background collection completed; cloud import queued");
  log_.Info(L"Twivideo background collection completed final_video_urls=" +
      std::to_wstring(urls.size()));
}

void TwivideoCollector::Fail(int64_t, std::wstring_view reason) {
  log_.Warn(L"Twivideo background collection failed: " + std::wstring(reason));
  RecordTwivideo(userDataFolder_, L"background collection failed: " + std::wstring(reason));
  SetStatus(L"収集失敗\n" + std::wstring(reason), true);
  creating_ = running_ = resolving_ = false;
  timeoutAt_ = 0;
  completed_ = true;
  if (redirectResolution_) redirectResolution_->cancelled.store(true, std::memory_order_release);
  redirectResolution_.reset();
  ++generation_;
  CloseController();
}

void TwivideoCollector::CloseController() noexcept {
  if (webview_ && navigationToken_.value) webview_->remove_NavigationCompleted(navigationToken_);
  if (webview_ && messageToken_.value) webview_->remove_WebMessageReceived(messageToken_);
  if (webview_ && imageRequestToken_.value) webview_->remove_WebResourceRequested(imageRequestToken_);
  if (webview_ && newWindowToken_.value) webview_->remove_NewWindowRequested(newWindowToken_);
  navigationToken_ = {};
  messageToken_ = {};
  imageRequestToken_ = {};
  newWindowToken_ = {};
  webview_.Reset();
  if (controller_) controller_->Close();
  controller_.Reset();
}

}  // namespace hp
