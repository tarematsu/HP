import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DECODE_STATION_MAIN_SQL,
  OFFICIAL_BUDDIES_STATION_SQL,
  OFFICIAL_PROBE_CONTEXT_SQL,
  collectStationMain,
  decodeStationMain,
  finalizeStationProbe,
  loadOfficialProbeContext,
} from '../src/official-news-probe.js';
import {
  NOGIZAKA_DECODE_MAIN_SQL,
  collectNogizakaStationMain,
  decodeNogizakaStationMain,
  finalizeNogizakaStationProbe,
} from '../src/nogizaka-official-news-probe.js';
import { materializeSakurazakaRawMinute } from '../src/sakurazaka-raw-materializer.js';
import { materializeNogizakaRawMinute } from '../src/nogizaka-raw-materializer.js';

// Characterization: exact SQL text, bindings, query count/order and
// return/log field presence for both solo stations, pinned before the
// shared-factory refactor. D1 reads/writes must not change.
const NOW = 1_767_225_600_000;
const MINUTE = NOW / 60_000;
const CFG = {
  handle: 'solo-handle', appVersion: '1', requestTimeoutMs: 1000,
  lateWindowMs: 3_600_000, earlyWindowMs: 1_800_000, endConfirmPolls: 3,
};

function fakeDb({ first = () => null, all = () => ({ results: [] }), runChanges = 1 } = {}) {
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      const statement = {
        sql,
        bindings: null,
        bind(...args) { statement.bindings = args; return statement; },
        async first() { calls.push(['first', sql, statement.bindings]); return first(sql, statement.bindings); },
        async all() { calls.push(['all', sql, statement.bindings]); return all(sql, statement.bindings); },
        async run() {
          calls.push(['run', sql, statement.bindings]);
          return { meta: { changes: sql.startsWith('DELETE') ? 3 : runChanges } };
        },
      };
      return statement;
    },
    async batch(statements) {
      calls.push(['batch', statements.map((s) => [s.sql, s.bindings])]);
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
  return db;
}

async function captureLog(run) {
  const logs = [];
  const original = console.log;
  console.log = (line) => logs.push(JSON.parse(line));
  try { return { result: await run(), logs }; } finally { console.log = original; }
}

const PROBES = [
  {
    name: 'sakurazaka', collect: collectStationMain, decode: decodeStationMain,
    finalize: finalizeStationProbe, decodeSql: () => DECODE_STATION_MAIN_SQL,
    main: 'sh_sakurazaka46jp_main', announcements: 'sh_official_news_announcements',
    probes: 'sh_official_news_station_probes', authDefault: 'sakurazaka46jp',
    sessionError: 'Stationhead worker session unavailable',
    label: 'Sakurazaka', event: 'official_news_broadcast_probe', indented: false,
  },
  {
    name: 'nogizaka', collect: collectNogizakaStationMain, decode: decodeNogizakaStationMain,
    finalize: finalizeNogizakaStationProbe, decodeSql: () => NOGIZAKA_DECODE_MAIN_SQL,
    main: 'sh_nogizaka46smej_main', announcements: 'sh_nogizaka_official_news_announcements',
    probes: 'sh_nogizaka_official_news_station_probes', authDefault: 'nogizaka46smej',
    sessionError: 'Nogizaka Stationhead worker session unavailable',
    label: 'Nogizaka', event: 'nogizaka_official_news_broadcast_probe', indented: true,
  },
];

const mainColumns = `observed_at,observed_minute,buddies_station_id,station_id,
  broadcast_id,broadcast_start_time,is_broadcasting,listener_count,guest_count,
  total_listens,status,chat_status,channel_id,channel_alias`;
const activeMain = {
  observed_at: NOW, observed_minute: MINUTE, buddies_station_id: 9999, station_id: 111,
  broadcast_id: 222, broadcast_start_time: 1_767_222_000, is_broadcasting: 1,
  listener_count: 10, guest_count: 2, total_listens: 500, status: 'live',
  chat_status: 'open', channel_id: 333, channel_alias: 'alias', raw_valid: 1,
};

