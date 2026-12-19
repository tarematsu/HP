import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { sqliteD1 } from './helpers/sqlite-d1.js';
import { officialNewsDueState } from '../src/sakurazaka-support.js';

function fixture() {
  const database = new DatabaseSync(':memory:');
  database.exec(`
    CREATE TABLE sh_official_news_monitor_state (
      id TEXT PRIMARY KEY,last_check_at INTEGER,last_success_at INTEGER,
      last_error TEXT,updated_at INTEGER NOT NULL);
    CREATE TABLE sh_official_news_announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,news_id TEXT NOT NULL,
      scheduled_at INTEGER,status TEXT NOT NULL DEFAULT 'scheduled');
    CREATE INDEX idx_sh_official_news_schedule
      ON sh_official_news_announcements(status, scheduled_at);`);
  let prepares = 0;
  const env = { OTHER_DB: sqliteD1(database, { onPrepare: () => { prepares += 1; } }) };
  return { database, env, prepares: () => prepares };
}

test('combined due state is one statement and preserves both probe semantics', async () => {
  const { database, env, prepares } = fixture();
  const now = Date.UTC(2026, 9, 14, 12, 0);
  assert.deepEqual(await officialNewsDueState(env, now), {
    newsCheckDue: true, stationProbeDue: false,
  });
  assert.equal(prepares(), 1);

  database.prepare(`INSERT INTO sh_official_news_monitor_state
    (id,last_check_at,updated_at) VALUES ('official-news',?,?)`).run(now, now);
  database.prepare(`INSERT INTO sh_official_news_announcements
    (news_id,scheduled_at,status) VALUES ('news-1',?,'scheduled')`).run(now + 60_000);
  // Same minute slot is served from the due cache without another SELECT.
  assert.deepEqual(await officialNewsDueState(env, now + 30_000), {
    newsCheckDue: true, stationProbeDue: false,
  });
  assert.equal(prepares(), 1);
  assert.deepEqual(await officialNewsDueState(env, now + 60_000), {
    newsCheckDue: false, stationProbeDue: true,
  });
  assert.equal(prepares(), 2);

  database.exec("UPDATE sh_official_news_announcements SET status='ended'");
  assert.deepEqual(await officialNewsDueState(env, now + 120_000), {
    newsCheckDue: false, stationProbeDue: false,
  });
  assert.equal(prepares(), 3);
  // A not-due result is cached in-isolate (five-minute cap) instead of
  // re-reading D1 on every minute tick.
  assert.deepEqual(await officialNewsDueState(env, now + 180_000), {
    newsCheckDue: false, stationProbeDue: false,
  });
  assert.deepEqual(await officialNewsDueState(env, now + 360_000), {
    newsCheckDue: false, stationProbeDue: false,
  });
  assert.equal(prepares(), 3);
  database.exec("UPDATE sh_official_news_announcements SET status='active'");
  // The cache cap expires five minutes after the not-due read, so an
  // externally inserted/activated announcement is picked up by then.
  assert.deepEqual(await officialNewsDueState(env, now + 420_000), {
    newsCheckDue: false, stationProbeDue: true,
  });
  // The excluded historical timestamp never probes, even when active.
  database.exec('UPDATE sh_official_news_announcements SET scheduled_at=1789958700000');
  assert.deepEqual(await officialNewsDueState(env, now + 480_000), {
    newsCheckDue: false, stationProbeDue: false,
  });
  database.close();
});

test('not-due cache expires at the next scheduled announcement and news check', async () => {
  const { database, env, prepares } = fixture();
  const now = Date.UTC(2026, 9, 14, 12, 0);
  database.prepare(`INSERT INTO sh_official_news_monitor_state
    (id,last_check_at,updated_at) VALUES ('official-news',?,?)`).run(now, now);
  database.prepare(`INSERT INTO sh_official_news_announcements
    (news_id,scheduled_at,status) VALUES ('news-1',?,'scheduled')`).run(now + 180_000);
  assert.deepEqual(await officialNewsDueState(env, now), {
    newsCheckDue: false, stationProbeDue: false,
  });
  assert.deepEqual(await officialNewsDueState(env, now + 120_000), {
    newsCheckDue: false, stationProbeDue: false,
  });
  assert.equal(prepares(), 1);
  // Probe dispatch is not delayed past the scheduled time.
  assert.deepEqual(await officialNewsDueState(env, now + 180_000), {
    newsCheckDue: false, stationProbeDue: true,
  });
  assert.equal(prepares(), 2);
  database.close();

  const hourly = fixture();
  hourly.database.prepare(`INSERT INTO sh_official_news_monitor_state
    (id,last_check_at,updated_at) VALUES ('official-news',?,?)`)
    .run(now - 58 * 60_000, now - 58 * 60_000);
  assert.deepEqual(await officialNewsDueState(hourly.env, now), {
    newsCheckDue: false, stationProbeDue: false,
  });
  assert.deepEqual(await officialNewsDueState(hourly.env, now + 60_000), {
    newsCheckDue: false, stationProbeDue: false,
  });
  assert.equal(hourly.prepares(), 1);
  // News-check dispatch is not delayed past the hourly boundary.
  assert.deepEqual(await officialNewsDueState(hourly.env, now + 120_000), {
    newsCheckDue: true, stationProbeDue: false,
  });
  assert.equal(hourly.prepares(), 2);
  hourly.database.close();
});

test('a failed due read dispatches nothing instead of a root per minute', async () => {
  const env = {
    OTHER_DB: {
      prepare() {
        throw new Error("D1_ERROR: Your account has exceeded D1's free tier daily row read limit.");
      },
    },
  };
  const now = Date.UTC(2026, 11, 19, 0, 20);
  assert.deepEqual(await officialNewsDueState(env, now), {
    newsCheckDue: false, stationProbeDue: false,
  });
});
