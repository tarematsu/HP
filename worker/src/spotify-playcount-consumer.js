import {
  adjustSpotifyCandidateRows,
  spotifyDailyAdjustedStatement,
  spotifyDailyAliasCleanupStatement,
  spotifyDailyFinalizeR2Statement,
  spotifyDailyFinalizeStatement,
} from './spotify-playcount-daily-write.js';
import {
  cleanupSpotifyR2RunCandidates,
  loadSpotifyR2RunCandidates,
  saveSpotifyR2AlbumCandidates,
  spotifyR2CandidatesEnabled,
} from './spotify-r2-candidates.js';
import {
  activeRunMatches,
  batchStatements,
  enabled,
  integer,
  logEvent,
  previousDateKey,
  readRun,
  resultsOf,
  safeText,
  SPOTIFY_TARGET_ARTISTS,
  truncateError,
} from './spotify-playcount-common.js';
import {
  fetchAlbumPlaycountPayload,
  fetchAnonymousSession,
  normalizeAlbumTracks,
} from './spotify-playcount-source.js';
import {
  bootstrapSpotifyTrackAliases,
  resolveCanonicalSpotifyTracks,
} from './spotify-track-identity.js';
import {
  computeSpotifyArtistDailyRows,
  spotifyArtistDailyComputedStatements,
  spotifyArtistDailyRanking,
  spotifyArtistDailyRefreshStatements,
  spotifyCanonicalReleasePendingTracks,
} from './spotify-playcount-summary.js';

// Batch the album's candidate observations so that the active-run guard is
// checked once per chunk, rather than once for every track. Each INSERT is
// atomic: stale/completed run tokens cannot write even during replacement.
export const SPOTIFY_CANDIDATE_CHUNK_SIZE = 40;

export function spotifyCandidateBatchStatement(db, message, tracks, collectedAt) {
  if (!Array.isArray(tracks) || tracks.length < 1 || tracks.length > SPOTIFY_CANDIDATE_CHUNK_SIZE) {
    throw new RangeError('Spotify candidate batch must contain 1-40 tracks');
  }
  const values = JSON.stringify(tracks.map((track) => [track.track_id, track.playcount]));
  return db.prepare(`INSERT INTO sh_spotify_playcount_candidates (
      snapshot_date,run_token,track_id,album_id,playcount,collected_at
    ) SELECT ?,?,json_extract(item.value,'$[0]'),?,json_extract(item.value,'$[1]'),?
    FROM json_each(?) AS item
    WHERE EXISTS (
      SELECT 1 FROM sh_spotify_collection_runs
      WHERE snapshot_date=? AND run_token=? AND status IN ('catalog','queued')
    )
    ORDER BY CAST(item.key AS INTEGER)
    ON CONFLICT(snapshot_date,track_id) DO UPDATE SET
      run_token=excluded.run_token,
      album_id=CASE
        WHEN sh_spotify_playcount_candidates.run_token=excluded.run_token
          AND sh_spotify_playcount_candidates.playcount>excluded.playcount
        THEN sh_spotify_playcount_candidates.album_id ELSE excluded.album_id END,
      playcount=CASE
        WHEN sh_spotify_playcount_candidates.run_token=excluded.run_token
        THEN MAX(sh_spotify_playcount_candidates.playcount,excluded.playcount)
        ELSE excluded.playcount END,
      collected_at=CASE
        WHEN sh_spotify_playcount_candidates.run_token=excluded.run_token
          AND sh_spotify_playcount_candidates.playcount>excluded.playcount
        THEN sh_spotify_playcount_candidates.collected_at
        WHEN sh_spotify_playcount_candidates.run_token=excluded.run_token
          AND sh_spotify_playcount_candidates.playcount=excluded.playcount
        THEN MAX(sh_spotify_playcount_candidates.collected_at,excluded.collected_at)
        ELSE excluded.collected_at END
    WHERE (sh_spotify_playcount_candidates.run_token IS NOT excluded.run_token
      OR excluded.playcount>sh_spotify_playcount_candidates.playcount
      OR (excluded.playcount=sh_spotify_playcount_candidates.playcount AND (
        sh_spotify_playcount_candidates.album_id IS NOT excluded.album_id
        OR excluded.collected_at>sh_spotify_playcount_candidates.collected_at
      )))`)
    .bind(message.snapshot_date, message.run_token, message.album_id,
      collectedAt, values, message.snapshot_date, message.run_token);
}

// Each album can contain many references to the same canonical track/artist.
// Deduplicate the pairs and issue one D1 INSERT per chunk instead of
// preparing an individual INSERT OR IGNORE for every track credit.
export function spotifyTargetBatchStatement(db, tracks) {
  const pairs = [];
  const seen = new Set();
  for (const track of tracks || []) {
    const trackId = String(track?.track_id || '').trim();
    if (!trackId) continue;
    for (const rawKey of track?.target_keys || []) {
      const artistKey = String(rawKey || '').trim();
      if (!artistKey) continue;
      const key = JSON.stringify([trackId, artistKey]);
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push([trackId, artistKey]);
    }
  }
  if (!pairs.length) return null;
  return db.prepare(`INSERT OR IGNORE INTO sh_spotify_track_targets (
      track_id,artist_key
    ) SELECT
      json_extract(item.value,'$[0]'),
      json_extract(item.value,'$[1]')
    FROM json_each(?) AS item`)
    .bind(JSON.stringify(pairs));
}

