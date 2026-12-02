// Native WebView2 media host lifecycle, navigation and playback watchdogs.
// JPX option-price files are fetched and processed on this device. The CSV is
// passed only to this WebView instance; no option-chain data is relayed by Pages.
struct NativeExpectedMoveMessageState {
  std::mutex mutex;
  std::wstring payload;
  std::atomic<bool> inFlight{false};
  std::atomic<bool> enabled{false};
};

std::wstring NativeJsonQuote(std::wstring_view value) {
  std::wstring result;
  result.reserve(value.size() + 2);
  result.push_back(L'"');
  constexpr wchar_t kHex[] = L"0123456789abcdef";
  for (const wchar_t ch : value) {
    switch (ch) {
      case L'"': result.append(L"\\\""); break;
      case L'\\': result.append(L"\\\\"); break;
      case L'\b': result.append(L"\\b"); break;
      case L'\f': result.append(L"\\f"); break;
      case L'\n': result.append(L"\\n"); break;
      case L'\r': result.append(L"\\r"); break;
      case L'\t': result.append(L"\\t"); break;
      default:
        if (ch < 0x20) {
          result.append(L"\\u00");
          result.push_back(kHex[(ch >> 4) & 0x0f]);
          result.push_back(kHex[ch & 0x0f]);
        } else {
          result.push_back(ch);
        }
        break;
    }
  }
  result.push_back(L'"');
  return result;
}

bool NativeJpxDateAtOffset(unsigned daysBack, SYSTEMTIME* output) noexcept {
  if (!output) return false;
  SYSTEMTIME utc{};
  GetSystemTime(&utc);
  FILETIME fileTime{};
  if (!SystemTimeToFileTime(&utc, &fileTime)) return false;
  ULARGE_INTEGER ticks{};
  ticks.LowPart = fileTime.dwLowDateTime;
  ticks.HighPart = fileTime.dwHighDateTime;
  constexpr uint64_t kTicksPerHour = 36'000'000'000ULL;
  constexpr uint64_t kTicksPerDay = 24ULL * kTicksPerHour;
  constexpr uint64_t kJstOffset = 9ULL * kTicksPerHour;
  if (ticks.QuadPart > std::numeric_limits<uint64_t>::max() - kJstOffset) return false;
  ticks.QuadPart += kJstOffset;
  const uint64_t back = static_cast<uint64_t>(daysBack) * kTicksPerDay;
  if (ticks.QuadPart < back) return false;
  ticks.QuadPart -= back;
  fileTime.dwLowDateTime = ticks.LowPart;
  fileTime.dwHighDateTime = ticks.HighPart;
  return FileTimeToSystemTime(&fileTime, output) != FALSE;
}

std::wstring NativeJpxDateKey(const SYSTEMTIME& date) {
  const auto twoDigits = [](WORD value) {
    return value < 10 ? L"0" + std::to_wstring(value) : std::to_wstring(value);
  };
  return std::to_wstring(date.wYear) + twoDigits(date.wMonth) + twoDigits(date.wDay);
}

std::wstring NativeJpxDateLabel(const SYSTEMTIME& date) {
  const auto twoDigits = [](WORD value) {
    return value < 10 ? L"0" + std::to_wstring(value) : std::to_wstring(value);
  };
  return std::to_wstring(date.wYear) + L"-" + twoDigits(date.wMonth) + L"-" + twoDigits(date.wDay);
}

bool NativeFetchJpxExpectedMoveMessage(std::wstring* payload, std::wstring* failure) {
  if (!payload) return false;
  payload->clear();
  std::wstring lastError = L"JPX option file not found";
  for (unsigned offset = 0; offset <= 10; ++offset) {
    SYSTEMTIME date{};
    if (!NativeJpxDateAtOffset(offset, &date)) continue;
    if (date.wDayOfWeek == 0 || date.wDayOfWeek == 6) continue;
    const std::wstring dateKey = NativeJpxDateKey(date);
    const std::wstring url =
        L"https://www.jpx.co.jp/automation/markets/derivatives/option-price/files/ose" +
        dateKey + L"tp.csv";
    std::vector<uint8_t> bytes;
    std::wstring downloadError;
    if (!hp::WinHttpDownload(
            url, 8U * 1024U * 1024U, &bytes, nullptr, &downloadError,
            L"HomePanel/1.0",
            L"Referer: https://www.jpx.co.jp/markets/derivatives/option-price/\r\n"
            L"Accept: text/csv,text/plain,*/*\r\n")) {
      lastError = std::move(downloadError);
      continue;
    }
    if (bytes.empty() || bytes.size() > static_cast<size_t>(std::numeric_limits<int>::max())) {
      lastError = L"JPX option CSV size invalid";
      continue;
    }
    const int sourceLength = static_cast<int>(bytes.size());
    const int wideLength = MultiByteToWideChar(
        932, 0, reinterpret_cast<const char*>(bytes.data()), sourceLength,
        nullptr, 0);
    if (wideLength <= 0) {
      lastError = L"JPX Shift-JIS decode failed";
      continue;
    }
    std::wstring csv(static_cast<size_t>(wideLength), L'\0');
    if (MultiByteToWideChar(
            932, 0, reinterpret_cast<const char*>(bytes.data()), sourceLength,
            csv.data(), wideLength) != wideLength ||
        (csv.find(L"NK225E") == std::wstring::npos &&
         csv.find(L"NK225MWE") == std::wstring::npos)) {
      lastError = L"JPX CSV contains no Nikkei 225 option rows";
      continue;
    }
    *payload = L"{\"type\":\"jpx-options-csv\",\"sourceDate\":" +
        NativeJsonQuote(NativeJpxDateLabel(date)) + L",\"csv\":" +
        NativeJsonQuote(csv) + L"}";
    return true;
  }
  if (failure) *failure = std::move(lastError);
  return false;
}

class NativeMediaPanelHost final {
 public:
  explicit NativeMediaPanelHost(const fs::path& dataDir)
      : userDataFolder_(dataDir / L"webview2-youtube-mv"),
        alive_(std::make_shared<std::atomic<bool>>(true)) {
    chartMode_ = gNativeMediaChartMode;
  }

  void Attach(HWND hwnd) noexcept { hostWindow_ = hwnd; }

  bool IsChartMode() const noexcept { return chartMode_; }

  void SetChartMode(bool enabled) noexcept {
    if (chartMode_ == enabled) return;
    chartMode_ = enabled;
    if (expectedMoveState_) expectedMoveState_->enabled.store(enabled, std::memory_order_release);
    if (!enabled && hostWindow_ && IsWindow(hostWindow_)) {
      KillTimer(hostWindow_, kNativeMediaExpectedMoveTimer);
    }
    if (!webview_) return;
    StopYoutubeMonitors();
    StopTverPlaybackMonitor();
    StopNavigationRetry();
    startupXActive_ = false;
    if (hostWindow_ && IsWindow(hostWindow_)) KillTimer(hostWindow_, kNativeMediaPhaseTimer);
    if (chartMode_) {
      NavigateChart();
    } else {
      phase_ = Phase::YouTube;
      NavigateCurrentPhase();
      ArmPhaseTimer();
    }
  }

