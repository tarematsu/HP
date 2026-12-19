import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { sqliteD1 } from './helpers/sqlite-d1.js';

import {
  nogizakaNewsDueState,
  nogizakaStationProbeDue,
  saveAnnouncement,
} from '../src/nogizaka-official-news.js';

const migration = readFileSync(
  new URL('../../database/other-migrations/054_nogizaka46smej_official_news_collection.sql', import.meta.url),
  'utf8',
);

function fixture() {
  const database = new DatabaseSync(':memory:');
  database.exec(migration);
  // Monitor state lives in other-migrations/001 in production; the combined
  // due statement reads it together with the announcements table.
  database.exec(`CREATE TABLE IF NOT EXISTS sh_official_news_monitor_state (
    id TEXT PRIMARY KEY,last_check_at INTEGER,last_success_at INTEGER,
    last_error TEXT,updated_at INTEGER)`);
  let dueSql = null;
  let duePrepares = 0;
  const env = {
    OTHER_DB: sqliteD1(database, {
      eagerPrepare: true,
      rawRun: true,
      onPrepare: (sql) => {
        if (sql.includes(' AS due')) {
          dueSql = sql;
          duePrepares += 1;
        }
      },
    }),
  };
  return { database, env, dueSql: () => dueSql, duePrepares: () => duePrepares };
}

test('repeated identical time-unknown articles do not write or advance updated_at', async () => {
  const { database, env } = fixture();
  const article = {
    newsId: 'example-news', href: 'https://www.nogizaka46.com/s/n46/news/detail/example-news',
    publishedDate: null, title: 'Stationhead announcement',
    eventName: 'Stationhead announcement', text: 'Stationhead date pending',
  };
  assert.equal(await saveAnnouncement(env, article, null, 1000), 1);
  assert.equal(await saveAnnouncement(env, article, null, 2000), 1);
  let rows = database.prepare('SELECT news_id,status,updated_at,raw_text FROM sh_nogizaka_official_news_announcements').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].updated_at, 1000);
  assert.equal(rows[0].raw_text, article.text);
  assert.equal(rows[0].status, 'time_unknown');

  assert.equal(await saveAnnouncement(env, { ...article, text: 'Stationhead new details' }, null, 3000), 1);
  rows = database.prepare('SELECT updated_at,raw_text FROM sh_nogizaka_official_news_announcements').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].updated_at, 3000);
  assert.equal(rows[0].raw_text, 'Stationhead new details');
  database.close();
});

test('scheduled and active announcements use indexed existence probes without losing eligibility', async () => {
  const { database, env, dueSql } = fixture();
  const now = Date.UTC(2026, 9, 14, 12, 0);
  assert.equal(await nogizakaStationProbeDue(env, now), false);

  database.prepare(`INSERT INTO sh_nogizaka_official_news_announcements
    (news_id,news_url,title,event_name,scheduled_at,detected_at,updated_at,status)
    VALUES (?,?,?,?,?,?,?,?)`).run(
    'news-1', 'https://example.test/1', 'News', 'Event', now + 60_000, now, now, 'scheduled',
  );
  assert.equal(await nogizakaStationProbeDue(env, now), false, 'future scheduled event');
  assert.equal(await nogizakaStationProbeDue(env, now + 60_000), true, 'due scheduled event');

  // A due result is coalesced within its minute tick; advancing a minute
  // re-reads state, matching the per-minute cron cadence.
  database.exec("UPDATE sh_nogizaka_official_news_announcements SET status='ended'");
  assert.equal(await nogizakaStationProbeDue(env, now + 120_000), false, 'ended event');
  database.exec("UPDATE sh_nogizaka_official_news_announcements SET status='active'");
  assert.equal(await nogizakaStationProbeDue(env, now + 180_000), true, 'active event');
  database.exec('UPDATE sh_nogizaka_official_news_announcements SET scheduled_at=NULL');
  assert.equal(await nogizakaStationProbeDue(env, now + 240_000), false, 'undated active event');

  const plan = database.prepare('EXPLAIN QUERY PLAN ' + dueSql())
    .all('official-news:nogizaka46smej', now - 90 * 60_000, now, now)
    .map(row => row.detail).join('\n');
  assert.match(plan, /idx_sh_nogizaka_official_news_schedule/);
  database.close();
});

