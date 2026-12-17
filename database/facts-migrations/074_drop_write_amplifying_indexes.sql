-- idx_sh_queue_revision_items_track: all readers seek revision_id (PK
-- prefix); no track_id-seek reader exists. Pure write amplification.
DROP INDEX IF EXISTS idx_sh_queue_revision_items_track;
