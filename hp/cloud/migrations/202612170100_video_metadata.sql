-- Integrated HomePanel Cloud D1 schema for video metadata.
-- Mirrors hp/video/migrations/0015_video_metadata.sql and 0016_video_source_account.sql,
-- which were not applied to the homepanel-data database used by homepanel-cloud.

CREATE TABLE IF NOT EXISTS video_metadata (
  video_id INTEGER PRIMARY KEY,
  width INTEGER,
  height INTEGER,
  duration_ms INTEGER,
  size_bytes INTEGER,
  bitrate_bps INTEGER,
  content_sha256 TEXT,
  variant_group_key TEXT,
  classification TEXT CHECK (classification IN ('anime', 'other')),
  analysis_state TEXT NOT NULL DEFAULT 'pending'
    CHECK (analysis_state IN ('pending', 'complete', 'failed')),
  analysis_version TEXT,
  analyzed_at TEXT,
  native_probe_at TEXT,
  updated_at TEXT NOT NULL,
  source_account TEXT,
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
  CHECK (width IS NULL OR width BETWEEN 1 AND 16384),
  CHECK (height IS NULL OR height BETWEEN 1 AND 16384),
  CHECK (duration_ms IS NULL OR duration_ms BETWEEN 1 AND 86400000),
  CHECK (size_bytes IS NULL OR size_bytes BETWEEN 1 AND 1099511627776),
  CHECK (bitrate_bps IS NULL OR bitrate_bps BETWEEN 1 AND 1000000000),
  CHECK (content_sha256 IS NULL OR length(content_sha256) = 64),
  CHECK (variant_group_key IS NULL OR length(variant_group_key) BETWEEN 8 AND 200),
  CHECK ((analysis_state = 'complete' AND classification IS NOT NULL)
      OR (analysis_state <> 'complete' AND classification IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_video_metadata_variant_group
  ON video_metadata(variant_group_key, video_id);
CREATE INDEX IF NOT EXISTS idx_video_metadata_classification
  ON video_metadata(classification, analysis_state, video_id);
CREATE INDEX IF NOT EXISTS idx_video_metadata_sha256
  ON video_metadata(content_sha256, video_id);

CREATE TABLE IF NOT EXISTS video_metadata_pending (
  media_url TEXT PRIMARY KEY,
  width INTEGER,
  height INTEGER,
  duration_ms INTEGER,
  size_bytes INTEGER,
  bitrate_bps INTEGER,
  content_sha256 TEXT,
  variant_group_key TEXT,
  classification TEXT CHECK (classification IN ('anime', 'other')),
  analysis_state TEXT NOT NULL DEFAULT 'pending'
    CHECK (analysis_state IN ('pending', 'complete', 'failed')),
  analysis_version TEXT,
  analyzed_at TEXT,
  updated_at TEXT NOT NULL,
  source_account TEXT
);
CREATE INDEX IF NOT EXISTS idx_video_metadata_pending_updated
  ON video_metadata_pending(updated_at);

 
CREATE TABLE IF NOT EXISTS video_metadata_probe_queue (
  video_id INTEGER PRIMARY KEY,
  media_url TEXT NOT NULL,
  queued_at TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_video_metadata_probe_queue_order
  ON video_metadata_probe_queue(queued_at, video_id);
