#!/usr/bin/env node

import { pathToFileURL } from 'node:url';
import { appendFile, readdir, readFile } from 'node:fs/promises';
import {
  isObservabilityIssueStale,
  shouldPublishObservabilityStatus,
} from './observability-run-ordering.mjs';
import {
  MAX_ISSUE_BODY_CHARS,
  clipMarkdown,
  createGitHubRequest,
  findStatusIssue,
  publishCommitStatuses,
  readOptionalJson,
  readOptionalText,
  renderOutcomeRows,
  renderSection,
  requiredEnv,
  sanitizeText,
  upsertStatusIssue,
} from './observability-status-publisher.mjs';
import {
  buildObservabilityTriage,
  diagnosticSectionTitle,
  observabilityIssueOverall,
  publicHealthSignal,
} from './observability-issue-triage.mjs';
import { renderDailyD1SnapshotPace } from './observability-daily-trend.mjs';
import {
  extractActionsRunnerHealthBlock,
  renderActionsRunnerHealthBlock,
} from './github-actions-runner-health.mjs';
import {
  extractDeploymentHealthBlock,
  renderDeploymentHealthBlock,
} from './github-deployment-health.mjs';

export const STATUS_ISSUE_TITLE = 'Cloudflare Observability Status';
export const STATUS_MARKER = '<!-- cloudflare-observability-status -->';

const STATUS_CONTEXTS = {
  daily: 'observability/daily-usage-budget',
  freeTier: 'observability/free-tier-budget',
  contract: 'observability/budget-contract',
  d1Insights: 'observability/d1-query-insights',
  query: 'observability/cloudflare-query',
  telemetry: 'observability/telemetry-policy',
  r2Collection: 'observability/r2-collection-freshness',
};

// Detailed sections are a digest; full reports stay in the run summary and
// artifact. Limits keep the whole body near 30k chars instead of 60k.
const DIAGNOSTIC_SECTION_LIMITS = Object.freeze({
  publicHealth: 2_500,
  daily: 3_500,
  freeTier: 4_500,
  contract: 1_000,
  d1Insights: 3_500,
  observability: 3_000,
  telemetry: 3_000,
  r2Collection: 5_000,
  workerLiveTail: 5_000,
});

export function isCurrentMainTarget(targetSha, mainSha) {
  const target = String(targetSha || '').trim();
  const current = String(mainSha || '').trim();
  return Boolean(target && current && current !== 'unknown' && target === current);
}

function deploymentSummary(activeDeployments) {
  const entries = Object.entries(activeDeployments || {});
  const rows = entries.length
    ? entries.map(([worker, deployment]) => (
      `| \`${worker}\` | \`${deployment?.status || 'unknown'}\` | ${deployment?.created_on || 'unknown'} |`
    )).join('\n')
    : '| - | not captured | not captured |';
  return `### Active Worker deployments\n\n| Worker | Status | Deployed at |\n|---|---|---|\n${rows}`;
}

function deploymentAndChangeContext(activeDeployments) {
  return `<a id="deployment-context" name="deployment-context"></a>\n## Deployment and change context\n\n<details>\n<summary>Active deployments</summary>\n\n${deploymentSummary(activeDeployments)}\n\n</details>`;
}

function diagnosticSection(id, title, body, state, maximum) {
  if (!body) return '';
  const bounded = clipMarkdown(body, maximum);
  return `<a id="${id}" name="${id}"></a>${renderSection(diagnosticSectionTitle(title, state), bounded)}`;
}