async function persistCandidateTracks(env, message, tracks, collectedAt) {
  const db = env.OTHER_DB;
  const r2Mode = spotifyR2CandidatesEnabled(env);
  const resolvedTracks = await resolveCanonicalSpotifyTracks(db, tracks, collectedAt);
  const writes = [];
  for (let index = 0; index < resolvedTracks.length; index += SPOTIFY_CANDIDATE_CHUNK_SIZE) {
    const group = resolvedTracks.slice(index, index + SPOTIFY_CANDIDATE_CHUNK_SIZE);
    // Persist new track metadata before references to these tracks.
    for (const track of group) {
      if (!track.identity_cached) {
        writes.push(
          db.prepare(`INSERT OR IGNORE INTO sh_spotify_tracks (
              track_id,album_id,name,disc_number,track_number,duration_ms,artists_json,updated_at
            ) VALUES (?,?,?,?,?,?,?,?)`)
            .bind(track.track_id, message.album_id, track.name, track.disc_number,
              track.track_number, track.duration_ms, track.artists_json, collectedAt),
        );
      }
    }
    if (!r2Mode) writes.push(spotifyCandidateBatchStatement(db, message, group, collectedAt));
    const targetInsert = spotifyTargetBatchStatement(db, group);
    if (targetInsert) writes.push(targetInsert);
  }
  await batchStatements(db, writes);
  // A receipt is durable before the album completion counter is advanced.
  // Concurrent retries never overwrite another receipt (unlike mutable R2 keys).
  if (r2Mode) await saveSpotifyR2AlbumCandidates(env, message, resolvedTracks, collectedAt);
}

function rawArtistIds(rawArtists) {
  const ids = [];
  for (const entry of rawArtists || []) {
    const artist = entry?.artist || entry;
    const directId = safeText(artist?.id);
    const uri = safeText(artist?.uri);
    const artistId = directId || (uri.startsWith('spotify:artist:') ? uri.slice('spotify:artist:'.length) : '');
    if (artistId) ids.push(artistId);
  }
  return ids;
}

export function rawTargetTrackCoverage(payload, targets) {
  const targetIds = new Set(
    (targets || []).map((target) => safeText(target?.spotify_artist_id)).filter(Boolean),
  );
  const album = payload?.data?.albumUnion || payload?.data?.album || payload;
  const rawItems = Array.isArray(album?.tracks?.items) ? album.tracks.items : [];
  const albumArtistIds = rawArtistIds(album?.artists?.items || album?.artists);
  let complete = rawItems.length > 0;
  let hasTargetCredit = false;
  let targetTracks = 0;
  let invalidTargetTracks = 0;

  for (const item of rawItems) {
    const rawTrack = item?.track || item;
    let artistIds = rawArtistIds(rawTrack?.artists?.items || rawTrack?.artists);
    if (!artistIds.length) artistIds = albumArtistIds;
    if (!artistIds.length) {
      complete = false;
      continue;
    }
    if (!artistIds.some((artistId) => targetIds.has(artistId))) continue;

    hasTargetCredit = true;
    targetTracks += 1;
    const directId = safeText(rawTrack?.id);
    const uri = safeText(rawTrack?.uri);
    const trackId = directId || (uri.startsWith('spotify:track:') ? uri.slice('spotify:track:'.length) : '');
    const playcount = integer(rawTrack?.playcount);
    if (!trackId || playcount == null || playcount < 0) invalidTargetTracks += 1;
  }

  return { complete, hasTargetCredit, targetTracks, invalidTargetTracks };
}

async function collectAlbum(env, message, session, dependencies) {
  const payload = await fetchAlbumPlaycountPayload(
    message.album_id, env, session, dependencies.fetch || fetch,
  );
  if (!(await activeRunMatches(env.OTHER_DB, message))) {
    return { trackCount: 0, stale: true, unrelated: false };
  }
  const tracks = normalizeAlbumTracks(payload, message.targets);
  const coverage = rawTargetTrackCoverage(payload, message.targets);
  if (coverage.invalidTargetTracks > 0 || coverage.targetTracks > tracks.length) {
    throw new Error(
      `Spotify album ${message.album_id} returned ${coverage.invalidTargetTracks || coverage.targetTracks - tracks.length} target tracks without usable playcounts`,
    );
  }
  if (!tracks.length) {
    if (coverage.complete && !coverage.hasTargetCredit) {
      return { trackCount: 0, stale: false, unrelated: true };
    }
    throw new Error(`Spotify album ${message.album_id} returned no target playcount tracks`);
  }
  await persistCandidateTracks(env, message, tracks, Date.now());
  return { trackCount: tracks.length, stale: false, unrelated: false };
}

