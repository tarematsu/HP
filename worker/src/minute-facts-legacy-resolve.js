import {
  bool,
  integer,
  normalizedHandle,
  normalizedIsrc,
  normalizedLegacyTrack,
  text,
  timestampMs,
  uniqueAliases,
} from './minute-facts-normalize.js';

const SESSION_GAP_MS = 6 * 60 * 60_000;
export const SESSION_HEARTBEAT_MS = 20 * 60_000;

async function findAlias(db, table, idColumn, aliases) {
  if (!aliases.length) return null;
  const requested = aliases.map((_, index) => `(?,?,${index})`).join(',');
  const row = await db.prepare(`WITH requested(alias_type,alias_value,priority) AS (
      VALUES ${requested}
    )
    SELECT alias.${idColumn} AS id
    FROM requested
    JOIN ${table} AS alias
      ON alias.alias_type=requested.alias_type AND alias.alias_value=requested.alias_value
    ORDER BY requested.priority LIMIT 1`)
    .bind(...aliases.flatMap(alias => [alias.type, alias.value]))
    .first();
  return row?.id == null ? null : Number(row.id);
}

async function upsertAliases(db, table, idColumn, entityId, aliases, observedAt) {
  const statements = aliases.map(alias => db.prepare(
    `INSERT INTO ${table}(alias_type,alias_value,${idColumn},first_seen_at,last_seen_at)
      VALUES(?,?,?,?,?) ON CONFLICT(alias_type,alias_value) DO UPDATE SET
      last_seen_at=MAX(${table}.last_seen_at,excluded.last_seen_at)`,
  ).bind(alias.type, alias.value, entityId, observedAt, observedAt));
  if (typeof db.batch === 'function') await db.batch(statements);
  else for (const statement of statements) await statement.run();
}

async function findExistingHost(db, aliases) {
  const requested = aliases.map((_, index) => `(?,?,${index})`).join(',');
  return db.prepare(`WITH requested(alias_type,alias_value,priority) AS (
      VALUES ${requested}
    ), known AS MATERIALIZED (
      SELECT alias.host_id,alias.last_seen_at,requested.priority
      FROM requested
      JOIN sh_host_aliases AS alias
        ON alias.alias_type=requested.alias_type AND alias.alias_value=requested.alias_value
    )
    SELECT id,stationhead_account_id,current_handle,last_seen_at,
      (SELECT COUNT(*) FROM known) AS alias_count,
      (SELECT MIN(last_seen_at) FROM known) AS alias_last_seen_at
    FROM sh_hosts WHERE id=(
      SELECT host_id FROM known ORDER BY priority LIMIT 1
    ) LIMIT 1`)
    .bind(...aliases.flatMap(alias => [alias.type, alias.value]))
    .first();
}

export function hostCheckpointDue(existing, accountId, handle, observedAt) {
  if (!existing?.id) return false;
  if (existing.stationhead_account_id == null && accountId != null) return true;
  if (handle != null && String(existing.current_handle ?? '') !== String(handle)) return true;
  return Number(observedAt) - Number(existing.last_seen_at || 0) >= SESSION_HEARTBEAT_MS;
}

async function checkpointExistingHost(db, existing, accountId, handle, observedAt) {
  const hostId = Number(existing?.id);
  if (!Number.isFinite(hostId) || !hostCheckpointDue(existing, accountId, handle, observedAt)) {
    return hostId;
  }
  const row = await db.prepare(`UPDATE sh_hosts SET
      stationhead_account_id=COALESCE(stationhead_account_id,?),
      current_handle=COALESCE(?,current_handle),
      last_seen_at=MAX(last_seen_at,?)
    WHERE id=? AND (
      (stationhead_account_id IS NULL AND ? IS NOT NULL)
      OR (? IS NOT NULL AND current_handle IS NOT ?)
      OR ?-COALESCE(last_seen_at,0)>=?
    )
    RETURNING id`)
    .bind(
      accountId,
      handle,
      observedAt,
      hostId,
      accountId,
      handle,
      handle,
      observedAt,
      SESSION_HEARTBEAT_MS,
    )
    .first();
  return Number(row?.id ?? hostId);
}