  void ApplyPowerSavingMode() noexcept {
    if (!phaseStarted_) return;
    // Power-saving transitions only reconcile the existing phase timer.
    // Startup X is not gated by power mode or the current local time.
    OnTimer(kNativeMediaPhaseTimer);
  }

  void SetMuted(bool muted) noexcept {
    muted_ = muted;
    if (!webview_) return;
    ComPtr<ICoreWebView2_8> audio;
    if (SUCCEEDED(webview_.As(&audio)) && audio) {
      audio->put_IsMuted(muted ? TRUE : FALSE);
    }
  }

  void RequestExpectedMoveData() noexcept {
    if (!chartMode_ || !hostWindow_ || !IsWindow(hostWindow_) || !expectedMoveState_) return;
    auto state = expectedMoveState_;
    state->enabled.store(true, std::memory_order_release);
    bool expected = false;
    if (!state->inFlight.compare_exchange_strong(expected, true, std::memory_order_acq_rel)) return;
    const auto alive = alive_;
    const HWND target = hostWindow_;
    try {
      std::thread([state, alive, target] {
        std::wstring payload;
        std::wstring error;
        if (!NativeFetchJpxExpectedMoveMessage(&payload, &error)) {
          payload = L"{\"type\":\"jpx-options-error\",\"message\":" +
              NativeJsonQuote(error.empty() ? L"JPX option data unavailable" : error) + L"}";
        }
        if (!alive->load(std::memory_order_acquire) ||
            !state->enabled.load(std::memory_order_acquire)) {
          state->inFlight.store(false, std::memory_order_release);
          return;
        }
        {
          std::lock_guard lock(state->mutex);
          state->payload = std::move(payload);
        }
        if (!IsWindow(target) ||
            SetTimer(target, kNativeMediaExpectedMoveTimer, USER_TIMER_MINIMUM, nullptr) == 0) {
          state->inFlight.store(false, std::memory_order_release);
        }
      }).detach();
    } catch (...) {
      state->inFlight.store(false, std::memory_order_release);
    }
  }


  void Start() noexcept {
    if (!hostWindow_ || !IsWindow(hostWindow_)) return;
    const auto alive = alive_;
    try {
      SharedWebViewEnvironment::Instance().Acquire(
          userDataFolder_, false, false,
          [this, alive](HRESULT result, ICoreWebView2Environment* environment) {
            if (!alive->load(std::memory_order_acquire) || FAILED(result) ||
                !environment || !hostWindow_ || !IsWindow(hostWindow_)) {
              Fail();
              return;
            }
            environment_ = environment;
            phase_ = Phase::YouTube;
            startupXActive_ = !IsErrorDialogRestartLaunch();
            if (!chartMode_) startupXActive_ = false;
            CreateControllerForCurrentPhase();
            if (!chartMode_) ArmPhaseTimer();
          });
    } catch (...) {
      Fail();
    }
  }

  void Resize() noexcept {
    if (!controller_ || !hostWindow_ || !IsWindow(hostWindow_)) return;
    RECT client{};
    if (!GetClientRect(hostWindow_, &client)) return;
    const LONG width = client.right - client.left;
    const LONG height = client.bottom - client.top;
    if (width <= 0 || height <= 0) return;

    // Power-saving monitor routing may clip the host HWND to 1x1. Keep the
    // WebView viewport at its normal video size so responsive page layout and
    // DOM coordinates remain stable while the surface is behind the dashboard.
    if (width <= 1 || height <= 1) {
      HWND parent = GetParent(hostWindow_);
      RECT parentClient{};
      if (parent && IsWindow(parent) && GetClientRect(parent, &parentClient) &&
          parentClient.right > parentClient.left &&
          parentClient.bottom > parentClient.top) {
        LONG videoTop = parentClient.top;
        HWND status = FindWindowExW(
            parent, nullptr, L"HomePanelNativeSpotifyStatus", nullptr);
        if (status && IsWindow(status)) {
          RECT statusBounds{};
          if (GetWindowRect(status, &statusBounds) &&
              MapWindowPoints(nullptr, parent,
                              reinterpret_cast<POINT*>(&statusBounds), 2)) {
            videoTop = std::clamp<LONG>(
                statusBounds.bottom, parentClient.top, parentClient.bottom - 1);
          }
        }
        client = RECT{
            0,
            0,
            std::max<LONG>(1, parentClient.right - parentClient.left),
            std::max<LONG>(1, parentClient.bottom - videoTop)};
      }
    }
    // Windows can send repeated WM_SIZE events for the same effective WebView
    // viewport (notably when the host is clipped to 1x1). Avoid repeatedly
    // invoking the cross-process controller layout path for identical bounds.
    if (hasAppliedControllerBounds_ &&
        EqualRect(&lastAppliedControllerBounds_, &client)) return;
    if (SUCCEEDED(controller_->put_Bounds(client))) {
      lastAppliedControllerBounds_ = client;
      hasAppliedControllerBounds_ = true;
    } else {
      // Do not trust even the previous rectangle after a failed controller
      // update: the COM implementation may have changed its internal bounds.
      hasAppliedControllerBounds_ = false;
    }
  }

  bool OnTimer(UINT_PTR timerId) noexcept {
    if (timerId == kNativeMediaExpectedMoveTimer) {
      if (hostWindow_ && IsWindow(hostWindow_)) KillTimer(hostWindow_, kNativeMediaExpectedMoveTimer);
      std::wstring payload;
      if (expectedMoveState_) {
        std::lock_guard lock(expectedMoveState_->mutex);
        payload.swap(expectedMoveState_->payload);
      }
      if (chartMode_ && webview_ && !payload.empty()) {
        webview_->PostWebMessageAsJson(payload.c_str());
      }
      if (expectedMoveState_) expectedMoveState_->inFlight.store(false, std::memory_order_release);
      return true;
    }
    if (chartMode_) {
      if (timerId == kNativeMediaNavigationRetryTimer) {
        StopNavigationRetry();
        NavigateChart();
      }
      return timerId == kNativeMediaPhaseTimer ||
          timerId == kNativeMediaNavigationRetryTimer ||
          timerId == kNativeMediaYoutubeWatchdogTimer ||
          timerId == kNativeMediaTverWatchdogTimer;
    }
    if (timerId == kNativeMediaPhaseTimer) {
      const UINT duration = startupXActive_ ? kNativeMediaStartupXPhaseMs : kNativeMediaPhaseMs;
      if (phaseStarted_ && GetTickCount64() - phaseStartedAt_ < duration) {
        ArmPhaseTimer(false);
        return true;
      }
      if (startupXActive_) {
        startupXActive_ = false;
        StopNavigationRetry();
        NavigateCurrentPhase();
        ArmPhaseTimer();
        return true;
      }
      phase_ == Phase::YouTube ? SwitchToTver() : SwitchToYouTube();
      return true;
    }
    if (startupXActive_ && (timerId == kNativeMediaYoutubeWatchdogTimer ||
                            timerId == kNativeMediaTverWatchdogTimer)) return true;
    if (timerId == kNativeMediaNavigationRetryTimer) {
      StopNavigationRetry();
      NavigateCurrentPhase();
      return true;
    }
    if (timerId == kNativeMediaYoutubeWatchdogTimer) {
      ProbeYoutubeWatchdog();
      return true;
    }
    if (timerId == kNativeMediaTverWatchdogTimer) {
      ProbeTverWatchdog();
      return true;
    }
    return false;
  }

