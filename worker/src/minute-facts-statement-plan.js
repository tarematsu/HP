import { minuteFactContextDeleteStatement } from './minute-facts-normalize.js';
import { totalMemberDailyChangeStatement } from './minute-facts-daily-state.js';
import {
  guardedMinuteFactContextUpsertStatement,
  guardedMinuteFactStatement,
  minuteFactContextPresent,
} from './minute-facts-write-guards.js';

const LATE_REPAIR_MS = 5 * 60_000;
const TOTAL_MEMBER_HOT_CACHE_MAX = 128;
const totalMemberHotCache = new Map();

function totalMemberDailyDue(fact) {
  const count = Number(fact?.total_member_count);
  if (!Number.isFinite(count) || count < 0) return false;
  if (Number(fact?.source_code) !== 1) return true;

  const minuteAt = Number(fact?.minute_at);
  const observedAt = Number(fact?.observed_at);
  const channelId = Number(fact?.channel_id);
  if (!Number.isFinite(minuteAt) || !Number.isFinite(observedAt) || !Number.isFinite(channelId)) {
    return true;
  }

  const dayAt = Math.floor(observedAt / 86_400_000) * 86_400_000;
  const hostId = Number.isFinite(Number(fact?.host_id)) && Number(fact.host_id) > 0
    ? Number(fact.host_id)
    : 0;
  const key = `${channelId}:${dayAt}:${hostId}`;
  const cachedMember = totalMemberHotCache.get(key);
  const changed = !cachedMember || cachedMember.count !== count;
  totalMemberHotCache.set(key, { count, minuteAt });

  if (totalMemberHotCache.size > TOTAL_MEMBER_HOT_CACHE_MAX) {
    const oldest = totalMemberHotCache.keys().next().value;
    if (oldest !== undefined) totalMemberHotCache.delete(oldest);
  }
  const lateRepair = observedAt - minuteAt >= LATE_REPAIR_MS;
  return changed || lateRepair;
}

export function resetMinuteFactStatementPlanCacheForTests() {
  totalMemberHotCache.clear();
}

export function minuteFactStatements(db, fact) {
  const statements = [guardedMinuteFactStatement(db, fact)];
  if (totalMemberDailyDue(fact)) {
    statements.push(totalMemberDailyChangeStatement(db, fact));
  }
  statements.push(
    minuteFactContextPresent(fact)
      ? guardedMinuteFactContextUpsertStatement(db, fact)
      : minuteFactContextDeleteStatement(db, fact),
  );
  return statements;
}
