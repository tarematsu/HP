import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  STATUS_MARKER,
  buildIssueBody,
  extractWorkerLiveTailDiagnostics,
} from '../.github/scripts/publish-cloudflare-observability-status.mjs';

const root = new URL('../', import.meta.url);

const deploymentHealthBlock = `<!-- github-deployment-health:start -->
### GitHub deployment health

- **Overall:** success
- preserved deployment status
<!-- github-deployment-health:end -->`;

test('Live Tail errors from every monitored Worker are grouped in the canonical observability issue', () => {
  const workerLogs = [
    { worker: 'homepanel-cloud', text: [
      'LIVE_TAIL_EVENT=' + JSON.stringify({ $workers: { outcome: 'ok' }, message: 'healthy request' }),
      'LIVE_TAIL_EVENT=' + JSON.stringify({ $workers: { outcome: 'exception' }, message: 'TwiVideo import failed', exception: { message: 'D1_ERROR' } }),
    ].join('\n') },
    { worker: 'stationhead-worker', text: 'LIVE_TAIL_EVENT=' + JSON.stringify({ $metadata: { level: 'error' }, message: 'Queue publish failed' }) },
    { worker: 'homepanel-cloud', text: [
      'LIVE_TAIL_EVENT=' + JSON.stringify({ $workers: { outcome: 'exceededMemory' }, message: 'memory limit' }),
      'LIVE_TAIL_EVENT=' + JSON.stringify({ source: { outcome: 'error', event: 'twivideo_import', stage: 'persist-feed', detail: 'D1 unavailable' } }),
      'LIVE_TAIL_EVENT=' + JSON.stringify({ $metadata: { statusCode: 503 }, message: 'retryable import failure' }),
    ].join('\n') },
  ];
  const summary = extractWorkerLiveTailDiagnostics(workerLogs);
  assert.match(summary, /homepanel-cloud/);
  assert.match(summary, /TwiVideo import failed/);
  assert.match(summary, /stationhead-worker/);
  assert.match(summary, /Queue publish failed/);
  assert.match(summary, /exceededMemory/);
  assert.match(summary, /twivideo_import/);
  assert.match(summary, /persist-feed/);
  assert.match(summary, /retryable import failure/);
  assert.doesNotMatch(summary, /healthy request/);
  const body = buildIssueBody({
    generatedAt: '2026-12-17T00:00:00.000Z',
    targetSha: 'abcdef123456',
    mainSha: 'abcdef123456',
    runUrl: 'https://github.com/tarematsu/HP/actions/runs/123',
    trigger: 'schedule',
    outcomes: { daily: 'success', freeTier: 'success', contract: 'success', d1Insights: 'success', query: 'success', telemetry: 'success', r2Collection: 'success' },
    summaries: { workerLiveTail: summary },
  });
  assert.match(body, /\[INFO\] Worker Live Tail errors \(all monitored Workers\)/);
  assert.doesNotMatch(body, /\[FAIL\] Worker Live Tail errors/);
  assert.match(body, /Queue publish failed/);
});


