import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const sourcePath = new URL('../../native/src/twivideo_collector.cpp', import.meta.url);
const nativeSource = readFileSync(sourcePath, 'utf8');
const appSourcePath = new URL('../../native/src/app.cpp', import.meta.url);
const appSource = readFileSync(appSourcePath, 'utf8');
const scriptChunks = [...nativeSource.matchAll(/value \+= LR"JS\(([\s\S]*?)\)JS";/g)].map(match => match[1]);
const collectionScript = scriptChunks.join('');
assert.ok(scriptChunks.length >= 2, 'native collector script must be split into compiler-safe literals');

test('native TwiVideo collector follows API redirects and extracts detail-page video elements', async () => {
  const apiUrl = 'https://twivideo.net/api/video.php?id=4460434';
  const detailUrl = 'https://twivideo.net/video/detail/4460434';
  const mediaUrl = 'https://video.twimg.com/ext_tw_video/4460434/pu/vid/1280x720/clip.mp4?tag=12';
  const fetched = [];
  let posted = '';

  class FakeDOMParser {
    parseFromString() {
      return {
        documentElement: { innerHTML: '' },
        scripts: [],
        querySelectorAll(selector) {
          if (selector === 'meta[property="og:video"]') {
            return [{ getAttribute: name => name === 'content' ? mediaUrl : null }];
          }
          return [];
        }
      };
    }
  }

  const document = {
    documentElement: { innerHTML: '', style: {}, scrollHeight: 1000 },
    body: { style: {} },
    head: { appendChild() {} },
    scripts: [],
    querySelector() { return null; },
    createElement() { return { style: {}, parentNode: null }; },
    querySelectorAll(selector) {
      if (selector === 'a[href]') {
        return [{ getAttribute: name => name === 'href' ? apiUrl : null }];
      }
      return [];
    }
  };

  const context = {
    document,
    location: { href: 'https://twivideo.net/?trending' },
    window: { scrollTo() {} },
    getComputedStyle() { return { overflowY: 'auto' }; },
    performance: { getEntriesByType() { return []; } },
    DOMParser: FakeDOMParser,
    URL,
    setTimeout(callback) { callback(); return 1; },
    fetch: async url => {
      fetched.push(String(url));
      if (String(url) === apiUrl) {
        return {
          status: 200, ok: true, url: detailUrl,
          headers: { get() { return ''; } },
          async text() { return ''; }
        };
      }
      assert.equal(String(url), detailUrl);
      return {
        status: 200, ok: true, url: detailUrl,
        headers: { get() { return ''; } },
        async text() { return '<meta property="og:video" content="' + mediaUrl + '">'; }
      };
    },
    chrome: { webview: { postMessage(value) { posted = value; } } }
  };

  await vm.runInNewContext(collectionScript, context);
  const result = JSON.parse(posted);
  assert.deepEqual(fetched, [apiUrl, detailUrl]);
  assert.equal(result.apiUrlCount, 1);
  assert.equal(result.attempted, 1);
  assert.equal(result.resolvedPages, 1);
  assert.equal(result.failedPages, 0);
  assert.ok(result.urls.includes(mediaUrl));
});

test('native TwiVideo collector retains the tested userscript extraction surfaces', () => {
  for (const marker of [
    '[data-url], [data-src], [data-href], [onclick]',
    'document.scripts',
    'og:video:secure_url',
    'twitter:player:stream',
    'data-playlist',
    'response.url || url',
    'credentials:\'include\'',
    'findLoadMoreControl',
    'maxLoadMoreClicks',
    'getScrollableTargets',
    'scrollSteps',
    'CreateCollectionHostWindow',
    'collectionHostWindow_',
    'put_IsScriptEnabled(TRUE)',
    'AddWebResourceRequestedFilter',
    'COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE',
    'image network requests blocked',
    'ExecuteScript request accepted'
  ]) {
    assert.ok(nativeSource.includes(marker), 'missing extraction feature: ' + marker);
  }
  assert.match(nativeSource, /const maxLoadMoreClicks\s*=\s*30/);
  assert.match(nativeSource, /collectionHostWindow_ = CreateCollectionHostWindow\(window_, bounds_/);
  assert.match(collectionScript, /mutationCount: domMutationCount/);
  assert.match(nativeSource, /controller_->put_Bounds\(localBounds\)/);
  assert.match(nativeSource, /CreateCoreWebView2ControllerWithOptions\(\s*collectionHostWindow_/);
  assert.match(nativeSource, /SetWindowPos\(host, HWND_TOP/);
  assert.match(collectionScript, /async function scrollPageToBottom/);
  assert.match(collectionScript, /await scrollPageToBottom\(\)/);
  assert.match(collectionScript, /mutationCount > before\.mutationCount/);
  assert.match(collectionScript, /buttonLabels:getVisibleButtonLabels/);
  assert.match(nativeSource, /kMobileViewportWidth = 402/);
  assert.match(nativeSource, /kMobileViewportHeight = 874/);
  assert.match(nativeSource, /deviceScaleFactor.{0,12}3/);
  assert.match(nativeSource, /Emulation\.setDeviceMetricsOverride/);
  assert.match(nativeSource, /failedPages/);
  assert.match(nativeSource, /twivideo-collector\.log/);
});

test('native TwiVideo collection is foreground-only and visits both requested pages', () => {
  const trendingIndex = nativeSource.indexOf('L"https://twivideo.net/?trending"');
  const rankingIndex = nativeSource.indexOf('L"https://twivideo.net/?ranking"');
  assert.ok(trendingIndex >= 0 && rankingIndex > trendingIndex, 'trending must precede ranking');
  assert.ok(nativeSource.includes('pageIndex_ + 1 < kCollectionUrls.size()'));
  assert.ok(nativeSource.includes('both pages completed'));
  assert.doesNotMatch(nativeSource, /kDailyIntervalMs|kRetryIntervalMs|AlreadySucceededToday|ScheduleNext/);
  assert.ok(appSource.includes('kTwivideoForegroundTestMode = true'));
  assert.ok(appSource.includes('twivideoCollector_->SetBounds(workspaceBounds_)'));
});
