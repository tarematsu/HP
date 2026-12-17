import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { access } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const action = read('.github/actions/cloudflare-observability-diagnostics/action.yml');
const workflow = read('.github/workflows/sh-observability.yml');
const observabilityQuery = read('.github/scripts/query-cloudflare-observability.py');

const workerList = 'sh-sakurazaka46jp,sh-nogizaka46smej,sh-buddies-recovery,sh-buddies-collector,sh-ohisama-collector,sh-spotify-playcount-collector,sh-amazon-music-collector,sh-regional-music-collector,sh-scheduled-collection-jobs,sh-cron-dispatcher,sh-runtime-orchestrator,homepanel-cloud';

test('diagnostics action fails closed instead of masking Live Tail failures', () => {
  assert.match(action, /Unsafe account-wide fallback was required/);
  assert.doesNotMatch(action, /wait "\$tail_pid" \|\| true/);
  assert.doesNotMatch(action, /set \+e[\s\S]*capture-cloudflare-live-tail/);
  assert.doesNotMatch(observabilityQuery, /Telemetry filter fallback/);
  assert.doesNotMatch(observabilityQuery, /payload\["parameters"\]\["filters"\] = \[filters\[1\]\]/);
});

test('the unified workflow covers all active Workers and folds gaps into the gate', () => {
  assert.match(workflow, new RegExp(`CLOUDFLARE_WORKERS: ${workerList}`));
  assert.match(workflow, /live-tail-workers: \$\{\{ env\.CLOUDFLARE_WORKERS \}\}/);
  assert.match(workflow, /steps\.resolve-outcome\.outputs\.overall == 'failure'/);
  assert.doesNotMatch(workflow, /homepanel-cloud,homepanel-video/);
  assert.doesNotMatch(
    workflow,
    /OBSERVABILITY_QUERY_OUTCOME: \$\{\{ steps\.observability-query\.outcome \}\}/,
  );
});

test('ambiguous and superseded observability implementations stay removed', async () => {
  for (const path of [
    '../.github/actions/cloudflare-observability-query/action.yml',
    '../.github/scripts/audit-cloudflare-telemetry-core.py',
    '../.github/scripts/enforce-worker-cpu-budget.py',
    '../.github/workflows/hp-observability.yml',
  ]) {
    await assert.rejects(access(new URL(path, import.meta.url)), path);
  }
});
