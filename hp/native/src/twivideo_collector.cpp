#include "twivideo_collector.h"
#include "shared_webview_environment.h"
#include <set>

namespace hp {
namespace {
constexpr wchar_t kTrendingUrl[] = L"https://twivideo.net/?trending";
constexpr wchar_t kMobileUserAgent[] =
    L"Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) "
    L"AppleWebKit/605.1.15 (KHTML, like Gecko) "
    L"Version/26.0 Mobile/15E148 Safari/604.1";
constexpr int64_t kDailyIntervalMs = 24LL * 60 * 60 * 1000;
constexpr int64_t kRetryIntervalMs = 60LL * 60 * 1000;
constexpr int64_t kTimeoutMs = 5LL * 60 * 1000;

bool Alive(const std::shared_ptr<std::atomic<bool>>& value) {
  return value && value->load(std::memory_order_acquire);
}

std::wstring LocalDateKey() {
  SYSTEMTIME now{};
  GetLocalTime(&now);
  wchar_t value[16]{};
  swprintf_s(value, L"%04u-%02u-%02u", now.wYear, now.wMonth, now.wDay);
  return value;
}
}  // namespace

TwivideoCollector::TwivideoCollector(HWND window, fs::path userDataFolder,
                                     CloudClient& cloud, Logger& log)
    : window_(window), userDataFolder_(std::move(userDataFolder)),
      cloud_(cloud), log_(log) {}

TwivideoCollector::~TwivideoCollector() { Stop(); }

void TwivideoCollector::Start(int64_t nowMs) {
  if (started_) return;
  started_ = true;
  alive_ = std::make_shared<std::atomic<bool>>(true);
  nextRunAt_ = AlreadySucceededToday() ? nowMs + kDailyIntervalMs : nowMs + 5'000;
  log_.Info(L"Twivideo native collector scheduled");
}

void TwivideoCollector::Stop() {
  if (alive_) alive_->store(false, std::memory_order_release);
  started_ = creating_ = running_ = false;
  ++generation_;
  timeoutAt_ = nextRunAt_ = 0;
  CloseController();
  environment_.Reset();
}

void TwivideoCollector::Tick(int64_t nowMs) {
  if (!started_) return;
  if ((creating_ || running_) && timeoutAt_ > 0 && nowMs >= timeoutAt_) {
    Fail(nowMs, L"collection-timeout");
    return;
  }
  if (!creating_ && !running_ && nextRunAt_ > 0 && nowMs >= nextRunAt_) {
    if (AlreadySucceededToday()) {
      nextRunAt_ = nowMs + kDailyIntervalMs;
      return;
    }
    Begin(nowMs);
  }
}

void TwivideoCollector::Begin(int64_t nowMs) {
  if (!started_ || creating_ || running_) return;
  creating_ = true;
  timeoutAt_ = nowMs + kTimeoutMs;
  const uint64_t generation = ++generation_;
  const auto alive = alive_;
  log_.Info(L"Twivideo collection started on native mobile WebView2");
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
  if (!started_ || generation != generation_ || !environment_) return;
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
      window_, options.Get(),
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
  // Keep the controller logically visible to avoid WebView2 background
  // throttling. DevTools device metrics below provide the actual 390x844 page viewport.
  RECT bounds{0, 0, 1, 1};
  controller_->put_Bounds(bounds);
  controller_->put_IsVisible(TRUE);
  if (FAILED(controller_->get_CoreWebView2(&webview_)) || !webview_) {
    Fail(UnixMillis(), L"webview-unavailable");
    return;
  }
  ComPtr<ICoreWebView2Settings> settings;
  if (SUCCEEDED(webview_->get_Settings(&settings)) && settings) {
    ComPtr<ICoreWebView2Settings2> settings2;
    if (SUCCEEDED(settings.As(&settings2)) && settings2) {
      const HRESULT uaResult = settings2->put_UserAgent(kMobileUserAgent);
      if (FAILED(uaResult)) log_.Warn(L"Twivideo mobile User-Agent could not be applied");
    }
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
              Fail(UnixMillis(), L"trending-navigation-failed");
              return S_OK;
            }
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
            Finish(generation, S_OK, payload.c_str());
            return S_OK;
          }).Get(), &messageToken_);
  if (FAILED(messageRegistered)) {
    Fail(UnixMillis(), L"web-message-handler-failed");
    return;
  }
  const HRESULT emulation = webview_->CallDevToolsProtocolMethod(
      L"Emulation.setDeviceMetricsOverride",
      L"{\"width\":390,\"height\":844,\"deviceScaleFactor\":3,\"mobile\":true}",
      Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
          [this, alive, generation](HRESULT status, LPCWSTR) -> HRESULT {
            if (!Alive(alive) || !started_ || generation != generation_) return S_OK;
            if (FAILED(status)) {
              log_.Warn(L"Twivideo device-metrics emulation unavailable; using controller viewport");
            }
            const HRESULT navigate = webview_->Navigate(kTrendingUrl);
            if (FAILED(navigate)) Fail(UnixMillis(), L"trending-navigation-start-failed");
            return S_OK;
          }).Get());
  if (FAILED(emulation)) {
    log_.Warn(L"Twivideo device-metrics command could not start; using controller viewport");
    const HRESULT navigate = webview_->Navigate(kTrendingUrl);
    if (FAILED(navigate)) Fail(UnixMillis(), L"trending-navigation-start-failed");
  }
}

