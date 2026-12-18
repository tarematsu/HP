import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

import { HOMEPANEL_DEPLOY_PATHS } from '../.github/scripts/ci/select-scopes.mjs';
import test from 'node:test';

function workflow(name) {
  return readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');
}

function triggerPaths(source, name, nextName) {
  const trigger = source.slice(0, source.indexOf('\npermissions:'));
  const start = trigger.indexOf(`  ${name}:\n`);
  assert.notEqual(start, -1, `${name} trigger must exist`);
  const end = trigger.indexOf(`  ${nextName}:\n`, start + 1);
  assert.notEqual(end, -1, `${nextName} trigger must exist after ${name}`);
  return [...trigger.slice(start, end).matchAll(/^      - '([^']+)'$/gm)].map((match) => match[1]);
}

const ci = workflow('ci.yml');
const visualAudit = workflow('pages-visual-audit.yml');
const homePanelCi = workflow('homepanel-unified-ci.yml');
const nativeBuild = workflow('native-windows-build.yml');
const productionDeploy = workflow('deploy-split-pipeline.yml');
const d1Usage = workflow('fetch-cloudflare-d1-usage.yml');
const observability = workflow('sh-observability.yml');

test('CI is one deterministic Stationhead checks job with minimal permissions', () => {
  assert.match(ci, /^  checks:\n/m);
  assert.doesNotMatch(ci, /^  changes:\n/m);
  assert.doesNotMatch(ci, /needs\.changes/);
  assert.doesNotMatch(ci, /npm audit|npm run test:d1|npm run db:migrate/);
  assert.match(ci, /^permissions:\n  contents: read$/m);
  assert.match(ci, /npm run check:ci/);
  const rootPackage = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const command = rootPackage.scripts['check:ci'];
  for (const check of ['check-js-syntax.mjs', 'assets:build', 'test:js', 'test:sql', 'node --test site/tests/*.test.js', 'check:worker-bundle', 'test:worker']) {
    assert.ok(command.includes(check), `${check} remains mandatory`);
  }
  assert.doesNotMatch(command, /test:d1|db:migrate/);
});

test('CI trigger paths stay inside the Stationhead boundary', () => {
  const trigger = ci.slice(0, ci.indexOf('\npermissions:'));
  assert.match(trigger, /packages\/sh-shared\/\*\*/);
  assert.doesNotMatch(trigger, /scripts\/\*\*/);
  assert.match(trigger, /!tests\/cloudflare-\*\.test\.mjs/);
  assert.match(trigger, /!tests\/homepanel-\*\.test\.mjs/);
  assert.match(trigger, /!tests\/observability-\*\.test\.mjs/);
  assert.doesNotMatch(trigger, /\.github\/workflows\/\*\*/);
  assert.doesNotMatch(trigger, /\.github\/actions\/\*\*/);
  assert.doesNotMatch(trigger, /\.github\/scripts\/\*\*/);
  assert.doesNotMatch(trigger, /hp\/\*\*/);
});

test('Pages visual audit never deploys and PRs only check isolated fixtures', () => {
  assert.match(visualAudit, /github\.event_name != 'pull_request'/);
  assert.match(visualAudit, /^permissions:\n  actions: read\n  contents: read$/m);
  // Deploy-triggered captures only run when Pages/site inputs changed
  // since the previous successful deploy.
  assert.match(visualAudit, /needs\.classify\.outputs\.run == 'true'/);
  assert.match(visualAudit, /No Pages\/site changes since previous deploy/);
  assert.doesNotMatch(visualAudit, /wrangler pages deploy|audit-pages-live\.mjs|audit-pages-materialized-production\.mjs/);
  assert.equal(
    existsSync(new URL('../.github/workflows/pages-live-browser-audit.yml', import.meta.url)),
    false,
  );
});

