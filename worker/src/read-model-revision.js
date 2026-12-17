export async function loadReadModelRevisions(db, keys) {
  const selected = [...new Set((keys || []).map(String).filter(Boolean))];
  if (!selected.length || typeof db?.prepare !== 'function') return new Map();
  // The table holds only a handful of keys; a bounded scan reads fewer
  // rows than per-key IN seeks (~11 read for ~5 returned). Fall back to
  // the IN query if the table ever outgrows the scan window.
  const SCAN_LIMIT = 64;
  const scanned = await db.prepare(
    `SELECT model_key,revision,updated_at FROM sh_read_model_revision LIMIT ${SCAN_LIMIT}`,
  ).all();
  let rows = scanned?.results || [];
  if (rows.length >= SCAN_LIMIT) {
    const placeholders = selected.map(() => '?').join(',');
    const result = await db.prepare(`SELECT model_key,revision,updated_at
      FROM sh_read_model_revision WHERE model_key IN (${placeholders})`)
      .bind(...selected).all();
    rows = result?.results || [];
  }
  const wanted = new Set(selected);
  return new Map(rows
    .filter((row) => wanted.has(String(row.model_key)))
    .map((row) => [
      String(row.model_key),
      { revision: Number(row.revision) || 0, updated_at: Number(row.updated_at) || 0 },
    ]));
}

export function readModelRevisionToken(revisions, key) {
  const row = revisions?.get?.(key);
  return `${Number(row?.revision) || 0}:${Number(row?.updated_at) || 0}`;
}
