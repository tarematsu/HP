import assert from 'node:assert/strict';
import test from 'node:test';

import {
  selectHomePanelScopes,
  selectStationheadScopes,
} from '../.github/scripts/ci/select-scopes.mjs';

test('Stationhead workflow-only changes use the lightweight contract path', () => {
  assert.deepEqual(selectStationheadScopes(['.github/workflows/ci.yml']), {
    pages: false,
    worker: false,
    sql: false,
    repository_full: false,
  });
});

test('Stationhead folders select only their affected jobs', () => {
  assert.deepEqual(selectStationheadScopes(['site/functions/api/health.js']), {
    pages: true,
    worker: false,
    sql: false,
    repository_full: true,
  });
  assert.deepEqual(selectStationheadScopes(['worker/tests/example.test.js']), {
    pages: false,
    worker: true,
    sql: false,
    repository_full: true,
  });
});

test('HomePanel integration tests cannot bypass the full suite', () => {
  assert.deepEqual(
    selectHomePanelScopes(['hp/cloud/test/device_exchange.integration.test.ts']),
    {
      cloud: true,
      video: false,
      bundle: false,
      contracts: false,
      integration: true,
      migrations: false,
    },
  );
});

test('HomePanel video and contract changes stay in separate scopes', () => {
  assert.deepEqual(selectHomePanelScopes(['hp/video/src/index.js']), {
    cloud: false,
    video: true,
    bundle: true,
    contracts: false,
    integration: false,
    migrations: false,
  });
  assert.deepEqual(selectHomePanelScopes(['hp/video/migrations/0001_example.sql']), {
    cloud: false,
    video: true,
    bundle: false,
    contracts: false,
    integration: false,
    migrations: false,
  });
  assert.deepEqual(selectHomePanelScopes(['hp/video/.ci-full-trigger']), {
    cloud: false,
    video: true,
    bundle: true,
    contracts: false,
    integration: false,
    migrations: false,
  });
  assert.deepEqual(selectHomePanelScopes(['.github/scripts/audit-cloudflare-daily-usage.py']), {
    cloud: false,
    video: false,
    bundle: false,
    contracts: true,
    integration: false,
    migrations: false,
  });
});

test('manual and selector changes retain complete validation', () => {
  const expectedStationhead = {
    pages: true,
    worker: true,
    sql: true,
    repository_full: true,
  };
  const expectedHomePanel = {
    cloud: true,
    video: true,
    bundle: true,
    contracts: true,
    integration: true,
    migrations: true,
  };
  assert.deepEqual(selectStationheadScopes([], { all: true }), expectedStationhead);
  assert.deepEqual(
    selectStationheadScopes(['.github/scripts/ci/select-scopes.mjs']),
    expectedStationhead,
  );
  assert.deepEqual(selectHomePanelScopes([], { all: true }), expectedHomePanel);
  assert.deepEqual(
    selectHomePanelScopes(['.github/scripts/ci/select-scopes.mjs']),
    expectedHomePanel,
  );
});

test('main pushes drop scopes the deploy job validates more strongly', () => {
  const none = {
    cloud: false, video: false, bundle: false,
    contracts: false, integration: false, migrations: false,
  };
  // Mixed src+test push: cloud-deploy runs cloud check, the full cloud
  // test, video test/check, and the bundle check, so unified CI has
  // nothing left to validate.
  assert.deepEqual(
    selectHomePanelScopes(
      ['hp/cloud/src/index.js', 'hp/cloud/test/index.test.ts'],
      { mainPush: true },
    ),
    none,
  );
  assert.deepEqual(
    selectHomePanelScopes(
      ['hp/video/src/index.js', 'hp/cloud/test/a.integration.test.ts'],
      { mainPush: true },
    ),
    none,
  );
  // Contracts and local D1 migrations are not run by deploy and stay.
  assert.deepEqual(
    selectHomePanelScopes(
      ['hp/cloud/migrations/0001.sql', '.github/scripts/observability-x.mjs'],
      { mainPush: true },
    ),
    { ...none, contracts: true, migrations: true },
  );
  // Without a deploy path the deploy job does not run, so nothing drops.
  assert.deepEqual(
    selectHomePanelScopes(['hp/cloud/test/index.test.ts'], { mainPush: true }),
    { ...none, cloud: true },
  );
  // PRs (no mainPush) keep every scope even for deploy paths.
  assert.deepEqual(
    selectHomePanelScopes(['hp/cloud/src/index.js', 'hp/video/src/index.js']),
    { ...none, cloud: true, video: true, bundle: true },
  );
  // Manual/unknown-base full runs are never suppressed.
  assert.deepEqual(
    selectHomePanelScopes(['hp/cloud/src/index.js'], { all: true, mainPush: true }),
    {
      cloud: true, video: true, bundle: true,
      contracts: true, integration: true, migrations: true,
    },
  );
});
