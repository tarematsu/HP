import assert from 'node:assert/strict';
import test from 'node:test';

import {
  d1RowsFromWranglerJsonOutput,
  wranglerD1ExecuteArgs,
} from '../worker/scripts/wrangler-command.mjs';

test('wrangler D1 execute args preserve the repair scripts command shape', () => {
  assert.deepEqual(
    wranglerD1ExecuteArgs('stationhead-minute', 'SELECT 1'),
    ['d1', 'execute', 'stationhead-minute', '--remote', '--yes', '--json', '--command', 'SELECT 1'],
  );
  assert.deepEqual(
    wranglerD1ExecuteArgs('stationhead-minute', '', { file: '/tmp/apply.sql' }),
    ['d1', 'execute', 'stationhead-minute', '--remote', '--yes', '--file', '/tmp/apply.sql'],
  );
});

test('D1 rows accept every Wrangler result shape the repair scripts accepted', () => {
  assert.deepEqual(d1RowsFromWranglerJsonOutput('[{"results":[{"id":1}]}]'), [{ id: 1 }]);
  assert.deepEqual(d1RowsFromWranglerJsonOutput('{"result":{"results":[{"id":2}]}}'), [{ id: 2 }]);
  assert.deepEqual(d1RowsFromWranglerJsonOutput('{"result":[{"results":[{"id":3}]}]}'), [{ id: 3 }]);
  assert.deepEqual(
    d1RowsFromWranglerJsonOutput('banner\n[{"results":[{"id":1}]},{"results":[{"id":2}]}]'),
    [{ id: 1 }, { id: 2 }],
  );
  assert.deepEqual(d1RowsFromWranglerJsonOutput('[{"success":true}]'), []);
  assert.throws(() => d1RowsFromWranglerJsonOutput('no json'), /Wrangler did not return JSON/);
});
