#pragma once
#include <atomic>

namespace hp {
// "Onward" pause: while set, the app makes no network requests and all
// collectors, media phases and background services stay stopped. The flag
// is process-wide so HTTP entry points on worker threads can gate on it
// without plumbing App state through every client.
inline std::atomic<bool>& OnwardPausedFlag() noexcept {
  static std::atomic<bool> paused{false};
  return paused;
}
inline bool OnwardPaused() noexcept {
  return OnwardPausedFlag().load(std::memory_order_acquire);
}
inline void SetOnwardPaused(bool paused) noexcept {
  OnwardPausedFlag().store(paused, std::memory_order_release);
}
}  // namespace hp
