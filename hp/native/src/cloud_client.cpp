#include "cloud_client.h"
#include "winhttp_helpers.h"
#include "twivideo_diagnostics.h"
#include <charconv>
#include <cwchar>
#include <atomic>
#include <set>
#include <thread>
#include <regex>
#include <limits>
#include <winrt/Windows.Data.Json.h>
#include <iphlpapi.h>

namespace hp {
namespace {
constexpr size_t kMaxResponseBytes = 16 * 1024 * 1024;
constexpr double kMaxJsonInteger = 9'007'199'254'740'991.0;
using winrt::Windows::Data::Json::JsonArray;
using winrt::Windows::Data::Json::JsonObject;
using winrt::Windows::Data::Json::JsonValue;
using winrt::Windows::Data::Json::JsonValueType;

std::wstring HeaderValue(HINTERNET request, DWORD query) {
  return QueryHeaderValue(request, query);
}

std::wstring IsoLocalNow() {
  SYSTEMTIME time{};
  GetLocalTime(&time);
  wchar_t buffer[64]{};
  swprintf_s(buffer, L"%04u-%02u-%02u %02u:%02u:%02u", time.wYear, time.wMonth, time.wDay, time.wHour, time.wMinute, time.wSecond);
  return buffer;
}

template <typename Integer>
bool AppendInteger(std::string& output, Integer value) {
  char buffer[32]{};
  const auto converted = std::to_chars(std::begin(buffer), std::end(buffer), value);
  if (converted.ec != std::errc{}) return false;
  output.append(buffer, converted.ptr);
  return true;
}

std::optional<std::string> ReadTextFile(const fs::path& path) {
  std::error_code error;
  const std::uintmax_t size = fs::file_size(path, error);
  if (error || size > static_cast<std::uintmax_t>(std::numeric_limits<std::streamsize>::max())) {
    return std::nullopt;
  }
  std::ifstream input(path, std::ios::binary);
  if (!input) return std::nullopt;
  std::string text(static_cast<size_t>(size), '\0');
  if (!text.empty()) {
    input.read(text.data(), static_cast<std::streamsize>(text.size()));
    if (input.gcount() != static_cast<std::streamsize>(text.size())) return std::nullopt;
  }
  if (input.peek() != std::char_traits<char>::eof()) return std::nullopt;
  return text;
}

std::wstring TelemetryUtf8BytesToWide(const std::vector<uint8_t>& bytes) {
  if (bytes.empty() ||
      bytes.size() > static_cast<size_t>(std::numeric_limits<int>::max())) {
    return {};
  }
  const char* const input = reinterpret_cast<const char*>(bytes.data());
  const int inputSize = static_cast<int>(bytes.size());
  const int outputSize = MultiByteToWideChar(
      CP_UTF8, MB_ERR_INVALID_CHARS, input, inputSize, nullptr, 0);
  if (outputSize <= 0) return {};
  std::wstring output(static_cast<size_t>(outputSize), L'\0');
  if (MultiByteToWideChar(
          CP_UTF8, MB_ERR_INVALID_CHARS, input, inputSize,
          output.data(), outputSize) != outputSize) {
    return {};
  }
  return output;
}

std::vector<uint8_t> WideToUtf8Bytes(const wchar_t* input, size_t length) {
  if (!input || length == 0) return {};
  if (length > static_cast<size_t>(std::numeric_limits<int>::max())) return {};
  const int inputSize = static_cast<int>(length);
  const int outputSize = WideCharToMultiByte(
      CP_UTF8, WC_ERR_INVALID_CHARS, input, inputSize,
      nullptr, 0, nullptr, nullptr);
  if (outputSize <= 0) return {};
  std::vector<uint8_t> output(static_cast<size_t>(outputSize));
  if (WideCharToMultiByte(
          CP_UTF8, WC_ERR_INVALID_CHARS, input, inputSize,
          reinterpret_cast<char*>(output.data()), outputSize,
          nullptr, nullptr) != outputSize) {
    return {};
  }
  return output;
}

std::string EscapeJson(const std::wstring& value) {
  const std::string input = WideToUtf8(value);
  std::string output;
  output.reserve(input.size() + 8);
  for (char c : input) {
    if (c == '"' || c == '\\') {
      output.push_back('\\');
      output.push_back(c);
    } else if (c == '\n') {
      output.push_back('\\');
      output.push_back('n');
    } else if (static_cast<unsigned char>(c) >= 0x20) {
      output.push_back(c);
    }
  }
  return output;
}

std::wstring FriendlyCloudError(const std::string& raw) {
  if (raw.find("device token missing") != std::string::npos) return L"認証情報なし: C:\\HomePanel\\.env の DEVICE_TOKEN を確認";
  if (raw.find("HTTP 401") != std::string::npos) return L"認証エラー: DEVICE_TOKENが一致しません (HTTP 401)";
  if (raw.find("HTTP 403") != std::string::npos) return L"権限エラー: DEVICE_TOKEN / API_TOKENを確認 (HTTP 403)";
  if (raw.find("HTTP 404") != std::string::npos) return L"APIエラー: 本番Workerが旧版か、cloudflareBaseUrlが別Workerです (HTTP 404)";
  if (raw.find("WinHTTP") != std::string::npos || raw.find("WinHttp") != std::string::npos) return L"通信エラー: Cloudflareへ接続できません";
  if (raw.find("cloudflareBaseUrl") != std::string::npos || raw.find("Cloudflare base URL") != std::string::npos) return L"設定エラー: Cloudflare URLを確認してください";
  std::wstring detail = Utf8ToWide(raw);
  if (detail.size() > 64) detail.resize(64);
  return L"クラウドエラー: " + detail;
}

std::optional<std::vector<uint8_t>> DashboardWithCloudError(
    const fs::path& path, const std::wstring& message) {
  JsonObject root;
  try {
    const std::optional<std::string> text = ReadTextFile(path);
    if (text && !text->empty()) {
      root = JsonObject::Parse(Utf8ToWide(*text));
      // Repeated offline polls often report the same error for hours.
      // Preserve the existing cache and avoid rewriting the JSON/triggering
      // a UI reload unless the displayed error actually changed.
      if (root.HasKey(L"__cloudError") &&
          root.GetNamedValue(L"__cloudError").ValueType() == JsonValueType::String &&
          root.GetNamedString(L"__cloudError") == message) {
        return std::nullopt;
      }
    }
  } catch (...) {
    root = JsonObject{};
  }
  root.SetNamedValue(L"__cloudError", JsonValue::CreateStringValue(message));
  const winrt::hstring text = root.Stringify();
  return WideToUtf8Bytes(text.c_str(), text.size());
}

std::optional<std::vector<uint8_t>> StringPayload(const JsonObject& root, const wchar_t* name) {
  try {
    if (!root.HasKey(name) || root.GetNamedValue(name).ValueType() != JsonValueType::String) return std::nullopt;
    const winrt::hstring text = root.GetNamedString(name);
    return WideToUtf8Bytes(text.c_str(), text.size());
  } catch (...) {
    return std::nullopt;
  }
}

int VersionOr(const JsonObject& versions, const wchar_t* name, int fallback) {
  try {
    const double value = versions.GetNamedNumber(name, fallback);
    return std::isfinite(value) ? static_cast<int>(value) : fallback;
  } catch (...) {
    return fallback;
  }
}

std::string WinHttpErrorText(const char* action) {
  return std::string(action) + " failed (" + std::to_string(GetLastError()) + ")";
}

std::optional<uint64_t> ProbeTwivideoContentLength(const std::wstring& url, std::optional<uint64_t>* durationMs = nullptr) {
  if (durationMs) durationMs->reset();
  URL_COMPONENTS parts{};
  parts.dwStructSize = sizeof(parts);
  parts.dwSchemeLength = parts.dwHostNameLength = parts.dwUrlPathLength =
      parts.dwExtraInfoLength = static_cast<DWORD>(-1);
  if (!WinHttpCrackUrl(url.c_str(), 0, 0, &parts) ||
      parts.nScheme != INTERNET_SCHEME_HTTPS || parts.nPort != INTERNET_DEFAULT_HTTPS_PORT || !parts.lpszHostName ||
      _wcsicmp(std::wstring(parts.lpszHostName, parts.dwHostNameLength).c_str(),
               L"video.twimg.com") != 0) return std::nullopt;
  const std::wstring host(parts.lpszHostName, parts.dwHostNameLength);
  std::wstring path(parts.lpszUrlPath ? std::wstring(parts.lpszUrlPath, parts.dwUrlPathLength) : L"/");
  if (parts.lpszExtraInfo && parts.dwExtraInfoLength)
    path.append(parts.lpszExtraInfo, parts.dwExtraInfoLength);
  HINTERNET session = WinHttpOpen(L"HomePanel-TwiVideo-Analyzer/1.0",
      WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_NO_PROXY_NAME,
      WINHTTP_NO_PROXY_BYPASS, 0);
  if (!session) return std::nullopt;
  WinHttpSetTimeouts(session, 1000, 1000, 1500, 1500);
  HINTERNET connection = WinHttpConnect(session, host.c_str(), parts.nPort, 0);
  HINTERNET request = connection ? WinHttpOpenRequest(connection, L"HEAD",
      path.c_str(), nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES,
      WINHTTP_FLAG_SECURE) : nullptr;
  std::optional<uint64_t> length;
  DWORD redirectPolicy = WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
  const bool redirectDisabled = request && WinHttpSetOption(request, WINHTTP_OPTION_REDIRECT_POLICY, &redirectPolicy, sizeof(redirectPolicy)) != FALSE;
  if (request && redirectDisabled && WinHttpSendRequest(request, WINHTTP_NO_ADDITIONAL_HEADERS, 0,
          WINHTTP_NO_REQUEST_DATA, 0, 0, 0) &&
      WinHttpReceiveResponse(request, nullptr)) {
    DWORD status = 0, statusSize = sizeof(status);
    if (WinHttpQueryHeaders(request, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            WINHTTP_HEADER_NAME_BY_INDEX, &status, &statusSize, WINHTTP_NO_HEADER_INDEX) &&
        status >= 200 && status < 400) {
      wchar_t value[64]{};
      DWORD valueSize = sizeof(value);
      if (WinHttpQueryHeaders(request, WINHTTP_QUERY_CONTENT_LENGTH,
              WINHTTP_HEADER_NAME_BY_INDEX, value, &valueSize, WINHTTP_NO_HEADER_INDEX)) {
        wchar_t* end = nullptr;
        const unsigned long long parsed = _wcstoui64(value, &end, 10);
        if (end && end != value && *end == L'\0' && parsed > 0 &&
            parsed <= 1024ull * 1024 * 1024) length = static_cast<uint64_t>(parsed);
      }
      if (durationMs) {
        for (const wchar_t* header : { L"Content-Duration", L"X-Content-Duration" }) {
          wchar_t duration[64]{};
          DWORD durationSize = sizeof(duration);
          if (!WinHttpQueryHeaders(request, WINHTTP_QUERY_CUSTOM,
                  const_cast<wchar_t*>(header), duration, &durationSize,
                  WINHTTP_NO_HEADER_INDEX)) continue;
          wchar_t* end = nullptr;
          const double seconds = std::wcstod(duration, &end);
          if (end && end != duration && *end == L'\0' &&
              std::isfinite(seconds) && seconds > 0 && seconds <= 86400) {
            *durationMs = static_cast<uint64_t>(seconds * 1000.0);
            break;
          }
        }
      }
    }
  }
  if (request) WinHttpCloseHandle(request);
  if (connection) WinHttpCloseHandle(connection);
  WinHttpCloseHandle(session);
  return length;
}

std::optional<std::wstring> ResolveTwivideoApiRedirect(const std::wstring& apiUrl) {
  HINTERNET session = WinHttpOpen(L"HomePanel-TwiVideo-Redirect/1.0",
      WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_NO_PROXY_NAME,
      WINHTTP_NO_PROXY_BYPASS, 0);
  if (!session) return std::nullopt;
  WinHttpSetTimeouts(session, 1000, 1000, 1500, 1500);
  std::wstring current = apiUrl;
  std::optional<std::wstring> resolved;

  for (int hop = 0; hop < 5; ++hop) {
    URL_COMPONENTS parts{};
    parts.dwStructSize = sizeof(parts);
    parts.dwSchemeLength = parts.dwHostNameLength = parts.dwUrlPathLength =
        parts.dwExtraInfoLength = static_cast<DWORD>(-1);
    if (!WinHttpCrackUrl(current.c_str(), 0, 0, &parts) ||
        parts.nScheme != INTERNET_SCHEME_HTTPS ||
        parts.nPort != INTERNET_DEFAULT_HTTPS_PORT || !parts.lpszHostName) break;

    const std::wstring host(parts.lpszHostName, parts.dwHostNameLength);
    const bool allowedHost = _wcsicmp(host.c_str(), L"twivideo.net") == 0 ||
        _wcsicmp(host.c_str(), L"video.twimg.com") == 0;
    if (!allowedHost || (hop == 0 && _wcsicmp(host.c_str(), L"twivideo.net") != 0)) break;

    std::wstring path(parts.lpszUrlPath ? std::wstring(parts.lpszUrlPath, parts.dwUrlPathLength) : L"/");
    if (parts.lpszExtraInfo && parts.dwExtraInfoLength)
      path.append(parts.lpszExtraInfo, parts.dwExtraInfoLength);

    HINTERNET connection = WinHttpConnect(session, host.c_str(), parts.nPort, 0);
    HINTERNET request = connection ? WinHttpOpenRequest(connection, L"GET",
        path.c_str(), nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES,
        WINHTTP_FLAG_SECURE) : nullptr;
    DWORD redirectPolicy = WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
    if (request) {
      const bool redirectDisabled = WinHttpSetOption(request, WINHTTP_OPTION_REDIRECT_POLICY,
          &redirectPolicy, sizeof(redirectPolicy)) != FALSE;
      const bool rangeAdded = WinHttpAddRequestHeaders(request, L"Range: bytes=0-0\r\n",
          static_cast<DWORD>(-1), WINHTTP_ADDREQ_FLAG_ADD | WINHTTP_ADDREQ_FLAG_REPLACE) != FALSE;
      if (!redirectDisabled || !rangeAdded) {
        WinHttpCloseHandle(request);
        WinHttpCloseHandle(connection);
        request = nullptr;
        connection = nullptr;
      }
    }

    DWORD status = 0;
    DWORD statusSize = sizeof(status);
    const bool received = request &&
        WinHttpSendRequest(request, WINHTTP_NO_ADDITIONAL_HEADERS, 0,
            WINHTTP_NO_REQUEST_DATA, 0, 0, 0) &&
        WinHttpReceiveResponse(request, nullptr) &&
        WinHttpQueryHeaders(request,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            WINHTTP_HEADER_NAME_BY_INDEX, &status, &statusSize,
            WINHTTP_NO_HEADER_INDEX);

    if (received && (status == 301 || status == 302 || status == 303 ||
                     status == 307 || status == 308)) {
      wchar_t location[4096]{};
      DWORD locationSize = sizeof(location);
      if (WinHttpQueryHeaders(request, WINHTTP_QUERY_LOCATION,
              WINHTTP_HEADER_NAME_BY_INDEX, location, &locationSize,
              WINHTTP_NO_HEADER_INDEX)) {
        std::wstring next(location);
        if (next.rfind(L"https://", 0) != 0) {
          if (next.rfind(L"//", 0) == 0) next = L"https:" + next;
          else if (!next.empty() && next.front() == L'/') next = L"https://" + host + next;
          else next.clear();
        }
        if (!next.empty()) current = std::move(next);
        else hop = 5;
      } else {
        hop = 5;
      }
    } else if (received && (status == 200 || status == 206 || status == 416) &&
               _wcsicmp(host.c_str(), L"video.twimg.com") == 0) {
      resolved = current;
      hop = 5;
    } else {
      hop = 5;
    }

    if (request) WinHttpCloseHandle(request);
    if (connection) WinHttpCloseHandle(connection);
  }

  WinHttpCloseHandle(session);
  return resolved;
}

}

CloudClient::CloudClient(HWND window, AppConfig config, fs::path dataDir, std::wstring deviceToken,
                         std::wstring actionToken, Logger& log)
    : window_(window), config_(std::move(config)), dataDir_(std::move(dataDir)),
      deviceToken_(std::move(deviceToken)), actionToken_(std::move(actionToken)), log_(log) {
  if (actionToken_.empty()) actionToken_ = deviceToken_;
  fs::create_directories(dataDir_);
  LoadCacheMetadata();
}

CloudClient::~CloudClient() {
  Stop();
  std::lock_guard lock(httpMutex_);
  ResetHttpHandlesLocked();
}

void CloudClient::Start() {
  if (started_.exchange(true, std::memory_order_acq_rel)) return;
  stopping_ = false;
  try {
    thread_ = std::thread([this] {
      for (;;) {
        try {
          Loop();
          return;
        } catch (const std::exception& error) {
          try {
            log_.Warn(L"Cloud synchronization thread recovered from exception: " +
                      Utf8ToWide(error.what()));
          } catch (...) {
          }
        } catch (...) {
          try {
            log_.Warn(L"Cloud synchronization thread recovered from an unknown exception");
          } catch (...) {
          }
        }
        if (stopping_.load(std::memory_order_acquire)) return;
        Sleep(1'000);
      }
    });
    StartNetworkChangeWatcher();
  } catch (...) {
    stopping_ = true;
    wake_.notify_all();
    StopNetworkChangeWatcher();
    if (thread_.joinable()) thread_.join();
    started_ = false;
    throw;
  }
}

void CloudClient::Stop() {
  if (!started_.exchange(false, std::memory_order_acq_rel)) return;
  stopping_ = true;
  wake_.notify_all();
  StopNetworkChangeWatcher();
  if (thread_.joinable()) thread_.join();
}

void CloudClient::StartNetworkChangeWatcher() {
  if (networkChangeStopEvent_ || networkChangeThread_.joinable()) return;
  networkChangeStopEvent_ = CreateEventW(nullptr, TRUE, FALSE, nullptr);
  if (!networkChangeStopEvent_) return;
  networkChangeThread_ = std::thread([this] {
    try {
      for (;;) {
        OVERLAPPED overlapped{};
        overlapped.hEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
        if (!overlapped.hEvent) return;
        HANDLE notifyHandle = nullptr;
        const DWORD requested = NotifyAddrChange(&notifyHandle, &overlapped);
        if (requested != ERROR_IO_PENDING) {
          CloseHandle(overlapped.hEvent);
          return;
        }

        HANDLE waitHandles[2] = {networkChangeStopEvent_, overlapped.hEvent};
        const DWORD wait = WaitForMultipleObjects(2, waitHandles, FALSE, INFINITE);
        if (wait == WAIT_OBJECT_0) {
          CancelIPChangeNotify(&overlapped);
          WaitForSingleObject(overlapped.hEvent, INFINITE);
          CloseHandle(overlapped.hEvent);
          return;
        }
        if (wait != WAIT_OBJECT_0 + 1) {
          CancelIPChangeNotify(&overlapped);
          WaitForSingleObject(overlapped.hEvent, INFINITE);
          CloseHandle(overlapped.hEvent);
          return;
        }
        CloseHandle(overlapped.hEvent);
        RefreshNow();
      }
    } catch (...) {
      try {
        log_.Warn(L"Network change watcher stopped after an exception");
      } catch (...) {
      }
    }
  });
}

void CloudClient::StopNetworkChangeWatcher() {
  if (networkChangeStopEvent_) SetEvent(networkChangeStopEvent_);
  if (networkChangeThread_.joinable()) networkChangeThread_.join();
  if (networkChangeStopEvent_) {
    CloseHandle(networkChangeStopEvent_);
    networkChangeStopEvent_ = nullptr;
  }
}

void CloudClient::RefreshNow() {
  // Only one synchronizer waits on wake_. Guard the predicate transition with
  // the wait mutex so a notification cannot slip between its predicate check
  // and entering the condition-variable wait. Coalesce already-pending wakes.
  bool notify = false;
  {
    std::lock_guard lock(wakeMutex_);
    notify = !immediate_.exchange(true, std::memory_order_acq_rel);
  }
  if (notify) wake_.notify_one();
}

std::wstring CloudClient::LastSuccessText() const {
  std::lock_guard lock(stateMutex_);
  return lastSuccess_;
}

std::wstring CloudClient::WorkerVersion() const {
  std::lock_guard lock(stateMutex_);
  return workerVersion_;
}

void CloudClient::LoadCacheMetadata() {
  try {
    const std::optional<std::string> text = ReadTextFile(dataDir_ / L"dashboard.meta.json");
    if (text && !text->empty()) {
      const JsonObject object = JsonObject::Parse(Utf8ToWide(*text));
      dashboardVersion_ = static_cast<int>(object.GetNamedNumber(L"dashboardVersion", -1));
      radarVersion_ = static_cast<int>(object.GetNamedNumber(L"radarVersion", -1));
      switchbotVersion_ = static_cast<int>(object.GetNamedNumber(L"switchbotVersion", -1));
      deviceConfigVersion_ = static_cast<int>(object.GetNamedNumber(L"deviceConfigVersion", -1));
    }
  } catch (...) {
    dashboardVersion_ = radarVersion_ = switchbotVersion_ = deviceConfigVersion_ = -1;
  }
  cacheMetadataDirty_ = false;
}

void CloudClient::SaveCacheMetadata() {
  std::string text;
  text.reserve(192);
  text += "{\"dashboardVersion\":";
  const bool formatted = AppendInteger(text, dashboardVersion_);
  text += ",\"radarVersion\":";
  const bool radarFormatted = AppendInteger(text, radarVersion_);
  text += ",\"switchbotVersion\":";
  const bool switchbotFormatted = AppendInteger(text, switchbotVersion_);
  text += ",\"deviceConfigVersion\":";
  const bool configFormatted = AppendInteger(text, deviceConfigVersion_);
  text.push_back('}');
  if (!formatted || !radarFormatted || !switchbotFormatted || !configFormatted) {
    log_.Warn(L"Cloud cache metadata formatting failed");
    return;
  }
  if (AtomicWriteText(dataDir_ / L"dashboard.meta.json", text)) cacheMetadataDirty_ = false;
  else log_.Warn(L"Cloud cache metadata write failed");
}

void CloudClient::Loop() {
  while (!stopping_) {
    UploadPendingTwivideoImport();
    ProcessTwivideoMetadataTasks();
    try { Synchronize(); }
    catch (const std::exception& error) {
      ApplyPresenceFallback();
      dashboardVersion_ = -1;
      cacheMetadataDirty_ = true;
      const std::wstring friendly = FriendlyCloudError(error.what());
      // Even if the worker remains offline for hours, an already-displayed
      // error needs no repeat disk read, JSON parse or atomic file replacement.
      // Only remember a value after the cache already contained it or the
      // replacement succeeded; failed writes must be retried.
      if (friendly != lastPublishedCloudError_) {
        const auto dashboard = DashboardWithCloudError(dataDir_ / L"dashboard.json", friendly);
        if (!dashboard) {
          lastPublishedCloudError_ = friendly;
        } else if (AtomicWriteBytes(dataDir_ / L"dashboard.json", *dashboard)) {
          lastPublishedCloudError_ = friendly;
          PostMessageW(window_, WM_HP_CLOUD_UPDATED, 0, 0);
        }
      }
      const int count = ++failures_;
      log_.Warn(L"Cloudflare sync failed (" + std::to_wstring(count) + L"): " + Utf8ToWide(error.what()));
    }
    const int failures = failures_.load();
    const int seconds = failures == 0 ? config_.cloudPollSeconds : failures == 1 ? 120 : failures == 2 ? 300 : 900;
    std::unique_lock lock(wakeMutex_);
    wake_.wait_for(lock, std::chrono::seconds(seconds), [this] { return stopping_.load() || immediate_.exchange(false); });
  }
}

bool CloudClient::RequestRemoteRefresh() {
  if (actionToken_.empty()) {
    log_.Warn(L"Remote source refresh requires DEVICE_TOKEN or API_TOKEN; performing local sync only");
    RefreshNow();
    return false;
  }
  try {
    const auto response = Request(L"POST", L"/v1/refresh", actionToken_, {}, "{}");
    if (response.status == 202) { RefreshNow(); return true; }
    log_.Warn(L"Refresh request returned HTTP " + std::to_wstring(response.status));
  } catch (const std::exception& error) {
    log_.Warn(L"Refresh request failed: " + Utf8ToWide(error.what()));
  }
  return false;
}

std::string CloudClient::FetchUpdateManifest() {
  const auto response = Request(L"GET", L"/v1/update/manifest", deviceToken_);
  if (response.status != 200) {
    const size_t detailSize = std::min<size_t>(300, response.body.size());
    const std::string detail(
        reinterpret_cast<const char*>(response.body.data()), detailSize);
    throw std::runtime_error("update manifest HTTP " + std::to_string(response.status) + (detail.empty() ? "" : ": " + detail));
  }
  return std::string(response.body.begin(), response.body.end());
}

TelemetryReceipt CloudClient::SendTelemetry(const std::string& jsonBody) {
  try {
    const auto response = Request(L"POST", L"/v1/telemetry", deviceToken_, {}, jsonBody);
    if (response.status != 200) {
      log_.Warn(L"Telemetry returned HTTP " + std::to_wstring(response.status));
      return {};
    }

    const JsonObject object = JsonObject::Parse(TelemetryUtf8BytesToWide(response.body));
    if (!object.HasKey(L"acknowledgedSequences") ||
        object.GetNamedValue(L"acknowledgedSequences").ValueType() != JsonValueType::Array) {
      throw std::runtime_error("telemetry response omitted acknowledgedSequences");
    }
    const double nextValue = object.GetNamedNumber(L"nextSequence", -1);
    if (!std::isfinite(nextValue) || std::floor(nextValue) != nextValue ||
        nextValue <= 0 || nextValue > kMaxJsonInteger) {
      throw std::runtime_error("telemetry response contained invalid nextSequence");
    }

    const JsonArray acknowledgements = object.GetNamedArray(L"acknowledgedSequences");
    TelemetryReceipt receipt;
    receipt.nextSequence = static_cast<uint64_t>(nextValue);
    receipt.acknowledgedSequences.reserve(acknowledgements.Size());
    for (const auto& value : acknowledgements) {
      if (value.ValueType() != JsonValueType::Number) {
        throw std::runtime_error("telemetry response contained a non-numeric acknowledgement");
      }
      const double sequence = value.GetNumber();
      if (!std::isfinite(sequence) || std::floor(sequence) != sequence ||
          sequence <= 0 || sequence > kMaxJsonInteger) {
        throw std::runtime_error("telemetry response contained an invalid acknowledgement");
      }
      receipt.acknowledgedSequences.push_back(static_cast<uint64_t>(sequence));
    }
    std::sort(receipt.acknowledgedSequences.begin(), receipt.acknowledgedSequences.end());
    receipt.acknowledgedSequences.erase(
        std::unique(receipt.acknowledgedSequences.begin(), receipt.acknowledgedSequences.end()),
        receipt.acknowledgedSequences.end());
    receipt.success = true;
    return receipt;
  } catch (const std::exception& error) {
    log_.Warn(L"Telemetry failed: " + Utf8ToWide(error.what()));
  }
  return {};
}

bool CloudClient::ImportTwivideoUrls(const std::vector<std::wstring>& urls,
                                        const std::vector<std::wstring>& apiUrls) {
  const fs::path diagnosticPath = dataDir_ / L"webview2-twivideo" / L"twivideo-collector.log";
  if (deviceToken_.empty() || urls.size() > 80 || apiUrls.size() > 80) {
    AppendTwivideoDiagnostic(diagnosticPath, L"cloud queue rejected payload: missing device token or invalid URL count");
    return false;
  }
  AppendTwivideoDiagnostic(diagnosticPath, L"cloud queue requested direct URLs=" + std::to_wstring(urls.size()) +
      L" API redirect URLs=" + std::to_wstring(apiUrls.size()));
  try {
    std::string body = "{\"sourceUrl\":\"https://twivideo.net/?trending\",\"urls\":[";
    bool first = true;
    for (const auto& url : urls) {
      if (url.empty() || url.size() > 4096) continue;
      if (!first) body.push_back(',');
      first = false;
      body += WideToUtf8(JsonQuote(url));
    }
    body += "],\"apiUrls\":[";
    bool firstApi = true;
    for (const auto& url : apiUrls) {
      if (url.empty() || url.size() > 4096) continue;
      if (!firstApi) body.push_back(',');
      firstApi = false;
      body += WideToUtf8(JsonQuote(url));
    }
    body += "],\"metadata\":[";
    bool firstMetadata = true;
    const std::wregex resolutionPattern(L"/([0-9]{3,5})x([0-9]{3,5})/");
    const std::wregex mediaIdPattern(L"/(ext_tw_video|amplify_video|tweet_video)/([0-9]+)/");
    for (const auto& url : urls) {
      if (url.empty() || url.size() > 4096) continue;
      if (!firstMetadata) body.push_back(',');
      firstMetadata = false;
      body += "{\"url\":" + WideToUtf8(JsonQuote(url));
      std::wsmatch resolution;
      if (std::regex_search(url, resolution, resolutionPattern)) {
        try {
          const auto width = std::stoul(resolution[1].str());
          const auto height = std::stoul(resolution[2].str());
          if (width > 0 && width <= 16384 && height > 0 && height <= 16384) {
            body += ",\"width\":" + std::to_string(width);
            body += ",\"height\":" + std::to_string(height);
          }
        } catch (...) {}
      }
      std::wsmatch mediaId;
      if (std::regex_search(url, mediaId, mediaIdPattern)) {
        const std::wstring groupKey = L"twivideo-" + mediaId[1].str() + L"-" + mediaId[2].str();
        body += ",\"variantGroupKey\":" + WideToUtf8(JsonQuote(groupKey));
      }
      body += ",\"analysisState\":\"pending\"}";
    }
    const std::wregex apiIdPattern(L"/api/video\\.php\\?id=([A-Za-z0-9_-]+)");
    for (const auto& apiUrl : apiUrls) {
      if (apiUrl.empty() || apiUrl.size() > 4096) continue;
      std::wsmatch apiId;
      if (!std::regex_search(apiUrl, apiId, apiIdPattern)) continue;
      if (!firstMetadata) body.push_back(',');
      firstMetadata = false;
      const std::wstring groupKey = L"twivideo-ext_tw_video-" + apiId[1].str();
      body += "{\"apiUrl\":" + WideToUtf8(JsonQuote(apiUrl));
      body += ",\"variantGroupKey\":" + WideToUtf8(JsonQuote(groupKey));
      body += ",\"analysisState\":\"pending\"}";
    }
    body += "]}";
    const fs::path pendingPath = dataDir_ / L"twivideo-import-pending.json";
    if ((first && firstApi) || fs::exists(pendingPath)) {
      AppendTwivideoDiagnostic(diagnosticPath, (first && firstApi)
          ? L"cloud queue had no valid direct or API URLs after validation"
          : L"cloud queue already contains an earlier pending payload; new batch not overwritten");
      log_.Warn(L"Twivideo import is already pending; retaining the earlier payload");
      return false;
    }
    if (!AtomicWriteText(pendingPath, body)) {
      AppendTwivideoDiagnostic(diagnosticPath, L"cloud queue failed to write pending payload");
      log_.Warn(L"Twivideo import could not be queued locally");
      return false;
    }
    AppendTwivideoDiagnostic(diagnosticPath, L"cloud import payload saved to twivideo-import-pending.json");
    log_.Info(L"Twivideo import queued direct_urls=" + std::to_wstring(urls.size()) +
        L" api_redirect_urls=" + std::to_wstring(apiUrls.size()));
    RefreshNow();
    return true;
  } catch (const std::exception& error) {
    AppendTwivideoDiagnostic(diagnosticPath, L"cloud queue exception: " + Utf8ToWide(error.what()));
    log_.Warn(L"Twivideo import queue failed: " + Utf8ToWide(error.what()));
    return false;
  }
}

void CloudClient::UploadPendingTwivideoImport() {
  const fs::path pendingPath = dataDir_ / L"twivideo-import-pending.json";
  const auto body = ReadTextFile(pendingPath);
  if (!body || body->empty() || deviceToken_.empty()) return;
  std::string enrichedBody = *body;
  std::string retryBody;
  bool hasUnresolvedApiUrls = false;

  try {
    JsonObject pending = JsonObject::Parse(Utf8ToWide(*body));
    std::vector<std::wstring> apiUrls;
    if (pending.HasKey(L"apiUrls") &&
        pending.GetNamedValue(L"apiUrls").ValueType() == JsonValueType::Array) {
      const JsonArray apiArray = pending.GetNamedArray(L"apiUrls");
      for (uint32_t i = 0; i < apiArray.Size() && apiUrls.size() < 80; ++i) {
        if (apiArray.GetAt(i).ValueType() == JsonValueType::String)
          apiUrls.push_back(apiArray.GetStringAt(i).c_str());
      }
    }

    std::vector<std::optional<std::wstring>> resolved(apiUrls.size());
    std::atomic_size_t nextIndex{0};
    std::vector<std::thread> workers;
    const size_t workerCount = std::min<size_t>(5, apiUrls.size());
    for (size_t worker = 0; worker < workerCount; ++worker) {
      workers.emplace_back([&] {
        for (;;) {
          const size_t index = nextIndex.fetch_add(1);
          if (index >= apiUrls.size()) break;
          resolved[index] = ResolveTwivideoApiRedirect(apiUrls[index]);
        }
      });
    }
    for (auto& worker : workers) worker.join();

    JsonArray mergedUrls;
    JsonArray unresolvedApiUrls;
    JsonArray mergedMetadata;
    JsonArray unresolvedMetadata;
    std::set<std::wstring> seenUrls;
    if (pending.HasKey(L"urls") &&
        pending.GetNamedValue(L"urls").ValueType() == JsonValueType::Array) {
      const JsonArray directUrls = pending.GetNamedArray(L"urls");
      for (uint32_t i = 0; i < directUrls.Size(); ++i) {
        if (directUrls.GetAt(i).ValueType() != JsonValueType::String) continue;
        const std::wstring url = directUrls.GetStringAt(i).c_str();
        if (!url.empty() && seenUrls.insert(url).second)
          mergedUrls.Append(JsonValue::CreateStringValue(url));
      }
    }

    size_t resolvedCount = 0;
    for (size_t index = 0; index < apiUrls.size(); ++index) {
      if (resolved[index]) {
        if (seenUrls.insert(*resolved[index]).second) {
          mergedUrls.Append(JsonValue::CreateStringValue(*resolved[index]));
          ++resolvedCount;
        }
      } else {
        unresolvedApiUrls.Append(JsonValue::CreateStringValue(apiUrls[index]));
        hasUnresolvedApiUrls = true;
      }
    }

    if (pending.HasKey(L"metadata") &&
        pending.GetNamedValue(L"metadata").ValueType() == JsonValueType::Array) {
      const JsonArray originalMetadata = pending.GetNamedArray(L"metadata");
      for (uint32_t i = 0; i < originalMetadata.Size(); ++i) {
        if (originalMetadata.GetAt(i).ValueType() != JsonValueType::Object) continue;
        JsonObject item = originalMetadata.GetObjectAt(i);
        if (item.HasKey(L"apiUrl") &&
            item.GetNamedValue(L"apiUrl").ValueType() == JsonValueType::String) {
          const std::wstring apiUrl = item.GetNamedString(L"apiUrl").c_str();
          bool matched = false;
          for (size_t index = 0; index < apiUrls.size(); ++index) {
            if (apiUrls[index] != apiUrl) continue;
            matched = true;
            if (resolved[index]) {
              item.SetNamedValue(L"url", JsonValue::CreateStringValue(*resolved[index]));
              if (seenUrls.contains(*resolved[index]))
                mergedMetadata.Append(JsonValue::CreateObjectValue(item));
            } else {
              unresolvedMetadata.Append(JsonValue::CreateObjectValue(item));
            }
            break;
          }
          if (matched) continue;
        }
        if (!item.HasKey(L"url") ||
            item.GetNamedValue(L"url").ValueType() != JsonValueType::String) continue;
        const std::wstring mediaUrl = item.GetNamedString(L"url").c_str();
        if (seenUrls.contains(mediaUrl))
          mergedMetadata.Append(JsonValue::CreateObjectValue(item));
      }
    }

    JsonObject retryPayload;
    if (pending.HasKey(L"sourceUrl"))
      retryPayload.SetNamedValue(L"sourceUrl", pending.GetNamedValue(L"sourceUrl"));
    retryPayload.SetNamedValue(L"urls", JsonValue::CreateArrayValue(JsonArray{}));
    retryPayload.SetNamedValue(L"apiUrls", JsonValue::CreateArrayValue(unresolvedApiUrls));
    retryPayload.SetNamedValue(L"metadata", JsonValue::CreateArrayValue(unresolvedMetadata));
    retryBody = WideToUtf8(retryPayload.Stringify());

    pending.SetNamedValue(L"urls", JsonValue::CreateArrayValue(mergedUrls));
    pending.SetNamedValue(L"apiUrls", JsonValue::CreateArrayValue(JsonArray{}));
    pending.SetNamedValue(L"metadata", JsonValue::CreateArrayValue(mergedMetadata));
    enrichedBody = WideToUtf8(pending.Stringify());

    if (!apiUrls.empty()) {
      AppendTwivideoDiagnostic(dataDir_ / L"webview2-twivideo" / L"twivideo-collector.log",
          L"native redirect resolution completed: resolved=" +
          std::to_wstring(resolvedCount) + L" unresolved=" +
          std::to_wstring(unresolvedApiUrls.Size()) + L" api_urls=" +
          std::to_wstring(apiUrls.size()));
    }

    if (mergedUrls.Size() == 0 && hasUnresolvedApiUrls) {
      if (!AtomicWriteText(pendingPath, retryBody))
        log_.Warn(L"TwiVideo redirect retries could not be persisted; original payload retained");
      return;
    }
  } catch (const std::exception& error) {
    AppendTwivideoDiagnostic(dataDir_ / L"webview2-twivideo" / L"twivideo-collector.log",
        L"native API redirect resolution failed; original payload retained: " + Utf8ToWide(error.what()));
    return;
  }

  try {
    const std::regex mediaUrlPattern(R"("url":"(https://video\.twimg\.com/[^"]+)")");
    std::vector<std::string> mediaUrls;
    for (std::sregex_iterator it(enrichedBody.begin(), enrichedBody.end(), mediaUrlPattern), end;
         it != end && mediaUrls.size() < 6; ++it) mediaUrls.push_back((*it)[1].str());
    for (const auto& encodedUrl : mediaUrls) {
      const auto size = ProbeTwivideoContentLength(Utf8ToWide(encodedUrl));
      if (!size) continue;
      const std::string needle = "\"url\":\"" + encodedUrl + "\"";
      const size_t itemStart = enrichedBody.find(needle);
      if (itemStart == std::string::npos) continue;
      const size_t state = enrichedBody.find(",\"analysisState\":\"pending\"}", itemStart);
      if (state == std::string::npos) continue;
      enrichedBody.insert(state, ",\"sizeBytes\":" + std::to_string(*size));
    }
    if (enrichedBody != WideToUtf8(Utf8ToWide(*body))) {
      if (AtomicWriteText(pendingPath, enrichedBody))
        AppendTwivideoDiagnostic(dataDir_ / L"webview2-twivideo" / L"twivideo-collector.log",
            L"native HEAD metadata probe added content length for eligible video URLs");
    }
  } catch (...) {
    // Metadata probing is best-effort; the original collection payload remains uploadable.
  }

  const fs::path diagnosticPath = dataDir_ / L"webview2-twivideo" / L"twivideo-collector.log";
  AppendTwivideoDiagnostic(diagnosticPath, L"cloud upload attempt started");
  try {
    const std::wstring path = L"/v1/native/twivideo-import?deviceId=" + config_.deviceId;
    const auto response = Request(L"POST", path, deviceToken_, {}, enrichedBody);
    if (response.status == 200 || response.status == 202) {
      if (hasUnresolvedApiUrls && !retryBody.empty()) {
        if (AtomicWriteText(pendingPath, retryBody)) {
          AppendTwivideoDiagnostic(diagnosticPath, L"resolved URLs uploaded; unresolved API URLs retained for retry");
        } else {
          AppendTwivideoDiagnostic(diagnosticPath, L"resolved URLs uploaded but unresolved retry payload could not be saved");
          log_.Warn(L"TwiVideo import acknowledged but unresolved API URLs could not be persisted");
        }
      } else if (DeleteFileW(pendingPath.c_str())) {
        AppendTwivideoDiagnostic(diagnosticPath, L"cloud upload acknowledged HTTP " + std::to_wstring(response.status) + L"; pending payload removed");
        log_.Info(L"Twivideo import uploaded to cloud");
      } else if (GetLastError() == ERROR_FILE_NOT_FOUND) {
        AppendTwivideoDiagnostic(diagnosticPath, L"cloud upload acknowledged; pending file already absent");
        log_.Info(L"Twivideo import upload acknowledged; pending file already absent");
      } else {
        AppendTwivideoDiagnostic(diagnosticPath, L"cloud upload acknowledged but pending payload could not be removed");
        log_.Warn(L"Twivideo import acknowledged but pending file could not be removed");
      }
      return;
    }
    AppendTwivideoDiagnostic(diagnosticPath, L"cloud upload returned HTTP " + std::to_wstring(response.status) + L"; pending payload retained");
    log_.Warn(L"Twivideo import returned HTTP " + std::to_wstring(response.status) +
              L"; pending payload retained");
  } catch (const std::exception& error) {
    AppendTwivideoDiagnostic(diagnosticPath, L"cloud upload exception; pending payload retained: " + Utf8ToWide(error.what()));
    log_.Warn(L"Twivideo import upload failed; pending payload retained: " +
              Utf8ToWide(error.what()));
  }
}

void CloudClient::ProcessTwivideoMetadataTasks() {
  if (deviceToken_.empty()) return;
  try {
    const std::wstring taskPath =
        L"/v1/native/twivideo-metadata-tasks?deviceId=" + config_.deviceId;
    const auto response = Request(L"GET", taskPath, deviceToken_);
    if (response.status != 200) return;

    const JsonObject root = JsonObject::Parse(TelemetryUtf8BytesToWide(response.body));
    if (!root.HasKey(L"items") ||
        root.GetNamedValue(L"items").ValueType() != JsonValueType::Array) return;
    const JsonArray tasks = root.GetNamedArray(L"items");
    JsonArray metadata;
    const std::wregex resolutionPattern(L"/([0-9]{3,5})x([0-9]{3,5})/");
    const std::wregex mediaIdPattern(L"/(ext_tw_video|amplify_video|tweet_video)/([0-9]+)/");

    for (uint32_t index = 0; index < tasks.Size() && index < 6; ++index) {
      if (tasks.GetAt(index).ValueType() != JsonValueType::Object) continue;
      const JsonObject task = tasks.GetObjectAt(index);
      if (!task.HasKey(L"url") ||
          task.GetNamedValue(L"url").ValueType() != JsonValueType::String) continue;
      const std::wstring url = task.GetNamedString(L"url").c_str();
      if (url.empty() || url.size() > 4096) continue;

      JsonObject item;
      item.SetNamedValue(L"url", JsonValue::CreateStringValue(url));
      std::optional<uint64_t> durationMs;
      const auto size = ProbeTwivideoContentLength(url, &durationMs);
      if (size) item.SetNamedValue(L"sizeBytes",
          JsonValue::CreateNumberValue(static_cast<double>(*size)));
      if (durationMs) item.SetNamedValue(L"durationMs",
          JsonValue::CreateNumberValue(static_cast<double>(*durationMs)));

      std::wsmatch resolution;
      if (std::regex_search(url, resolution, resolutionPattern)) {
        try {
          const auto width = std::stoul(resolution[1].str());
          const auto height = std::stoul(resolution[2].str());
          if (width > 0 && width <= 16384 && height > 0 && height <= 16384) {
            item.SetNamedValue(L"width", JsonValue::CreateNumberValue(static_cast<double>(width)));
            item.SetNamedValue(L"height", JsonValue::CreateNumberValue(static_cast<double>(height)));
          }
        } catch (...) {}
      }

      std::wsmatch mediaId;
      if (std::regex_search(url, mediaId, mediaIdPattern)) {
        const std::wstring groupKey =
            L"twivideo-" + mediaId[1].str() + L"-" + mediaId[2].str();
        item.SetNamedValue(L"variantGroupKey", JsonValue::CreateStringValue(groupKey));
      }
      item.SetNamedValue(L"analysisState", JsonValue::CreateStringValue(L"pending"));
      item.SetNamedValue(L"nativeProbeComplete", JsonValue::CreateBooleanValue(true));
      metadata.Append(JsonValue::CreateObjectValue(item));
    }

    if (metadata.Size() == 0) return;
    JsonObject payload;
    payload.SetNamedValue(L"items", JsonValue::CreateArrayValue(metadata));
    const std::wstring uploadPath =
        L"/v1/native/twivideo-metadata?deviceId=" + config_.deviceId;
    const auto uploaded = Request(L"POST", uploadPath, deviceToken_, {},
        WideToUtf8(payload.Stringify()));
    if (uploaded.status == 200) {
      AppendTwivideoDiagnostic(dataDir_ / L"webview2-twivideo" / L"twivideo-collector.log",
          L"native metadata task batch uploaded successfully");
    } else {
      log_.Warn(L"TwiVideo metadata task upload returned HTTP " +
                std::to_wstring(uploaded.status));
    }
  } catch (const std::exception& error) {
    log_.Warn(L"TwiVideo metadata task processing failed: " + Utf8ToWide(error.what()));
  }
}

bool CloudClient::AcknowledgeCommand(int64_t id, bool success, const std::wstring& result) {
  try {
    const std::string escapedResult = EscapeJson(result);
    std::string body;
    body.reserve(48 + escapedResult.size());
    body += "{\"id\":";
    if (!AppendInteger(body, id)) throw std::runtime_error("command acknowledgement id formatting failed");
    body += success ? ",\"success\":true,\"result\":\"" : ",\"success\":false,\"result\":\"";
    body += escapedResult;
    body += "\"}";
    const auto response = Request(L"POST", L"/v1/device/commands/ack?deviceId=" + config_.deviceId,
                                  deviceToken_, {}, body);
    if (response.status == 200) return true;
    log_.Warn(L"Command acknowledgement returned HTTP " + std::to_wstring(response.status));
  } catch (const std::exception& error) {
    log_.Warn(L"Command acknowledgement failed: " + Utf8ToWide(error.what()));
  }
  return false;
}
}

#include "cloud_client_http.cpp"
#include "cloud_client_sync.cpp"
