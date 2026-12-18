#!/usr/bin/env node
// Self-recovery watchdog for the native HomePanel release.
//
// The release pipeline (native-windows-build.yml) publishes binaries and
// updates/latest/update-manifest.json to R2. Before this watchdog existed, a
// failed or never-triggered build stalled distribution until a human noticed
// and re-ran or re-pushed something. This script closes that loop:
//
//   * manifest already covers the latest native-affecting commit -> ok
//     (and close the alert issue if one is open).
//   * a covering build is queued/running -> wait.
//   * stale and the last covering build failed deterministically
//     (compile/configure/static-analysis) -> open/update one alert issue;
//     retrying identical code cannot help, the next fix push recovers.
//   * stale otherwise (transient failure, cancelled run, missing run,
//     unreadable manifest) -> dispatch a fresh build of main, at most
//     MAX_AUTO_DISPATCHES times per latest native commit; after that,
//     alert instead of burning Actions minutes forever.
//
// "Covers" means the manifest/run commit contains the latest
// native-affecting commit on main as an ancestor. The manifest embeds its
// source commit (added by native-windows-build.yml); legacy manifests
// without one fall back to comparing the version timestamp (build-start
// minute, JST) with the latest native commit time.

import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const NATIVE_RELEASE_WORKFLOW = 'native-windows-build.yml';
export const MAX_AUTO_DISPATCHES = 3;
export const ALERT_ISSUE_TITLE = '[native-release-watchdog] Native release is stale';

// Keep in sync with the path filters in native-windows-build.yml and
// NATIVE_RELEASE_EXACT_PATHS in github-release-status.mjs.
export const NATIVE_RELEASE_PATHSPECS = Object.freeze([
  'hp/native',
  'THIRD_PARTY_NOTICES.md',
  '.github/actions/cloudflare-context/action.yml',
  '.github/scripts/resolve-cloudflare-account.mjs',
  '.github/scripts/resolve-cloudflare-config.mjs',
  '.github/workflows/native-windows-build.yml',
  'hp/package.json',
  'hp/package-lock.json',
  'hp/cloud/package.json',
  'hp/cloud/wrangler.jsonc',
  'hp/cloud/scripts/jsonc.mjs',
]);

const ACTIVE_STATUSES = new Set(['queued', 'in_progress', 'waiting', 'pending', 'requested']);
const DETERMINISTIC_STEP_PATTERNS = [
  /configure native project/i,
  /verify configure did not modify/i,
  /verify static native source build/i,
  /build native project/i,
  /configure msvc static analysis/i,
  /run msvc static analysis/i,
  /verify built binary versions/i,
];

export function classifyFailedSteps(stepNames) {
  const names = (Array.isArray(stepNames) ? stepNames : []).map((name) => String(name || ''));
  return names.some((name) => DETERMINISTIC_STEP_PATTERNS.some((pattern) => pattern.test(name)))
    ? 'deterministic'
    : 'transient';
}

// Version is yyMMddHHmm in Asia/Tokyo (build-start minute). Returns the
// epoch ms of the start of that minute, or null for malformed versions.
export function manifestVersionStartMs(version) {
  const match = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(version || ''));
  if (!match) return null;
  const [, yy, mo, dd, hh, mi] = match.map(Number);
  // JST is UTC+9 with no DST.
  return Date.UTC(2000 + yy, mo - 1, dd, hh - 9, mi);
}