  void Paint() noexcept {
    PAINTSTRUCT paint{};
    HDC dc = BeginPaint(hostWindow_, &paint);
    if (!dc) return;
    RECT client{};
    GetClientRect(hostWindow_, &client);
    FillRect(dc, &client, static_cast<HBRUSH>(GetStockObject(BLACK_BRUSH)));
    if (failed_) {
      SetBkMode(dc, TRANSPARENT);
      SetTextColor(dc, RGB(220, 225, 232));
      DrawTextW(dc, L"動画を読み込めません", -1, &client,
                DT_CENTER | DT_SINGLELINE | DT_VCENTER | DT_NOPREFIX);
    }
    EndPaint(hostWindow_, &paint);
  }

  void Shutdown() noexcept {
    alive_->store(false, std::memory_order_release);
    NativeMediaTverEndQueuePhase();
    StopYoutubeMonitors();
    StopTverPlaybackMonitor();
    StopNavigationRetry();
    if (expectedMoveState_) expectedMoveState_->enabled.store(false, std::memory_order_release);
    if (hostWindow_ && IsWindow(hostWindow_)) {
      KillTimer(hostWindow_, kNativeMediaPhaseTimer);
      KillTimer(hostWindow_, kNativeMediaExpectedMoveTimer);
    }
    CloseController();
    environment_.Reset();
    hostWindow_ = nullptr;
  }

 private:
  enum class Phase { YouTube, Tver };
  enum class RecoveryState { Healthy, Suspect, Recovering, Reloading };

  static constexpr ULONGLONG kYoutubeWatchdogTimeoutMs = 5ULL * 1000ULL;
  static constexpr ULONGLONG kTverWatchdogTimeoutMs = 5ULL * 1000ULL;
  static constexpr UINT kNavigationRetryMaxMs = 30U * 1000U;
  static constexpr UINT kTverWatchdogHealthyMs = 60U * 1000U;
  static constexpr UINT kTverWatchdogRecoveryMs = 5U * 1000U;
  static constexpr ULONG kMediaTimerToleranceMs = 100;

  UINT_PTR ArmTimer(UINT_PTR timerId, UINT intervalMs) noexcept {
    if (!hostWindow_ || !IsWindow(hostWindow_)) return 0;
    if (timerId == kNativeMediaTverWatchdogTimer) {
      return ArmNativeMediaTrustedWakeTimer(
          hostWindow_, webview_.Get(), controller_.Get(), timerId, intervalMs);
    }
    // Phase switches and healthy YouTube watchdogs do not require sub-100ms
    // precision. Allow the OS to merge their wakes with existing timers.
    // Leave startup/recovery retry timers exact, and retain the SetTimer
    // fallback on systems where coalescing is unavailable.
    if (intervalMs >= 5'000 &&
        (timerId == kNativeMediaPhaseTimer ||
         timerId == kNativeMediaYoutubeWatchdogTimer)) {
      const UINT_PTR coalesced = SetCoalescableTimer(
          hostWindow_, timerId, intervalMs, nullptr, kMediaTimerToleranceMs);
      if (coalesced) return coalesced;
    }
    return ::SetTimer(hostWindow_, timerId, intervalMs, nullptr);
  }

  HRESULT ExecutePolicyScript(
      ICoreWebView2* view, const wchar_t* script,
      ICoreWebView2ExecuteScriptCompletedHandler* handler) noexcept {
    if (!view) return E_POINTER;
    return ExecuteNativeMediaPolicyScript(
        view, hostWindow_, alive_, script, handler);
  }

  UINT DispatchTrustedInput(
      UINT count, LPINPUT inputs, int inputSize) noexcept {
    return NativeMediaDispatchTrustedInput(
        phase_ == Phase::Tver, webview_.Get(), controller_.Get(), hostWindow_,
        count, inputs, inputSize);
  }

  const wchar_t* CurrentProfileName() const noexcept {
    return kNativeMediaProfile;
  }

  void SetRecoveryState(RecoveryState state, UINT cooldownMs = 0) noexcept {
    recoveryState_ = state;
    recoveryNotBeforeTick_ = 0;
    if (state != RecoveryState::Recovering || cooldownMs == 0) return;
    ULONGLONG now = GetTickCount64();
    if (now == 0) now = 1;
    recoveryNotBeforeTick_ = now + cooldownMs;
  }

  bool RecoveryCoolingDown(ULONGLONG now) const noexcept {
    return recoveryState_ == RecoveryState::Recovering &&
           recoveryNotBeforeTick_ != 0 && now < recoveryNotBeforeTick_;
  }

  void ResetNavigationRetryBackoff() noexcept {
    navigationRetryMs_ = kNativeMediaNavigationRetryMs;
  }

  void CloseController() noexcept {
    ++controllerGeneration_;
    controllerCreating_ = false;
    if (webview_) {
      if (navigationCompletedToken_.value != 0) {
        webview_->remove_NavigationCompleted(navigationCompletedToken_);
      }
      if (newWindowToken_.value != 0) {
        webview_->remove_NewWindowRequested(newWindowToken_);
      }
    }
    navigationCompletedToken_ = {};
    newWindowToken_ = {};
    webview_.Reset();
    if (controller_) controller_->Close();
    controller_.Reset();
    hasAppliedControllerBounds_ = false;
  }

