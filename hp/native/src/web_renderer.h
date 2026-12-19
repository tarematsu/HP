#pragma once
#include "common.h"
#include "dashboard_data.h"
#include "render_state.h"
#include "sensors.h"

namespace hp {

inline constexpr int kRadarCanvasWidth = 640;
inline constexpr int kRadarCanvasHeight = 360;
inline constexpr COLORREF kNativeDashboardBackground = RGB(7, 10, 16);

struct NativeDashboardLayout {
  RECT side{};
  RECT media{};
  RECT main{};
};

inline RECT NormalizeInsetRect(RECT rect, int left, int top, int right, int bottom) {
  rect.left += left;
  rect.top += top;
  rect.right -= right;
  rect.bottom -= bottom;
  if (rect.right <= rect.left) rect.right = rect.left + 1;
  if (rect.bottom <= rect.top) rect.bottom = rect.top + 1;
  return rect;
}

inline NativeDashboardLayout ComputeNativeDashboardLayout(const RECT& bounds) {
  const int clientWidth = std::max(1L, bounds.right - bounds.left);
  const int clientHeight = std::max(1L, bounds.bottom - bounds.top);
  const int marginX = clientWidth * 14 / 1000;
  const int marginY = clientHeight * 20 / 1000;
  const int gapX = std::max(6, clientWidth * 11 / 1000);
  const int gapY = std::max(6, clientHeight * 18 / 1000);

  const RECT inner{bounds.left + marginX, bounds.top + marginY,
                   bounds.right - marginX, bounds.bottom - marginY};
  const int innerWidth = std::max(1L, inner.right - inner.left);
  const int innerHeight = std::max(1L, inner.bottom - inner.top);
  const int sideWidth = innerWidth * 285 / 1000;
  const int rowHeight = std::max(1, (innerHeight - gapY * 2) / 3);
  const int mediaHeight = rowHeight * 2 + gapY;
  const int mainTop = inner.top + mediaHeight + gapY;

  NativeDashboardLayout layout;
  layout.side = RECT{inner.left, inner.top, inner.left + sideWidth, inner.bottom};
  layout.media = RECT{inner.left + sideWidth + gapX, inner.top, inner.right,
                      inner.top + mediaHeight};
  layout.main = RECT{inner.left + sideWidth + gapX, mainTop,
                     inner.right, inner.bottom};
  if (layout.media.right <= layout.media.left) {
    layout.media.right = layout.media.left + 1;
  }
  if (layout.media.bottom <= layout.media.top) {
    layout.media.bottom = layout.media.top + 1;
  }
  if (layout.main.right <= layout.main.left) {
    layout.main.right = layout.main.left + 1;
  }
  if (layout.main.bottom <= layout.main.top) {
    layout.main.bottom = layout.main.top + 1;
  }
  return layout;
}

class Renderer {
 public:
  Renderer(HWND window, int width, int height);
  ~Renderer();
  static void SetGlobalPowerSavingMode(bool enabled);
  void Initialize();
  void Resize(int width, int height);
  void SetBounds(const RECT& bounds);
  void SetVisible(bool visible);
  bool LoadDashboard(const fs::path& jsonPath, bool* changed = nullptr);
  bool LoadSwitchBot(const fs::path& jsonPath, bool* changed = nullptr);
  void Render();
  void Render(HDC dc, const RECT& dirty);
  void UpdateSensors(const SensorSnapshot& sensors);
  void UpdateAirHistory(const std::vector<AirHistorySample>& history);
  void TickNativePanels(int64_t nowMs, bool timerDriven = false);
  void NotifyRadarUpdated();
  UiAction TakePendingAction();

 private:
  struct BitmapCacheEntry {
    HBITMAP bitmap = nullptr;
    uint64_t lastUsed = 0;
  };

  struct PanelBackBuffer {
    HBITMAP bitmap = nullptr;
    int width = 0;
    int height = 0;
  };

  struct EnergyBitmapCache {
    HBITMAP bitmap = nullptr;
    int width = 0;
    int height = 0;
    uint64_t octopusRevision = 0;
    size_t plugRows = 0;
  };

  struct DashboardSourceStamp {
    fs::path path;
    std::uintmax_t size = 0;
    fs::file_time_type modifiedAt{};
    bool valid = false;
  };

  struct NativePanelPaintScope {
    NativePanelPaintScope(Renderer& renderer, HWND hwnd);
    ~NativePanelPaintScope();
    NativePanelPaintScope(const NativePanelPaintScope&) = delete;
    NativePanelPaintScope& operator=(const NativePanelPaintScope&) = delete;
    bool Valid() const { return paintDc != nullptr && dc != nullptr; }

    HWND hwnd = nullptr;
    PAINTSTRUCT paint{};
    HDC paintDc = nullptr;
    HDC dc = nullptr;
    HGDIOBJ previousBitmap = nullptr;
    RECT bounds{};
    RECT dirty{};
  };

  bool EnsureNativeStaticWindows();
  void ApplyNativeStaticBounds();
  void DestroyNativeStaticWindows();
  void SetPowerSavingMode(bool enabled);
  void ApplyDashboardVisibility();

