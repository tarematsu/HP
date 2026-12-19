import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readExpandedNativeSource } from './helpers/read-expanded-native-source.js';

const runtime = readExpandedNativeSource(
  '../../native/src/renderer_panels/media_tver_episode_loop_policy.inc', import.meta.url);
const episodeRuntime = readFileSync(
  new URL('../../native/src/renderer_panels/media_tver_control_recovery.inc', import.meta.url), 'utf8');
const queue = readFileSync(
  new URL('../../native/src/renderer_panels/media_tver_cloud_queue_refresh.inc', import.meta.url), 'utf8');
const host = readFileSync(
  new URL('../../native/src/renderer_panels/media_host.inc', import.meta.url), 'utf8');
const wrapper = readFileSync(
  new URL('../../native/src/renderer_panels/media_section.inc', import.meta.url), 'utf8');

test('TVer advances only through the native cloud-owned episode queue', () => {
  assert.doesNotMatch(runtime + wrapper, /__homePanelTverEpisodeQueue|sessionStorage/);
  assert.doesNotMatch(episodeRuntime, /location\.(?:replace|assign)\(/);
});

test('TVer natural completion is captured from the active program media only', () => {
  assert.match(runtime, /state\.programKey/);
  assert.doesNotMatch(
    runtime,
    /episodeMaxPlaybackMs|episodeStartedAt|episodeLimitTimer|postrollGraceMs/,
  );
});

test('TVer startup failures reload once, then skip the episode early', () => {
  assert.match(queue, /kNativeMediaTverStartupTimeoutMs = 10ULL \* 1000ULL/);
  assert.match(queue, /kNativeMediaTverStartupFailureLimit = 2/);
  assert.match(queue, /\+\+state\.startupFailureCount/);
  assert.match(
    queue,
    /startupFailureCount < kNativeMediaTverStartupFailureLimit[\s\S]*NativeMediaTverRejectEpisodeLocked\(state, state\.currentEpisodeId\)/,
  );
  assert.match(queue, /startupReloadPending = false/);
  assert.match(queue, /NativeMediaTverMarkNavigationStarted/);
  assert.match(queue, /NativeMediaTverMarkMediaReady/);
  assert.match(queue, /NativeMediaTverStartupExpired/);
  assert.match(queue, /state\.startupReloadPending = true;\s*return true;/);
  assert.match(queue, /if \(state\.startupReloadPending\)/);
  assert.match(host, /NativeMediaTverStartupExpired\(source, now\)/);
  assert.match(host, /NativeMediaTverAdvanceEpisode\(source\)/);
  assert.doesNotMatch(queue, /document\.querySelectorAll|setTimeout|setInterval/);
});

test('TVer stale or redirected pages cannot consume the current queue item', () => {
  assert.match(queue, /!NativeMediaTverSourceMatchesEpisode\(source, state\.currentEpisodeId\)/);
  // Redirects and feed churn are not instant reloads: they share the
  // startup inactivity timeout so a progressing startup is not yanked.
  assert.match(
    queue,
    /A redirect or stale page[\s\S]*inactivity timeout/,
  );
  const recovery = queue.indexOf('if (state.startupReloadPending)');
  const staleGuard = queue.indexOf('if (!sourceMatches) return false;');
  assert.ok(recovery >= 0 && staleGuard > recovery);
  assert.match(queue, /if \(!sourceMatches\) return false;/);
});

test('TVer playing episodes are never yanked by the startup watchdog', () => {
  // Once playback is reported the watchdog is disarmed before any
  // redirect/feed-churn check, and a played episode is never rejected
  // for dropping out of the latest feed.
  assert.match(
    queue,
    /NativeMediaTverStartupExpired[\s\S]*if \(state\.mediaReady \|\| state\.navigationStartedAt == 0\) return false;/,
  );
  assert.match(queue, /if \(missingFromLatest && !state\.mediaReady\)/);
  // Startup progress (questionnaire/poster/preroll/buffering) extends the
  // inactivity window within a per-attempt cap instead of reloading a
  // playable episode mid-startup.
  assert.match(queue, /kNativeMediaTverStartupProgressCapMs = 60ULL \* 1000ULL/);
  assert.match(queue, /NativeMediaTverMarkStartupProgress/);
  assert.match(episodeRuntime, /homepanel:tver-startup-progress/);
  assert.match(episodeRuntime, /reportStartupProgress\(\);/);
  assert.match(wrapper, /message == L"homepanel:tver-startup-progress"/);
  assert.match(wrapper, /NativeMediaTverMarkStartupProgress\(source\)/);
  // A preroll-to-program element swap on the same episode must not
  // re-arm the unplayable checks after playback started.
  assert.match(
    episodeRuntime,
    /state\.mediaInitPath !== location\.pathname[\s\S]*state\.mediaInitSent = false/,
  );
});

test('TVer rejected episodes stay out across phases, cycles and restarts', () => {
  assert.match(queue, /if \(missingFromLatest && !state\.mediaReady\) \{/);
  assert.match(queue, /NativeMediaTverRejectEpisodeLocked\(state, state\.currentEpisodeId\)/);
  assert.match(queue, /kNativeMediaTverRejectedTtlMs =\s*24LL \* 60LL \* 60LL \* 1000LL/);
  assert.match(queue, /tver-rejected-episodes\.txt/);
  assert.match(queue, /NativeMediaTverLoadRejectedLocked/);
  assert.match(queue, /NativeMediaTverSaveRejectedLocked/);
  assert.match(
    queue,
    /if \(!NativeMediaTverIsRejectedLocked\(state, id\)\) \{\s*rebuilt\.push_back\(id\);/,
  );
  // Phase resets and fresh cycles must not resurrect rejected episodes.
  assert.doesNotMatch(queue, /state\.rejectedEpisodeIds\.clear\(\)/);
  // A mass rejection must not leave the pane black: the oldest rejection
  // is revived, but never the episode that was just rejected.
  assert.match(queue, /id == state\.lastRejectedEpisodeId/);
  assert.match(queue, /state\.rejectedEpisodeIds\.erase\(\*revive\)/);
  assert.doesNotMatch(
    queue,
    /ExecuteScript\s*\(|sessionStorage\s*\.|location\.replace\s*\(/,
  );
});

test('TVer observation stays player-scoped and event-driven', () => {
  assert.doesNotMatch(runtime, /observe\(document\.documentElement/);
});

test('TVer definite unplayable signals reject immediately, never after playback', () => {
  assert.match(episodeRuntime, /homepanel:tver-unplayable/);
  assert.match(episodeRuntime, /配信\(は\|が\)\?終了\|視聴できません\|再生できません/);
  assert.match(
    episodeRuntime,
    /!adActive && !state\.mediaInitSent && \(code === 3 \|\| code === 4\)/,
  );
  assert.match(wrapper, /message == L"homepanel:tver-unplayable"/);
  assert.match(wrapper, /NativeMediaTverRejectCurrentEpisode\(source\)/);
  assert.match(
    queue,
    /NativeMediaTverRejectCurrentEpisode[\s\S]*state\.mediaReady[\s\S]*NativeMediaTverRejectEpisodeLocked/,
  );
});