void TwivideoCollector::RunCollectionScript(uint64_t generation) {
  if (!started_ || generation != generation_ || !webview_ || running_) return;
  running_ = true;
  static constexpr wchar_t script[] = LR"JS(
(async () => {
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const clean = value => String(value || '').replace(/\s+/g, ' ').trim();
  const isLoadMore = element => {
    const text = clean(element.innerText || element.textContent);
    return /^(もっと見る|続きを読み込む|もっと読み込む)$/.test(text);
  };
  const seen = new Set();
  const collectIds = () => {
    const source = [
      document.documentElement?.innerHTML || '',
      ...Array.from(document.querySelectorAll('a[href]'), link => link.href),
      ...Array.from(performance.getEntriesByType('resource'), entry => entry.name)
    ].join('\\n');
    const patterns = [
      /(?:https?:\/\/twivideo\.net)?\/api\/video\.php\?[^"'<>]*?\bid=([A-Za-z0-9_-]+)/gi,
      /data-(?:id|video-id)=["']([A-Za-z0-9_-]{4,})["']/gi
    ];
    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      for (const match of source.matchAll(pattern)) seen.add(match[1]);
    }
  };
  const viewport = document.querySelector('meta[name="viewport"]') || document.createElement('meta');
  viewport.name = 'viewport';
  viewport.content = 'width=390, initial-scale=1, maximum-scale=1, viewport-fit=cover';
  if (!viewport.parentNode) document.head.appendChild(viewport);
  document.documentElement.style.width = '390px';
  document.body.style.width = '390px';
  await sleep(1800);
  collectIds();
  let clicks = 0;
  for (let index = 0; index < 5; index += 1) {
    window.scrollTo(0, document.documentElement.scrollHeight);
    await sleep(500);
    const button = Array.from(document.querySelectorAll('button,a,[role="button"],input[type="button"]'))
      .find(isLoadMore);
    if (!button) break;
    button.click();
    clicks += 1;
    await sleep(1600);
    collectIds();
  }
  window.scrollTo(0, document.documentElement.scrollHeight);
  await sleep(500);
  collectIds();
  const ids = [...seen].slice(0, 80);
  const urls = new Set();
  const videoPattern = /https?:\/\/(?:video\.twimg\.com|pbs\.twimg\.com)\/[^\s"'<>]+/gi;
  for (const id of ids) {
    try {
      const response = await fetch('/api/video.php?id=' + encodeURIComponent(id), {
        credentials: 'include', cache: 'no-store'
      });
      if (!response.ok) continue;
      const body = await response.text();
      const normalizedBody = body
        .replace(/\\\//g, '/')
        .replace(/\\u0026/g, '&')
        .replace(/&amp;/g, '&');
      for (const match of normalizedBody.matchAll(videoPattern)) {
        const value = match[0];
        if (/^https:\/\/(?:video|pbs)\.twimg\.com\//i.test(value)) urls.add(value);
      }
    } catch (_) {}
  }
  chrome.webview.postMessage(JSON.stringify({ ok: true, clicks, apiUrlCount: ids.length, urls: [...urls] }));
})()
)JS";
  const auto alive = alive_;
  const HRESULT result = webview_->ExecuteScript(
      script,
      Callback<ICoreWebView2ExecuteScriptCompletedHandler>(
          [this, alive, generation](HRESULT status, LPCWSTR) -> HRESULT {
            if (!Alive(alive) || !started_ || generation != generation_) return S_OK;
            if (FAILED(status)) Fail(UnixMillis(), L"collection-script-start-failed");
            return S_OK;
          }).Get());
  if (FAILED(result)) Fail(UnixMillis(), L"collection-script-start-failed");
}

void TwivideoCollector::Finish(uint64_t generation, HRESULT result, LPCWSTR json) {
  if (!started_ || generation != generation_) return;
  running_ = false;
  if (FAILED(result) || !json) {
    Fail(UnixMillis(), L"collection-script-failed");
    return;
  }
  try {
    const auto value = winrt::Windows::Data::Json::JsonValue::Parse(json);
    const auto object = value.GetObject();
    if (!object.GetNamedBoolean(L"ok", false)) {
      Fail(UnixMillis(), L"collection-result-invalid");
      return;
    }
    const auto array = object.GetNamedArray(L"urls");
    std::vector<std::wstring> urls;
    std::set<std::wstring> seen;
    for (const auto& item : array) {
      if (item.ValueType() != winrt::Windows::Data::Json::JsonValueType::String) continue;
      const std::wstring url = item.GetString().c_str();
      if (url.starts_with(L"https://video.twimg.com/") ||
          url.starts_with(L"https://pbs.twimg.com/")) {
        if (seen.insert(url).second) urls.push_back(url);
      }
    }
    const int clicks = static_cast<int>(object.GetNamedNumber(L"clicks", 0));
    const int apiCount = static_cast<int>(object.GetNamedNumber(L"apiUrlCount", 0));
    log_.Info(L"Twivideo page processed clicks=" + std::to_wstring(clicks) +
              L" api_urls=" + std::to_wstring(apiCount) +
              L" video_urls=" + std::to_wstring(urls.size()));
    if (urls.empty() || !cloud_.ImportTwivideoUrls(urls)) {
      Fail(UnixMillis(), L"cloud-import-failed-or-no-video-urls");
      return;
    }
    SaveSuccessToday();
    ScheduleNext(UnixMillis(), true);
    log_.Info(L"Twivideo collection completed urls=" + std::to_wstring(urls.size()));
    ++generation_;
    CloseController();
    environment_.Reset();
  } catch (...) {
    Fail(UnixMillis(), L"collection-result-parse-failed");
  }
}

void TwivideoCollector::Fail(int64_t nowMs, std::wstring_view reason) {
  log_.Warn(L"Twivideo collection failed: " + std::wstring(reason));
  creating_ = running_ = false;
  timeoutAt_ = 0;
  ++generation_;
  CloseController();
  environment_.Reset();
  ScheduleNext(nowMs, false);
}

void TwivideoCollector::ScheduleNext(int64_t nowMs, bool success) {
  timeoutAt_ = 0;
  nextRunAt_ = nowMs + (success ? kDailyIntervalMs : kRetryIntervalMs);
}

bool TwivideoCollector::AlreadySucceededToday() const {
  std::ifstream input(userDataFolder_ / L"twivideo-last-success.txt", std::ios::binary);
  if (!input) return false;
  std::string saved((std::istreambuf_iterator<char>(input)), std::istreambuf_iterator<char>());
  return Utf8ToWide(saved) == LocalDateKey();
}

bool TwivideoCollector::SaveSuccessToday() const {
  return AtomicWriteText(userDataFolder_ / L"twivideo-last-success.txt",
                         WideToUtf8(LocalDateKey()));
}

void TwivideoCollector::CloseController() noexcept {
  if (webview_ && navigationToken_.value) webview_->remove_NavigationCompleted(navigationToken_);
  if (webview_ && messageToken_.value) webview_->remove_WebMessageReceived(messageToken_);
  navigationToken_ = {};
  messageToken_ = {};
  webview_.Reset();
  if (controller_) controller_->Close();
  controller_.Reset();
}

}  // namespace hp