async function upsertHostAliases(db, hostId, aliases, observedAt) {
  const values = aliases.map(() => '(?,?,?,?,?)').join(',');
  const binds = aliases.flatMap((alias) => [
    alias.type, alias.value, hostId, observedAt, observedAt,
  ]);
  await db.prepare(`INSERT INTO sh_host_aliases(
      alias_type,alias_value,host_id,first_seen_at,last_seen_at
    ) VALUES ${values}
    ON CONFLICT(alias_type,alias_value) DO UPDATE SET
      last_seen_at=MAX(sh_host_aliases.last_seen_at,excluded.last_seen_at)`)
    .bind(...binds)
    .run();
}

export async function resolveHost(db, source = {}, observedAt = Date.now()) {
  const accountId = integer(source.accountId ?? source.host_account_id);
  const handle = text(source.handle ?? source.host_handle);
  const legacyId = integer(source.legacyId ?? source.legacy_host_id);
  const aliases = uniqueAliases([
    accountId == null ? null : { type: 'stationhead_account_id', value: String(accountId) },
    legacyId == null ? null : { type: 'legacy_host_id', value: String(legacyId) },
    normalizedHandle(handle) ? { type: 'handle', value: normalizedHandle(handle) } : null,
  ]);
  if (!aliases.length) return null;

  const existing = await findExistingHost(db, aliases);
  let hostId = await checkpointExistingHost(db, existing, accountId, handle, observedAt);
  const canonicalKey = `${aliases[0].type}:${aliases[0].value}`;
  if (!Number.isFinite(hostId)) {
    await db.prepare(`INSERT OR IGNORE INTO sh_hosts(
      canonical_key,stationhead_account_id,current_handle,first_seen_at,last_seen_at
    ) VALUES(?,?,?,?,?)`).bind(canonicalKey, accountId, handle, observedAt, observedAt).run();
    const row = await db.prepare(`SELECT id,stationhead_account_id,current_handle,last_seen_at
      FROM sh_hosts WHERE canonical_key=? LIMIT 1`)
      .bind(canonicalKey).first();
    hostId = await checkpointExistingHost(db, row, accountId, handle, observedAt);
  }
  if (!Number.isFinite(hostId)) return null;

  // Reuse the aliases already read during identity resolution. The write
  // throttle prevents row updates, but submitting its upsert still costs reads.
  const aliasesFresh = Number(existing?.alias_count) === aliases.length
    && existing?.alias_last_seen_at != null
    && Number(observedAt) - Number(existing.alias_last_seen_at) < SESSION_HEARTBEAT_MS;
  if (!aliasesFresh || hostCheckpointDue(existing, accountId, handle, observedAt)) {
    await upsertHostAliases(db, hostId, aliases, observedAt);
  }
  return hostId;
}

export async function resolveTrack(db, source = {}, observedAt = Date.now()) {
  const isrc = normalizedIsrc(source.isrc);
  const spotifyId = text(source.spotifyId ?? source.spotify_id);
  const stationheadId = integer(source.stationheadId ?? source.stationhead_track_id);
  const legacyId = integer(source.legacyId ?? source.legacy_track_id);
  const title = text(source.title);
  const artist = text(source.artist ?? source.artist_name);
  const legacyName = normalizedLegacyTrack(title, artist);
  const aliases = uniqueAliases([
    isrc ? { type: 'isrc', value: isrc } : null,
    spotifyId ? { type: 'spotify_id', value: spotifyId } : null,
    stationheadId == null ? null : { type: 'stationhead_track_id', value: String(stationheadId) },
    legacyId == null ? null : { type: 'legacy_track_id', value: String(legacyId) },
    legacyName ? { type: 'legacy_name', value: legacyName } : null,
  ]);
  if (!aliases.length) return null;

  let trackId = await findAlias(db, 'sh_track_aliases', 'track_id', aliases);
  const canonicalKey = `${aliases[0].type}:${aliases[0].value}`;
  if (trackId == null) {
    await db.prepare(`INSERT OR IGNORE INTO sh_tracks(
      canonical_key,isrc,spotify_id,stationhead_track_id,title,artist,first_seen_at,last_seen_at
    ) VALUES(?,?,?,?,?,?,?,?)`).bind(
      canonicalKey, isrc, spotifyId, stationheadId, title, artist, observedAt, observedAt,
    ).run();
    const row = await db.prepare('SELECT id FROM sh_tracks WHERE canonical_key=?')
      .bind(canonicalKey).first();
    trackId = Number(row?.id);
  }
  if (!Number.isFinite(trackId)) return null;

  await db.prepare(`UPDATE sh_tracks SET
      isrc=COALESCE(isrc,?),spotify_id=COALESCE(spotify_id,?),
      stationhead_track_id=COALESCE(stationhead_track_id,?),
      title=COALESCE(title,?),artist=COALESCE(artist,?),
      last_seen_at=MAX(last_seen_at,?)
    WHERE id=?`).bind(
    isrc, spotifyId, stationheadId, title, artist, observedAt, trackId,
  ).run();
  await upsertAliases(db, 'sh_track_aliases', 'track_id', trackId, aliases, observedAt);
  return trackId;
}

