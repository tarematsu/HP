import { text } from './shared-utils.js';
import { canonicalTrackPresentationSql } from './canonical-track-presentation.js';
const CANONICAL_METADATA_CHUNK_SIZE = 80;

export async function loadAmazonMusicCanonicalMetadata(db, trackIdByAmazonId) {
  if (!db?.prepare || !(trackIdByAmazonId instanceof Map) || !trackIdByAmazonId.size) return new Map();
  const trackIds = [...new Set([...trackIdByAmazonId.values()]
    .map((value) => Number(value))
    .filter((value) => Number.isSafeInteger(value) && value > 0))];
  const metadata = new Map();
  for (let offset = 0; offset < trackIds.length; offset += CANONICAL_METADATA_CHUNK_SIZE) {
    const part = trackIds.slice(offset, offset + CANONICAL_METADATA_CHUNK_SIZE);
    const placeholders = part.map(() => '?').join(',');
    const rows = await db.prepare(canonicalTrackPresentationSql(`t.id IN (${placeholders})`))
      .bind(...part).all();
    for (const row of rows?.results || []) {
      const trackId = Number(row?.track_id);
      if (!Number.isSafeInteger(trackId) || trackId <= 0) continue;
      metadata.set(trackId, {
        title: text(row?.title),
        artist: text(row?.artist),
      });
    }
  }
  return metadata;
}
