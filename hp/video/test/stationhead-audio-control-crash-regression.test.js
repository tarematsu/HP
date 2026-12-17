import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { section } from './helpers/section.js';

const audioSource = readFileSync(
  new URL('../../native/src/sh_audio.cpp', import.meta.url),
  'utf8',
);

test('MUTE only updates the persistent playback WebView', () => {
  const audioApplication = section(
    audioSource,
    'void StationheadPlayer::ApplyMute() const noexcept',
    '}  // namespace hp',
  );

  assert.match(audioApplication, /ComPtr<ICoreWebView2> webview = webview_/);
  assert.match(audioApplication, /webview\.As\(&audio\)/);
  assert.match(audioApplication, /audio->put_IsMuted/);
  assert.doesNotMatch(audioApplication, /authWebview_|ExecuteScript|StationheadVolumeScript/);
  assert.doesNotMatch(audioSource, /SetVolume|ApplyVolume|StationheadVolumeScript/);
});
