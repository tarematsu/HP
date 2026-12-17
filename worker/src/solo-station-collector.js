import { persistHostEvent } from '../../packages/sh-shared/host-ingest.mjs';
import {
  identity,
  normalizeProfile,
  normalizeQueue,
  queueHash,
} from './cloud-host-monitor-normalize.js';
import { finiteNumber as finite, timedFetch } from './shared-utils.js';
import { canonicalizeStationheadQueueTracks } from './stationhead-playback-identity.js';

// Shared factory for the two solo Stationhead stations (Sakurazaka /
// Nogizaka). SQL text, bindings, query count/order, error/log strings and
// return-field presence are pinned per station by
// tests/solo-station-collector.test.js; do not "normalize" them here.
const SH_ORIGIN = 'https://production1.stationhead.com';
const RAW_RETENTION_MS = 7 * 24 * 60 * 60_000;
const RAW_PRUNE_INTERVAL_MINUTES = 60;
const RAW_PRUNE_BATCH = 500;
const MAIN_COLUMNS = `observed_at,observed_minute,buddies_station_id,station_id,
  broadcast_id,broadcast_start_time,is_broadcasting,listener_count,guest_count,
  total_listens,status,chat_status,channel_id,channel_alias`;

function observedMinute(now) {
  return Math.floor(Number(now) / 60_000);
}

function activeMainRow(row) {
  const stationId = finite(row?.station_id);
  const buddiesStationId = finite(row?.buddies_station_id);
  return Boolean(
    Number(row?.is_broadcasting) === 1
    && finite(row?.broadcast_id) != null
    && stationId != null
    && (buddiesStationId == null || stationId !== buddiesStationId)
  );
}

function stationHeaders(cfg, session) {
  return {
    accept: 'application/json, text/plain, */*',
    'accept-language': 'ja,en-US;q=0.9,en;q=0.8',
    'app-platform': 'web',
    'app-version': cfg.appVersion,
    'content-type': 'application/json',
    origin: 'https://www.stationhead.com',
    referer: 'https://www.stationhead.com/',
    'sth-device-uid': session.device_uid,
    authorization: `Bearer ${session.auth_token}`,
  };
}
async function stationTextRequest(path, cfg, session, options = {}) {
  const response = await timedFetch(`${SH_ORIGIN}${path}`, {
    ...options,
    headers: { ...stationHeaders(cfg, session), ...(options.headers || {}) },
  }, cfg.requestTimeoutMs);
  const rawText = await response.text();
  if (!response.ok) {
    throw new Error(`Stationhead ${response.status}: ${path}${rawText ? ` | ${rawText.slice(0, 180)}` : ''}`);
  }
  return rawText;
}

