#include "twivideo_collector.h"
#include "shared_webview_environment.h"
#include "twivideo_diagnostics.h"
#include <set>

namespace hp {
namespace {
constexpr std::array<const wchar_t*, 2> kCollectionUrls{
    L"https://twivideo.net/?trending",
    L"https://twivideo.net/?ranking",
};
constexpr wchar_t kMobileUserAgent[] =
    L"Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) "
    L"AppleWebKit/605.1.15 (KHTML, like Gecko) "
    L"Version/26.0 Mobile/15E148 Safari/604.1";
constexpr int64_t kTimeoutMs = 5LL * 60 * 1000;

bool Alive(const std::shared_ptr<std::atomic<bool>>& value) {
  return value && value->load(std::memory_order_acquire);
}


}  // namespace

namespace {
void RecordTwivideo(const fs::path& folder, std::wstring_view message) noexcept {
  AppendTwivideoDiagnostic(folder / L"twivideo-collector.log", message);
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
  pageIndex_ = 0;
  completed_ = false;
  collectedUrls_.clear();
  log_.Info(L"Twivideo foreground collection started");
  RecordTwivideo(userDataFolder_, L"foreground collection started for trending and ranking");
  Begin(nowMs);
}

void TwivideoCollector::Stop() {
  if (alive_) alive_->store(false, std::memory_order_release);
  started_ = creating_ = running_ = false;
  ++generation_;
  timeoutAt_ = 0;
  completed_ = true;
  collectedUrls_.clear();
  CloseController();
  environment_.Reset();
}

void TwivideoCollector::Tick(int64_t nowMs) {
  if (!started_ || completed_) return;
  if ((creating_ || running_) && timeoutAt_ > 0 && nowMs >= timeoutAt_) {
    Fail(nowMs, L"collection-timeout");
  }
}

void TwivideoCollector::SetBounds(const RECT& bounds) {
  bounds_ = bounds;
  if (bounds_.right <= bounds_.left || bounds_.bottom <= bounds_.top) return;
  if (controller_) controller_->put_Bounds(bounds_);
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
  RECT bounds = bounds_;
  if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) GetClientRect(window_, &bounds);
  if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) bounds = RECT{0, 0, 1, 1};
  bounds_ = bounds;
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
            RecordTwivideo(userDataFolder_, L"trending page navigation completed");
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
            const HRESULT navigate = webview_->Navigate(kCollectionUrls[pageIndex_]);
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
  RecordTwivideo(userDataFolder_, L"running DOM/API/video URL collection script");
  static const std::wstring script = [] {
    std::wstring value;
    value.reserve(9177);
    value += LR"JS(
(async () => {
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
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
  function isLoadMore(element) {
    return /^(もっと見る|続きを読み込む|もっと読み込む)$/.test(clean(element.innerText || element.textContent));
  }
  async function fetchText(url) {
    const response = await fetch(url, {method:'GET',credentials:'include',cache:'no-store',redirect:'follow',
      headers:{accept:'text/html,application/xhtml+xml,application/xml,application/json,*/*;q=0.8','accept-language':'ja-JP,ja;q=0.9,en-US;q=0.8,en;q=0.7'}});
    return {status:response.status,ok:response.ok,finalUrl:response.url || url,locationUrl:response.headers?.get('location') || '',text:response.ok ? await response.text() : ''};
  }
  async function resolveApiLink(apiUrl) {
    const response = await fetchText(apiUrl), urls = [];
    const finalUrl = stripNoise(response.finalUrl,apiUrl), locationUrl = stripNoise(response.locationUrl,apiUrl);
    if (looksLikeVideoUrl(finalUrl)) urls.push(finalUrl);
    if (looksLikeVideoUrl(locationUrl)) urls.push(locationUrl);
    const details = unique([finalUrl,locationUrl]).filter(value => {
      if (!value || looksLikeVideoUrl(value)) return false;
      try { return /(^|\.)twivideo\.net$/i.test(new URL(value).hostname); } catch (_) { return false; }
    });
    if (response.text) {
      const doc = new DOMParser().parseFromString(response.text,'text/html');
      urls.push(...extractUrlsFromDocument(doc,finalUrl || apiUrl),...extractUrlsFromText(response.text,finalUrl || apiUrl));
    }
    for (const detailUrl of details) {
      if (detailUrl === apiUrl) continue;
      try {
        const detail = await fetchText(detailUrl); if (!detail.ok) continue;
        const detailFinal = stripNoise(detail.finalUrl,detailUrl), doc = new DOMParser().parseFromString(detail.text,'text/html');
        urls.push(...extractUrlsFromDocument(doc,detailFinal || detailUrl),...extractUrlsFromText(detail.text,detailFinal || detailUrl));
        if (looksLikeVideoUrl(detailFinal)) urls.push(detailFinal);
      } catch (_) {}
    }
    return {urls:unique(urls.map(value => stripNoise(value,finalUrl || apiUrl))).filter(looksLikeVideoUrl),status:response.status};
  }

  const viewport = document.querySelector('meta[name="viewport"]') || document.createElement('meta');
  viewport.name='viewport'; viewport.content='width=390, initial-scale=1, maximum-scale=1, viewport-fit=cover';
  if (!viewport.parentNode) document.head.appendChild(viewport);
  document.documentElement.style.width='390px'; document.body.style.width='390px';
  await sleep(1800);
  let clicks=0, apiLinks=getTwiVideoApiLinks(80);
  for (let index=0; index<5; index+=1) {
    window.scrollTo(0,document.documentElement.scrollHeight); await sleep(500);
    const button=Array.from(document.querySelectorAll('button,a,[role="button"],input[type="button"]')).find(isLoadMore);

)JS";
    value += LR"JS(
    if (!button) break;
    button.click(); clicks+=1; await sleep(1600);
    apiLinks=unique(apiLinks.concat(getTwiVideoApiLinks(80))).slice(0,80);
  }
  window.scrollTo(0,document.documentElement.scrollHeight); await sleep(500);
  apiLinks=unique(apiLinks.concat(getTwiVideoApiLinks(80))).slice(0,80);
  const urls=new Set(), directUrls=extractUrlsFromDocument(document,location.href)
    .concat(extractUrlsFromText(document.documentElement?.innerHTML || '',location.href));
  try { for (const entry of performance.getEntriesByType('resource')) {
    const url=stripNoise(entry.name,location.href); if (looksLikeVideoUrl(url)) directUrls.push(url);
  }} catch (_) {}
  for (const url of unique(directUrls)) urls.add(url);
  let attempted=0,resolvedPages=0,emptyPages=0,failedPages=0;
  const statuses=[],errors=[];
  for (const apiUrl of apiLinks) {
    attempted+=1;
    try {
      const result=await resolveApiLink(apiUrl); statuses.push(result.status);
      if (result.urls.length) { resolvedPages+=1; for (const url of result.urls) if (urls.size<80) urls.add(url); }
      else emptyPages+=1;
    } catch (error) {
      failedPages+=1; if (errors.length<8) errors.push(String(error?.message || error).slice(0,160));
    }
    await sleep(450);
  }
  chrome.webview.postMessage(JSON.stringify({ok:true,clicks,apiUrlCount:apiLinks.length,attempted,resolvedPages,emptyPages,failedPages,
    statuses:statuses.slice(0,80),errors,directUrlCount:unique(directUrls).length,urls:[...urls].slice(0,80)}));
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
    const int attempted = static_cast<int>(object.GetNamedNumber(L"attempted", 0));
    const int resolvedPages = static_cast<int>(object.GetNamedNumber(L"resolvedPages", 0));
    const int emptyPages = static_cast<int>(object.GetNamedNumber(L"emptyPages", 0));
    const int failedPages = static_cast<int>(object.GetNamedNumber(L"failedPages", 0));
    const int directCount = static_cast<int>(object.GetNamedNumber(L"directUrlCount", 0));
    std::wstring summary = L"page processed clicks=" + std::to_wstring(clicks) +
        L" api_links=" + std::to_wstring(apiCount) +
        L" attempted=" + std::to_wstring(attempted) +
        L" resolved_pages=" + std::to_wstring(resolvedPages) +
        L" empty_pages=" + std::to_wstring(emptyPages) +
        L" failed_pages=" + std::to_wstring(failedPages) +
        L" direct_urls=" + std::to_wstring(directCount) +
        L" video_urls=" + std::to_wstring(urls.size());
    RecordTwivideo(userDataFolder_, summary);
    if (object.HasKey(L"errors") &&
        object.GetNamedValue(L"errors").ValueType() == winrt::Windows::Data::Json::JsonValueType::Array) {
      const auto errors = object.GetNamedArray(L"errors");
      for (uint32_t index = 0; index < errors.Size(); ++index)
        if (errors.GetAt(index).ValueType() == winrt::Windows::Data::Json::JsonValueType::String)
          RecordTwivideo(userDataFolder_, L"API error: " + std::wstring(errors.GetAt(index).GetString().c_str()));
    }
    if (object.HasKey(L"statuses") &&
        object.GetNamedValue(L"statuses").ValueType() == winrt::Windows::Data::Json::JsonValueType::Array) {
      const auto statuses = object.GetNamedArray(L"statuses");
      std::wstring statusSummary = L"API HTTP statuses:";
      for (uint32_t index = 0; index < statuses.Size(); ++index)
        if (statuses.GetAt(index).ValueType() == winrt::Windows::Data::Json::JsonValueType::Number)
          statusSummary += L" " + std::to_wstring(static_cast<int>(statuses.GetAt(index).GetNumber()));
      RecordTwivideo(userDataFolder_, statusSummary);
    }
    log_.Info(L"Twivideo page processed clicks=" + std::to_wstring(clicks) +
              L" api_urls=" + std::to_wstring(apiCount) +
              L" video_urls=" + std::to_wstring(urls.size()));
    if (urls.empty()) {
      RecordTwivideo(userDataFolder_, L"collection produced no usable video URLs");
      Fail(UnixMillis(), L"no-video-urls");
      return;
    }
    if (!cloud_.ImportTwivideoUrls(urls)) {
      RecordTwivideo(userDataFolder_, L"cloud import queue rejected collected URLs");
      Fail(UnixMillis(), L"cloud-import-queue-failed");
      return;
    }
    if (!SaveSuccessToday()) {
      RecordTwivideo(userDataFolder_, L"failed to write twivideo-last-success.txt");
      Fail(UnixMillis(), L"success-marker-write-failed");
      return;
    }
    RecordTwivideo(userDataFolder_, L"URLs queued locally for cloud upload; success marker saved");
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
  RecordTwivideo(userDataFolder_, L"collection failed: " + std::wstring(reason));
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