export function extractWorkerLiveTailDiagnostics(workerLogs) {
  const grouped = new Map();
  for (const entry of Array.isArray(workerLogs) ? workerLogs : []) {
    const worker = String(entry?.worker || 'unknown').replace(/[^A-Za-z0-9._-]/g, '_');
    const matches = [];
    for (const line of String(entry?.text || '').split(/\r?\n/)) {
      const offset = line.indexOf('LIVE_TAIL_EVENT=');
      if (offset < 0) continue;
      let event;
      try { event = JSON.parse(line.slice(offset + 'LIVE_TAIL_EVENT='.length)); } catch { continue; }
      const workers = event?.$workers && typeof event.$workers === 'object' ? event.$workers : {};
      const metadata = event?.$metadata && typeof event.$metadata === 'object' ? event.$metadata : {};
      const source = event?.source && typeof event.source === 'object' ? event.source : {};
      const normalizeOutcome = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const outcomes = [workers.outcome, source.outcome, event?.outcome].map(normalizeOutcome);
      const level = String(metadata.level || source.level || '').toLowerCase();
      const response = workers.event?.response && typeof workers.event.response === 'object' ? workers.event.response : {};
      const status = Number(metadata.statusCode ?? workers.statusCode ?? response.status);
      const errorOutcomes = ['error', 'failed', 'failure', 'exception', 'exceededcpu', 'exceededmemory', 'internalerror', 'scriptnotfound', 'responsestreamdisconnected'];
      if (
        outcomes.some((outcome) => errorOutcomes.includes(outcome))
        || ['error', 'fatal'].includes(level)
        || metadata.error
        || source.error
        || event?.exception
        || source.exception
        || (Number.isFinite(status) && status >= 500)
      ) matches.push(JSON.stringify(event));
    }
    if (matches.length) grouped.set(worker, [...(grouped.get(worker) || []), ...matches]);
  }
  const sections = [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([worker, events]) => [
    `### ${worker} — ${events.length} error-like event(s)`, '', '```json', ...events.slice(-10), '```',
  ].join('\n'));
  return sections.length ? sections.join('\n\n') : 'No error-like events were captured for monitored Workers in this Live Tail window. This is a short sampling window, not persistent request history.';
}

async function readWorkerLiveTailDiagnostics() {
  let names = [];
  try { names = await readdir('live-tail'); } catch { return 'Live Tail log directory was not available in this workflow run.'; }
  const logs = await Promise.all(names.filter((name) => /^[A-Za-z0-9._-]+\.log$/.test(name)).map(async (name) => ({
    worker: name.slice(0, -4), text: await readFile(`live-tail/${name}`, 'utf8').catch(() => ''),
  })));
  return extractWorkerLiveTailDiagnostics(logs);
}

function pendingRunnerHealthBlock() {
  return renderActionsRunnerHealthBlock(`### GitHub Actions runner health

- **Overall:** pending
- Scheduled-run health is refreshed by the lightweight runner diagnostics workflow.`);
}

function pendingDeploymentHealthBlock() {
  return renderDeploymentHealthBlock(`### GitHub deployment health

- **Overall:** pending
- Pages and Worker deployment health is refreshed by the lightweight deployment diagnostics workflow.`);
}