test('HomePanel CI push negates deploy paths so main validates deploy-only pushes once', () => {
  // Interim Option C: PRs keep the full positive path set. On main, a
  // deploy-only push already runs cloud check/test, video test/check, and
  // the unified bundle inside cloud-deploy.yml, so unified CI negates
  // exactly those deploy paths on push only. Any additional non-deploy
  // file in the same push (tests, observability, CI config) re-triggers it.
  const trigger = homePanelCi.slice(0, homePanelCi.indexOf('\npermissions:'));
  assert.match(trigger, /^  pull_request:\n/m);
  const pushPaths = triggerPaths(homePanelCi, 'push', 'pull_request');
  const pullRequestPaths = triggerPaths(homePanelCi, 'pull_request', 'workflow_dispatch');
  assert.deepEqual(
    pushPaths.filter((path) => !path.startsWith('!')),
    pullRequestPaths,
    'push positives stay identical to the untouched PR trigger',
  );
  assert.ok(pullRequestPaths.every((path) => !path.startsWith('!')), 'PR trigger has no negations');
  // GitHub evaluates patterns in order; every negation must follow all
  // positives or a later positive would re-include the deploy path.
  const firstNegation = pushPaths.findIndex((path) => path.startsWith('!'));
  assert.ok(firstNegation > 0, 'push trigger has negations after at least one positive');
  assert.ok(
    pushPaths.slice(firstNegation).every((path) => path.startsWith('!')),
    'no positive pattern follows a negation',
  );
  const cloudDeploy = workflow('cloud-deploy.yml');
  const deployTrigger = cloudDeploy.slice(0, cloudDeploy.indexOf('\npermissions:'));
  const deployPaths = [...deployTrigger.matchAll(/^      - "([^"]+)"$/gm)].map((match) => match[1]);
  assert.ok(deployPaths.length > 0);
  assert.deepEqual(
    pushPaths.slice(firstNegation).map((path) => path.slice(1)),
    deployPaths,
    'push negations mirror cloud-deploy.yml deploy paths exactly',
  );
  assert.deepEqual(
    [...HOMEPANEL_DEPLOY_PATHS],
    deployPaths,
    'select-scopes deploy paths mirror cloud-deploy.yml exactly',
  );
  // Mixed pushes drop the scopes deploy validates; validate is skipped
  // entirely when no scope remains. PR selection is untouched.
  assert.match(homePanelCi, /select-scopes\.mjs homepanel --main-push/);
  assert.match(
    homePanelCi,
    /^  validate:\n    needs: changes\n    if: needs\.changes\.outputs\.cloud == 'true' \|\| needs\.changes\.outputs\.video == 'true' \|\| needs\.changes\.outputs\.bundle == 'true' \|\| needs\.changes\.outputs\.contracts == 'true' \|\| needs\.changes\.outputs\.migrations == 'true'$/m,
  );
  // The deploy job validation that justifies the suppression stays a
  // superset: cloud check, full cloud test, video test/check, bundle.
  for (const step of [
    'npm run check --workspace cloud',
    'npm test --workspace cloud',
    'npm test --workspace video',
    'npm run check --workspace video',
    'npm run check:unified-bundle --workspace cloud',
  ]) {
    assert.ok(cloudDeploy.includes(step), `deploy still runs ${step}`);
  }
  // Ordered-pattern semantics: a file is included when its last matching
  // pattern is positive; the workflow runs if any changed file is included.
  const matches = (file, pattern) => new RegExp(`^${pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replaceAll('**', '\0')
    .replaceAll('*', '[^/]*')
    .replaceAll('\0', '.*')}$`).test(file);
  const triggers = (files) => files.some((file) => pushPaths.reduce(
    (included, pattern) => (matches(file, pattern.replace(/^!/, ''))
      ? !pattern.startsWith('!')
      : included),
    false,
  ));
  assert.equal(triggers(['hp/cloud/src/index.js']), false, 'src-only push runs deploy validation only');
  assert.equal(triggers(['hp/video/public/app.js', 'hp/cloud/migrations/0001.sql']), false);
  assert.equal(triggers(['.github/workflows/cloud-deploy.yml']), false);
  assert.equal(triggers(['hp/cloud/src/index.js', 'hp/cloud/test/index.test.ts']), true, 'mixed src+test push still triggers');
  assert.equal(triggers(['hp/cloud/src/index.js', '.github/scripts/observability-report.mjs']), true, 'src+observability push still triggers');
  assert.equal(triggers(['hp/cloud/tsconfig.json']), true);
  assert.doesNotMatch(trigger, /hp\/cloud\/\*\*/);
  for (const scope of ['cloud', 'video', 'bundle', 'contracts', 'integration', 'migrations']) {
    assert.match(homePanelCi, new RegExp(`needs\\.changes\\.outputs\\.${scope} == 'true'`));
  }
});