async function deactivateUnrelatedRelease(db, message) {
  const targetKeys = (message.targets || [])
    .map((target) => safeText(target?.artist_key))
    .filter(Boolean);
  if (!targetKeys.length) return;
  const placeholders = targetKeys.map(() => '?').join(',');
  await db.prepare(`UPDATE sh_spotify_release_targets
    SET is_active=0
    WHERE album_id=? AND artist_key IN (${placeholders})
      AND EXISTS (
        SELECT 1 FROM sh_spotify_collection_runs
        WHERE snapshot_date=? AND run_token=? AND status IN ('catalog','queued')
      )`)
    .bind(
      message.album_id, ...targetKeys,
      message.snapshot_date, message.run_token,
    )
    .run();
}

// Historical export name retained for compatibility. A published adjustment can move up or down.
export function hasPlaycountAdvance(previousRows, candidateRows) {
  const previous = new Map((previousRows || []).map((row) => [String(row.track_id), integer(row.playcount)]));
  if (!previous.size) return true;
  for (const row of candidateRows || []) {
    const oldValue = previous.get(String(row.track_id));
    const newValue = integer(row.playcount);
    if (oldValue != null && newValue != null && newValue !== oldValue) return true;
  }
  return false;
}

export function countPlaycountRegressions(previousRows, candidateRows) {
  const candidates = new Map((candidateRows || []).map((row) => [String(row.track_id), integer(row.playcount)]));
  let regressions = 0;
  for (const row of previousRows || []) {
    const oldValue = integer(row.playcount);
    const newValue = candidates.get(String(row.track_id));
    if (oldValue != null && newValue != null && newValue < oldValue) regressions += 1;
  }
  return regressions;
}

async function failRun(db, message, error) {
  await db.prepare(`UPDATE sh_spotify_collection_runs
    SET status='error',errors=errors+1,updated_at=?,last_error=?
    WHERE snapshot_date=? AND run_token=?`)
    .bind(Date.now(), truncateError(error), message.snapshot_date, message.run_token).run();
}

// Start from the configured artists, resolve their reverse aliases, then seek
// exact (date, source ID) rows. A date-only scan still visits unrelated artists.
export function spotifyPreviousTargetPlaycountsStatement(db, previousDate, targetKeys) {
  const keys = [...new Set((targetKeys || []).map(String).filter(Boolean))];
  if (!keys.length) throw new Error('Spotify previous-day target keys are required');
  const placeholders = keys.map(() => '?').join(',');
  return db.prepare(`WITH targets AS MATERIALIZED (
      SELECT DISTINCT track_id FROM sh_spotify_track_targets
      WHERE artist_key IN (${placeholders})
    ), sources AS MATERIALIZED (
      SELECT target.track_id,alias.source_track_id
      FROM targets AS target
      CROSS JOIN sh_spotify_track_aliases AS alias
      WHERE alias.canonical_track_id=target.track_id
      UNION ALL
      SELECT target.track_id,target.track_id AS source_track_id
      FROM targets AS target
      WHERE NOT EXISTS (
        SELECT 1 FROM sh_spotify_track_aliases AS direct
        WHERE direct.source_track_id=target.track_id
      )
    )
    SELECT source.track_id,MAX(daily.playcount) AS playcount
    FROM sources AS source
    CROSS JOIN sh_spotify_playcount_daily AS daily
    WHERE daily.snapshot_date=? AND daily.track_id=source.source_track_id
    GROUP BY source.track_id
    ORDER BY source.track_id`)
    .bind(...keys, previousDate);
}

