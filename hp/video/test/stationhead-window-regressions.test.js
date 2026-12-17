import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { section } from './helpers/section.js';

const source = name => readFileSync(new URL(`../../native/src/${name}`, import.meta.url), 'utf8');
const layout = source('sh_layout.cpp');
const playerHeader = source('sh.h');
const handles = source('app_stationhead_handles.cpp');
const webview = source('sh_webview.cpp');

test('single Stationhead resolves placement against the parent client', () => {
  assert.match(layout, /ResolveStationheadWorkspaceBounds\(/);
  assert.match(layout, /GetClientRect\(parent, &client\)/);
  assert.match(layout, /ResolveStationheadWorkspaceBounds\(window_, bounds\)/);
});

test('background host stays full-client at 360x960 while interactive surfaces use the media panel', () => {
  const behind = section(layout, 'void StationheadPlayer::KeepPlaybackBehindDashboard()',
    'void StationheadPlayer::SetStartupBounds()');
  assert.match(behind, /ApplyStationheadChildLayout/);
  assert.doesNotMatch(behind, /trackBoundaryPlaybackRecoveryPending_/);

  const apply = section(layout, 'void ApplyStationheadChildLayout(',
    '}  // namespace');
  assert.ok(apply.indexOf('SetWindowPos(hostWindow') < apply.indexOf('if (controller)'));
  assert.ok(apply.indexOf('SetWindowPos(authHostWindow') < apply.indexOf('if (authController)'));
});

test('startup and reload keep the same monitor-aware Stationhead controller viewport policy', () => {
  const startup = section(layout, 'void StationheadPlayer::SetStartupBounds()',
    'void StationheadPlayer::SetStartupPreviewBounds(');
  assert.doesNotMatch(startup, /AudioPlaying|compactPlayback|kStationheadCompactPlayback/);
});

test('failed host creation clears public visibility', () => {
  const controllers = section(layout, 'void StationheadPlayer::LayoutControllers()',
    'void StationheadPlayer::SetBounds(');
  assert.match(controllers, /if \(!EnsureHostWindow\(\)\)[\s\S]*status_\.visible = false/);
});

test('recreating WebView is never reported as healthy audio', () => {
  const audio = section(playerHeader, '[[nodiscard]] bool AudioPlaying() const noexcept',
    '[[nodiscard]] int64_t AudioPlayingSince() const noexcept');
  assert.match(audio, /playingSince > 0/);
  assert.match(audio, /!recreating_\.load\(std::memory_order_acquire\)/);
});

test('handle status and foregrounding use live player state', () => {
  const raw = section(handles, 'StationheadStatus StationheadHandleBase::RawStatus() const',
    'StationheadStatus StationheadHandleBase::Status() const');
  assert.match(raw, /player_->AudioPlaying\(\)/);

  const raise = section(handles, 'void StationheadHandleBase::RaiseActiveHost() const',
    'void StationheadHandleBase::ApplyBounds()');
  assert.match(raise, /const auto state = player_->ReadSchedulerState\(\)/);
  assert.match(raise, /const bool interactive = state\.loginRequired \|\| state\.spotifyAuthorization/);
  assert.match(raise, /if \(!interactive && !state\.visible\) return/);
  assert.match(raise, /SWP_NOMOVE \| SWP_NOSIZE/);
});

test('Spotify popup authorization survives playback recreation', () => {
  assert.match(playerHeader, /std::wstring activeAuthorizationUrl_;/);
  const popup = section(webview, 'const HRESULT newWindowResult = webview_->add_NewWindowRequested(',
    'if (FAILED(newWindowResult))');
  assert.match(popup, /CloseAuthWebView\(\);[\s\S]*activeAuthorizationUrl_ = uri/);

  const close = section(webview, 'void StationheadPlayer::CloseWebView()',
    'void StationheadPlayer::CloseAuthWebView()');
  assert.match(close, /pendingAuthorizationUrl_ = resumeUrl/);
  assert.match(close, /status_\.spotifyAuthorization = false/);
});

test('repeated room clicks do not replace an active Spotify authorization popup', () => {
  const popup = section(webview, 'const HRESULT newWindowResult = webview_->add_NewWindowRequested(',
    'if (FAILED(newWindowResult))');
  const activeGuard = popup.indexOf('if (spotifyAuthorization_) {');
  const deferral = popup.indexOf('args->GetDeferral(&deferral)');
  const close = popup.indexOf('CloseAuthWebView();');
  assert.ok(activeGuard >= 0 && deferral > activeGuard && close > deferral);
  assert.match(popup.slice(activeGuard, deferral), /args->put_Handled\(TRUE\);[\s\S]*return S_OK;/);
});

test('completed auth is finalized inside the single handle', () => {
  const release = section(handles, 'void StationheadHandleBase::ReleaseCompletedAuth()',
    'uint32_t StationheadHandleBase::ConsumeChangeFlags()');
  assert.match(release, /player_->FinalizeCompletedAuth\(\)/);

  const flags = section(handles, 'uint32_t StationheadHandleBase::ConsumeChangeFlags()',
    'void StationheadHandleBase::AssignPlayer(');
  assert.match(flags, /StationheadChangeReleaseAuth/);
  assert.match(flags, /player_->FinalizeCompletedAuth\(\)/);
});

test('required WebView events fail closed into recreation', () => {
  for (const result of ['newWindowResult', 'webMessageResult', 'processFailedResult']) {
    assert.match(webview, new RegExp(`if \\(FAILED\\(${result}\\)\\) \\{[\\s\\S]*ScheduleRecreate\\(`));
  }
});
