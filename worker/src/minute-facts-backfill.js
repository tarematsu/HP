import { minuteBucket } from './minute-facts-store.js';

export const REBUILD_STATE_KEY = 'snapshot-minute-facts-v1';

const DEFAULT_MAX_CARRY_MINUTES = 5;

export const MINUTE_FACT_REBUILD_STATE_SQL = `CREATE TABLE IF NOT EXISTS sh_minute_fact_rebuild_state (
  rebuild_key TEXT PRIMARY KEY,
  cursor_observed_at INTEGER NOT NULL DEFAULT 0,
  cursor_snapshot_id INTEGER NOT NULL DEFAULT 0,
  last_snapshot_json TEXT,
  pending_json TEXT NOT NULL DEFAULT '[]',
  scanned_snapshots INTEGER NOT NULL DEFAULT 0,
  exact_candidates INTEGER NOT NULL DEFAULT 0,
  carried_candidates INTEGER NOT NULL DEFAULT 0,
  enqueued_jobs INTEGER NOT NULL DEFAULT 0,
  skipped_existing INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  updated_at INTEGER NOT NULL
)`;

function integer(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}

function positiveInteger(value, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = integer(value);
  if (parsed == null || parsed <= 0) return fallback;
  return Math.min(parsed, maximum);
}

function compactSnapshotRow(row = {}) {
  return {
    id: integer(row.id),
    observed_at: integer(row.observed_at),
    channel_id: integer(row.channel_id),
    channel_alias: row.channel_alias || null,
    channel_name: row.channel_name || null,
    station_id: integer(row.station_id),
    is_launched: integer(row.is_launched),
    is_broadcasting: integer(row.is_broadcasting),
    chat_status: row.chat_status || null,
    listener_count: integer(row.listener_count),
    online_member_count: integer(row.online_member_count),
    total_member_count: integer(row.total_member_count),
    guest_count: integer(row.guest_count),
    total_listens: integer(row.total_listens),
    stream_goal: integer(row.stream_goal),
    current_stream_count: integer(row.current_stream_count),
    host_account_id: integer(row.host_account_id),
    host_handle: row.host_handle || null,
    broadcast_start_time: integer(row.broadcast_start_time),
  };
}

function snapshotPayload(row) {
  return {
    channel_id: row.channel_id,
    channel_alias: row.channel_alias,
    channel_name: row.channel_name,
    station_id: row.station_id,
    is_launched: row.is_launched,
    is_broadcasting: row.is_broadcasting,
    chat_status: row.chat_status,
    listener_count: row.listener_count,
    online_member_count: row.online_member_count,
    total_member_count: row.total_member_count,
    guest_count: row.guest_count,
    total_listens: row.total_listens,
    stream_goal: row.stream_goal,
    current_stream_count: row.current_stream_count,
    host_account_id: row.host_account_id,
    host_handle: row.host_handle,
    broadcast_start_time: row.broadcast_start_time,
  };
}

function candidateKey(candidate) {
  return `${candidate.snapshot.channel_id}:${candidate.minuteAt}`;
}

function rebuildCandidate(row, minuteAt, mode) {
  const observedAt = mode === 'exact'
    ? integer(row.observed_at)
    : minuteAt + 30_000;
  return {
    minuteAt,
    observedAt,
    snapshot: snapshotPayload(row),
    rebuild: {
      source: 'snapshot_rebuild',
      mode,
      source_snapshot_id: integer(row.id),
      source_observed_at: integer(row.observed_at),
    },
  };
}

export function buildRebuildCandidates(rows = [], previousRow = null, options = {}) {
  const maxCarryMinutes = positiveInteger(
    options.maxCarryMinutes,
    DEFAULT_MAX_CARRY_MINUTES,
    15,
  );
  const candidates = new Map();
  let previous = previousRow ? compactSnapshotRow(previousRow) : null;

  for (const rawRow of rows) {
    const row = compactSnapshotRow(rawRow);
    const currentMinute = minuteBucket(row.observed_at);
    if (previous
        && previous.channel_id === row.channel_id
        && previous.station_id === row.station_id) {
      const previousMinute = minuteBucket(previous.observed_at);
      const gapMinutes = Math.round((currentMinute - previousMinute) / 60_000);
      const sameBroadcast = previous.is_broadcasting === row.is_broadcasting
        && (previous.broadcast_start_time ?? null) === (row.broadcast_start_time ?? null);
      if (sameBroadcast && gapMinutes > 1 && gapMinutes <= maxCarryMinutes) {
        for (let minute = previousMinute + 60_000; minute < currentMinute; minute += 60_000) {
          const candidate = rebuildCandidate(previous, minute, 'carry_forward');
          candidates.set(candidateKey(candidate), candidate);
        }
      }
    }
    const exact = rebuildCandidate(row, currentMinute, 'exact');
    candidates.set(candidateKey(exact), exact);
    previous = row;
  }

  return {
    candidates: [...candidates.values()].sort((a, b) => a.minuteAt - b.minuteAt),
    lastSnapshot: previous,
  };
}

export function retainUncommittedRebuildCandidate(result, candidate, remaining) {
  if (result?.enqueued) return true;
  remaining.push(candidate);
  return false;
}

