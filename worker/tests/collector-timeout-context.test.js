import assert from 'node:assert/strict';
import test from 'node:test';

import { combinedAbortSignal } from '../src/request-signal.js';

function context() {
  const tasks = [];
  return {
    tasks,
    waitUntil(task) { tasks.push(Promise.resolve(task)); },
  };
}

test('chat fallback preserves the caller abort signal', async () => {
  const controller = new AbortController();
  const signal = combinedAbortSignal(controller.signal, 1_000);
  assert.equal(signal.aborted, false);
  controller.abort(new Error('caller timeout'));
  assert.equal(signal.aborted, true);
});

test('chat fallback still has its own timeout without a caller signal', async () => {
  const signal = combinedAbortSignal(null, 5);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(signal.aborted, true);
});
