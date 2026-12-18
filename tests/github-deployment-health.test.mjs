import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  DEPLOYMENT_HEALTH_START,
  STATIONHEAD_TARGETS,
  STATIONHEAD_WORKERS,
  extractDeploymentError,
  mergeDeploymentHistory,
  parseDeploymentTargets,
  renderDeploymentHealthSummary,
  replaceDeploymentHealthSection,
  summarizeDeploymentRun,
  workerDeploymentResults,
} from '../.github/scripts/github-deployment-health.mjs';

const productionTarget = { name: 'Deploy production', workflow: 'deploy-split-pipeline.yml', kind: 'stationhead' };
const homepanelTarget = { name: 'Deploy HomePanel Cloud services', workflow: 'cloud-deploy.yml', kind: 'homepanel' };

function run(id, conclusion = 'failure') {
  return {
    id,
    run_number: id,
    status: 'completed',
    conclusion,
    head_sha: `abcdef${id}`,
    updated_at: `2026-07-27T01:${String(id).padStart(2, '0')}:00Z`,
    html_url: `https://github.com/tarematsu/HP/actions/runs/${id}`,
  };
}

test('stable target marker exposes Pages and every selected Worker', () => {
  const targets = parseDeploymentTargets(`
 echo "DEPLOYMENT_TARGETS_JSON=$deployment_targets"
 DEPLOYMENT_TARGETS_JSON={"minute_db":true,"pages":true,"workers":["sh-sakurazaka46jp","sh-nogizaka46smej","sh-buddies-recovery","sh-buddies-collector","sh-ohisama-collector","sh-spotify-playcount-collector","sh-amazon-music-collector","sh-regional-music-collector","sh-scheduled-collection-jobs","sh-cron-dispatcher","sh-runtime-orchestrator"],"commands":["deploy:sakurazaka46jp","deploy:nogizaka46smej","deploy:buddies-recovery","deploy:buddies-collector","deploy:ohisama-collector","deploy:spotify-playcount","deploy:amazon-music","deploy:regional-music","deploy:scheduled-collection-jobs","deploy:cron-dispatcher","deploy:runtime"]}
`);
  assert.equal(targets.minute_db, true);
  assert.equal(targets.pages, true);
  assert.deepEqual(targets.workers, STATIONHEAD_WORKERS.map(({ target }) => target));
  assert.deepEqual(targets.commands, STATIONHEAD_WORKERS.map(({ command }) => command));
  assert.equal(STATIONHEAD_TARGETS.length, 12);
});

test('legacy select-job JSON still exposes selected Workers', () => {
  const targets = parseDeploymentTargets(`
{
  "workers": ["sh-runtime-orchestrator"],
  "commands": ["deploy:runtime"]
}`);
  assert.deepEqual(targets.workers, ['sh-runtime-orchestrator']);
  assert.deepEqual(targets.commands, ['deploy:runtime']);
});

test('deployment errors are compact and sanitized', () => {
  const error = extractDeploymentError(`
##[error]Wrangler deploy failed
API_TOKEN=secret-value
Process completed with exit code 1.
`);
  assert.match(error, /Wrangler deploy failed/);
  assert.match(error, /exit code 1/);
  assert.doesNotMatch(error, /secret-value/);
});

test('sequential Worker logs distinguish succeeded, failed, and blocked deployments', () => {
  const results = workerDeploymentResults(`
Deploying deploy:sakurazaka46jp
Deploying deploy:buddies-recovery
Deploying deploy:buddies-collector
`, [
    'deploy:sakurazaka46jp',
    'deploy:buddies-recovery',
    'deploy:buddies-collector',
    'deploy:runtime',
  ], 'failure');
  assert.deepEqual(results, {
    'deploy:sakurazaka46jp': 'success',
    'deploy:buddies-recovery': 'success',
    'deploy:buddies-collector': 'failure',
    'deploy:runtime': 'skipped',
  });
});

test('worker-only runs do not replace Pages history with a skipped row', () => {
  const summary = summarizeDeploymentRun({
    target: productionTarget,
    run: run(1, 'success'),
    targets: {
      pages: false,
      workers: ['sh-runtime-orchestrator'],
      commands: ['deploy:runtime'],
    },
    jobs: [
      { id: 1, name: 'Deploy affected Workers', conclusion: 'success', status: 'completed' },
      { id: 2, name: 'Build and deploy Pages', conclusion: 'skipped', status: 'completed' },
    ],
    workerResults: { 'deploy:runtime': 'success' },
  });
  assert.deepEqual(summary.components.map((component) => component.target), ['sh-runtime-orchestrator']);
});

test('Pages blocked by an upstream failure is not reported as the source error', () => {
  const summary = summarizeDeploymentRun({
    target: productionTarget,
    run: run(2),
    targets: { pages: true, workers: [], commands: [] },
    jobs: [
      { id: 10, name: 'Apply MINUTE_DB migrations before deployment', conclusion: 'failure', status: 'completed' },
      { id: 11, name: 'Build and deploy Pages', conclusion: 'skipped', status: 'completed' },
    ],
    jobErrors: { 10: 'migration failed' },
  });
  const pages = summary.components.find((component) => component.target === 'Cloudflare Pages (skrzk)');
  assert.equal(pages.result, 'skipped');
  assert.match(pages.error, /Blocked by an upstream deployment failure/);
  assert.match(pages.error, /migration failed/);
});

