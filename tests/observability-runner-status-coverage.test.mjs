import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { evaluateActionsRunnerHealth } from '../.github/scripts/github-actions-runner-health.mjs';

const NOW = Date.parse('2026-07-28T17:00:00.000Z');
const target = {
  name: 'Deployment health publisher',
  workflow: 'publish-github-deployment-health.yml',
  cadenceMinutes: 15,
  staleAfterMinutes: 45,
  stalledAfterMinutes: 10,
};

function previousSuccess() {
  return {
    id: 10,
    run_number: 597,
    event: 'schedule',
    status: 'completed',
    conclusion: 'success',
    created_at: '2026-07-28T16:30:00.000Z',
    run_started_at: '2026-07-28T16:30:02.000Z',
    updated_at: '2026-07-28T16:30:15.000Z',
  };
}

for (const status of ['queued', 'in_progress', 'requested', 'waiting', 'pending']) {
  test(`runner health treats ${status} as an active run`, () => {
    const current = {
      id: 11,
      run_number: 598,
      event: 'workflow_run',
      status,
      conclusion: null,
      created_at: '2026-07-28T16:59:00.000Z',
      run_started_at: status === 'in_progress' ? '2026-07-28T16:59:05.000Z' : null,
      updated_at: '2026-07-28T16:59:00.000Z',
    };
    const result = evaluateActionsRunnerHealth(target, [current, previousSuccess()], { now: NOW });
    assert.equal(result.health, 'running');
    assert.match(result.reason, new RegExp(`latest run is ${status}`));
  });
}

test('merged health publisher refreshes after deploy and operational workflows without periodic polling', () => {
  const workflow = readFileSync(
    new URL('../.github/workflows/publish-github-actions-runner-health.yml', import.meta.url),
    'utf8',
  );
  for (const name of [
    'Deploy production',
    'Deploy HomePanel Cloud services',
    'Native Windows Build',
    'Unified Cloudflare Observability',
    'Rebuild pages read models',
    'Run data integrity repair',
    'Repair track metadata',
    'Run local minute facts rebuild',
  ]) assert.match(workflow, new RegExp(name));
  assert.doesNotMatch(workflow, /Refresh Cloudflare observability/);
  assert.doesNotMatch(workflow, /Publish GitHub deployment health/);
  assert.match(workflow, /publish-github-deployment-health\.mjs/);
  assert.match(workflow, /publish-github-actions-runner-health\.mjs/);
  assert.match(workflow, /workflow_run:/);
  assert.doesNotMatch(workflow, /^\s*schedule:\s*$/m);
});
