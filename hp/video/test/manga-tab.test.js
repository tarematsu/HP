import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app-resilient.js', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
const activity = readFileSync(
  new URL('../../android-player/app/src/main/java/com/tarematsu/videoscraper/MainActivity.java', import.meta.url),
  'utf8',
);

test('NG is leftmost; manga tabs 1/2/3/4 sit right of anime', () => { // manga4-v1
  const anime = html.indexOf('data-orientation="anime"');
  const ng = html.indexOf('id="blockButton"');
  const vertical = html.indexOf('data-orientation="vertical"');
  assert.ok(ng > -1 && ng < vertical, 'NG leftmost');
  assert.match(html, /data-orientation="vertical-past"[^>]*>旧縦</);
  assert.match(html, /data-orientation="horizontal-past"[^>]*>旧横</);
  assert.doesNotMatch(html, /過去縦|過去横/);
  assert.match(html, /data-orientation="anime"[^>]*>ア</);
  assert.doesNotMatch(html, />アニメ</);
  // NG: plain big button, no speech bubble.
  assert.match(styles, /#blockButton \{[\s\S]*?min-width: 84px/);
  assert.doesNotMatch(styles, /#blockButton::after/);
  assert.match(html, /&nbsp;&nbsp;NG&nbsp;&nbsp;/);
  assert.match(html, /data-orientation="anime"[^>]*>ア</);
  assert.doesNotMatch(html, />アニメ</);
  // NG: plain big button, no speech bubble.
  assert.match(styles, /#blockButton \{[\s\S]*?min-width: 84px/);
  assert.doesNotMatch(styles, /#blockButton::after/);
  assert.match(html, /&nbsp;&nbsp;NG&nbsp;&nbsp;/);
  assert.match(html, /data-orientation="anime"[^>]*>ア</);
  assert.doesNotMatch(html, />アニメ</);
  // NG: plain big button, no speech bubble.
  assert.match(styles, /#blockButton \{[\s\S]*?min-width: 84px/);
  assert.doesNotMatch(styles, /#blockButton::after/);
  assert.match(html, /&nbsp;&nbsp;NG&nbsp;&nbsp;/);
  assert.match(html, /data-orientation="anime"[^>]*>ア</);
  assert.doesNotMatch(html, />アニメ</);
  // NG: plain big button, no speech bubble.
  assert.match(styles, /#blockButton \{[\s\S]*?min-width: 84px/);
  assert.doesNotMatch(styles, /#blockButton::after/);
  assert.match(html, /&nbsp;&nbsp;NG&nbsp;&nbsp;/);
  let previous = anime;
  for (const page of [1, 2, 3, 4]) {
    const at = html.indexOf(`data-manga="${page}"`);
    assert.ok(at > previous, `manga${page} order`);
    assert.match(html, new RegExp(`data-manga="${page}"[^>]*>漫${page}<`));
    previous = at;
  }
});

test('manga2/3/4 urls and bridge page routing', () => {
  assert.match(app, /mangalear\.blog/);
  assert.match(app, /momon-ga\.la\/popularity/);
  assert.match(app, /hitomi\.la\/popular\/week-all/);
  assert.match(app, /bridge\?\.openMangaPage/);
  assert.match(activity, /public void openMangaPage\(int page\)/);
  assert.match(activity, /"mangalear\.blog"/);
  assert.match(activity, /"momon-ga\.la"/);
  assert.match(activity, /"hitomi\.la"/);
});

test('manga2 scroll redirect is blocked, same-site allowed', () => {
  assert.match(activity, /MANGA2_GUARD_JS/);
  assert.match(activity, /window\.open=function\(\)\{return null\}/);
  assert.match(activity, /isForMainFrame\(\)/);
  assert.match(activity, /host\.endsWith\("\." \+ allowed\)/);
});

test('opening a manga page destroys the previous manga WebView', () => {
  assert.match(activity, /destroyMangaView\(\);\s*mangaPage = page;/);
});

test('playback memory care: one next video buffered, offscreen release', () => {
  assert.match(html, /preload="none"/);
  assert.doesNotMatch(html, /preload="auto"/);
  assert.match(app, /video\.preload = preloadOnly && PRELOAD_BUFFER_SECONDS === 0\s*\? 'metadata' : 'auto';/);
  assert.match(app, /slot !== state\.activeSlot\) resetSlot\(slot\)/);
});

test('web falls back to opening the site, APK uses the native bridge', () => {
  assert.match(app, /bridge\?\.openMangaPage/);
  assert.match(app, /nhentai\.net\/language\/japanese\/\?sort=popular-week/);
  assert.match(app, /window\.open\([^)]*'_blank', 'noopener'\)/);
});

test('APK injects manga layout and restricts navigation to nhentai', () => {
  assert.match(activity, /public void openManga\(\)/);
  assert.match(activity, /MANGA_INJECT_JS/);
  assert.match(activity, /index-container\{display:grid/);
  assert.match(activity, /#image-container img\{width:100vw/);
  assert.match(activity, /"nhentai\.net"/);
  assert.match(activity, /mangaView\.canGoBack\(\)/);
});

test('manga keeps cache/cookies but leaves no history', () => {
  assert.match(activity, /setCacheMode\(WebSettings\.LOAD_DEFAULT\)/);
  assert.match(activity, /setAcceptThirdPartyCookies\(view, true\)/);
  assert.match(activity, /clearHistory\(\)/);
  assert.doesNotMatch(activity, /clearCache\(true\)/);
  assert.doesNotMatch(activity, /clearMangaCookies/);
  assert.doesNotMatch(activity, /removeAllCookies/);
});

test('bridge openManga does not recurse into itself', () => {
  // Regression: runOnUiThread(() -> openManga()) inside NativeBridge
  // re-invoked the bridge method forever, flooding the main thread.
  assert.match(activity, /MainActivity\.this\.showManga\(1\)/);
  assert.doesNotMatch(activity, /runOnUiThread\(\(\) -> openManga\(\)\)/);
  // Manga WebView is created lazily on open (and loaded), not eagerly.
  assert.doesNotMatch(activity, /mangaView = createMangaView\(\);\s*mangaView\.setVisibility/);
});

test('opening manga pauses playback and mutes sound', () => {
  assert.match(app, /pausePlaybackForManga\(\);\s*if \(typeof bridge\?\.openMangaPage/);
  assert.match(app, /function pausePlaybackForManga\(\) \{\s*cancelPreloadTimer\(\);\s*resetSoundOff\(\);/);
  assert.match(activity, /querySelectorAll\('video,audio'\)\.forEach\(v=>\{v\.muted=true;v\.pause\(\)\}\)/);
});

test('filter menu fits narrow portrait so all manga tabs show', () => {
  assert.match(styles, /#orientationFilter \{[\s\S]*?overflow-x: auto/);
  // Portrait keeps the time display and pushes tabs to the right.
  assert.doesNotMatch(styles, /#timeDisplay \{ display: none; \}/);
  assert.match(styles, /@media \(max-width: 560px\) \{[\s\S]*?\.controlSpacer \{ flex: 1 1 2px; min-width: 2px; \}/);
  assert.match(styles, /#orientationFilter \{ margin-left: auto; \}/);
  assert.match(html, /styles\.css\?v=/);
});

test('manga pages show bottom-right tab switcher overlay', () => {
  assert.match(activity, /showMangaTabBar\(page\)/);
  // NG is hidden while on manga tabs.
  assert.match(activity, /"縦", "横", "ア", "漫1", "漫2", "漫3", "漫4"/);
  assert.doesNotMatch(activity, /"漫4", "NG"/);
  assert.match(activity, /Gravity\.BOTTOM \| Gravity\.END/);
  assert.match(activity, /index - 2 == currentPage/);
  // Switching manga destroys previous WebView; player tabs close manga
  // and drive the web filter menu.
  assert.match(activity, /showManga\(index - 2\)/);
  assert.match(activity, /data-orientation=/);
  assert.match(activity, /removeMangaTabBar\(\);\s*if \(mangaView == null\) return;/);
});

test('manga tab overlay is small, semi-transparent, and auto-hides', () => {
  assert.match(activity, /bar\.setBackgroundColor\(0x66111111\)/);
  assert.match(activity, /tab\.setTextSize\(11\)/);
  assert.match(activity, /postDelayed\(hideMangaTabBar, 3500\)/);
  assert.match(activity, /animate\(\)\.alpha\(0f\)/);
  // Faint edge handle re-shows the bar; cleanup removes both views.
  assert.match(activity, /handle\.setOnClickListener\(v -> revealMangaTabBar\(\)\)/);
  assert.match(activity, /mangaTabBar\.removeCallbacks\(hideMangaTabBar\)/);
  assert.match(activity, /mangaTabHandle = null;/);
});

test('manga tab survives pause/trim/auth instead of bouncing to video', () => {
  // onPause keeps the manga WebView (privacy overlay covers it).
  assert.doesNotMatch(activity, /destroyMangaView\(\);\s*super\.onPause/);
  assert.match(activity, /mangaView\.clearHistory\(\);\s*mangaView\.onPause\(\);/);
  // Trim only destroys manga while backgrounded.
  assert.match(activity, /if \(!foreground\) destroyMangaView\(\);/);
  // Auth return restores the manga page; player URL loads only once.
  assert.match(activity, /if \(mangaPage >= 1\) \{\s*restoreMangaAfterAuth\(\);/);
  assert.match(activity, /if \(!playerLoaded\) loadConfiguredUrl\(\);/);
  // Renderer death reopens the same manga page; tab bar stays on top.
  assert.match(activity, /v\.post\(\(\) -> showManga\(target\)\)/);
  assert.match(activity, /bringMangaTabBarToFront\(\);/);
  // Explicit close clears the remembered manga page.
  assert.match(activity, /private void closeManga\(\) \{\s*mangaPage = 0;/);
});

test('novel tab sits right of manga4', () => {
  const manga4 = html.indexOf('data-manga="4"');
  const novel = html.indexOf('data-novel');
  assert.ok(novel > manga4, 'novel order');
  assert.match(html, /data-novel[^>]*>小説</);
  assert.match(app, /bridge\?\.openNovel/);
  assert.match(app, /noc\.syosetu\.com/);
});
