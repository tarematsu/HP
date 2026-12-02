import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { articleLinks, scheduleTimes } from '../src/official-news-html.js';

test('official news links keep current query parameters while extracting the news id', () => {
  const html = `<a href="/s/s46/news/detail/R00621?ima=0000&link=ROBO004">
    ROCK IN JAPAN FESTIVAL 2026 セットリストのStationheadリスニングパーティー開催決定！
  </a>`;

  assert.deepEqual(articleLinks(html, 20), [{
    newsId: 'R00621',
    href: 'https://sakurazaka46.com/s/s46/news/detail/R00621?ima=0000&link=ROBO004',
    listTitle: 'ROCK IN JAPAN FESTIVAL 2026 セットリストのStationheadリスニングパーティー開催決定！',
  }]);
});

test('the 2026-09-21 Stationhead announcement resolves to 11:45 JST', () => {
  assert.deepEqual(
    scheduleTimes('■リスニングパーティー開催スケジュール 2026年9月21日(月)11時45分頃から', 2026, '2026-09-20'),
    [Date.UTC(2026, 8, 21, 2, 45)],
  );
});

test('dotted month-day Stationhead schedules resolve every listed JST time', () => {
  const text = [
    '11.27(金)21:00-　9th Single BACKS LIVE!!',
    '11.30(月)21:00-　10th Single BACKS LIVE!!',
    '12.3(木)22:00-　11th Single BACKS LIVE!!',
    '12.8(火)21:00-　13th Single BACKS LIVE!!',
    '12.10(木)21:00-　14th Single BACKS LIVE!!',
    '12.14(月)21:00-　15th Single BACKS LIVE!!',
    '12.17(木)21:00-　16th Single BACKS LIVE!!',
  ].join(' ');

  assert.deepEqual(scheduleTimes(text, 2026, '2026-11-16'), [
    Date.UTC(2026, 10, 27, 12, 0),
    Date.UTC(2026, 10, 30, 12, 0),
    Date.UTC(2026, 11, 3, 13, 0),
    Date.UTC(2026, 11, 8, 12, 0),
    Date.UTC(2026, 11, 10, 12, 0),
    Date.UTC(2026, 11, 14, 12, 0),
    Date.UTC(2026, 11, 17, 12, 0),
  ]);
});

test('year-qualified dotted schedules are parsed without requiring Japanese date markers', () => {
  assert.deepEqual(scheduleTimes('2026.12.3(木)22:00-', 2025), [
    Date.UTC(2026, 11, 3, 13, 0),
  ]);
});

test('production scans multiple recent article bodies instead of only the newest one', () => {
  const wrangler = readFileSync(new URL('../wrangler.sakurazaka46jp.jsonc', import.meta.url), 'utf8');
  assert.match(wrangler, /"OFFICIAL_NEWS_BODY_SCAN_COUNT"\s*:\s*5/);
});
