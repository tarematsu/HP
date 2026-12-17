import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { section } from './helpers/section.js';

const source = name => readFileSync(new URL(`../../native/src/${name}`, import.meta.url), 'utf8');
const layout = source('sh_layout.cpp');
const handles = source('app_stationhead_handles.cpp');
const audio = source('sh_audio.cpp');

const applyLayout = section(layout, 'void ApplyStationheadChildLayout(',
  '}  // namespace');

test('auth promotion keeps playback alive behind a media-panel auth overlay', () => {
  assert.doesNotMatch(applyLayout, /StationheadOffscreenBounds|offscreen|SW_HIDE/);
});

test('background stays 360x960 while monitor or interactive playback expands to the media panel', () => {
  assert.match(applyLayout, /SetWindowPos\(hostWindow, hostPlacement/);
  assert.match(applyLayout, /SetWindowPos\(authHostWindow, authPlacement/);
  assert.match(
    applyLayout,
    /const bool fullPanelPlayback =[\s\S]*playbackForeground && \(monitorForeground \|\| interactivePlayback\)[\s\S]*const RECT playbackControllerBounds = fullPanelPlayback[\s\S]*RECT\{0, 0, playbackWidth, playbackHeight\}[\s\S]*StationheadPlaybackControllerBounds\(\)/,
  );
  assert.doesNotMatch(applyLayout, /hostWidth = .*: 1|StationheadOffscreenBounds/);
});

test('only interactive surfaces receive WebView2 focus', () => {
  const visible = section(layout, 'void StationheadPlayer::SetVisible(bool visible)',
    'void StationheadPlayer::LayoutControllers()');
  assert.match(visible, /StationheadTabKind::Auth/);
  assert.match(visible, /MoveFocus\(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC\)/);
  assert.match(visible, /WindowContainsFocus/);
});

test('account setup returns the active host', () => {
  const host = section(layout,
    'HWND StationheadPlayer::ActiveHostWindowForAccountSetup() const noexcept',
    '}  // namespace hp');
  assert.match(host, /StationheadTabKind::Auth[\s\S]*return authHostWindow_/);
  assert.match(host, /StationheadTabKind::Stationhead[\s\S]*return hostWindow_/);
});

test('interactive-window predicate remains unchanged after layout refactor', () => {
  const predicate = section(audio,
    'bool StationheadPlayer::NeedsInteractiveWindow() const',
    '}  // namespace hp');
  assert.match(predicate,
    /StationheadTabKind::Stationhead && loginRequired_/);
  assert.match(predicate, /StationheadTabKind::Auth/);
  assert.match(predicate, /spotifyAuthorization_/);
});

test('unchanged bounds still repair z-order and size', () => {
  const playerBounds = section(layout, 'void StationheadPlayer::SetBounds(const RECT& bounds)',
    'void StationheadPlayer::SetForegroundAllowed(');
  assert.match(playerBounds, /LayoutControllers\(\)/);
  assert.doesNotMatch(playerBounds, /EqualRect\(&bounds_, &resolved\)\) return/);

  const handleBounds = section(handles, 'void StationheadHandleBase::SetBounds(const RECT& bounds)',
    'StationheadStatus StationheadHandleBase::RawStatus() const');
  assert.match(handleBounds, /workspaceBounds_ = bounds/);
  assert.match(handleBounds, /ApplyBounds\(\)/);
});
