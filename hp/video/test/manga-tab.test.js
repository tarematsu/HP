import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app-resilient.js', import.meta.url), 'utf8');
const activity = readFileSync(
  new URL('../../android-player/app/src/main/java/com/tarematsu/videoscraper/MainActivity.java', import.meta.url),
  'utf8',
);

test('manga tab sits right of anime and before NG', () => {
  const anime = html.indexOf('data-orientation="anime"');
  const manga = html.indexOf('id="mangaButton"');
  const ng = html.indexOf('id="blockButton"');
  assert.ok(anime >= 0 && manga > anime && ng > manga);
  assert.match(html, /id="mangaButton"[^>]*>漫画</);
});

test('web falls back to opening the site, APK uses the native bridge', () => {
  assert.match(app, /bridge\?\.openManga/);
  assert.match(app, /nhentai\.net\/language\/japanese\/\?sort=popular-week/);
  assert.match(app, /window\.open\([^)]*'_blank', 'noopener'\)/);
});

test('APK injects manga layout and restricts navigation to nhentai', () => {
  assert.match(activity, /public void openManga\(\)/);
  assert.match(activity, /MANGA_INJECT_JS/);
  assert.match(activity, /index-container\{display:grid/);
  assert.match(activity, /#image-container img\{width:100vw/);
  assert.match(activity, /host\.equals\("nhentai\.net"\)/);
  assert.match(activity, /mangaView\.canGoBack\(\)/);
});

test('manga browsing leaves no history, cache, or cookies', () => {
  assert.match(activity, /setCacheMode\(WebSettings\.LOAD_NO_CACHE\)/);
  assert.match(activity, /setDomStorageEnabled\(false\)/);
  assert.match(activity, /setSaveFormData\(false\)/);
  assert.match(activity, /setAcceptThirdPartyCookies\(view, false\)/);
  assert.match(activity, /clearHistory\(\)/);
  assert.match(activity, /clearCache\(true\)/);
  assert.match(activity, /Max-Age=0/);
  assert.match(activity, /cm\.flush\(\)/);
  // Player cookies are shared via CookieManager and must not be wiped.
  assert.doesNotMatch(activity, /removeAllCookies/);
});

test('bridge openManga does not recurse into itself', () => {
  // Regression: runOnUiThread(() -> openManga()) inside NativeBridge
  // re-invoked the bridge method forever, flooding the main thread.
  assert.match(activity, /MainActivity\.this\.showManga\(\)/);
  assert.doesNotMatch(activity, /runOnUiThread\(\(\) -> openManga\(\)\)/);
  // Manga WebView is created lazily on open (and loaded), not eagerly.
  assert.doesNotMatch(activity, /mangaView = createMangaView\(\);\s*mangaView\.setVisibility/);
});