export function buildIssueBody({
  generatedAt,
  targetSha,
  mainSha = 'unknown',
  runUrl,
  trigger,
  lookbackMinutes = '60',
  outcomes,
  summaries = {},
  activeDeployments = {},
  actionsRunnerHealthBlock = '',
  deploymentHealthBlock = '',
  previousIssueBody = '',
}) {
  const dailySnapshotPace = renderDailyD1SnapshotPace({
    currentSummary: summaries.daily,
    previousIssueBody,
    generatedAt,
  });
  const renderedSummaries = {
    ...summaries,
    daily: [summaries.daily, dailySnapshotPace].filter(Boolean).join('\n\n'),
  };
  const cloudflareStatus = observabilityIssueOverall({
    outcomes,
    summaries: renderedSummaries,
    activeDeployments,
    previousIssueBody,
    generatedAt,
  });
  const publicHealth = publicHealthSignal(renderedSummaries.publicHealth);
  const runnerHealth = actionsRunnerHealthBlock || pendingRunnerHealthBlock();
  const deploymentHealth = deploymentHealthBlock || pendingDeploymentHealthBlock();
  const triage = buildObservabilityTriage({
    outcomes,
    summaries: renderedSummaries,
    activeDeployments,
    runUrl,
    previousIssueBody,
    generatedAt,
  });
  // The preserved runner/deployment blocks are owned by publishers with a
  // larger (65k) body budget, so their growth plus full diagnostics can
  // exceed this publisher's cap. Never fail the publish for size (that left
  // issue #259's Cloudflare section stale for >16h on 2026-12-18 while
  // collections kept succeeding): shrink the lowest-priority diagnostic
  // sections first, then the preserved blocks/triage, until it fits.
  // Full reports remain in the run summary and artifact.
  const render = (limits, caps) => `${STATUS_MARKER}
# Cloudflare Observability Status

This issue is maintained automatically by the unified HP and Stationhead Cloudflare Observability workflow.

- **Cloudflare status:** ${cloudflareStatus} · **Generated:** ${generatedAt} · **Lookback:** ${lookbackMinutes} minutes · **Trigger:** ${trigger}
- **Scope:** HP + Stationhead monorepo, account-wide included usage
- **Workflow run:** ${runUrl} · **Workflow source commit:** \`${targetSha}\` · **Current main SHA:** \`${mainSha}\`

${clipMarkedBlock(runnerHealth, caps.runnerHealth)}

${clipMarkedBlock(deploymentHealth, caps.deploymentHealth)}

${clipMarkdown(triage, caps.triage)}

<details>
<summary>Raw gate outcomes</summary>

| Gate | Outcome |
|---|---|
${renderOutcomeRows(outcomes)}

</details>

${deploymentAndChangeContext(activeDeployments)}

## Detailed diagnostics
${diagnosticSection('diagnostic-public-health', 'Public application health endpoint snapshots', renderedSummaries.publicHealth, publicHealth.state, limits.publicHealth)}
${diagnosticSection('diagnostic-daily', 'Account-wide projected UTC daily Worker, D1, and Queue budgets', renderedSummaries.daily, outcomes.daily, limits.daily)}
${diagnosticSection('diagnostic-free-tier', 'Account-wide DO, Queues, R2, and KV budgets', renderedSummaries.freeTier, outcomes.freeTier, limits.freeTier)}
${diagnosticSection('diagnostic-contract', 'Budget contract', renderedSummaries.contract, outcomes.contract, limits.contract)}
${diagnosticSection('diagnostic-d1', 'Top D1 queries by rows read', renderedSummaries.d1Insights, outcomes.d1Insights, limits.d1Insights)}
${diagnosticSection('diagnostic-observability', 'Cloudflare metrics and live diagnostics', renderedSummaries.observability, outcomes.query, limits.observability)}
${diagnosticSection('diagnostic-telemetry', 'Current-deployment telemetry policy', renderedSummaries.telemetry, outcomes.telemetry, limits.telemetry)}
${diagnosticSection('diagnostic-r2-collection', 'R2 collection freshness', renderedSummaries.r2Collection || 'R2 diagnostic unavailable', outcomes.r2Collection, limits.r2Collection)}
${diagnosticSection('diagnostic-worker-live-tail', 'Worker Live Tail errors (all monitored Workers)', renderedSummaries.workerLiveTail, 'informational', limits.workerLiveTail)}
`;
  const limits = { ...DIAGNOSTIC_SECTION_LIMITS };
  const caps = { runnerHealth: Infinity, deploymentHealth: Infinity, triage: Infinity };
  let safeBody = sanitizeText(render(limits, caps)).trim();
  const shrinkOrder = [
    'workerLiveTail', 'r2Collection', 'freeTier', 'd1Insights',
    'daily', 'observability', 'telemetry', 'publicHealth', 'contract',
  ];
  while (safeBody.length > MAX_ISSUE_BODY_CHARS) {
    const key = shrinkOrder.find((entry) => limits[entry] > 400);
    if (key) {
      limits[key] = Math.max(400, Math.floor(limits[key] / 2));
    } else if (caps.deploymentHealth > 1_500) {
      caps.deploymentHealth = caps.deploymentHealth === Infinity
        ? 3_000 : Math.max(1_500, Math.floor(caps.deploymentHealth / 2));
    } else if (caps.runnerHealth > 1_000) {
      caps.runnerHealth = caps.runnerHealth === Infinity
        ? 1_500 : Math.max(1_000, Math.floor(caps.runnerHealth / 2));
    } else if (caps.triage > 1_000) {
      caps.triage = caps.triage === Infinity
        ? 2_000 : Math.max(1_000, Math.floor(caps.triage / 2));
    } else if (shrinkOrder.some((entry) => limits[entry] > 0)) {
      for (const entry of shrinkOrder) limits[entry] = 0;
    } else {
      break;
    }
    safeBody = sanitizeText(render(limits, caps)).trim();
  }
  if (safeBody.length > MAX_ISSUE_BODY_CHARS) {
    throw new Error(`Observability issue body exceeds ${MAX_ISSUE_BODY_CHARS} characters after bounded rendering`);
  }
  return safeBody;
}