// Build the finalize writes from data already in memory: candidates plus
// the previous-day validation map. Only narrow metadata is fetched (track
// artists, album release dates for the candidates whose delta branch reads
// them, canonical release dates for the tracks that can enter the
// current-year top 10). Returns null when the in-memory set might not be
// the complete daily set, so the caller keeps the exact SQL
// finalize/summary path: a candidate without a track-target row (previous
// map may not cover it), a candidate the alias cleanup would delete, or
// pre-existing daily rows outside the candidate set that the artist
// summary would include. options.dailySetKnownEmpty skips only that last
// re-read; the caller may set it solely when no earlier finalize can have
// written this date's daily rows (see finalizeAttempt).
// options.confirmCompare instead reads the existing daily/artist rows
// (the same scan the extras count would pay) and reports `unchanged`
// when the adjusted/computed rows already match them exactly, ignoring
// collected_at/actual_collected_at/updated_at. The caller may then skip
// the daily upsert, alias cleanup and artist upsert entirely; extras
// outside the candidate set still return null for the exact SQL path.
export async function loadComputedFinalize(db, message, candidates, previous, options = {}) {
  const candidateIds = candidates.map((row) => String(row.track_id));
  if (new Set(candidateIds).size !== candidateIds.length) return null;
  const artistRows = resultsOf(await db.prepare(`WITH cand AS (
      SELECT value AS track_id FROM json_each(?)
    )
    SELECT cand.track_id,target.artist_key,
      EXISTS (
        SELECT 1 FROM sh_spotify_track_aliases alias
        WHERE alias.source_track_id=cand.track_id
          AND alias.source_track_id<>alias.canonical_track_id
      ) AS alias_source
    FROM cand
    LEFT JOIN sh_spotify_track_targets target ON target.track_id=cand.track_id`)
    .bind(JSON.stringify(candidateIds)).all());
  const artistKeysByTrack = new Map();
  for (const row of artistRows) {
    if (!row.artist_key || Number(row.alias_source || 0)) return null;
    const trackId = String(row.track_id);
    if (!artistKeysByTrack.has(trackId)) artistKeysByTrack.set(trackId, []);
    artistKeysByTrack.get(trackId).push(String(row.artist_key));
  }
  if (artistKeysByTrack.size !== candidates.length) return null;

  let existingDaily = null;
  let existingArtistDaily = null;
  if (options.confirmCompare) {
    existingDaily = resultsOf(await db.prepare(`SELECT track_id,playcount,delta,
        is_carried_forward
      FROM sh_spotify_playcount_daily WHERE snapshot_date=?`)
      .bind(message.snapshot_date).all());
    const candidateIdSet = new Set(candidateIds);
    if (existingDaily.some((row) => !candidateIdSet.has(String(row.track_id)))) return null;
    existingArtistDaily = resultsOf(await db.prepare(`SELECT artist_key,total_delta,
        track_count,top10_delta,top10_year_delta,actual_track_count
      FROM sh_spotify_artist_daily WHERE snapshot_date=?`)
      .bind(message.snapshot_date).all());
  } else if (!options.dailySetKnownEmpty) {
    const extras = await db.prepare(`SELECT COUNT(*) AS extra_count
      FROM sh_spotify_playcount_daily
      WHERE snapshot_date=?
        AND track_id NOT IN (SELECT value FROM json_each(?))`)
      .bind(message.snapshot_date, JSON.stringify(candidateIds)).first();
    if (Number(extras?.extra_count || 0) > 0) return null;
  }

  // adjustSpotifyCandidateRows reads the album release year only when the
  // previous playcount is missing/zero or the count regressed (and the row
  // is not carried forward). Joining releases for every candidate repeats
  // one seek per track for a value those branches never use, so fetch the
  // distinct albums of just the candidates that need it, from the album
  // IDs already held in memory.
  const previousByTrack = new Map(
    (previous || []).map((row) => [String(row.track_id), Number(row.playcount)]),
  );
  const releaseAlbumIds = [...new Set(candidates.filter((row) => {
    if (row.album_id == null) return false;
    const playcount = Number(row.playcount);
    const previousPlaycount = previousByTrack.has(String(row.track_id))
      ? previousByTrack.get(String(row.track_id)) : null;
    const carried = playcount === 0 && previousPlaycount != null && previousPlaycount > 0;
    return !carried && (previousPlaycount == null
      || (previousPlaycount === 0 && playcount > 0)
      || playcount < previousPlaycount);
  }).map((row) => String(row.album_id)))];
  const releaseDateByAlbum = new Map();
  if (releaseAlbumIds.length) {
    const releaseRows = resultsOf(await db.prepare(`SELECT album_id,release_date
      FROM sh_spotify_releases
      WHERE album_id IN (SELECT value FROM json_each(?))`)
      .bind(JSON.stringify(releaseAlbumIds)).all());
    for (const row of releaseRows) {
      releaseDateByAlbum.set(String(row.album_id), row.release_date ?? null);
    }
  }

  const adjusted = adjustSpotifyCandidateRows(
    candidates, previous, releaseDateByAlbum, message.snapshot_date,
  );
  const ranked = spotifyArtistDailyRanking(adjusted, artistKeysByTrack);
  const canonicalReleaseDateByTrack = new Map();
  const fetchedTrackIds = new Set();
  for (;;) {
    const pending = spotifyCanonicalReleasePendingTracks(
      ranked, canonicalReleaseDateByTrack, fetchedTrackIds, message.snapshot_date,
    );
    if (!pending.length) break;
    const releaseRows = resultsOf(await db.prepare(`WITH cand AS (
        SELECT value AS track_id FROM json_each(?)
      ), rel AS (
        SELECT cand.track_id,release.release_date FROM cand
        INNER JOIN sh_spotify_tracks track ON track.track_id=cand.track_id
        INNER JOIN sh_spotify_releases release ON release.album_id=track.album_id
        WHERE trim(release.release_date)<>''
        UNION ALL
        SELECT cand.track_id,release.release_date FROM cand
        INNER JOIN sh_spotify_track_aliases alias ON alias.canonical_track_id=cand.track_id
        INNER JOIN sh_spotify_tracks source_track ON source_track.track_id=alias.source_track_id
        INNER JOIN sh_spotify_releases release ON release.album_id=source_track.album_id
        WHERE trim(release.release_date)<>''
      )
      SELECT track_id,MIN(release_date) AS release_date FROM rel GROUP BY track_id`)
      .bind(JSON.stringify(pending)).all());
    for (const trackId of pending) fetchedTrackIds.add(trackId);
    for (const row of releaseRows) {
      canonicalReleaseDateByTrack.set(String(row.track_id), row.release_date ?? null);
    }
  }
  const computed = computeSpotifyArtistDailyRows(
    adjusted, artistKeysByTrack, canonicalReleaseDateByTrack, message.snapshot_date,
  );
  if (!computed.length) return null;
  let unchanged = false;
  if (existingDaily) {
    const nullableNumber = (value) => (value == null ? null : Number(value));
    const dailyByTrack = new Map(existingDaily.map((row) => [String(row.track_id), row]));
    const artistByKey = new Map(
      existingArtistDaily.map((row) => [String(row.artist_key), row]),
    );
    unchanged = dailyByTrack.size === adjusted.length
      && artistByKey.size === computed.length
      && adjusted.every((row) => {
        const existing = dailyByTrack.get(row.track_id);
        return existing
          && Number(existing.playcount) === row.playcount
          && nullableNumber(existing.delta) === row.delta
          && Number(existing.is_carried_forward || 0) === row.is_carried_forward;
      })
      && computed.every((row) => {
        const existing = artistByKey.get(row.artist_key);
        return existing
          && nullableNumber(existing.total_delta) === row.total_delta
          && Number(existing.track_count) === row.track_count
          && nullableNumber(existing.top10_delta) === row.top10_delta
          && nullableNumber(existing.top10_year_delta) === row.top10_year_delta
          && nullableNumber(existing.actual_track_count) === row.actual_track_count;
      });
  }
  return { adjusted, computed, unchanged };
}

