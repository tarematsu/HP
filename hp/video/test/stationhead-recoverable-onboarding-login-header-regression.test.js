import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { section } from './helpers/section.js';

const source = name => readFileSync(
  new URL(`../../native/src/${name}`, import.meta.url), 'utf8');

const interaction = source('sh_runtime_interaction_script.h');
const onboarding = source('sh_runtime_onboarding_script.h');

test('recoverable onboarding ignores standalone login header while preserving hard login guards', () => {
  const publish = section(
    onboarding,
    'const publishRecoverableOnboarding = () => {',
    ')JS";',
  );

  // Reconnect Music / Continue must not be suppressed merely because the page
  // also exposes the ordinary unauthenticated Log in header control.
  assert.doesNotMatch(publish, /blockingLogin\(accountVisible\(\)\)/);
  assert.doesNotMatch(publish, /blockingLogin\(authenticated\)/);

  // The shared blocker still keeps genuine login routes and credential forms
  // out of the auto-click path even when called with authenticated=true.
  const blocker = section(
    interaction,
    'const blockingLogin = (authenticated, recoverableAction = false, controls = null) => {',
    'const cancelAuthReady = () => {',
  );
  assert.match(blocker, /document\.querySelectorAll\(credentialSelector\)/);
  assert.match(blocker, /shell && visible\(shell\)/);
});
