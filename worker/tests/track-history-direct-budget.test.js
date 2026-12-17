import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { loadDirectRevisionTrackHistoryData } from '../src/track-history-direct-revision-sql.js';

async function directRevisionTrackHistorySql() {
  let sql = null;
  const db = {
    prepare(value) {
      sql = value;
      return { bind: () => ({ all: async () => ({ results: [] }) }) };
    },
  };
  await loadDirectRevisionTrackHistoryData(db, start, end, 100, false);
  return sql;
}

const DAY = 86400000;
const start = Date.UTC(2026, 9, 8);
const end = start + DAY;
function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE sh_minute_facts(id INTEGER PRIMARY KEY,minute_at INTEGER,observed_at INTEGER,
      is_broadcasting INTEGER,is_paused INTEGER,broadcast_session_id INTEGER);
    CREATE INDEX idx_sh_minute_facts_time ON sh_minute_facts(minute_at);
    CREATE INDEX idx_sh_minute_facts_observed_id ON sh_minute_facts(observed_at,id);
    CREATE TABLE sh_minute_fact_context_v2(fact_id INTEGER PRIMARY KEY,station_id_override INTEGER,
      queue_revision_id INTEGER,queue_available INTEGER);
    CREATE TABLE sh_broadcast_sessions(id INTEGER PRIMARY KEY,station_id INTEGER);
    CREATE TABLE sh_queue_revisions(id INTEGER PRIMARY KEY,effective_at INTEGER,station_id INTEGER,
      queue_id INTEGER,queue_start_time INTEGER);
    CREATE TABLE sh_queue_revision_items(revision_id INTEGER,position INTEGER,track_id INTEGER,
      queue_track_id INTEGER,stationhead_track_id INTEGER,spotify_id TEXT,deezer_id TEXT,isrc TEXT,
      duration_ms INTEGER,bite_count INTEGER,PRIMARY KEY(revision_id,position));
    CREATE TABLE sh_track_counter_current(occurrence_key TEXT PRIMARY KEY,count_value INTEGER);
    CREATE TABLE sh_track_metadata(spotify_id TEXT PRIMARY KEY,title TEXT,artist TEXT,
      display_title TEXT,spotify_url TEXT);
    CREATE TABLE sh_track_history_queue_starts(station_id INTEGER,start_time INTEGER,
      latest_revision_id INTEGER,PRIMARY KEY(station_id,start_time));
    CREATE INDEX idx_sh_track_history_queue_starts_time ON sh_track_history_queue_starts(start_time,station_id);
    CREATE VIEW sh_channel_snapshots AS SELECT f.id,f.minute_at AS observed_at,
      CASE WHEN c.fact_id IS NOT NULL THEN COALESCE(c.station_id_override,s.station_id) END AS station_id,
      f.is_broadcasting AS is_launched,f.is_broadcasting
      FROM sh_minute_facts f LEFT JOIN sh_minute_fact_context_v2 c ON c.fact_id=f.id
      LEFT JOIN sh_broadcast_sessions s ON s.id=f.broadcast_session_id;
    CREATE VIEW sh_queue_snapshots AS SELECT f.id,f.observed_at,
      COALESCE(c.station_id_override,s.station_id,r.station_id) AS station_id,
      r.queue_start_time AS start_time,COALESCE(f.is_paused,0) AS is_paused
      FROM sh_minute_facts f JOIN sh_minute_fact_context_v2 c ON c.fact_id=f.id
      JOIN sh_queue_revisions r ON r.id=c.queue_revision_id
      LEFT JOIN sh_broadcast_sessions s ON s.id=f.broadcast_session_id
      WHERE c.queue_available=1 AND r.queue_start_time IS NOT NULL;
    INSERT INTO sh_broadcast_sessions VALUES(1,318);
  `);
  const revision = db.prepare('INSERT INTO sh_queue_revisions VALUES(?,?,?,?,?)');
  const queue = db.prepare('INSERT INTO sh_track_history_queue_starts VALUES(?,?,?)');
  const item = db.prepare('INSERT INTO sh_queue_revision_items VALUES(?,?,?,?,?,?,?,?,?,?)');
  // Include a queue crossing midnight and a later replacement, preserving pause
  // and continuation behavior as well as end-of-day coverage evidence.
  for (const [id,time] of [[1,start-120000],[2,start+900000]]) {
    revision.run(id,time,318,1,time);
    queue.run(318,time,id);
    for(let position=0;position<8;position++) {
      item.run(id,position,position+1,position+1,position+1,`track-${position}`,null,null,180000,10);
    }
  }
  const fact=db.prepare('INSERT INTO sh_minute_facts VALUES(?,?,?,?,?,1)');
  const context=db.prepare('INSERT INTO sh_minute_fact_context_v2 VALUES(?,NULL,?,1)');
  for(let n=-2;n<=1440;n++) {
    const time=start+n*60000;
    fact.run(n+3,time,time,1,n>=3&&n<5?1:0);
    context.run(n+3,n<15?1:2);
  }
  return db;
}
const bindings=[end,start-300000,end,start-300000,end,start-300000,end,end,300000,start,end,start,end,40001];
function assertCteStagesPrepare(db, sql) {
  const matches=[...sql.matchAll(/(?:WITH RECURSIVE\s+|,\s*)([a-z_]+)(?:\s*\([^)]*\))?\s+AS(?: MATERIALIZED)?\s*\(/g)];
  assert.ok(matches.length>=20,'expected the complete direct reconstruction CTE chain');
  const finalSelect=sql.lastIndexOf('\n    SELECT\n');
  for(let index=0;index<matches.length;index++) {
    const current=matches[index],next=matches[index+1];
    const end=next?next.index:finalSelect;
    if(end<0)throw new Error('final SELECT boundary not found');
    const query=sql.slice(0,end).replace(/,\s*$/,'')+' SELECT * FROM '+current[1]+' LIMIT 1';
    const count=(query.match(/\?/g)||[]).length;
    try { db.prepare(query).all(...bindings.slice(0,count)); }
    catch(error) { throw new Error('CTE '+current[1]+' failed: '+String(error.message||error)); }
  }
}

test('compact evidence CTEs preserve pause reconstruction and coverage fields',async ()=>{
  const db=database();
  const sql=await directRevisionTrackHistorySql();
  assertCteStagesPrepare(db,sql);
  assert.match(sql,/COALESCE\(snapshot\.is_paused,0\)/);
  assert.match(sql,/p\.is_continuation=0/);
  assert.match(sql,/MAX\(coverage\.period_first_observed_at\)/);
  assert.match(sql,/MAX\(coverage\.period_last_observed_at\)/);
  assert.match(sql,/ORDER BY first_played_at ASC/);
  db.close();
});

test('both evidence timelines seek fact indexes before sparse context joins',async ()=>{
  const db=database();
  const sql=await directRevisionTrackHistorySql();
  assert.match(sql,/INDEXED BY idx_sh_minute_facts_time/);
  assert.match(sql,/INDEXED BY idx_sh_minute_facts_observed_id/);
  assert.match(sql,/f\.minute_at>=bounds\.range_end-/);
  assert.match(sql,/f\.observed_at>=bounds\.range_end-/);
  db.exec(`WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<20000)
    INSERT INTO sh_minute_facts SELECT x+10000,${start-90*DAY}+x*60000,${start-90*DAY}+x*60000,1,0,1 FROM n`);
  const channelPlan=db.prepare(`EXPLAIN QUERY PLAN SELECT f.id FROM sh_minute_facts f
    INDEXED BY idx_sh_minute_facts_time WHERE f.minute_at>=? AND f.minute_at<?`).all(start-300000,end);
  const queuePlan=db.prepare(`EXPLAIN QUERY PLAN SELECT f.id FROM sh_minute_facts f
    INDEXED BY idx_sh_minute_facts_observed_id WHERE f.observed_at>=? AND f.observed_at<?`).all(start-300000,end);
  assert.match(channelPlan.map(row=>row.detail).join('\n'),/SEARCH f USING (?:COVERING )?INDEX idx_sh_minute_facts_time/);
  assert.match(queuePlan.map(row=>row.detail).join('\n'),/SEARCH f USING (?:COVERING )?INDEX idx_sh_minute_facts_observed_id/);
  db.close();
});