async function finalizeAttempt(env, message) {
  const db = env.OTHER_DB;
  const r2Mode = spotifyR2CandidatesEnabled(env);
  const run = await readRun(db, message.snapshot_date);
  if (!run || run.run_token !== message.run_token || run.status === 'complete') return { staleMessage: true };
  if (run.status === 'finalizing') return { finalizing: true };
  if (!['catalog', 'queued'].includes(String(run.status))) return { staleMessage: true };
  if (Number(run.albums_completed || 0) < Number(run.albums_queued || 0)) return { pending: true };

  // Claim finalization before reading the candidate/previous-day sets. Multiple
  // queue consumers can observe albums_completed>=albums_queued concurrently;
  // only the winner should pay for the heavy validation reads.
  const claimTime = Date.now();
  const claim = await db.prepare(`UPDATE sh_spotify_collection_runs
    SET status='finalizing',updated_at=?
    WHERE snapshot_date=? AND run_token=? AND status IN ('catalog','queued')
      AND albums_completed>=albums_queued`)
    .bind(claimTime, message.snapshot_date, message.run_token).run();
  if (Number(claim?.meta?.changes || 0) !== 1) return { finalizing: true };

  let candidates;
  try {
    if (r2Mode) {
      const albumResult = await db.prepare(`SELECT album_id,track_count
        FROM sh_spotify_collection_album_runs
        WHERE snapshot_date=? AND run_token=? AND status='complete'
        ORDER BY album_id`).bind(message.snapshot_date, message.run_token).all();
      candidates = await loadSpotifyR2RunCandidates(env, message, resultsOf(albumResult));
    } else {
      const candidateResult = await db.prepare(`SELECT track_id,album_id,playcount,collected_at
        FROM sh_spotify_playcount_candidates WHERE snapshot_date=? AND run_token=? ORDER BY track_id`)
        .bind(message.snapshot_date, message.run_token).all();
      candidates = resultsOf(candidateResult);
    }
  } catch (error) {
    await failRun(db, message, error);
    return { error: true, reason: 'candidate-store-unavailable' };
  }
  if (!candidates.length) {
    await failRun(db, message, new Error('Spotify attempt collected no tracks'));
    return { error: true };
  }

  const cleanupCandidates = async () => {
    if (!r2Mode) return;
    await cleanupSpotifyR2RunCandidates(env, message).catch(error => {
      logEvent('spotify_candidate_r2_cleanup_failed', {
        snapshot_date: message.snapshot_date, error: truncateError(error, 200),
      });
    });
  };
  const previousDate = previousDateKey(message.snapshot_date);
  const targetKeys = SPOTIFY_TARGET_ARTISTS.map((artist) => artist.artist_key);
  const previous = resultsOf(await spotifyPreviousTargetPlaycountsStatement(
    db, previousDate, targetKeys,
  ).all());
  if (previous.length) {
    const candidateIds = new Set(candidates.map((row) => String(row.track_id)));
    const missing = previous.filter((row) => !candidateIds.has(String(row.track_id)));
    if (missing.length) {
      const now = Date.now();
      const detail = `candidate snapshot is missing ${missing.length} tracks from ${previousDate}`;
      await db.prepare(`UPDATE sh_spotify_collection_runs
        SET status='incomplete',updated_at=?,completed_at=?,last_error=?
        WHERE snapshot_date=? AND run_token=?`)
        .bind(now, now, detail, message.snapshot_date, message.run_token).run();
      await cleanupCandidates();
      return { incomplete: true, missing: missing.length };
    }
    const regressions = countPlaycountRegressions(previous, candidates);
    if (regressions) {
      logEvent('spotify_playcount_adjustment', {
        snapshot_date: message.snapshot_date,
        previous_date: previousDate,
        decreased_tracks: regressions,
      });
    }
    if (!hasPlaycountAdvance(previous, candidates)) {
      const now = Date.now();
      await db.prepare(`UPDATE sh_spotify_collection_runs
        SET status='stale',updated_at=?,completed_at=?,
            last_error='Spotify playcounts have not changed from the previous day'
        WHERE snapshot_date=? AND run_token=?`)
        .bind(now, now, message.snapshot_date, message.run_token).run();
      await cleanupCandidates();
      return { stale: true };
    }
  }

  const now = Date.now();
  // A non-confirmation run is only ever scheduled when this date has no
  // completed finalize yet (a completed date is re-run solely as a
  // ':confirm' pass, manual refresh, or target backfill, all of which
  // carry the suffix; error/incomplete/stale attempts write no daily
  // rows). Its daily set is therefore still empty, so the extras re-read
  // cannot find anything. Confirmation runs keep the exact check, since
  // the first pass's daily rows may sit outside the new candidate set.
  const confirmationPass = String(message.run_token || '').endsWith(':confirm');
  const computedFinalize = await loadComputedFinalize(db, message, candidates, previous, {
    dailySetKnownEmpty: !confirmationPass,
    confirmCompare: confirmationPass,
  })
    .catch((error) => {
      logEvent('spotify_finalize_computed_fallback', {
        snapshot_date: message.snapshot_date, error: truncateError(error, 200),
      });
      return null;
    });
  // An unchanged confirmation pass skips the daily/artist writes (exact
  // compare in loadComputedFinalize proved the stored rows already
  // match). The alias cleanup is a provable no-op on the whole computed
  // path, changed or not: loadComputedFinalize returns null if any
  // candidate is a noncanonical alias source, and the daily set it
  // validated is either known empty (first pass) or a subset of the
  // candidates (confirmation extras check), so after the adjusted
  // upsert every daily row is a non-alias candidate and the DELETE
  // would scan the day's rows only to delete none. Only the SQL
  // fallback path, which can insert alias-source rows, still runs it.
  // The run complete update below must still run: its revision change is
  // what triggers monthly listeners and the read-model publish.
  const unchangedConfirm = computedFinalize?.unchanged === true;
  await db.batch([
    ...(unchangedConfirm ? [] : computedFinalize
      ? [spotifyDailyAdjustedStatement(db, message.snapshot_date, computedFinalize.adjusted)]
      : [r2Mode
        ? spotifyDailyFinalizeR2Statement(db, message, previousDate, candidates)
        : spotifyDailyFinalizeStatement(db, message, previousDate)]),
    ...(computedFinalize ? [] : [spotifyDailyAliasCleanupStatement(db, message.snapshot_date)]),
    ...(unchangedConfirm ? [] : computedFinalize
      ? spotifyArtistDailyComputedStatements(db, message.snapshot_date, computedFinalize.computed, now)
      : spotifyArtistDailyRefreshStatements(db, message.snapshot_date, now)),
    // The canonical daily table is the sole latest-value source. The former
    // sh_spotify_playcount_current copy had no production readers and doubled
    // the per-track writes at every completed snapshot.
    db.prepare(`UPDATE sh_spotify_collection_runs
      SET status='complete',tracks_collected=?,errors=0,completed_at=?,updated_at=?,last_error=NULL
      WHERE snapshot_date=? AND run_token=? AND status='finalizing'`)
      .bind(candidates.length, now, now, message.snapshot_date, message.run_token),
    ...(r2Mode ? [] : [db.prepare(`DELETE FROM sh_spotify_playcount_candidates
      WHERE snapshot_date=? AND run_token=?`)
      .bind(message.snapshot_date, message.run_token)]),
    db.prepare(`DELETE FROM sh_spotify_collection_album_runs
      WHERE snapshot_date=? AND run_token=?`)
      .bind(message.snapshot_date, message.run_token),
  ]);
  // The canonical D1 commit is complete; R2 cleanup is best effort. If
  // deletion fails, the run-token prefix isolates leftovers from future days.
  await cleanupCandidates();
  logEvent('spotify_playcount_complete', { snapshot_date: message.snapshot_date, tracks: candidates.length });
  return { complete: true, tracks: candidates.length };
}

