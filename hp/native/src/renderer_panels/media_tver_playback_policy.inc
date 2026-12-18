// The TVer watchdog is the sole owner of the unified runtime.
// Action coordinates are returned to the native trusted-click dispatcher just
// like the YouTube control recovery path.
namespace {
// Resident-probe bootstrap, mirroring the YouTube watchdog: the two sizeable
// policy scripts (~42 KB combined) are sent and parsed once per document and
// installed as window.__homePanelTverProbe. Every later watchdog wake runs
// only the small dispatch script below instead of re-sending and re-parsing
// the full source over IPC. Strict execution order is preserved: current
// TVer UI reconciliation runs first and can suppress obsolete recovery
// actions before the legacy playback/queue policy evaluates, and the
// recovery result is returned unchanged.
const wchar_t* BuildNativeMediaTverPlaybackWatchdogPolicyScript() noexcept {
  try {
    static const std::wstring script =
        std::wstring(L"(() => { const probe = () => { ") +
        kNativeMediaTverCurrentPlayerSettingsScript + L"; return " +
        kNativeMediaTverControlRecoveryScript +
        L"; }; window.__homePanelTverProbe = probe; return probe(); })()";
    return script.c_str();
  } catch (...) {
    // Allocation failure must not disable playback recovery completely.
    return kNativeMediaTverControlRecoveryScript;
  }
}

const wchar_t* const kNativeMediaTverPlaybackWatchdogPolicyScript =
    BuildNativeMediaTverPlaybackWatchdogPolicyScript();

constexpr wchar_t kNativeMediaTverCachedProbeScript[] = LR"JS(
(() => {
  const probe = window.__homePanelTverProbe;
  return typeof probe === 'function' ? probe() : 'bootstrap';
})()
)JS";

// Kept as a narrow post-trusted-action verifier. Fullscreen targeting itself is
// owned by the unified runtime and its returned bottom-right video coordinate.
constexpr wchar_t kNativeMediaTverForceFullscreenAnyMediaScript[] =
#include "media_tver_playback_policy_force_fullscreen.inc"
;
constexpr const wchar_t* kNativeMediaTverForceFullscreenAdSafeScript =
    kNativeMediaTverForceFullscreenAnyMediaScript;
}  // namespace

#ifdef _MSC_VER
#pragma warning(disable : 6393)
#endif
