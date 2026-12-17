import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const workflow = readFileSync(
  new URL('../.github/workflows/sh-observability.yml', import.meta.url),
  'utf8',
);

test('observability refreshes after deploys, not after twice-hourly runtime maintenance', () => {
  assert.match(
    workflow,
    /workflows: \["Deploy production", "Deploy HomePanel Cloud services", "Repair Spotify historical delta outliers"\]/,
  );
  assert.match(
    workflow,
    /github\.event_name != 'workflow_run' \|\| github\.event\.workflow_run\.conclusion == 'success'/,
  );
  assert.match(
    workflow,
    /github\.event\.workflow_run\.name == 'Repair Spotify historical delta outliers'/,
  );
  assert.match(
    workflow,
    /ref: \$\{\{ github\.event\.workflow_run\.head_sha \|\| github\.sha \}\}/,
  );
});
