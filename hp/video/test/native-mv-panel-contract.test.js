import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readExpandedNativeSource } from './helpers/read-expanded-native-source.js';

const mediaBase = readFileSync(
  new URL('../../native/src/renderer_panels/media_section_base.inc', import.meta.url), 'utf8');
const mediaHost = readFileSync(
  new URL('../../native/src/renderer_panels/media_host.inc', import.meta.url), 'utf8');
const webviewPolicy = readFileSync(
  new URL('../../native/src/webview_feature_policy.h', import.meta.url), 'utf8');
const mediaWindow = readFileSync(
  new URL('../../native/src/renderer_panels/media_host_window.inc', import.meta.url), 'utf8');
const mediaViewport = readFileSync(
  new URL('../../native/src/renderer_panels/media_viewport_policy.inc', import.meta.url), 'utf8');
const radarSection = readFileSync(
  new URL('../../native/src/renderer_panels/radar_section.inc', import.meta.url), 'utf8');
const mediaWrapper = readFileSync(
  new URL('../../native/src/renderer_panels/media_section.inc', import.meta.url), 'utf8');
const trustedInput = readFileSync(
  new URL('../../native/src/renderer_panels/media_trusted_input.inc', import.meta.url), 'utf8');
const youtubeClean = readFileSync(
  new URL('../../native/src/renderer_panels/media_youtube_policy.inc', import.meta.url), 'utf8');
const youtubeRuntime = readExpandedNativeSource(
  '../../native/src/renderer_panels/media_youtube_control_recovery.inc', import.meta.url);
const tverEpisode = readExpandedNativeSource(
  '../../native/src/renderer_panels/media_tver_episode_loop_policy.inc', import.meta.url);
const nativeWindows = readFileSync(
  new URL('../../native/src/renderer_panels/windows.inc', import.meta.url), 'utf8');
const lifecycle = readFileSync(
  new URL('../../native/src/renderer_lifecycle.cpp', import.meta.url), 'utf8');
const composition = readFileSync(
  new URL('../../native/src/renderer_panels.cpp', import.meta.url), 'utf8');
const webviewEnvironment = readFileSync(
  new URL('../../native/src/shared_webview_environment.cpp', import.meta.url), 'utf8');