for (const probe of PROBES) {
  test(`${probe.name} probe collect/decode/finalize preserve exact SQL and bindings`, async () => {
    const pad = probe.indented ? '      ' : '';
    // collect (injected session + fetch)
    const collectDb = fakeDb();
    const fetched = [];
    const collected = await probe.collect({ OTHER_DB: collectDb }, CFG, NOW, {
      loadContext: async () => ({ auth_token: 't', device_uid: 'd', buddies_station_id: 9999 }),
      stationTextRequest: async (...args) => { fetched.push(args); return '{"id":111}'; },
    });
    assert.deepEqual(collected, { skipped: false, observed_minute: MINUTE });
    assert.deepEqual(fetched, [[
      '/station/handle/solo-handle/guest', CFG,
      { auth_token: 't', device_uid: 'd', buddies_station_id: 9999 },
      { method: 'POST', body: '{}' },
    ]]);
    const insertPad = probe.indented ? '      ' : '    ';
    assert.deepEqual(collectDb.calls, [['run', `INSERT INTO ${probe.main}
      (observed_at,observed_minute,buddies_station_id,raw_json)
${insertPad}VALUES (?,?,?,?)
${insertPad}ON CONFLICT(observed_minute) DO UPDATE SET
${insertPad}  observed_at=excluded.observed_at,
${insertPad}  buddies_station_id=excluded.buddies_station_id,
${insertPad}  raw_json=excluded.raw_json`, [NOW, MINUTE, 9999, '{"id":111}']]]);

    // collect session-missing error text, no D1 writes
    const emptyDb = fakeDb();
    await assert.rejects(
      probe.collect({ OTHER_DB: emptyDb }, CFG, NOW, { loadContext: async () => ({}) }),
      { message: probe.sessionError },
    );
    assert.deepEqual(emptyDb.calls, []);

    // decode active + inactive
    for (const [row, active] of [
      [activeMain, true],
      [{ ...activeMain, is_broadcasting: 0, broadcast_id: null }, false],
    ]) {
      const db = fakeDb({ first: () => row });
      assert.deepEqual(await probe.decode({ OTHER_DB: db }, CFG, NOW), {
        skipped: false, observed_minute: MINUTE, station_id: 111, active,
      });
      assert.deepEqual(db.calls, [
        ['run', probe.decodeSql(), [MINUTE]],
        ['first', `SELECT ${mainColumns},json_valid(raw_json) AS raw_valid\n${pad}FROM ${probe.main} WHERE observed_minute=? LIMIT 1`, [MINUTE]],
      ]);
    }
    const missingDb = fakeDb();
    await assert.rejects(probe.decode({ OTHER_DB: missingDb }, CFG, NOW),
      { message: `${probe.label} main raw row is missing` });
    const invalidDb = fakeDb({ first: () => ({ ...activeMain, raw_valid: 0 }) });
    await assert.rejects(probe.decode({ OTHER_DB: invalidDb }, CFG, NOW),
      { message: `${probe.label} main raw response is not valid JSON` });

    // finalize active
    const announcements = [
      { id: 1, event_name: 'a', scheduled_at: NOW, status: 'scheduled', inactive_streak: 0, first_broadcast_at: null },
      { id: 2, event_name: 'b', scheduled_at: NOW, status: 'active', inactive_streak: 2, first_broadcast_at: 5 },
    ];
    const dueSql = probe.indented
      ? `SELECT\n      id,event_name,scheduled_at,status,inactive_streak,first_broadcast_at\n    FROM ${probe.announcements}\n    WHERE scheduled_at IS NOT NULL AND (\n      (status='scheduled' AND scheduled_at>=? AND scheduled_at<=?) OR status='active'\n    )\n    ORDER BY scheduled_at ASC LIMIT 5`
      : `SELECT\n      id,event_name,scheduled_at,status,inactive_streak,first_broadcast_at\n    FROM ${probe.announcements}\n    WHERE scheduled_at IS NOT NULL AND (\n      (status='scheduled' AND scheduled_at>=? AND scheduled_at<=?)\n      OR status='active'\n    )\n    ORDER BY scheduled_at ASC LIMIT 5`;
    const probeSql = `INSERT INTO ${probe.probes}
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
      queue_json=NULL,raw_json=NULL`;
    const probeBindings = (id, active) => [id, NOW, MINUTE, 111, active ? 222 : null, 1_767_222_000,
      active ? 1 : 0, 10, 2, 500, 'live', 'open', 333, 'alias'];
    const mainSql = `SELECT ${mainColumns}\n${pad}FROM ${probe.main} WHERE observed_minute=? LIMIT 1`;

    const activeDb = fakeDb({
      first: () => activeMain,
      all: () => ({ results: announcements }),
    });
    const { result, logs } = await captureLog(() => probe.finalize({ OTHER_DB: activeDb }, CFG, NOW));
    assert.deepEqual(result, { skipped: false, active: true, announcements: 2 });
    assert.deepEqual(logs, [{
      event: probe.event, observed_minute: MINUTE, station_id: 111, active: true, announcements: 2,
    }]);
    const activeUpdate = `UPDATE ${probe.announcements} SET
          status='active',matched_station_id=?,first_broadcast_at=COALESCE(first_broadcast_at,?),
          last_broadcast_at=?,inactive_streak=0,updated_at=? WHERE id=?`;
    assert.deepEqual(activeDb.calls, [
      ['first', mainSql, [MINUTE]],
      ['all', dueSql, [NOW - CFG.lateWindowMs, NOW + CFG.earlyWindowMs]],
      ['batch', [
        [probeSql, probeBindings(1, true)],
        [probeSql, probeBindings(2, true)],
        [activeUpdate, [111, 1_767_222_000, NOW, NOW, 1]],
        [activeUpdate, [111, 1_767_222_000, NOW, NOW, 2]],
      ]],
    ]);

    // finalize inactive: only previously-active announcements advance streak
    const inactiveMain = { ...activeMain, is_broadcasting: 0, broadcast_id: null };
    const inactiveDb = fakeDb({
      first: () => inactiveMain,
      all: () => ({ results: announcements }),
    });
    const inactive = await captureLog(() => probe.finalize({ OTHER_DB: inactiveDb }, CFG, NOW));
    assert.deepEqual(inactive.result, { skipped: false, active: false, announcements: 2 });
    const inactiveUpdate = probe.indented
      ? `UPDATE ${probe.announcements} SET\n          inactive_streak=?,status=CASE WHEN ?>=? THEN 'ended' ELSE status END,\n          updated_at=? WHERE id=?`
      : `UPDATE ${probe.announcements} SET\n          inactive_streak=?,status=CASE WHEN ?>=? THEN 'ended' ELSE status END,updated_at=? WHERE id=?`;
    assert.deepEqual(inactiveDb.calls, [
      ['first', mainSql, [MINUTE]],
      ['all', dueSql, [NOW - CFG.lateWindowMs, NOW + CFG.earlyWindowMs]],
      ['batch', [
        [probeSql, probeBindings(1, false)],
        [probeSql, probeBindings(2, false)],
        [inactiveUpdate, [3, 3, CFG.endConfirmPolls, NOW, 2]],
      ]],
    ]);

    // finalize with nothing due: two reads, no batch, no log
    const idleDb = fakeDb({ first: () => activeMain });
    const idle = await captureLog(() => probe.finalize({ OTHER_DB: idleDb }, CFG, NOW));
    assert.deepEqual(idle.result, { skipped: true, reason: 'no-due-announcement' });
    assert.deepEqual(idle.logs, []);
    assert.equal(idleDb.calls.length, 2);
  });
}

