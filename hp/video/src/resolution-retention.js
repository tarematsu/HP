import { isFeedEligibleVideo } from './video-orientation.js';

// Hourly bounded purge of below-floor videos (see
// video-orientation.js isFeedEligibleVideo): scans videos by id
// cursor, tombstones + deletes every row below its feed floor. Feed
// reads already exclude them, so this only reclaims D1 rows and
// stops liveness/metadata work on them. One cycle covers every
// id that existed at cycle start; the next cycle starts the
// following hour, so a video crossing the 30-day boundary or receiving
// short anime duration metadata is deleted within one cycle of becoming ineligible.
export const RESOLUTION_RETENTION_BATCH_SIZE = 2000;

const STATE_SQL = `SELECT cursor_id AS cursorId, upper_id AS upperId,
       deleted_total AS deletedTotal
  FROM video_resolution_retention_state WHERE id = 1`;

const ROWS_SQL = `SELECT video.id AS id,
       video.media_url AS mediaUrl,
       video.canonical_key AS canonicalKey,
       video.first_seen_at AS firstSeenAt,
       metadata.classification AS classification,
       metadata.width AS width,
       metadata.height AS height,
       metadata.duration_ms AS durationMs
  FROM videos AS video
  LEFT JOIN video_metadata AS metadata ON metadata.video_id = video.id
 WHERE video.id > ? AND video.id <= ?
 ORDER BY video.id
 LIMIT ?`;

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function runResolutionRetention(env, nowMs = Date.now()) {
  const db = env?.DB;
  if (!db) return { ok: true, skipped: true, reason: 'db-unavailable' };
  const state = await db.prepare(STATE_SQL).first();
  if (!state) return { ok: true, skipped: true, reason: 'state-unavailable' };
  let cursorId = number(state.cursorId);
  let upperId = number(state.upperId);
  if (upperId <= 0) {
    const bound = await db.prepare(
      'SELECT COALESCE(MAX(id), 0) AS upperId FROM videos'
    ).first();
    cursorId = 0;
    upperId = number(bound?.upperId);
    if (upperId <= 0) {
      return { ok: true, skipped: false, scanned: 0, deleted: 0, cycleComplete: true };
    }
  }
  const result = await db.prepare(ROWS_SQL)
    .bind(cursorId, upperId, RESOLUTION_RETENTION_BATCH_SIZE).all();
  const rows = result?.results || [];
  const doomed = rows.filter((row) => !isFeedEligibleVideo(
    row.mediaUrl, row.classification, row.firstSeenAt, nowMs,
    row.width, row.height, row.durationMs));
  const retiredAt = new Date(nowMs).toISOString();
  const lastId = rows.length ? number(rows[rows.length - 1].id) : upperId;
  const cycleComplete = rows.length < RESOLUTION_RETENTION_BATCH_SIZE
    || lastId >= upperId;
  const statements = [];
  if (doomed.length) {
    const payload = JSON.stringify(doomed.map((row) => row.id));
    statements.push(
      db.prepare(
        `INSERT OR IGNORE INTO video_resolution_retired
           (canonical_key, media_url, retired_at)
         SELECT canonical_key, media_url, ? FROM videos
          WHERE id IN (SELECT CAST(value AS INTEGER) FROM json_each(?))`
      ).bind(retiredAt, payload),
      db.prepare(
        `DELETE FROM ranking_entries
          WHERE video_id IN (SELECT CAST(value AS INTEGER) FROM json_each(?))`
      ).bind(payload),
      // Cascade removes metadata/probe rows; delete triggers keep
      // status counts and the feed dirty version current.
      db.prepare(
        `DELETE FROM videos
          WHERE id IN (SELECT CAST(value AS INTEGER) FROM json_each(?))`
      ).bind(payload)
    );
  }
  statements.push(db.prepare(
    `UPDATE video_resolution_retention_state
        SET cursor_id = ?, upper_id = ?,
            deleted_total = deleted_total + ?,
            last_run_at = ?, last_scanned_count = ?,
            last_deleted_count = ?
      WHERE id = 1`
  ).bind(
    cycleComplete ? 0 : lastId,
    cycleComplete ? 0 : upperId,
    doomed.length,
    retiredAt,
    rows.length,
    doomed.length
  ));
  await db.batch(statements);
  return {
    ok: true,
    skipped: false,
    scanned: rows.length,
    deleted: doomed.length,
    cycleComplete
  };
}
