import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const sourcePath = new URL('../../native/src/twivideo_collector.cpp', import.meta.url);
const nativeSource = readFileSync(sourcePath, 'utf8');
const cloudSourcePath = new URL('../../native/src/cloud_client.cpp', import.meta.url);
const cloudSource = readFileSync(cloudSourcePath, 'utf8');
const appSourcePath = new URL('../../native/src/app.cpp', import.meta.url);
const appSource = readFileSync(appSourcePath, 'utf8');
const workerSource = readFileSync(new URL('../../cloud/src/unified_worker.js', import.meta.url), 'utf8');
const scriptChunks = [...nativeSource.matchAll(/value \+= LR"JS\(([\s\S]*?)\)JS";/g)].map(match => match[1]);
const collectionScript = scriptChunks.join('');
assert.ok(scriptChunks.length >= 2, 'native collector script must be split into compiler-safe literals');

test('native TwiVideo collector collects API URLs without browser-side redirect requests', async () => {
  const apiUrl = 'https://twivideo.net/api/video.php?id=4460434';
  const fetched = [];
  let posted = '';

  const document = {
    documentElement: { innerHTML: '', style: {}, scrollHeight: 1000, clientHeight: 800, scrollTop: 0, dispatchEvent() {} },
    body: { style: {} },
    head: { appendChild() {} },
    scripts: [],
    querySelector() { return null; },
    addEventListener() {},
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
    location: { href: 'https://twivideo.net/?trending', search: '?trending' },
    window: { scrollTo() {} },
    getComputedStyle() { return { overflowY: 'auto' }; },
    performance: { getEntriesByType() { return []; } },
    MutationObserver: class { observe() {} disconnect() {} },
    URL,
    Event: class {},
    setTimeout(callback) { callback(); return 1; },
    fetch: async url => { fetched.push(String(url)); throw new Error('browser must not resolve cross-origin API redirects'); },
    chrome: { webview: { postMessage(value) { posted = value; } } }
  };

  await vm.runInNewContext(collectionScript, context);
  const result = JSON.parse(posted);
  assert.deepEqual(fetched, []);
  assert.equal(result.apiUrlCount, 1);
  assert.equal(result.attempted, 0);
  assert.equal(result.resolvedPages, 0);
  assert.equal(result.failedPages, 0);
  assert.ok(result.apiUrls.includes(apiUrl));
  assert.ok(nativeSource.includes('WinHttpSendRequest(request, headers'));
  assert.ok(nativeSource.includes('WinHttpOpenRequest(connection, L"GET"'));
  assert.ok(nativeSource.includes('StartApiRedirectResolution(UnixMillis())'));
  assert.ok(nativeSource.includes('all three pages collected; starting native GET redirect resolution'));
  assert.doesNotMatch(workerSource, /resolveTwivideoApiRedirects|twivideo_redirects/);
  assert.doesNotMatch(workerSource, /fetch\([^)]*apiUrl/i);
});

