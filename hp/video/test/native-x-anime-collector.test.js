import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const rawSource = readFileSync(
  new URL('../../native/src/renderer_panels/media_x_anime_collector.inc', import.meta.url), 'utf8');
const chunks = [...rawSource.matchAll(/LR"JS\(([\s\S]*?)\)JS"/g)]
  .map(([, chunk]) => chunk);
const source = chunks.join('');
// MSVC rejects a single wide string literal over ~16 KB (error C2026),
// which silently blocked the native release build; keep chunks bounded.
for (const chunk of chunks) assert.ok(chunk.length <= 8000, `raw JS chunk too big: ${chunk.length}`);

const videoUrl = index => `https://video.twimg.com/ext_tw_video/${index}/pu/vid/avc1/1280x720/a.mp4`;

function makeVideo(url, article = null) {
  return {
    currentSrc: url,
    src: '',
    querySelectorAll: () => [],
    closest: () => article
  };
}

function makeArticle(videos, repost = false) {
  const article = {
    querySelector: selector => (selector === '[data-testid="socialContext"]' && repost
      ? { textContent: 'Someone reposted' } : null),
    querySelectorAll: selector => (selector === 'video' ? videos : [])
  };
  for (const video of videos) video.closest = () => article;
  return article;
}

async function runCollector({ articles = [], videos = [], saved = {}, scrollHeight = 1000, apiPayload = null, perfEntries = [], scrollStuck = false } = {}) {
  let now = 0;
  const timers = [];
  const messages = [];
  const events = [];
  const storage = new Map([['homepanel:x-anime-media:v2', JSON.stringify(saved)]]);
  const windowObject = {
    scrollY: 0,
    scrollTo: () => { windowObject.scrollY = 0; },
    scrollBy: ({ top }) => { if (!scrollStuck) windowObject.scrollY += top; },
    fetch: async () => ({
      clone: () => ({ text: async () => apiPayload || '{}' })
    }),
    chrome: {
      webview: {
        postMessage: message => {
          messages.push(message);
          events.push(`message:${message.type}`);
        }
      }
    }
  };
  const context = vm.createContext({
    window: windowObject,
    document: {
      documentElement: { scrollHeight },
      querySelectorAll: selector => {
        if (selector === 'article[data-testid="tweet"]') return articles;
        if (selector === 'video') return videos;
        return [];
      }
    },
    location: {
      hostname: 'x.com',
      pathname: '/KaiyoYagi/media',
      search: '?homepanel=startup',
      href: 'https://x.com/KaiyoYagi/media?homepanel=startup',
      assign: url => { events.push(`assign:${url}`); }
    },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => {
        storage.set(key, value);
        events.push('storage');
      }
    },
    innerHeight: 1000,
    performance: { getEntriesByType: () => perfEntries },
    setTimeout: (callback, ms) => { timers.push({ at: now + ms, callback }); },
    Date: { now: () => now },
    URL
  });
  vm.runInContext(source, context);
  if (apiPayload) {
    await windowObject.fetch('https://x.com/i/api/graphql/abc/UserMedia');
    await new Promise(resolve => setImmediate(resolve));
  }
  for (let step = 0; step < 10000 && timers.length; step++) {
    timers.sort((a, b) => a.at - b.at);
    const timer = timers.shift();
    now = Math.max(now, timer.at);
    timer.callback();
    await new Promise(resolve => setImmediate(resolve));
  }
  return {
    messages,
    events,
    saved: JSON.parse(storage.get('homepanel:x-anime-media:v2') || '{}'),
    runtime: windowObject.__homePanelXAnimeCollector,
    elapsed: now
  };
}

test('collector scans grid videos without articles, skips reposts, and reports status', async () => {
  const gridVideos = Array.from({ length: 90 }, (_, index) => makeVideo(videoUrl(index)));
  const repostVideo = makeVideo(videoUrl(999));
  const repostArticle = makeArticle([repostVideo], true);
  const result = await runCollector({
    articles: [repostArticle],
    videos: [...gridVideos, repostVideo, gridVideos[0]]
  });

  const media = result.messages.filter(message => message.type === 'homepanel-x-anime-media');
  assert.equal(media.reduce((sum, message) => sum + message.urls.length, 0), 90);
  assert.ok(!media.some(message => message.urls.includes(videoUrl(999))));
  // Seen state persists right after the first 80-URL batch, before the
  // final status message, so a crash mid-scroll keeps progress.
  const firstMedia = result.events.indexOf('message:homepanel-x-anime-media');
  assert.equal(result.events[firstMedia + 1], 'storage');
  assert.ok(result.events.lastIndexOf('storage')
    < result.events.indexOf('message:homepanel-x-anime-status'));

  const status = result.messages.at(-1);
  assert.equal(status.type, 'homepanel-x-anime-status');
  assert.equal(status.result, 'complete');
  assert.equal(status.discovered, 90);
  assert.equal(status.sentCount, 90);
  assert.ok(status.scannedPosts > 0);
  assert.equal(result.saved.backfillComplete, true);
  assert.equal(result.saved.lastDiscovered, 90);
  assert.equal(result.saved.urls.length, 90);
  assert.equal(result.runtime.result, 'complete');
});