// Coalesce one queue envelope's album outcomes into a single run-row
// update plus one batched album-receipt upsert. Outcomes are folded per
// album in delivery order first, so the final counters, receipts, attempt
// counts and last_error are exactly what per-album writes would leave;
// only the intermediate run-row rewrites (one per album) disappear. The
// album receipts stay per album: finalization uses them as the R2
// completion receipt and duplicate deliveries dedupe against them.
// Entries must share one snapshot_date/run_token.
export async function updateAlbumProgressBatch(db, entries, now = Date.now()) {
  if (!entries?.length) return;
  const { snapshot_date: snapshotDate, run_token: runToken } = entries[0].message;
  const folded = new Map();
  let lastErrorDetail = null;
  let hasErrorOutcome = false;
  for (const { message, outcome } of entries) {
    if (message.snapshot_date !== snapshotDate || message.run_token !== runToken) {
      throw new Error('Spotify album progress batch must share one run');
    }
    let album = folded.get(message.album_id);
    if (!album) {
      album = { album_id: message.album_id, attempts: 0, hasComplete: false, trackCount: 0, errorDetail: null };
      folded.set(message.album_id, album);
    }
    album.attempts += 1;
    if (outcome?.status === 'complete') {
      album.hasComplete = true;
      album.trackCount = Math.max(0, integer(outcome.trackCount) ?? 0);
      album.errorDetail = null;
    } else if (outcome?.status === 'error') {
      album.errorDetail = truncateError(outcome.error);
      lastErrorDetail = album.errorDetail;
      hasErrorOutcome = true;
    } else {
      throw new Error('Spotify album outcome must be complete or error');
    }
  }
  const albums = [...folded.values()];
  const counterValues = JSON.stringify(albums.map((album) => [album.album_id, album.hasComplete ? 1 : 0]));
  const receiptValues = JSON.stringify(albums.map((album) => [
    album.album_id, album.attempts, album.hasComplete ? 1 : 0, album.trackCount,
    album.hasComplete ? null : album.errorDetail,
  ]));
  await db.batch([
    db.prepare(`WITH outcomes AS (
        SELECT json_extract(value,'$[0]') AS album_id,json_extract(value,'$[1]') AS has_complete
        FROM json_each(?)
      )
      UPDATE sh_spotify_collection_runs SET
        albums_completed=albums_completed+(
          SELECT COUNT(*) FROM outcomes
          WHERE outcomes.has_complete=1 AND NOT EXISTS (
            SELECT 1 FROM sh_spotify_collection_album_runs prior
            WHERE prior.snapshot_date=? AND prior.album_id=outcomes.album_id
              AND prior.run_token=? AND prior.status='complete'
          )
        ),
        errors=MAX(0,errors+(
          SELECT COALESCE(SUM(CASE
            WHEN prior.status='complete' THEN 0
            WHEN outcomes.has_complete=1 THEN CASE WHEN prior.status='error' THEN -1 ELSE 0 END
            WHEN prior.status='error' THEN 0
            ELSE 1 END),0)
          FROM outcomes
          LEFT JOIN sh_spotify_collection_album_runs prior
            ON prior.snapshot_date=? AND prior.album_id=outcomes.album_id AND prior.run_token=?
        )),
        updated_at=?,
        last_error=CASE WHEN ? THEN ? ELSE last_error END
      WHERE snapshot_date=? AND run_token=? AND status IN ('catalog','queued')`)
      .bind(
        counterValues, snapshotDate, runToken, snapshotDate, runToken,
        now, hasErrorOutcome ? 1 : 0, lastErrorDetail, snapshotDate, runToken,
      ),
    db.prepare(`INSERT INTO sh_spotify_collection_album_runs (
        snapshot_date,run_token,album_id,status,track_count,attempts,last_error,updated_at
      ) SELECT ?,?,json_extract(value,'$[0]'),
        CASE WHEN json_extract(value,'$[2]')=1 THEN 'complete' ELSE 'error' END,
        json_extract(value,'$[3]'),json_extract(value,'$[1]'),json_extract(value,'$[4]'),?
      FROM json_each(?)
      WHERE EXISTS (
        SELECT 1 FROM sh_spotify_collection_runs
        WHERE snapshot_date=? AND run_token=? AND status IN ('catalog','queued')
      )
      ON CONFLICT(snapshot_date,album_id) DO UPDATE SET
        run_token=excluded.run_token,
        status=CASE
          WHEN sh_spotify_collection_album_runs.run_token=excluded.run_token
            AND sh_spotify_collection_album_runs.status='complete'
          THEN 'complete' ELSE excluded.status END,
        track_count=CASE WHEN excluded.status='complete'
          THEN excluded.track_count ELSE sh_spotify_collection_album_runs.track_count END,
        attempts=sh_spotify_collection_album_runs.attempts+excluded.attempts,
        last_error=CASE
          WHEN excluded.status='complete'
            OR (sh_spotify_collection_album_runs.run_token=excluded.run_token
              AND sh_spotify_collection_album_runs.status='complete')
          THEN NULL ELSE excluded.last_error END,
        updated_at=excluded.updated_at`)
      .bind(snapshotDate, runToken, now, receiptValues, snapshotDate, runToken),
  ]);
}