test('history merge retains the latest targeted attempt for every Worker and Pages', () => {
  const summaries = [
    {
      run: run(5, 'success'),
      components: [
        { workflow: 'Deploy production', target: 'sh-runtime-orchestrator', result: 'success', error: '', run: run(5, 'success') },
        { workflow: 'Deploy production', target: 'sh-spotify-playcount-collector', result: 'success', error: '', run: run(5, 'success') },
        { workflow: 'Deploy production', target: 'sh-amazon-music-collector', result: 'success', error: '', run: run(5, 'success') },
        { workflow: 'Deploy production', target: 'sh-regional-music-collector', result: 'success', error: '', run: run(5, 'success') },
      ],
    },
    {
      run: run(4),
      components: [{ workflow: 'Deploy production', target: 'Cloudflare Pages (skrzk)', result: 'failure', error: 'pages failed', run: run(4) }],
    },
    {
      run: run(3, 'success'),
      components: [
        { workflow: 'Deploy production', target: 'sh-nogizaka46smej', result: 'success', error: '', run: run(3, 'success') },
        { workflow: 'Deploy production', target: 'sh-buddies-recovery', result: 'success', error: '', run: run(3, 'success') },
        { workflow: 'Deploy production', target: 'sh-buddies-collector', result: 'success', error: '', run: run(3, 'success') },
        { workflow: 'Deploy production', target: 'sh-ohisama-collector', result: 'success', error: '', run: run(3, 'success') },
        { workflow: 'Deploy production', target: 'sh-scheduled-collection-jobs', result: 'success', error: '', run: run(3, 'success') },
        { workflow: 'Deploy production', target: 'sh-cron-dispatcher', result: 'success', error: '', run: run(3, 'success') },
      ],
    },
    {
      run: run(2, 'success'),
      components: [{ workflow: 'Deploy production', target: 'sh-sakurazaka46jp', result: 'success', error: '', run: run(2, 'success') }],
    },
  ];
  const merged = mergeDeploymentHistory(summaries);
  assert.equal(merged.components.filter((component) => component.target.startsWith('sh-')).length, 11);
  assert.equal(merged.components.find((component) => component.target === 'sh-spotify-playcount-collector').result, 'success');
  assert.equal(merged.components.find((component) => component.target === 'sh-cron-dispatcher').result, 'success');
  assert.equal(merged.components.find((component) => component.target === 'Cloudflare Pages (skrzk)').result, 'failure');
  assert.equal(merged.overall, 'failure');
});

test('HomePanel deployment summary uses individual deploy steps', () => {
  const summary = summarizeDeploymentRun({
    target: homepanelTarget,
    run: run(9),
    jobs: [{
      id: 9,
      name: 'deploy',
      conclusion: 'failure',
      steps: [
        { name: 'Deploy private video service', conclusion: 'success' },
        { name: 'Deploy HomePanel gateway', conclusion: 'failure' },
      ],
    }],
    jobErrors: { 9: 'homepanel-cloud deploy failed' },
  });
  assert.equal(summary.components[0].result, 'success');
  assert.equal(summary.components[1].result, 'failure');
});

