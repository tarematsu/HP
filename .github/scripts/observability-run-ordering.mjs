const WORKFLOW_PATH = '.github/workflows/sh-observability.yml';

// A collection whose target commit was superseded mid-collection may still
// publish when the issue's Cloudflare section is older than this: with
// parallel pushes landing every few minutes, an exact current-main gate
// otherwise discards nearly every collection and the section goes stale
// for hours (2026-12-18: >16h) while runs keep concluding success.
export const OBSERVABILITY_ISSUE_STALE_AFTER_MS = 30 * 60 * 1000;

export function extractObservabilityRunMetadata(issueBody = '') {
  const body = String(issueBody || '');
  const runId = Number(body.match(/\/actions\/runs\/(\d+)/)?.[1] || 0);
  const mainSha = body.match(/\*\*Current main SHA:\*\* `([^`]+)`/)?.[1] || '';
  const generatedAt = body.match(/\*\*Cloudflare status:\*\*[^\n]*\*\*Generated:\*\*\s*([^\s·]+)/)?.[1] || '';
  return { runId, mainSha, generatedAt };
}

export function isObservabilityIssueStale(
  issueBody = '',
  { now = Date.now(), staleAfterMs = OBSERVABILITY_ISSUE_STALE_AFTER_MS } = {},
) {
  const { generatedAt } = extractObservabilityRunMetadata(issueBody);
  const generatedMs = Date.parse(generatedAt);
  if (!Number.isFinite(generatedMs)) return true;
  return Number(now) - generatedMs > staleAfterMs;
}

export function shouldPublishObservabilityStatus({
  currentRunId,
  targetSha,
  existingIssueBody = '',
  workflowRuns = [],
}) {
  const currentId = Number(currentRunId);
  if (!Number.isSafeInteger(currentId) || currentId <= 0) return true;

  const existing = extractObservabilityRunMetadata(existingIssueBody);
  // A newer run already published: never regress the issue, whatever SHA it
  // collected for. (The header's Current main SHA is rewritten by the
  // runner/deployment publishers, so it cannot identify that run's target.)
  if (existing.runId > currentId) return false;

  return !workflowRuns.some((run) => (
    Number(run?.id) > currentId
    && run?.path === WORKFLOW_PATH
    && run?.head_sha === targetSha
    && ['queued', 'in_progress'].includes(run?.status)
  ));
}
