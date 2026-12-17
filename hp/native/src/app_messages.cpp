#include "app.h"
#include "app_startup_tick_fallback.h"
#include "stationhead_leaderboard_capture_spool.h"
#include "web_renderer.h"
#include <winrt/Windows.Data.Json.h>

namespace hp {
namespace {
constexpr UINT kStationheadHealthUpdatedMessage = WM_APP + 10;
}

LRESULT CALLBACK App::WindowProc(HWND window, UINT message, WPARAM wParam, LPARAM lParam) {
  App* app = reinterpret_cast<App*>(GetWindowLongPtrW(window, GWLP_USERDATA));
  if (message == WM_NCCREATE) {
    app = static_cast<App*>(reinterpret_cast<CREATESTRUCTW*>(lParam)->lpCreateParams);
    if (app) app->window_ = window;
    SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(app));
    if (app) StartStartupUpdateFallback(window, app);
  }

  const LRESULT result = app ? app->HandleMessage(message, wParam, lParam)
                             : DefWindowProcW(window, message, wParam, lParam);
  if (message == WM_NCDESTROY) {
    StopStartupUpdateFallback();
    SetWindowLongPtrW(window, GWLP_USERDATA, 0);
    if (app) app->window_ = nullptr;
  }
  return result;
}

LRESULT App::HandleMessage(UINT message, WPARAM wParam, LPARAM lParam) {
  switch (message) {
    case WM_APP + 0x6A: {
      std::unique_ptr<std::wstring> payload(reinterpret_cast<std::wstring*>(lParam));
      if (!payload) return 0;
      try {
        const auto object = winrt::Windows::Data::Json::JsonValue::Parse(*payload).GetObject();
        const std::wstring type = object.GetNamedString(L"type", L"").c_str();
        if (type == L"homepanel-x-anime-status") {
          const auto number = [&object](const wchar_t* name) -> long long {
            if (!object.HasKey(name) ||
                object.GetNamedValue(name).ValueType() !=
                    winrt::Windows::Data::Json::JsonValueType::Number) return 0;
            return static_cast<long long>(object.GetNamedNumber(name, 0));
          };
          const std::wstring result =
              object.HasKey(L"result") &&
                      object.GetNamedValue(L"result").ValueType() ==
                          winrt::Windows::Data::Json::JsonValueType::String
                  ? std::wstring(object.GetNamedString(L"result", L"unknown").c_str())
                  : L"unknown";
          if (logger_) {
            logger_->Info(L"X anime collector finished result=" + result +
                L" scanned=" + std::to_wstring(number(L"scannedPosts")) +
                L" discovered=" + std::to_wstring(number(L"discovered")) +
                L" sent=" + std::to_wstring(number(L"sentCount")) +
                L" api=" + std::to_wstring(number(L"apiDiscovered")) +
                L" perf=" + std::to_wstring(number(L"perfDiscovered")));
          }
          return 0;
        }
        if (!cloud_ || type != L"homepanel-x-anime-media" ||
            !object.HasKey(L"urls") ||
            object.GetNamedValue(L"urls").ValueType() != winrt::Windows::Data::Json::JsonValueType::Array) return 0;
        const auto values = object.GetNamedArray(L"urls");
        std::vector<std::wstring> urls;
        urls.reserve(std::min<uint32_t>(values.Size(), 200));
        for (const auto& value : values) {
          if (value.ValueType() != winrt::Windows::Data::Json::JsonValueType::String) continue;
          const std::wstring url = value.GetString().c_str();
          if (url.rfind(L"https://video.twimg.com/", 0) == 0 && urls.size() < 200)
            urls.push_back(url);
        }
        if (!urls.empty() && !cloud_->ImportXAnimeUrls(urls) && logger_) {
          logger_->Warn(L"X anime media import was not queued urls=" +
                        std::to_wstring(urls.size()));
        }
      } catch (...) {
        if (logger_) logger_->Warn(L"Rejected malformed X anime media WebView message");
      }
      return 0;
    }
    case WM_TIMER:
      if (wParam == 0 && stationheadEnabled_) MarkStationheadPlacementDirty();
      Tick();
      return 0;
    case kStartupUpdateWakeMessage:
      HandleStartupUpdateWake();
      return 0;
    case WM_PAINT:
      Draw();
      return 0;
    case WM_ERASEBKGND:
      return 1;
    case WM_SIZE:
      if (renderer_ && wParam != SIZE_MINIMIZED) {
        const LONG width = static_cast<LONG>(LOWORD(lParam));
        const LONG height = static_cast<LONG>(HIWORD(lParam));
        // Repeated identical WM_SIZE messages must not relayout six WebView2
        // hosts, refresh dashboard visibility and invalidate the entire UI.
        // Initial/deferred startup still runs the full layout unconditionally.
        if (rendererStarted_ && selectedTab_ == WorkspaceTab::Main &&
            workspaceBounds_.right - workspaceBounds_.left == width &&
            workspaceBounds_.bottom - workspaceBounds_.top == height) {
          return 0;
        }
        renderer_->Resize(LOWORD(lParam), HIWORD(lParam));
        LayoutWorkspace();
      }
      return 0;
    case WM_LBUTTONUP:
      if (renderer_) HandleAction(renderer_->TakePendingAction());
      return 0;
    case kRendererActionMessage:
      HandleAction(static_cast<UiAction>(wParam));
      return 0;
    case WM_HP_CLOUD_UPDATED: {
      if (!renderer_) return 0;
      bool dashboardChanged = false;
      if (!renderer_->LoadDashboard(dataDir_ / L"dashboard.json", &dashboardChanged) ||
          !dashboardChanged) {
        return 0;
      }
      ShowToast(L"表示データを更新しました", 4000, false);
      return 0;
    }
    case WM_HP_RADAR_UPDATED:
      if (renderer_) renderer_->NotifyRadarUpdated();
      return 0;
    case WM_HP_SWITCHBOT_UPDATED:
      if (renderer_) renderer_->LoadSwitchBot(dataDir_ / L"switchbot.json");
      return 0;
    case WM_HP_SENSOR_UPDATED: {
      if (!sensors_ || !renderer_) return 0;
      const SensorSnapshot snapshot = sensors_->Snapshot();
      renderer_->UpdateSensors(snapshot);
      UpdateAirHistory(snapshot);
      return 0;
    }
    case kStationheadLeaderboardCaptureWakeMessage:
      // Leaderboard collection is independent of the playback feature toggle.
      // Leaderboard diagnostics and capture-spool writes share this wake channel.
      // Re-arm the central timer as well as refreshing Cloud so deadlines that are
      // moved earlier by asynchronous WebView2 callbacks are observed promptly.
      ScheduleNextTick(1);
      if (cloud_) cloud_->RefreshNow();
      return 0;

    case WM_HP_PRIMARY_RELOAD_READY:
      return stationheadEnabled_ && stationhead_ ? 1 : 0;
    case WM_HP_STATIONHEAD_CHANGED: {
      if (!stationheadEnabled_) return 0;
      bool handled = false;
      for (size_t i = 0; i < stationheadPeers_.size(); ++i) {
        if (!stationheadPeerStarted_[i] || !stationheadPeers_[i]) continue;
        const uint32_t changes = stationheadPeers_[i]->ConsumeChangeFlags();
        if (changes == StationheadChangeNone) continue;
        if ((changes & StationheadChangeShowPlayer) != 0) {
          stationheadPeers_[i]->ShowAfterAudioStop();
        }
        handled = true;
      }
      if (stationheadStarted_ && stationhead_) {
        const uint32_t changes = stationhead_->ConsumeChangeFlags();
        if (changes != StationheadChangeNone) {
          if ((changes & StationheadChangeShowPlayer) != 0) {
            stationhead_->ShowAfterAudioStop();
          }
          handled = true;
        }
      }
      if (!handled) return 0;
      MarkStationheadPlacementDirty();
      ApplyStationheadWindowPlacement();
      ScheduleNextTick(1);
      return 0;
    }
    case WM_HP_CONFIG_UPDATED:
      ShowToast(L"クラウド設定を保存しました。再起動時に適用します", 5000);
      return 0;
    case WM_HP_COMMANDS_UPDATED:
      ProcessRemoteCommands();
      return 0;
    case kUpdateResultMessage: {
      std::unique_ptr<wchar_t[]> updateMessage(reinterpret_cast<wchar_t*>(lParam));
      if (updateMessage && updateMessage[0] != L'\0') {
        ShowToast(updateMessage.get(), 7000);
      }
      return 0;
    }
    case WM_CLOSE:
      DestroyWindow(window_);
      return 0;
    case WM_DESTROY:
      PostQuitMessage(exitCode_);
      return 0;
  }
  return DefWindowProcW(window_, message, wParam, lParam);
}

}  // namespace hp
