import { integer } from './shared-utils.js';
export function budgetedLiveCompleteMessage(body) {
  const jobId = integer(body?.job?.id);
  return body?.message_type === 'minute-fact-derive-stage'
    && Number(body?.message_version) === 1
    && body?.stage === 'complete'
    && jobId != null
    && jobId > 0
    && String(body?.job?.job_kind || 'live') !== 'rebuild';
}