test('collector stops with no-content instead of completing an empty page', async () => {
  const result = await runCollector({ scrollHeight: 1000000 });
  const status = result.messages.at(-1);
  assert.equal(status.type, 'homepanel-x-anime-status');
  assert.equal(status.result, 'no-content');
  assert.equal(status.discovered, 0);
  assert.equal(status.sentCount, 0);
  assert.notEqual(result.saved.backfillComplete, true);
  assert.ok(result.elapsed >= 8000 && result.elapsed < 20000);
});

test('collector exits early with complete-known when screens show only known items', async () => {
  const known = Array.from({ length: 5 }, (_, index) => videoUrl(index));
  const result = await runCollector({
    videos: known.map(url => makeVideo(url)),
    saved: { urls: known, backfillComplete: true, lastDiscovered: 5 },
    scrollHeight: 1000000
  });
  const status = result.messages.at(-1);
  assert.equal(status.result, 'complete-known');
  assert.equal(status.discovered, 5);
  assert.equal(status.sentCount, 0);
  assert.equal(result.saved.backfillComplete, true);
  assert.equal(result.saved.lastDiscovered, 5);
  // 6 empty screens at ~850ms each, inside the 10-second deadline.
  assert.ok(result.elapsed < 20000);
});

test('collector stops idle-complete when scrolling stops producing updates', async () => {
  const result = await runCollector({
    videos: [makeVideo(videoUrl(1))],
    scrollHeight: 1000000,
    scrollStuck: true
  });
  const status = result.messages.at(-1);
  assert.equal(status.result, 'idle-complete');
  assert.equal(status.discovered, 1);
  assert.equal(status.sentCount, 1);
  // Stuck mid-page is not a completed backfill.
  assert.notEqual(result.saved.backfillComplete, true);
  // 6 idle checks at ~850ms each, inside the 10-second deadline.
  assert.ok(result.elapsed < 20000);
});

test('collector keeps a deadline margin inside the native phase', () => {
  assert.match(source, /startedAt \+ 10000/);
  assert.doesNotMatch(source, /1200000|540000/);
  // After 10 seconds it hands over to the Following like automation.
  assert.match(source, /x\.com\/home\?homepanel=startup-like/);
  assert.match(source, /querySelectorAll\('video'\)/);
  assert.match(source, /homepanel-x-anime-status/);
});

test('collector extracts MP4 variants from GraphQL payloads when DOM only has blob URLs', async () => {
  const blobVideo = makeVideo('blob:https://x.com/1234');
  const tweet = (userId, url, extra = {}) => ({
    result: {
      legacy: {
        user_id_str: userId,
        ...extra,
        extended_entities: { media: [{ video_info: { variants: [
          { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/ext_tw_video/1/pu/pl/a.m3u8' },
          { content_type: 'video/mp4', bitrate: 832000, url: videoUrl(1) },
          { content_type: 'video/mp4', bitrate: 2176000, url }
        ] } }] }
      }
    }
  });
  const payload = JSON.stringify({
    data: {
      user: { result: { rest_id: '42', legacy: { screen_name: 'KaiyoYagi' } } },
      entries: [
        tweet('42', videoUrl(2)),
        tweet('99', videoUrl(3)),
        tweet('42', videoUrl(4), { retweeted_status_id_str: '9' })
      ]
    }
  });
  const result = await runCollector({
    videos: [blobVideo],
    apiPayload: payload,
    perfEntries: [
      { name: videoUrl(5) },
      { name: 'https://video.twimg.com/ext_tw_video/6/pu/vid/avc1/720x720/seg-1.m4s' },
      { name: 'https://video.twimg.com/amplify_video/7/vid/avc1/0/0/720x408/init.mp4' },
      { name: 'https://video.twimg.com/amplify_video/7/aud/mp4a/0/0/128000/init.mp4' }
    ]
  });
  const media = result.messages.filter(message => message.type === 'homepanel-x-anime-media');
  const urls = media.flatMap(message => message.urls);
  // Highest-bitrate MP4 of the owner's tweet plus the loaded MP4 resource;
  // other authors, retweets, HLS playlists and segments are excluded.
  assert.deepEqual(urls.sort(), [videoUrl(2), videoUrl(5)].sort());
  const status = result.messages.at(-1);
  assert.equal(status.result, 'complete');
  assert.equal(status.apiDiscovered, 1);
  assert.equal(status.perfDiscovered, 1);
});