// Clip a preserved health block to `maximum` chars while keeping its
// start/end marker lines intact so the owning publisher can still find and
// replace the whole block on its next run.
export function clipMarkedBlock(block, maximum) {
  const text = String(block || '');
  if (!Number.isFinite(maximum) || text.length <= maximum) return text;
  const firstNewline = text.indexOf('\n');
  const lastNewline = text.lastIndexOf('\n');
  if (firstNewline < 0 || lastNewline <= firstNewline) return clipMarkdown(text, maximum);
  const head = text.slice(0, firstNewline + 1);
  const tail = text.slice(lastNewline);
  const innerBudget = Math.max(0, maximum - head.length - tail.length);
  return `${head}${clipMarkdown(text.slice(firstNewline + 1, lastNewline), innerBudget)}${tail}`;
}

async function currentMainSha(request) {
  const mainRef = String(process.env.OBSERVABILITY_MAIN_REF || 'main').trim() || 'main';
  try {
    const commit = await request('GET', `/commits/${encodeURIComponent(mainRef)}`);
    return String(commit?.sha || 'unknown');
  } catch {
    return 'unknown';
  }
}

async function writePublishedOutput(published) {
  const outputPath = String(process.env.GITHUB_OUTPUT || '').trim();
  if (!outputPath) return;
  await appendFile(outputPath, `published=${published}\n`, 'utf8');
}

