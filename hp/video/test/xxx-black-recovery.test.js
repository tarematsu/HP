import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (name) => readFile(
  new URL(`../public/${name}`, import.meta.url), 'utf8');

// xxx-black-v1: black-screen self-recovery guards.
test('player watchdog is wired CSP-safely', async () => {
  const [html, watchdog, critical] = await Promise.all([
    read('index.html'),
    read('player-watchdog.js'),
    read('critical.css')
  ]);
  assert.match(html,
    /<script src="\/player-watchdog\.js"><\/script>/);
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/i);
  assert.match(watchdog, /playerRecoveryButton/);
  assert.match(watchdog, /location\.reload\(\)/);
  assert.match(watchdog, /is-auth-pending/);
  assert.match(critical, /#playerRecoveryButton/);
});

test('admin fetches are time-bounded', async () => {
  const admin = await read('admin-token.js');
  assert.match(admin, /ADMIN_FETCH_TIMEOUT_MS = 15000/);
  assert.match(admin, /fetchWithTimeout\('\/api\/admin\/verify'/);
  assert.equal((admin.match(/await fetch\(/g) || []).length, 1);
});

test('current category and message taps retry', async () => {
  const app = await read('app-resilient.js');
  assert.match(app, /xxx-black-v1: tapping the current category/);
  assert.match(app, /message\.addEventListener\('click'/);
});