async function activeSession(db, channelId) {
  return db.prepare(`SELECT * FROM sh_broadcast_sessions
    WHERE channel_id=? AND status='active' AND source='live_collector'
    ORDER BY last_observed_at DESC,id DESC LIMIT 1`).bind(channelId).first();
}

function sessionFieldCompatible(stored, incoming) {
  return incoming == null || stored == null || Number(stored) === Number(incoming);
}

export function compatibleLiveSession(active, input) {
  if (!active?.id) return false;
  const lastObservedAt = Number(active.last_observed_at || 0);
  if (Number(input.observedAt) - lastObservedAt > SESSION_GAP_MS) return false;
  return sessionFieldCompatible(active.station_id, input.stationId)
    && sessionFieldCompatible(active.host_id, input.hostId)
    && sessionFieldCompatible(active.broadcast_start_time, input.broadcastStart);
}

export function liveSessionCheckpointDue(active, input) {
  if (!active?.id) return false;
  if ((active.station_id == null && input.stationId != null)
      || (active.host_id == null && input.hostId != null)
      || (active.broadcast_start_time == null && input.broadcastStart != null)) {
    return true;
  }
  return Number(input.observedAt) - Number(active.last_observed_at || 0) >= SESSION_HEARTBEAT_MS;
}

async function checkpointLiveSession(db, active, input) {
  return db.prepare(`UPDATE sh_broadcast_sessions SET
      station_id=COALESCE(station_id,?),host_id=COALESCE(host_id,?),
      broadcast_start_time=COALESCE(broadcast_start_time,?),
      last_observed_at=MAX(last_observed_at,?)
    WHERE id=? AND status='active' AND source='live_collector'
    RETURNING id`).bind(
    input.stationId,
    input.hostId,
    input.broadcastStart,
    input.observedAt,
    active.id,
  ).first();
}

async function endSession(db, sessionId, observedAt) {
  if (sessionId == null) return;
  await db.prepare(`UPDATE sh_broadcast_sessions SET
      last_observed_at=MAX(last_observed_at,?),ended_at=COALESCE(ended_at,?),status='ended'
    WHERE id=?`).bind(observedAt, observedAt, sessionId).run();
}

export async function resolveLiveSession(db, input) {
  const channelId = integer(input.channelId);
  if (channelId == null) throw new Error('minute facts require channel_id');
  const observedAt = integer(input.observedAt) ?? Date.now();
  const broadcasting = bool(input.isBroadcasting);
  const stationId = integer(input.stationId);
  const hostId = integer(input.hostId);
  const broadcastStart = timestampMs(input.broadcastStartTime);
  const identity = {
    channelId,
    stationId,
    hostId,
    broadcastStart,
    observedAt,
  };

  const active = await activeSession(db, channelId);
  if (broadcasting !== 0 && compatibleLiveSession(active, identity)) {
    if (liveSessionCheckpointDue(active, identity)) {
      const checkpointed = await checkpointLiveSession(db, active, identity);
      if (checkpointed?.id != null) return Number(checkpointed.id);
    } else {
      return Number(active.id);
    }
  }

  if (broadcasting === 0) {
    await endSession(db, active?.id, observedAt);
    return null;
  }

  await endSession(db, active?.id, observedAt);
  const sessionKey = `live:${channelId}:${broadcastStart ?? observedAt}:${hostId ?? 0}:${stationId ?? 0}`;
  await db.prepare(`INSERT OR IGNORE INTO sh_broadcast_sessions(
      session_key,channel_id,station_id,host_id,broadcast_start_time,
      first_observed_at,last_observed_at,ended_at,status,source
    ) VALUES(?,?,?,?,?,?,?,NULL,'active','live_collector')`).bind(
    sessionKey, channelId, stationId, hostId, broadcastStart, observedAt, observedAt,
  ).run();
  const row = await db.prepare('SELECT id FROM sh_broadcast_sessions WHERE session_key=?')
    .bind(sessionKey).first();
  return row?.id == null ? null : Number(row.id);
}
