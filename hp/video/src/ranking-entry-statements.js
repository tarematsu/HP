import { makePayloadChunks } from './d1-payload-chunks.js';
import { PERIOD } from './source-feed-run-records.js';

export function rankingEntryPayloads(items) {
  return makePayloadChunks(items).map((chunk) => JSON.stringify(chunk));
}

// Payload items carry their category period ('24h:vertical' etc.);
// items without one fall back to the legacy combined period.
export function deleteRankingEntriesByVideoIdsStatement(db, payload) {
  return db.prepare(
    `DELETE FROM ranking_entries
      WHERE (period, video_id) IN (
          SELECT COALESCE(json_extract(value, '$.period'), ?),
                 CAST(json_extract(value, '$.videoId') AS INTEGER)
            FROM json_each(?)
        )`
  ).bind(PERIOD, payload);
}

export function upsertRankingEntriesByVideoIdsStatement(db, payload, capturedAt) {
  return db.prepare(
    `INSERT INTO ranking_entries (period, video_id, rank, captured_at)
     SELECT COALESCE(json_extract(value, '$.period'), ?),
            CAST(json_extract(value, '$.videoId') AS INTEGER),
            CAST(json_extract(value, '$.rank') AS INTEGER),
            ?
       FROM json_each(?)
      WHERE 1
     ON CONFLICT(period, video_id) DO UPDATE SET
       rank = excluded.rank,
       captured_at = excluded.captured_at
     WHERE ranking_entries.rank <> excluded.rank`
  ).bind(PERIOD, capturedAt, payload);
}