test('unified observability issue body includes HP and Stationhead deployment context', () => {
  const body = buildIssueBody({
    generatedAt: '2026-07-25T01:00:00.000Z',
    targetSha: 'abcdef123456',
    mainSha: 'fedcba654321',
    runUrl: 'https://github.com/tarematsu/HP/actions/runs/123',
    trigger: 'schedule',
    lookbackMinutes: '60',
    outcomes: {
      daily: 'success',
      freeTier: 'failure',
      contract: 'success',
      d1Insights: 'success',
      query: 'success',
      telemetry: 'success',
  r2Collection: 'success',
    },
    summaries: {
      daily: '## Daily usage\n\nD1 rows read: 10',
      freeTier: '## Included usage\n\nQueue operations: 20',
      d1Insights: '## D1 query cost insights\n\nDatabases: 3',
      telemetry: 'Authorization: Bearer secret-value',
    },
    activeDeployments: {
      'sh-buddies-recovery': {
        status: 'active',
        deployment_id: 'deployment-recovery',
        version_ids: ['version-recovery'],
        created_on: '2026-07-25T00:54:00Z',
      },
      'sh-runtime-orchestrator': {
        status: 'active',
        deployment_id: 'deployment-sh',
        version_ids: ['version-sh'],
        created_on: '2026-07-25T00:55:00Z',
      },
      'homepanel-cloud': {
        status: 'active',
        deployment_id: 'deployment-hp',
        version_ids: ['version-hp'],
        created_on: '2026-07-25T00:56:00Z',
      },
    },
    recentMerges: [{
      number: 261,
      title: 'Fix observability diagnostics',
      merge_commit_sha: 'merge-sha-261',
      merged_at: '2026-07-25T00:50:00Z',
    }],
    deploymentHealthBlock,
  });

  assert.match(body, new RegExp(STATUS_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(body, /\*\*Cloudflare status:\*\* failure/);
  assert.match(body, /Scope:\*\* HP \+ Stationhead monorepo, account-wide included usage/);
  assert.match(body, /\| d1Insights \| success \|/);
  assert.match(body, /Workflow source commit:\*\* `abcdef123456`/);
  assert.match(body, /Current main SHA:\*\* `fedcba654321`/);
  assert.match(body, /sh-buddies-recovery/);
  assert.doesNotMatch(body, /deployment-recovery|version-recovery|deployment-sh|deployment-hp|version-sh|version-hp/);
  assert.doesNotMatch(body, /deployment-video|version-video|homepanel-video/);
  assert.doesNotMatch(body, /#261 Fix observability diagnostics/);
  assert.match(body, /Top D1 queries by rows read/);
  assert.match(body, /Databases: 3/);
  assert.match(body, /Bearer \[redacted\]/);
  assert.match(body, /preserved deployment status/);
  assert.equal((body.match(/github-deployment-health:start/g) || []).length, 1);
  assert.doesNotMatch(body, /secret-value/);
});

test('unified status keeps D1 storage details visible when free-tier diagnostics are long', () => {
  const storageRow = '| `stationhead-minute` | `MINUTE_DB` | 349.80 MB | 349,802,496 |';
  const freeTier = `${'x'.repeat(3_800)}\n\n### D1 database storage\n\n| Database | Binding(s) | Current size | Bytes |\n|---|---|---:|---:|\n${storageRow}`;
  const body = buildIssueBody({
    generatedAt: '2026-10-24T02:32:14.000Z',
    targetSha: 'abcdef123456',
    mainSha: 'abcdef123456',
    runUrl: 'https://github.com/tarematsu/HP/actions/runs/123',
    trigger: 'schedule',
    outcomes: {
      daily: 'success',
      freeTier: 'success',
      contract: 'success',
      d1Insights: 'success',
      query: 'success',
      telemetry: 'success',
      r2Collection: 'success',
    },
    summaries: { freeTier },
  });

  assert.ok(body.includes(storageRow), 'per-database storage rows must survive issue-body clipping');
});

test('unified workflow publishes one retrievable account-wide status', async () => {
  const workflow = await readFile(new URL('.github/workflows/sh-observability.yml', root), 'utf8');
  const deployWorkflow = await readFile(new URL('.github/workflows/deploy-split-pipeline.yml', root), 'utf8');
  const publisher = await readFile(new URL('.github/scripts/publish-cloudflare-observability-status.mjs', root), 'utf8');

  assert.match(workflow, /workflows: \["Deploy production", "Deploy HomePanel Cloud services", "Repair Spotify historical delta outliers"\]/);
  assert.match(workflow, /CLOUDFLARE_WORKERS: sh-sakurazaka46jp,sh-nogizaka46smej,sh-buddies-recovery,sh-buddies-collector,sh-ohisama-collector,sh-spotify-playcount-collector,sh-amazon-music-collector,sh-regional-music-collector,sh-scheduled-collection-jobs,sh-cron-dispatcher,sh-runtime-orchestrator,homepanel-cloud/);
  assert.doesNotMatch(workflow, /homepanel-cloud,homepanel-video/);
  assert.match(workflow, /D1_CONFIG_GLOBS: worker\/wrangler\*\.jsonc,site\/wrangler\.jsonc,hp\/cloud\/wrangler\.jsonc/);
  assert.doesNotMatch(workflow, /hp\/video\/wrangler\.jsonc/);
  assert.match(workflow, /CLOUDFLARE_DO_BINDINGS: BUDDIES_COLLECTOR_COORDINATOR,SCHEDULER_COORDINATOR,DEVICE_SYNC_COORDINATOR,RADAR_BUNDLE_COORDINATOR,VIDEO_FEED_COORDINATOR/);
  assert.match(workflow, /^\s+- '\.github\/scripts\/github-actions-runner-health\.mjs'$/m);
  assert.match(workflow, /^\s+- '\.github\/scripts\/observability-\*\.mjs'$/m);
  assert.match(workflow, /D1_INSIGHTS_OUTCOME:/);
  assert.match(workflow, /cloudflare-observability-report-unified-/);
  assert.match(workflow, /ACTIVE_WORKER_DEPLOYMENTS_OUTPUT: active-worker-deployments\.json/);
  assert.match(workflow, /name: Publish persistent observability status[\s\S]*id: publish-status[\s\S]*if: always\(\) && !cancelled\(\)/);
  assert.match(deployWorkflow, /DEPLOYMENT_TARGETS_JSON=\$deployment_targets/);
  assert.match(publisher, /readOptionalText\('d1-insights\/summary\.md'\)/);
  assert.match(publisher, /readOptionalText\('telemetry-summary\.md'\)/);
  assert.match(publisher, /extractDeploymentHealthBlock\(existingIssue\?\.body\)/);
  assert.match(publisher, /HP \+ Stationhead monorepo/);
  assert.match(publisher, /Top D1 queries by rows read/);
  assert.doesNotMatch(
    `${workflow}\n${publisher}`,
    /publish-homepanel-observability-status|HomePanel Observability Status|homepanel-observability-status/,
  );
});

test('oversized diagnostics and preserved health blocks shrink instead of failing the publish', () => {
  // Regression: on 2026-12-18 the preserved deployment block (7.4k) plus
  // full diagnostics exceeded the 34k cap, buildIssueBody threw, and the
  // Cloudflare section of issue #259 stayed stale for >16h even though
  // collections kept running.
  const big = (lines) => Array.from(
    { length: lines },
    (_, index) => `diagnostic line ${index} ${'y'.repeat(60)}`,
  ).join('\n');
  const body = buildIssueBody({
    generatedAt: '2026-12-18T11:20:00.000Z',
    targetSha: 'abcdef123456',
    mainSha: 'abcdef123456',
    runUrl: 'https://github.com/tarematsu/HP/actions/runs/999',
    trigger: 'workflow_run',
    outcomes: {
      daily: 'failure', freeTier: 'success', contract: 'success',
      d1Insights: 'failure', query: 'failure', telemetry: 'failure',
      r2Collection: 'success',
    },
    summaries: {
      publicHealth: big(80), daily: big(120), freeTier: big(160),
      contract: big(40), d1Insights: big(160), observability: big(120),
      telemetry: big(120), r2Collection: big(160), workerLiveTail: big(160),
    },
    actionsRunnerHealthBlock: `<!-- github-actions-runner-health:start -->\n### GitHub Actions runner health\n${big(30)}\n<!-- github-actions-runner-health:end -->`,
    deploymentHealthBlock: `<!-- github-deployment-health:start -->\n### GitHub deployment health\n${big(110)}\n<!-- github-deployment-health:end -->`,
  });
  assert.ok(body.length <= 34_000, `body length ${body.length} exceeds the issue cap`);
  assert.match(body, /\*\*Generated:\*\* 2026-12-18T11:20:00\.000Z/);
  assert.match(body, /actions\/runs\/999/);
  // Preserved-block markers survive clipping so their owning publishers can
  // still replace the whole block on the next run.
  assert.match(body, /github-actions-runner-health:start/);
  assert.match(body, /github-actions-runner-health:end/);
  assert.match(body, /github-deployment-health:start/);
  assert.match(body, /github-deployment-health:end/);
});
