import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  MAX_AUTO_DISPATCHES,
  NATIVE_RELEASE_PATHSPECS,
  classifyFailedSteps,
  decideWatchdogAction,
  manifestVersionStartMs,
} from '../.github/scripts/native-release-watchdog.mjs';
import { nativeReleaseRequired } from '../.github/scripts/github-release-status.mjs';

const buildWorkflow = readFileSync(
  new URL('../.github/workflows/native-windows-build.yml', import.meta.url), 'utf8',
);
const watchdogWorkflow = readFileSync(
  new URL('../.github/workflows/native-release-watchdog.yml', import.meta.url), 'utf8',
);

function run(overrides = {}) {
  return {
    status: 'completed',
    conclusion: 'failure',
    event: 'push',
    coversLatestNative: true,
    failedStage: 'transient',
    ...overrides,
  };
}

test('watchdog is quiet when the manifest covers the latest native commit', () => {
  assert.equal(decideWatchdogAction({ manifestCurrent: true, runs: [] }).action, 'ok');
  assert.equal(
    decideWatchdogAction({ manifestCurrent: true, runs: [run()] }).action, 'ok',
  );
});

test('watchdog waits while a covering build is queued or running', () => {
  for (const status of ['queued', 'in_progress']) {
    const decision = decideWatchdogAction({
      manifestCurrent: false,
      runs: [run({ status, conclusion: null })],
    });
    assert.equal(decision.action, 'wait', status);
  }
  // An active build for an older commit does not cover the latest native
  // commit, so it must not block recovery.
  const decision = decideWatchdogAction({
    manifestCurrent: false,
    runs: [run({ status: 'in_progress', conclusion: null, coversLatestNative: false })],
  });
  assert.equal(decision.action, 'dispatch');
});

test('watchdog dispatches a retry after transient failure, cancellation, or a missing run', () => {
  assert.equal(decideWatchdogAction({ manifestCurrent: false, runs: [run()] }).action, 'dispatch');
  assert.equal(
    decideWatchdogAction({
      manifestCurrent: false,
      runs: [run({ conclusion: 'cancelled', failedStage: null })],
    }).action,
    'dispatch',
  );
  assert.equal(decideWatchdogAction({ manifestCurrent: false, runs: [] }).action, 'dispatch');
  assert.equal(decideWatchdogAction({ manifestCurrent: null, runs: [] }).action, 'dispatch');
});

test('watchdog alerts instead of retrying deterministic compile failures', () => {
  const decision = decideWatchdogAction({
    manifestCurrent: false,
    runs: [run({ failedStage: 'deterministic' })],
  });
  assert.equal(decision.action, 'alert');
});

test('watchdog caps auto-dispatches per native commit, then alerts', () => {
  const dispatches = Array.from({ length: MAX_AUTO_DISPATCHES }, () => run({ event: 'workflow_dispatch' }));
  assert.equal(
    decideWatchdogAction({ manifestCurrent: false, runs: dispatches }).action, 'alert',
  );
  assert.equal(
    decideWatchdogAction({ manifestCurrent: false, runs: dispatches.slice(1) }).action, 'dispatch',
  );
});

test('failed-step classification separates compile errors from transient stages', () => {
  assert.equal(classifyFailedSteps(['Build native project with warnings as errors']), 'deterministic');
  assert.equal(classifyFailedSteps(['Configure native project']), 'deterministic');
  assert.equal(classifyFailedSteps(['Run MSVC static analysis']), 'deterministic');
  assert.equal(classifyFailedSteps(['Upload update assets to R2']), 'transient');
  assert.equal(classifyFailedSteps(['Install WebView2 SDK']), 'transient');
  assert.equal(classifyFailedSteps([]), 'transient');
});

test('legacy manifest version timestamps parse as JST build-start minutes', () => {
  // 2612181326 = 2026-12-18 13:26 JST = 04:26 UTC.
  assert.equal(manifestVersionStartMs('2612181326'), Date.UTC(2026, 11, 18, 4, 26));
  assert.equal(manifestVersionStartMs('not-a-version'), null);
});

test('watchdog pathspecs, workflow path filters, and release status stay in sync', () => {
  for (const pathspec of NATIVE_RELEASE_PATHSPECS) {
    const filter = pathspec === 'hp/native' ? '"hp/native/**"' : `"${pathspec}"`;
    // Both the pull_request and push triggers list every release input.
    assert.equal(buildWorkflow.split(filter).length - 1, 2, pathspec);
    if (pathspec !== 'hp/native') {
      assert.equal(nativeReleaseRequired([{ filename: pathspec }]), true, pathspec);
    }
  }
});

test('build workflow skips superseded main builds and embeds the source commit', () => {
  assert.match(buildWorkflow, /needs: gate/);
  assert.match(buildWorkflow, /if: needs\.gate\.outputs\.proceed == 'true'/);
  assert.match(buildWorkflow, /Superseded by newer native-affecting commit/);
  assert.match(buildWorkflow, /commit = \$env:GITHUB_SHA/);
});

test('latest manifest switches only after R2 read-back verification, with retries', () => {
  const publishStart = buildWorkflow.indexOf('      - name: Upload update assets to R2');
  const publishEnd = buildWorkflow.indexOf('      - name: Trigger immediate update rollout', publishStart);
  const publish = buildWorkflow.slice(publishStart, publishEnd);
  const verifyAt = publish.indexOf('R2 read-back verification failed');
  const latestAt = publish.indexOf('Invoke-R2Put "updates/latest/update-manifest.json"');
  assert.ok(verifyAt >= 0 && latestAt > verifyAt, 'binaries verified before latest switch');
  assert.match(publish, /foreach \(\$attempt in 1\.\.3\)/);
  assert.match(publish, /Latest manifest switch did not take effect/);
});

test('watchdog workflow runs on a schedule and after failed builds', () => {
  assert.match(watchdogWorkflow, /schedule:/);
  assert.match(watchdogWorkflow, /cron: '17,47 \* \* \* \*'/);
  assert.match(watchdogWorkflow, /workflow_run:/);
  assert.match(watchdogWorkflow, /Native Windows Build/);
  assert.match(watchdogWorkflow, /actions: write/);
  assert.match(watchdogWorkflow, /issues: write/);
  assert.match(watchdogWorkflow, /native-release-watchdog\.mjs/);
});
