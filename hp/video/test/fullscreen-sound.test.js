import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));

test('player markup keeps only mute, seek, and fullscreen controls', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const id of ['centerPlayButton', 'seekBar', 'muteButton', 'fullscreenButton']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  for (const id of ['playPauseButton', 'volumeBar']) {
    assert.doesNotMatch(html, new RegExp(`id="${id}"`));
  }
  assert.doesNotMatch(html, /skipButton|data-skip-seconds|persistent-sound/);
  assert.ok(html.indexOf('player-display.js') < html.indexOf('app-resilient.js'));
});

test('player display implements double tap seeking, automatic hiding, and keyboard shortcuts', async () => {
  const source = await readFile(new URL('../public/player-display.js', import.meta.url), 'utf8');
  assert.match(source, /DOUBLE_TAP_DELAY_MS/);
  assert.match(source, /CONTROL_HIDE_DELAY_MS/);
  assert.match(source, /event\.stopImmediatePropagation\(\)/);
  assert.match(source, /key === 'k'/);
  assert.match(source, /key === 'm'/);
  assert.match(source, /key === 'f'/);
});

test('sound defaults off and resets off on return to the app', async () => {
  const playerSource = await readFile(new URL('../public/player-display.js', import.meta.url), 'utf8');
  const appSource = await readFile(new URL('../public/app-resilient.js', import.meta.url), 'utf8');
  assert.doesNotMatch(playerSource, /video-scraper-sound-enabled|video-scraper-volume/);
  assert.match(playerSource, /function resetSoundOff/);
  assert.match(playerSource, /visibilitychange/);
  assert.match(playerSource, /pageshow/);
  assert.match(appSource, /function resetSoundOff/);
  assert.match(appSource, /visibilitychange/);
});

test('new player modules pass syntax checks', () => {
  for (const modulePath of ['public/player-display.js', 'public/playback-gestures.js']) {
    assert.doesNotThrow(() => {
      execFileSync(process.execPath, ['--check', modulePath], {
        cwd: repositoryRoot,
        stdio: 'pipe'
      });
    }, modulePath);
  }
});