test('native TwiVideo collector retains the tested userscript extraction surfaces', () => {
  for (const marker of [
    '[data-url], [data-src], [data-href], [onclick]',
    'document.scripts',
    'og:video:secure_url',
    'twitter:player:stream',
    'data-playlist',
    'findLoadMoreControl',
    'apiUrls:apiLinks.slice(0,50)',
    'StartApiRedirectResolution(UnixMillis())',
    'ResolveTwivideoApiRedirect',
    'WINHTTP_QUERY_LOCATION',
    'WINHTTP_OPTION_REDIRECT_POLICY_NEVER',
    'Range: bytes=0-0',
    'INTERNET_DEFAULT_HTTPS_PORT',
    'all three pages collected; starting native GET redirect resolution',
    'ImportTwivideoUrls(urls)',
    'scrollPageToBottom',
    'getScrollableTargets',
    'scrollSteps',
    'CreateCollectionHostWindow',
    'collectionHostWindow_',
    'put_IsScriptEnabled(TRUE)',
    'AddWebResourceRequestedFilter',
    'COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE',
    'all image requests and known ad-network resources blocked',
    'ExecuteScript request accepted'
  ]) {
    assert.ok(nativeSource.includes(marker), 'missing extraction feature: ' + marker);
  }
  assert.doesNotMatch(collectionScript, /\.click\(\)/);
  assert.match(nativeSource, /collectionHostWindow_ = CreateCollectionHostWindow\(window_, RECT\{0, 0, 1, 1\}\)/);
  assert.match(collectionScript, /mutationCount: domMutationCount/);
  assert.match(nativeSource, /controller_->put_Bounds\(localBounds\)/);
  assert.match(nativeSource, /CreateCoreWebView2ControllerWithOptions\(\s*collectionHostWindow_/);
  assert.match(nativeSource, /controller_->put_IsVisible\(FALSE\)/);
  assert.match(nativeSource, /SetStatus\(L"収集完了/);
  assert.match(nativeSource, /10LL \* 60LL \* 1000LL/);
  assert.match(nativeSource, /type:'progress'/);
  assert.match(appSource, /RegisterTwivideoStatusWindowClass/);
  assert.match(appSource, /UpdateTwivideoStatus/);
  assert.match(collectionScript, /async function scrollPageToBottom/);
  assert.match(collectionScript, /await scrollPageToBottom\(\)/);
  assert.match(collectionScript, /mutationCount > before\.mutationCount/);
  assert.match(collectionScript, /buttonLabels:getVisibleButtonLabels/);
  assert.match(nativeSource, /kMobileViewportWidth = 480/);
  assert.match(nativeSource, /kMobileViewportHeight = 1040/);
  assert.match(nativeSource, /deviceScaleFactor.{0,12}3/);
  assert.match(nativeSource, /Emulation\.setDeviceMetricsOverride/);
  assert.match(nativeSource, /failedPages/);
  assert.match(nativeSource, /twivideo-collector\.log/);
});

test('native TwiVideo collection runs hidden in the background and visits all three pages', () => {
  const trendingIndex = nativeSource.indexOf('L"https://twivideo.net/?trending"');
  const rankingIndex = nativeSource.indexOf('L"https://twivideo.net/?ranking"');
  const likeIndex = nativeSource.indexOf('L"https://twivideo.net/?like"');
  assert.ok(trendingIndex >= 0 && rankingIndex > trendingIndex && likeIndex > rankingIndex, 'trending, ranking and like pages must be collected in order');
  assert.ok(nativeSource.includes('pageIndex_ + 1 < kCollectionUrls.size()'));
  assert.ok(nativeSource.includes('all three pages completed'));
  assert.ok(nativeSource.includes('L"https://twivideo.net/?like"'));
  assert.doesNotMatch(nativeSource, /ImportTwivideoUrls\(urls,\s*apiUrls\)/);
  assert.doesNotMatch(nativeSource, /kDailyIntervalMs|kRetryIntervalMs|AlreadySucceededToday|ScheduleNext/);
  assert.doesNotMatch(appSource, /kTwivideoForegroundTestMode/);
  assert.ok(appSource.includes('twivideoCollector_->SetBounds(workspaceBounds_)'));
});


test('native TwiVideo import sends only final URLs and never probes file metadata', () => {
  assert.doesNotMatch(cloudSource, /ProbeTwivideoContentLength|WINHTTP_QUERY_CONTENT_LENGTH|Content-Duration/);
  assert.doesNotMatch(cloudSource, /ProcessTwivideoMetadataTasks|twivideo-metadata-tasks|nativeProbeComplete/);
  assert.doesNotMatch(cloudSource, /body \+= "\],\\"metadata\\":\["/);
  assert.match(cloudSource, /body \+= "\]\}"/);
  assert.match(cloudSource, /body \+= WideToUtf8\(JsonQuote\(url\)\)/);
  assert.ok(workerSource.includes('const importUrls = [...new Set(body.urls)]'));
});
