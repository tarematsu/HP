import { DatabaseSync } from 'node:sqlite';

// Shared track-history fixture database for the handler, recovery,
// revision-boundary, and second-audit tests. addTracks defaults follow
// the handler test (spotify-${station}-${position} ids); callers whose
// original fixture used different ids pass spotifyId explicitly.

export function createDatabase() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE sh_queue_snapshots (
      id INTEGER PRIMARY KEY,
      observed_at INTEGER NOT NULL,
      station_id INTEGER,
      queue_id INTEGER,
      start_time INTEGER,
      is_paused INTEGER,
      raw_json TEXT NOT NULL
    );
    CREATE TABLE sh_queue_items (
      id INTEGER PRIMARY KEY,
      observed_at INTEGER NOT NULL,
      station_id INTEGER NOT NULL,
      queue_id INTEGER,
      start_time INTEGER NOT NULL,
      position INTEGER NOT NULL,
      queue_track_id INTEGER,
      stationhead_track_id INTEGER,
      spotify_id TEXT,
      apple_music_id TEXT,
      deezer_id TEXT,
      isrc TEXT,
      duration_ms INTEGER,
      preview_url TEXT,
      bite_count INTEGER,
      raw_json TEXT NOT NULL,
      UNIQUE(station_id,start_time,position)
    );
    CREATE TABLE sh_track_metadata (
      spotify_id TEXT PRIMARY KEY,
      title TEXT,
      artist TEXT,
      display_title TEXT,
      thumbnail_url TEXT,
      spotify_url TEXT,
      source TEXT,
      fetched_at INTEGER,
      raw_json TEXT
    );
    CREATE TABLE sh_channel_snapshots (
      id INTEGER PRIMARY KEY,
      observed_at INTEGER NOT NULL,
      station_id INTEGER,
      is_launched INTEGER,
      is_broadcasting INTEGER
    );
  `);
  return db;
}

export function addTracks(db, {
  start,
  count,
  duration = 180000,
  observed = start,
  station = 1,
  spotifyId = (position) => `spotify-${station}-${position}`,
  rawTitle = (position) => `Track ${position}`,
  bites = () => null,
}) {
  const insert = db.prepare(`
    INSERT INTO sh_queue_items (
      observed_at, station_id, queue_id, start_time, position,
      queue_track_id, spotify_id, duration_ms, bite_count, raw_json
    ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (let position = 0; position < count; position += 1) {
    const durationMs = Array.isArray(duration) ? duration[position] : duration;
    insert.run(
      observed,
      station,
      start,
      position,
      position + 1,
      spotifyId(position),
      durationMs,
      bites(position),
      JSON.stringify({ title: rawTitle(position), artist: 'Artist' }),
    );
  }
}