test('sakurazaka probe context SQL constants and auth default are exact', async () => {
  assert.equal(OFFICIAL_PROBE_CONTEXT_SQL,
    'SELECT auth_token,device_uid\nFROM sh_worker_collector_state WHERE id=? LIMIT 1');
  assert.equal(OFFICIAL_BUDDIES_STATION_SQL,
    'SELECT station_id AS buddies_station_id\nFROM sh_queue_read_model_current ORDER BY observed_at DESC LIMIT 1');
  const other = fakeDb({ first: () => ({ auth_token: 't', device_uid: 'd' }) });
  const minute = fakeDb({ first: () => ({ buddies_station_id: 9999 }) });
  assert.deepEqual(
    await loadOfficialProbeContext({ OTHER_DB: other, MINUTE_DB: minute }),
    { auth_token: 't', device_uid: 'd', buddies_station_id: 9999 },
  );
  assert.deepEqual(other.calls, [['first', OFFICIAL_PROBE_CONTEXT_SQL, ['sakurazaka46jp']]]);
  assert.deepEqual(minute.calls, [['first', OFFICIAL_BUDDIES_STATION_SQL, null]]);
});

const station = {
  id: 111, is_broadcasting: true, listener_count: 10, guest_count: 2, total_listens: 500,
  status: 'live', chat_status: 'open',
  broadcast: { id: 222, start_time: 1_767_222_000, station_id: 111 },
  owner: { id: 999, handle: 'h', followers: 1234, total_streams: 56 },
  channel: { id: 333, alias: 'alias' },
  queue: {
    id: 444, start_time: 1_767_225_000, is_paused: false, current_track_id: 555,
    tracks: [{
      id: 555, position: 0, stationhead_track_id: 666, spotify_id: 'sp1',
      bite_count: 7, title: 'T', artist: 'A',
    }],
  },
};

