// Shared idempotent creation of a queue revision. Preserve distinct live,
// reconstructed, and materialized schemas while centralizing SQL construction.
export function insertPendingQueueRevision(db, {
  sessionId, channelId, stationId, queueId, queueStart,
  observedAt, receivedAt, structuralHash, itemCount,
  source = 'live_collector', sourcePriority = 100,
  materialization = null, revisionKey = null,
}) {
  const extended = materialization != null;
  const columns = (revisionKey == null ? '' : ',revision_key') + (extended
    ? ',materialized_item_count,coverage_complete,source_job_id,source_visible_count,last_materialized_at'
    : '');
  const values = (revisionKey == null ? '' : ',?') + (extended ? ',0,0,?,?,NULL' : '');
  const sql = `INSERT OR IGNORE INTO sh_queue_revisions(
    session_id,channel_id,station_id,queue_id,queue_start_time,effective_at,received_at,
    structural_hash,item_count,status,source,source_priority${columns}
  ) VALUES(?,?,?,?,?,?,?,?,?,'pending',?,?${values})`;
  const bindings = [sessionId, channelId, stationId, queueId, queueStart,
    observedAt, receivedAt, structuralHash, itemCount, source, sourcePriority];
  if (revisionKey != null) bindings.push(revisionKey);
  if (extended) bindings.push(materialization.sourceJobId, materialization.visibleCount);
  return db.prepare(sql).bind(...bindings).run();
}

// A brand-new revision whose items are all resolved in this invocation can be
// inserted directly as 'complete' in the same D1 batch as its items, avoiding
// the pending insert + completion update double write. A D1 batch is atomic,
// so a failure persists neither the revision nor partial items and a retry
// simply recreates it: at least as recoverable as resuming a pending row.
// Multi-invocation staged/sparse revisions must keep the pending marker,
// because their items are not all written yet when the row is created.
// The cap keeps insert + items + completion guard within one 35-statement
// batch; larger queues keep the pending flow so a crash mid-items can resume.
export const ATOMIC_COMPLETE_REVISION_MAX_ITEMS = 33;

export function queueRevisionIdByUniqueKey({ channelId, observedAt, structuralHash }) {
  return {
    sql: '(SELECT id FROM sh_queue_revisions WHERE channel_id=? AND effective_at=? AND structural_hash=?)',
    bindings: [channelId, observedAt, structuralHash],
  };
}

export function insertCompleteQueueRevisionStatement(db, {
  sessionId, channelId, stationId, queueId, queueStart,
  observedAt, receivedAt, structuralHash, itemCount,
  materializedCount, coverageComplete,
  source = 'live_collector', sourcePriority = 100,
}) {
  return db.prepare(`INSERT OR IGNORE INTO sh_queue_revisions(
    session_id,channel_id,station_id,queue_id,queue_start_time,effective_at,received_at,
    structural_hash,item_count,materialized_item_count,coverage_complete,status,source,source_priority
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,'complete',?,?)`).bind(
    sessionId, channelId, stationId, queueId, queueStart,
    observedAt, receivedAt, structuralHash, itemCount,
    materializedCount, coverageComplete ? 1 : 0, source, sourcePriority,
  );
}

// If a concurrent writer inserted the same unique key as pending first, the
// complete insert above is ignored; this guarded update completes that row
// now that the same batch has written every item. It writes 0 rows when the
// complete insert landed, and never resurrects an invalid revision.
export function completeQueueRevisionGuardStatement(db, {
  channelId, observedAt, structuralHash, itemCount, materializedCount, coverageComplete,
}) {
  const revisionId = queueRevisionIdByUniqueKey({ channelId, observedAt, structuralHash });
  const coverage = coverageComplete ? 1 : 0;
  return db.prepare(`UPDATE sh_queue_revisions SET
      item_count=MAX(item_count,?),
      materialized_item_count=MAX(COALESCE(materialized_item_count,0),?),
      coverage_complete=MAX(coverage_complete,?),status='complete'
    WHERE id=${revisionId.sql} AND status IN ('pending','complete') AND (
      item_count<? OR COALESCE(materialized_item_count,0)<?
      OR coverage_complete<? OR status IS NOT 'complete'
    )`).bind(
    itemCount, materializedCount, coverage,
    ...revisionId.bindings,
    itemCount, materializedCount, coverage,
  );
}