// Pure decision core. `runs` entries: { status, conclusion, event,
// coversLatestNative, failedStage } newest first. `manifestCurrent` is
// true/false, or null when the manifest could not be read at all.
export function decideWatchdogAction({ manifestCurrent, runs = [] } = {}) {
  if (manifestCurrent === true) {
    return { action: 'ok', reason: 'manifest covers the latest native-affecting commit' };
  }
  const covering = runs.filter((run) => run?.coversLatestNative);
  const active = covering.find((run) => ACTIVE_STATUSES.has(String(run.status || '').toLowerCase()));
  if (active) {
    return { action: 'wait', reason: 'a covering native build is already queued or running', run: active };
  }
  const dispatches = covering.filter((run) => run.event === 'workflow_dispatch').length;
  const lastCompleted = covering.find(
    (run) => String(run.status || '').toLowerCase() === 'completed',
  );
  if (lastCompleted && lastCompleted.conclusion !== 'success'
      && lastCompleted.failedStage === 'deterministic') {
    return {
      action: 'alert',
      reason: 'the last covering build failed deterministically (compile/configure); '
        + 'a fix push is required and will release automatically',
      run: lastCompleted,
    };
  }
  if (dispatches >= MAX_AUTO_DISPATCHES) {
    return {
      action: 'alert',
      reason: `auto-retry budget exhausted (${dispatches}/${MAX_AUTO_DISPATCHES} dispatches `
        + 'for the current native commit) and the manifest is still stale',
      run: lastCompleted || null,
    };
  }
  return {
    action: 'dispatch',
    reason: manifestCurrent === null
      ? 'update manifest is missing or unreadable and no covering build is active'
      : 'manifest does not cover the latest native-affecting commit and no covering build is active',
    run: lastCompleted || null,
    dispatchNumber: dispatches + 1,
  };
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

function isAncestor(ancestor, descendant) {
  if (!ancestor || !descendant) return false;
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', ancestor, descendant], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function requestJson(url, { token, method = 'GET', body } = {}) {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`GitHub API ${method} ${url} failed: HTTP ${response.status} ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

async function fetchManifest({ accountId, apiToken, bucket }) {
  const key = 'updates/latest/update-manifest.json';
  const encoded = key.split('/').map(encodeURIComponent).join('/');
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}`
    + `/r2/buckets/${bucket}/objects/${encoded}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${apiToken}` } });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`R2 manifest read failed: HTTP ${response.status}`);
  }
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function upsertAlertIssue({ apiBase, token, body }) {
  const issues = await requestJson(`${apiBase}/issues?state=open&per_page=100`, { token });
  const existing = (Array.isArray(issues) ? issues : [])
    .find((issue) => !issue.pull_request && issue.title === ALERT_ISSUE_TITLE);
  if (existing) {
    await requestJson(`${apiBase}/issues/${existing.number}`, {
      token, method: 'PATCH', body: { body },
    });
    return existing.html_url;
  }
  const created = await requestJson(`${apiBase}/issues`, {
    token, method: 'POST', body: { title: ALERT_ISSUE_TITLE, body },
  });
  return created.html_url;
}

async function closeAlertIssue({ apiBase, token }) {
  const issues = await requestJson(`${apiBase}/issues?state=open&per_page=100`, { token });
  const existing = (Array.isArray(issues) ? issues : [])
    .find((issue) => !issue.pull_request && issue.title === ALERT_ISSUE_TITLE);
  if (!existing) return null;
  await requestJson(`${apiBase}/issues/${existing.number}`, {
    token,
    method: 'PATCH',
    body: {
      state: 'closed',
      body: `${existing.body || ''}\n\n---\nRecovered: the update manifest again covers `
        + 'the latest native-affecting commit. Closing automatically.',
    },
  });
  return existing.html_url;
}

export async function runWatchdog(env = process.env) {
  const token = env.GITHUB_TOKEN;
  const repository = env.GITHUB_REPOSITORY;
  const bucket = env.HOMEPANEL_UPDATE_BUCKET || 'homepanel-updates';
  if (!token || !repository) throw new Error('GITHUB_TOKEN and GITHUB_REPOSITORY are required');
  if (!env.CLOUDFLARE_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) {
    throw new Error('CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are required');
  }
  const apiBase = `https://api.github.com/repos/${repository}`;

  const latestNativeLine = git([
    'log', '-1', '--format=%H%x00%ct', 'HEAD', '--', ...NATIVE_RELEASE_PATHSPECS,
  ]);
  const [latestNativeSha, latestNativeTimeSec] = latestNativeLine.split('\0');
  const latestNativeMs = Number(latestNativeTimeSec) * 1000;

  const manifest = await fetchManifest({
    accountId: env.CLOUDFLARE_ACCOUNT_ID,
    apiToken: env.CLOUDFLARE_API_TOKEN,
    bucket,
  });
  let manifestCurrent = null;
  if (manifest && typeof manifest.version === 'string') {
    if (typeof manifest.commit === 'string' && manifest.commit) {
      manifestCurrent = isAncestor(latestNativeSha, manifest.commit);
    } else {
      // Legacy manifest without a source commit: current iff the build
      // started in or after the minute of the latest native commit.
      const versionStartMs = manifestVersionStartMs(manifest.version);
      manifestCurrent = versionStartMs != null && latestNativeMs < versionStartMs + 60_000;
    }
  }

  const runResponse = await requestJson(
    `${apiBase}/actions/workflows/${NATIVE_RELEASE_WORKFLOW}/runs?branch=main&per_page=30`,
    { token },
  );
  const runs = (runResponse?.workflow_runs || []).map((run) => ({
    id: run.id,
    status: run.status,
    conclusion: run.conclusion,
    event: run.event,
    headSha: run.head_sha,
    htmlUrl: run.html_url,
    coversLatestNative: isAncestor(latestNativeSha, run.head_sha),
    failedStage: null,
  }));

  // Classify only the newest completed covering failure; that is the only
  // run whose failure mode can change the decision.
  const lastFailed = runs.find((run) => run.coversLatestNative
    && run.status === 'completed' && run.conclusion !== 'success');
  if (lastFailed && manifestCurrent !== true) {
    try {
      const jobs = await requestJson(`${apiBase}/actions/runs/${lastFailed.id}/jobs?per_page=100`, { token });
      const failedSteps = (jobs?.jobs || [])
        .flatMap((job) => job.steps || [])
        .filter((step) => step.conclusion === 'failure')
        .map((step) => step.name);
      lastFailed.failedStage = classifyFailedSteps(failedSteps);
    } catch (error) {
      console.warn(`Could not classify failed run ${lastFailed.id}: ${error.message}`);
      lastFailed.failedStage = 'transient';
    }
  }

  const decision = decideWatchdogAction({ manifestCurrent, runs });
  const summary = [
    '## Native release watchdog',
    '',
    `- Latest native-affecting commit: \`${latestNativeSha.slice(0, 12)}\``,
    `- Manifest: ${manifest ? `version \`${manifest.version}\` commit \`${String(manifest.commit || 'legacy/none').slice(0, 12)}\`` : 'missing/unreadable'}`,
    `- Decision: **${decision.action}** — ${decision.reason}`,
  ];

  if (decision.action === 'dispatch') {
    await requestJson(
      `${apiBase}/actions/workflows/${NATIVE_RELEASE_WORKFLOW}/dispatches`,
      { token, method: 'POST', body: { ref: 'main' } },
    );
    summary.push(`- Dispatched native build of main (auto-retry ${decision.dispatchNumber}/${MAX_AUTO_DISPATCHES}).`);
  } else if (decision.action === 'alert') {
    const runLink = decision.run?.htmlUrl ? `\n- Last covering run: ${decision.run.htmlUrl}` : '';
    const body = [
      'The native HomePanel release manifest in R2 does not cover the latest',
      'native-affecting commit on main, and the watchdog cannot recover it',
      'automatically.',
      '',
      `- Latest native-affecting commit: \`${latestNativeSha}\``,
      `- Manifest version: \`${manifest?.version || 'missing/unreadable'}\``,
      `- Manifest commit: \`${manifest?.commit || 'legacy/none'}\``,
      `- Reason: ${decision.reason}${runLink}`,
      '',
      'Pushing a fix (or manually dispatching Native Windows Build on main)',
      'releases automatically; this issue closes itself once the manifest',
      'covers the latest native commit again.',
    ].join('\n');
    const issueUrl = await upsertAlertIssue({ apiBase, token, body });
    summary.push(`- Alert issue: ${issueUrl}`);
  } else if (decision.action === 'ok') {
    const closed = await closeAlertIssue({ apiBase, token });
    if (closed) summary.push(`- Closed recovered alert issue: ${closed}`);
  }

  console.log(summary.join('\n'));
  if (env.GITHUB_STEP_SUMMARY) {
    appendFileSync(env.GITHUB_STEP_SUMMARY, `${summary.join('\n')}\n`);
  }
  return decision;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runWatchdog().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
