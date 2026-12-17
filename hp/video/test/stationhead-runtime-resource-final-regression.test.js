import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { section } from './helpers/section.js';

const finalPolicySource = readFileSync(
  new URL('../../native/src/sh_runtime_resource_policy_fix.h', import.meta.url),
  'utf8',
);
const activePolicySource = readFileSync(
  new URL('../../native/src/sh_runtime_script_resource_policy_fix.h', import.meta.url),
  'utf8',
);

test('Stationhead policy selection is an explicit direct call, not a PCH macro overlay', () => {
  assert.doesNotMatch(finalPolicySource, /#(?:define|undef) ApplyStationheadResourceBlocking/);
  assert.doesNotMatch(finalPolicySource, /inline void ApplyStationheadResourceBlockingFinalFixed\(/);
});

test('active resource setup does not register blank-page recovery', () => {
  const active = section(activePolicySource,
    'inline void ApplyStationheadResourceBlockingScriptFixed(', '}  // namespace hp');
  assert.doesNotMatch(active, /StationheadBlankPageRecoveryScript/);
  assert.doesNotMatch(active, /AddScriptToExecuteOnDocumentCreated/);
});

test('non-playback scripts are matched only on HTTPS Stationhead paths', () => {
  const predicate = section(
    finalPolicySource,
    'inline constexpr bool StationheadNonPlaybackScriptUrlRuntimeFixed(',
    '// Final resource policy.',
  );
  assert.match(predicate, /StationheadRuntimeScriptPath\(uriLower\)/);
  assert.match(predicate, /path\.ends_with\(L"\.js"\)/);
  assert.match(predicate, /path\.find\(needle\)/);
  assert.doesNotMatch(predicate, /uriLower\.find\(needle\)/);

  assert.match(
    finalPolicySource,
    /uriLower\.substr\(0, schemeEnd\) != L"https"/,
  );
  assert.match(
    finalPolicySource,
    /authority == L"stationhead\.com" \|\|[\s\S]*authority\.ends_with\(L"\.stationhead\.com"\)/,
  );
  assert.match(
    finalPolicySource,
    /https:\/\/chat-cdn\.stationhead\.com\/assets\/player-runtime-a1b2\.js/,
  );
  assert.match(
    finalPolicySource,
    /https:\/\/cdn\.example\.com\/assets\/chat-panel-a1b2\.js/,
  );
});

test('obsolete resource callback implementations are retired while active interception stays single', () => {
  const active = section(activePolicySource,
    'inline void ApplyStationheadResourceBlockingScriptFixed(', '}  // namespace hp');
  assert.equal((active.match(/add_WebResourceRequested\(/g) || []).length, 1);
  assert.match(active,
    /context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT[\s\S]*StationheadKnownOptionalModuleStubBoundaryFixed\(lower\)/);
});
