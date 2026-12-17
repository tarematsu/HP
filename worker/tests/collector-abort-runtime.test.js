import assert from 'node:assert/strict';
import test from 'node:test';

import {
  throwIfCollectionAborted,
  timedStage,
  withAbortableD1,
} from '../src/collector-runner.js';

function context() {
  const tasks = [];
  return {
    tasks,
    waitUntil(task) { tasks.push(Promise.resolve(task)); },
  };
}

test('abortable D1 stops the operation chain after an in-flight statement returns', async () => {
  const controller = new AbortController();
  const db = {
    prepare() {
      return {
        bind() { return this; },
        async first() {
          controller.abort(new Error('collection deadline reached'));
          return { value: 1 };
        },
      };
    },
  };
  const guarded = withAbortableD1(db, controller.signal, 'Stationhead-DB');

  await assert.rejects(
    guarded.prepare('SELECT 1').bind().first(),
    /collection deadline reached/,
  );
});

test('collection abort check preserves the original timeout reason', () => {
  const controller = new AbortController();
  const reason = new Error('collection timed out');
  controller.abort(reason);
  assert.throws(
    () => throwIfCollectionAborted(controller.signal, 'test'),
    (error) => error === reason,
  );
});

test('disabled collector stage timing returns the original operation result', async () => {
  const value = {};
  assert.equal(timedStage('sync', () => value, 1_000, null), value);

  const promise = Promise.resolve('done');
  assert.equal(timedStage('async', () => promise, 1_000, null), promise);
  assert.equal(await promise, 'done');
});

test('enabled collector stage timing records the measured stage', async () => {
  const timings = [];
  assert.equal(await timedStage('measured', async () => 'done', 1_000, timings), 'done');
  assert.equal(timings.length, 1);
  assert.equal(timings[0].stage, 'measured');
  assert.equal(timings[0].outcome, 'success');
  assert.equal(Number.isFinite(timings[0].duration_ms), true);
  assert.equal(timings[0].duration_ms >= 0, true);
});