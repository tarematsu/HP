#include "app.h"
#include "app_error_dialog_recovery.h"
#include "web_renderer.h"
#include "cloud_config.h"
#include "power_saving_controller.h"
#include "native_media_schedule.h"
#include "onward_pause.h"
#include "version.h"

namespace hp {
namespace {
constexpr wchar_t kWindowClass[] = L"HomePanelNativeWindow";
constexpr wchar_t kTwivideoStatusWindowClass[] = L"HomePanelTwivideoStatusWindow";
constexpr uint32_t kFastTickMs = 2000;
constexpr int64_t kErrorDialogCheckIntervalMs = 2 * 60'000;
constexpr int64_t kErrorDialogRestartCooldownMs = 10LL * 60LL * 1000LL;
// Windows can combine non-urgent App deadline wakeups with existing system
// timer activity. Urgent/sub-second callbacks stay exact.
constexpr ULONG kAppTimerToleranceMs = 100;
constexpr uint32_t kMaxAppTimerMs = 24U * 60U * 60U * 1000U;
struct RestartWindow {
  int startHour;
  int startMinute;
};

constexpr std::array<RestartWindow, 4> kRestartWindows{{
    {6, 0},
    {12, 0},
    {18, 0},
    {22, 0},
}};
constexpr int64_t kRestartWindowDurationMs = 60LL * 60LL * 1000LL;
constexpr int64_t kDayMs = 24LL * 60LL * 60LL * 1000LL;
constexpr uint64_t kRestartHashOffset = 1469598103934665603ULL;
constexpr uint64_t kRestartHashPrime = 1099511628211ULL;
constexpr int64_t kPostRestartClickDelayMs = 1'500;
constexpr wchar_t kStationheadOzekiProfile[] = L"spotify-v2-6";
constexpr std::array<const wchar_t*, 5> kStationheadPeerProfiles{
    L"spotify-v2-1",
    L"spotify-v2-2",
    L"spotify-v2-3",
    L"spotify-v2-4",
    L"spotify-v2-5",
};

uint32_t NextDelayFromDeadline(int64_t now, int64_t deadline, uint32_t fallbackMs) {
  if (deadline <= 0) return fallbackMs;
  if (deadline <= now) return 1;
  const int64_t delta = deadline - now;
  return static_cast<uint32_t>(std::clamp<int64_t>(delta, 1, fallbackMs));
}

int64_t LocalMillisecondsOfDay(const SYSTEMTIME& value) {
  return (((static_cast<int64_t>(value.wHour) * 60 + value.wMinute) * 60 + value.wSecond) * 1000) +
      value.wMilliseconds;
}

void MixRestartHash(uint64_t& hash, uint64_t value) {
  for (int byte = 0; byte < 8; ++byte) {
    hash ^= value & 0xff;
    hash *= kRestartHashPrime;
    value >>= 8;
  }
}

LRESULT CALLBACK TwivideoStatusWindowProc(HWND hwnd, UINT message, WPARAM wParam, LPARAM lParam) {
  if (message == WM_NCHITTEST) return HTTRANSPARENT;
  if (message == WM_MOUSEACTIVATE) return MA_NOACTIVATE;
  if (message == WM_ERASEBKGND) return 1;
  if (message == WM_PAINT) {
    PAINTSTRUCT paint{};
    HDC dc = BeginPaint(hwnd, &paint);
    if (dc) {
      RECT bounds{};
      GetClientRect(hwnd, &bounds);
      HBRUSH background = CreateSolidBrush(RGB(8, 12, 18));
      HPEN border = CreatePen(PS_SOLID, 1, RGB(76, 91, 108));
      HGDIOBJ oldBrush = SelectObject(dc, background);
      HGDIOBJ oldPen = SelectObject(dc, border);
      RoundRect(dc, bounds.left, bounds.top, bounds.right, bounds.bottom, 10, 10);
      SelectObject(dc, oldBrush);
      SelectObject(dc, oldPen);
      DeleteObject(background);
      DeleteObject(border);
      wchar_t buffer[1024]{};
      GetWindowTextW(hwnd, buffer, static_cast<int>(_countof(buffer)));
      std::wstring text = L"TwiVideo 収集状況\n" + std::wstring(buffer);
      const int dpi = GetDeviceCaps(dc, LOGPIXELSY);
      HFONT font = CreateFontW(-MulDiv(10, dpi > 0 ? dpi : 96, 72),
          0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
          OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY,
          DEFAULT_PITCH | FF_DONTCARE, L"Segoe UI");
      HGDIOBJ oldFont = SelectObject(dc, font);
      SetBkMode(dc, TRANSPARENT);
      SetTextColor(dc, RGB(245, 248, 252));
      RECT textBounds{12, 8, bounds.right - 12, bounds.bottom - 8};
      DrawTextW(dc, text.c_str(), static_cast<int>(text.size()), &textBounds,
                DT_LEFT | DT_VCENTER | DT_WORDBREAK | DT_NOPREFIX);
      SelectObject(dc, oldFont);
      DeleteObject(font);
      EndPaint(hwnd, &paint);
    }
    return 0;
  }
  return DefWindowProcW(hwnd, message, wParam, lParam);
}

bool RegisterTwivideoStatusWindowClass(HINSTANCE instance) {
  WNDCLASSEXW windowClass{sizeof(windowClass)};
  windowClass.lpfnWndProc = TwivideoStatusWindowProc;
  windowClass.hInstance = instance;
  windowClass.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  windowClass.lpszClassName = kTwivideoStatusWindowClass;
  return RegisterClassExW(&windowClass) != 0 || GetLastError() == ERROR_CLASS_ALREADY_EXISTS;
}

uint64_t StableRestartHash(const SYSTEMTIME& date, size_t windowIndex) {
  uint64_t hash = kRestartHashOffset;
  MixRestartHash(hash, date.wYear);
  MixRestartHash(hash, date.wMonth);
  MixRestartHash(hash, date.wDay);
  MixRestartHash(hash, windowIndex);

  wchar_t computerName[256]{};
  DWORD length = static_cast<DWORD>(_countof(computerName));
  if (GetComputerNameW(computerName, &length)) {
    for (DWORD index = 0; index < length; ++index) {
      MixRestartHash(hash, static_cast<uint64_t>(computerName[index]));
    }
  }
  return hash;
}

int64_t RestartTargetMillisecondsOfDay(const SYSTEMTIME& date, size_t windowIndex) {
  const RestartWindow& window = kRestartWindows[windowIndex];
  const int64_t startMs =
      (static_cast<int64_t>(window.startHour) * 60 + window.startMinute) * 60 * 1000;
  const int64_t jitterMs = static_cast<int64_t>(
      StableRestartHash(date, windowIndex) % static_cast<uint64_t>(kRestartWindowDurationMs));
  return startMs + jitterMs;
}

SYSTEMTIME NextCalendarDay(SYSTEMTIME date) {
  date.wHour = 0;
  date.wMinute = 0;
  date.wSecond = 0;
  date.wMilliseconds = 0;

  FILETIME fileTime{};
  if (!SystemTimeToFileTime(&date, &fileTime)) return date;
  ULARGE_INTEGER ticks{};
  ticks.LowPart = fileTime.dwLowDateTime;
  ticks.HighPart = fileTime.dwHighDateTime;
  ticks.QuadPart += 24ULL * 60ULL * 60ULL * 10'000'000ULL;
  fileTime.dwLowDateTime = ticks.LowPart;
  fileTime.dwHighDateTime = ticks.HighPart;

  SYSTEMTIME next = date;
  if (!FileTimeToSystemTime(&fileTime, &next)) return date;
  return next;
}

int64_t MillisecondsUntilNextRandomizedRestart() {
  SYSTEMTIME local{};
  GetLocalTime(&local);
  const int64_t nowOfDayMs = LocalMillisecondsOfDay(local);

  for (size_t index = 0; index < kRestartWindows.size(); ++index) {
    const int64_t targetMs = RestartTargetMillisecondsOfDay(local, index);
    if (targetMs >= nowOfDayMs) return targetMs - nowOfDayMs;
  }

  const SYSTEMTIME tomorrow = NextCalendarDay(local);
  return kDayMs - nowOfDayMs + RestartTargetMillisecondsOfDay(tomorrow, 0);
}

}

App::App(HINSTANCE instance, bool postRestartClick)
    : instance_(instance), postRestartClickPending_(postRestartClick) {
  current_ = this;
}

App::~App() {
  StopServices();
  if (mutex_) CloseHandle(mutex_);
  current_ = nullptr;
}

App* App::Current() { return current_; }

int App::Run(int showCommand) {
  mutex_ = CreateMutexW(nullptr, TRUE, kMutexName);
  if (!mutex_ || GetLastError() == ERROR_ALREADY_EXISTS) return 0;
  InitializePaths();
  logger_ = std::make_unique<Logger>(dataDir_ / L"homepanel.log", 2 * 1024 * 1024, 3);
  logger_->Info(L"HomePanel starting version " + std::wstring(kVersion));
  CreateMainWindow(showCommand);
  StartServices();
  MSG message{};
  int getMessageResult = 0;
  while ((getMessageResult = GetMessageW(&message, nullptr, 0, 0)) > 0) {
    TranslateMessage(&message);
    DispatchMessageW(&message);
  }
  exitCode_ = getMessageResult < 0 ? 1 : static_cast<int>(message.wParam);
  logger_->Info(L"HomePanel exiting code " + std::to_wstring(exitCode_));
  return exitCode_;
}

void App::InitializePaths() {
  wchar_t executable[MAX_PATH * 4]{};
  GetModuleFileNameW(nullptr, executable, _countof(executable));
  rootDir_ = fs::path(executable).parent_path();
  dataDir_ = rootDir_ / L"data";
  fs::create_directories(dataDir_);
  const fs::path settings = dataDir_ / L"settings.json";
  if (!fs::exists(settings) && fs::exists(rootDir_ / L"config.example.json")) {
    std::error_code ignored;
    fs::copy_file(rootDir_ / L"config.example.json", settings, fs::copy_options::skip_existing, ignored);
  }
  config_ = LoadConfig(settings);
  stationheadEnabled_ = LoadStationheadEnabled(dataDir_ / L"stationhead-enabled.txt");
  ApplyCloudConfig(config_, dataDir_ / L"device-config.json");
}

void App::CreateMainWindow(int showCommand) {
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  WNDCLASSEXW windowClass{sizeof(windowClass)};
  windowClass.style = CS_HREDRAW | CS_VREDRAW;
  windowClass.lpfnWndProc = WindowProc;
  windowClass.hInstance = instance_;
  windowClass.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  // Keep the initial hidden HWND unpainted until Renderer installs the real
  // dashboard background. A BLACK_BRUSH here can become the first DWM frame
  // before child panels have produced their initial paint.
  windowClass.hbrBackground = nullptr;
  windowClass.lpszClassName = kWindowClass;
  if (!RegisterClassExW(&windowClass) && GetLastError() != ERROR_ALREADY_EXISTS) {
    ThrowIfFailed(HRESULT_FROM_WIN32(GetLastError()), "RegisterClassEx");
  }
  RECT bounds{0, 0, config_.screenWidth, config_.screenHeight};
  HMONITOR monitor = MonitorFromPoint(POINT{0, 0}, MONITOR_DEFAULTTOPRIMARY);
  MONITORINFO info{sizeof(info)};
  if (GetMonitorInfoW(monitor, &info)) bounds = info.rcMonitor;
  window_ = CreateWindowExW(WS_EX_APPWINDOW, kWindowClass, kAppName, WS_POPUP | WS_CLIPCHILDREN,
                            bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top,
                            nullptr, nullptr, instance_, this);
  if (!window_) {
    const DWORD primaryError = GetLastError();
    window_ = CreateWindowExW(0, kWindowClass, kAppName, WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
                              CW_USEDEFAULT, CW_USEDEFAULT, config_.screenWidth, config_.screenHeight,
                              nullptr, nullptr, instance_, this);
    if (window_ && logger_) {
      std::wostringstream text;
      text << L"CreateWindowEx fallback succeeded after popup window failed: " << primaryError;
      logger_->Warn(text.str());
    }
  }
  if (!window_) {
    const DWORD error = GetLastError();
    throw std::runtime_error("CreateWindowEx failed (" + std::to_string(error) + ")");
  }
  PowerSavingController::SetStationheadFeatureEnabled(stationheadEnabled_);
  PowerSavingController::AttachCurrent(window_);
  startupShowCommand_ = showCommand == SW_HIDE ? SW_SHOW : showCommand;
}

void App::InitializeStationheadServices() {
  if (!stationheadEnabled_ || stationhead_) return;
  const fs::path stationheadUserData = dataDir_ / L"webview2-youtube-mv";
  for (size_t i = 0; i < stationheadPeers_.size(); ++i) {
    auto player = std::make_unique<StationheadPlayer>(
        window_, config_.stationhead, stationheadUserData, *logger_);
    player->ReuseWebViewProfile(kStationheadPeerProfiles[i]);
    stationheadPeers_[i] = std::move(player);
    stationheadPeers_[i]->SetAudioMuted(true);
    stationheadPeers_[i]->SetForegroundAllowed(false);
  }

  auto stationheadPlayer = std::make_unique<StationheadPlayer>(
      window_, config_.stationhead, stationheadUserData, *logger_);
  stationheadPlayer->ReuseWebViewProfile(kStationheadOzekiProfile);
  stationhead_ = std::move(stationheadPlayer);
  stationhead_->SetAudioMuted(stationheadAudioMuted_);
  stationhead_->SetForegroundAllowed(false);
  logger_->Info(
      L"Six Stationhead windows prepared with existing spotify-v2-1 through spotify-v2-6 WebView2 profiles");

}

void App::StartServices() {
  renderer_ = std::make_unique<Renderer>(window_, config_.screenWidth, config_.screenHeight);
  if (!renderer_->LoadDashboard(dataDir_ / L"dashboard.json")) {
    logger_->Warn(L"No valid dashboard cache; local layers will remain available");
  }

  const fs::path stationheadUserData = dataDir_ / L"webview2-youtube-mv";
  stationheadLeaderboardCollector_ =
      std::make_unique<StationheadLeaderboardCollector>(
          window_, stationheadUserData, kStationheadOzekiProfile, *logger_);
  if (stationheadEnabled_) InitializeStationheadServices();

  startupAt_ = UnixMillis();
  stationheadStartupAt_ = startupAt_;
  nextScheduledRestartAt_ = startupAt_ + MillisecondsUntilNextRandomizedRestart();

  // Stage 1: initialize the native dashboard and YouTube/MV WebView immediately.
  // Every Stationhead window uses the former six media profiles and starts at a
  // fixed 30-second offset. No readiness confirmation gates the next launch.
  renderer_->Initialize();
  rendererStarted_ = true;
  RECT client{};
  if (GetClientRect(window_, &client) && client.right > client.left && client.bottom > client.top) {
    renderer_->Resize(client.right - client.left, client.bottom - client.top);
  }
  LayoutWorkspace();
  renderer_->TickNativePanels(startupAt_);
  logger_->Info(L"YouTube/native dashboard started; Stationhead #1..#6 launch at +30s intervals through +180s");

  // The top-level HWND is still hidden. Prime both the parent background and
  // every visible child panel before allowing DWM to expose the window. This
  // prevents the creation-time surface from flashing ahead of the dashboard.
  renderer_->Render();
  RedrawWindow(window_, nullptr, nullptr,
               RDW_INVALIDATE | RDW_UPDATENOW | RDW_ALLCHILDREN);
  ShowWindow(window_, startupShowCommand_);
  UpdateWindow(window_);
  if (RegisterTwivideoStatusWindowClass(instance_)) {
    twivideoStatusWindow_ = CreateWindowExW(WS_EX_NOACTIVATE,
        kTwivideoStatusWindowClass, L"", WS_CHILD, 0, 0, 320, 88,
        window_, nullptr, instance_, nullptr);
  }
  if (!twivideoStatusWindow_) logger_->Warn(L"TwiVideo status overlay could not be created");
  ScheduleNextTick(kFastTickMs);
  if (postRestartClickPending_) {
    postRestartClickAt_ = UnixMillis() + kPostRestartClickDelayMs;
    ScheduleNextTick(static_cast<uint32_t>(kPostRestartClickDelayMs));
  }

  const std::wstring deviceToken = LoadProtectedToken(dataDir_ / L"device-token.dat", L"HOMEPANEL_DEVICE_TOKEN");
  const std::wstring actionToken = LoadProtectedToken(dataDir_ / L"action-token.dat", L"HOMEPANEL_ACTION_TOKEN");
  cloud_ = std::make_unique<CloudClient>(window_, config_, dataDir_, deviceToken, actionToken, *logger_);
  sensors_ = std::make_unique<SensorHub>(window_, config_, dataDir_, *logger_);
  sensors_->Start();
  cloud_->Start();
  cloudStarted_ = true;
  twivideoCollector_ = std::make_unique<TwivideoCollector>(
      window_, dataDir_ / L"webview2-twivideo", *cloud_, *logger_,
      [this](const std::wstring& text, bool visible) {
        UpdateTwivideoStatus(text, visible);
      });
  twivideoCollector_->SetBounds(workspaceBounds_);
  twivideoCollector_->Start(startupAt_);

  LoadAirHistory();
  const SensorSnapshot sensors = sensors_->Snapshot();
  renderer_->UpdateSensors(sensors);
  UpdateAirHistory(sensors);
  lastTelemetryAt_ = startupAt_;
  InvalidateAll();
}

void App::StartDeferredServices(int64_t now) {
  if (!rendererStarted_) {
    renderer_->Initialize();
    rendererStarted_ = true;
    LayoutWorkspace();
    renderer_->TickNativePanels(now);
    InvalidateAll();
    logger_->Warn(L"Native dashboard/YouTube started by deferred recovery");
  }

  if (stationheadLeaderboardCollector_ && !stationheadLeaderboardCollectorStarted_) {
    stationheadLeaderboardCollector_->Start(now);
    stationheadLeaderboardCollectorStarted_ = true;
    logger_->Info(L"Stationhead leaderboard collector started independently of playback windows");
  }

  if (stationheadEnabled_) {
  // Former Spotify slots now run the exact Stationhead lifecycle while retaining
  // their original WebView2 profiles, cookies and Spotify authentication state.
  for (size_t i = 0; i < stationheadPeers_.size(); ++i) {
    if (stationheadPeerStarted_[i] || !stationheadPeers_[i]) continue;
    const int64_t launchAt =
        kMediaStartupStageDelayMs * static_cast<int64_t>(i + 1);
    if (now - stationheadStartupAt_ < launchAt) continue;
    stationheadPeers_[i]->Start();
    stationheadPeerStarted_[i] = true;
    stationheadPeers_[i]->SetAudioMuted(true);
    MarkStationheadPlacementDirty();
    logger_->Info(
        L"Stationhead peer #" + std::to_wstring(i + 1) +
        L" launch issued at +" + std::to_wstring((i + 1) * 30) + L" seconds");
  }

  // The preserved ozeki profile remains the sixth Stationhead window.
  if (!stationheadStarted_ && stationhead_ &&
      now - stationheadStartupAt_ >= kMediaStartupStageDelayMs * 6) {
    stationhead_->Start();
    stationheadStarted_ = true;
    stationhead_->SetAudioMuted(stationheadAudioMuted_);
    MarkStationheadPlacementDirty();
    logger_->Info(L"Stationhead #6 launch issued at +180 seconds");
  }
  ApplyStationheadWindowPlacement();
  }

  if (!cloudStarted_ && cloud_) {
    cloud_->Start();
    cloudStarted_ = true;
  }

  if (!startupUpdateScheduled_ && cloudStarted_ && now - startupAt_ >= 60'000) {
    startupUpdateScheduled_ = true;
    CheckForUpdateAsync(false);
    logger_->Info(L"Background update check started after startup-critical work");
  }
}

void App::StopStationheadServices() {
  for (size_t i = 0; i < stationheadPeers_.size(); ++i) {
    if (stationheadPeerStarted_[i] && stationheadPeers_[i]) {
      stationheadPeers_[i]->Stop();
    }
    stationheadPeerStarted_[i] = false;
  }
  if (stationheadStarted_ && stationhead_) stationhead_->Stop();
  stationheadStarted_ = false;
  for (auto& peer : stationheadPeers_) peer.reset();
  stationhead_.reset();
  lastStationheadForegroundOwner_ = -1;
  placedBounds_ = {};
  stationheadPlacementDirty_ = false;
}

void App::StopServices() {
  if (window_) KillTimer(window_, kCentralTimer);
  nextAppTickAt_ = 0;
  StopStationheadServices();
  if (stationheadLeaderboardCollectorStarted_ && stationheadLeaderboardCollector_) {
    stationheadLeaderboardCollector_->Stop();
  }
  stationheadLeaderboardCollectorStarted_ = false;
  stationheadLeaderboardCollector_.reset();
  if (twivideoCollector_) twivideoCollector_->Stop();
  twivideoCollector_.reset();
  if (twivideoStatusWindow_ && IsWindow(twivideoStatusWindow_)) DestroyWindow(twivideoStatusWindow_);
  twivideoStatusWindow_ = nullptr;
  if (cloud_) cloud_->Stop();
  if (sensors_) sensors_->Stop();
  if (telemetryThread_.joinable()) telemetryThread_.join();
  if (updateThread_.joinable()) updateThread_.join();
  cloud_.reset();
  sensors_.reset();
  renderer_.reset();
}

void App::Tick() {
  const int64_t now = UnixMillis();
  if (OnwardPaused()) {
    // Onward pause: no restart, collectors, telemetry or media work.
    // The overlay button remains live so the user can resume.
    ScheduleNextTick(60'000);
    return;
  }

  if (nextScheduledRestartAt_ > 0 && now >= nextScheduledRestartAt_) {
    logger_->Info(L"Scheduled randomized local restart requested");
    exitCode_ = kScheduledRestartExitCode;
    DestroyWindow(window_);
    return;
  }

  // A native fatal dialog can block the WebView2 runtime without crashing the
  // parent. Require the same visible Windows error dialog on two 2-minute checks,
  // then use the regular graceful shutdown/relaunch path. A recovery launch
  // has a 10-minute cooldown to avoid a rapid restart loop.
  if (now >= nextErrorDialogCheckAt_) {
    nextErrorDialogCheckAt_ = now + kErrorDialogCheckIntervalMs;
    if (!IsErrorDialogRestartLaunch() ||
        now - startupAt_ >= kErrorDialogRestartCooldownMs) {
      const std::wstring dialog = FindHomePanelErrorDialog();
      if (dialog.empty()) {
        lastErrorDialogTitle_.clear();
        errorDialogConfirmations_ = 0;
      } else if (dialog == lastErrorDialogTitle_) {
        ++errorDialogConfirmations_;
      } else {
        lastErrorDialogTitle_ = dialog;
        errorDialogConfirmations_ = 1;
      }
      if (errorDialogConfirmations_ >= 2) {
        logger_->Error(L"Native error dialog detected; restarting without X: " +
                       lastErrorDialogTitle_);
        exitCode_ = kErrorDialogRestartExitCode;
        DestroyWindow(window_);
        return;
      }
    }
  }

  if (postRestartClickPending_ && postRestartClickAt_ > 0 && now >= postRestartClickAt_) {
    PerformPostRestartClick();
    postRestartClickPending_ = false;
    postRestartClickAt_ = 0;
  }

  if (!renderer_ || !sensors_ || !cloud_) return;
  StartDeferredServices(now);

  std::array<bool, kStationheadPeerCount> peerNeedsFastTick{};
  for (size_t i = 0; i < stationheadPeers_.size(); ++i) {
    if (!stationheadPeerStarted_[i] || !stationheadPeers_[i]) continue;
    stationheadPeers_[i]->Tick(now);
    peerNeedsFastTick[i] = stationheadPeers_[i]->NeedsFastTick();
  }

  bool primaryNeedsFastTick = false;
  if (stationheadStarted_ && stationhead_) {
    stationhead_->Tick(now);
    primaryNeedsFastTick = stationhead_->NeedsFastTick();
  }
  if (stationheadLeaderboardCollectorStarted_ && stationheadLeaderboardCollector_) {
    stationheadLeaderboardCollector_->Tick(now);
  }
  if (twivideoCollector_) twivideoCollector_->Tick(now);

  // Exactly one Stationhead may own an operational foreground surface at once.
  // Lower window numbers win so simultaneous auth/audio-recovery requests do not
  // repeatedly steal z-order and keyboard focus from one another.
  int foregroundOwner = -1;
  for (size_t i = 0; i < stationheadPeers_.size(); ++i) {
    if (!stationheadPeerStarted_[i] || !stationheadPeers_[i]) continue;
    if (stationheadPeers_[i]->ForegroundRequested()) {
      foregroundOwner = static_cast<int>(i);
      break;
    }
  }
  if (foregroundOwner < 0 && stationheadStarted_ && stationhead_ &&
      stationhead_->ForegroundRequested()) {
    foregroundOwner = static_cast<int>(kStationheadPeerCount);
  }

  if (foregroundOwner != lastStationheadForegroundOwner_) {
    // Revoke every loser before granting the winner. A stable owner already
    // has the correct permission; reapplying six unchanged flags on each
    // two-second recovery tick performs unnecessary native window work.
    for (size_t i = 0; i < stationheadPeers_.size(); ++i) {
      if (stationheadPeers_[i] && static_cast<int>(i) != foregroundOwner) {
        stationheadPeers_[i]->SetForegroundAllowed(false);
      }
    }
    if (stationhead_ && foregroundOwner != static_cast<int>(kStationheadPeerCount)) {
      stationhead_->SetForegroundAllowed(false);
    }
    if (foregroundOwner >= 0 &&
        foregroundOwner < static_cast<int>(kStationheadPeerCount)) {
      stationheadPeers_[static_cast<size_t>(foregroundOwner)]->SetForegroundAllowed(true);
    } else if (foregroundOwner == static_cast<int>(kStationheadPeerCount) && stationhead_) {
      stationhead_->SetForegroundAllowed(true);
    }
    lastStationheadForegroundOwner_ = foregroundOwner;
  }

  ApplyStationheadWindowPlacement();
  if (twivideoStatusWindow_ && IsWindow(twivideoStatusWindow_) &&
      IsWindowVisible(twivideoStatusWindow_)) {
    SetWindowPos(twivideoStatusWindow_, HWND_TOP, 0, 0, 0, 0,
        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
  }

  const int64_t telemetryIntervalMs =
      static_cast<int64_t>(std::max(1, config_.telemetryMinutes)) * 60'000;
  if (cloudStarted_ && now - lastTelemetryAt_ >= telemetryIntervalMs) {
    lastTelemetryAt_ = now;
    SendTelemetryAsync();
  }
  if (toastUntil_ && now >= toastUntil_) {
    toastUntil_ = 0;
    toastText_.clear();
  }

  uint32_t nextTickMs = kMaxAppTimerMs;
  if (stationheadEnabled_) {
  for (size_t i = 0; i < stationheadPeers_.size(); ++i) {
    if (!stationheadPeerStarted_[i]) {
      nextTickMs = std::min(
          nextTickMs,
          NextDelayFromDeadline(
              now,
              stationheadStartupAt_ + kMediaStartupStageDelayMs * static_cast<int64_t>(i + 1),
              kMaxAppTimerMs));
      continue;
    }
    if (!stationheadPeers_[i]) continue;
    if (peerNeedsFastTick[i]) {
      nextTickMs = std::min(nextTickMs, kFastTickMs);
    } else {
      nextTickMs = std::min(
          nextTickMs,
          NextDelayFromDeadline(
              now, stationheadPeers_[i]->NextWakeAt(), kMaxAppTimerMs));
    }
  }
  if (!stationheadStarted_) {
    nextTickMs = std::min(
        nextTickMs,
        NextDelayFromDeadline(
            now, stationheadStartupAt_ + static_cast<int64_t>(kMediaStartupStageDelayMs * 6),
            kMaxAppTimerMs));
  }
  }
  if (!startupUpdateScheduled_ && cloudStarted_) {
    nextTickMs = std::min(
        nextTickMs,
        NextDelayFromDeadline(now, startupAt_ + 60'000, kMaxAppTimerMs));
  }
  if (cloudStarted_) {
    nextTickMs = std::min(
        nextTickMs,
        NextDelayFromDeadline(
            now, lastTelemetryAt_ + telemetryIntervalMs, kMaxAppTimerMs));
  }
  if (stationheadStarted_ && stationhead_) {
    // Until Stationhead has established audio, keep the App scheduler alive at
    // the fast cadence even while the WebView stays behind the dashboard. This
    // makes Start Listening retries independent of monitor foreground wakes.
    if (primaryNeedsFastTick) {
      nextTickMs = std::min(nextTickMs, kFastTickMs);
    } else {
      nextTickMs = std::min(
          nextTickMs,
          NextDelayFromDeadline(now, stationhead_->NextWakeAt(), kMaxAppTimerMs));
    }
  }
  if (stationheadLeaderboardCollectorStarted_ && stationheadLeaderboardCollector_) {
    nextTickMs = std::min(
        nextTickMs,
        NextDelayFromDeadline(
            now, stationheadLeaderboardCollector_->NextWakeAt(), kMaxAppTimerMs));
  }
  if (twivideoCollector_) {
    nextTickMs = std::min(
        nextTickMs,
        NextDelayFromDeadline(now, twivideoCollector_->NextWakeAt(), kMaxAppTimerMs));
  }
  if (toastUntil_ > 0) {
    nextTickMs = std::min(
        nextTickMs,
        NextDelayFromDeadline(now, toastUntil_, kMaxAppTimerMs));
  }
  if (nextScheduledRestartAt_ > 0) {
    nextTickMs = std::min(
        nextTickMs,
        NextDelayFromDeadline(now, nextScheduledRestartAt_, kMaxAppTimerMs));
  }
  nextTickMs = std::min(
      nextTickMs,
      NextDelayFromDeadline(now, nextErrorDialogCheckAt_, kMaxAppTimerMs));
  if (postRestartClickPending_ && postRestartClickAt_ > 0) {
    nextTickMs = std::min(
        nextTickMs,
        NextDelayFromDeadline(now, postRestartClickAt_, kMaxAppTimerMs));
  }
  ScheduleNextTick(nextTickMs);
}

void App::PerformPostRestartClick() {
  if (!window_ || !IsWindow(window_)) return;

  ShowWindow(window_, SW_SHOW);
  SetForegroundWindow(window_);
  SetActiveWindow(window_);
  SetFocus(window_);

  RECT client{};
  if (!GetClientRect(window_, &client) || client.right <= client.left || client.bottom <= client.top) {
    logger_->Warn(L"Post-restart focus applied, but click skipped because client bounds were unavailable");
    return;
  }

  const LONG width = client.right - client.left;
  const LONG height = client.bottom - client.top;
  const std::array<POINT, 8> candidates{{
      {4, 4},
      {width - 5, 4},
      {4, height - 5},
      {width - 5, height - 5},
      {width / 2, 4},
      {4, height / 2},
      {width - 5, height / 2},
      {width / 2, height - 5},
  }};

  POINT clickPoint{4, 4};
  bool foundDirectSurface = false;
  for (POINT candidate : candidates) {
    if (candidate.x < 0 || candidate.y < 0 || candidate.x >= width || candidate.y >= height) continue;
    POINT screenPoint = candidate;
    if (!ClientToScreen(window_, &screenPoint)) continue;
    if (WindowFromPoint(screenPoint) == window_) {
      clickPoint = screenPoint;
      foundDirectSurface = true;
      break;
    }
  }
  if (!foundDirectSurface) {
    clickPoint = POINT{4, 4};
    if (!ClientToScreen(window_, &clickPoint)) return;
  }

  if (!SetCursorPos(clickPoint.x, clickPoint.y)) {
    logger_->Warn(L"Post-restart focus applied, but cursor placement failed");
    return;
  }

  INPUT inputs[2]{};
  inputs[0].type = INPUT_MOUSE;
  inputs[0].mi.dwFlags = MOUSEEVENTF_LEFTDOWN;
  inputs[1].type = INPUT_MOUSE;
  inputs[1].mi.dwFlags = MOUSEEVENTF_LEFTUP;
  constexpr UINT inputCount = static_cast<UINT>(_countof(inputs));
  const UINT sent = SendInput(inputCount, inputs, sizeof(INPUT));
  if (sent == inputCount) {
    logger_->Info(L"Post-restart dashboard click completed");
  } else {
    logger_->Warn(L"Post-restart dashboard click was not fully injected");
  }
}

void App::Draw() {
  PAINTSTRUCT paint{};
  HDC dc = BeginPaint(window_, &paint);
  if (dc && renderer_ && rendererStarted_) {
    renderer_->Render(dc, paint.rcPaint);
  }
  if (dc) EndPaint(window_, &paint);
}

void App::UpdateTwivideoStatus(const std::wstring& text, bool visible) {
  if (!twivideoStatusWindow_ || !IsWindow(twivideoStatusWindow_)) return;
  SetWindowTextW(twivideoStatusWindow_, text.c_str());
  if (!visible || text.empty()) {
    ShowWindow(twivideoStatusWindow_, SW_HIDE);
    return;
  }
  RECT client{};
  if (!GetClientRect(window_, &client)) return;
  const int width = std::max(220, std::min(340, static_cast<int>(client.right - client.left) - 24));
  const int height = 88;
  const int x = std::max(12, static_cast<int>(client.right) - width - 12);
  SetWindowPos(twivideoStatusWindow_, HWND_TOP, x, 12, width, height,
      SWP_NOACTIVATE | SWP_SHOWWINDOW);
  InvalidateRect(twivideoStatusWindow_, nullptr, FALSE);
}

void App::ShowToast(std::wstring message, int64_t durationMs, bool invalidate) {
  toastText_ = std::move(message);
  toastUntil_ = durationMs > 0 ? UnixMillis() + durationMs : 0;
  if (durationMs > 0) {
    ScheduleNextTick(static_cast<uint32_t>(std::clamp<int64_t>(
        durationMs, 1, kMaxAppTimerMs)));
  }
  if (invalidate) InvalidateAll();
}

void App::LayoutWorkspace() {
  if (!renderer_) return;
  RECT client{};
  GetClientRect(window_, &client);
  workspaceBounds_ = client;
  selectedTab_ = WorkspaceTab::Main;
  renderer_->SetBounds(workspaceBounds_);
  renderer_->SetVisible(rendererStarted_);
  if (twivideoCollector_) twivideoCollector_->SetBounds(workspaceBounds_);
  if (twivideoCollector_) UpdateTwivideoStatus(twivideoCollector_->StatusText(), twivideoCollector_->StatusVisible());
  MarkStationheadPlacementDirty();
  ApplyStationheadWindowPlacement();
  InvalidateAll();
}

void App::ApplyStationheadWindowPlacement() {
  if (!stationheadEnabled_ || selectedTab_ != WorkspaceTab::Main ||
      !stationheadPlacementDirty_) return;
  RECT bounds = workspaceBounds_;
  if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) return;
  if (EqualRect(&bounds, &placedBounds_)) {
    stationheadPlacementDirty_ = false;
  } else {
    placedBounds_ = bounds;
    stationheadPlacementDirty_ = false;
  }

  for (size_t i = 0; i < stationheadPeers_.size(); ++i) {
    if (!stationheadPeerStarted_[i] || !stationheadPeers_[i]) continue;
    stationheadPeers_[i]->SetBounds(bounds);
    stationheadPeers_[i]->RefreshVisibility();
  }
  if (stationheadStarted_ && stationhead_) {
    stationhead_->SetBounds(bounds);
    stationhead_->RefreshVisibility();
  }
}

void App::ScheduleNextTick(uint32_t milliseconds) {
  if (!window_) return;
  const uint32_t clamped = std::max<uint32_t>(1, milliseconds);
  const uint64_t nowTick = GetTickCount64();
  const uint64_t dueTick = nowTick > static_cast<uint64_t>(INT64_MAX) - clamped
      ? static_cast<uint64_t>(INT64_MAX)
      : nowTick + clamped;
  if (nextAppTickAt_ > static_cast<int64_t>(nowTick) &&
      static_cast<uint64_t>(nextAppTickAt_) <= dueTick) {
    return;
  }
  KillTimer(window_, kCentralTimer);
  // Keep immediate and sub-second recovery deadlines uncoalesced. The
  // two-second Stationhead recovery and longer idle deadlines can tolerate
  // a small OS-level wake delay without changing their polling intervals.
  UINT_PTR timer = 0;
  if (clamped >= kFastTickMs) {
    timer = SetCoalescableTimer(
        window_, kCentralTimer, clamped, nullptr, kAppTimerToleranceMs);
  }
  if (!timer) timer = SetTimer(window_, kCentralTimer, clamped, nullptr);
  nextAppTickAt_ = timer ? static_cast<int64_t>(dueTick) : 0;
}

void App::InvalidateAll() {
  ::InvalidateRect(window_, nullptr, FALSE);
}

void App::HandleAction(UiAction action) {
  const auto mutePeers = [this](int selectedPeer) {
    for (size_t i = 0; i < stationheadPeers_.size(); ++i) {
      if (stationheadPeers_[i]) {
        stationheadPeers_[i]->SetAudioMuted(
            selectedPeer < 0 || static_cast<int>(i) != selectedPeer);
      }
    }
  };

  switch (action) {
    case UiAction::AppUpdate:
      CheckForUpdateAsync(true);
      break;
    case UiAction::Restart:
      exitCode_ = kRestartExitCode;
      DestroyWindow(window_);
      break;
    case UiAction::StationheadFeatureToggle: {
      const bool enabled = !stationheadEnabled_;
      if (!SaveStationheadEnabled(dataDir_ / L"stationhead-enabled.txt", enabled)) {
        logger_->Warn(L"Could not persist Stationhead feature state");
        ShowToast(L"Stationhead設定を保存できません", 5000);
        break;
      }
      stationheadEnabled_ = enabled;
      PowerSavingController::SetStationheadFeatureEnabled(enabled);
      if (enabled) {
        stationheadAudioMuted_ = true;
        stationheadStartupAt_ = UnixMillis();
        InitializeStationheadServices();
      } else {
        StopStationheadServices();
      }
      logger_->Info(enabled ? L"Stationhead feature enabled"
                            : L"Stationhead feature disabled");
      ScheduleNextTick(1);
      break;
    }
    case UiAction::StationheadAudioToggle:
      if (stationheadEnabled_ && stationhead_) {
        stationheadAudioMuted_ = !stationheadAudioMuted_;
        if (!stationheadAudioMuted_) mutePeers(-1);
        stationhead_->SetAudioMuted(stationheadAudioMuted_);
      }
      break;
    case UiAction::StationheadAudioMute:
      stationheadAudioMuted_ = true;
      if (stationhead_) stationhead_->SetAudioMuted(true);
      mutePeers(-1);
      break;
    case UiAction::StationheadPeer1Audio:
    case UiAction::StationheadPeer2Audio:
    case UiAction::StationheadPeer3Audio:
    case UiAction::StationheadPeer4Audio:
    case UiAction::StationheadPeer5Audio: {
      if (!stationheadEnabled_) break;
      const int selectedPeer =
          static_cast<int>(action) - static_cast<int>(UiAction::StationheadPeer1Audio);
      stationheadAudioMuted_ = true;
      if (stationhead_) stationhead_->SetAudioMuted(true);
      mutePeers(selectedPeer);
      break;
    }
    case UiAction::OnwardToggle: {
      const bool paused = !OnwardPaused();
      SetOnwardPaused(paused);
      if (paused) {
        SetNativeMediaOnwardPaused(true);
        StopStationheadServices();
        if (stationheadLeaderboardCollectorStarted_ &&
            stationheadLeaderboardCollector_) {
          stationheadLeaderboardCollector_->Stop();
          stationheadLeaderboardCollectorStarted_ = false;
        }
        if (twivideoCollector_) twivideoCollector_->Stop();
        if (cloud_) cloud_->Stop();
        cloudStarted_ = false;
        if (sensors_) sensors_->Stop();
        logger_->Info(L"Onward pause: all communication and services stopped");
        ShowToast(L"Onward: 通信と全処理を一時停止中", 5000);
      } else {
        const int64_t now = UnixMillis();
        if (sensors_) sensors_->Start();
        if (cloud_) {
          cloud_->Start();
          cloudStarted_ = true;
        }
        if (twivideoCollector_) twivideoCollector_->Start(now);
        if (stationheadEnabled_) {
          stationheadAudioMuted_ = true;
          stationheadStartupAt_ = now;
          InitializeStationheadServices();
        }
        SetNativeMediaOnwardPaused(false);
        lastTelemetryAt_ = now;
        logger_->Info(L"Onward pause released: services resumed");
        ShowToast(L"Onward解除: 再開しました", 5000);
      }
      ScheduleNextTick(1);
      break;
    }
    case UiAction::None:
    default:
      break;
  }
}

void App::LogUnhandled(DWORD code, void* address) {
  if (logger_) {
    std::wostringstream text;
    text << L"Unhandled exception 0x" << std::hex << code << L" at " << address;
    logger_->Error(text.str());
  }
}
}  // namespace hp
