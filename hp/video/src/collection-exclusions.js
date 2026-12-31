import { isFeedEligibleVideo } from './video-orientation.js';

const ORIENTATION_PAYLOAD_SIZE = 1000;
const ITEM_STATE_QUERY = `WITH incoming AS (
   SELECT json_extract(value, '$.key') AS canonicalKey,
          json_extract(value, '$.orientation') AS orientation
     FROM json_each(?)
 )
 SELECT incoming.canonicalKey,
        incoming.orientation,
        CASE
          WHEN excluded.canonical_key IS NOT NULL THEN 'blocked'
          WHEN death.canonical_key IS NOT NULL THEN 'death'
          WHEN retired.canonical_key IS NOT NULL THEN 'retired'
          WHEN existing.id IS NOT NULL THEN 'existing-old'
          ELSE 'orientation'
        END AS listType,
        saved.orientation AS savedOrientation,
        existing.first_seen_at AS firstSeenAt,
        metadata.classification AS classification,
        metadata.width AS width,
        metadata.height AS height,
        metadata.duration_ms AS durationMs
   FROM incoming
   LEFT JOIN video_blocklist AS excluded
     ON excluded.canonical_key = incoming.canonicalKey
   LEFT JOIN video_death_list AS death
     ON death.canonical_key = incoming.canonicalKey
   LEFT JOIN video_resolution_retired AS retired
     ON retired.canonical_key = incoming.canonicalKey
   LEFT JOIN videos AS existing
     ON existing.canonical_key = incoming.canonicalKey
     AND existing.first_seen_at < ?
   LEFT JOIN video_metadata AS metadata
     ON metadata.video_id = existing.id
   LEFT JOIN video_orientations AS saved
     ON saved.canonical_key = incoming.canonicalKey
  WHERE excluded.canonical_key IS NOT NULL
     OR death.canonical_key IS NOT NULL
     OR retired.canonical_key IS NOT NULL
     OR existing.id IS NOT NULL
     OR saved.canonical_key IS NULL
     OR saved.orientation IS NOT incoming.orientation`;
const ORIENTATION_UPSERT = `WITH incoming AS (
   SELECT json_extract(value, '$.key') AS canonicalKey,
          json_extract(value, '$.orientation') AS orientation
     FROM json_each(?)
 )
 INSERT INTO video_orientations (canonical_key, orientation)
 SELECT incoming.canonicalKey, incoming.orientation
   FROM incoming
  WHERE 1
 ON CONFLICT(canonical_key) DO UPDATE SET
   orientation = excluded.orientation
 WHERE video_orientations.orientation IS NOT excluded.orientation`;

function orientationPayloads(items) {
  const payloads = [];
  for (let offset = 0; offset < items.length; offset += ORIENTATION_PAYLOAD_SIZE) {
    payloads.push(JSON.stringify(
      items.slice(offset, offset + ORIENTATION_PAYLOAD_SIZE).map((item) => ({
        key: item.key,
        orientation: item.orientation
      }))
    ));
  }
  return payloads;
}

export async function filterExcludedItems(db, items, nowMs = Date.now()) {
  if (!items.length) {
    return { items: [], blockedCount: 0, deathCount: 0, retiredCount: 0 };
  }
  // Collection-stage URL selection: a candidate whose URL (or
  // stored metadata) is below its retention floor is skipped here,
  // and a purged
  // candidate stays skipped via its tombstone, so neither can
  // re-enter as a fresh "recent" item. New below-floor vertical or
  // horizontal candidates are accepted and kept for their first 7 days.
  const pastCutoff = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
  const byKey = new Map(items.map((item) => [item.key, item]));
  const stateStatements = orientationPayloads(items)
    .map((payload) => db.prepare(ITEM_STATE_QUERY).bind(payload, pastCutoff));
  const stateResults = await db.batch(stateStatements);

  const blockedKeys = new Set();
  const deathKeys = new Set();
  const retiredKeys = new Set();
  const orientationItems = [];
  for (const result of stateResults) {
    for (const row of result?.results || []) {
      if (row.listType === 'blocked') blockedKeys.add(row.canonicalKey);
      else if (row.listType === 'death') deathKeys.add(row.canonicalKey);
      else if (row.listType === 'retired') retiredKeys.add(row.canonicalKey);
      else if (row.listType === 'existing-old') {
        const item = byKey.get(row.canonicalKey);
        const eligible = item && isFeedEligibleVideo(
          item.url, row.classification, row.firstSeenAt, nowMs,
          row.width, row.height, row.durationMs);
        if (!eligible) {
          retiredKeys.add(row.canonicalKey);
        } else if (row.savedOrientation == null
            || row.savedOrientation !== row.orientation) {
          orientationItems.push({
            key: row.canonicalKey,
            orientation: row.orientation
          });
        }
      } else if (row.listType === 'orientation') {
        orientationItems.push({
          key: row.canonicalKey,
          orientation: row.orientation
        });
      }
    }
  }

  if (orientationItems.length) {
    const writes = orientationPayloads(orientationItems)
      .map((payload) => db.prepare(ORIENTATION_UPSERT).bind(payload));
    await db.batch(writes);
  }

  let blockedCount = 0;
  let deathCount = 0;
  let retiredCount = 0;
  const eligible = [];
  for (const item of items) {
    if (blockedKeys.has(item.key)) {
      blockedCount += 1;
    } else if (deathKeys.has(item.key)) {
      deathCount += 1;
    } else if (retiredKeys.has(item.key)) {
      retiredCount += 1;
    } else {
      eligible.push(item);
    }
  }
  return { items: eligible, blockedCount, deathCount, retiredCount };
}