function materializerDb({ main, session, rejectQueueClaim = false }) {
  return fakeDb({
    first(sql, bindings) {
      if (sql.includes('_main WHERE observed_minute')) return main;
      if (sql.includes('id,station_id,status,started_at')) return session;
      if (sql.startsWith('SELECT id FROM sh_host_broadcast_sessions')) return { id: 77 };
      if (rejectQueueClaim && sql.includes('sh_ingest_claims')
        && String(bindings?.[0]).includes(':queue:')) {
        return {
          collector_id: 'x', source_priority: 100, observed_at: NOW,
          payload_hash: String(bindings[0]).split(':hash:')[1], first_seen_at: NOW,
        };
      }
      return null;
    },
    all: () => ({
      results: [0, 1].map(() => ({
        station_id: 111, buddies_station_id: 9999, broadcast_id: null, is_broadcasting: 0,
      })),
    }),
  });
}

function mainRow(active) {
  return { ...activeMain, broadcast_id: active ? 222 : null, is_broadcasting: active ? 1 : 0,
    raw_valid: undefined, raw_json: JSON.stringify(station) };
}

// Normalize only nondeterministic claim timestamps/hashes; SQL text, order,
// count and every other binding stay exact.
function summarize(calls) {
  const clean = (value) => {
    if (typeof value === 'string') return value.replace(/[0-9a-f]{64}/g, '<hash>');
    if (typeof value === 'number' && value > NOW + 86_400_000) return '<now>';
    if (Array.isArray(value)) return value.map(clean);
    return value;
  };
  return calls.map(([op, sql, bindings]) => (op === 'batch'
    ? ['batch', sql.map(([s, b]) => [s, clean(b)])]
    : [op, sql, clean(bindings)]));
}

const MATERIALIZERS = [
  {
    name: 'sakurazaka', materialize: materializeSakurazakaRawMinute,
    main: 'sh_sakurazaka46jp_main', scope: 'sakurazaka46jp_solo', handle: 'sakurazaka46jp',
    collector: 'sh-sakurazaka46jp-raw', event: 'sakurazaka_raw_materialized', pruned: null,
  },
  {
    name: 'nogizaka', materialize: materializeNogizakaRawMinute,
    main: 'sh_nogizaka46smej_main', scope: 'nogizaka46smej_solo', handle: 'nogizaka46smej',
    collector: 'sh-nogizaka46smej-raw', event: 'nogizaka_raw_materialized', pruned: 3,
  },
];

