// Native-owned TVer episode queue and cloud refresh.
namespace {
constexpr ULONGLONG kNativeMediaTverCloudQueueRefreshMs =
    55ULL * 60ULL * 1000ULL;
// Retry an unavailable cloud feed without spawning a network thread on every
// player navigation. The cloud feed regenerates hourly, so successful
// refreshes retain a 55-minute cadence aligned to that cycle.
constexpr ULONGLONG NativeMediaTverCloudRetryDelayMs(unsigned failures) noexcept {
  return failures <= 1 ? 30'000ULL
      : failures == 2 ? 60'000ULL
      : failures == 3 ? 180'000ULL
      : 300'000ULL;
}
static_assert(NativeMediaTverCloudRetryDelayMs(1) == 30'000ULL);
static_assert(NativeMediaTverCloudRetryDelayMs(4) == 300'000ULL);
// Keep the startup watchdog short, but measure inactivity rather than
// time since navigation: page load, questionnaire autofill, the poster
// click, a preroll in a separate element and plain buffering can keep a
// playable episode short of actual playback for well over 10 seconds, and
// reloading then restarts the whole sequence so the second attempt fails
// the same way and a playable episode gets rejected. The page therefore
// reports startup progress (questionnaire/poster/ad/buffering) and each
// report extends the 10-second inactivity window, capped per attempt so a
// stuck questionnaire still skips. A black/dead player reports nothing
// and is still gone in ~20 seconds (one reload, then reject).
constexpr ULONGLONG kNativeMediaTverStartupTimeoutMs = 10ULL * 1000ULL;
constexpr ULONGLONG kNativeMediaTverStartupProgressCapMs = 60ULL * 1000ULL;
constexpr unsigned kNativeMediaTverStartupFailureLimit = 2;
// Rejected episodes stay out of the queue across phases, cycles and app
// restarts for 24 hours. The cloud feed drops dead episodes on its own
// cycle; the TTL only guards against a transient outage rejecting a
// playable episode forever.
constexpr int64_t kNativeMediaTverRejectedTtlMs =
    24LL * 60LL * 60LL * 1000LL;
constexpr size_t kNativeMediaTverRejectedLimit = 500;
// Retained as the neutral/default duration for legacy contracts. Runtime X
// boundary checks use the duration drawn for the current TVer phase.
constexpr ULONGLONG kNativeMediaTverContentPhaseMs = 50ULL * 60ULL * 1000ULL;

struct NativeMediaTverCloudQueueRefreshResult {
  std::wstring generatedAt;
  std::vector<std::wstring> episodeIds;
};

struct NativeMediaTverNativeQueueState {
  std::mutex mutex;
  uint64_t generation = 1;
  ULONGLONG lastAttemptAt = 0;
  ULONGLONG retryAfterAt = 0;
  unsigned consecutiveRefreshFailures = 0;
  ULONGLONG phaseStartedAt = 0;
  bool phaseActive = false;
  bool inFlight = false;
  std::optional<NativeMediaTverCloudQueueRefreshResult> ready;
  std::vector<std::wstring> latestEpisodeIds;
  std::vector<std::wstring> queueEpisodeIds;
  std::vector<std::wstring> consumedEpisodeIds;
  // Episode id -> rejection expiry (unix ms). Persisted to disk so an
  // unplayable episode does not come back on the next phase or restart.
  std::map<std::wstring, int64_t> rejectedEpisodeIds;
  bool rejectedLoaded = false;
  std::wstring lastRejectedEpisodeId;
  std::wstring currentEpisodeId;
  std::wstring appliedGeneratedAt;
  ULONGLONG navigationStartedAt = 0;
  // First navigation of the current startup attempt; progress reports may
  // extend navigationStartedAt only within the cap measured from here.
  ULONGLONG startupStartedAt = 0;
  bool startupReloadPending = false;
  bool mediaReady = false;
  unsigned startupFailureCount = 0;
};

NativeMediaTverNativeQueueState& NativeMediaTverNativeQueue() {
  static NativeMediaTverNativeQueueState state;
  return state;
}

void NativeMediaTverRecordRefreshFailureLocked(
    NativeMediaTverNativeQueueState& state) noexcept {
  state.lastAttemptAt = 0;
  if (state.consecutiveRefreshFailures < 4) ++state.consecutiveRefreshFailures;
  ULONGLONG now = GetTickCount64();
  if (now == 0) now = 1;
  state.retryAfterAt =
      now + NativeMediaTverCloudRetryDelayMs(state.consecutiveRefreshFailures);
}

bool NativeMediaTverContainsId(
    const std::vector<std::wstring>& values,
    std::wstring_view id) noexcept {
  return std::find_if(
             values.begin(), values.end(),
             [id](const std::wstring& value) {
               return std::wstring_view(value) == id;
             }) != values.end();
}

hp::fs::path NativeMediaTverRejectedPath() {
  wchar_t executable[MAX_PATH * 4]{};
  if (GetModuleFileNameW(nullptr, executable, _countof(executable)) == 0) {
    return hp::fs::path(L"data") / L"tver-rejected-episodes.txt";
  }
  return hp::fs::path(executable).parent_path() / L"data" /
      L"tver-rejected-episodes.txt";
}

void NativeMediaTverPruneRejectedLocked(
    NativeMediaTverNativeQueueState& state, int64_t nowMs) noexcept {
  try {
    for (auto it = state.rejectedEpisodeIds.begin();
         it != state.rejectedEpisodeIds.end();) {
      if (it->second <= nowMs) {
        it = state.rejectedEpisodeIds.erase(it);
      } else {
        ++it;
      }
    }
    while (state.rejectedEpisodeIds.size() > kNativeMediaTverRejectedLimit) {
      auto oldest = std::min_element(
          state.rejectedEpisodeIds.begin(), state.rejectedEpisodeIds.end(),
          [](const auto& a, const auto& b) { return a.second < b.second; });
      state.rejectedEpisodeIds.erase(oldest);
    }
  } catch (...) {}
}

void NativeMediaTverSaveRejectedLocked(
    NativeMediaTverNativeQueueState& state) noexcept {
  try {
    std::string text;
    for (const auto& [id, expiry] : state.rejectedEpisodeIds) {
      text += hp::WideToUtf8(id);
      text += ' ';
      text += std::to_string(expiry);
      text += '\n';
    }
    hp::AtomicWriteText(NativeMediaTverRejectedPath(), text);
  } catch (...) {}
}

void NativeMediaTverLoadRejectedLocked(
    NativeMediaTverNativeQueueState& state) noexcept {
  if (state.rejectedLoaded) return;
  state.rejectedLoaded = true;
  try {
    std::ifstream input(NativeMediaTverRejectedPath(), std::ios::binary);
    if (!input) return;
    const int64_t nowMs = hp::UnixMillis();
    std::string line;
    while (std::getline(input, line) &&
           state.rejectedEpisodeIds.size() < kNativeMediaTverRejectedLimit) {
      std::istringstream parser(line);
      std::string id;
      int64_t expiry = 0;
      if (!(parser >> id >> expiry)) continue;
      const std::wstring wideId = hp::Utf8ToWide(id);
      // Ignore corrupt or implausible entries instead of trusting the file.
      if (!NativeMediaTverIdIsSafe(wideId) || expiry <= nowMs ||
          expiry > nowMs + 7LL * 24LL * 60LL * 60LL * 1000LL) {
        continue;
      }
      state.rejectedEpisodeIds[wideId] = expiry;
    }
  } catch (...) {}
}

bool NativeMediaTverIsRejectedLocked(
    NativeMediaTverNativeQueueState& state, std::wstring_view id) noexcept {
  NativeMediaTverLoadRejectedLocked(state);
  const auto found = state.rejectedEpisodeIds.find(std::wstring(id));
  if (found == state.rejectedEpisodeIds.end()) return false;
  if (found->second <= hp::UnixMillis()) {
    state.rejectedEpisodeIds.erase(found);
    NativeMediaTverSaveRejectedLocked(state);
    return false;
  }
  return true;
}

void NativeMediaTverRejectEpisodeLocked(
    NativeMediaTverNativeQueueState& state, std::wstring_view id) noexcept {
  if (id.empty()) return;
  NativeMediaTverLoadRejectedLocked(state);
  const int64_t nowMs = hp::UnixMillis();
  state.rejectedEpisodeIds[std::wstring(id)] =
      nowMs + kNativeMediaTverRejectedTtlMs;
  state.lastRejectedEpisodeId = std::wstring(id);
  NativeMediaTverPruneRejectedLocked(state, nowMs);
  NativeMediaTverSaveRejectedLocked(state);
}

std::wstring NativeMediaTverEpisodeUrl(std::wstring_view id) {
  if (!NativeMediaTverIdIsSafe(id)) return {};
  return L"https://tver.jp/episodes/" + std::wstring(id);
}

bool NativeMediaTverSourceMatchesEpisode(
    std::wstring_view source, std::wstring_view id) noexcept {
  if (!NativeMediaTverIdIsSafe(id)) return false;
  const std::wstring marker = L"https://tver.jp/episodes/" + std::wstring(id);
  if (source.compare(0, marker.size(), marker) != 0) return false;
  if (source.size() == marker.size()) return true;
  const wchar_t suffix = source[marker.size()];
  return suffix == L'?' || suffix == L'#' || suffix == L'/';
}

void NativeMediaTverRebuildQueueLocked(
    NativeMediaTverNativeQueueState& state) {
  NativeMediaTverLoadRejectedLocked(state);
  NativeMediaTverPruneRejectedLocked(state, hp::UnixMillis());
  std::vector<std::wstring> rebuilt;
  if (!state.currentEpisodeId.empty() &&
      !NativeMediaTverIsRejectedLocked(state, state.currentEpisodeId)) {
    rebuilt.push_back(state.currentEpisodeId);
  }
  for (const auto& id : state.latestEpisodeIds) {
    if (id == state.currentEpisodeId ||
        NativeMediaTverContainsId(state.consumedEpisodeIds, id) ||
        NativeMediaTverIsRejectedLocked(state, id)) {
      continue;
    }
    rebuilt.push_back(id);
  }

  // Queue exhaustion starts a fresh cycle. Rejected episodes stay out:
  // bringing a dead episode back every cycle is what kept it on screen.
  if (rebuilt.empty() && !state.latestEpisodeIds.empty()) {
    state.consumedEpisodeIds.clear();
    for (const auto& id : state.latestEpisodeIds) {
      if (!NativeMediaTverIsRejectedLocked(state, id)) {
        rebuilt.push_back(id);
      }
    }
  }
  if (rebuilt.empty() && !state.latestEpisodeIds.empty()) {
    // Every listed episode is rejected (e.g. a network outage rejected
    // playable episodes). Revive the oldest rejection instead of leaving
    // the pane black, but never the episode that was just rejected.
    const std::wstring* revive = nullptr;
    int64_t reviveExpiry = 0;
    for (const auto& id : state.latestEpisodeIds) {
      if (id == state.lastRejectedEpisodeId) continue;
      const auto found = state.rejectedEpisodeIds.find(id);
      if (found == state.rejectedEpisodeIds.end()) continue;
      if (!revive || found->second < reviveExpiry) {
        revive = &id;
        reviveExpiry = found->second;
      }
    }
    if (revive) {
      state.rejectedEpisodeIds.erase(*revive);
      NativeMediaTverSaveRejectedLocked(state);
      rebuilt.push_back(*revive);
    }
  }
  state.queueEpisodeIds = std::move(rebuilt);
}

void NativeMediaTverApplyReadyLocked(NativeMediaTverNativeQueueState& state) {
  if (!state.ready) return;
  NativeMediaTverCloudQueueRefreshResult result = std::move(*state.ready);
  state.ready.reset();
  if (!state.appliedGeneratedAt.empty() &&
      result.generatedAt < state.appliedGeneratedAt) {
    return;
  }
  state.appliedGeneratedAt = std::move(result.generatedAt);
  state.latestEpisodeIds = std::move(result.episodeIds);
  NativeMediaTverRebuildQueueLocked(state);
}

void NativeMediaTverResetQueuePhaseLocked(
    NativeMediaTverNativeQueueState& state, bool active) noexcept {
  ++state.generation;
  if (state.generation == 0) ++state.generation;
  state.lastAttemptAt = 0;
  state.retryAfterAt = 0;
  state.consecutiveRefreshFailures = 0;
  ULONGLONG now = GetTickCount64();
  state.phaseStartedAt = active ? (now == 0 ? 1 : now) : 0;
  state.phaseActive = active;
  state.inFlight = false;
  state.ready.reset();
  state.latestEpisodeIds.clear();
  state.queueEpisodeIds.clear();
  state.consumedEpisodeIds.clear();
  // Rejected episodes intentionally survive phase changes (24h TTL,
  // persisted); clearing them here brought dead episodes back every phase.
  NativeMediaTverLoadRejectedLocked(state);
  NativeMediaTverPruneRejectedLocked(state, hp::UnixMillis());
  state.currentEpisodeId.clear();
  state.appliedGeneratedAt.clear();
  state.navigationStartedAt = 0;
  state.startupStartedAt = 0;
  state.startupReloadPending = false;
  state.mediaReady = false;
  state.startupFailureCount = 0;
}

void NativeMediaTverPrepareCloudQueueRefresh(
    HWND hostWindow, const std::shared_ptr<std::atomic<bool>>& alive,
    bool force) noexcept {
  if (!hostWindow || !IsWindow(hostWindow) || !alive) return;
  auto& state = NativeMediaTverNativeQueue();
  uint64_t generation = 0;
  {
    std::lock_guard lock(state.mutex);
    if (!state.phaseActive) return;
    NativeMediaTverApplyReadyLocked(state);
    ULONGLONG now = GetTickCount64();
    if (now == 0) now = 1;
    if (state.inFlight ||
        (!force && state.retryAfterAt > now) ||
        (!force && state.lastAttemptAt &&
         now - state.lastAttemptAt < kNativeMediaTverCloudQueueRefreshMs)) {
      return;
    }
    state.inFlight = true;
    state.lastAttemptAt = now;
    generation = state.generation;
  }

  try {
    std::thread([generation, hostWindow, alive] {
      NativeMediaTverComApartment apartment;
      NativeMediaTverCloudQueueRefreshResult result;
      if (SUCCEEDED(apartment.result)) {
        try {
          const auto cloudFeed = NativeMediaTverParseCloudFeed(
              NativeMediaTverFetchCloudFeed());
          result.generatedAt =
              cloudFeed.GetNamedString(L"generatedAt", L"").c_str();
          result.episodeIds = NativeMediaTverCloudFeedEpisodeIds(cloudFeed);
        } catch (...) {}
      }

      if (!alive->load(std::memory_order_acquire)) return;
      auto& shared = NativeMediaTverNativeQueue();
      bool postWake = false;
      {
        std::lock_guard lock(shared.mutex);
        if (!shared.phaseActive || shared.generation != generation) return;
        shared.inFlight = false;
        if (!result.generatedAt.empty() && !result.episodeIds.empty()) {
          shared.retryAfterAt = 0;
          shared.consecutiveRefreshFailures = 0;
          shared.ready = std::move(result);
          postWake = true;
        } else {
          // Retain the current episode; only throttle cloud-feed re-fetches.
          NativeMediaTverRecordRefreshFailureLocked(shared);
        }
      }
      if (postWake && IsWindow(hostWindow)) {
        PostMessageW(hostWindow, WM_TIMER, kNativeMediaTverWatchdogTimer, 0);
      }
    }).detach();
  } catch (...) {
    std::lock_guard lock(state.mutex);
    if (state.generation == generation) {
      state.inFlight = false;
      NativeMediaTverRecordRefreshFailureLocked(state);
    }
  }
}

void NativeMediaTverBeginQueuePhase(
    HWND hostWindow,
    const std::shared_ptr<std::atomic<bool>>& alive) noexcept {
  auto& state = NativeMediaTverNativeQueue();
  {
    std::lock_guard lock(state.mutex);
    NativeMediaTverResetQueuePhaseLocked(state, true);
  }
  NativeMediaTverPrepareCloudQueueRefresh(hostWindow, alive, true);
}

void NativeMediaTverEndQueuePhase() noexcept {
  auto& state = NativeMediaTverNativeQueue();
  std::lock_guard lock(state.mutex);
  NativeMediaTverResetQueuePhaseLocked(state, false);
}

std::wstring NativeMediaTverCurrentEpisodeUrl(
    HWND hostWindow,
    const std::shared_ptr<std::atomic<bool>>& alive) noexcept {
  NativeMediaTverPrepareCloudQueueRefresh(hostWindow, alive, false);
  auto& state = NativeMediaTverNativeQueue();
  std::lock_guard lock(state.mutex);
  if (!state.phaseActive) return {};
  NativeMediaTverApplyReadyLocked(state);
  if (state.currentEpisodeId.empty()) {
    if (state.queueEpisodeIds.empty()) NativeMediaTverRebuildQueueLocked(state);
    if (state.queueEpisodeIds.empty()) return {};
    state.currentEpisodeId = state.queueEpisodeIds.front();
    state.navigationStartedAt = 0;
    state.startupStartedAt = 0;
    state.startupReloadPending = false;
    state.mediaReady = false;
    state.startupFailureCount = 0;
  }
  return NativeMediaTverEpisodeUrl(state.currentEpisodeId);
}

void NativeMediaTverMarkNavigationStarted(std::wstring_view url) noexcept {
  auto& state = NativeMediaTverNativeQueue();
  std::lock_guard lock(state.mutex);
  if (!state.phaseActive || state.currentEpisodeId.empty() ||
      !NativeMediaTverSourceMatchesEpisode(url, state.currentEpisodeId)) {
    return;
  }
  ULONGLONG now = GetTickCount64();
  if (now == 0) now = 1;
  state.navigationStartedAt = now;
  state.startupStartedAt = now;
  state.startupReloadPending = false;
  state.mediaReady = false;
}

// Actual playback on any TVer episode page disarms the watchdog, even if
// TVer redirected to a URL that no longer matches the queue item exactly:
// interrupting a playing episode to reload the queue item is worse than
// the queue drifting from what is on screen. The message handler already
// restricts this to tver.jp/episodes/ sources.
void NativeMediaTverMarkMediaReady(std::wstring_view source) noexcept {
  auto& state = NativeMediaTverNativeQueue();
  std::lock_guard lock(state.mutex);
  if (!state.phaseActive || state.currentEpisodeId.empty() ||
      source.find(L"tver.jp/episodes/") == std::wstring_view::npos) {
    return;
  }
  state.mediaReady = true;
  state.navigationStartedAt = 0;
  state.startupStartedAt = 0;
  state.startupReloadPending = false;
  state.startupFailureCount = 0;
}

// The page is visibly on its way to playback (questionnaire autofill,
// poster, preroll, buffering). Extend the inactivity window so a playable
// episode is not reloaded mid-startup, but only within the per-attempt
// cap so a stuck startup still skips.
void NativeMediaTverMarkStartupProgress(std::wstring_view source) noexcept {
  auto& state = NativeMediaTverNativeQueue();
  std::lock_guard lock(state.mutex);
  if (!state.phaseActive || state.currentEpisodeId.empty() ||
      state.mediaReady || state.navigationStartedAt == 0 ||
      source.find(L"tver.jp/episodes/") == std::wstring_view::npos) {
    return;
  }
  ULONGLONG now = GetTickCount64();
  if (now == 0) now = 1;
  if (state.startupStartedAt != 0 && now >= state.startupStartedAt &&
      now - state.startupStartedAt >= kNativeMediaTverStartupProgressCapMs) {
    return;
  }
  state.navigationStartedAt = now;
}

bool NativeMediaTverStartupExpired(
    std::wstring_view source, ULONGLONG now) noexcept {
  auto& state = NativeMediaTverNativeQueue();
  std::lock_guard lock(state.mutex);
  if (!state.phaseActive || state.currentEpisodeId.empty() || source.empty()) {
    return false;
  }
  // Once actual playback was reported, the watchdog never yanks the
  // episode: not for a redirect/stale URL, not for cloud-feed churn
  // dropping the episode from the latest list mid-playback.
  if (state.mediaReady || state.navigationStartedAt == 0) return false;
  // A redirect or stale page, and cloud-feed churn dropping the current
  // episode, are recovery conditions rather than evidence of completion,
  // but they are not instant reloads either: reloading on the first probe
  // that sees them interrupts a startup that is still progressing (and
  // loops when TVer keeps redirecting). They fall through to the same
  // inactivity timeout as a black player; progress reports and actual
  // playback disarm it, and the reload-then-reject path still applies.
  if (now < state.navigationStartedAt ||
      now - state.navigationStartedAt < kNativeMediaTverStartupTimeoutMs) {
    return false;
  }

  ++state.startupFailureCount;
  state.startupReloadPending = true;
  return true;
}

bool NativeMediaTverAdvanceEpisode(std::wstring_view source) noexcept {
  auto& state = NativeMediaTverNativeQueue();
  std::lock_guard lock(state.mutex);
  if (!state.phaseActive || state.currentEpisodeId.empty()) return false;

  const bool sourceMatches =
      NativeMediaTverSourceMatchesEpisode(source, state.currentEpisodeId);
  const bool missingFromLatest =
      !state.latestEpisodeIds.empty() &&
      !NativeMediaTverContainsId(
          state.latestEpisodeIds, state.currentEpisodeId);

  if (state.startupReloadPending) {
    state.startupReloadPending = false;
    state.navigationStartedAt = 0;
    state.startupStartedAt = 0;
    state.mediaReady = false;
    if (state.startupFailureCount < kNativeMediaTverStartupFailureLimit) {
      // Transient failure: reload the same episode. The host navigates
      // CurrentEpisodeUrl(), which still resolves to this queue item.
      return true;
    }
    // The episode never became playable (login wall, questionnaire that
    // cannot be answered, dead stream). Reject it for 24 hours and fall
    // through to advance to the next episode instead of showing a black
    // player for the rest of the phase.
    NativeMediaTverRejectEpisodeLocked(state, state.currentEpisodeId);
    state.startupFailureCount = 0;
  }

  // A delayed end message from a previous document must not consume whichever
  // episode happens to be current now.
  if (!sourceMatches) return false;

  if (missingFromLatest && !state.mediaReady) {
    // Dropped from the feed before ever playing: keep it out. An episode
    // that actually played to its end is only consumed, never rejected.
    NativeMediaTverRejectEpisodeLocked(state, state.currentEpisodeId);
    state.lastAttemptAt = 0;
  }

  if (!NativeMediaTverContainsId(
          state.consumedEpisodeIds, state.currentEpisodeId)) {
    state.consumedEpisodeIds.push_back(state.currentEpisodeId);
  }
  const auto current = std::find(
      state.queueEpisodeIds.begin(), state.queueEpisodeIds.end(),
      state.currentEpisodeId);
  if (current != state.queueEpisodeIds.end()) state.queueEpisodeIds.erase(current);
  state.currentEpisodeId.clear();
  state.navigationStartedAt = 0;
  state.startupStartedAt = 0;
  state.mediaReady = false;
  state.startupFailureCount = 0;
  NativeMediaTverRebuildQueueLocked(state);
  return !state.queueEpisodeIds.empty();
}

// The page reported a definite unplayable signal (media error that cannot
// recover, distribution-ended notice). Reject immediately instead of
// waiting out the startup watchdog. Episodes that already reached actual
// playback are never rejected from here.
bool NativeMediaTverRejectCurrentEpisode(std::wstring_view source) noexcept {
  auto& state = NativeMediaTverNativeQueue();
  std::lock_guard lock(state.mutex);
  if (!state.phaseActive || state.currentEpisodeId.empty() ||
      state.mediaReady ||
      !NativeMediaTverSourceMatchesEpisode(source, state.currentEpisodeId)) {
    return false;
  }
  NativeMediaTverRejectEpisodeLocked(state, state.currentEpisodeId);
  state.currentEpisodeId.clear();
  state.navigationStartedAt = 0;
  state.startupStartedAt = 0;
  state.startupReloadPending = false;
  state.mediaReady = false;
  state.startupFailureCount = 0;
  NativeMediaTverRebuildQueueLocked(state);
  return !state.queueEpisodeIds.empty();
}
}  // namespace
