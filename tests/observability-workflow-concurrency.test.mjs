import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const workflow = readFileSync('.github/workflows/sh-observability.yml', 'utf8');
const publisher = readFileSync('.github/scripts/publish-cloudflare-observability-status.mjs', 'utf8');

test('newer observability collection cancels the stale in-progress one', () => {
  // Job-level concurrency: classify-only deferral runs must not cancel
  // a real collection, and the status-issue lock stays with the
  // lightweight publisher.
  assert.match(workflow, /group: cloudflare-observability-unified\n\s+cancel-in-progress: true/);
  assert.doesNotMatch(workflow, /cloudflare-observability-status-issue/);
  const observabilityJob = workflow.slice(workflow.indexOf('\n  observability:'));
  assert.match(observabilityJob, /concurrency:/);
  assert.doesNotMatch(workflow.slice(0, workflow.indexOf('\njobs:')), /concurrency:/);
});

test('stale deploy head skips observability collection entirely', () => {
  assert.match(workflow, /WORKFLOW_RUN_HEAD_SHA/);
  assert.match(workflow, /Skipping observability for stale deploy head/);
});

test('stale observability runs cannot overwrite a fresh current-main issue', () => {
  assert.match(workflow, /^\s+actions: read$/m);
  assert.match(publisher, /shouldPublishObservabilityStatus/);
  assert.match(publisher, /if \(!isCurrentMainTarget\(targetSha, mainSha\)\)/);
  assert.match(publisher, /Skip stale observability issue/);
  // But when the Cloudflare section is already stale, a commit landing
  // during collection must not discard the report (parallel pushes made
  // the exact-SHA gate discard nearly every collection on 2026-12-18).
  assert.match(publisher, /isObservabilityIssueStale\(existingIssue\?\.body\)/);
  assert.match(publisher, /Publish stale-target observability issue/);
  assert.match(publisher, /writePublishedOutput\(true\)/);
  assert.match(workflow, /steps\.publish-status\.outputs\.published == 'true'/);
});

test('collection integrity audit still runs when telemetry audit fails', () => {
  const start = workflow.indexOf('- name: Enforce current-deployment telemetry and collection integrity');
  const end = workflow.indexOf('- name: Audit R2 collection freshness', start);
  assert.ok(start >= 0 && end > start, 'telemetry integrity step must exist');
  const block = workflow.slice(start, end);
  const pipefail = block.indexOf('set -o pipefail');
  const noExit = block.indexOf('set +e');
  const telemetry = block.indexOf('python3 .github/scripts/audit-deployed-cloudflare-telemetry.py');
  const collection = block.indexOf('node .github/scripts/audit-observability-collection.mjs');
  const aggregateFailure = block.indexOf('if (( telemetry_status != 0 || collection_status != 0 )); then');
  assert.ok(pipefail >= 0 && pipefail < noExit && noExit < telemetry);
  assert.ok(telemetry < collection && collection < aggregateFailure);
});
