# ニュース (offline Yahoo!ニュース viewer)

Separate Android app that prefetches Yahoo!ニュース categories
（主要/国内/国際/経済/エンタメ/スポーツ/IT/科学/ライフ/地域 RSS feeds,
cached per category; tapping a tab fetches that category)
(headlines, article body, lead image, best-effort comments, video URL)
and caches them locally for offline viewing.

- Manual refresh button; auto-refresh on launch when cache is >3h old;
  periodic 6h background refresh via JobScheduler (persisted, boot-safe).
- Cache: `files/news/articles.json` + `files/news/img/`; articles older
  than 30 days / beyond 300 items and unreferenced images are deleted.
- Video files are not downloaded; the video URL + thumbnail are stored
  and opened online.
- UI mimics the Yahoo!ニュース original (white list, red accent,
  category tabs, comment counts on list/detail). No "original article"
  button.
- Comments: the top 50 recommended-order comments per article are
  prefetched at refresh (10 per page, up to 5 pages) with the total
  comment count when exposed; the article-bottom "コメント追加取得"
  button fetches 50 more at a time online and caches them. Extraction
  reads window.__PRELOADED_STATE__ -> commentFull.userCommentList
  (verified against live pages); articles whose feed entry has no
  <comments> URL have comments disabled and are marked as such.
- No official Yahoo API is used; RSS + article HTML parsing, so page
  structure changes may require parser updates.
- Self-update (repository-managed, like the native app): on launch the app
  fetches `update-manifest.json` from this repo via raw.githubusercontent.com;
  if its versionCode is newer, it auto-downloads `dist/News.apk`, verifies
  sha256, and prompts the system installer (Android requires user confirm;
  first time also requires allowing installs from this app). Release flow:
  bump versionCode/versionName in `app/build.gradle`, run
  `./publish-update.sh` (rebuilds `dist/News.apk` + manifest), push main.
- Back button: article detail -> back to list; on the top list screen it
  exits the app.
- Layout regression test (Robolectric, JVM): `app/src/test/.../
  MainActivityLayoutTest` measure/layouts the list screen at 1080x2200
  and asserts category tabs, status line, bottom nav and a cached
  article row are on-screen (also with an empty cache). Run
  `./run-layout-test.sh` before publishing (manual aapt2/javac/JUnit
  pipeline because the Gradle daemon OOMs on the VM; the same test
  also runs via Gradle `:app:testDebugUnitTest` where Gradle works).
