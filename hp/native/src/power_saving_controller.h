#pragma once
#include "common.h"
#include <commctrl.h>

#ifdef _MSC_VER
#pragma comment(lib, "Comctl32.lib")
#endif

namespace hp {

class PowerSavingController {
 public:
  PowerSavingController();
  ~PowerSavingController();

  PowerSavingController(const PowerSavingController&) = delete;
  PowerSavingController& operator=(const PowerSavingController&) = delete;

  void InstallForCurrentThread();
  void Uninstall() noexcept;
  static void AttachCurrent(HWND parent);
  static void SetStationheadFeatureEnabled(bool enabled) noexcept;
  [[nodiscard]] static bool IsPowerSavingActive() noexcept {
    return current_ && current_->powerSaving_;
  }

 private:
  enum class AudioMode {
    Media,
    Stationhead,
    StationheadPeer1,
    StationheadPeer2,
    StationheadPeer3,
    StationheadPeer4,
    StationheadPeer5,
    Muted,
  };

  enum class MonitorMode {
    Native,
    ServiceGrid,
    Off,
  };

  struct BrightnessState;

  static constexpr UINT_PTR kScheduleTimer = 1;
  static constexpr UINT_PTR kMvStartupPassTimer = 2;
  static constexpr UINT_PTR kParentSubclassId = 0x48505053;
  static constexpr UINT_PTR kChildSubclassId = 0x48504353;
  // Distinct from WM_HP_CLOUD_UPDATED (WM_APP + 1) so a cloud update can never
  // be interpreted as an overlay raise if routing changes.
  static constexpr UINT kRaiseOverlayMessage = WM_APP + 33;

  static LRESULT CALLBACK ParentSubclassProc(
      HWND window, UINT message, WPARAM wParam, LPARAM lParam,
      UINT_PTR subclassId, DWORD_PTR referenceData);
  static LRESULT CALLBACK ChildSubclassProc(
      HWND window, UINT message, WPARAM wParam, LPARAM lParam,
      UINT_PTR subclassId, DWORD_PTR referenceData);
  static LRESULT CALLBACK OverlayWndProc(
      HWND window, UINT message, WPARAM wParam, LPARAM lParam);

  void ObserveParentMessage(UINT message, WPARAM wParam, LPARAM lParam);
  void Attach(HWND parent);
  void AttachChildWindow(HWND window) noexcept;
  void Detach() noexcept;
  void EnsureOverlay();
  void CheckSchedule(bool force = false);
  void ArmScheduleTimer();
  void RequestMonitorAuthProbe() noexcept;
  void OpenMvStartupInputPass();
  void CloseMvStartupInputPass();
  void ApplyMode(bool enabled);
  void CycleMonitorMode() noexcept;
  void ApplyMonitorMode(MonitorMode mode) noexcept;
  void ApplyStationheadMonitorPlacement() noexcept;
  void CycleAudioMode() noexcept;
  void ApplyAudioMode(AudioMode mode) noexcept;
  void ApplyMinimumBrightness() noexcept;
  void RestoreBrightness() noexcept;
  void RefreshMinimumBrightness() noexcept;
  void LayoutOverlay();
  void PaintOverlay(HWND window);
  RECT ParentControlStackRect() const;
  RECT LocalUpdateButtonRect() const;
  RECT LocalOnwardButtonRect() const;
  RECT LocalPowerButtonRect() const;
  RECT LocalStationheadButtonRect() const;
  RECT LocalMuteButtonRect() const;

  HWND parent_ = nullptr;
  HWND overlay_ = nullptr;
  bool powerSaving_ = false;
  bool onwardPaused_ = false;
  bool stationheadEnabled_ = true;
  MonitorMode monitorMode_ = MonitorMode::Native;
  unsigned monitorStationheadProfile_ = 6;
  bool monitorAuthForeground_ = false;
  uint32_t monitorAuthSlots_ = 0;
  AudioMode audioMode_ = AudioMode::Media;
  bool mediaMuted_ = true;
  bool mvStartupInputPass_ = false;
  bool scheduleInitialized_ = false;
  int64_t nextScheduleBoundaryAt_ = 0;
  std::unique_ptr<BrightnessState> brightnessState_;

  inline static thread_local PowerSavingController* current_ = nullptr;
};

}  // namespace hp
