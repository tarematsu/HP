#pragma once
#include "common.h"

namespace hp {

// One low-load monitoring snapshot for Muse auto-monitoring. The screenshot
// is the dashboard window only (never the whole desktop), downscaled and
// JPEG-encoded; callers pass includeScreenshot=false outside the main tab.
struct NativeMonitorInput {
  HWND window = nullptr;
  std::wstring deviceId;
  std::wstring appVersion;
  std::string reason;        // hourly | error | startup | forced-update
  std::string screenState;   // main | stationhead | auth | onward-paused ...
  std::vector<std::wstring> errors;
  int cloudFailures = 0;
  std::wstring forcedUpdate;
  int64_t uptimeSec = 0;
  bool includeScreenshot = false;
};

// Builds the JSON body for POST /v1/native-monitor. Never throws.
std::string BuildNativeMonitorPayload(const NativeMonitorInput& input);

}  // namespace hp