test('native dashboard keeps one active media controller on the shared WebView2 environment', () => {
  assert.match(composition, /#include "renderer_panels\/media_section\.inc"/);
  assert.match(nativeWindows, /EnsureNativeMvPanel\(nativeMediaWindow_, dataDir_, mediaBounds\)/);
  assert.match(mediaHost, /webview2-youtube-mv/);
  assert.match(mediaHost, /CreateCoreWebView2ControllerWithOptions/);
  assert.match(mediaHost, /CloseController\(\)/);
  assert.doesNotMatch(mediaHost, /environment_->CreateCoreWebView2Controller\(/);
});

test('native media WebView fills the entire dedicated media cell', () => {
  assert.match(mediaWindow, /const RECT videoBounds = bounds;/);
  assert.doesNotMatch(mediaWindow, /totalHeight \* 16 \/ 9|videoHeight \* 9 \/ 16/);
  assert.match(mediaWindow, /SetWindowPos\([\s\S]*videoBounds\.left[\s\S]*videoBounds\.top/);
});

test('native media viewport removes document margins and scrollbars for YouTube and TVer', () => {
  assert.match(mediaBase, /#include "media_viewport_policy\.inc"/);
  assert.match(mediaHost, /kNativeMediaViewportPolicyScript, nullptr/);
  assert.match(mediaViewport, /overflow:hidden!important/);
  assert.match(mediaViewport, /margin:0!important/);
  assert.match(mediaViewport, /background:#000!important/);
  assert.match(mediaViewport, /::-webkit-scrollbar/);
  assert.match(mediaViewport, /scrollbar-width:none/);
  assert.match(mediaViewport, /#movie_player\{position:fixed!important;inset:0!important/);
  assert.match(mediaViewport, /homepanel-native-media-player/);
  assert.match(mediaViewport, /MutationObserver/);
  assert.match(mediaViewport, /__homePanelNativeMediaViewportInstalled/);
  assert.match(mediaViewport, /DOMContentLoaded', apply/);
});

test('media source composition stays separate from radar drawing', () => {
  assert.doesNotMatch(radarSection, /EnsureNativeMvPanel/);
});

test('media container never paints the rain radar behind WebView2', () => {
  const mediaPaint = nativeWindows.slice(nativeWindows.indexOf('void Renderer::PaintNativeMedia'));
  assert.match(mediaPaint, /BLACK_BRUSH/);
  assert.doesNotMatch(mediaPaint, /StretchRadarInto|radarFrameBitmap_|雨雲レーダー/);
});

test('YouTube and TVer reuse one profile and navigate the same controller', () => {
  assert.match(mediaBase, /kNativeMediaProfile\[\] = L"media-youtube"/);
  assert.match(mediaHost, /put_ProfileName\(CurrentProfileName\(\)\)/);
  assert.match(mediaHost, /put_IsInPrivateModeEnabled\(FALSE\)/);
  assert.match(mediaHost, /Phase::YouTube \? SwitchToTver\(\) : SwitchToYouTube\(\)/);
  assert.doesNotMatch(
    mediaHost,
    /void SwitchToYouTube\(\) noexcept[\s\S]*CloseController\(\)[\s\S]*void SwitchToTver/,
  );
});

test('phase clock is removed while cursor hiding remains', () => {
  assert.match(mediaWrapper, /kNativeMediaCursorSuppressionScript/);
  assert.match(mediaWrapper, /cursor:none !important/);
  assert.match(mediaWindow, /windowClass\.hCursor = nullptr/);
});

test('YouTube preserves playlist playback, one-shot 360p, captions off, skip and robust fullscreen', () => {
  assert.match(mediaBase, /homepanel-cloud\.tarematsu\.workers\.dev\/v1\/native\/youtube-start/);
  assert.match(youtubeRuntime, /setOption\('captions', 'track', \{\}\)/);
  assert.match(youtubeRuntime, /\.ytp-ad-skip-button-modern/);
  assert.match(youtubeRuntime, /homepanel:youtube-fullscreen-key/);
  assert.match(youtubeRuntime, /fullscreenKeyRequestedAt/);
  assert.match(youtubeRuntime, /fullscreenApplied: false/);
  assert.doesNotMatch(youtubeRuntime, /document\.documentElement.*observe/);
});

test('YouTube clean player renders content video while preserving Skip Ad', () => {
  assert.match(youtubeClean, /kNativeMediaYoutubeCleanPlayerScript/);
  assert.match(
    youtubeClean,
    /#movie_player:not\(\.ad-showing\):not\(\.ad-interrupting\) > :not\(\.html5-video-container\)/,
  );
  assert.match(youtubeClean, /#movie_player \.html5-video-container > :not\(video\)/);
  assert.match(youtubeClean, /#movie_player \.ytp-ad-skip-button-modern/);
  assert.match(youtubeClean, /#movie_player \.ytp-share-button/);
  assert.match(youtubeClean, /opacity:\s*1 !important/);
  assert.doesNotMatch(youtubeClean, /MutationObserver|homepanel:youtube-wake/);
});

test('TVer playback uses one event runtime plus redesigned current-player settings reconciliation', () => {
  assert.match(tverEpisode, /video\.volume = 1\.0/);
  assert.doesNotMatch(tverEpisode, /__homePanelTverEpisodeQueue|sessionStorage|location\.replace/);
  assert.doesNotMatch(tverEpisode, /addEventListener\('ratechange'/);
  assert.match(mediaHost, /BeginTverPlaybackMonitor\(\)/);
  assert.match(mediaHost, /ProbeTverWatchdog\(\)/);
});

test('TVer media initialization performs one pointer wake without burst polling', () => {
  assert.match(mediaWrapper, /message == L"homepanel:tver-media-init"/);
  assert.match(mediaWrapper, /NativeMediaTverMarkMediaReady\(source\)/);
  assert.match(trustedInput, /NativeMediaDispatchTrustedMove\(webview, x, y\)/);
});

test('TVer ads prioritize Skip while redesigned settings suppress premature fullscreen', () => {
  const adStart = tverEpisode.indexOf('if (adActive) {');
  const skip = tverEpisode.indexOf("arm(skip, 'skip-ad', 600)", adStart);
  const fullscreen = tverEpisode.indexOf('if (!fullscreen()) return requestFullscreen();', skip);
  assert.ok(adStart >= 0 && skip > adStart && fullscreen > skip);
  assert.match(tverEpisode, /state\.fullscreenCornerTapAt/);
  const branch = tverEpisode.slice(adStart, fullscreen);
  assert.doesNotMatch(branch, /video\.play\(|video\.volume = 1\.0|playbackRate = 1\.75/);
});

test('TVer completion reuses the existing controller through the host navigation path', () => {
  assert.match(mediaWrapper, /message == L"homepanel:tver-ended"/);
  assert.match(mediaWrapper, /NativeMediaTverAdvanceEpisode\(source\)/);
  assert.match(
    mediaWrapper,
    /PostMessageW\(hostWindow, WM_TIMER,\s*kNativeMediaNavigationRetryTimer, 0\)/,
  );
  assert.doesNotMatch(mediaWrapper, /sender->Navigate/);
});

test('media UDF blocks images and downloadable fonts while auth UDFs keep images enabled', () => {
  assert.match(
    mediaHost,
    /SharedWebViewEnvironment::Instance\(\)\.Acquire\(\s*userDataFolder_, false, false,/,
  );
  assert.doesNotMatch(mediaHost, /webResourceRequestedToken_/);
  assert.doesNotMatch(mediaHost, /add_WebResourceRequested|AddWebResourceRequestedFilter/);

  const fullResourceStart = webviewEnvironment.indexOf(
    'constexpr wchar_t kFullResourceWebView2Arguments[]',
  );
  const stationheadStart = webviewEnvironment.indexOf(
    'constexpr wchar_t kStationheadWebView2Arguments[]',
  );
  assert.ok(fullResourceStart >= 0 && stationheadStart > fullResourceStart);
  const fullResourceArguments = webviewEnvironment.slice(fullResourceStart, stationheadStart);
  assert.match(fullResourceArguments, /MediaRouter/);
  assert.match(fullResourceArguments, /Translate/);
  assert.match(fullResourceArguments, /OptimizationGuideModelDownloading/);
  assert.match(fullResourceArguments, /AutofillServerCommunication/);
  assert.doesNotMatch(fullResourceArguments, /BackForwardCache|HardwareSecureDecryption/);

  assert.match(webviewPolicy, /put_IsScriptEnabled\(TRUE\)/);
  assert.match(webviewPolicy, /put_AreDevToolsEnabled\(FALSE\)/);
  assert.doesNotMatch(lifecycle, /StopNativeMvPlayback/);
  assert.match(nativeWindows, /nativeDashboardVisible_ && nativeMediaWindow_/);
});

test('native media crops video to fill the panel for YouTube and TVer only', () => {
  assert.ok(mediaViewport.includes("#movie_player video{display:block!important;object-fit:cover!important;object-position:center center!important;}"));
  assert.ok(mediaViewport.includes(".homepanel-native-media-player video{position:absolute!important;inset:0!important;display:block!important;width:100%!important;height:100%!important;"));
  // Player JS letterbox offsets (inline left/top) must be pinned, or the
  // full-height video is pushed down leaving a black bar at the top.
  assert.match(mediaViewport, /#movie_player \.html5-video-container,#movie_player video\{position:absolute!important;inset:0!important;/);
  assert.match(mediaViewport, /transform:none!important/);
  assert.match(mediaViewport, /object-position:center center!important/);
  // X must stay untouched: the black fill CSS covered the timeline and
  // overflow:hidden stopped the collector/like window scrolling.
  assert.ok(!mediaViewport.includes("x.com"));
  assert.match(mediaViewport, /if \(!youtube && !tver\) return false;/);
  assert.match(mediaViewport, /if \(!tver\) return true;/);
});
