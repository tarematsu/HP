import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const deploymentWorkflow = readFileSync(
  new URL('../.github/workflows/deploy-split-pipeline.yml', import.meta.url),
  'utf8',
);
const databaseWorkflow = readFileSync(
  new URL('../.github/workflows/database.yml', import.meta.url),
  'utf8',
);
const observabilityWorkflow = readFileSync(
  new URL('../.github/workflows/sh-observability.yml', import.meta.url),
  'utf8',
);
const workerPackage = JSON.parse(readFileSync(
  new URL('../worker/package.json', import.meta.url),
  'utf8',
));

// Files whose return would reintroduce retired deploy paths (Cloudflare Git
// builds, PR production deploys, split ingest/minute-enrichment Workers).
const retiredDeployFiles = [
  '../.github/workflows/cloudflare-build-diagnostics.yml',
  '../.github/workflows/cloudflare-pr-diagnostics.yml',
  '../.github/workflows/deploy.yml',
  '../.github/workflows/verify-production-facts.yml',
  '../.github/scripts/cloudflare-build-diagnostics.mjs',
  '../worker/wrangler.jsonc',
  '../worker/wrangler.other.jsonc',
  '../worker/wrangler.minute.jsonc',
  '../worker/wrangler.persist.jsonc',
  '../worker/wrangler.comments.jsonc',
  '../worker/wrangler.minute-derive.jsonc',
  '../worker/wrangler.minute-rebuild.jsonc',
  '../worker/wrangler.minute-ingest.jsonc',
  '../worker/wrangler.ingest.jsonc',
  '../worker/wrangler.minute-enrichment.jsonc',
  '../worker/scripts/deploy-ingest.mjs',
  '../worker/scripts/deploy-minute-enrichment.mjs',
];

function jobSection(source, name, nextName) {
  const start = source.indexOf(`  ${name}:\n`);
  assert.notEqual(start, -1, `${name} job must exist`);
  const end = nextName ? source.indexOf(`  ${nextName}:\n`, start + 1) : source.length;
  assert.notEqual(end, -1, `${nextName} job must exist after ${name}`);
  return source.slice(start, end);
}

test('production deployment runs only from main pushes and manual dispatch', () => {
  assert.match(deploymentWorkflow, /^  push:$/m);
  assert.match(deploymentWorkflow, /branches: \[main\]/);
  assert.match(deploymentWorkflow, /^  workflow_dispatch:$/m);
  assert.doesNotMatch(deploymentWorkflow, /^  pull_request:$/m);
  assert.match(deploymentWorkflow, /^permissions:\n  contents: read$/m);
  assert.doesNotMatch(deploymentWorkflow, /deploy:ingest|deploy:minute-enrichment/);
  assert.doesNotMatch(deploymentWorkflow, /sync-cloudflare-build-watch-paths/);
});

test('Pages-bound legacy Worker is retired after every successful binding cutover', () => {
  const pagesDeploy = deploymentWorkflow.indexOf('name: Deploy Pages from GitHub Actions');
  const retirement = deploymentWorkflow.indexOf('name: Retire legacy Pages-bound Worker after binding cutover');
  assert.ok(pagesDeploy >= 0);
  assert.ok(retirement > pagesDeploy);
  const retirementStep = deploymentWorkflow.slice(retirement);
  assert.doesNotMatch(retirementStep.split('run: >-')[0], /^\s+if:/m);
  assert.match(retirementStep, /pruneRetiredWorkers\(\['sh-minute-enrichment'\]\)/);
});

test('D1 migrations are blocking reusable stages before Worker and Pages deployment', () => {
  for (const [job, next, operation] of [
    ['minute_db', 'other_db', 'minute-db'],
    ['other_db', 'workers', 'other-db'],
  ]) {
    const section = jobSection(deploymentWorkflow, job, next);
    assert.match(section, /uses: \.\/\.github\/workflows\/database\.yml/);
    assert.match(section, new RegExp(`operation: ${operation}`));
    assert.match(section, /secrets: inherit/);
  }

  const workers = jobSection(deploymentWorkflow, 'workers', 'pages');
  assert.match(workers, /needs: \[select, minute_db, other_db\]/);
  const pages = jobSection(deploymentWorkflow, 'pages');
  assert.match(pages, /needs: \[select, minute_db, other_db, workers\]/);
  for (const section of [workers, pages]) {
    for (const db of ['minute_db', 'other_db']) {
      assert.match(
        section,
        new RegExp(`needs\\.${db}\\.result == 'success' \\|\\| needs\\.${db}\\.result == 'skipped'`),
      );
    }
  }
  assert.match(
    pages,
    /needs\.workers\.result == 'success' \|\| needs\.workers\.result == 'skipped'/,
  );

  assert.match(databaseWorkflow, /^  workflow_call:$/m);
  const databaseMinute = jobSection(databaseWorkflow, 'minute-db', 'payload-purge');
  assert.match(databaseMinute, /if: inputs\.operation == 'minute-db'/);
  assert.doesNotMatch(databaseMinute, /github\.event_name == 'push'/);
  assert.doesNotMatch(
    databaseMinute,
    /provision-current-facts-db|purge-completed-minute-fact-payloads|repair-july-stream-facts/,
  );
});

test('retired deploy paths stay deleted', () => {
  for (const path of retiredDeployFiles) {
    assert.equal(existsSync(new URL(path, import.meta.url)), false, `${path} must remain deleted`);
  }
  assert.equal(workerPackage.scripts.postinstall, undefined);
  assert.equal(workerPackage.scripts['deploy:ingest'], undefined);
  assert.equal(workerPackage.scripts['deploy:minute-enrichment'], undefined);
});

test('observability covers every active production Worker and no retired ones', () => {
  for (const worker of [
    'sh-sakurazaka46jp',
    'sh-nogizaka46smej',
    'sh-buddies-recovery',
    'sh-buddies-collector',
    'sh-ohisama-collector',
    'sh-spotify-playcount-collector',
    'sh-amazon-music-collector',
    'sh-regional-music-collector',
    'sh-scheduled-collection-jobs',
    'sh-cron-dispatcher',
    'sh-runtime-orchestrator',
    'homepanel-cloud',
  ]) {
    assert.match(observabilityWorkflow, new RegExp(`CLOUDFLARE_WORKERS:[^\\n]*${worker}`));
  }
  for (const retired of [
    'sh-buddies-ingest',
    'sh-minute-enrichment',
    'sh-monitor-other',
    'sh-pages-read-model',
    'sh-minute-derive',
    'sh-host-monitor',
  ]) {
    assert.doesNotMatch(observabilityWorkflow, new RegExp(retired));
  }
});
