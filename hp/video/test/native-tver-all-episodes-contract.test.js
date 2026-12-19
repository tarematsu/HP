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
  assert.match(
    queue,
    /A redirect or stale page is a recovery condition[\s\S]*state\.startupReloadPending = true;\s*return true;/,
  );
  const recovery = queue.indexOf('if (state.startupReloadPending)');
  const staleGuard = queue.indexOf('if (!sourceMatches) return false;');
  assert.ok(recovery >= 0 && staleGuard > recovery);
  assert.match(queue, /if \(!sourceMatches\) return false;/);
});

test('TVer rejected episodes stay out across phases, cycles and restarts', () => {
  assert.match(queue, /if \(missingFromLatest\) \{/);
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
