#include "cloud_client.h"
#include "winhttp_helpers.h"
#include "twivideo_diagnostics.h"
#include <charconv>
#include <cwchar>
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

std::wstring DiagnosticResponseText(const std::vector<uint8_t>& bytes) {
  std::wstring detail = TelemetryUtf8BytesToWide(bytes);
  for (wchar_t& value : detail) {
    if (value == L'\r' || value == L'\n' || value == L'\t' || value < 0x20) value = L' ';
  }
  if (detail.size() > 1800) detail.resize(1800);
  return detail;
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
    UploadPendingXAnimeImport();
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

bool CloudClient::UploadNativeMonitor(const std::string& jsonBody) {
  try {
    const auto response =
        Request(L"POST", L"/v1/native-monitor", deviceToken_, {}, jsonBody);
    if (response.status != 200) {
      log_.Warn(L"Native monitor returned HTTP " + std::to_wstring(response.status));
      return false;
    }
    return true;
  } catch (const std::exception& error) {
    log_.Warn(L"Native monitor upload failed: " + Utf8ToWide(error.what()));
    return false;
  } catch (...) {
    log_.Warn(L"Native monitor upload failed with an unknown exception");
    return false;
  }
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

bool CloudClient::ImportTwivideoUrls(const std::vector<std::wstring>& urls) {
  std::lock_guard pendingLock(pendingTwivideoImportMutex_);
  const fs::path diagnosticPath = dataDir_ / L"webview2-twivideo" / L"twivideo-collector.log";
  if (deviceToken_.empty() || urls.empty() || urls.size() > 200) {
    AppendTwivideoDiagnostic(diagnosticPath, L"cloud queue rejected payload: missing device token or invalid final URL count");
    return false;
  }
  AppendTwivideoDiagnostic(diagnosticPath, L"cloud queue requested final video URLs=" + std::to_wstring(urls.size()));
  try {
    std::string body = "{\"sourceUrl\":\"https://twivideo.net/?trending\",\"urls\":[";
    bool first = true;
    for (const auto& url : urls) {
      if (url.empty() || url.size() > 4096) continue;
      if (!first) body.push_back(',');
      first = false;
      body += WideToUtf8(JsonQuote(url));
    }
    body += "]}";
    const fs::path pendingPath = dataDir_ / L"twivideo-import-pending.json";
    if (fs::exists(pendingPath)) {
      const auto pendingText = ReadTextFile(pendingPath);
      if (pendingText) {
        try {
          const auto pendingObject = JsonValue::Parse(Utf8ToWide(*pendingText)).GetObject();
          if (pendingObject.HasKey(L"apiUrls") &&
              pendingObject.GetNamedValue(L"apiUrls").ValueType() == JsonValueType::Array &&
              pendingObject.GetNamedArray(L"apiUrls").Size() > 0) {
            const bool hasFinalUrls = pendingObject.HasKey(L"urls") &&
                pendingObject.GetNamedValue(L"urls").ValueType() == JsonValueType::Array &&
                pendingObject.GetNamedArray(L"urls").Size() > 0;
            if (!hasFinalUrls && DeleteFileW(pendingPath.c_str())) {
              AppendTwivideoDiagnostic(diagnosticPath,
                  L"removed obsolete API-only pending payload from previous cloud-side resolver version");
            }
          }
        } catch (...) {
          // Preserve malformed or unrecognized pending data for diagnosis.
        }
      }
    }
    if (first || fs::exists(pendingPath)) {
      AppendTwivideoDiagnostic(diagnosticPath, first
          ? L"cloud queue had no valid final URLs after validation"
          : L"cloud queue already contains an earlier pending payload; new batch not overwritten");
      log_.Warn(L"Twivideo import is already pending or contains no valid URLs");
      return false;
    }
    if (!AtomicWriteText(pendingPath, body)) {
      AppendTwivideoDiagnostic(diagnosticPath, L"cloud queue failed to write pending payload");
      log_.Warn(L"Twivideo import could not be queued locally");
      return false;
    }
    AppendTwivideoDiagnostic(diagnosticPath, L"final URL batch saved to twivideo-import-pending.json");
    log_.Info(L"Twivideo import queued final_video_urls=" + std::to_wstring(urls.size()));
    RefreshNow();
    return true;
  } catch (const std::exception& error) {
    AppendTwivideoDiagnostic(diagnosticPath, L"cloud queue exception: " + Utf8ToWide(error.what()));
    log_.Warn(L"Twivideo import queue failed: " + Utf8ToWide(error.what()));
    return false;
  }
}

void CloudClient::UploadPendingTwivideoImport() {
  std::lock_guard pendingLock(pendingTwivideoImportMutex_);
  const fs::path pendingPath = dataDir_ / L"twivideo-import-pending.json";
  const auto body = ReadTextFile(pendingPath);
  if (!body || body->empty() || deviceToken_.empty()) return;
  const fs::path diagnosticPath = dataDir_ / L"webview2-twivideo" / L"twivideo-collector.log";
  AppendTwivideoDiagnostic(diagnosticPath, L"cloud upload attempt started");
  try {
    const std::wstring path = L"/v1/native/twivideo-import?deviceId=" + config_.deviceId;
    const auto response = Request(L"POST", path, deviceToken_, {}, *body);
    if (response.status == 200 || response.status == 202) {
      if (DeleteFileW(pendingPath.c_str())) {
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
    const std::wstring detail = DiagnosticResponseText(response.body);
    const std::wstring message = L"cloud upload returned HTTP " +
        std::to_wstring(response.status) + L"; response=" +
        (detail.empty() ? L"<empty response body>" : detail) +
        L"; pending payload retained";
    AppendTwivideoDiagnostic(diagnosticPath, message);
    log_.Warn(L"Twivideo import returned HTTP " + std::to_wstring(response.status) +
              L"; " + (detail.empty() ? L"response body empty" : detail) +
              L"; pending payload retained");
  } catch (const std::exception& error) {
    AppendTwivideoDiagnostic(diagnosticPath, L"cloud upload exception; pending payload retained: " + Utf8ToWide(error.what()));
    log_.Warn(L"Twivideo import upload failed; pending payload retained: " +
              Utf8ToWide(error.what()));
  }
}

bool CloudClient::ImportXAnimeUrls(const std::vector<std::wstring>& urls) {
  if (deviceToken_.empty()) {
    log_.Warn(L"X anime media import not queued: no device token urls=" +
              std::to_wstring(urls.size()));
    return false;
  }
  if (urls.empty() || urls.size() > 200) {
    log_.Warn(L"X anime media import not queued: invalid url count urls=" +
              std::to_wstring(urls.size()));
    return false;
  }
  try {
    std::string body = "{\"sourceUrl\":\"https://x.com/KaiyoYagi/media\",\"sourceAccount\":\"KaiyoYagi\",\"classification\":\"anime\",\"urls\":[";
    bool first = true;
    for (const auto& url : urls) {
      if (url.rfind(L"https://video.twimg.com/", 0) != 0 || url.size() > 4096) continue;
      if (!first) body.push_back(',');
      first = false;
      body += WideToUtf8(JsonQuote(url));
    }
    body += "]}";
    if (first) {
      log_.Warn(L"X anime media import not queued: no valid urls urls=" +
                std::to_wstring(urls.size()));
      return false;
    }
    const fs::path queueDir = dataDir_ / L"x-anime-import-queue";
    std::error_code error;
    fs::create_directories(queueDir, error);
    if (error) {
      log_.Warn(L"X anime media import not queued: queue directory unavailable");
      return false;
    }
    static std::atomic<uint64_t> sequence{0};
    const std::wstring fileName = L"batch-" + std::to_wstring(GetTickCount64()) +
        L"-" + std::to_wstring(sequence.fetch_add(1, std::memory_order_relaxed)) + L".json";
    const fs::path pendingPath = queueDir / fileName;
    if (!AtomicWriteText(pendingPath, body)) {
      log_.Warn(L"X anime media import not queued: atomic write failed");
      return false;
    }
    log_.Info(L"X anime media import queued final_video_urls=" + std::to_wstring(urls.size()));
    RefreshNow();
    return true;
  } catch (const std::exception& error) {
    log_.Warn(L"X anime media import queue failed: " + Utf8ToWide(error.what()));
    return false;
  }
}

void CloudClient::UploadPendingXAnimeImport() {
  std::lock_guard pendingLock(pendingXAnimeImportMutex_);
  if (deviceToken_.empty()) return;
  const fs::path queueDir = dataDir_ / L"x-anime-import-queue";
  std::error_code error;
  if (!fs::is_directory(queueDir, error) || error) return;
  std::vector<fs::path> queueFiles;
  for (fs::directory_iterator it(queueDir, error), end; !error && it != end; it.increment(error)) {
    std::error_code fileError;
    if (it->is_regular_file(fileError) && !fileError && it->path().extension() == L".json")
      queueFiles.push_back(it->path());
  }
  std::sort(queueFiles.begin(), queueFiles.end(),
            [](const fs::path& left, const fs::path& right) {
              return left.filename().wstring() < right.filename().wstring();
            });
  size_t processed = 0;
  for (const fs::path& pendingPath : queueFiles) {
    if (processed >= 64) break;
    const auto body = ReadTextFile(pendingPath);
    if (!body) continue;
    if (body->empty()) {
      ++processed;
      log_.Warn(L"X anime media import dropping empty queue file " +
                pendingPath.filename().wstring());
      DeleteFileW(pendingPath.c_str());
      continue;
    }
    ++processed;
    try {
      const std::wstring path = L"/v1/native/twivideo-import?deviceId=" + config_.deviceId;
      const auto response = Request(L"POST", path, deviceToken_, {}, *body);
      if (response.status == 200 || response.status == 202) {
        if (DeleteFileW(pendingPath.c_str()) || GetLastError() == ERROR_FILE_NOT_FOUND) {
          log_.Info(L"X anime media import uploaded to cloud");
        } else {
          log_.Warn(L"X anime import acknowledged but pending file could not be removed");
        }
      } else if (response.status == 400 || response.status == 413) {
        // Poison payload: the server will never accept this file, so drop it
        // instead of letting it block every later batch.
        const std::wstring detail = DiagnosticResponseText(response.body);
        log_.Warn(L"X anime media import dropping rejected queue file " +
                  pendingPath.filename().wstring() + L" HTTP " +
                  std::to_wstring(response.status) + L"; " +
                  (detail.empty() ? L"response body empty" : detail));
        DeleteFileW(pendingPath.c_str());
      } else {
        const std::wstring detail = DiagnosticResponseText(response.body);
        log_.Warn(L"X anime media import returned HTTP " +
                  std::to_wstring(response.status) + L"; " +
                  (detail.empty() ? L"response body empty" : detail));
        break;
      }
    } catch (const std::exception& errorValue) {
      log_.Warn(L"X anime media import upload failed: " + Utf8ToWide(errorValue.what()));
      break;
    }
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
