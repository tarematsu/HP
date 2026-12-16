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
const scriptChunks = [...nativeSource.matchAll(/value \+= LR"JS\(([\s\S]*?)\)JS";/g)].map(match => match[1]);
const collectionScript = scriptChunks.join('');
assert.ok(scriptChunks.length >= 2, 'native collector script must be split into compiler-safe literals');

test('native TwiVideo collector forwards API URLs for server-side redirect resolution', async () => {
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
});

test('native TwiVideo collector retains the tested userscript extraction surfaces', () => {
  for (const marker of [
    '[data-url], [data-src], [data-href], [onclick]',
    'document.scripts',
    'og:video:secure_url',
    'twitter:player:stream',
    'data-playlist',
    'findLoadMoreControl',
    'apiUrls:apiLinks.slice(0,80)',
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
  assert.match(nativeSource, /collectionHostWindow_ = CreateCollectionHostWindow\(window_, bounds_/);
  assert.match(collectionScript, /mutationCount: domMutationCount/);
  assert.match(nativeSource, /controller_->put_Bounds\(localBounds\)/);
  assert.match(nativeSource, /CreateCoreWebView2ControllerWithOptions\(\s*collectionHostWindow_/);
  assert.match(nativeSource, /SetWindowPos\(host, HWND_TOP/);
  assert.match(collectionScript, /async function scrollPageToBottom/);
  assert.match(collectionScript, /await scrollPageToBottom\(\)/);
  assert.match(collectionScript, /mutationCount > before\.mutationCount/);
  assert.match(collectionScript, /buttonLabels:getVisibleButtonLabels/);
  assert.match(nativeSource, /kMobileViewportWidth = 480/);
  assert.match(nativeSource, /kMobileViewportHeight = 1040/);
  assert.match(nativeSource, /deviceScaleFactor.{0,12}3/);
  assert.match(nativeSource, /Emulation\.setDeviceMetricsOverride/);
  assert.match(nativeSource, /std::wregex resolutionPattern/);
  assert.match(nativeSource, /std::wregex mediaIdPattern/);
  assert.match(nativeSource, /std::wregex apiIdPattern/);
  assert.match(nativeSource, /analysisState.*pending/);
  assert.match(nativeSource, /failedPages/);
  assert.match(nativeSource, /twivideo-collector\.log/);
});

test('native TwiVideo collection is foreground-only and visits both requested pages', () => {
  const trendingIndex = nativeSource.indexOf('L"https://twivideo.net/?trending"');
  const rankingIndex = nativeSource.indexOf('L"https://twivideo.net/?ranking"');
  assert.ok(trendingIndex >= 0 && rankingIndex > trendingIndex, 'trending must precede ranking');
  assert.ok(nativeSource.includes('pageIndex_ + 1 < kCollectionUrls.size()'));
  assert.ok(nativeSource.includes('all pages completed'));
  assert.doesNotMatch(nativeSource, /kDailyIntervalMs|kRetryIntervalMs|AlreadySucceededToday|ScheduleNext/);
  assert.ok(appSource.includes('kTwivideoForegroundTestMode = true'));
  assert.ok(appSource.includes('twivideoCollector_->SetBounds(workspaceBounds_)'));
});


test('native metadata worker polls bounded liveness tasks without following external redirects', () => {
  assert.match(cloudSource, /ProcessTwivideoMetadataTasks\(\)/);
  assert.match(cloudSource, /ResolveTwivideoApiRedirect\(/);
  assert.match(cloudSource, /WINHTTP_QUERY_LOCATION/);
  assert.match(cloudSource, /apiUrls\[index\]/);
  assert.match(cloudSource, /WINHTTP_OPTION_REDIRECT_POLICY_NEVER/);
  assert.match(cloudSource, /parts\.nPort != INTERNET_DEFAULT_HTTPS_PORT/);
  assert.match(cloudSource, /nativeProbeComplete/);
  assert.match(cloudSource, /Content-Duration/);
  assert.match(cloudSource, /WINHTTP_QUERY_CONTENT_LENGTH/);
});
