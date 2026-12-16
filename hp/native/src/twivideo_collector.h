#pragma once
#include "cloud_client.h"
#include <set>
#include <mutex>

namespace hp {

struct TwivideoRedirectResolutionState {
  std::mutex mutex;
  std::atomic<bool> done{false};
  std::atomic<bool> cancelled{false};
  std::vector<std::wstring> urls;
  size_t attempted = 0;
  size_t failed = 0;
};

class TwivideoCollector {
 public:
  TwivideoCollector(HWND window, fs::path userDataFolder, CloudClient& cloud,
                    Logger& log);
  ~TwivideoCollector();
  void Start(int64_t nowMs);
  void Stop();
  void Tick(int64_t nowMs);
  void SetBounds(const RECT& bounds);
  int64_t NextWakeAt() const noexcept { return timeoutAt_; }

 private:
  void Begin(int64_t nowMs);
  void CreateController(uint64_t generation);
  void ConfigureAndNavigate(uint64_t generation);
  void RunCollectionScript(uint64_t generation);
  void Finish(uint64_t generation, HRESULT result, LPCWSTR json);
  void StartApiRedirectResolution(int64_t nowMs);
  void FinishApiRedirectResolution();
  void ImportCollectedUrls();
  void Fail(int64_t nowMs, std::wstring_view reason);
  void CloseController() noexcept;

  HWND window_{};
  HWND collectionHostWindow_{};
  fs::path userDataFolder_;
  CloudClient& cloud_;
  Logger& log_;
  ComPtr<ICoreWebView2Environment> environment_;
  ComPtr<ICoreWebView2Controller> controller_;
  ComPtr<ICoreWebView2> webview_;
  EventRegistrationToken navigationToken_{};
  EventRegistrationToken messageToken_{};
  EventRegistrationToken imageRequestToken_{};
  EventRegistrationToken newWindowToken_{};
  std::shared_ptr<std::atomic<bool>> alive_;
  bool started_ = false;
  bool creating_ = false;
  bool running_ = false;
  bool completed_ = false;
  bool resolving_ = false;
  size_t pageIndex_ = 0;
  std::set<std::wstring> collectedUrls_;
  std::set<std::wstring> collectedApiUrls_;
  std::shared_ptr<TwivideoRedirectResolutionState> redirectResolution_;
  RECT bounds_{0, 0, 1, 1};
  uint64_t generation_ = 0;
  int64_t timeoutAt_ = 0;
};

}  // namespace hp
