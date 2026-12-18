#pragma once
#include "cloud_client.h"
#include <map>
#include <set>
#include <mutex>
#include <functional>

namespace hp {

struct TwivideoRedirectResolutionState {
  std::mutex mutex;
  std::atomic<bool> done{false};
  std::atomic<bool> cancelled{false};
  std::vector<std::wstring> urls;
  std::vector<std::pair<std::wstring, std::wstring>> resolvedPairs;
  std::atomic<size_t> attempted{0};
  std::atomic<size_t> resolved{0};
  std::atomic<size_t> failed{0};
  size_t total = 0;
};

class TwivideoCollector {
 public:
  using StatusCallback = std::function<void(const std::wstring&, bool)>;
  TwivideoCollector(HWND window, fs::path userDataFolder, CloudClient& cloud,
                    Logger& log, StatusCallback statusCallback = {});
  ~TwivideoCollector();
  void Start(int64_t nowMs);
  void Stop();
  void Tick(int64_t nowMs);
  void SetBounds(const RECT& bounds);
  int64_t NextWakeAt() const noexcept;
  const std::wstring& StatusText() const noexcept { return statusText_; }
  bool StatusVisible() const noexcept { return !statusText_.empty(); }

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
  void SetStatus(std::wstring text, bool completed = false);

  HWND window_{};
  HWND collectionHostWindow_{};
  fs::path userDataFolder_;
  CloudClient& cloud_;
  Logger& log_;
  StatusCallback statusCallback_;
  std::wstring statusText_;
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
  // apiUrl -> final video URL, persisted across restarts (30-day TTL) so
  // known IDs skip the redirect GET; final URLs are still sent to cloud.
  std::map<std::wstring, std::wstring> resolvedUrlCache_;
  std::shared_ptr<TwivideoRedirectResolutionState> redirectResolution_;
  RECT bounds_{0, 0, 1, 1};
  uint64_t generation_ = 0;
  int64_t timeoutAt_ = 0;
  int64_t hideStatusAt_ = 0;
};

}  // namespace hp