for (const config of MATERIALIZERS) {
  test(`${config.name} materialize active/inactive preserves SQL, order and fields`, async () => {
    const mainSql = `SELECT\n      observed_at,observed_minute,buddies_station_id,station_id,broadcast_id,\n      broadcast_start_time,is_broadcasting,listener_count,guest_count,total_listens,\n      status,chat_status,channel_id,channel_alias,raw_json\n    FROM ${config.main} WHERE observed_minute=? LIMIT 1`;
    const sessionSql = `SELECT\n      id,station_id,status,started_at,confirmed_at,last_observed_at\n    FROM sh_host_broadcast_sessions\n    WHERE source_scope=? AND handle=? AND status IN ('provisional','active')\n    ORDER BY started_at DESC,id DESC LIMIT 1`;
    const prune = config.pruned == null ? [] : [[
      'run',
      `DELETE FROM ${config.main} WHERE id IN (\n      SELECT id FROM ${config.main}\n      WHERE observed_at<?\n      ORDER BY observed_at ASC\n      LIMIT ?\n    )`,
      [NOW - 7 * 24 * 60 * 60_000, 500],
    ]];
    const prunedField = config.pruned == null ? {} : { raw_rows_pruned: config.pruned };

    // active, no open session -> opens one, saves queue/profile
    const activeDb = materializerDb({ main: mainRow(true), session: null });
    const minuteDb = fakeDb({ all: () => ({ results: [] }) });
    const active = await captureLog(() => config.materialize(
      { OTHER_DB: activeDb, MINUTE_DB: minuteDb }, NOW,
    ));
    const expectedActive = {
      skipped: false, observed_minute: MINUTE, session_id: 77, station_id: 111,
      active: true, session_status: 'provisional', queue_saved: true,
      track_metadata_written: config.pruned == null ? 1 : 0, ...prunedField,
      profile_saved: true,
    };
    assert.deepEqual(active.result, expectedActive);
    assert.deepEqual(active.logs, [{ event: config.event, ...(({ skipped, ...rest }) => rest)(expectedActive) }]);
    const activeCalls = summarize(activeDb.calls);
    assert.deepEqual(activeCalls[0], ['first', mainSql, [MINUTE]]);
    assert.deepEqual(activeCalls.slice(1, 1 + prune.length), prune);
    assert.deepEqual(activeCalls[1 + prune.length], ['first', sessionSql, [config.scope, config.handle]]);
    // Full ordered statement inventory (op + first SQL line).
    assert.deepEqual(activeCalls.map(([op, sql]) => [op, (Array.isArray(sql) ? sql[0][0] : sql).split('\n')[0]]), [
      ['first', 'SELECT'],
      ...prune.map(() => ['run', `DELETE FROM ${config.main} WHERE id IN (`]),
      ['first', 'SELECT'],
      ['run', 'INSERT INTO sh_host_broadcast_sessions ('],
      ['first', 'SELECT id FROM sh_host_broadcast_sessions'],
      ['first', 'SELECT collector_id,collector_kind,source_priority,'],
      ['run', 'INSERT INTO sh_ingest_claims ('],
      ['first', 'SELECT'],
      ['run', 'INSERT INTO sh_host_station_snapshots ('],
      ['first', 'SELECT collector_id,collector_kind,source_priority,'],
      ['run', 'INSERT INTO sh_ingest_claims ('],
      ['run', 'INSERT INTO sh_host_queue_snapshots ('],
      ['batch', 'INSERT INTO sh_host_queue_items ('],
      ['first', 'SELECT COUNT(DISTINCT COALESCE('],
      ['run', 'UPDATE sh_host_broadcast_sessions SET track_count=? WHERE id=?'],
      ...(config.pruned == null ? [['batch', 'INSERT INTO sh_sakurazaka46jp_track_metadata (']] : []),
      ['first', 'SELECT collector_id,collector_kind,source_priority,'],
      ['run', 'INSERT INTO sh_ingest_claims ('],
      ['run', 'UPDATE sh_host_broadcast_sessions SET'],
      ['run', 'UPDATE sh_host_broadcast_sessions SET'],
    ]);
    // Collector identity reaches claim bindings; queue claim key is pinned.
    const claims = activeCalls.filter(([, sql]) => typeof sql === 'string' && sql.includes('sh_ingest_claims ('));
    assert.deepEqual(claims.map(([, , b]) => [b[0], b[1], b[2]]), [
      [`solo:77:minute:${NOW}`, 'solo_station_snapshot', config.collector],
      [`solo:77:queue:1767225000:hash:<hash>`, 'solo_queue', config.collector],
      ['profile:sakurazaka46jp:session:77:minute:' + NOW, 'host_profile_snapshot', config.collector],
    ]);
    if (config.pruned == null) {
      assert.deepEqual(minuteDb.calls, []); // Sakurazaka never canonicalizes
      const metadata = activeCalls.find(([op, sql]) => op === 'batch' && sql[0][0].includes('track_metadata'));
      assert.equal(metadata[1].length, 1);
      assert.deepEqual(metadata[1][0][1].slice(0, 6), [77, NOW, 111, 444, 1_767_225_000, 0]);
    } else {
      assert.ok(minuteDb.calls.length > 0); // Nogizaka canonicalizes via MINUTE_DB
      assert.ok(!activeCalls.some(([, sql]) => JSON.stringify(sql).includes('track_metadata')));
    }

    // inactive with open session -> snapshot + confirmed close
    const inactiveDb = materializerDb({
      main: mainRow(false),
      session: { id: 77, station_id: 111, status: 'active', started_at: 1 },
    });
    const inactive = await captureLog(() => config.materialize({ OTHER_DB: inactiveDb }, NOW));
    assert.deepEqual(inactive.result, {
      skipped: false, observed_minute: MINUTE, session_id: 77, station_id: 111,
      active: false, session_status: 'ended', queue_saved: false,
      track_metadata_written: 0, ...prunedField, profile_saved: false,
    });
    const inactiveCalls = summarize(inactiveDb.calls);
    assert.deepEqual(inactiveCalls[0], ['first', mainSql, [MINUTE]]);
    assert.deepEqual(inactiveCalls.slice(1, 1 + prune.length), prune);
    const confirmSql = `SELECT\n      station_id,buddies_station_id,broadcast_id,is_broadcasting\n    FROM ${config.main}\n    WHERE observed_minute<=?\n    ORDER BY observed_minute DESC LIMIT ?`;
    assert.ok(inactiveCalls.some(([op, sql, b]) => op === 'all' && sql === confirmSql
      && JSON.stringify(b) === JSON.stringify([MINUTE, 2])));
    assert.equal(inactiveCalls.at(-1)[1].split('\n')[0], 'UPDATE sh_host_broadcast_sessions SET');

    // inactive without session -> skipped, only main (+prune) + session reads
    const idleDb = materializerDb({ main: mainRow(false), session: null });
    assert.deepEqual(await config.materialize({ OTHER_DB: idleDb }, NOW), {
      skipped: true, reason: 'station-inactive', observed_minute: MINUTE,
      active: false, ...prunedField,
    });
    assert.deepEqual(summarize(idleDb.calls), [
      ['first', mainSql, [MINUTE]], ...prune, ['first', sessionSql, [config.scope, config.handle]],
    ]);

    // duplicate queue claim: Nogizaka reports queue_saved=false
    // (accepted!==false), Sakurazaka still reports true; track metadata
    // is gated on the accepted claim, so duplicates write nothing.
    const dupDb = materializerDb({ main: mainRow(true), session: null, rejectQueueClaim: true });
    const dup = await captureLog(() => config.materialize({ OTHER_DB: dupDb }, NOW));
    assert.equal(dup.result.queue_saved, config.pruned != null ? false : true);
    assert.equal(dup.result.track_metadata_written, 0);
    assert.ok(!summarize(dupDb.calls).some(([, sql]) => typeof sql === 'string'
      && sql.includes('sh_host_queue_snapshots')));
  });
}