  template <LRESULT (Renderer::*Handler)(HWND, UINT, WPARAM, LPARAM)>
  static LRESULT CALLBACK NativeWndProcThunk(
      HWND hwnd, UINT message, WPARAM wparam, LPARAM lparam) {
    Renderer* renderer =
        reinterpret_cast<Renderer*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    if (message == WM_NCCREATE) {
      auto* createstruct = reinterpret_cast<CREATESTRUCTW*>(lparam);
      renderer = reinterpret_cast<Renderer*>(createstruct->lpCreateParams);
      SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(renderer));
    }
    if (renderer) return (renderer->*Handler)(hwnd, message, wparam, lparam);
    return DefWindowProcW(hwnd, message, wparam, lparam);
  }
  LRESULT HandleNativeStaticMessage(
      HWND hwnd, UINT message, WPARAM wparam, LPARAM lparam);

  enum class FontTier { Small, Medium, Large };
  HFONT TierFont(FontTier tier) const;

  enum class PanelSection {
    Clock,
    ClockTime,
    AirStats,
    AirGraph,
    Weather,
    Radar,
    Energy,
    EnergySwitchBot,
    Card
  };

  void InvalidatePanelSection(HWND window, PanelSection section);
  void PaintNativeSide(HWND hwnd);
  void PaintNativeMain(HWND hwnd);
  void PaintNativeMedia(HWND hwnd);
  void DrawAirSection(HDC dc, const RECT& card);
  void DrawWeatherSection(HDC dc, const RECT& card);
  void DrawRadarSection(HDC dc, const RECT& card);
  void DrawEnergySection(HDC dc, const RECT& card);
  void DrawEnergySectionUncached(HDC dc, const RECT& card);
  void DrawEnergySwitchBotSection(HDC dc, const RECT& card);
  void DrawCardSection(HDC dc, const RECT& card);
  HBITMAP NativePanelBackBuffer(HWND hwnd, HDC dc, int width, int height);
  void ReleaseNativePanelBackBuffer(HWND hwnd);
  void ReleaseNativePanelSurfaces() noexcept;
  void ResetNativeBitmapCaches() noexcept;
  void QueueAction(UiAction action);
  HBITMAP NativeWeatherIconBitmap(
      const std::wstring& icon, bool night, int width, int height);
  HBITMAP NativeServiceIconBitmap(
      const std::wstring& fileName, int width, int height);
  void StartRadarCompose();
  void StopRadarCompose() noexcept;
  void RadarComposeLoop();
  void ComposeRadarFrame();
  void InvalidateAllNativePanels();

  struct NativePanelSlot {
    HWND Renderer::* window;
    RECT NativeDashboardLayout::* rect;
    const wchar_t* title;
    int id;
  };

  static const std::array<NativePanelSlot, 3>& NativePanelSlots();

  HWND window_{};
  HWND nativeSideWindow_{};
  HWND nativeMainWindow_{};
  HWND nativeMediaWindow_{};
  SensorSnapshot nativeSensors_{};
  std::vector<AirHistorySample> nativeAirHistory_;
  DashboardSnapshot nativeDashboard_{};
  int width_ = 0;
  int height_ = 0;
  RECT bounds_{};
  bool requestedDashboardVisible_ = true;
  bool powerSavingMode_ = false;
  bool nativeDashboardVisible_ = true;
  bool nativePanelTimerActive_ = false;
  bool nativeClockReady_ = false;
  SYSTEMTIME nativeClockNow_{};
  std::wstring nativeClockDateText_ = L"時刻同期中";
  std::wstring nativeClockTimeText_ = L"--:--:--";
  std::wstring nativeClockWasteText_;
  int nativeClockDayKey_ = 0;
  int64_t nativeClockSecondKey_ = -1;
  // Cell rectangles captured by the last clock paint. The one-second tick
  // invalidates only the cells whose glyph changed (usually one digit)
  // instead of the whole time rectangle.
  std::array<RECT, 8> nativeClockCellRects_{};
  bool nativeClockCellsValid_ = false;
  fs::path rootDir_;
  fs::path dataDir_;
  std::atomic<bool> shuttingDown_{false};
  std::string dashboardUtf8_;
  std::string switchbotUtf8_;
  DashboardSourceStamp dashboardSourceStamp_{};
  DashboardSourceStamp switchbotSourceStamp_{};
  mutable std::mutex actionMutex_;
  UiAction pendingAction_ = UiAction::None;
  std::map<std::wstring, BitmapCacheEntry> nativeWeatherIconBitmaps_;
  uint64_t nativeWeatherIconUseCounter_ = 0;
  PanelBackBuffer nativeBackBuffer_;
  EnergyBitmapCache energyBitmapCache_{};
  std::thread radarComposeThread_;
  std::condition_variable radarComposeWake_;
  std::mutex radarComposeWakeMutex_;
  mutable std::mutex radarFrameMutex_;
  HBITMAP radarFrameBitmap_ = nullptr;
  std::wstring radarSignature_;
  std::string radarJsonStamp_;
  // Both fields are guarded by radarFrameMutex_. An unchanged local PNG can
  // skip path/UTF-8 signature construction and image decoding on a wake.
  fs::path radarFrameSourcePath_;
  std::string radarPngStamp_;
  std::map<std::wstring, int64_t> radarFailedTiles_;
  bool radarComposePending_ = false;
  std::atomic<bool> radarComposeStarted_{false};
  std::atomic<bool> radarComposeStopping_{false};

  inline static Renderer* current_ = nullptr;
  inline static bool globalPowerSavingMode_ = false;
};

}  // namespace hp
