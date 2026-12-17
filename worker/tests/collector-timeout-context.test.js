import assert from 'node:assert/strict';
import test from 'node:test';

import { runCollection } from '../src/collector-runner.js';
import { combinedAbortSignal } from '../src/request-signal.js';

function context() {
  const tasks = [];
  return {
    tasks,
    waitUntil(task) { tasks.push(Promise.resolve(task)); },
  };
}

test('collector calls are never deduplicated through a module-level promise', async () => {
  const resolvers = [];
  let calls = 0;
  const collector = () => {
    calls += 1;
    return new Promise((resolve) => resolvers.push(resolve));
  };
  const first = runCollection({}, 'first', collector);
  const second = runCollection({}, 'second', collector);
  await Promise.resolve();
  assert.equal(calls, 2);
  resolvers[0]('first');
  resolvers[1]('second');
  assert.deepEqual(await Promise.all([first, second]), ['first', 'second']);
});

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
