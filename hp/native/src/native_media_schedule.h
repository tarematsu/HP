#pragma once

namespace hp {
// Actual power-saving state, independent of dashboard/monitor visibility.
void SetNativeMediaPowerSavingMode(bool enabled) noexcept;
// Onward pause: blank and stop the media WebView, or resume its phase.
void SetNativeMediaOnwardPaused(bool paused) noexcept;
}  // namespace hp