export async function publishFromEnvironment() {
  const targetSha = requiredEnv('OBSERVABILITY_TARGET_SHA');
  const runUrl = requiredEnv('OBSERVABILITY_RUN_URL');
  const request = createGitHubRequest('cloudflare-observability-status');
  const outcomes = {
    daily: process.env.DAILY_BUDGET_OUTCOME,
    freeTier: process.env.FREE_TIER_BUDGET_OUTCOME,
    contract: process.env.BUDGET_CONTRACT_OUTCOME,
    d1Insights: process.env.D1_INSIGHTS_OUTCOME,
    query: process.env.OBSERVABILITY_QUERY_OUTCOME,
    telemetry: process.env.TELEMETRY_POLICY_OUTCOME,
    r2Collection: process.env.R2_COLLECTION_OUTCOME,
  };
  const [
    mainSha,
    activeDeployments,
    publicHealth,
    daily,
    freeTier,
    contract,
    d1Insights,
    observability,
    telemetry,
    r2Collection,
    workerLiveTail,
  ] = await Promise.all([
    currentMainSha(request),
    readOptionalJson('active-worker-deployments.json'),
    readOptionalText('public-health-endpoints.md'),
    readOptionalText('daily-usage/summary.md'),
    readOptionalText('free-tier-usage/summary.md'),
    readOptionalText('observability-gate/summary.md'),
    readOptionalText('d1-insights/summary.md'),
    readOptionalText('observability-summary.md'),
    readOptionalText('telemetry-summary.md'),
    readOptionalText('r2-collection-summary.md'),
    readWorkerLiveTailDiagnostics(),
  ]);
  const currentRunId = requiredEnv('GITHUB_RUN_ID');
  const existingIssue = await findStatusIssue({ request, title: STATUS_ISSUE_TITLE, marker: STATUS_MARKER });
  if (!isCurrentMainTarget(targetSha, mainSha)) {
    // Diagnostics are account-wide live data, not commit-specific. When the
    // issue's Cloudflare section is already stale, a commit landing during
    // collection must not discard this report; ordering guards below still
    // prevent regressing a newer published run. When the section is fresh,
    // keep deferring to the newest main's own collection.
    if (!isObservabilityIssueStale(existingIssue?.body)) {
      console.log(`::warning title=Skip stale observability issue::target_sha=${targetSha} current_main_sha=${mainSha}`);
      await writePublishedOutput(false);
      return;
    }
    console.log(`::warning title=Publish stale-target observability issue::target_sha=${targetSha} current_main_sha=${mainSha} issue_cloudflare_section_stale=true`);
  }
  const workflowRunsResponse = await request('GET', '/actions/runs?branch=main&per_page=100');
  if (!shouldPublishObservabilityStatus({
    currentRunId,
    targetSha,
    existingIssueBody: existingIssue?.body,
    workflowRuns: workflowRunsResponse?.workflow_runs || [],
  })) {
    console.log(`::notice title=Skip superseded observability report::run_id=${currentRunId} target_sha=${targetSha}`);
    await writePublishedOutput(false);
    return;
  }

  await publishCommitStatuses({
    request,
    targetSha,
    runUrl,
    outcomes,
    contexts: STATUS_CONTEXTS,
    overallDescription: 'Unified Cloudflare observability',
  });

  const body = buildIssueBody({
    generatedAt: new Date().toISOString(),
    targetSha,
    mainSha,
    runUrl,
    trigger: process.env.OBSERVABILITY_TRIGGER || 'unknown',
    lookbackMinutes: process.env.LOOKBACK_MINUTES || '60',
    outcomes,
    summaries: { publicHealth, daily, freeTier, contract, d1Insights, observability, telemetry, r2Collection, workerLiveTail },
    activeDeployments,
    actionsRunnerHealthBlock: extractActionsRunnerHealthBlock(existingIssue?.body),
    deploymentHealthBlock: extractDeploymentHealthBlock(existingIssue?.body),
    previousIssueBody: existingIssue?.body,
  });
  const latestIssue = await findStatusIssue({ request, title: STATUS_ISSUE_TITLE, marker: STATUS_MARKER });
  const latestRunsResponse = await request('GET', '/actions/runs?branch=main&per_page=100');
  if (!shouldPublishObservabilityStatus({
    currentRunId,
    targetSha,
    existingIssueBody: latestIssue?.body,
    workflowRuns: latestRunsResponse?.workflow_runs || [],
  })) {
    console.log(`::notice title=Skip superseded observability issue write::run_id=${currentRunId} target_sha=${targetSha}`);
    await writePublishedOutput(false);
    return;
  }
  const issue = await upsertStatusIssue({
    request,
    title: STATUS_ISSUE_TITLE,
    marker: STATUS_MARKER,
    body,
    existingIssue: latestIssue,
  });
  await writePublishedOutput(true);
  console.log(`Published unified observability status to issue #${issue.number}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  publishFromEnvironment().catch((error) => {
    console.error(`::error title=Publish observability status::${String(error?.message || error).replaceAll('\n', ' ').slice(0, 1000)}`);
    process.exitCode = 1;
  });
}