test('deployment health block is rendered and replaced without duplication', () => {
  const first = renderDeploymentHealthSummary([
    summarizeDeploymentRun({ target: homepanelTarget, run: run(9), jobs: [] }),
  ], { generatedAt: '2026-07-27T01:10:00Z' });
  const body = replaceDeploymentHealthSection(
    '<!-- cloudflare-observability-status -->\n# Status\n\n## Immediate triage\nOK',
    first,
  );
  assert.match(body, new RegExp(DEPLOYMENT_HEALTH_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  const replaced = replaceDeploymentHealthSection(body, first.replace('01:10', '01:20'));
  assert.equal((replaced.match(/github-deployment-health:start/g) || []).length, 1);
  assert.match(replaced, /01:20/);
});


test('production workflow emits a stable deployment target marker', async () => {
  const workflow = await readFile(new URL('../.github/workflows/deploy-split-pipeline.yml', import.meta.url), 'utf8');
  assert.match(workflow, /DEPLOYMENT_TARGETS_JSON=\$deployment_targets/);
});

test('history collection searches older pages while retaining newer failures', async (t) => {
  const { collectDeploymentHealth, DEPLOYMENT_RUN_LOOKBACK } = await import('../.github/scripts/github-deployment-health.mjs');
  const pages = [];
  t.mock.method(globalThis, 'fetch', async (url) => ({
    ok: true,
    text: async () => String(url).includes('/900/logs')
      ? 'DEPLOYMENT_TARGETS_JSON={"workers":["sh-sakurazaka46jp","sh-buddies-recovery","sh-buddies-collector","sh-runtime-orchestrator","sh-spotify-playcount-collector","sh-cron-dispatcher"],"commands":["deploy:sakurazaka46jp","deploy:buddies-recovery","deploy:buddies-collector","deploy:runtime","deploy:spotify-playcount","deploy:cron-dispatcher"]}'
      : 'deployment failed',
  }));
  const request = async (_method, path) => {
    if (path.includes('/workflows/')) {
      const page = Number(new URL(path, 'https://example.test').searchParams.get('page'));
      pages.push(page);
      return { workflow_runs: page === 1
        ? Array.from({ length: DEPLOYMENT_RUN_LOOKBACK }, (_, i) => run(100 - i, i === 0 ? 'failure' : 'success'))
        : [run(1, 'success')] };
    }
    const id = Number(path.match(/runs\/(\d+)/)[1]);
    return { jobs: id === 1 ? [
      { id: 900, name: 'Select deployment targets', conclusion: 'success' },
      { id: 901, name: 'Deploy affected Workers', conclusion: 'success' },
    ] : [{ id, name: 'Build and deploy Pages', conclusion: id === 100 ? 'failure' : 'success' }] };
  };
  const [summary] = await collectDeploymentHealth(request, { targets: [productionTarget], repository: 'test/repo', token: 'test' });
  assert.deepEqual(pages, [1, 2]);
  assert.equal(summary.components.find((c) => c.target === 'sh-sakurazaka46jp').run.id, 1);
  assert.equal(summary.components.find((c) => c.target === 'Cloudflare Pages (skrzk)').result, 'failure');
  assert.equal(summary.overall, 'failure');
});

test('history collection stops at its bound and keeps missing targets unknown', async () => {
  const { collectDeploymentHealth, DEPLOYMENT_RUN_LOOKBACK, DEPLOYMENT_HISTORY_MAX_PAGES } = await import('../.github/scripts/github-deployment-health.mjs');
  let pages = 0;
  const request = async (_method, path) => path.includes('/workflows/')
    ? (pages += 1, { workflow_runs: Array.from({ length: DEPLOYMENT_RUN_LOOKBACK }, (_, i) => run(pages * 100 + i, 'success')) })
    : { jobs: [{ id: 1, name: 'Build and deploy Pages', conclusion: 'success' }] };
  const [summary] = await collectDeploymentHealth(request, { targets: [productionTarget] });
  assert.equal(pages, DEPLOYMENT_HISTORY_MAX_PAGES);
  assert.equal(summary.overall, 'degraded');
  const missing = summary.components.find((c) => c.target === 'sh-sakurazaka46jp');
  assert.equal(missing.result, 'unknown');
  assert.match(missing.error, /150 completed runs/);
});

test('MINUTE_DB uses its schema job rather than skipped reusable workflow children', () => {
  const jobs = [
    { id: 1, name: 'Apply OTHER_DB migrations before deployment / Apply MINUTE_DB schema', conclusion: 'skipped' },
    { id: 2, name: 'Apply MINUTE_DB migrations before deployment / Rebuild MINUTE_DB facts from local buddies SQLite', conclusion: 'skipped' },
    { id: 3, name: 'Apply MINUTE_DB migrations before deployment / Apply MINUTE_DB schema', conclusion: 'success' },
  ];
  const summarize = () => summarizeDeploymentRun({ target: productionTarget, run: run(1, 'success'), targets: { minute_db: true }, jobs });
  assert.equal(summarize().components[0].result, 'success');
  jobs[1].conclusion = 'failure';
  assert.equal(summarize().components[0].result, 'failure');
  jobs[1].conclusion = 'skipped';
  jobs[2].conclusion = 'skipped';
  assert.equal(summarize().components[0].result, 'skipped');
});

test('stale failed attempt is annotated when a newer deploy run succeeded', () => {
  const summaries = [
    {
      run: run(12, 'success'),
      components: [
        { workflow: 'Deploy production', target: 'sh-sakurazaka46jp', result: 'success', error: '', run: run(12, 'success') },
      ],
    },
    {
      run: run(11, 'failure'),
      components: [
        { workflow: 'Deploy production', target: 'MINUTE_DB migrations', result: 'failure', error: 'query-failed code 7500', run: run(11, 'failure') },
        { workflow: 'Deploy production', target: 'sh-regional-music-collector', result: 'skipped', error: 'Blocked by an upstream deployment failure', run: run(11, 'failure') },
      ],
    },
  ];
  const merged = mergeDeploymentHistory(summaries, ['sh-sakurazaka46jp', 'sh-regional-music-collector']);
  const minuteDb = merged.components.find((component) => component.target === 'MINUTE_DB migrations');
  // Result is not hidden: the target still has not been re-verified.
  assert.equal(minuteDb.result, 'failure');
  assert.match(minuteDb.error, /query-failed code 7500/);
  assert.match(minuteDb.error, /Not re-attempted since; newer Deploy production #12 succeeded/);
  assert.match(minuteDb.error, /re-dispatch Deploy production \(target=all\)/);
  const regional = merged.components.find((component) => component.target === 'sh-regional-music-collector');
  assert.equal(regional.result, 'skipped');
  assert.match(regional.error, /Not re-attempted since/);
  assert.equal(merged.overall, 'failure');
});