  void CreateControllerForCurrentPhase() noexcept {
    if (!environment_ || controller_ || controllerCreating_ ||
        !hostWindow_ || !IsWindow(hostWindow_)) {
      return;
    }
    controllerCreating_ = true;
    const Phase requestedPhase = phase_;
    const uint64_t generation = ++controllerGeneration_;
    const auto alive = alive_;
    try {
      ComPtr<ICoreWebView2Environment10> environment10;
      if (FAILED(environment_->QueryInterface(IID_PPV_ARGS(&environment10))) ||
          !environment10) {
        controllerCreating_ = false;
        ScheduleNavigationRetry();
        return;
      }
      ComPtr<ICoreWebView2ControllerOptions> options;
      if (FAILED(environment10->CreateCoreWebView2ControllerOptions(&options)) ||
          !options ||
          FAILED(options->put_ProfileName(CurrentProfileName())) ||
          FAILED(options->put_IsInPrivateModeEnabled(FALSE))) {
        controllerCreating_ = false;
        ScheduleNavigationRetry();
        return;
      }

      const auto ready =
          Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
              [this, alive, requestedPhase, generation](
                  HRESULT controllerResult,
                  ICoreWebView2Controller* controller) -> HRESULT {
                if (!alive->load(std::memory_order_acquire) ||
                    generation != controllerGeneration_ ||
                    requestedPhase != phase_) {
                  if (controller) controller->Close();
                  return S_OK;
                }
                controllerCreating_ = false;
                if (FAILED(controllerResult) || !controller) {
                  if (controller) controller->Close();
                  ScheduleNavigationRetry();
                  return S_OK;
                }
                controller_ = controller;
                hasAppliedControllerBounds_ = false;
                controller_->get_CoreWebView2(&webview_);
                if (!webview_) {
                  controller_->Close();
                  controller_.Reset();
                  ScheduleNavigationRetry();
                  return S_OK;
                }
                Configure();
                return S_OK;
              });
      if (FAILED(environment10->CreateCoreWebView2ControllerWithOptions(
              hostWindow_, options.Get(), ready.Get()))) {
        controllerCreating_ = false;
        ScheduleNavigationRetry();
      }
    } catch (...) {
      controllerCreating_ = false;
      ScheduleNavigationRetry();
    }
  }

  void Configure() noexcept {
    try {
      SetMuted(muted_);
      ComPtr<ICoreWebView2Controller2> controller2;
      if (SUCCEEDED(controller_.As(&controller2)) && controller2) {
        COREWEBVIEW2_COLOR background{255, 0, 0, 0};
        controller2->put_DefaultBackgroundColor(background);
      }
      ApplyMediaWebViewFeaturePolicy(
          controller_.Get(), webview_.Get(), false);

      const auto alive = alive_;
      webview_->add_NewWindowRequested(
          Callback<ICoreWebView2NewWindowRequestedEventHandler>(
              [](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args)
                  -> HRESULT {
                if (args) args->put_Handled(TRUE);
                return S_OK;
              }).Get(),
          &newWindowToken_);

      webview_->AddScriptToExecuteOnDocumentCreated(
          kNativeMediaYoutubeCleanPlayerScript, nullptr);
      // Install the full YouTube runtime once per document. The native
      // watchdog then uses only a compact cached-function invocation.
      webview_->AddScriptToExecuteOnDocumentCreated(
          kNativeMediaYoutubeControlRecoveryScript, nullptr);
      webview_->AddScriptToExecuteOnDocumentCreated(
          kNativeMediaCursorSuppressionScript, nullptr);

      webview_->add_NavigationCompleted(
          Callback<ICoreWebView2NavigationCompletedEventHandler>(
              [this, alive](ICoreWebView2*,
                            ICoreWebView2NavigationCompletedEventArgs* args)
                  -> HRESULT {
                if (!alive->load(std::memory_order_acquire) || !args) return S_OK;
                BOOL succeeded = FALSE;
                if (FAILED(args->get_IsSuccess(&succeeded)) || !succeeded) {
                  if (chartMode_) {
                    ScheduleNavigationRetry();
                    return S_OK;
                  }
                  SetRecoveryState(RecoveryState::Suspect);
                  StopYoutubeMonitors();
                  StopTverPlaybackMonitor();
                  ScheduleNavigationRetry();
                  return S_OK;
                }
                failed_ = false;
                StopNavigationRetry();
                if (chartMode_) {
                  SetRecoveryState(RecoveryState::Healthy);
                  RequestExpectedMoveData();
                  return S_OK;
                }
                ResetNavigationRetryBackoff();
                SetRecoveryState(RecoveryState::Healthy);
                if (phase_ == Phase::YouTube) {
                  ExecutePolicyScript(
                      webview_.Get(), kNativeMediaYoutubeCleanPlayerScript, nullptr);
                }
                if (phase_ == Phase::Tver && IsTverPage()) {
                  StopYoutubeMonitors();
                  // BeginTverPlaybackMonitor immediately runs the same TVer
                  // policy. Do not inject a second copy on navigation.
                  BeginTverPlaybackMonitor();
                } else if (phase_ == Phase::YouTube && IsYoutubePlaylistPage()) {
                  StopTverPlaybackMonitor();
                  StopYoutubePlaybackMonitors();
                  BeginYoutubePlaylistFallback();
                } else if (phase_ == Phase::YouTube && IsYoutubeWatchPage()) {
                  StopTverPlaybackMonitor();
                  BeginYoutubePlaybackMonitors();
                } else {
                  StopYoutubeMonitors();
                  StopTverPlaybackMonitor();
                }
                return S_OK;
              }).Get(),
          &navigationCompletedToken_);

      Resize();
      controller_->put_IsVisible(TRUE);
      ComPtr<ICoreWebView2> startupView = webview_;
      const uint64_t generation = controllerGeneration_;
      ResetWebViewStartupCaches(
          startupView.Get(),
          [this, alive, startupView, generation](HRESULT) {
            if (!alive->load(std::memory_order_acquire) ||
                generation != controllerGeneration_ ||
                webview_.Get() != startupView.Get()) {
              return;
            }
            if (chartMode_) NavigateChart();
            else NavigateCurrentPhase();
          });
    } catch (...) {
      Fail();
    }
  }

  void ArmPhaseTimer(bool reset = true) noexcept {
    if (chartMode_ || !hostWindow_ || !IsWindow(hostWindow_)) return;
    const ULONGLONG now = GetTickCount64();
    if (reset) {
      phaseStartedAt_ = now;
      phaseStarted_ = true;
    }
    const ULONGLONG elapsed = now - phaseStartedAt_;
    const UINT duration = startupXActive_ ? kNativeMediaStartupXPhaseMs : kNativeMediaPhaseMs;
    KillTimer(hostWindow_, kNativeMediaPhaseTimer);
    const UINT remaining = elapsed < duration
        ? static_cast<UINT>(duration - elapsed) : 1U;
    if (ArmTimer(kNativeMediaPhaseTimer, remaining) == 0) Fail();
  }

  void SwitchToYouTube() noexcept {
    phase_ = Phase::YouTube;
    NativeMediaTverEndQueuePhase();
    failed_ = false;
    StopYoutubeMonitors();
    StopTverPlaybackMonitor();
    StopNavigationRetry();
    ResetNavigationRetryBackoff();
    SetRecoveryState(RecoveryState::Suspect);
    NavigateCurrentPhase();
    ArmPhaseTimer();
  }

  void SwitchToTver() noexcept {
    phase_ = Phase::Tver;
    failed_ = false;
    StopYoutubeMonitors();
    StopTverPlaybackMonitor();
    StopNavigationRetry();
    ResetNavigationRetryBackoff();
    SetRecoveryState(RecoveryState::Suspect);
    NativeMediaTverBeginQueuePhase(hostWindow_, alive_);
    NavigateCurrentPhase();
    ArmPhaseTimer();
  }

  void NavigateChart() noexcept {
    if (!webview_) {
      CreateControllerForCurrentPhase();
      ScheduleNavigationRetry();
      return;
    }
    static constexpr wchar_t kChartHtml[] = LR"HTML(<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}html,body,#chart{width:100%;height:100%;margin:0;background:#080d16;color:#e5edf7;overflow:hidden;font-family:Arial,"Yu Gothic UI",sans-serif}
#chart{display:flex;flex-direction:column;padding:8px 10px 5px;gap:5px}
header{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:27px;flex-wrap:wrap}
#title{font-size:13px;font-weight:700;white-space:nowrap}
#ranges,#sigma{display:flex;gap:4px}
button{background:#182538;color:#b9c7d9;border:1px solid #31445e;border-radius:4px;padding:4px 8px;font-size:11px}
button.active{background:#245b78;color:#fff;border-color:#4b9cc0}
#status{font-size:11px;color:#9eafc4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#plot{flex:1;min-height:0;position:relative}
canvas{width:100%;height:100%;display:block}
#message{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;color:#c4cfdd;font-size:13px;padding:16px;pointer-events:none}
#detail{display:none;font-size:10px;color:#dbeafe;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}footer{font-size:10px;line-height:1.35;color:#8293aa;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
</style></head><body>
<div id="chart">
<header><div id="title">日経平均 4時間足・予想変動幅</div>
<div id="ranges"><button data-range="1mo">1か月</button><button data-range="3mo">3か月</button><button data-range="6mo" class="active">6か月</button></div><div id="sigma"><button data-sigma="1" class="active">1σ</button><button data-sigma="2">2σ</button></div></header>
<div id="status">データを取得しています…</div>
<div id="plot"><canvas id="market"></canvas><div id="message">市場データを取得しています…</div></div><div id="detail"></div>
<footer><span>青:予想上限／赤:予想下限　1σ≈68%・2σ≈95%（統計的目安）</span><span>20日実現ボラティリティ推計（オプションIVではない）／Yahoo Finance（非公式）1時間足→4時間足</span></footer>
</div>
<script src="https://skrzk.pages.dev/native-market-chart-core.js?v=20261203.4"></script><script defer src="https://skrzk.pages.dev/native-market-chart.js?v=20261203.12"></script></body></html>)HTML";
    StopNavigationRetry();
    if (FAILED(webview_->NavigateToString(kChartHtml))) ScheduleNavigationRetry();
  }

  void NavigateCurrentPhase() noexcept {
    if (chartMode_) {
      NavigateChart();
      return;
    }
    if (!webview_) {
      CreateControllerForCurrentPhase();
      ScheduleNavigationRetry();
      return;
    }
    if (startupXActive_) {
      if (FAILED(webview_->Navigate(kNativeMediaStartupXUrl))) ScheduleNavigationRetry();
      return;
    }
    if (phase_ == Phase::YouTube) {
      if (FAILED(webview_->Navigate(kNativeMediaYoutubeUrl))) {
        ScheduleNavigationRetry();
      }
      return;
    }

    const std::wstring url =
        NativeMediaTverCurrentEpisodeUrl(hostWindow_, alive_);
    if (url.empty()) {
      ScheduleNavigationRetry();
      return;
    }
    if (FAILED(webview_->Navigate(url.c_str()))) {
      ScheduleNavigationRetry();
      return;
    }
    NativeMediaTverMarkNavigationStarted(url);
    if (hostWindow_ && IsWindow(hostWindow_)) {
      ArmTimer(kNativeMediaTverWatchdogTimer, kTverWatchdogRecoveryMs);
    }
  }

  void ReloadYoutubePlaylist() noexcept {
    if (phase_ != Phase::YouTube || !webview_) return;
    SetRecoveryState(RecoveryState::Reloading);
    StopYoutubeMonitors();
    if (FAILED(webview_->Navigate(kNativeMediaYoutubeUrl))) {
      ScheduleNavigationRetry();
    }
  }

  bool IsYoutubePlaylistPage() noexcept {
    return SourceContains(L"youtube.com/playlist", L"list=PLMWqSdpIVl30");
  }

  bool IsYoutubeWatchPage() noexcept {
    return SourceContains(L"youtube.com/watch", L"list=PLMWqSdpIVl30");
  }

  bool IsTverPage() noexcept { return SourceContains(L"tver.jp/"); }

  bool SourceContains(std::wstring_view needle,
                      std::wstring_view required = {}) noexcept {
    if (!webview_) return false;
    LPWSTR source = nullptr;
    const HRESULT result = webview_->get_Source(&source);
    if (FAILED(result) || !source) {
      if (source) CoTaskMemFree(source);
      return false;
    }
    // Inspect the COM-owned URL in place, before freeing it. YouTube's
    // playlist/watch page checks need one get_Source rather than two, and
    // neither platform allocates an unnecessary std::wstring copy.
    const std::wstring_view value(source);
    const bool matches =
        value.find(needle) != std::wstring_view::npos &&
        (required.empty() || value.find(required) != std::wstring_view::npos);
    CoTaskMemFree(source);
    return matches;
  }

  bool ScheduleNavigationRetry() noexcept {
    if (!hostWindow_ || !IsWindow(hostWindow_)) return false;
    if (navigationRetryArmed_) return true;
    KillTimer(hostWindow_, kNativeMediaNavigationRetryTimer);
    const UINT delayMs = navigationRetryMs_;
    if (ArmTimer(kNativeMediaNavigationRetryTimer, delayMs) == 0) return false;
    navigationRetryArmed_ = true;
    navigationRetryMs_ = std::min(kNavigationRetryMaxMs, delayMs * 2U);
    SetRecoveryState(RecoveryState::Suspect);
    return true;
  }

  void StopNavigationRetry() noexcept {
    if (hostWindow_ && IsWindow(hostWindow_)) {
      KillTimer(hostWindow_, kNativeMediaNavigationRetryTimer);
    }
    navigationRetryArmed_ = false;
  }

  void BeginYoutubePlaylistFallback() noexcept {
    if (phase_ != Phase::YouTube || !webview_ || !IsYoutubePlaylistPage()) return;
    ExecutePolicyScript(webview_.Get(), kNativeMediaPlayAllScript, nullptr);
  }

  void InvalidateYoutubeWatchdog() noexcept {
    ++youtubeWatchdogRequestGeneration_;
    if (youtubeWatchdogRequestGeneration_ == 0) {
      ++youtubeWatchdogRequestGeneration_;
    }
    youtubeWatchdogInFlight_ = false;
    youtubeWatchdogStartedTick_ = 0;
  }

  void InvalidateTverWatchdog() noexcept {
    ++tverWatchdogRequestGeneration_;
    if (tverWatchdogRequestGeneration_ == 0) {
      ++tverWatchdogRequestGeneration_;
    }
    tverWatchdogInFlight_ = false;
    tverWatchdogStartedTick_ = 0;
  }

  void BeginYoutubePlaybackMonitors() noexcept {
    if (!hostWindow_ || !IsWindow(hostWindow_)) return;
    InvalidateYoutubeWatchdog();
    SetRecoveryState(RecoveryState::Suspect);
    KillTimer(hostWindow_, kNativeMediaYoutubeWatchdogTimer);
    ArmTimer(kNativeMediaYoutubeWatchdogTimer,
             kNativeMediaYoutubeWatchdogRecoveryMs);
    ProbeYoutubeWatchdog();
  }

  void StopYoutubePlaybackMonitors() noexcept {
    if (hostWindow_ && IsWindow(hostWindow_)) {
      KillTimer(hostWindow_, kNativeMediaYoutubeWatchdogTimer);
    }
    InvalidateYoutubeWatchdog();
  }

  void StopYoutubeMonitors() noexcept {
    StopYoutubePlaybackMonitors();
  }

  void BeginTverPlaybackMonitor() noexcept {
    if (!hostWindow_ || !IsWindow(hostWindow_)) return;
    InvalidateTverWatchdog();
    SetRecoveryState(RecoveryState::Suspect);
    KillTimer(hostWindow_, kNativeMediaTverWatchdogTimer);
    ArmTimer(kNativeMediaTverWatchdogTimer, kTverWatchdogRecoveryMs);
    ProbeTverWatchdog();
  }

  void StopTverPlaybackMonitor() noexcept {
    if (hostWindow_ && IsWindow(hostWindow_)) {
      KillTimer(hostWindow_, kNativeMediaTverWatchdogTimer);
    }
    InvalidateTverWatchdog();
  }

  static bool ParseNormalizedPoint(LPCWSTR json, int* x, int* y) noexcept {
    if (!json || !x || !y) return false;
    try {
      const std::wstring value(json);
      if (value.size() < 5 || value.front() != L'[') return false;
      const size_t comma = value.find(L',');
      const size_t close = value.find(
          L']', comma == std::wstring::npos ? 0 : comma + 1);
      if (comma == std::wstring::npos || close == std::wstring::npos) return false;
      const int parsedX = std::stoi(value.substr(1, comma - 1));
      const int parsedY = std::stoi(value.substr(comma + 1, close - comma - 1));
      if (parsedX < 0 || parsedX > 10000 || parsedY < 0 || parsedY > 10000) {
        return false;
      }
      *x = parsedX;
      *y = parsedY;
      return true;
    } catch (...) {
      return false;
    }
  }

  static bool ParseCssPoint(LPCWSTR json, double* x, double* y) noexcept {
    if (!json || !x || !y) return false;
    try {
      const std::wstring value(json);
      if (value.size() < 5 || value.front() != L'[') return false;
      const size_t comma = value.find(L',');
      const size_t close = value.find(
          L']', comma == std::wstring::npos ? 0 : comma + 1);
      if (comma == std::wstring::npos || close == std::wstring::npos) return false;
      const double parsedX = std::stod(value.substr(1, comma - 1));
      const double parsedY = std::stod(value.substr(comma + 1, close - comma - 1));
      if (!(parsedX >= 0.0 && parsedX <= 100000.0) ||
          !(parsedY >= 0.0 && parsedY <= 100000.0)) {
        return false;
      }
      *x = parsedX;
      *y = parsedY;
      return true;
    } catch (...) {
      return false;
    }
  }

  void DispatchMediaCssPoint(
      ICoreWebView2* webview, double cssX, double cssY,
      bool runTverPostClick) noexcept {
    if (!webview || !(cssX >= 0.0 && cssX <= 100000.0) ||
        !(cssY >= 0.0 && cssY <= 100000.0)) {
      return;
    }

    const ULONGLONG clickToken = NativeMediaAcquireTrustedClick();
    if (clickToken == 0) return;

    ComPtr<ICoreWebView2> view = webview;
    const auto alive = alive_;
    const std::wstring moved =
        NativeMediaTrustedMouseParams(L"mouseMoved", cssX, cssY, false);
    const HRESULT dispatched = view->CallDevToolsProtocolMethod(
        L"Input.dispatchMouseEvent", moved.c_str(),
        Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
            [alive, view, cssX, cssY, runTverPostClick, clickToken](
                HRESULT moveResult, LPCWSTR) -> HRESULT {
              if (!alive->load(std::memory_order_acquire) ||
                  FAILED(moveResult) || !view) {
                NativeMediaReleaseTrustedClick(clickToken);
                return S_OK;
              }
              const std::wstring pressed =
                  NativeMediaTrustedMouseParams(
                      L"mousePressed", cssX, cssY, true);
              const HRESULT pressDispatched = view->CallDevToolsProtocolMethod(
                  L"Input.dispatchMouseEvent", pressed.c_str(),
                  Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
                      [alive, view, cssX, cssY, runTverPostClick, clickToken](
                          HRESULT pressedResult, LPCWSTR) -> HRESULT {
                        if (!alive->load(std::memory_order_acquire) ||
                            FAILED(pressedResult) || !view) {
                          NativeMediaReleaseTrustedClick(clickToken);
                          return S_OK;
                        }
                        const std::wstring released =
                            NativeMediaTrustedMouseParams(
                                L"mouseReleased", cssX, cssY, false);
                        const HRESULT releaseDispatched =
                            view->CallDevToolsProtocolMethod(
                                L"Input.dispatchMouseEvent", released.c_str(),
                                Callback<ICoreWebView2CallDevToolsProtocolMethodCompletedHandler>(
                                    [view, runTverPostClick, clickToken](
                                        HRESULT releaseResult,
                                        LPCWSTR) -> HRESULT {
                                      NativeMediaReleaseTrustedClick(clickToken);
                                      if (runTverPostClick &&
                                          SUCCEEDED(releaseResult) && view) {
                                        view->ExecuteScript(
                                            kNativeMediaTverForceFullscreenAdSafeScript,
                                            nullptr);
                                      }
                                      return S_OK;
                                    }).Get());
                        if (FAILED(releaseDispatched)) {
                          NativeMediaReleaseTrustedClick(clickToken);
                        }
                        return S_OK;
                      }).Get());
              if (FAILED(pressDispatched)) {
                NativeMediaReleaseTrustedClick(clickToken);
              }
              return S_OK;
            }).Get());
    if (FAILED(dispatched)) {
      NativeMediaReleaseTrustedClick(clickToken);
    }
  }

  HRESULT HandleYoutubeWatchdogResult(
      HRESULT result, LPCWSTR json,
      const ComPtr<ICoreWebView2>& requestView,
      uint64_t requestGeneration) noexcept {
    if (!alive_->load(std::memory_order_acquire) ||
        requestGeneration != youtubeWatchdogRequestGeneration_ ||
        webview_.Get() != requestView.Get()) return S_OK;
    if (SUCCEEDED(result) && json &&
        std::wstring_view(json) == L"\"bootstrap\"") {
      // Document-start injection can miss an already-open SPA document.
      // Install the full reusable probe just once, without reloading media.
      const auto alive = alive_;
      const HRESULT bootstrap = ExecutePolicyScript(
          requestView.Get(), kNativeMediaYoutubeControlRecoveryScript,
          Callback<ICoreWebView2ExecuteScriptCompletedHandler>(
              [this, alive, requestView, requestGeneration](
                  HRESULT nextResult, LPCWSTR nextJson) -> HRESULT {
                if (!alive->load(std::memory_order_acquire)) return S_OK;
                return HandleYoutubeWatchdogResult(
                    nextResult, nextJson, requestView, requestGeneration);
              }).Get());
      if (SUCCEEDED(bootstrap)) return S_OK;
      result = bootstrap;
    }
    youtubeWatchdogInFlight_ = false;
    youtubeWatchdogStartedTick_ = 0;
    if (phase_ != Phase::YouTube || !IsYoutubeWatchPage()) return S_OK;
    if (SUCCEEDED(result) && json &&
        std::wstring_view(json) == L"\"reload\"") {
      SetRecoveryState(RecoveryState::Reloading);
      ReloadYoutubePlaylist();
      return S_OK;
    }
    double cssX = 0.0;
    double cssY = 0.0;
    if (SUCCEEDED(result) &&
        ParseCssPoint(json, &cssX, &cssY)) {
      SetRecoveryState(
          RecoveryState::Recovering,
          kNativeMediaYoutubeWatchdogRecoveryMs);
      DispatchMediaCssPoint(requestView.Get(), cssX, cssY, false);
      if (hostWindow_ && IsWindow(hostWindow_)) {
        ArmTimer(kNativeMediaYoutubeWatchdogTimer,
                 kNativeMediaYoutubeWatchdogRecoveryMs);
      }
      return S_OK;
    }
    if (SUCCEEDED(result)) {
      SetRecoveryState(RecoveryState::Healthy);
      if (hostWindow_ && IsWindow(hostWindow_)) {
        ArmTimer(kNativeMediaYoutubeWatchdogTimer,
                 kNativeMediaYoutubeWatchdogHealthyMs);
      }
    } else {
      SetRecoveryState(RecoveryState::Suspect);
      if (hostWindow_ && IsWindow(hostWindow_)) {
        ArmTimer(kNativeMediaYoutubeWatchdogTimer,
                 kNativeMediaYoutubeWatchdogRecoveryMs);
      }
    }
    return S_OK;
  }

  void ProbeYoutubeWatchdog() noexcept {
    if (phase_ != Phase::YouTube || !webview_ || !IsYoutubeWatchPage()) return;

    ULONGLONG now = GetTickCount64();
    if (now == 0) now = 1;
    if (RecoveryCoolingDown(now)) return;
    if (youtubeWatchdogInFlight_) {
      if (youtubeWatchdogStartedTick_ != 0 &&
          now - youtubeWatchdogStartedTick_ < kYoutubeWatchdogTimeoutMs) {
        return;
      }
      InvalidateYoutubeWatchdog();
      SetRecoveryState(RecoveryState::Suspect);
    }

    ++youtubeWatchdogRequestGeneration_;
    if (youtubeWatchdogRequestGeneration_ == 0) {
      ++youtubeWatchdogRequestGeneration_;
    }
    const uint64_t requestGeneration = youtubeWatchdogRequestGeneration_;
    youtubeWatchdogInFlight_ = true;
    youtubeWatchdogStartedTick_ = now;
    if (hostWindow_ && IsWindow(hostWindow_)) {
      ArmTimer(kNativeMediaYoutubeWatchdogTimer,
               static_cast<UINT>(kYoutubeWatchdogTimeoutMs));
    }
    const auto alive = alive_;
    ComPtr<ICoreWebView2> requestView = webview_;
    const HRESULT started = ExecutePolicyScript(
        requestView.Get(), kNativeMediaYoutubeWatchdogScript,
        Callback<ICoreWebView2ExecuteScriptCompletedHandler>(
            [this, alive, requestView, requestGeneration](
                HRESULT result, LPCWSTR json) -> HRESULT {
              if (!alive->load(std::memory_order_acquire)) return S_OK;
              return HandleYoutubeWatchdogResult(
                  result, json, requestView, requestGeneration);
            }).Get());
    if (FAILED(started) &&
        requestGeneration == youtubeWatchdogRequestGeneration_ &&
        webview_.Get() == requestView.Get()) {
      youtubeWatchdogInFlight_ = false;
      youtubeWatchdogStartedTick_ = 0;
      SetRecoveryState(RecoveryState::Suspect);
      if (hostWindow_ && IsWindow(hostWindow_)) {
        ArmTimer(kNativeMediaYoutubeWatchdogTimer,
                 kNativeMediaYoutubeWatchdogRecoveryMs);
      }
    }
  }

  void ProbeTverWatchdog() noexcept {
    if (phase_ != Phase::Tver || !webview_) return;

    ULONGLONG now = GetTickCount64();
    if (now == 0) now = 1;
    if (RecoveryCoolingDown(now)) return;
    if (tverWatchdogInFlight_) {
      if (tverWatchdogStartedTick_ != 0 &&
          now - tverWatchdogStartedTick_ < kTverWatchdogTimeoutMs) {
        return;
      }
      InvalidateTverWatchdog();
      SetRecoveryState(RecoveryState::Suspect);
    }
    // The URL is needed for both page validation and the startup watchdog.
    // Fetch it once and borrow the COM buffer rather than allocating a second
    // string and then fetching the URL again on every event-driven wake.
    LPWSTR rawSource = nullptr;
    const HRESULT sourceResult = webview_->get_Source(&rawSource);
    const std::unique_ptr<wchar_t, decltype(&CoTaskMemFree)> sourceOwner(
        rawSource, &CoTaskMemFree);
    const std::wstring_view source = SUCCEEDED(sourceResult) && rawSource
        ? std::wstring_view(rawSource) : std::wstring_view{};
    if (source.find(L"tver.jp/") == std::wstring_view::npos) {
      SetRecoveryState(RecoveryState::Reloading);
      NavigateCurrentPhase();
      return;
    }
    if (NativeMediaTverStartupExpired(source, now)) {
      SetRecoveryState(RecoveryState::Reloading);
      if (NativeMediaTverAdvanceEpisode(source)) {
        NavigateCurrentPhase();
      } else {
        ScheduleNavigationRetry();
      }
      return;
    }

    ++tverWatchdogRequestGeneration_;
    if (tverWatchdogRequestGeneration_ == 0) {
      ++tverWatchdogRequestGeneration_;
    }
    const uint64_t requestGeneration = tverWatchdogRequestGeneration_;
    tverWatchdogInFlight_ = true;
    tverWatchdogStartedTick_ = now;
    if (hostWindow_ && IsWindow(hostWindow_)) {
      ArmTimer(kNativeMediaTverWatchdogTimer,
               static_cast<UINT>(kTverWatchdogTimeoutMs));
    }
    const auto alive = alive_;
    ComPtr<ICoreWebView2> requestView = webview_;
    const HRESULT started = ExecutePolicyScript(
        requestView.Get(), kNativeMediaTverWatchdogScript,
        Callback<ICoreWebView2ExecuteScriptCompletedHandler>(
            [this, alive, requestView, requestGeneration](
                HRESULT result, LPCWSTR json) -> HRESULT {
              if (!alive->load(std::memory_order_acquire) ||
                  requestGeneration != tverWatchdogRequestGeneration_ ||
                  webview_.Get() != requestView.Get()) {
                return S_OK;
              }
              tverWatchdogInFlight_ = false;
              tverWatchdogStartedTick_ = 0;
              if (phase_ != Phase::Tver || !IsTverPage()) return S_OK;
              if (SUCCEEDED(result) && json &&
                  std::wstring_view(json) == L"\"restart\"") {
                SetRecoveryState(RecoveryState::Reloading);
                NavigateCurrentPhase();
                return S_OK;
              }
              double cssX = 0.0;
              double cssY = 0.0;
              if (SUCCEEDED(result) &&
                  ParseCssPoint(json, &cssX, &cssY)) {
                SetRecoveryState(
                    RecoveryState::Recovering, kTverWatchdogRecoveryMs);
                DispatchMediaCssPoint(requestView.Get(), cssX, cssY, true);
                if (hostWindow_ && IsWindow(hostWindow_)) {
                  ArmTimer(kNativeMediaTverWatchdogTimer,
                           kTverWatchdogRecoveryMs);
                }
                return S_OK;
              }
              if (SUCCEEDED(result)) {
                SetRecoveryState(RecoveryState::Healthy);
                if (hostWindow_ && IsWindow(hostWindow_)) {
                  ArmTimer(kNativeMediaTverWatchdogTimer,
                           kTverWatchdogHealthyMs);
                }
              } else {
                SetRecoveryState(RecoveryState::Suspect);
                if (hostWindow_ && IsWindow(hostWindow_)) {
                  ArmTimer(kNativeMediaTverWatchdogTimer,
                           kTverWatchdogRecoveryMs);
                }
              }
              return S_OK;
            }).Get());
    if (FAILED(started) &&
        requestGeneration == tverWatchdogRequestGeneration_ &&
        webview_.Get() == requestView.Get()) {
      tverWatchdogInFlight_ = false;
      tverWatchdogStartedTick_ = 0;
      SetRecoveryState(RecoveryState::Suspect);
      if (hostWindow_ && IsWindow(hostWindow_)) {
        ArmTimer(kNativeMediaTverWatchdogTimer,
                 kTverWatchdogRecoveryMs);
      }
    }
  }

  static LONG AbsoluteMouseCoordinate(int value, int origin, int span) noexcept {
    if (span <= 1) return 0;
    long long scaled =
        (static_cast<long long>(value - origin) * 65535LL) / (span - 1);
    scaled = std::max(0LL, std::min(65535LL, scaled));
    return static_cast<LONG>(scaled);
  }

  void ClickNormalizedPoint(int xTenThousandths,
                            int yTenThousandths) noexcept {
    if (!hostWindow_ || !IsWindow(hostWindow_)) return;
    RECT client{};
    GetClientRect(hostWindow_, &client);
    const LONG width = client.right - client.left;
    const LONG height = client.bottom - client.top;
    if (width <= 0 || height <= 0) return;
    POINT target{};
    target.x = client.left + static_cast<LONG>(
        (static_cast<long long>(width) * xTenThousandths) / 10000);
    target.y = client.top + static_cast<LONG>(
        (static_cast<long long>(height) * yTenThousandths) / 10000);
    target.x = std::max(client.left, std::min(client.right - 1, target.x));
    target.y = std::max(client.top, std::min(client.bottom - 1, target.y));
    if (!ClientToScreen(hostWindow_, &target)) return;

    const int virtualLeft = GetSystemMetrics(SM_XVIRTUALSCREEN);
    const int virtualTop = GetSystemMetrics(SM_YVIRTUALSCREEN);
    const int virtualWidth = GetSystemMetrics(SM_CXVIRTUALSCREEN);
    const int virtualHeight = GetSystemMetrics(SM_CYVIRTUALSCREEN);
    if (virtualWidth <= 1 || virtualHeight <= 1) return;
    auto setMove = [&](INPUT* input, const POINT& point) noexcept {
      input->type = INPUT_MOUSE;
      input->mi.dx = AbsoluteMouseCoordinate(point.x, virtualLeft, virtualWidth);
      input->mi.dy = AbsoluteMouseCoordinate(point.y, virtualTop, virtualHeight);
      input->mi.dwFlags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE |
                          MOUSEEVENTF_VIRTUALDESK;
    };
    INPUT inputs[4]{};
    setMove(&inputs[0], target);
    inputs[1].type = INPUT_MOUSE;
    inputs[1].mi.dwFlags = MOUSEEVENTF_LEFTDOWN;
    inputs[2].type = INPUT_MOUSE;
    inputs[2].mi.dwFlags = MOUSEEVENTF_LEFTUP;
    POINT previous{};
    UINT count = 3;
    if (GetCursorPos(&previous)) {
      setMove(&inputs[3], previous);
      count = 4;
    }
    DispatchTrustedInput(count, inputs, sizeof(INPUT));
  }

  void Fail() noexcept {
    failed_ = true;
    NativeMediaTverEndQueuePhase();
    StopYoutubeMonitors();
    StopTverPlaybackMonitor();
    StopNavigationRetry();
    if (hostWindow_ && IsWindow(hostWindow_)) {
      KillTimer(hostWindow_, kNativeMediaPhaseTimer);
      InvalidateRect(hostWindow_, nullptr, FALSE);
    }
  }

  HWND hostWindow_ = nullptr;
  fs::path userDataFolder_;
  std::shared_ptr<std::atomic<bool>> alive_;
  std::shared_ptr<NativeExpectedMoveMessageState> expectedMoveState_ =
      std::make_shared<NativeExpectedMoveMessageState>();
  ComPtr<ICoreWebView2Environment> environment_;
  ComPtr<ICoreWebView2Controller> controller_;
  RECT lastAppliedControllerBounds_{};
  bool hasAppliedControllerBounds_ = false;
  ComPtr<ICoreWebView2> webview_;
  EventRegistrationToken newWindowToken_{};
  EventRegistrationToken navigationCompletedToken_{};
  Phase phase_ = Phase::YouTube;
  ULONGLONG phaseStartedAt_ = 0;
  bool phaseStarted_ = false;
  bool startupXActive_ = true;
  bool chartMode_ = true;
  RecoveryState recoveryState_ = RecoveryState::Healthy;
  uint64_t controllerGeneration_ = 0;
  uint64_t youtubeWatchdogRequestGeneration_ = 0;
  uint64_t tverWatchdogRequestGeneration_ = 0;
  ULONGLONG youtubeWatchdogStartedTick_ = 0;
  ULONGLONG tverWatchdogStartedTick_ = 0;
  ULONGLONG recoveryNotBeforeTick_ = 0;
  UINT navigationRetryMs_ = kNativeMediaNavigationRetryMs;
  bool controllerCreating_ = false;
  bool navigationRetryArmed_ = false;
  bool youtubeWatchdogInFlight_ = false;
  bool tverWatchdogInFlight_ = false;
  bool muted_ = true;
  bool failed_ = false;
};