export async function updateAlbumProgress(db, message, outcome, now = Date.now()) {
  await updateAlbumProgressBatch(db, [{ message, outcome }], now);
}


function validAlbumMessage(body) {
  if (body?.message_type !== 'spotify-playcount-album' || ![2, 3].includes(Number(body?.message_version))) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body?.snapshot_date || ''))) return false;
  if (!safeText(body?.run_token) || !safeText(body?.album_id)) return false;
  return Array.isArray(body?.targets) && body.targets.some(
    (target) => safeText(target?.artist_key) && safeText(target?.spotify_artist_id),
  );
}

export async function processSpotifyPlaycountBatch(batch, env, dependencies = {}) {
  if (!enabled(env?.SPOTIFY_PLAYCOUNT_ENABLED, true)) {
    for (const message of batch?.messages || []) message.ack?.();
    return { skipped: true, reason: 'disabled' };
  }
  const db = env?.OTHER_DB;
  if (!db?.prepare || !db?.batch) throw new Error('OTHER_DB binding is required');
  const active = [];
  let ignored = 0;
  // One envelope shares a run; check it once instead of once per album.
  // collectAlbum still rechecks before persisting, and the progress flush
  // is token-guarded, so a run replaced mid-envelope cannot write.
  const activeRunCache = new Map();
  for (const entry of batch?.messages || []) {
    const message = entry?.body;
    if (!validAlbumMessage(message)) {
      entry.ack?.();
      ignored += 1;
      continue;
    }
    const cacheKey = `${message.snapshot_date}\0${message.run_token}`;
    if (!activeRunCache.has(cacheKey)) {
      activeRunCache.set(cacheKey, await activeRunMatches(db, message));
    }
    if (!activeRunCache.get(cacheKey)) {
      entry.ack?.();
      ignored += 1;
    } else {
      active.push(entry);
    }
  }
  if (!active.length) return { processed: 0, failed: 0, ignored };

  await bootstrapSpotifyTrackAliases(db, Date.now());

  let session;
  try {
    session = dependencies.session || await fetchAnonymousSession(env, dependencies.fetch || fetch);
  } catch (error) {
    for (const entry of active) entry.retry?.();
    logEvent('spotify_playcount_collection_error', { stage: 'session', error: truncateError(error, 500) });
    if (!active.every((entry) => typeof entry.retry === 'function')) throw error;
    return { processed: 0, failed: active.length, ignored };
  }

  let processed = 0;
  let failed = 0;
  // Album outcomes are buffered per run and flushed once per envelope
  // (see updateAlbumProgressBatch). Entries are acked only after their
  // progress is durable; a crash before the flush redelivers the whole
  // envelope, exactly as the envelope-level queue ack already required,
  // and recollection is idempotent against the receipts/candidates.
  let pending = [];
  let pendingKey = null;
  let fatalError = null;
  const flushPending = async () => {
    if (!pending.length) return;
    const group = pending;
    pending = [];
    pendingKey = null;
    try {
      await updateAlbumProgressBatch(db, group);
    } catch (error) {
      logEvent('spotify_playcount_collection_error', {
        stage: 'progress', snapshot_date: group[0].message.snapshot_date,
        error: truncateError(error, 500),
      });
      for (const item of group) {
        failed += 1;
        if (typeof item.entry.retry === 'function') item.entry.retry({ delaySeconds: 300 });
        else fatalError ??= error;
      }
      return;
    }
    let lastComplete = null;
    for (const item of group) {
      if (item.outcome.status === 'complete') {
        if (lastComplete) {
          lastComplete.entry.ack?.();
          processed += 1;
        }
        lastComplete = item;
      } else {
        failed += 1;
        if (typeof item.entry.retry === 'function') item.entry.retry({ delaySeconds: 300 });
        else fatalError ??= item.outcome.error;
      }
    }
    if (!lastComplete) return;
    try {
      await finalizeAttempt(env, lastComplete.message);
      lastComplete.entry.ack?.();
      processed += 1;
    } catch (error) {
      // Mirror the former per-album path: a finalize failure is recorded
      // against the album (its receipt stays complete) and redelivered,
      // which re-attempts finalization.
      failed += 1;
      await updateAlbumProgress(db, lastComplete.message, { status: 'error', error }).catch(() => {});
      logEvent('spotify_playcount_collection_error', {
        stage: 'album', snapshot_date: lastComplete.message.snapshot_date,
        album_id: lastComplete.message.album_id, error: truncateError(error, 500),
      });
      if (typeof lastComplete.entry.retry === 'function') {
        lastComplete.entry.retry({ delaySeconds: 300 });
      } else {
        fatalError ??= error;
      }
    }
  };

  for (const entry of active) {
    const message = entry.body;
    const groupKey = `${message.snapshot_date}\0${message.run_token}`;
    if (pending.length && groupKey !== pendingKey) await flushPending();
    try {
      const result = await collectAlbum(env, message, session, dependencies);
      if (result.stale) {
        entry.ack?.();
        ignored += 1;
        continue;
      }
      if (result.unrelated) await deactivateUnrelatedRelease(db, message);
      pending.push({ entry, message, outcome: { status: 'complete', trackCount: result.trackCount } });
      pendingKey = groupKey;
    } catch (error) {
      logEvent('spotify_playcount_collection_error', {
        stage: 'album', snapshot_date: message.snapshot_date,
        album_id: message.album_id, error: truncateError(error, 500),
      });
      pending.push({ entry, message, outcome: { status: 'error', error } });
      pendingKey = groupKey;
    }
  }
  await flushPending();
  if (fatalError) throw fatalError;
  logEvent('spotify_playcount_queue_batch', { processed, failed, ignored });
  return { processed, failed, ignored };
}