export function createSoloStationProbe({
  label,
  mainTable,
  announcementsTable,
  probesTable,
  authStateDefault,
  sessionError,
  probeEvent,
  // The two stations' historical SQL differs only in whitespace; keep the
  // exact statement text each station has always sent to D1.
  indentedSql = false,
}) {
  const pad = indentedSql ? '      ' : '';
  const contextSql = `SELECT auth_token,device_uid\n${pad}FROM sh_worker_collector_state WHERE id=? LIMIT 1`;
  const buddiesSql = `SELECT station_id AS buddies_station_id\n${indentedSql ? '        ' : ''}FROM sh_queue_read_model_current ORDER BY observed_at DESC LIMIT 1`;
  const decodeSql = `UPDATE ${mainTable} SET
  station_id=CASE WHEN json_valid(raw_json) THEN CAST(COALESCE(
    json_extract(raw_json,'$.id'),json_extract(raw_json,'$.broadcast.station_id')) AS INTEGER) END,
  broadcast_id=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.broadcast.id') AS INTEGER) END,
  broadcast_start_time=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.broadcast.start_time') AS INTEGER) END,
  is_broadcasting=CASE WHEN json_valid(raw_json)
    THEN COALESCE(CAST(json_extract(raw_json,'$.is_broadcasting') AS INTEGER),0) ELSE 0 END,
  listener_count=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.listener_count') AS INTEGER) END,
  guest_count=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.guest_count') AS INTEGER) END,
  total_listens=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.total_listens') AS INTEGER) END,
  status=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.status') AS TEXT) END,
  chat_status=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.chat_status') AS TEXT) END,
  channel_id=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.channel.id') AS INTEGER) END,
  channel_alias=CASE WHEN json_valid(raw_json) THEN CAST(json_extract(raw_json,'$.channel.alias') AS TEXT) END
WHERE observed_minute=?`;
  const mainRowSql = `SELECT ${MAIN_COLUMNS}\n${pad}FROM ${mainTable} WHERE observed_minute=? LIMIT 1`;
  const mainValidRowSql = `SELECT ${MAIN_COLUMNS},json_valid(raw_json) AS raw_valid\n${pad}FROM ${mainTable} WHERE observed_minute=? LIMIT 1`;

  function authStateId(env) {
    return String(env?.SAKURAZAKA_AUTH_STATE_ID || authStateDefault).trim().toLowerCase()
      || authStateDefault;
  }

  async function loadSession(env) {
    return env.OTHER_DB.prepare(contextSql).bind(authStateId(env)).first();
  }

  async function loadContext(env) {
    const stationRead = env?.MINUTE_DB?.prepare
      ? env.MINUTE_DB.prepare(buddiesSql).first()
      : Promise.resolve(null);
    const [session, station] = await Promise.all([loadSession(env), stationRead]);
    return { ...session, buddies_station_id: station?.buddies_station_id ?? null };
  }

  async function dueAnnouncements(env, cfg, now) {
    const due = indentedSql
      ? "(status='scheduled' AND scheduled_at>=? AND scheduled_at<=?) OR status='active'"
      : "(status='scheduled' AND scheduled_at>=? AND scheduled_at<=?)\n      OR status='active'";
    const result = await env.OTHER_DB.prepare(`SELECT
      id,event_name,scheduled_at,status,inactive_streak,first_broadcast_at
    FROM ${announcementsTable}
    WHERE scheduled_at IS NOT NULL AND (
      ${due}
    )
    ORDER BY scheduled_at ASC LIMIT 5`)
      .bind(now - cfg.lateWindowMs, now + cfg.earlyWindowMs).all();
    return result.results || [];
  }

  async function collect(env, cfg, now, dependencies = {}) {
    const session = await (dependencies.loadContext || loadContext)(env);
    if (!session?.auth_token || !session?.device_uid) {
      throw new Error(sessionError);
    }
    const rawText = await (dependencies.stationTextRequest || stationTextRequest)(
      `/station/handle/${encodeURIComponent(cfg.handle)}/guest`,
      cfg,
      session,
      { method: 'POST', body: '{}' },
    );
    const minute = observedMinute(now);
    const insertPad = indentedSql ? '      ' : '    ';
    await env.OTHER_DB.prepare(`INSERT INTO ${mainTable}
      (observed_at,observed_minute,buddies_station_id,raw_json)
${insertPad}VALUES (?,?,?,?)
${insertPad}ON CONFLICT(observed_minute) DO UPDATE SET
${insertPad}  observed_at=excluded.observed_at,
${insertPad}  buddies_station_id=excluded.buddies_station_id,
${insertPad}  raw_json=excluded.raw_json`)
      .bind(now, minute, finite(session.buddies_station_id), rawText).run();
    return { skipped: false, observed_minute: minute };
  }

  async function decode(env, _cfg, now) {
    const minute = observedMinute(now);
    await env.OTHER_DB.prepare(decodeSql).bind(minute).run();
    const row = await env.OTHER_DB.prepare(mainValidRowSql).bind(minute).first();
    if (!row) throw new Error(`${label} main raw row is missing`);
    if (Number(row.raw_valid) !== 1) throw new Error(`${label} main raw response is not valid JSON`);
    return {
      skipped: false,
      observed_minute: minute,
      station_id: finite(row.station_id),
      active: activeMainRow(row),
    };
  }

  function probeStatement(env, announcement, main, active, now) {
    return env.OTHER_DB.prepare(`INSERT INTO ${probesTable}
      (announcement_id,observed_at,observed_minute,station_id,broadcast_id,broadcast_start_time,
       is_broadcasting,listener_count,guest_count,total_listens,status,chat_status,
       channel_id,channel_alias,queue_json,raw_json)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL)
    ON CONFLICT(announcement_id,observed_minute) DO UPDATE SET
      observed_at=excluded.observed_at,station_id=excluded.station_id,broadcast_id=excluded.broadcast_id,
      broadcast_start_time=excluded.broadcast_start_time,is_broadcasting=excluded.is_broadcasting,
      listener_count=excluded.listener_count,guest_count=excluded.guest_count,
      total_listens=excluded.total_listens,status=excluded.status,chat_status=excluded.chat_status,
      channel_id=excluded.channel_id,channel_alias=excluded.channel_alias,
      queue_json=NULL,raw_json=NULL`)
      .bind(
        announcement.id,
        now,
        observedMinute(now),
        finite(main.station_id),
        finite(main.broadcast_id),
        finite(main.broadcast_start_time),
        active ? 1 : 0,
        finite(main.listener_count),
        finite(main.guest_count),
        finite(main.total_listens),
        main.status || null,
        main.chat_status || null,
        finite(main.channel_id),
        main.channel_alias || null,
      );
  }

  async function finalize(env, cfg, now) {
    const minute = observedMinute(now);
    const main = await env.OTHER_DB.prepare(mainRowSql).bind(minute).first();
    if (!main) throw new Error(`${label} main row is missing before finalization`);
    const announcements = await dueAnnouncements(env, cfg, now);
    if (!announcements.length) return { skipped: true, reason: 'no-due-announcement' };

    const active = activeMainRow(main);
    const statements = announcements.map((announcement) => probeStatement(
      env,
      announcement,
      main,
      active,
      now,
    ));
    if (active) {
      for (const announcement of announcements) {
        statements.push(env.OTHER_DB.prepare(`UPDATE ${announcementsTable} SET
          status='active',matched_station_id=?,first_broadcast_at=COALESCE(first_broadcast_at,?),
          last_broadcast_at=?,inactive_streak=0,updated_at=? WHERE id=?`)
          .bind(
            finite(main.station_id),
            finite(main.broadcast_start_time) || now,
            now,
            now,
            announcement.id,
          ));
      }
    } else {
      for (const announcement of announcements) {
        if (announcement.status !== 'active') continue;
        const streak = Number(announcement.inactive_streak || 0) + 1;
        statements.push(env.OTHER_DB.prepare(`UPDATE ${announcementsTable} SET
          inactive_streak=?,status=CASE WHEN ?>=? THEN 'ended' ELSE status END,${indentedSql ? '\n          ' : ''}updated_at=? WHERE id=?`)
          .bind(streak, streak, cfg.endConfirmPolls, now, announcement.id));
      }
    }
    await env.OTHER_DB.batch(statements);
    console.log(JSON.stringify({
      event: probeEvent,
      observed_minute: minute,
      station_id: finite(main.station_id),
      active,
      announcements: announcements.length,
    }));
    return { skipped: false, active, announcements: announcements.length };
  }

  return { collect, decode, finalize, loadSession, loadContext, contextSql, buddiesSql, decodeSql };
}