test('Native main releases queue without pending-run replacement', () => {
  assert.match(nativeBuild, /queue: max/);
  assert.doesNotMatch(nativeBuild, /cancel-in-progress:/);
  assert.match(nativeBuild, /if: github\.ref == 'refs\/heads\/main'/);
});

test('production deployment never runs on pull requests', () => {
  assert.doesNotMatch(productionDeploy, /^  pull_request:\n/m);
  assert.match(productionDeploy, /^permissions:\n  contents: read$/m);
});

test('D1 query insights are manual-only', () => {
  assert.match(d1Usage, /^  workflow_dispatch:\n/m);
  assert.doesNotMatch(d1Usage, /^  pull_request:\n/m);
  assert.doesNotMatch(d1Usage, /^  schedule:\n/m);
  assert.doesNotMatch(d1Usage, /wrangler d1 insights|npm ci/);
});

test('unified Cloudflare observability stays off PRs and sanitizes its report', () => {
  assert.doesNotMatch(observability, /^  pull_request:\n/m);
  assert.doesNotMatch(observability, /^      - '(?:worker|site|packages)\//m);
  assert.match(observability, /needs\.classify\.outputs\.run == 'true'/);
  assert.match(observability, /steps\.resolve-outcome\.outputs\.overall == 'failure'/);
  assert.doesNotMatch(observability, /R2_BUCKET|AWS_ACCESS_KEY_ID|aws s3api/);
  assert.doesNotMatch(observability, /observability-logs\/|raw\/|\.ndjson/);
});

test('deploy triggers exclude test/docs and non-deploy scripts', () => {
  assert.doesNotMatch(productionDeploy, /'worker\/scripts\/\*\*'/);
  assert.match(productionDeploy, /'worker\/scripts\/deploy-\*\.mjs'/);
  assert.match(productionDeploy, /'worker\/scripts\/bootstrap-\*\.mjs'/);
  const cloudDeploy = workflow('cloud-deploy.yml');
  assert.doesNotMatch(cloudDeploy, /"hp\/(cloud|video)\/\*\*"/);
  for (const path of ['hp/cloud/src/**', 'hp/cloud/migrations/**', 'hp/cloud/wrangler.jsonc', 'hp/video/src/**']) {
    assert.ok(cloudDeploy.includes(`"${path}"`), `${path} still deploys HomePanel Cloud`);
  }
});

test('database push trigger provisions buddies only; other-db runs once via deploy', () => {
  const database = workflow('database.yml');
  const trigger = database.slice(0, database.indexOf('\npermissions:'));
  assert.match(trigger, /database\/buddies-migrations\/\*\*/);
  assert.doesNotMatch(trigger, /database\/other-migrations/);
  assert.doesNotMatch(trigger, /provision-other-db/);
  assert.match(database, /group: sh-database-operations-v2\n\s+cancel-in-progress: false\n\s+queue: max/);
  assert.match(database, /other-db:\n\s+name: Provision or update stationhead-other\n\s+if: inputs\.operation == 'other-db'/);
});