test('combined due state reads monitor state and announcements in one statement', async () => {
  const { database, env } = fixture();
  const now = Date.UTC(2026, 9, 14, 12, 0);
  // No monitor-state row and no announcements: news check due, no probe.
  assert.deepEqual(await nogizakaNewsDueState(env, now), {
    newsCheckDue: true, stationProbeDue: false,
  });
  database.prepare(`INSERT INTO sh_official_news_monitor_state
    (id,last_check_at,last_success_at,last_error,updated_at) VALUES (?,?,?,?,?)`)
    .run('official-news:nogizaka46smej', now, now, null, now);
  database.prepare(`INSERT INTO sh_nogizaka_official_news_announcements
    (news_id,news_url,title,event_name,scheduled_at,detected_at,updated_at,status)
    VALUES (?,?,?,?,?,?,?,?)`).run(
    'news-2', 'https://example.test/2', 'News', 'Event', now, now, now, 'scheduled',
  );
  // The first (due) result is coalesced within its minute tick.
  assert.deepEqual(await nogizakaNewsDueState(env, now + 60_000), {
    newsCheckDue: false, stationProbeDue: true,
  });
  assert.deepEqual(await nogizakaNewsDueState(env, now + 60 * 60_000), {
    newsCheckDue: true, stationProbeDue: true,
  });
  database.close();
});

test('not-due state is cached until the next transition without per-minute reads', async () => {
  const { database, env, duePrepares } = fixture();
  const now = Date.UTC(2026, 9, 14, 12, 0);
  database.prepare(`INSERT INTO sh_official_news_monitor_state
    (id,last_check_at,last_success_at,last_error,updated_at) VALUES (?,?,?,?,?)`)
    .run('official-news:nogizaka46smej', now, now, null, now);
  database.prepare(`INSERT INTO sh_nogizaka_official_news_announcements
    (news_id,news_url,title,event_name,scheduled_at,detected_at,updated_at,status)
    VALUES (?,?,?,?,?,?,?,?)`).run(
    'news-3', 'https://example.test/3', 'News', 'Event', now + 180_000, now, now, 'scheduled',
  );
  assert.deepEqual(await nogizakaNewsDueState(env, now), {
    newsCheckDue: false, stationProbeDue: false,
  });
  assert.deepEqual(await nogizakaNewsDueState(env, now + 60_000), {
    newsCheckDue: false, stationProbeDue: false,
  });
  assert.deepEqual(await nogizakaNewsDueState(env, now + 120_000), {
    newsCheckDue: false, stationProbeDue: false,
  });
  assert.equal(duePrepares(), 1);
  // Probe dispatch is not delayed past the scheduled time.
  assert.deepEqual(await nogizakaNewsDueState(env, now + 180_000), {
    newsCheckDue: false, stationProbeDue: true,
  });
  assert.equal(duePrepares(), 2);
  database.close();
});

test('saving an announcement invalidates the cached not-due state', async () => {
  const { database, env } = fixture();
  const now = Date.UTC(2026, 9, 14, 12, 0);
  database.prepare(`INSERT INTO sh_official_news_monitor_state
    (id,last_check_at,last_success_at,last_error,updated_at) VALUES (?,?,?,?,?)`)
    .run('official-news:nogizaka46smej', now, now, null, now);
  assert.deepEqual(await nogizakaNewsDueState(env, now), {
    newsCheckDue: false, stationProbeDue: false,
  });
  await saveAnnouncement(env, {
    newsId: 'news-4',
    href: 'https://www.nogizaka46.com/s/n46/news/detail/news-4',
    publishedDate: null,
    title: 'Stationhead announcement',
    eventName: 'Stationhead announcement',
    text: 'Stationhead',
  }, now + 60_000, now);
  assert.deepEqual(await nogizakaNewsDueState(env, now + 60_000), {
    newsCheckDue: false, stationProbeDue: true,
  });
  database.close();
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
  assert.deepEqual(await nogizakaNewsDueState(env, now), {
    newsCheckDue: false, stationProbeDue: false,
  });
});