export function createSoloRawMaterializer({
  label,
  sourceScope,
  defaultHandle,
  collectorId,
  mainTable,
  logEvent,
  sessionOpenError,
  pruneRawHistory = false,
  canonicalizeQueue = null,
  claimBiteCountChanges = false,
  trackMetadataTable = null,
}) {
  function positive(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
  }

  function handleFromEnv(env) {
    return String(env?.SOLO_BROADCAST_HANDLE || defaultHandle).trim().toLowerCase() || defaultHandle;
  }

  function parseRawJson(value, parseLabel, { allowArray = false } = {}) {
    let parsed;
    try {
      parsed = JSON.parse(String(value || ''));
    } catch (error) {
      throw new Error(`${parseLabel} raw JSON parse failed: ${String(error?.message || error)}`);
    }
    if (!parsed || typeof parsed !== 'object' || (!allowArray && Array.isArray(parsed))) {
      throw new Error(`${parseLabel} raw JSON root has an unsupported shape`);
    }
    return parsed;
  }

  async function pruneRawHistoryRows(env, minute, observedAt) {
    if (minute % RAW_PRUNE_INTERVAL_MINUTES !== 0) return 0;
    const cutoff = observedAt - RAW_RETENTION_MS;
    const result = await env.OTHER_DB.prepare(`DELETE FROM ${mainTable} WHERE id IN (
      SELECT id FROM ${mainTable}
      WHERE observed_at<?
      ORDER BY observed_at ASC
      LIMIT ?
    )`).bind(cutoff, RAW_PRUNE_BATCH).run();
    return Number(result?.meta?.changes || 0);
  }

  async function minuteRow(env, now) {
    const minute = observedMinute(now);
    const main = await env.OTHER_DB.prepare(`SELECT
      observed_at,observed_minute,buddies_station_id,station_id,broadcast_id,
      broadcast_start_time,is_broadcasting,listener_count,guest_count,total_listens,
      status,chat_status,channel_id,channel_alias,raw_json
    FROM ${mainTable} WHERE observed_minute=? LIMIT 1`).bind(minute).first();
    return { minute, main };
  }

  async function openSession(env, handle) {
    return env.OTHER_DB.prepare(`SELECT
      id,station_id,status,started_at,confirmed_at,last_observed_at
    FROM sh_host_broadcast_sessions
    WHERE source_scope=? AND handle=? AND status IN ('provisional','active')
    ORDER BY started_at DESC,id DESC LIMIT 1`)
      .bind(sourceScope, handle)
      .first();
  }

  function stationAccount(station) {
    const broadcasters = station?.broadcast?.broadcasters;
    const host = Array.isArray(broadcasters)
      ? broadcasters.find((item) => item?.is_host) || broadcasters[0]
      : null;
    return station?.owner || host?.account || station?.account || null;
  }

  function profileFromStation(station, handle) {
    const profile = normalizeProfile(stationAccount(station), handle);
    if (!profile) return null;
    if (profile.account_id == null && profile.followers == null && profile.total_streams == null) return null;
    return profile;
  }

  async function writeEvent(env, type, data, observedAt) {
    const result = await persistHostEvent({ OTHER_DB: env.OTHER_DB, DB: env.OTHER_DB }, {
      type,
      observed_at: observedAt,
      collector_id: collectorId,
      collector_kind: 'cloud',
      source_priority: 100,
      data,
    });
    if (!result?.ok) {
      throw new Error(`${type} materialization failed: ${String(result?.error || 'unknown error')}`);
    }
    return result;
  }

  async function openRawSession(env, handle, station, main, observedAt) {
    const stationIdentity = identity(station);
    const result = await writeEvent(env, 'solo_session_open', {
      source_scope: sourceScope,
      handle,
      account_id: stationIdentity.accountId,
      station_id: stationIdentity.stationId ?? finite(main.station_id),
      broadcast_id: stationIdentity.broadcastId ?? finite(main.broadcast_id),
      broadcast_stream_id: stationIdentity.broadcastStreamId,
      started_at: stationIdentity.broadcastStartTime || finite(main.broadcast_start_time) || observedAt,
      detection_reason: 'official_news_raw',
      buddies_station_id: finite(main.buddies_station_id),
      channel_id: stationIdentity.channelId ?? finite(main.channel_id),
      channel_alias: stationIdentity.channelAlias || main.channel_alias || null,
      total_listens_start: finite(main.total_listens ?? station?.total_listens),
    }, observedAt);
    if (!result.session_id) throw new Error(sessionOpenError);
    return {
      id: Number(result.session_id),
      station_id: stationIdentity.stationId ?? finite(main.station_id),
      status: 'provisional',
      started_at: stationIdentity.broadcastStartTime || finite(main.broadcast_start_time) || observedAt,
      confirmed_at: null,
      last_observed_at: observedAt,
    };
  }

  async function closeRawSession(env, session, station, main, observedAt, reason) {
    const profile = profileFromStation(station, handleFromEnv(env));
    const status = session?.status === 'provisional' ? 'cancelled' : 'ended';
    await writeEvent(env, 'solo_session_close', {
      session_id: Number(session.id),
      ended_at: observedAt,
      status,
      end_reason: reason,
      total_listens_end: finite(main?.total_listens ?? station?.total_listens),
      followers_end: profile?.followers ?? null,
      total_streams_end: profile?.total_streams ?? null,
    }, observedAt);
    return status;
  }

  async function inactiveConfirmed(env, minute, count) {
    const result = await env.OTHER_DB.prepare(`SELECT
      station_id,buddies_station_id,broadcast_id,is_broadcasting
    FROM ${mainTable}
    WHERE observed_minute<=?
    ORDER BY observed_minute DESC LIMIT ?`).bind(minute, count).all();
    const rows = result.results || [];
    if (rows.length < count) return false;
    return rows.every((row) => !activeMainRow(row));
  }

  async function saveProfile(env, sessionId, station, handle, observedAt) {
    const profile = profileFromStation(station, handle);
    if (!profile) return false;
    await writeEvent(env, 'host_profile_snapshot', {
      ...profile,
      session_id: sessionId,
      source_scope: sourceScope,
    }, observedAt);
    await env.OTHER_DB.prepare(`UPDATE sh_host_broadcast_sessions SET
      followers_end=COALESCE(?,followers_end),
      total_streams_end=COALESCE(?,total_streams_end)
    WHERE id=? AND (
      followers_end IS NOT COALESCE(?,followers_end)
      OR total_streams_end IS NOT COALESCE(?,total_streams_end)
    )`).bind(
      profile.followers, profile.total_streams, sessionId,
      profile.followers, profile.total_streams,
    ).run();
    return true;
  }

  async function saveStationMinute(env, sessionId, handle, station, main, queue, observedAt) {
    const stationIdentity = identity(station);
    await writeEvent(env, 'solo_station_snapshot', {
      session_id: sessionId,
      source_scope: sourceScope,
      handle,
      account_id: stationIdentity.accountId,
      station_id: stationIdentity.stationId ?? finite(main.station_id),
      broadcast_id: stationIdentity.broadcastId ?? finite(main.broadcast_id),
      broadcast_start_time: stationIdentity.broadcastStartTime ?? finite(main.broadcast_start_time),
      is_broadcasting: station?.is_broadcasting ?? Boolean(Number(main.is_broadcasting)),
      status: station?.status ?? main.status ?? null,
      chat_status: station?.chat_status ?? main.chat_status ?? null,
      listener_count: finite(station?.listener_count ?? main.listener_count),
      guest_count: finite(station?.guest_count ?? main.guest_count),
      total_listens: finite(station?.total_listens ?? main.total_listens),
      channel_id: stationIdentity.channelId ?? finite(main.channel_id),
      channel_alias: stationIdentity.channelAlias ?? main.channel_alias ?? null,
      current_track_id: queue?.current_track_id ?? null,
      current_spotify_id: queue?.current_spotify_id ?? null,
      queue_id: queue?.queue_id ?? null,
      queue_start_time: queue?.start_time ?? null,
    }, observedAt);
  }

  async function saveTrackMetadataMinute(env, sessionId, queue, observedAt) {
    if (!queue?.tracks?.length) return 0;
    const statements = queue.tracks.map((track) => env.OTHER_DB.prepare(`INSERT INTO ${trackMetadataTable} (
      session_id,observed_at,station_id,queue_id,queue_start_time,position,
      queue_track_id,stationhead_track_id,spotify_id,apple_music_id,deezer_id,isrc,
      duration_ms,preview_url,bite_count,title,artist,album_name,thumbnail_url
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(session_id,observed_at,position) DO UPDATE SET
      station_id=excluded.station_id,queue_id=excluded.queue_id,
      queue_start_time=excluded.queue_start_time,queue_track_id=excluded.queue_track_id,
      stationhead_track_id=excluded.stationhead_track_id,spotify_id=excluded.spotify_id,
      apple_music_id=excluded.apple_music_id,deezer_id=excluded.deezer_id,isrc=excluded.isrc,
      duration_ms=excluded.duration_ms,preview_url=excluded.preview_url,
      bite_count=excluded.bite_count,title=excluded.title,artist=excluded.artist,
      album_name=excluded.album_name,thumbnail_url=excluded.thumbnail_url`)
      .bind(
        sessionId,
        observedAt,
        queue.station_id,
        queue.queue_id,
        queue.start_time,
        track.position,
        track.queue_track_id,
        track.stationhead_track_id,
        track.spotify_id,
        track.apple_music_id,
        track.deezer_id,
        track.isrc,
        track.duration_ms,
        track.preview_url,
        track.bite_count,
        track.title,
        track.artist,
        track.album_name,
        track.thumbnail_url,
      ));
    try {
      await env.OTHER_DB.batch(statements);
      return statements.length;
    } catch (error) {
      if (/no such table/i.test(String(error?.message || ''))) {
        console.warn(JSON.stringify({
          event: `${label.toLowerCase()}_raw_track_metadata_schema_pending`,
          error: String(error?.message || error).slice(0, 300),
        }));
        return 0;
      }
      throw error;
    }
  }

  async function saveQueueMinute(env, sessionId, queue, observedAt) {
    if (!queue) return { saved: false, metadata: 0 };
    const hash = await queueHash(queue);
    const result = await writeEvent(env, 'solo_queue', {
      session_id: sessionId,
      queue_hash: hash,
      ...(claimBiteCountChanges ? { claim_bite_count_changes: true } : {}),
      ...queue,
    }, observedAt);
    // Track metadata has no reader; only persist it when the queue claim
    // was accepted (queue changed), not on every minute re-observation.
    const metadata = trackMetadataTable && result?.accepted !== false
      ? await saveTrackMetadataMinute(env, sessionId, queue, observedAt)
      : 0;
    return {
      saved: claimBiteCountChanges ? result?.accepted !== false : true,
      metadata,
    };
  }

  return async function materialize(env, now = Date.now()) {
    if (!env?.OTHER_DB?.prepare) return { skipped: true, reason: 'other-db-binding-missing' };
    const handle = handleFromEnv(env);
    const { minute, main } = await minuteRow(env, now);
    if (!main?.raw_json) return { skipped: true, reason: 'main-raw-missing', observed_minute: minute };

    const observedAt = finite(main.observed_at) || Number(now);
    const rawRowsPruned = pruneRawHistory
      ? await pruneRawHistoryRows(env, minute, observedAt)
      : 0;
    const prunedField = pruneRawHistory ? { raw_rows_pruned: rawRowsPruned } : {};
    const station = parseRawJson(main.raw_json, `${label} main`);
    const active = activeMainRow(main);
    let session = await openSession(env, handle);
    let opened = false;

    if (active && session && finite(session.station_id) !== finite(main.station_id)) {
      await closeRawSession(env, session, station, main, observedAt, 'station_changed');
      session = null;
    }

    if (active && !session) {
      session = await openRawSession(env, handle, station, main, observedAt);
      opened = true;
    }

    if (!session) {
      return {
        skipped: true,
        reason: 'station-inactive',
        observed_minute: minute,
        active: false,
        ...prunedField,
      };
    }

    let queue = normalizeQueue(station, observedAt);
    if (canonicalizeQueue && active && queue?.tracks?.length && env?.MINUTE_DB?.prepare) {
      const tracks = await canonicalizeStationheadQueueTracks(
        env.MINUTE_DB,
        queue.tracks,
        observedAt,
        { channelId: canonicalizeQueue },
      );
      if (tracks !== queue.tracks) queue = { ...queue, tracks };
    }
    await saveStationMinute(env, Number(session.id), handle, station, main, queue, observedAt);

    let queueSaved = false;
    let trackMetadataWritten = 0;
    let profileSaved = false;
    if (active) {
      const queueResult = await saveQueueMinute(env, Number(session.id), queue, observedAt);
      queueSaved = queueResult.saved;
      trackMetadataWritten = queueResult.metadata;
      profileSaved = await saveProfile(env, Number(session.id), station, handle, observedAt);

      if (!opened && session.status === 'provisional') {
        await writeEvent(env, 'solo_session_confirm', {
          session_id: Number(session.id),
          confirmed_at: observedAt,
        }, observedAt);
        session.status = 'active';
      }
    } else {
      const endPolls = positive(env.OFFICIAL_NEWS_END_CONFIRM_POLLS, 2);
      if (await inactiveConfirmed(env, minute, endPolls)) {
        session.status = await closeRawSession(env, session, station, main, observedAt, 'not_broadcasting');
      }
    }

    console.log(JSON.stringify({
      event: logEvent,
      observed_minute: minute,
      session_id: Number(session.id),
      station_id: finite(main.station_id),
      active,
      session_status: session.status,
      queue_saved: queueSaved,
      track_metadata_written: trackMetadataWritten,
      ...prunedField,
      profile_saved: profileSaved,
    }));

    return {
      skipped: false,
      observed_minute: minute,
      session_id: Number(session.id),
      station_id: finite(main.station_id),
      active,
      session_status: session.status,
      queue_saved: queueSaved,
      track_metadata_written: trackMetadataWritten,
      ...prunedField,
      profile_saved: profileSaved,
    };
  };
}
