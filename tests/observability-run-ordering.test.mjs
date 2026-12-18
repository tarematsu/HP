import assert from 'node:assert/strict';
import test from 'node:test';

import {
  extractObservabilityRunMetadata,
  isObservabilityIssueStale,
  shouldPublishObservabilityStatus,
} from '../.github/scripts/observability-run-ordering.mjs';

test('older report yields to a newer same-main observability run in progress', () => {
  assert.equal(shouldPublishObservabilityStatus({
    currentRunId: 100,
    targetSha: 'main-sha',
    workflowRuns: [{
      id: 101,
      path: '.github/workflows/sh-observability.yml',
      head_sha: 'main-sha',
      status: 'in_progress',
    }],
  }), false);
});

test('older report yields to a newer report already stored on the same main SHA', () => {
  const issueBody = '- **Workflow run:** https://github.com/tarematsu/HP/actions/runs/101 · **Current main SHA:** `main-sha`';
  assert.deepEqual(extractObservabilityRunMetadata(issueBody), { runId: 101, mainSha: 'main-sha', generatedAt: '' });
  assert.equal(shouldPublishObservabilityStatus({
    currentRunId: 100,
    targetSha: 'main-sha',
    existingIssueBody: issueBody,
  }), false);
});

test('different SHA, unrelated workflow, older run, and invalid run do not block publication', () => {
  const runs = [
    { id: 102, path: '.github/workflows/deploy-split-pipeline.yml', head_sha: 'main-sha', status: 'in_progress' },
    { id: 103, path: '.github/workflows/sh-observability.yml', head_sha: 'other-sha', status: 'in_progress' },
    { id: 99, path: '.github/workflows/sh-observability.yml', head_sha: 'main-sha', status: 'in_progress' },
    { id: 104, path: '.github/workflows/sh-observability.yml', head_sha: 'main-sha', status: 'completed' },
  ];
  assert.equal(shouldPublishObservabilityStatus({
    currentRunId: 100,
    targetSha: 'main-sha',
    workflowRuns: runs,
  }), true);
});

test('newer published run blocks an older report even for a different SHA', () => {
  // The header Current main SHA is rewritten by runner/deployment
  // publishers, so ordering must key on the published run id alone.
  const issueBody = '- **Workflow run:** https://github.com/tarematsu/HP/actions/runs/101 · **Current main SHA:** `newer-main`';
  assert.equal(shouldPublishObservabilityStatus({
    currentRunId: 100,
    targetSha: 'older-main',
    existingIssueBody: issueBody,
  }), false);
});

test('Cloudflare section staleness is read from the Generated timestamp', () => {
  const now = Date.parse('2026-12-18T11:20:00.000Z');
  const fresh = '- **Cloudflare status:** failure · **Generated:** 2026-12-18T11:05:00.000Z · **Lookback:** 60 minutes';
  const stale = '- **Cloudflare status:** failure · **Generated:** 2026-12-17T19:12:15.334Z · **Lookback:** 60 minutes';
  assert.equal(isObservabilityIssueStale(fresh, { now }), false);
  assert.equal(isObservabilityIssueStale(stale, { now }), true);
  assert.equal(isObservabilityIssueStale('', { now }), true);
  assert.equal(isObservabilityIssueStale('- **Cloudflare status:** failure', { now }), true);
});
