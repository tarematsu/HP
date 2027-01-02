package com.tarematsu.news;

import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.fail;
import static org.robolectric.Shadows.shadowOf;

import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * JVM layout regression test (Robolectric): actually measure/layout
 * the list screen at a phone size and assert the chrome (category
 * tabs, status, bottom nav) and a cached article row are on-screen.
 * Guards against the blank-list / nav-off-screen bug seen on device.
 * Run before publishing: gradle :app:testDebugUnitTest
 */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class MainActivityLayoutTest {
    private static final int W = 1080;
    private static final int H = 2200;

    @Test
    public void settingsBackupEncryptRoundTrip()
            throws Exception {
        // settings-backup-v1: passphrase blob round-trips,
        // a wrong passphrase is rejected by GCM auth, and
        // the ciphertext carries no plaintext secret.
        org.json.JSONObject plain = new org.json.JSONObject();
        plain.put("v", 1);
        plain.put("createdAt", 123L);
        org.json.JSONObject pairing =
                new org.json.JSONObject();
        pairing.put("deviceId", "dev1");
        pairing.put("secret", "s3cr3t-value");
        plain.put("pairing", pairing);
        org.json.JSONObject blob = SettingsBackup.encrypt(
                "correct horse battery", plain, 100_000);
        assertFalse(blob.toString().contains("s3cr3t-value"));
        org.json.JSONObject back = SettingsBackup.decrypt(
                "correct horse battery", blob);
        assertEquals("dev1", back.getJSONObject("pairing")
                .getString("deviceId"));
        boolean rejected = false;
        try {
            SettingsBackup.decrypt("wrong passphrase!", blob);
        } catch (Exception e) {
            rejected = true;
        }
        assertTrue(rejected);
        assertFalse(SettingsBackup.passphraseOk("short"));
        assertTrue(SettingsBackup.passphraseOk(
                "0123456789"));
    }

    @Test
    public void sizedImageUrlCapsYahooCdnOnly() {
        assertEquals(
                "https://newsatcl-pctr.c.yimg.jp/t/amd-img/abc"
                        + "?w=1080",
                NewsStore.sizedImageUrl(
                        "https://newsatcl-pctr.c.yimg.jp/t/amd-img/abc"));
        assertEquals(
                "https://newsatcl-pctr.c.yimg.jp/t/amd-img/abc"
                        + "?pri=l&w=1080",
                NewsStore.sizedImageUrl(
                        "https://newsatcl-pctr.c.yimg.jp/t/amd-img/abc"
                                + "?pri=l&w=1920"));
        assertEquals("https://example.com/a.jpg",
                NewsStore.sizedImageUrl(
                        "https://example.com/a.jpg"));
    }

    @Test
    public void sizedImageUrlCapsOtherCdnHosts() {
        // X media: large/orig cap to medium (1200px);
        // medium/small and avatars at display size stay.
        assertEquals(
                "https://pbs.twimg.com/media/ABC"
                        + "?format=jpg&name=medium",
                NewsStore.sizedImageUrl(
                        "https://pbs.twimg.com/media/ABC"
                                + "?format=jpg&name=large"));
        assertEquals(
                "https://pbs.twimg.com/media/ABC.jpg:medium",
                NewsStore.sizedImageUrl(
                        "https://pbs.twimg.com/media/ABC.jpg:orig"));
        assertEquals(
                "https://pbs.twimg.com/media/ABC"
                        + "?format=jpg&name=medium",
                NewsStore.sizedImageUrl(
                        "https://pbs.twimg.com/media/ABC"
                                + "?format=jpg&name=medium"));
        assertEquals(
                "https://pbs.twimg.com/profile_images/1"
                        + "/x_200x200.jpg",
                NewsStore.sizedImageUrl(
                        "https://pbs.twimg.com/profile_images/1"
                                + "/x_400x400.jpg"));
        // imgix: unsigned explicit w caps (h scales with
        // it); signed Qiita URLs are untouchable, and a
        // w-less URL never gains one (upscale risk).
        assertEquals(
                "https://assets.imgix.net/a.jpg?w=1080&h=608",
                NewsStore.sizedImageUrl(
                        "https://assets.imgix.net/a.jpg"
                                + "?w=1920&h=1080"));
        assertEquals(
                "https://qiita-user-contents.imgix.net/x.png"
                        + "?auto=format&q=75&s=abc123",
                NewsStore.sizedImageUrl(
                        "https://qiita-user-contents.imgix.net"
                                + "/x.png?auto=format&q=75"
                                + "&s=abc123"));
        assertEquals("https://assets.imgix.net/a.jpg",
                NewsStore.sizedImageUrl(
                        "https://assets.imgix.net/a.jpg"));
        // WordPress Photon w= / resize= cap proportionally.
        assertEquals(
                "https://i0.wp.com/example.com/a.jpg"
                        + "?w=1080&ssl=1",
                NewsStore.sizedImageUrl(
                        "https://i0.wp.com/example.com/a.jpg"
                                + "?w=1600&ssl=1"));
        assertEquals(
                "https://i2.wp.com/example.com/a.jpg"
                        + "?resize=1080%2C608&ssl=1",
                NewsStore.sizedImageUrl(
                        "https://i2.wp.com/example.com/a.jpg"
                                + "?resize=1920%2C1080&ssl=1"));
        // Hatena scale proxy width/height scale together.
        assertEquals(
                "https://cdn.image.st-hatena.com/image/scale"
                        + "/abc/backend=imagemagick;height=608"
                        + ";version=1;width=1080/x.jpg",
                NewsStore.sizedImageUrl(
                        "https://cdn.image.st-hatena.com/image"
                                + "/scale/abc/backend=imagemagick"
                                + ";height=1080;version=1"
                                + ";width=1920/x.jpg"));
        // Googleusercontent original / explicit sizes cap;
        // a bare URL keeps the size the page chose.
        assertEquals(
                "https://lh3.googleusercontent.com/abc=w1080",
                NewsStore.sizedImageUrl(
                        "https://lh3.googleusercontent.com"
                                + "/abc=s0"));
        assertEquals(
                "https://lh3.googleusercontent.com/abc"
                        + "=w1080-h608-c",
                NewsStore.sizedImageUrl(
                        "https://lh3.googleusercontent.com/abc"
                                + "=w1920-h1080-c"));
        assertEquals(
                "https://lh3.googleusercontent.com/abc",
                NewsStore.sizedImageUrl(
                        "https://lh3.googleusercontent.com/abc"));
        // No sizing parameter exists (NHK / Gigazine /
        // signed Cloudinary): unchanged, transcode caps
        // these on save instead.
        assertEquals(
                "https://www3.nhk.or.jp/news/html/a.jpg",
                NewsStore.sizedImageUrl(
                        "https://www3.nhk.or.jp/news/html/a.jpg"));
        assertEquals(
                "https://res.cloudinary.com/zenn/image/fetch"
                        + "/s--sig--/c_limit%2Cw_1200/x.png",
                NewsStore.sizedImageUrl(
                        "https://res.cloudinary.com/zenn/image"
                                + "/fetch/s--sig--/c_limit%2Cw_1200"
                                + "/x.png"));
    }

    @Test
    public void imageTranscodeCapsToDisplaySize() {
        assertEquals(1080, NewsStore.imageTargetSize(
                1920, 1080)[0]);
        assertEquals(608, NewsStore.imageTargetSize(
                1920, 1080)[1]);
        // Display-size and smaller pass through untouched.
        assertEquals(800, NewsStore.imageTargetSize(800, 600)[0]);
        assertEquals(600, NewsStore.imageTargetSize(800, 600)[1]);
        // Tall screenshots cap by height, aspect kept.
        assertEquals(4096, NewsStore.imageTargetSize(
                1080, 8000)[1]);
        assertTrue(NewsStore.imageTargetSize(1080, 8000)[0]
                < 1080);
        // Oversize heavy files transcode; GIF, tiny files
        // and same-size WebP never do.
        assertTrue(NewsStore.shouldTranscodeImage(
                1920, 1080, 200 * 1024, "image/jpeg"));
        assertFalse(NewsStore.shouldTranscodeImage(
                1920, 1080, 200 * 1024, "image/gif"));
        assertFalse(NewsStore.shouldTranscodeImage(
                1920, 1080, 20 * 1024, "image/jpeg"));
        assertFalse(NewsStore.shouldTranscodeImage(
                800, 600, 200 * 1024, "image/jpeg"));
        assertTrue(NewsStore.shouldTranscodeImage(
                800, 600, 600 * 1024, "image/png"));
        assertFalse(NewsStore.shouldTranscodeImage(
                800, 600, 600 * 1024, "image/webp"));
        // Sampled decode stays near the target.
        assertEquals(2, NewsStore.transcodeSampleSize(
                4000, 3000, 1080, 810));
        assertEquals(1, NewsStore.transcodeSampleSize(
                1200, 900, 1080, 810));
        // Non-image / GIF bytes come back identical.
        byte[] gif = new byte[]{
                'G', 'I', 'F', '8', '9', 'a', 1, 0, 1, 0, 0, 0};
        assertTrue(NewsStore.transcodeImage(gif) == gif);
    }

    @Test
    public void reflectionWebViewBlocksOnlySubresources() {
        java.util.Map<String, String> none =
                java.util.Collections.emptyMap();
        // Images / CSS / fonts / media are refused...
        assertTrue(KakuyomuViewer.blockReflectionSubresource(
                "https://kakuyomu.jp/img/cover.jpg", false, none));
        assertTrue(KakuyomuViewer.blockReflectionSubresource(
                "https://cdn.example/app.css?v=3", false, none));
        assertTrue(KakuyomuViewer.blockReflectionSubresource(
                "https://cdn.example/font.woff2", false, none));
        assertTrue(KakuyomuViewer.blockReflectionSubresource(
                "https://cdn.example/noext", false,
                java.util.Collections.singletonMap(
                        "Accept", "image/webp,*/*")));
        // ...while the page, its scripts and the recording
        // traffic always pass.
        assertFalse(KakuyomuViewer.blockReflectionSubresource(
                "https://kakuyomu.jp/works/1/episodes/2",
                true, none));
        assertFalse(KakuyomuViewer.blockReflectionSubresource(
                "https://kakuyomu.jp/assets/app.js", false, none));
        assertFalse(KakuyomuViewer.blockReflectionSubresource(
                "https://kakuyomu.jp/api/record", false,
                java.util.Collections.singletonMap(
                        "Accept", "application/json")));
        assertFalse(KakuyomuViewer.blockReflectionSubresource(
                "https://kakuyomu.jp/api/beacon", false,
                java.util.Collections.singletonMap(
                        "Accept", "*/*")));
    }

    @Test
    public void xxxLockDestroysAndReattachRecreatesPlayer()
            throws Exception {
        MainActivity activity = Robolectric
                .buildActivity(MainActivity.class).create().get();
        XxxPlayer player = new XxxPlayer(activity,
                new XxxPlayer.Host() {
                    @Override
                    public void setXxxOrientation(int o) {
                    }

                    @Override
                    public void onXxxAuthCancelled() {
                    }
                });
        android.widget.FrameLayout container =
                new android.widget.FrameLayout(activity);
        java.lang.reflect.Field webViewField =
                XxxPlayer.class.getDeclaredField("webView");
        webViewField.setAccessible(true);
        player.attach(container);
        assertNotNull(webViewField.get(player));
        // Leaving XXX frees the player renderer...
        player.lock();
        assertNull(webViewField.get(player));
        assertFalse(player.isAuthenticated());
        // ...and the next entry rebuilds it (unloaded,
        // behind the overlay) for the auth gate.
        player.attach(container);
        assertNotNull(webViewField.get(player));
        player.lock();
        assertNull(webViewField.get(player));
        player.destroy();
    }

    @Test
    public void xxxBlackRecoveryRepairsAuthenticatedDesync()
            throws Exception {
        // xxx-black-v1: authenticated=true with the black
        // overlay still up (and the player unloaded) used
        // to strand XXX on a dead black screen because
        // authenticate() silently returned. It now
        // repairs the state; the recovery button exists
        // as the bounded-retry escape hatch.
        MainActivity activity = Robolectric
                .buildActivity(MainActivity.class).create().get();
        XxxPlayer player = new XxxPlayer(activity,
                new XxxPlayer.Host() {
                    @Override
                    public void setXxxOrientation(int o) {
                    }

                    @Override
                    public void onXxxAuthCancelled() {
                    }
                });
        android.widget.FrameLayout container =
                new android.widget.FrameLayout(activity);
        player.attach(container);
        java.lang.reflect.Field overlayField =
                XxxPlayer.class.getDeclaredField(
                        "privacyOverlay");
        overlayField.setAccessible(true);
        android.view.View overlay =
                (android.view.View) overlayField.get(player);
        assertEquals(android.view.View.VISIBLE,
                overlay.getVisibility());
        java.lang.reflect.Field authField =
                XxxPlayer.class.getDeclaredField(
                        "authenticated");
        authField.setAccessible(true);
        authField.setBoolean(player, true);
        player.authenticate();
        assertEquals(android.view.View.GONE,
                overlay.getVisibility());
        java.lang.reflect.Field loadedField =
                XxxPlayer.class.getDeclaredField(
                        "playerLoaded");
        loadedField.setAccessible(true);
        assertTrue(loadedField.getBoolean(player));
        try {
            XxxPlayer.class.getDeclaredField("recoveryView");
            fail("XxxPlayer must not expose a recovery button");
        } catch (NoSuchFieldException expected) {
            // The recovery button was removed.
        }
        player.lock();
        assertEquals(android.view.View.VISIBLE,
                overlay.getVisibility());
        player.destroy();
    }

    @Test
    public void prefetchTiersGateByRankAndNeverRefetchLight()
            throws Exception {
        // Yahoo: ranked top 10 full (50 comments / 10 reply
        // threads), rank 11+ light (20 / 5).
        assertEquals(50, NewsStore.yahooCommentTarget(0));
        assertEquals(50, NewsStore.yahooCommentTarget(9));
        assertEquals(20, NewsStore.yahooCommentTarget(10));
        assertEquals(20, NewsStore.yahooCommentTarget(34));
        assertEquals(10, NewsStore.yahooReplyTarget(9));
        assertEquals(5, NewsStore.yahooReplyTarget(10));
        // External: first 10 feed items enrich fully.
        assertTrue(NewsStore.externalFullEnrich(0));
        assertTrue(NewsStore.externalFullEnrich(9));
        assertFalse(NewsStore.externalFullEnrich(10));
        assertFalse(NewsStore.externalFullEnrich(29));

        // Light article that read its 2 pages is done at
        // the light target (no per-refresh refetch), but
        // promotion to the full target tops it up.
        org.json.JSONObject light = articleWithComments(
                20, 2, 10, 5);
        assertFalse(NewsStore.needsCommentPrefetch(light, 20));
        assertTrue(NewsStore.needsCommentPrefetch(light, 50));
        assertFalse(NewsStore.needsReplyPrefetch(light, 5));
        assertTrue(NewsStore.needsReplyPrefetch(light, 10));
        // Holding more than the light target (fetched while
        // ranked higher) triggers neither refetch nor
        // truncation at either tier.
        org.json.JSONObject rich = articleWithComments(
                50, 5, 10, 10);
        assertFalse(NewsStore.needsCommentPrefetch(rich, 20));
        assertFalse(NewsStore.needsCommentPrefetch(rich, 50));
        assertFalse(NewsStore.needsReplyPrefetch(rich, 5));
        assertFalse(NewsStore.needsReplyPrefetch(rich, 10));
        // Partial light fetch still completes its 2 pages,
        // and a page-capped shortfall does not loop.
        org.json.JSONObject partial = articleWithComments(
                10, 1, 0, 0);
        assertTrue(NewsStore.needsCommentPrefetch(partial, 20));
        org.json.JSONObject capped = articleWithComments(
                15, 2, 0, 0);
        assertFalse(NewsStore.needsCommentPrefetch(capped, 20));
        // Permalinks are only owed for the tier's reply
        // threads: missing ones beyond the light tier do
        // not force page re-reads until promotion.
        org.json.JSONObject noLinks = articleWithComments(
                20, 2, 10, 0);
        for (int i = 0; i < 5; i++) {
            noLinks.getJSONArray("comments").getJSONObject(i)
                    .put("permalink", "https://example.com/c" + i);
        }
        assertFalse(NewsStore.missingPermalinks(noLinks, 5));
        assertTrue(NewsStore.missingPermalinks(noLinks, 10));
        // Togetter page debt: light page 1 of 3 is owed,
        // single-page and legacy (0) caches are not.
        assertTrue(NewsStore.togetterPagesIncomplete(1, 3));
        assertTrue(NewsStore.togetterPagesIncomplete(2, 3));
        assertFalse(NewsStore.togetterPagesIncomplete(1, 1));
        assertFalse(NewsStore.togetterPagesIncomplete(4, 9));
        assertFalse(NewsStore.togetterPagesIncomplete(0, 3));
    }

    private static org.json.JSONObject articleWithComments(
            int comments, int commentPages, int replyBearing,
            int repliesFetched) throws Exception {
        org.json.JSONObject article = new org.json.JSONObject();
        org.json.JSONArray list = new org.json.JSONArray();
        for (int i = 0; i < comments; i++) {
            org.json.JSONObject c = new org.json.JSONObject();
            c.put("text", "comment " + i);
            c.put("reply", i < replyBearing ? 3 : 0);
            c.put("repliesFetched", i < repliesFetched);
            list.put(c);
        }
        article.put("comments", list);
        article.put("commentPages", commentPages);
        return article;
    }

    @Test
    public void feedCacheValidatorsGateStorageAndReuse() {
        // Storage needs a validator and no no-store;
        // no-cache still stores (always revalidated).
        assertTrue(NewsStore.shouldStoreFeedCache(
                null, "\"abc\"", null));
        assertTrue(NewsStore.shouldStoreFeedCache(
                "no-cache", null,
                "Wed, 01 Jan 2025 00:00:00 GMT"));
        assertFalse(NewsStore.shouldStoreFeedCache(
                "public, no-store", "\"abc\"", null));
        assertFalse(NewsStore.shouldStoreFeedCache(
                null, null, null));
        assertFalse(NewsStore.shouldStoreFeedCache(
                null, "", ""));
        // Reuse needs the same URL, a body and a validator.
        assertTrue(NewsStore.feedCacheUsable(
                "https://example.com/feed",
                "https://example.com/feed", "\"abc\"", "",
                "<rss/>"));
        assertFalse(NewsStore.feedCacheUsable(
                "https://example.com/other",
                "https://example.com/feed", "\"abc\"", "",
                "<rss/>"));
        assertFalse(NewsStore.feedCacheUsable(
                "https://example.com/feed",
                "https://example.com/feed", "", "", "<rss/>"));
        assertFalse(NewsStore.feedCacheUsable(
                "https://example.com/feed",
                "https://example.com/feed", "\"abc\"", "", ""));
        // 304 only counts when validators were sent.
        assertTrue(NewsStore.isNotModifiedResponse(304, true));
        assertFalse(NewsStore.isNotModifiedResponse(304, false));
        assertFalse(NewsStore.isNotModifiedResponse(200, true));
    }

    @Test
    public void listScreenRendersChromeAndArticleRow() throws Exception {
        seedCache();
        MainActivity activity =
                Robolectric.buildActivity(MainActivity.class).create().get();
        // Cache load runs on a background thread; wait for the row.
        TextView title = null;
        for (int i = 0; i < 100 && title == null; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            layout(activity);
            title = findText(activity, "テスト見出し");
            if (title == null) Thread.sleep(50);
        }
        layout(activity);

        // ニュース is Yahoo! only: no service row, no genre row.
        assertTrue("Yahoo! service row gone",
                findText(activity, "Yahoo!") == null);
        for (String genre : new String[]{"主要", "国内", "経済",
                "国際", "IT", "科学", "エンタメ"}) {
            assertTrue("genre row gone: " + genre,
                    findText(activity, genre) == null);
        }
        assertEquals(40, MainActivity.centeredTabScrollX(540, 80, 1080));
        assertEquals(0, MainActivity.centeredTabScrollX(10, 80, 1080));

        // スポーツ/ライフ/地域 categories were removed.
        assertTrue("スポーツ tab should be gone",
                findText(activity, "スポーツ") == null);
        assertTrue("ライフ tab should be gone",
                findText(activity, "ライフ") == null);
        assertTrue("地域 tab should be gone",
                findText(activity, "地域") == null);
        assertTrue("化学 tab should be gone",
                findText(activity, "化学") == null);
        // Periodic auto refresh is unmetered (Wi-Fi) only.
        android.app.job.JobScheduler scheduler = activity
                .getSystemService(android.app.job.JobScheduler.class);
        boolean unmeteredJob = false;
        for (android.app.job.JobInfo job
                : scheduler.getAllPendingJobs()) {
            if (job.getNetworkType()
                    == android.app.job.JobInfo.NETWORK_TYPE_UNMETERED) {
                unmeteredJob = true;
                // Default rhythm 3h: tick linked to 1h.
                assertTrue("periodic job tick follows rhythm",
                        job.getIntervalMillis()
                                == NewsStore.backgroundJobIntervalMs(
                                        NewsStore.syncCycleMs(3)));
            }
        }
        assertTrue("periodic job must require unmetered network",
                unmeteredJob);

        TextView status = findContaining(activity, "更新 ");
        assertNotNull("status line missing", status);
        assertOnScreen("status", status);

        // Bottom tab bar switches sources; settings gear
        // top-left, Google AI検索 search button top-right
        // (monochrome icon, not an emoji glyph).
        assertNotNull("settings gear missing",
                findByDescription(activity, "設定"));
        View aiSearch = findByDescription(activity,
                "Google AI検索");
        assertNotNull("AI search button missing", aiSearch);
        assertOnScreen("AI search button", aiSearch);
        assertTrue("AI search button should be top-right",
                topOf(aiSearch) < H / 4
                        && aiSearch.getLeft() > W / 2);
        assertTrue("search emoji should not be used",
                findText(activity, "🔍") == null);
        // ニュース is the bottom tab; Yahoo! / 5chまとめ etc. are
        // services in the row under the top bar.
        TextView home = findLastText(activity, "ニュース");
        assertNotNull("bottom nav ニュース missing", home);
        assertOnScreen("bottom nav", home);
        assertTrue("bottom nav should be at the bottom",
                bottomOf(home) > H * 3 / 4);
        for (String service : new String[]{"Yahoo!", "5chまとめ",
                "匿名", "Qiita", "Zenn", "Togetter", "Gigazine"}) {
            assertTrue("news service row gone: " + service,
                    findText(activity, service) == null);
        }

        assertTrue("note tab removed", findText(activity, "note") == null);
        assertTrue("はてブ tab removed",
                findText(activity, "はてブ") == null);
        // XXX is the rightmost bottom tab, マイホーム before it.
        assertEquals("XXX",
                MainActivity.SOURCES[MainActivity.SOURCES.length - 1]);
        assertEquals("マイホーム",
                MainActivity.SOURCES[MainActivity.SOURCES.length - 2]);
        assertEquals("LLM",
                MainActivity.SOURCES[MainActivity.SOURCES.length - 3]);
        assertNotNull("bottom nav LLM missing",
                findText(activity, "LLM"));
        assertNotNull("bottom nav カクヨム missing",
                findText(activity, "カクヨム"));
        assertNotNull("bottom nav XXX missing", findText(activity, "XXX"));
        // Every bottom tab except XXX uses a monochrome image
        // icon (content description = tab label), not a glyph.
        for (String label : new String[]{"家計簿", "天気",
                "ニュース", "メール", "カクヨム", "LLM"}) {
            assertTrue("bottom tab icon missing: " + label,
                    countByDescription(activity, label) >= 1);
        }
        assertNotNull("cached article row missing", title);
        assertOnScreen("article row", title);
        // Last-24h comment-count ranking: the 1h-old
        // 12-comment article is the hero, above the newer
        // 1-comment article (not plain newest-first).
        TextView newer = findText(activity, "新着低コメント見出し");
        assertNotNull("newer article row missing", newer);
        assertTrue("hero above newer low-comment article",
                topOf(title) < topOf(newer));
        // Image-less articles (seed image="") get the monochrome
        // newspaper placeholder in both hero and row thumbnails.
        assertTrue("placeholder icons for image-less articles",
                countByDescription(activity, "画像なし") >= 2);
        // Yahoo! is 主要 only; former genres are unsupported
        // (their cache is pruned on upgrade).
        assertTrue(NewsStore.isSupportedCategory("主要"));
        for (String genre : new String[]{"国内", "経済", "国際",
                "IT", "科学", "エンタメ"}) {
            assertFalse("genre removed: " + genre,
                    NewsStore.isSupportedCategory(genre));
        }
        // Removed-category cache is pruned on launch, and
        // the legacy single file is split per category.
        File newsDir = new File(RuntimeEnvironment
                .getApplication().getFilesDir(), "news");
        assertTrue("legacy store should be migrated away",
                !new File(newsDir, "articles.json").exists());
        StringBuilder stored = new StringBuilder();
        File[] split = new File(newsDir, "store").listFiles();
        assertNotNull("split store missing", split);
        for (File file : split) {
            if (file.getName().endsWith(".json")) {
                stored.append(new String(java.nio.file.Files
                        .readAllBytes(file.toPath()),
                        StandardCharsets.UTF_8));
            }
        }
        assertTrue("removed category cache should be pruned",
                !stored.toString().contains("スポーツ")
                        && !stored.toString().contains("化学"));
        assertTrue("kept category cache should remain",
                stored.toString().contains("テスト見出し"));
    }


    @Test
    public void llmTabKeepsInputFocusAcrossPolls()
            throws Exception {
        // 2026-12-29 report: keyboard kept flipping to
        // alphabetic in the LLM tab. Cause was the 1.5s
        // poll render stealing input focus (fullScroll
        // FOCUS_DOWN + focusable selectable bubbles),
        // restarting the IME. Focus must survive polls.
        seedCache();
        MainActivity activity = Robolectric
                .buildActivity(MainActivity.class).create().get();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        View icon = findByDescription(activity, "LLM");
        assertNotNull("LLM tab missing", icon);
        ((View) icon.getParent()).performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        android.widget.EditText input =
                (android.widget.EditText) findByDescription(
                        activity, "ローカルAIにメッセージ");
        assertNotNull("LLM input missing", input);
        assertNotNull(input.getImeHintLocales());
        assertEquals("ja", input.getImeHintLocales()
                .get(0).getLanguage());
        assertTrue(input.requestFocus());
        assertTrue(input.hasFocus());
        // Let poll renders run; idle polling now reschedules
        // at 6s after the initial tab-open poll.
        org.robolectric.shadows.ShadowLooper
                .idleMainLooper(5,
                        java.util.concurrent.TimeUnit.SECONDS);
        layout(activity);
        assertTrue("poll render stole input focus",
                input.hasFocus());
        // llm-muse-layout-v1: exactly one status
        // pill, under the avatar in the header.
        java.util.List<android.widget.TextView> statuses =
                new java.util.ArrayList<>();
        collectStatusTexts(
                activity.getWindow().getDecorView(),
                statuses);
        assertEquals("status line must be single", 1,
                statuses.size());
        assertNotNull("avatar name missing",
                findText(activity, "フェリス"));
        // llm-uimerge-v1: avatar icon 1.5x
        // (72dp -> 108dp), gear + status intact.
        android.view.View avatarIcon =
                findByDescription(activity, "フェリス");
        assertNotNull("avatar icon missing",
                avatarIcon);
        int avatarDp = Math.round(108f * activity
                .getResources().getDisplayMetrics()
                .density);
        assertEquals("avatar width 108dp", avatarDp,
                avatarIcon.getLayoutParams().width);
        assertEquals("avatar height 108dp", avatarDp,
                avatarIcon.getLayoutParams().height);
        assertNotNull("settings gear missing",
                findByDescription(activity, "設定"));
        // llm-seamless-v1: no mode button.
        assertNull("mode button must be gone",
                findText(activity, "●チャット"));
        // llm-power-toggle-v1: PC and LLM are separate
        // single toggle buttons; when on, each becomes
        // its off button.
        // llm-header2-v1: dot status buttons.
        assertNotNull("PC toggle missing",
                findText(activity, "●PC"));
        assertNotNull("LLM toggle missing",
                findText(activity, "●LLM"));
        // llm-row-v1: PC / LLM / model in one row;
        // PC and LLM same minimal width, model fills
        // the rest (weight).
        android.view.View pcBtn =
                findText(activity, "●PC");
        android.view.View llmBtn =
                findText(activity, "●LLM");
        android.view.View modelBtn = findByDescription(
                activity, "モデル選択");
        assertNotNull("model selector missing", modelBtn);
        assertTrue("PC/LLM/model must share one row",
                pcBtn.getParent() == llmBtn.getParent()
                        && llmBtn.getParent()
                                == modelBtn.getParent());
        assertEquals("PC and LLM widths must match",
                pcBtn.getLayoutParams().width,
                llmBtn.getLayoutParams().width);
        assertTrue("PC/LLM width must be minimal",
                pcBtn.getLayoutParams().width > 0);
        assertEquals("model must take remaining width",
                1f, ((android.widget.LinearLayout
                        .LayoutParams) modelBtn
                        .getLayoutParams()).weight, 0.01f);
        Object viewer = getField(activity, "llmViewer");
        setField(viewer, "power",
                new org.json.JSONObject()
                        .put("pc", "on").put("llm", "on")
                        .put("phase", "idle")
                        .put("model", "gemma4")
                        .put("ts",
                                System.currentTimeMillis()));
        java.lang.reflect.Method renderToggles =
                viewer.getClass()
                        .getDeclaredMethod("renderToggles");
        renderToggles.setAccessible(true);
        renderToggles.invoke(viewer);
        assertNotNull("PC dot button stays",
                findText(activity, "●PC"));
        assertNotNull("LLM dot button stays",
                findText(activity, "●LLM"));
        assertNotNull(viewer);
        org.json.JSONArray msgs =
                new org.json.JSONArray();
        msgs.put(new org.json.JSONObject()
                .put("id", "llm-send-state-test")
                .put("role", "user")
                .put("text", "こんにちは")
                .put("status", "pending"));
        setField(viewer, "messages", msgs);
        setField(viewer, "lastMessagesSignature", null);
        // llm-waiting-state-v1: POST in flight -> 送信中...
        setField(viewer, "chatSending", true);
        setField(viewer, "chatWaiting", false);
        setField(viewer, "chatSendingId",
                "llm-send-state-test");
        java.lang.reflect.Method render =
                viewer.getClass()
                        .getDeclaredMethod("render");
        render.setAccessible(true);
        render.invoke(viewer);
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNotNull("sending label outside bubble",
                findText(activity, "送信中..."));
        assertNull("not thinking while sending",
                findText(activity, "思考中..."));
        assertTrue("sending status", ((TextView) getField(
                viewer, "statusLine")).getText().toString()
                .contains("送信中"));
        // llm-waiting-state-v1: accepted + idle is waiting,
        // not bridge-confirmed thinking; pill and hint agree.
        // llm-bubble-label-v1: delivered -> no bubble label.
        // no bubble-side label at all.
        setField(viewer, "chatSending", false);
        setField(viewer, "chatWaiting", true);
        setField(viewer, "power", new org.json.JSONObject()
                .put("pc", "on").put("llm", "on")
                .put("phase", "idle")
                .put("ts", System.currentTimeMillis()));
        setField(viewer, "lastMessagesSignature", null);
        render.invoke(viewer);
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNull("no thinking label beside bubble",
                findText(activity, "思考中..."));
        assertNull("not sending once delivered",
                findText(activity, "送信中..."));
        String idleStatus = ((TextView) getField(viewer,
                "statusLine")).getText().toString();
        assertTrue("delivered-idle wait label",
                idleStatus.contains("送信済み・応答待ち"));
        assertFalse("delivered-idle is not thinking",
                idleStatus.contains("● 思考中"));
        assertEquals("input hint agrees while waiting",
                "送信済み・応答待ち",
                ((android.widget.EditText) getField(viewer,
                        "input")).getHint().toString());
        // Checking shares the same waiting label in the pill and hint.
        setField(viewer, "power", new org.json.JSONObject()
                .put("pc", "on").put("llm", "on")
                .put("phase", "checking")
                .put("ts", System.currentTimeMillis()));
        setField(viewer, "lastBusyState", null);
        render.invoke(viewer);
        assertTrue("checking pill stays on waiting",
                ((TextView) getField(viewer, "statusLine"))
                        .getText().toString()
                        .contains("送信済み・応答待ち"));
        assertEquals("checking hint agrees while waiting",
                "送信済み・応答待ち",
                ((android.widget.EditText) getField(viewer,
                        "input")).getHint().toString());
        // llm-waiting-state-v1: only bridge responding means thinking.
        setField(viewer, "power", new org.json.JSONObject()
                .put("pc", "on").put("llm", "on")
                .put("phase", "responding")
                .put("ts", System.currentTimeMillis()));
        setField(viewer, "lastBusyState", null);
        setField(viewer, "lastMessagesSignature", null);
        render.invoke(viewer);
        shadowOf(Looper.getMainLooper()).idle();
        String respondingStatus = ((TextView) getField(viewer,
                "statusLine")).getText().toString();
        assertTrue("delivered-responding thinking label",
                respondingStatus.contains("思考中"));
        assertFalse("responding replaces waiting",
                respondingStatus.contains("送信済み・応答待ち"));
        // PC-side chat failure reads 思考エラー.
        msgs.put(new org.json.JSONObject()
                .put("id", "llm-err-test")
                .put("role", "system").put("kind", "chat")
                .put("text", "応答がなかったよ"));
        setField(viewer, "lastMessagesSignature", null);
        render.invoke(viewer);
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNotNull("thinking error label",
                findText(activity,
                        "思考エラー：応答がなかったよ"));
        // llm-senderr-rollback-v1: a send error
        // leaves the state exactly as before the
        // tap; optimistic stopping must not wedge
        // busy/lockout.
        setField(viewer, "localPending", false);
        for (int i = 0; i < msgs.length(); i++) {
            msgs.getJSONObject(i).put("status", "done");
        }
        setField(viewer, "power",
                new org.json.JSONObject()
                        .put("pc", "on").put("llm", "on")
                        .put("phase", "idle")
                        .put("model", "gemma4")
                        .put("ts", 12345L));
        java.lang.reflect.Method snapshotPower =
                viewer.getClass().getDeclaredMethod(
                        "snapshotPower");
        snapshotPower.setAccessible(true);
        Object beforePower = snapshotPower.invoke(viewer);
        org.json.JSONObject optimistic =
                (org.json.JSONObject) getField(
                        viewer, "power");
        optimistic.put("phase", "stopping");
        optimistic.put("detail", "切り替え中");
        optimistic.put("ts",
                System.currentTimeMillis());
        java.lang.reflect.Method busyMethod =
                viewer.getClass()
                        .getDeclaredMethod("busy");
        busyMethod.setAccessible(true);
        assertTrue("optimistic stopping is busy",
                (Boolean) busyMethod.invoke(viewer));
        java.lang.reflect.Method rollbackMethod =
                viewer.getClass().getDeclaredMethod(
                        "optimisticRollback",
                        org.json.JSONObject.class,
                        String.class);
        rollbackMethod.setAccessible(true);
        ((Runnable) rollbackMethod.invoke(viewer,
                beforePower, null)).run();
        org.json.JSONObject restored =
                (org.json.JSONObject) getField(
                        viewer, "power");
        assertEquals("phase restored", "idle",
                restored.optString("phase", ""));
        assertEquals("power ts restored", 12345L,
                restored.optLong("ts", 0));
        assertTrue("not busy after rollback",
                !(Boolean) busyMethod.invoke(viewer));
        // llm-gen-time-v1: generation time right of
        // the assistant bubble must actually render.
        msgs.put(new org.json.JSONObject()
                .put("id", "llm-gen-test")
                .put("role", "assistant").put("kind", "chat")
                .put("text", "生成したよ")
                .put("genMs", 3200).put("genTokens", 186));
        setField(viewer, "lastMessagesSignature", null);
        render.invoke(viewer);
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        TextView genLabel = findText(activity,
                "思考3.2秒\n58 tok/s");
        assertNotNull("gen time label", genLabel);
        // llm-maintenance-v1: tuning lockout shows in
        // the status line and disables controls.
        org.json.JSONObject maintPower =
                new org.json.JSONObject()
                .put("pc", "on").put("llm", "off")
                .put("phase", "maintenance")
                .put("detail", "チューニング中")
                .put("model", "")
                .put("ts", System.currentTimeMillis());
        setField(viewer, "power", maintPower);
        setField(viewer, "lastBusyState", null);
        render.invoke(viewer);
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNotNull("maintenance status",
                findContaining(activity,
                        "チューニング中"));
        TextView pcToggle = (TextView) getField(
                viewer, "pcToggle");
        assertTrue("pc toggle disabled in maintenance",
                pcToggle != null && !pcToggle.isEnabled());
        TextView modelSelector = (TextView) getField(
                viewer, "modelSelector");
        assertTrue("model selector disabled",
                modelSelector != null
                        && !modelSelector.isEnabled());
        // llm-lockout-v2: restart/shutdown scenes
        // are named and lock every control too.
        for (String[] scene : new String[][]{
                {"stopping", "再起動中"},
                {"stopping", "シャットダウン中"},
                {"starting", "PC起動中"},
                {"maintenance", "アップデート中"}}) {
            org.json.JSONObject scenePower =
                    new org.json.JSONObject()
                    .put("pc", "on").put("llm", "off")
                    .put("phase", scene[0])
                    .put("detail", scene[1])
                    .put("model", "")
                    .put("ts",
                        System.currentTimeMillis());
            setField(viewer, "power", scenePower);
            setField(viewer, "lastBusyState", null);
            render.invoke(viewer);
            shadowOf(Looper.getMainLooper()).idle();
            layout(activity);
            assertNotNull(scene[1] + " status",
                    findContaining(activity, scene[1]));
            assertTrue(scene[1] + " locks pc toggle",
                    !pcToggle.isEnabled());
            assertTrue(scene[1] + " locks model",
                    !modelSelector.isEnabled());
        }
        // llm-stabilize-v1: a stale maintenance label
        // (bridge dead/stuck) must not lock the app.
        setField(viewer, "chatWaiting", false);
        setField(viewer, "localPending", false);
        setField(viewer, "power",
                new org.json.JSONObject()
                        .put("pc", "on").put("llm", "off")
                        .put("phase", "maintenance")
                        .put("detail", "アップデート中")
                        .put("model", "")
                        .put("ts", System
                                .currentTimeMillis()
                                - 10 * 60_000));
        setField(viewer, "lastBusyState", null);
        render.invoke(viewer);
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertTrue("stale maintenance unlocks pc",
                ((TextView) getField(viewer,
                        "pcToggle")).isEnabled());
        assertTrue("stale maintenance unlocks model",
                ((TextView) getField(viewer,
                        "modelSelector")).isEnabled());
        // llm-stabilize-v1: a stale maintenance label
        // (bridge dead/stuck) must not lock the app.
        setField(viewer, "chatWaiting", false);
        setField(viewer, "localPending", false);
        setField(viewer, "power",
                new org.json.JSONObject()
                        .put("pc", "on").put("llm", "off")
                        .put("phase", "maintenance")
                        .put("detail", "アップデート中")
                        .put("model", "")
                        .put("ts", System
                                .currentTimeMillis()
                                - 10 * 60_000));
        setField(viewer, "lastBusyState", null);
        render.invoke(viewer);
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertTrue("stale maintenance unlocks pc",
                ((TextView) getField(viewer,
                        "pcToggle")).isEnabled());
        assertTrue("stale maintenance unlocks model",
                ((TextView) getField(viewer,
                        "modelSelector")).isEnabled());
        assertTrue("gen time label on screen",
                genLabel.getWidth() > 0);
        setField(viewer, "chatWaiting", false);
        assertNotNull("bubble text unchanged",
                findText(activity, "こんにちは"));
        assertNull("no ellipsis inside bubble",
                findText(activity, "こんにちは …"));
        // llm-status-label-v1: stopping hides the model
        // name; starting hides the （試行中） detail.
        setField(viewer, "power",
                new org.json.JSONObject()
                        .put("pc", "on").put("llm", "off")
                        .put("phase", "stopping")
                        .put("model", "gemma4")
                        .put("detail", "切り替え中")
                        .put("ts",
                                System.currentTimeMillis()));
        render.invoke(viewer);
        shadowOf(Looper.getMainLooper()).idle();
        java.util.List<android.widget.TextView> stopping =
                new java.util.ArrayList<>();
        collectStatusTexts(
                activity.getWindow().getDecorView(),
                stopping);
        assertEquals(1, stopping.size());
        String stoppingText = stopping.get(0).getText()
                .toString();
        assertTrue("stopping label: " + stoppingText,
                stoppingText.contains("切り替え中")); // llm-lockout-v2
        assertTrue("no model while stopping: "
                        + stoppingText,
                !stoppingText.contains("Gemma-4"));
        setField(viewer, "power",
                new org.json.JSONObject()
                        .put("pc", "on").put("llm", "off")
                        .put("phase", "starting")
                        .put("model", "gemma4")
                        .put("detail", "LLM応答待ち（試行中）")
                        .put("ts",
                                System.currentTimeMillis()));
        render.invoke(viewer);
        shadowOf(Looper.getMainLooper()).idle();
        java.util.List<android.widget.TextView> starting =
                new java.util.ArrayList<>();
        collectStatusTexts(
                activity.getWindow().getDecorView(),
                starting);
        assertEquals(1, starting.size());
        String startingText = starting.get(0).getText()
                .toString();
        assertTrue("starting label: " + startingText,
                startingText.contains("起動中"));
        assertTrue("no 試行中 while starting: "
                        + startingText,
                !startingText.contains("試行中"));
        // llm-status-simple-v1: no model name in
        // the status line (chat idle / image gen).
        for (String[] scene : new String[][]{
                {"idle", "gemma4", "待機中", "Gemma"},
                {"generating", "moss-image",
                        "生成中", "MOSS"}}) {
            setField(viewer, "power",
                    new org.json.JSONObject()
                            .put("pc", "on")
                            .put("llm", "on")
                            .put("phase", scene[0])
                            .put("model", scene[1])
                            .put("detail", "")
                            .put("ts", System
                                    .currentTimeMillis()));
            render.invoke(viewer);
            shadowOf(Looper.getMainLooper()).idle();
            java.util.List<android.widget.TextView>
                    simple = new java.util.ArrayList<>();
            collectStatusTexts(
                    activity.getWindow().getDecorView(),
                    simple);
            assertEquals(1, simple.size());
            String simpleText = simple.get(0).getText()
                    .toString();
            assertTrue("simple status: " + simpleText,
                    simpleText.contains(scene[2]));
            assertTrue("no model in status: "
                            + simpleText,
                    !simpleText.contains(scene[3]));
        }
    }


    @Test
    public void llmTabImageModeKeepsFocusAndStatus()
            throws Exception {
        // llm-image-gen-v1: image mode inside the LLM
        // tab; prompt focus survives polls (no IME flip),
        // status line stays single, chat returns intact.
        seedCache();
        MainActivity activity = Robolectric
                .buildActivity(MainActivity.class)
                .create().get();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        View icon = findByDescription(activity, "LLM");
        assertNotNull("LLM tab missing", icon);
        ((View) icon.getParent()).performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        // llm-seamless-v1: no mode button; picking
        // an image model in the unified picker
        // switches in place.
        assertNull(findText(activity, "●チャット"));
        android.view.View selector = findByDescription(
                activity, "モデル選択");
        assertNotNull("model selector missing", selector);
        assertTrue("selector shows current model",
                ((TextView) selector).getText().toString()
                        .startsWith("モデル: "));
        selector.performClick();
        shadowOf(Looper.getMainLooper()).idle();
        android.widget.ListView pickerList =
                org.robolectric.shadows
                        .ShadowAlertDialog
                        .getLatestAlertDialog()
                        .getListView();
        assertEquals("gemma + moss + anima + krea2 models", 4,
                pickerList.getCount());
        pickerList.getOnItemClickListener()
                .onItemClick(pickerList, null, 1, 1);
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        // llm-seamless-v1: prompt is the chat input.
        android.widget.EditText prompt =
                (android.widget.EditText) findByDescription(
                        activity, "ローカルAIにメッセージ");
        assertNotNull("prompt field missing", prompt);
        assertNotNull("negative field missing",
                findByDescription(
                        activity, "画像生成ネガティブ"));
        // llm-uimerge-v1: ONE merged chip where
        // the reference pick button was (same row
        // as thumbnail + CharRef toggle).
        String paramsDesc =
                "解像度・ステップを選ぶ（1024×1024"
                + "、ステップ8）";
        android.view.View paramsBtn =
                findByDescription(activity, paramsDesc);
        assertNotNull("merged params chip missing",
                paramsBtn);
        assertEquals("exactly one merged chip", 1,
                countByDescription(activity,
                        paramsDesc));
        assertEquals("解像度・ステップ ▾",
                ((TextView) paramsBtn).getText()
                        .toString());
        assertNull("old size chip must be gone",
                findText(activity,
                        "解像度 1024×1024 ▾"));
        assertNull("old steps chip must be gone",
                findText(activity, "ステップ 30 ▾"));
        assertNull("old pick button must be gone",
                findByDescription(activity,
                        "キャラ参照の画像を選ぶ"));
        assertNull("old pick label must be gone",
                findContaining(activity,
                        "参照画像を選ぶ"));
        android.view.View charRefToggle =
                findByDescription(activity,
                        "キャラ参照のオンオフ");
        assertNotNull("charref toggle missing",
                charRefToggle);
        android.view.View charRefThumb =
                findByDescription(activity,
                        "キャラ参照の参照画像");
        assertNotNull("charref thumb missing",
                charRefThumb);
        assertTrue("merged chip in charref row",
                paramsBtn.getParent()
                        == charRefToggle.getParent()
                        && charRefToggle.getParent()
                                == charRefThumb
                                        .getParent());
        assertEquals("toggle/params weights match",
                ((android.widget.LinearLayout
                        .LayoutParams) charRefToggle
                        .getLayoutParams()).weight,
                ((android.widget.LinearLayout
                        .LayoutParams) paramsBtn
                        .getLayoutParams()).weight,
                0.01f);
        // Tap opens the free resolution/steps
        // dialog (llm-imgparams-v1).
        paramsBtn.performClick();
        shadowOf(Looper.getMainLooper()).idle();
        android.app.AlertDialog paramsDialog =
                org.robolectric.shadows
                        .ShadowAlertDialog
                        .getLatestAlertDialog();
        assertNotNull("params dialog missing",
                paramsDialog);
        assertEquals("解像度・ステップ",
                String.valueOf(shadowOf(paramsDialog)
                        .getTitle()));
        paramsDialog.dismiss();
        shadowOf(Looper.getMainLooper()).idle();
        // Thumbnail tap re-picks the reference
        // image (CharRef route kept).
        charRefThumb.performClick();
        shadowOf(Looper.getMainLooper()).idle();
        org.robolectric.shadows.ShadowActivity
                .IntentForResult pickResult =
                shadowOf(activity)
                        .getNextStartedActivityForResult();
        assertNotNull("thumb tap must open picker",
                pickResult);
        assertEquals(4207, pickResult.requestCode);
        assertEquals(android.content.Intent
                        .ACTION_GET_CONTENT,
                pickResult.intent.getAction());
        assertEquals("image/*",
                pickResult.intent.getType());
        assertNull("generate button must be gone",
                findText(activity, "生成する"));
        assertNotNull("send button missing",
                findByDescription(activity, "送信"));
        assertEquals("ja", prompt.getImeHintLocales()
                .get(0).getLanguage());
        assertTrue(prompt.requestFocus());
        org.robolectric.shadows.ShadowLooper
                .idleMainLooper(5,
                        java.util.concurrent.TimeUnit.SECONDS);
        layout(activity);
        assertTrue("poll render stole prompt focus",
                prompt.hasFocus());
        java.util.List<android.widget.TextView> statuses =
                new java.util.ArrayList<>();
        collectStatusTexts(
                activity.getWindow().getDecorView(),
                statuses);
        assertEquals("status line must be single", 1,
                statuses.size());
        // llm-seamless-v1: picking Gemma returns.
        selector.performClick();
        shadowOf(Looper.getMainLooper()).idle();
        android.widget.ListView backList =
                org.robolectric.shadows
                        .ShadowAlertDialog
                        .getLatestAlertDialog()
                        .getListView();
        backList.getOnItemClickListener()
                .onItemClick(backList, null, 0, 0);
        shadowOf(Looper.getMainLooper()).idle();
        assertNull(findText(activity, "●画像生成"));
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNotNull("chat input missing after return",
                findByDescription(
                        activity, "ローカルAIにメッセージ"));
    }

    @Test
    public void llmTabMossOnlyImageModel()
            throws Exception {
        // llm-moss-only-v1: image picker is Gemma +
        // MOSS-Image only; picking MOSS enters image
        // mode with its preset and saves the choice.
        seedCache();
        MainActivity activity = Robolectric
                .buildActivity(MainActivity.class)
                .create().get();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        View icon = findByDescription(activity, "LLM");
        assertNotNull("LLM tab missing", icon);
        ((View) icon.getParent()).performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        TextView selector = (TextView) findByDescription(
                activity, "モデル選択");
        selector.performClick();
        shadowOf(Looper.getMainLooper()).idle();
        android.widget.ListView list =
                org.robolectric.shadows
                        .ShadowAlertDialog
                        .getLatestAlertDialog()
                        .getListView();
        assertEquals("gemma + moss + anima + krea2 models", 4,
                list.getCount());
        assertTrue(list.getAdapter().getItem(1)
                .toString()
                .contains("MOSS-Image"));
        // llm-anima-cpu-del-v1 picker order.
        assertTrue(list.getAdapter().getItem(2)
                .toString().contains("Anima"));
        assertTrue(list.getAdapter().getItem(3)
                .toString().contains("Krea-2"));
        // llm-seamless-v1: no confirm, immediate.
        list.getOnItemClickListener().onItemClick(
                list, null, 1, 1);
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertTrue("selector shows MOSS: "
                        + selector.getText(),
                selector.getText().toString()
                        .contains("MOSS-Image"));
        // llm-image-preset-v1 + llm-uimerge-v1:
        // MOSS preset (1024x1024 / 8 steps, llm-moss-speed-v1) on
        // the single merged chip.
        assertNotNull("moss merged preset",
                findByDescription(activity,
                        "解像度・ステップを選ぶ"
                        + "（1024×1024、ステップ8）"));
        assertNotNull("moss merged label",
                findText(activity,
                        "解像度・ステップ ▾"));
        assertEquals("choice saved on device",
                "moss-image",
                activity.getSharedPreferences("llm-tab",
                        android.content.Context
                                .MODE_PRIVATE)
                        .getString("imageModel", ""));
    }

    private void collectStatusTexts(
            android.view.View v,
            java.util.List<android.widget.TextView> out) {
        if (v instanceof android.widget.TextView) {
            CharSequence cs =
                    ((android.widget.TextView) v).getText();
            if (cs != null && cs.toString()
                    .startsWith("● ")) {
                out.add((android.widget.TextView) v);
            }
        }
        if (v instanceof android.view.ViewGroup) {
            android.view.ViewGroup g =
                    (android.view.ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) {
                collectStatusTexts(g.getChildAt(i), out);
            }
        }
    }

    @Test
    public void googleAiSearchOpensInAppWebView()
            throws Exception {
        // URL contract: AI Mode (udm=50), Japanese UI; web
        // pages stay in-app, non-web schemes leave.
        assertTrue(MainActivity.GOOGLE_AI_SEARCH_URL
                .contains("google.com/search?udm=50"));
        assertTrue(MainActivity.googleAiSearchUrl("天気 は")
                .contains("&q=%E5%A4%A9%E6%B0%97%20%E3%81%AF"));
        assertTrue(MainActivity.isAiSearchInAppUrl(
                android.net.Uri.parse(
                        "https://example.com/article")));
        assertFalse(MainActivity.isAiSearchInAppUrl(
                android.net.Uri.parse("tel:09000000000")));
        seedCache();
        MainActivity activity = Robolectric
                .buildActivity(MainActivity.class).create().get();
        View button = null;
        for (int i = 0; i < 100 && button == null; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            layout(activity);
            button = findByDescription(activity,
                    "Google AI検索");
            if (button == null) Thread.sleep(50);
        }
        assertNotNull("AI search button missing", button);
        button.performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        // Seamless entry: native input first (no Google top
        // page to tap through), WebView pre-warming hidden.
        android.widget.EditText input =
                (android.widget.EditText) findByDescription(
                        activity, "AI検索の質問");
        assertNotNull("AI search input missing", input);
        assertNull("voice button must be gone",
                findByDescription(activity, "音声で聞く"));
        android.webkit.WebView webView = findView(activity,
                android.webkit.WebView.class);
        assertNotNull("pre-warm WebView missing", webView);
        assertEquals(View.GONE, webView.getVisibility());
        assertEquals(MainActivity.GOOGLE_AI_SEARCH_URL,
                org.robolectric.Shadows.shadowOf(webView)
                        .getLastLoadedUrl());
        // Submit goes straight to the AI answer in-app.
        input.setText("今日の天気は");
        input.onEditorAction(android.view.inputmethod
                .EditorInfo.IME_ACTION_SEARCH);
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNotNull("AI search title missing",
                findText(activity, "Google AI検索"));
        webView = findView(activity,
                android.webkit.WebView.class);
        assertNotNull("AI search WebView missing", webView);
        assertEquals(View.VISIBLE, webView.getVisibility());
        // Robolectric's WebView measures at 0px (no native
        // peer), so assert the fill-remaining layout params
        // that give it the whole area under the title bar
        // on device instead of a pixel height.
        android.widget.LinearLayout.LayoutParams webParams =
                (android.widget.LinearLayout.LayoutParams)
                        webView.getLayoutParams();
        assertTrue("WebView should fill remaining height",
                webParams.height == 0
                        && webParams.weight == 1f
                        && webParams.width
                                == ViewGroup.LayoutParams
                                        .MATCH_PARENT);
        assertEquals(MainActivity.googleAiSearchUrl(
                        "今日の天気は"),
                org.robolectric.Shadows.shadowOf(webView)
                        .getLastLoadedUrl());
        android.webkit.WebView conversation = webView;
        // Back to the list, then re-entry restores the same
        // conversation WebView without reloading.
        findByDescription(activity, "戻る").performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNull("WebView detached on list",
                findView(activity,
                        android.webkit.WebView.class));
        findByDescription(activity, "Google AI検索")
                .performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNotNull("restored title missing",
                findText(activity, "Google AI検索"));
        assertTrue("same conversation restored",
                findView(activity,
                        android.webkit.WebView.class)
                        == conversation);
        assertEquals(MainActivity.googleAiSearchUrl(
                        "今日の天気は"),
                org.robolectric.Shadows
                        .shadowOf(conversation)
                        .getLastLoadedUrl());
        // New question: input with the recent query chip;
        // back from there returns to the conversation.
        findByDescription(activity, "新しい質問")
                .performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNotNull("recent query chip missing",
                findText(activity, "今日の天気は"));
        findByDescription(activity, "戻る").performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNotNull("conversation should return",
                findText(activity, "Google AI検索"));
        findByDescription(activity, "戻る").performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);

        // Article entry: headline prefilled, one-tap angle
        // chip, back returns to the article.
        android.widget.ListView list = null;
        for (int i = 0; i < 600; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            layout(activity);
            list = findView(activity,
                    android.widget.ListView.class);
            if (list != null && list.getChildCount() > 0
                    && findText(activity, "テスト見出し")
                            != null) break;
            Thread.sleep(50);
        }
        assertNotNull("list missing", list);
        assertTrue(list.performItemClick(list.getChildAt(0),
                0, list.getAdapter().getItemId(0)));
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        View aiButton = findByDescription(activity,
                "この記事をAIに聞く");
        assertNotNull("article AI button missing", aiButton);
        aiButton.performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        input = (android.widget.EditText) findByDescription(
                activity, "AI検索の質問");
        assertNotNull("article AI input missing", input);
        assertTrue("headline prefilled",
                input.getText().toString()
                        .contains("テスト見出し"));
        findText(activity, "要約して").performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        String loaded = org.robolectric.Shadows
                .shadowOf(conversation).getLastLoadedUrl();
        assertTrue("article question submitted: " + loaded,
                loaded.contains("udm=50")
                        && loaded.contains(android.net.Uri
                                .encode("テスト見出し")));
        findByDescription(activity, "戻る").performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNotNull("article should return",
                findContaining(activity,
                        "十分な長さの本文です"));
    }

    @Test
    public void tappingArticleShowsBodyAndComments() throws Exception {
        seedCache();
        MainActivity activity =
                Robolectric.buildActivity(MainActivity.class).create().get();
        android.widget.ListView list = null;
        for (int i = 0; i < 2000; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            layout(activity);
            list = findView(activity, android.widget.ListView.class);
            if (list != null && list.getChildCount() > 0
                    && findText(activity, "テスト見出し") != null) break;
            Thread.sleep(50);
        }
        assertNotNull("list missing", list);
        assertTrue("list row missing", list.getChildCount() > 0);
        boolean clicked = list.performItemClick(
                list.getChildAt(0), 0, list.getAdapter().getItemId(0));
        assertTrue("item click not handled", clicked);
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);

        // Regression: a plain-View spacer with WRAP_CONTENT height in
        // the detail top bar measured at full screen height, pushing
        // the ScrollView (body + comments) entirely off-screen.
        TextView body = findContaining(activity, "十分な長さの本文です");
        assertNotNull("article body missing after tap", body);
        assertOnScreen("article body", body);

        TextView comment = findContaining(activity, "テストコメント本文");
        assertNotNull("comment missing after tap", comment);
        // Monochrome drawn icons instead of emoji: person avatar,
        // smile/bulb/frown reactions, speech-bubble comment count.
        assertTrue("avatar icon missing",
                countByDescription(activity, "ユーザーアイコン") >= 1);
        for (String label : new String[]{"共感した", "なるほど", "うーん"}) {
            assertTrue(label + " icon missing",
                    countByDescription(activity, label + "アイコン") >= 1);
        }
        assertTrue("comment count icon missing",
                countByDescription(activity, "コメント数") >= 1);
        for (String emoji : new String[]{"☺", "◎", "☹", "💬"}) {
            assertTrue("emoji " + emoji + " should be gone",
                    findContaining(activity, emoji) == null);
        }
        android.widget.ScrollView scroll =
                findView(activity, android.widget.ScrollView.class);
        assertNotNull("detail scroll missing", scroll);
        assertTrue("detail scroll must have height",
                scroll.getHeight() > H / 2);
        scroll.scrollTo(0, Math.max(0, topOf(comment) - H / 2));
        layout(activity);
        int[] loc = new int[2];
        comment.getLocationInWindow(loc);
        assertTrue("comment height > 0", comment.getHeight() > 0);
        assertTrue("comment in viewport y=" + loc[1],
                loc[1] >= 0 && loc[1] < H);

        // Prefetched replies: hidden until 返信N件 is tapped, then
        // expand inline below the comment; tap again to collapse.
        TextView replyText = findContaining(activity, "テスト返信本文");
        assertNotNull("reply missing", replyText);
        View replyBox = (View) replyText.getParent().getParent();
        assertTrue("reply hidden before tap",
                replyBox.getVisibility() == View.GONE);
        TextView replyToggle = findContaining(activity, "返信3件");
        assertNotNull("reply toggle missing", replyToggle);
        replyToggle.performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertTrue("reply shown after tap",
                replyBox.getVisibility() == View.VISIBLE);
        replyToggle.performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertTrue("reply hidden after second tap",
                replyBox.getVisibility() == View.GONE);

        // Sort toggle must refill only the comment list in place:
        // same body view instance, scroll position preserved (a full
        // setContentView rebuild flashed the article top).
        int scrollBefore = scroll.getScrollY();
        TextView order = findContaining(activity, "おすすめ順");
        assertNotNull("sort toggle missing", order);
        order.performClick();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNotNull("newest label missing",
                findContaining(activity, "新着順"));
        assertTrue("body view must not be rebuilt on sort toggle",
                findContaining(activity, "十分な長さの本文です") == body);
        assertTrue("scroll preserved on sort toggle",
                scroll.getScrollY() == scrollBefore);
    }


    @Test
    public void mailDetailHasNoReplyButton() throws Exception {
        seedMailCache();
        MainActivity activity =
                Robolectric.buildActivity(MainActivity.class).create().get();
        TextView tab = null;
        for (int i = 0; i < 400 && tab == null; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            layout(activity);
            tab = findLastText(activity, "メール");
            if (tab == null) Thread.sleep(50);
        }
        assertNotNull("mail tab missing", tab);
        ((View) tab.getParent()).performClick();
        android.widget.ListView list = null;
        for (int i = 0; i < 2000; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            layout(activity);
            list = findView(activity, android.widget.ListView.class);
            if (list != null && list.getChildCount() > 0
                    && findText(activity, "件名テスト") != null) {
                break;
            }
            Thread.sleep(50);
        }
        assertNotNull("mail list missing", list);
        assertTrue("mail row missing", list.getChildCount() > 0);
        list.performItemClick(list.getChildAt(0), 0,
                list.getAdapter().getItemId(0));
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNotNull("mail body missing",
                findContaining(activity, "メール本文です"));
        // Replies are delegated to Muse: no reply button or
        // reply icon anywhere on the mail detail screen.
        assertTrue("reply button should be gone",
                findContaining(activity, "↩") == null);
        assertEquals(0, countByDescription(activity, "返信"));
        GmailImap.configuredOverrideForTest = null;
    }

    @Test
    public void newsIsYahooOnlyNoCategories() throws Exception {
        seedCache();
        MainActivity activity =
                Robolectric.buildActivity(MainActivity.class).create().get();
        assertEquals("ニュース", MainActivity.SOURCES[2]);
        assertEquals(8, MainActivity.SOURCES.length);
        assertEquals("[Yahoo!]", java.util.Arrays.toString(
                MainActivity.NEWS_SERVICES));
        for (int i = 0; i < 100; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            layout(activity);
            if (findText(activity, "テスト見出し") != null) break;
            Thread.sleep(50);
        }
        // No service row and no category row inside ニュース.
        for (String gone : new String[]{"AI", "5chまとめ", "匿名",
                "Qiita", "Zenn", "Togetter", "Gigazine",
                "デイリーポータルZ", "NHK特集", "主要"}) {
            assertTrue(gone + " row should be gone",
                    findText(activity, gone) == null);
        }
        assertTrue(MainActivity.newsSwipeTarget("Yahoo!", "主要", 1)
                == null);
        assertTrue(MainActivity.newsSwipeTarget("Yahoo!", "主要", -1)
                == null);
    }

    @Test
    public void pullDownAtTopTriggersRefresh() throws Exception {
        seedCache();
        MainActivity activity =
                Robolectric.buildActivity(MainActivity.class).create().get();
        android.widget.ListView list = null;
        for (int i = 0; i < 2000; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            layout(activity);
            list = findView(activity, android.widget.ListView.class);
            if (list != null && list.getChildCount() > 0
                    && findText(activity, "テスト見出し") != null) break;
            Thread.sleep(50);
        }
        assertNotNull("list missing", list);
        layout(activity);
        // No refresh button in the top bar anymore.
        assertTrue("refresh button should be gone",
                findText(activity, "⟳") == null);
        long t = android.os.SystemClock.uptimeMillis();
        // Diagonal pull (sideways drift first, then down): on the
        // Yahoo! tab this used to lock into category-swipe mode so
        // pull-to-refresh never engaged. It must arm the pull.
        float density = activity.getResources().getDisplayMetrics()
                .density;
        dispatchXY(list, android.view.MotionEvent.ACTION_DOWN,
                t, 500f, 500f);
        dispatchXY(list, android.view.MotionEvent.ACTION_MOVE,
                t + 8, 500f + 40f * density, 500f + 25f * density);
        dispatchXY(list, android.view.MotionEvent.ACTION_MOVE,
                t + 16, 500f + 45f * density, 500f + 160f * density);
        assertNotNull("diagonal pull should arm refresh",
                findContaining(activity, "離して更新"));
        assertTrue("diagonal pull shifts list down, not sideways",
                list.getTranslationY() > 0
                        && list.getTranslationX() == 0);
        dispatchXY(list, android.view.MotionEvent.ACTION_UP,
                t + 24, 500f + 45f * density, 500f + 160f * density);
        assertNotNull("diagonal pull release should start refresh",
                findContaining(activity, "更新中…"));
        View spinner = findByDescription(activity, "更新アニメーション");
        assertNotNull("pull spinner missing", spinner);
        assertTrue("spinner visible while refreshing",
                spinner.getVisibility() == View.VISIBLE);
        View spin = findByDescription(activity, "更新アニメーション");
        assertNotNull("refresh spinner missing", spin);
        assertTrue("spinner visible while refreshing",
                spin.getVisibility() == View.VISIBLE);
    }

    @Test
    public void horizontalSwipeSwitchesCategory()
            throws Exception {
        // Tab order + clamping (no wrap at either end).
        String[] labels = {"資産", "支出", "口座引き落とし", "株価"};
        assertTrue("資産".equals(
                MainActivity.labelAfterSwipe(labels, "資産", -1)));
        assertTrue("支出".equals(
                MainActivity.labelAfterSwipe(labels, "資産", 1)));
        assertTrue("株価".equals(
                MainActivity.labelAfterSwipe(labels, "株価", 1)));
        assertTrue("口座引き落とし".equals(
                MainActivity.labelAfterSwipe(labels, "株価", -1)));
        // Direction lock: decisive horizontal only.
        assertTrue(MainActivity.isHorizontalSwipe(-100, 10, 12));
        assertFalse(MainActivity.isHorizontalSwipe(-100, 100, 12));
        assertFalse(MainActivity.isHorizontalSwipe(-5, 0, 12));

        seedCache();
        MainActivity activity =
                Robolectric.buildActivity(MainActivity.class).create().get();
        android.widget.ListView list = null;
        for (int i = 0; i < 2000; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            layout(activity);
            list = findView(activity, android.widget.ListView.class);
            if (list != null && list.getChildCount() > 0
                    && findText(activity, "テスト見出し") != null) break;
            Thread.sleep(50);
        }
        assertNotNull("list missing", list);
        layout(activity);
        long t = android.os.SystemClock.uptimeMillis();
        // ニュース is Yahoo! only: horizontal swipe clamps,
        // stays on the same list, and opens no article.
        dispatchXY(list, android.view.MotionEvent.ACTION_DOWN,
                t, 500f, 500f);
        dispatchXY(list, android.view.MotionEvent.ACTION_MOVE,
                t + 16, 200f, 510f);
        dispatchXY(list, android.view.MotionEvent.ACTION_UP,
                t + 32, 200f, 510f);
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNotNull("still on Yahoo! list",
                findText(activity, "テスト見出し"));
        assertTrue("AI service gone", findText(activity, "AI") == null);
        assertTrue("swipe must not open the article",
                findContaining(activity, "十分な長さの本文です") == null);
        assertTrue("swipe threshold halved to 36dp",
                MainActivity.SWIPE_SWITCH_THRESHOLD_DP == 36);
    }

    @Test
    public void commentCountChangeUpdatesRateAndScore()
            throws Exception {
        long now = System.currentTimeMillis();
        org.json.JSONObject article = new org.json.JSONObject();
        article.put("commentCount", 100);
        article.put("pubEpoch", now - 2L * 60 * 60 * 1000);
        article.put("comments", new org.json.JSONArray());
        double before = NewsStore.score(article, now);
        // Count grew 100 -> 220 over the last hour: velocity from
        // the delta, and the composite score rises accordingly.
        article.put("commentCount", 220);
        NewsStore.updateCommentRate(article, 100, 220,
                now - 60L * 60 * 1000, now, 0);
        assertTrue("rate from delta",
                Math.abs(article.optDouble("commentRate", 0) - 120) < 1);
        assertTrue("score rises with comment count",
                NewsStore.score(article, now) > before);
        // Ranking velocity wins over the delta estimate.
        NewsStore.updateCommentRate(article, 220, 230,
                now - 60L * 60 * 1000, now, 55);
        assertTrue("ranking rate wins",
                Math.abs(article.optDouble("commentRate", 0) - 55) < 1);
        // No ranking and no usable delta: stale rate is cleared so
        // score() estimates from count/age.
        NewsStore.updateCommentRate(article, 230, 230, now, now, 0);
        assertTrue("stale rate cleared", !article.has("commentRate"));
    }

    @Test
    public void rankingNumberStrippedAndRankOrdersFirst()
            throws Exception {
        // Ranking anchor HTML: rank, title, publisher, date, velocity
        // in separate elements (no whitespace text nodes between).
        String html = "<a href=\"/articles/0123456789abcdef0123\">"
                + "<span>10</span><span>“私的訓練”死亡事件</span>"
                + "<span>AERA DIGITAL</span><span>12/18(金) 11:30</span>"
                + "<span>159 件/時</span></a>"
                + "<a href=\"/articles/0123456789abcdef4567\">"
                + "<span>13</span><span>1:00 【速報】東関道で衝突事故</span>"
                + "<span>日テレNEWS NNN</span><span>12/18(金) 9:42</span>"
                + "<span>125 件/時</span></a>"
                + "<a href=\"/articles/0123456789abcdef89ab\">"
                + "<span>5</span><span>13:00 【速報】日銀が利上げ決定</span>"
                + "<span>共同通信</span><span>12/18(金) 12:05</span>"
                + "<span>300 件/時</span></a>";
        java.util.List<org.json.JSONObject> items =
                NewsStore.parseCommentRanking(html, "国内");
        assertTrue("three ranking items", items.size() == 3);
        assertTrue("rank kept as data",
                items.get(0).optInt("commentRank", 0) == 10);
        assertTrue("rank stripped from title: "
                        + items.get(0).optString("title"),
                items.get(0).optString("title")
                        .equals("“私的訓練”死亡事件"));
        assertTrue("publisher is source, not title noise",
                items.get(0).optString("source")
                        .equals("AERA DIGITAL")
                        && items.get(2).optString("source")
                                .equals("共同通信"));
        assertTrue("duration kept in title: "
                        + items.get(1).optString("title"),
                items.get(1).optString("title")
                        .startsWith("1:00 【速報】"));
        // A headline starting with a two-digit time is not a rank:
        // rank 5 is separate data, "13:00" stays in the title.
        assertTrue("time-led headline rank is data",
                items.get(2).optInt("commentRank", 0) == 5);
        assertTrue("time kept in title: "
                        + items.get(2).optString("title"),
                items.get(2).optString("title")
                        .startsWith("13:00 【速報】"));

        // Legacy cache titles with glued rank numbers are cleaned
        // and the rank recovered; number-led headlines without a
        // ranking marker stay untouched.
        org.json.JSONObject legacy = new org.json.JSONObject();
        legacy.put("title", "131:00【速報】東関道 乗用車とバスが衝突");
        legacy.put("commentRate", 125);
        NewsStore.cleanCachedTitle(legacy);
        assertTrue("category rank not kept as ordering data",
                legacy.optInt("overallRank", 0) == 0
                        && !legacy.has("commentRank"));
        assertTrue("legacy title cleaned: " + legacy.optString("title"),
                legacy.optString("title").startsWith("1:00【速報】"));
        org.json.JSONObject plain = new org.json.JSONObject();
        plain.put("title", "3等陸曹、母親に手紙");
        NewsStore.cleanCachedTitle(plain);
        assertTrue("plain number-led title untouched",
                plain.optString("title").startsWith("3等陸曹"));

        // Legitimate time/number-led headlines on ranking articles
        // (commentRate present, title from og:title) must not be
        // mistaken for a glued rank and mangled.
        String[][] legit = {
                {"13:00【速報】日銀が利上げ決定", "13:00【速報】"},
                {"1:00【速報】東関道で衝突事故", "1:00【速報】"},
                {"3等陸曹、母親に手紙", "3等陸曹"},
                {"5G対応エリアを拡大", "5G対応"},
                {"3.11から15年", "3.11から"},
                {"2.5倍に増加", "2.5倍"},
                {"25:00深夜の放送", "25:00"},
        };
        for (String[] c : legit) {
            org.json.JSONObject a = new org.json.JSONObject();
            a.put("title", c[0]);
            a.put("commentRate", 100);
            NewsStore.cleanCachedTitle(a);
            assertTrue("legit title untouched: " + c[0]
                            + " -> " + a.optString("title"),
                    a.optString("title").equals(c[0]));
        }
        // Glued rank + time (3-4 digits before the colon) splits
        // back into the headline time; ambiguous splits prefer
        // the 1-digit rank + two-digit hour.
        String[][] glued = {
                {"131:00【速報】東関道で衝突", "1:00【速報】東関道で衝突"},
                {"113:00【速報】日銀が利上げ", "13:00【速報】日銀が利上げ"},
                {"101:00【速報】深夜の事故", "1:00【速報】深夜の事故"},
                {"240:00【速報】未明の地震", "0:00【速報】未明の地震"},
        };
        for (String[] c : glued) {
            org.json.JSONObject a = new org.json.JSONObject();
            a.put("title", c[0]);
            a.put("commentRate", 100);
            NewsStore.cleanCachedTitle(a);
            assertTrue("glued rank stripped: " + c[0]
                            + " -> " + a.optString("title"),
                    a.optString("title").equals(c[1]));
        }

        // Legacy glued rank + publisher + date (screenshot cases):
        // "2日銀、...37年ぶり共同通信12/18(金) 11:59" cleans fully,
        // while a number-led headline with no ranking noise stays.
        String[][] dirty = {
                {"2日銀、利上げ1.5%に 今年3回目、37年ぶり共同通信"
                        + "12/18(金) 11:59",
                        "日銀、利上げ1.5%に 今年3回目、37年ぶり"},
                {"1小泉防衛大臣 3回の報告はメール"
                        + "FNNプライムオンライン（フジテレビ系）"
                        + "12/18(金) 11:32",
                        "小泉防衛大臣 3回の報告はメール"},
                {"22中国車禁止法案、米議会通過 販売を15年間禁止"
                        + "共同通信12/18(金) 6:18",
                        "中国車禁止法案、米議会通過 販売を15年間禁止"},
                {"4横浜・織田翔希が巨人入り表明 スポニチアネックス "
                        + "12/18(金) 11:08",
                        "横浜・織田翔希が巨人入り表明"},
        };
        String[] dirtySources = {
                "共同通信", "FNNプライムオンライン（フジテレビ系）",
                "共同通信", "スポニチアネックス",
        };
        for (int i = 0; i < dirty.length; i++) {
            org.json.JSONObject a = new org.json.JSONObject();
            a.put("title", dirty[i][0]);
            a.put("commentRate", 100);
            a.put("source", dirtySources[i]);
            NewsStore.cleanCachedTitle(a);
            assertTrue("dirty title cleaned: " + dirty[i][0]
                            + " -> " + a.optString("title"),
                    a.optString("title").equals(dirty[i][1]));
        }

        // Overall ranks scatter within a category: stamp by URL,
        // clear for articles outside the overall top 40.
        long now = System.currentTimeMillis();
        org.json.JSONObject domestic5 = rankedArticle(0, 100, now);
        domestic5.put("url", "https://news.yahoo.co.jp/articles/a5");
        org.json.JSONObject domestic12 = rankedArticle(0, 100, now);
        domestic12.put("url", "https://news.yahoo.co.jp/articles/a12");
        org.json.JSONObject unranked = rankedArticle(0, 100, now);
        unranked.put("url", "https://news.yahoo.co.jp/articles/zzz");
        unranked.put("overallRank", 3); // stale, must clear
        org.json.JSONObject overall5 = new org.json.JSONObject();
        overall5.put("url", domestic5.optString("url"));
        overall5.put("commentRank", 5);
        org.json.JSONObject overall12 = new org.json.JSONObject();
        overall12.put("url", domestic12.optString("url"));
        overall12.put("commentRank", 12);
        NewsStore.applyOverallRanks(
                java.util.Arrays.asList(domestic12, unranked, domestic5),
                java.util.Arrays.asList(overall5, overall12));
        assertTrue("overall rank 5 stamped",
                domestic5.optInt("overallRank", 0) == 5);
        assertTrue("overall rank 12 stamped",
                domestic12.optInt("overallRank", 0) == 12);
        assertTrue("stale overall rank cleared",
                unranked.optInt("overallRank", 0) == 0);

        // Ordering: ranked articles by rank first, then the rest by
        // composite score even if an unranked one scores higher.
        org.json.JSONObject rank2 = rankedArticle(2, 10, now);
        org.json.JSONObject rank1 = rankedArticle(1, 5, now);
        org.json.JSONObject hot = rankedArticle(0, 5000, now);
        java.util.List<org.json.JSONObject> list =
                new java.util.ArrayList<>(
                        java.util.Arrays.asList(hot, rank2, rank1));
        java.util.Collections.sort(list, (a, b) ->
                NewsStore.compareByRankThenScore(a, b, now));
        assertTrue("rank 1 first", list.get(0) == rank1);
        assertTrue("rank 2 second", list.get(1) == rank2);
        assertTrue("unranked after ranked", list.get(2) == hot);
    }

    @Test
    public void last24hCommentRanking()
            throws Exception {
        long now = System.currentTimeMillis();
        org.json.JSONObject few = rankedArticle(0, 10, now);
        org.json.JSONObject many = rankedArticle(0, 900, now);
        many.put("pubEpoch", now - 23L * 3600000);
        org.json.JSONObject oldViral = rankedArticle(0, 5000, now);
        oldViral.put("pubEpoch", now - 25L * 3600000);
        org.json.JSONObject older = rankedArticle(0, 0, now);
        older.put("pubEpoch", now - 72L * 3600000);
        java.util.List<org.json.JSONObject> list =
                new java.util.ArrayList<>(java.util.Arrays.asList(
                        older, few, oldViral, many));
        NewsStore.sortForDisplay(list, now);
        assertTrue("24h most comments first", list.get(0) == many);
        assertTrue("24h fewer comments second", list.get(1) == few);
        assertTrue("older tail newest first", list.get(2) == oldViral);
        assertTrue("oldest last", list.get(3) == older);
    }

    private org.json.JSONObject rankedArticle(int rank, int comments,
                                             long now) throws Exception {
        org.json.JSONObject a = new org.json.JSONObject();
        if (rank > 0) a.put("overallRank", rank);
        a.put("commentCount", comments);
        a.put("comments", new org.json.JSONArray());
        a.put("pubEpoch", now - 3600000);
        return a;
    }

    private void dispatch(android.widget.ListView list, int action,
                          long time, float y) {
        dispatchXY(list, action, time, 100f, y);
    }

    private void dispatchXY(android.widget.ListView list, int action,
                            long time, float x, float y) {
        android.view.MotionEvent event = android.view.MotionEvent.obtain(
                time, time, action, x, y, 0);
        list.dispatchTouchEvent(event);
        event.recycle();
    }

    private <T extends View> T findView(MainActivity activity,
                                        Class<T> type) {
        ViewGroup content = activity.findViewById(android.R.id.content);
        return findView(content, type);
    }

    private <T extends View> T findView(View view, Class<T> type) {
        if (type.isInstance(view)) return type.cast(view);
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                T found = findView(group.getChildAt(i), type);
                if (found != null) return found;
            }
        }
        return null;
    }

    @Test
    public void externalSourcesParse() throws Exception {
        // RDF: numeric character references, bookmark count,
        // image URL; title must not carry feed noise.
        String rdf = "<rdf:RDF><item rdf:about=\"https://example.com/a\">"
                + "<title>&#x65E5;&#x9280;&#x5229;&#x4E0A;&#x3052;</title>"
                + "<link>https://example.com/a</link>"
                + "<description>desc</description>"
                + "<dc:date>2026-12-18T11:53:00+09:00</dc:date>"
                + "<hatena:imageurl>https://example.com/i.jpg"
                + "</hatena:imageurl>"
                + "<hatena:bookmarkcount>181</hatena:bookmarkcount>"
                + "</item></rdf:RDF>";
        java.util.List<org.json.JSONObject> rdfItems =
                NewsStore.parseRdf(rdf, "匿名はてな", "");
        assertTrue("rdf item parsed", rdfItems.size() == 1);
        assertTrue("rdf title decoded",
                rdfItems.get(0).optString("title").equals("日銀利上げ"));
        assertTrue("rdf bookmark count",
                rdfItems.get(0).optInt("commentCount", 0) == 181);
        assertTrue("rdf image",
                rdfItems.get(0).optString("rssImage")
                        .equals("https://example.com/i.jpg"));
        assertTrue("rdf pubEpoch parsed",
                rdfItems.get(0).optLong("pubEpoch", 0) > 0);

        // 5chまとめ RDF: the feed carries only a teaser (image +
        // 続きを読む), so body stays empty for the article-page
        // prefetch and the teaser is kept cleaned as fallback.
        String matome = "<rdf:RDF><item rdf:about=\"https://jin115.com/x\">"
                + "<title>まとめ見出し</title>"
                + "<link>https://jin115.com/x</link>"
                + "<dc:date>2026-12-18T12:00:00+09:00</dc:date>"
                + "<content:encoded><![CDATA["
                + "<div class=\"center\"><img src=\"https://example.com/i.jpg\" /></div><br>\n"
                + "<a href=\"https://jin115.com/x\">続きを読む</a>\n]]>"
                + "</content:encoded>"
                + "</item></rdf:RDF>";
        java.util.List<org.json.JSONObject> items =
                NewsStore.parseRdf(matome, "5chまとめ", "オレ的ゲーム速報＠刃");
        assertTrue("matome item parsed", items.size() == 1);
        assertTrue("matome teaser not stored as body",
                items.get(0).optString("body").isEmpty()
                        && !items.get(0).optString("description")
                                .contains("続きを読む")
                        && !items.get(0).optString("description")
                                .contains("]]>"));
        assertTrue("matome comments disabled",
                items.get(0).optBoolean("commentsDisabled", false));

        // 5chまとめ update-error regression (2026-12-25):
        // plain <item> / single-quoted rdf:about shapes must
        // not parse to 0 items, and the livedoor atom.xml
        // fallback carries the same teaser-only items.
        String plainItem = "<rss version=\"2.0\"><channel>"
                + "<item><title>通常RSS見出し</title>"
                + "<link>https://hamusoku.com/archives/1.html</link>"
                + "<pubDate>Fri, 25 Dec 2026 10:00:00 +0900</pubDate>"
                + "<description>概要</description></item>"
                + "<item rdf:about='https://hamusoku.com/archives/2.html'>"
                + "<title>aboutのみ見出し</title>"
                + "<dc:date>2026-12-25T09:00:00+09:00</dc:date>"
                + "</item></channel></rss>";
        java.util.List<org.json.JSONObject> plain =
                NewsStore.parseRdf(plainItem, "5chまとめ",
                        "ハムスター速報");
        assertTrue("plain item + rdf:about fallback parsed",
                plain.size() == 2
                        && plain.get(0).optLong("pubEpoch", 0) > 0
                        && plain.get(1).optString("url").equals(
                                "https://hamusoku.com/archives/2.html"));
        String atom = "<feed xmlns=\"http://www.w3.org/2005/Atom\">"
                + "<entry><title>Atom見出し</title>"
                + "<link rel=\"alternate\" type=\"text/html\""
                + " href=\"https://hamusoku.com/archives/3.html\"/>"
                + "<published>2026-12-25T09:58:50+09:00</published>"
                + "<updated>2026-12-25T01:14:39Z</updated>"
                + "<content type=\"html\"><![CDATA["
                + "<img src=\"https://example.com/a.jpg\" /><br>"
                + "<a href=\"https://hamusoku.com/archives/3.html\">"
                + "続きを読む</a>]]></content></entry></feed>";
        java.util.List<org.json.JSONObject> atomItems =
                NewsStore.parseMatomeAtom(atom, "5chまとめ",
                        "ハムスター速報");
        assertTrue("matome atom fallback parsed",
                atomItems.size() == 1
                        && atomItems.get(0).optString("url").equals(
                                "https://hamusoku.com/archives/3.html")
                        && atomItems.get(0).optLong("pubEpoch", 0) > 0
                        && atomItems.get(0).optString("body").isEmpty()
                        && atomItems.get(0).optString("rssImage")
                                .equals("https://example.com/a.jpg")
                        && !atomItems.get(0)
                                .optString("description")
                                .contains("続きを読む"));
        // Background-job cancellation is not a source
        // failure (no 更新失敗 record / failure backoff);
        // real HTTP failures still are.
        assertTrue("cancelled is not a refresh failure",
                NewsStore.isRefreshCancellation(
                        new java.io.IOException("cancelled"))
                        && NewsStore.isRefreshCancellation(
                                new java.util.concurrent
                                        .ExecutionException(
                                                new InterruptedException()))
                        && !NewsStore.isRefreshCancellation(
                                new java.io.IOException(
                                        "HTTP 500 https://jin115.com/")));
        // The UI watchdog must outlast a legitimate slow
        // refresh (feed deadline + enrich parallel budget),
        // or the slowest source's landing is discarded and
        // its stale 更新失敗 stays on screen.
        assertTrue("refresh watchdog outlasts enrich budget",
                MainActivity.REFRESH_WATCHDOG_MS
                        > NewsStore.PARALLEL_BUDGET_MS + 60_000);
        // A different-category refresh request while one is
        // running queues instead of being dropped (mail
        // opened during a slow news enrich, and vice versa);
        // same-category joins, latest request wins the slot,
        // and a manual pull upgrades a queued silent sync.
        assertTrue("cross-category refresh queues",
                MainActivity.pendingRefreshAfter(
                        "主要", null, true, "メール", true) != null
                && "メール".equals(MainActivity
                        .pendingRefreshAfter("主要", null, true,
                                "メール", true)[0])
                && MainActivity.pendingRefreshAfter(
                        "メール", null, true, "メール", false)
                        == null
                && "0".equals(MainActivity.pendingRefreshAfter(
                        "主要", "メール", true, "メール", false)[1])
                && "5chまとめ".equals(MainActivity
                        .pendingRefreshAfter("主要", "メール",
                                true, "5chまとめ", true)[0]));

        assertFalse("はてブ removed",
                NewsStore.isSupportedCategory("はてブ"));
        assertTrue("news is Yahoo! only; 資産 categories stay",
                !NewsStore.isSupportedCategory("5chまとめ")
                        && !NewsStore.isSupportedCategory("Gigazine")
                        && !NewsStore.isSupportedCategory("Qiita")
                        && !NewsStore.isSupportedCategory("Zenn")
                        && !NewsStore.isSupportedCategory("Togetter")
                        && !NewsStore.isSupportedCategory("匿名はてな")
                        && !NewsStore.isSupportedCategory("AI")
                        && NewsStore.isSupportedCategory("主要")
                        && NewsStore.isSupportedCategory("資産:株価")
                        && NewsStore.isSupportedCategory("資産"));
        // GIGAZINE RSS 2.0: CDATA description, dc:date, no comments.
        String gigazine = "<rss version=\"2.0\"><channel>"
                + "<item><title>新ガジェット登場</title>"
                + "<link>https://gigazine.net/news/20261218-test/</link>"
                + "<description><![CDATA[概要文です。"
                + "<p><b><a href=\"https://gigazine.net/news/"
                + "20261218-test/\">続きを読む...</a></b></p>]]>"
                + "</description>"
                + "<dc:date>2026-12-18T13:04:00+09:00</dc:date></item>"
                + "</channel></rss>";
        java.util.List<org.json.JSONObject> giga =
                NewsStore.parseGigazineRss(gigazine);
        assertTrue("gigazine rss parsed", giga.size() == 1
                && giga.get(0).optString("title").equals("新ガジェット登場")
                && giga.get(0).optString("description")
                        .equals("概要文です。")
                && giga.get(0).optLong("pubEpoch") > 0
                && giga.get(0).optBoolean("commentsDisabled"));
        // デイリーポータルZ headline RSS: author, thumbnail
        // and excerpt from the CDATA description.
        String dpz = "<rss version=\"2.0\"><channel>"
                + "<item><title>鍋野菜セットを比較する</title>"
                + "<link>https://dailyportalz.jp/kiji/test</link>"
                + "<description><![CDATA[<img src=\"https://"
                + "dailyportalz.jp/thumb.jpg\">概要文です。]]>"
                + "</description>"
                + "<pubDate>Sat, 19 Dec 2026 11:00:00 +0900</pubDate>"
                + "<dc:creator>ちゅうわっと</dc:creator></item>"
                + "</channel></rss>";
        java.util.List<org.json.JSONObject> dpzItems =
                NewsStore.parseDailyPortalRss(dpz);
        assertTrue("dpz rss parsed", dpzItems.size() == 1
                && dpzItems.get(0).optString("source")
                        .equals("ちゅうわっと")
                && dpzItems.get(0).optString("rssImage").equals(
                        "https://dailyportalz.jp/thumb.jpg")
                && dpzItems.get(0).optString("description")
                        .equals("概要文です。")
                && dpzItems.get(0).optLong("pubEpoch") > 0
                && dpzItems.get(0).optBoolean("commentsDisabled"));
        // NHK 深掘り index: genre groups duplicate articles;
        // dedupe by URL and sort newest first.
        String nhk = "<a href=\"/newsweb/na/nd-20261217de1\">"
                + "<p>氷河の謎に迫る</p><time>12月17日 19:16</time></a>"
                + "<a href=\"https://news.web.nhk/newsweb/na/"
                + "nd-20261218de2\">サプライヤーの活路は "
                + "12月18日 11:17</a>"
                + "<a href=\"/newsweb/na/nd-20261217de1\">"
                + "氷河の謎に迫る 12月17日 19:16</a>"
                + "<a href=\"/newsweb/pl/other\">特集サイト</a>";
        java.util.List<org.json.JSONObject> nhkItems =
                NewsStore.parseNhkEditorialPage(nhk);
        assertTrue("nhk editorial parsed: " + nhkItems.size(),
                nhkItems.size() == 2
                && nhkItems.get(0).optString("title")
                        .equals("サプライヤーの活路は")
                && nhkItems.get(0).optString("url").equals(
                        "https://news.web.nhk/newsweb/na/"
                                + "nd-20261218de2")
                && nhkItems.get(1).optString("title")
                        .equals("氷河の謎に迫る")
                && nhkItems.get(0).optLong("pubEpoch")
                        > nhkItems.get(1).optLong("pubEpoch")
                && nhkItems.get(0).optBoolean("commentsDisabled"));
        assertFalse(NewsStore.isSupportedCategory("デイリーポータルZ")
                || NewsStore.isSupportedCategory("NHK特集"));
    }

    @Test
    public void qiitaAndZennParsed() throws Exception {
        // Qiita popular Atom feed: title/link/published/author.
        String atom = "<feed><entry>"
                + "<title>人気の技術記事</title>"
                + "<link rel=\"alternate\" type=\"text/html\" "
                + "href=\"https://qiita.com/alice/items/abc123\"/>"
                + "<published>2026-12-18T16:08:58+09:00</published>"
                + "<summary>概要テキストです</summary>"
                + "<author><name>alice</name></author>"
                + "</entry></feed>";
        java.util.List<org.json.JSONObject> qiita =
                NewsStore.parseQiitaPopularFeed(atom);
        assertTrue("qiita feed parsed", qiita.size() == 1
                && qiita.get(0).optString("title")
                        .equals("人気の技術記事")
                && qiita.get(0).optString("url").equals(
                        "https://qiita.com/alice/items/abc123")
                && qiita.get(0).optString("source").equals("@alice")
                && qiita.get(0).optLong("pubEpoch") > 0
                && qiita.get(0).optBoolean("commentsDisabled"));
        // Qiita API items: likes seed the ranking count, the
        // rendered body keeps headings/lists/code as text.
        String qiitaJson = "[{\"title\":\"新着記事\","
                + "\"url\":\"https://qiita.com/bob/items/def456\","
                + "\"created_at\":\"2026-12-19T10:00:00+09:00\","
                + "\"likes_count\":42,\"stocks_count\":7,"
                + "\"tags\":[{\"name\":\"Java\"},{\"name\":\"AI\"}],"
                + "\"user\":{\"id\":\"bob\","
                + "\"profile_image_url\":\"https://example.com/a.png\"},"
                + "\"rendered_body\":\"<h2>見出し</h2>"
                + "<p>本文の段落です。</p><ul><li>項目1</li></ul>"
                + "<pre><code>int x = 1;</code></pre>\","
                + "\"body\":\"## 見出し\"}]";
        java.util.List<org.json.JSONObject> qiitaItems =
                NewsStore.parseQiitaItemsJson(qiitaJson);
        assertTrue("qiita api parsed", qiitaItems.size() == 1
                && qiitaItems.get(0).optInt("commentCount") == 42
                && qiitaItems.get(0).optString("body")
                        .contains("■ 見出し")
                && qiitaItems.get(0).optString("body")
                        .contains("・項目1")
                && qiitaItems.get(0).optString("body")
                        .contains("int x = 1;")
                && qiitaItems.get(0).optString("description")
                        .contains("#Java"));
        // Zenn daily JSON: Tech/Idea filter, liked_count ranking.
        String zennJson = "{\"articles\":["
                + "{\"title\":\"Tech記事\",\"article_type\":\"tech\","
                + "\"path\":\"/alice/articles/tech1\","
                + "\"published_at\":\"2026-12-18T13:25:45.585+09:00\","
                + "\"liked_count\":54,\"emoji\":\"🧠\","
                + "\"user\":{\"username\":\"alice\","
                + "\"avatar_small_url\":\"https://example.com/b.png\"}},"
                + "{\"title\":\"Idea記事\",\"article_type\":\"idea\","
                + "\"path\":\"/bob/articles/idea1\","
                + "\"published_at\":\"2026-12-18T10:46:27.743+09:00\","
                + "\"liked_count\":34,\"emoji\":\"🤯\","
                + "\"user\":{\"username\":\"bob\"}}]}";
        java.util.List<org.json.JSONObject> tech =
                NewsStore.parseZennArticlesJson(zennJson, "tech");
        java.util.List<org.json.JSONObject> idea =
                NewsStore.parseZennArticlesJson(zennJson, "idea");
        java.util.List<org.json.JSONObject> all =
                NewsStore.parseZennArticlesJson(zennJson, null);
        assertTrue("zenn tech filtered", tech.size() == 1
                && tech.get(0).optString("url").equals(
                        "https://zenn.dev/alice/articles/tech1")
                && tech.get(0).optInt("commentCount") == 54
                && tech.get(0).optLong("pubEpoch") > 0);
        assertTrue("zenn idea filtered", idea.size() == 1
                && idea.get(0).optString("title").equals("Idea記事"));
        assertTrue("zenn latest unfiltered", all.size() == 2);
        // Zenn article page body: .znc container only.
        String page = "<div class=\"znc\"><h2>章タイトル</h2>"
                + "<p>Zenn本文の段落です。</p>"
                + "<pre><code><span>val</span> y = 2</code></pre></div>"
                + "<div>関連記事リンク</div>";
        String body = NewsStore.extractTechBody(page);
        assertTrue("zenn body extracted",
                body.contains("■ 章タイトル")
                && body.contains("Zenn本文の段落です。")
                && body.contains("val y = 2")
                && !body.contains("関連記事リンク"));
        assertTrue("image magic checked",
                NewsStore.looksLikeImage(new byte[] {
                        (byte) 0xFF, (byte) 0xD8, 0, 0, 0, 0, 0, 0,
                        0, 0, 0, 0})
                && !NewsStore.looksLikeImage(
                        "<html>error</html>".getBytes("UTF-8")));
    }

    @Test
    public void togetterRssAndBodyParsed() throws Exception {
        String rss = "<rss version=\"2.0\"><channel>"
                + "<item><guid>https://togetter.com/li/123</guid>"
                + "<title>話題のまとめタイトル</title>"
                + "<link>https://togetter.com/li/123</link>"
                + "<description><![CDATA[まとめの概要です]]>"
                + "</description>"
                + "<pubDate>Fri, 18 Dec 2026 16:26:50 +0900</pubDate>"
                + "</item></channel></rss>";
        java.util.List<org.json.JSONObject> items =
                NewsStore.parseTogetterRss(rss);
        assertTrue("togetter rss parsed", items.size() == 1
                && items.get(0).optString("title")
                        .equals("話題のまとめタイトル")
                && items.get(0).optString("category")
                        .equals("Togetter")
                && items.get(0).optLong("pubEpoch") > 0
                && items.get(0).optBoolean("commentsDisabled"));
        String html = "<section class=\"entry_main tweet_box\">"
                + "<div class='list_box type_tweet impl_profile '"
                + " data-index='0' data-id='1' data-user='alice'>"
                + "<p class='tweet emj'><span>最初のポスト本文です。"
                + "</span></p></div>"
                + "<figure class=\"list_box type_amazon\"><p>"
                + "<a href=\"https://example.com\">広告商品リンク</a>"
                + "</p></figure>"
                + "<div class='list_box type_tweet ' data-index='1'"
                + " data-id='2' data-user='bob'>"
                + "<p class='tweet emj'><span>二つ目のポスト<br>続き"
                + "</span></p></div></section>";
        String body = NewsStore.extractTogetterBody(html);
        assertTrue("togetter posts extracted in order",
                body.contains("@alice\n最初のポスト本文です。")
                        && body.contains("@bob\n二つ目のポスト\n続き")
                        && !body.contains("広告商品リンク"));
        // X-style structured posts: name/handle/time/avatar/photo
        // via the usedImages pack, editor heading kept in order.
        String page = "<script>var usedImages = ["
                + "\"p111/aaa_normal.jpg\","
                + "\"https:\\/\\/s.tgstc.com\\/static\\/web\\/img"
                + "\\/noicon.png\","
                + "\"mXYZ123.jpg:medium\"];</script>"
                + "<div class='list_box type_tweet impl_profile '"
                + " data-index='0' data-id='1' data-user='alice'>"
                + "<span class=\"name\"><a class=\"user_link\">"
                + "<img class=\"lzpk \" data-s=\"0\" data-e=\"1\" />"
                + "<strong class=\"emj\">アリス</strong>"
                + "<span class=\"status_name\">@alice</span></a></span>"
                + "<p class='tweet emj'><span>写真付きポスト</span></p>"
                + "<span class='status'><a class=\"link\" href=\"#\">"
                + "2026-12-18 13:46:13</a></span>"
                + "<div class=\"list_photo_box\"><figure>"
                + "<img class=\"lzpk \" data-s=\"2\" data-e=\"1\" />"
                + "</figure></div></div>"
                + "<div data-index=\"1\"><div class=\"type_markdown\">"
                + "<h2>見出しです<button>目次</button></h2></div></div>"
                + "<div class='list_box type_tweet ' data-index='2'"
                + " data-id='2' data-user='bob'>"
                + "<p class='tweet emj'><span>二つ目</span></p></div>";
        org.json.JSONArray posts = NewsStore.parseTogetterPosts(page);
        assertTrue("togetter posts structured", posts.length() == 3
                && posts.getJSONObject(0).optString("name")
                        .equals("アリス")
                && posts.getJSONObject(0).optString("handle")
                        .equals("alice")
                && posts.getJSONObject(0).optLong("timeEpoch") > 0
                && posts.getJSONObject(0).optString("avatarUrl")
                        .equals("https://pbs.twimg.com/profile_images/"
                                + "111/aaa_bigger.jpg")
                && posts.getJSONObject(0).optString("imageUrl")
                        .equals("https://pbs.twimg.com/media/"
                                + "XYZ123.jpg:medium")
                && posts.getJSONObject(0)
                        .optJSONArray("imageUrls").length() == 1
                && posts.getJSONObject(1).optString("heading")
                        .equals("見出しです")
                && posts.getJSONObject(2).optString("text")
                        .equals("二つ目"));
        // Tiny variants upgrade: :thumb (150px) -> :medium,
        // avatar _normal (48px) -> _bigger.
        assertTrue("togetter image urls upgraded",
                NewsStore.upgradeTogetterImageUrl(
                        "https://pbs.twimg.com/media/ABC.jpg:thumb")
                        .equals("https://pbs.twimg.com/media/"
                                + "ABC.jpg:medium")
                && NewsStore.upgradeTogetterImageUrl(
                        "https://pbs.twimg.com/media/ABC.png:small")
                        .equals("https://pbs.twimg.com/media/"
                                + "ABC.png:medium")
                && NewsStore.upgradeTogetterImageUrl(
                        "https://pbs.twimg.com/profile_images/"
                                + "1/x_normal.jpg")
                        .equals("https://pbs.twimg.com/profile_images/"
                                + "1/x_bigger.jpg"));
        // Multi-photo post, video thumbnail (lazy data-s=url),
        // link-card thumbnail, pager count, stale-cache check.
        String page2 = "<div class=\"pager\"><span class=\"label\">"
                + "1/3</span></div>"
                + "<script>var usedImages = ["
                + "\"mAAA.jpg:thumb\",\"mBBB.jpg:medium\","
                + "\"https:\\/\\/s.tgstc.com\\/static\\/web\\/img"
                + "\\/noimage200.png\","
                + "\"https:\\/\\/example.com\\/card.jpg\"];</script>"
                + "<div class='list_box type_tweet ' data-index='0'"
                + " data-id='1' data-user='alice'>"
                + "<p class='tweet'><span>写真2枚</span></p>"
                + "<div class=\"list_photo_box\">"
                + "<figure><img class=\"lzpk \" data-s=\"0\" /></figure>"
                + "<figure><img class=\"lzpk \" data-s=\"1\" /></figure>"
                + "</div></div>"
                + "<div class='list_box type_tweet ' data-index='1'"
                + " data-id='2' data-user='bob'>"
                + "<p class='tweet'><span>動画</span></p>"
                + "<div class=\"list_photo_box\">"
                + "<a class=\"video_wrap\" data-src=\"https://x/v.mp4\">"
                + "<img class=\"lazy \" data-s=\"https://pbs.twimg.com"
                + "/ext_tw_video_thumb/9/pu/img/t.jpg\" />"
                + "</a></div></div>"
                + "<div class='list_box type_tweet ' data-index='2'"
                + " data-id='3' data-user='carol'>"
                + "<p class='tweet'><span>リンク</span></p></div>"
                + "<figure class='list_box type_url clearfix'>"
                + "<a class=\"thumb\"><img class=\"lzpk \""
                + " data-s=\"3\" /></a>"
                + "<a class=\"title\">記事タイトル</a></figure>";
        org.json.JSONArray posts2 =
                NewsStore.parseTogetterPosts(page2);
        assertTrue("togetter multi-photo/video/card parsed",
                posts2.length() == 3
                && posts2.getJSONObject(0)
                        .optJSONArray("imageUrls").length() == 2
                && posts2.getJSONObject(0)
                        .optJSONArray("imageUrls").optString(0)
                        .endsWith("AAA.jpg:medium")
                && posts2.getJSONObject(1).optBoolean("video")
                && posts2.getJSONObject(1)
                        .optJSONArray("imageUrls").optString(0)
                        .contains("ext_tw_video_thumb")
                && posts2.getJSONObject(2)
                        .optString("cardImageUrl")
                        .equals("https://example.com/card.jpg")
                && posts2.getJSONObject(2)
                        .optString("cardTitle").equals("記事タイトル")
                && NewsStore.togetterPageCount(page2) == 3
                && !NewsStore.togetterPostsStale(posts2)
                && NewsStore.togetterPostsStale(
                        new org.json.JSONArray(
                                "[{\"text\":\"old\"}]")));
        // Old matome: pic.twitter.com link text with the photo
        // outside list_photo_box, single-quoted attrs and a
        // protocol-relative media src. The URL text goes away,
        // the photo is kept; a pic-only post still renders.
        String page3 = "<script>var usedImages = ["
                + "\"p222/bbb_normal.jpg\"];</script>"
                + "<div class='list_box type_tweet ' data-index='0'"
                + " data-id='1' data-user='mouy'>"
                + "<span class=\"name\"><img class='lzpk' data-s='0' />"
                + "<strong>mouy</strong></span>"
                + "<p class='tweet'><span>SF映画さながらの映像"
                + "<br>pic.twitter.com/IOE0rtzm7q</span></p>"
                + "<div class='photo'><a href='https://twitter.com"
                + "/mouy/status/123/photo/1'>"
                + "<img src='//pbs.twimg.com/media/OLD1.jpg:small' />"
                + "</a></div></div>"
                + "<div class='list_box type_tweet ' data-index='1'"
                + " data-id='2' data-user='bob'>"
                + "<p class='tweet'><span>監視細かすぎ"
                + " twitter.com/InteNationa/st...</span></p></div>"
                + "<div class='list_box type_tweet ' data-index='2'"
                + " data-id='3' data-user='carol'>"
                + "<p class='tweet'><span>"
                + "pic.twitter.com/AbC123</span></p>"
                + "<img data-original=\"https://pbs.twimg.com/media"
                + "/OLD2?format=jpg&amp;name=small\" /></div>";
        org.json.JSONArray posts3 =
                NewsStore.parseTogetterPosts(page3);
        assertTrue("togetter pic url becomes image, text cleaned",
                posts3.length() == 3
                && posts3.getJSONObject(0).optString("text")
                        .equals("SF映画さながらの映像")
                && posts3.getJSONObject(0)
                        .optJSONArray("imageUrls").length() == 1
                && posts3.getJSONObject(0).optString("imageUrl")
                        .equals("https://pbs.twimg.com/media/"
                                + "OLD1.jpg:medium")
                && posts3.getJSONObject(0).optString("avatarUrl")
                        .contains("bbb_bigger.jpg")
                && posts3.getJSONObject(1).optString("text")
                        .equals("監視細かすぎ")
                && posts3.getJSONObject(2).optString("text")
                        .isEmpty()
                && posts3.getJSONObject(2).optString("imageUrl")
                        .contains("name=medium")
                && !NewsStore.extractTogetterBody(page3)
                        .contains("pic.twitter.com")
                && NewsStore.togetterPostsStale(
                        new org.json.JSONArray(
                                "[{\"text\":\"x pic.twitter.com/Ab1\","
                                + "\"imageUrls\":[]}]"))
                && !NewsStore.togetterPostsStale(posts3));
        assertTrue("image magic checked",
                NewsStore.looksLikeImage(new byte[] {
                        (byte) 0xFF, (byte) 0xD8, 0, 0, 0, 0, 0, 0,
                        0, 0, 0, 0})
                && !NewsStore.looksLikeImage(
                        "<html>error</html>".getBytes("UTF-8")));
    }

    @Test
    public void anondPopularAndBodyParsed() throws Exception {
        String html = "<div id=\"popularentriesblock\"><ul>"
                + "<li><a href=\"/20261217203138\">人気の増田タイトル</a>"
                + "<span class=\"note\"><a href=\"/20261217203138#tb\""
                + " class=\"trackback\"><img src=\"x\">28</a></span></li>"
                + "<li><a href=\"/20261216140426\">二つ目のタイトル..</a>"
                + "</li></ul></div>"
                + "<div id=\"hotentriesblock\"><ul>"
                + "<li><a href=\"/20261217203138\">人気の増田タイトル</a>"
                + "</li>"
                + "<li><a href=\"/20261217161334\">注目のタイトル</a>"
                + "<span class=\"note\"><a href=\"/20261217161334#tb\""
                + " class=\"trackback\"><img src=\"x\">5</a></span></li>"
                + "</ul></div>";
        java.util.List<org.json.JSONObject> items =
                NewsStore.parseAnondPopular(html);
        assertTrue("anond popular+hot deduped", items.size() == 3
                && items.get(0).optString("url").equals(
                        "https://anond.hatelabo.jp/20261217203138")
                && items.get(0).optInt("commentCount") == 28
                && items.get(0).optLong("pubEpoch") > 0
                && items.get(1).optString("title")
                        .equals("二つ目のタイトル"));
        String entry = "<div class=\"section\">"
                + "<h3><a href=\"/20261217203138\">題</a></h3>"
                + "<p>本文の一段落目です。</p><p>二段落目<br>続き。</p>"
                + "</div><div class=\"sectionfooter\">"
                + "<p>フッターの文</p></div>";
        String body = NewsStore.extractAnondBody(entry);
        assertTrue("anond body extracted",
                body.contains("本文の一段落目です。")
                        && body.contains("二段落目\n続き。")
                        && !body.contains("フッターの文"));
    }

    @Test
    public void matomeThreadBodyExtractedFromArticlePage()
            throws Exception {
        // jin115 shape: empty article_body (image only) +
        // article_bodymore with the thread, related-article
        // self-links and an Amazon affiliate table at the tail.
        String jin = "<div class=\"article_body\">"
                + "<div class=\"center\"><img src=\"/i.jpg\"></div></div>"
                + "<div class=\"article_bodymore\">Xより<br>"
                + "■関連記事<br>"
                + "<a href=\"https://jin115.com/archives/1.html\">"
                + "<b>関連記事の見出しはこちら</b></a><br>"
                + "<blockquote class=\"twitter-tweet\">"
                + "<p>炎上したポスト本文です &mdash; 続き "
                + "https://t.co/abc123</p></blockquote>"
                + "1: 名無し 2026/12/18(金) 21:00:00 ID:abc<br>"
                + "これはひどい<br>"
                + "2: 名無し 2026/12/18(金) 21:01:00 ID:def<br>"
                + "草<br>"
                + "<table><tr><td><a href=\"https://www.amazon.co.jp/"
                + "exec/obidos/ASIN/X\">商品名</a><br>"
                + "Amazon.co.jp で詳細を見る</td></tr></table>"
                + "</div>"
                + "<div class=\"related-articles\">"
                + "<h3>「炎上」カテゴリの最新記事</h3></div>";
        String body = NewsStore.extractMatomeBody(jin);
        assertTrue("jin thread kept incl. short res lines",
                body.contains("炎上したポスト本文です")
                        && body.contains("これはひどい")
                        && body.contains("草"));
        // X post as quote block, entities decoded, t.co dropped,
        // blank line before each response header.
        assertTrue("matome quote/entities/t.co",
                body.contains("│ 炎上したポスト本文です — 続き")
                        && !body.contains("&mdash;")
                        && !body.contains("t.co")
                        && body.contains("\n\n1: 名無し"));
        assertTrue("jin chrome stripped",
                !body.contains("関連記事の見出し")
                        && !body.contains("Amazon")
                        && !body.contains("カテゴリの最新記事")
                        && !body.contains("続きを読む"));
        // hamusoku shape: article-body wraps -inner/-more copies;
        // the thread must appear once, tags/popular tail cut.
        String hamu = "<div class=\"article-body entry-content\">"
                + "<div class=\"article-body-inner\">"
                + "<div class=\"article-body-more\">"
                + "1: 名無し 2026/12/18(金) 20:42:00 ID:xyz<br>"
                + "スレ本文のレスです<br>"
                + "</div></div>"
                + "<div class=\"related-articles\">"
                + "<h3>「ニュース」カテゴリの最新記事</h3></div>"
                + "タグ ： #AI<br>今週の人気記事一覧</div>";
        String hamuBody = NewsStore.extractMatomeBody(hamu);
        assertTrue("hamu thread once, tail cut",
                hamuBody.indexOf("スレ本文のレスです")
                        == hamuBody.lastIndexOf("スレ本文のレスです")
                        && !hamuBody.contains("人気記事")
                        && !hamuBody.contains("タグ"));
        // itainews shape: main + mainmore siblings both count.
        String itai = "<div class=\"main entry-content\">"
                + "1 名前：名無し：2026/12/18(金) 08:02:50 ID:aaa<br>"
                + "最初のレス本文<br></div>"
                + "<div class=\"mainmore\">"
                + "3: 名無しどんぶらこ 2026/12/18(金) 08:03:49 ID:bbb<br>"
                + "お口に合わんだろ<br>"
                + "元スレ：https://ai.2ch.sc/test/read.cgi/x/</div>";
        String itaiBody = NewsStore.extractMatomeBody(itai);
        assertTrue("itai head+more kept, source link cut",
                itaiBody.contains("最初のレス本文")
                        && itaiBody.contains("お口に合わんだろ")
                        && !itaiBody.contains("元スレ"));
        // Teaser caches are stale; a real thread is not.
        assertTrue("teaser cache stale",
                NewsStore.matomeBodyStale("続きを読む\n]]>")
                        && NewsStore.matomeBodyStale("")
                        && !NewsStore.matomeBodyStale(body));
        // Cached teaser artifacts are cleaned on load.
        assertTrue("cached artifacts cleaned",
                NewsStore.cleanBody("続きを読む\n]]>").isEmpty());
        // GIGAZINE donation appeal removed, article text kept.
        String gigazineBody = NewsStore.cleanBody(
                "記事本文です。\n\n親愛なる読者の皆様へ。"
                        + "GIGAZINEの存続のためご支援・寄付の"
                        + "お願いをしております。");
        assertTrue("gigazine donation removed",
                gigazineBody.contains("記事本文です")
                        && !gigazineBody.contains("親愛なる読者")
                        && !gigazineBody.contains("寄付"));
        // EUC-JP pages (jin115/itainews) decode by declaration.
        byte[] euc = ("<meta charset=\"euc-jp\">"
                + "まとめ本文です").getBytes(
                        java.nio.charset.Charset.forName("EUC-JP"));
        assertTrue("euc-jp decoded",
                NewsStore.decodeText(euc).contains("まとめ本文です"));
    }

    @Test
    public void genericBodyExtractionStripsChrome() {
        // 読売-style page: nav paragraph, article, coupon/campaign
        // promos and related links around the body.
        String html = "<html><body>"
                + "<header><p>朝刊記事 紙面ビューアー 社説 English"
                + " さがす ヘルプ ログインはこちらからどうぞ</p></header>"
                + "<nav><p>政治 経済 国際 社会 地域 スポーツ"
                + " エンタメ ライフ サイエンス 教育</p></nav>"
                + "<article class=\"article-content\">"
                + "<p>長野県松本市の山中で私的な訓練に参加した隊員が"
                + "死亡した事件で、県警は関係者五人を傷害容疑で"
                + "逮捕したと発表した。捜査は続いている。</p>"
                + "<p>発表によると、五人は共謀して多数回にわたり"
                + "背中などを殴打し、重傷を負わせたとされる。"
                + "県警は認否を明らかにしていない。</p>"
                + "<p>読売新聞を検索でお気に入りに"
                + "（詳しくはこちら）</p>"
                + "<p>【投稿あり】<a href=\"/x\">「本心のない"
                + "ファッション保守なのか」高市氏の騒動を"
                + "痛烈批判した橋下氏</a></p>"
                + "<p>【関連記事】別の外部ニュースの見出しが"
                + "ここに入ります。リンク行です。</p>"
                + "<p>【速報】県警は新たな発表を行い、捜査の"
                + "進展を明らかにした。関係者への取材も"
                + "続けているという。</p>"
                + "</article>"
                + "<aside><p>【お年玉キャンペーン】高性能空気清浄機を"
                + "2人にプレゼント。新着クーポンも配布中です。</p>"
                + "<p><a href=\"/a\">関連記事タイトルその一はこちら</a>"
                + "<a href=\"/b\">関連記事タイトルその二はこちら</a>"
                + "<a href=\"/c\">関連記事タイトルその三はこちら</a></p>"
                + "</aside>"
                + "<footer><p>Copyright THE YOMIURI SHIMBUN. "
                + "All Rights Reserved. 会社案内 サイトマップ</p>"
                + "</footer></body></html>";
        String body = NewsStore.extractBody(html);
        assertTrue("article body kept",
                body.contains("傷害容疑で逮捕したと発表した")
                        && body.contains("認否を明らかにしていない")
                        // 【速報】 prose is not a related-link marker.
                        && body.contains("【速報】県警は新たな発表"));
        for (String noise : new String[] {
                "朝刊記事", "紙面ビューアー", "さがす", "ヘルプ",
                "お年玉キャンペーン", "新着クーポン", "関連記事",
                "投稿あり", "ファッション保守",
                "Copyright", "詳しくはこちら"}) {
            assertFalse("chrome stripped: " + noise,
                    body.contains(noise));
        }
        // Cached chrome glued into one paragraph is cleaned on load.
        String cached = NewsStore.cleanBody(
                "朝刊記事\n紙面ビューアー\n社説\nEnglish\nさがす\n"
                        + "ヘルプ\n\n本文の段落がここにあります。"
                        + "十分な長さの文章です。\n\n"
                        + "【お年玉キャンペーン】空気清浄機を2人に"
                        + "プレゼントします。応募はこちらから。\n\n"
                        + "【投稿あり】「外部ニュースの見出し」"
                        + "関連記事へのリンク行がここに入ります");
        assertTrue("cached body cleaned",
                cached.contains("本文の段落")
                        && !cached.contains("朝刊記事")
                        && !cached.contains("投稿あり")
                        && !cached.contains("キャンペーン"));
    }

    @Test
    public void emptyCacheStillRendersChromeAndEmptyState()
            throws Exception {
        MainActivity activity =
                Robolectric.buildActivity(MainActivity.class).create().get();
        for (int i = 0; i < 40; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            Thread.sleep(25);
        }
        layout(activity);
        assertNotNull("bottom nav missing on empty cache",
                findLastText(activity, "ニュース"));
        assertOnScreen("bottom nav",
                findLastText(activity, "ニュース"));
        // Either the empty-state text or (if a refresh landed) a status
        // line must be visible; the screen must never be blank.
        boolean hasEmpty = findContaining(activity, "記事がありません") != null;
        boolean hasStatus = findContaining(activity, "件") != null
                || findContaining(activity, "読み込み中") != null;
        assertTrue("empty state or status must show", hasEmpty || hasStatus);
    }

    @Test
    public void categorySwitchDoesNotFlashEmptyState() {
        // Mid-switch (cache still loading) the empty state must
        // stay hidden; it only shows once loading finished empty.
        assertFalse(MainActivity.showEmptyState(0, true));
        assertTrue(MainActivity.showEmptyState(0, false));
        assertFalse(MainActivity.showEmptyState(3, true));
        assertFalse(MainActivity.showEmptyState(3, false));
    }

    @Test
    public void failedRefreshKeepsCachedRowsOnScreen() {
        // Empty result from a failed/unreadable store keeps
        // the cached display; a successful fresh fetch that
        // is genuinely empty clears it; older rows never
        // overwrite newer ones.
        assertTrue(MainActivity.keepDisplayedRows(10, 0, 100, 0, 0));
        assertTrue(MainActivity.keepDisplayedRows(
                10, 0, 100, 200, 200));
        assertFalse(MainActivity.keepDisplayedRows(
                10, 0, 100, 200, 50));
        assertTrue(MainActivity.keepDisplayedRows(
                10, 5, 200, 100, 0));
        assertFalse(MainActivity.keepDisplayedRows(
                10, 5, 100, 200, 0));
        assertFalse(MainActivity.keepDisplayedRows(0, 0, 0, 0, 0));
    }

    @Test
    public void wifiAutoRefreshIsRoughButNotExcessive() {
        long now = 1_000_000_000L;
        long min = 60_000L;
        // Stale (46 min) on Wi-Fi, no recent attempt: refresh.
        assertTrue(MainActivity.shouldAutoRefresh(
                now, now - 46 * min, 0, true, false, true));
        // Fresh cache: no refresh.
        assertFalse(MainActivity.shouldAutoRefresh(
                now, now - 44 * min, 0, true, false, true));
        // Metered (mobile) network: never auto-refresh.
        assertFalse(MainActivity.shouldAutoRefresh(
                now, now - 600 * min, 0, false, false, true));
        // Attempted 10 min ago (e.g. Wi-Fi flapping): rate-limited.
        assertFalse(MainActivity.shouldAutoRefresh(
                now, now - 600 * min, now - 10 * min, true, false, true));
        // Already refreshing: no overlap.
        assertFalse(MainActivity.shouldAutoRefresh(
                now, now - 600 * min, 0, true, true, true));
        // Cadence stays rough: 30 min foreground checks;
        // background tick is linked to the rhythm.
        assertTrue(MainActivity.AUTO_CHECK_INTERVAL_MS == 30 * min);
        assertTrue(MainActivity.PERIODIC_JOB_INTERVAL_MS
                == 30 * min);
        assertTrue(NewsStore.AUTO_REFRESH_CYCLE_MS
                == 3L * 60 * min);
        // Due one job interval before the cycle ends (2.5 h),
        // failure backoff stays 1 h.
        assertTrue(NewsStore.BACKGROUND_MIN_AGE_MS
                == 150 * min);
        assertTrue(NewsStore.BACKGROUND_FAILURE_BACKOFF_MS
                == 60 * min);
        // 同期リズム options: 1h / 3h (default) / 6h / 12h /
        // off. Unknown values fall back to the default.
        assertEquals(1, NewsStore.normalizeSyncCycleHours(1));
        assertEquals(3, NewsStore.normalizeSyncCycleHours(3));
        assertEquals(6, NewsStore.normalizeSyncCycleHours(6));
        assertEquals(12, NewsStore.normalizeSyncCycleHours(12));
        assertEquals(0, NewsStore.normalizeSyncCycleHours(0));
        assertEquals(3, NewsStore.normalizeSyncCycleHours(2));
        assertEquals(3, NewsStore.normalizeSyncCycleHours(-1));
        // Due age lands inside each cycle without degenerating
        // (1h -> 50 min, so the 30-min job refreshes ~hourly,
        // not every run); off is never due.
        assertEquals(50 * min, NewsStore.backgroundMinAgeMs(
                NewsStore.syncCycleMs(1)));
        assertEquals(150 * min, NewsStore.backgroundMinAgeMs(
                NewsStore.syncCycleMs(3)));
        assertEquals(300 * min, NewsStore.backgroundMinAgeMs(
                NewsStore.syncCycleMs(6)));
        assertEquals(600 * min, NewsStore.backgroundMinAgeMs(
                NewsStore.syncCycleMs(12)));
        assertEquals(Long.MAX_VALUE,
                NewsStore.backgroundMinAgeMs(
                        NewsStore.syncCycleMs(0)));
        // Tick linked to rhythm: 30m/1h/2h/4h.
        assertEquals(30 * min, NewsStore.backgroundJobIntervalMs(
                NewsStore.syncCycleMs(1)));
        assertEquals(60 * min, NewsStore.backgroundJobIntervalMs(
                NewsStore.syncCycleMs(3)));
        assertEquals(120 * min, NewsStore.backgroundJobIntervalMs(
                NewsStore.syncCycleMs(6)));
        assertEquals(240 * min, NewsStore.backgroundJobIntervalMs(
                NewsStore.syncCycleMs(12)));
        // Batch covers all keys within each cycle.
        int keys = NewsStore.allAutoRefreshKeys().size();
        for (int hours : new int[]{1, 3, 6, 12}) {
            long cycle = NewsStore.syncCycleMs(hours);
            long runs = cycle
                    / NewsStore.backgroundJobIntervalMs(cycle);
            assertTrue(hours + "h batch covers cycle",
                    NewsStore.backgroundBatchSize(cycle) * runs
                            >= keys);
        }
        assertEquals(4, NewsStore.backgroundBatchSize(
                NewsStore.syncCycleMs(1)));
        assertEquals(3, NewsStore.backgroundBatchSize(
                NewsStore.syncCycleMs(3)));
        assertEquals(3, NewsStore.backgroundBatchSize(
                NewsStore.syncCycleMs(6)));
        assertEquals(3, NewsStore.backgroundBatchSize(
                NewsStore.syncCycleMs(12)));
        assertEquals(0, NewsStore.backgroundBatchSize(
                NewsStore.syncCycleMs(0)));
    }

    @Test
    public void assetSnapshotRows() throws Exception {
        org.json.JSONObject snapshot = new org.json.JSONObject(
                "{\"totalYen\":1234567,\"dayChangeYen\":-8901,"
                + "\"categories\":[{\"name\":\"株式\","
                + "\"amountYen\":1000000,\"accounts\":[{\"name\":"
                + "\"SBI証券\",\"amountYen\":1000000},"
                + "{\"name\":\"ゆうちょ銀行\","
                + "\"amountYen\":100}]}],"
                + "\"holdings\":[{\"name\":\"ファンドA\","
                + "\"category\":\"投資信託\",\"institution\":"
                + "\"SBI証券\",\"account\":\"特定\","
                + "\"valueYen\":234567},{\"name\":\"普通預金\","
                + "\"category\":\"普通預金\",\"institution\":"
                + "\"ゆうちょ銀行\",\"account\":\"\","
                + "\"valueYen\":116728}],"
                + "\"debts\":[{\"name\":\"楽天カード リボ\","
                + "\"balanceYen\":481674,\"monthlyPaymentYen\":16080,"
                + "\"principalYen\":9000,\"feeYen\":7080,"
                + "\"rateBps\":1764,\"nextPaymentDate\":"
                + "\"2026-12-28\"}],"
                + "\"recurringPayments\":[{\"name\":\"家賃\","
                + "\"amountYen\":35330,\"bank\":\"ゆうちょ銀行\","
                + "\"nextPaymentDate\":\"2026-12-28\","
                + "\"intervalMonths\":1,\"dayOfMonth\":27}],"
                + "\"history\":[{\"date\":\"2026-12-18\","
                + "\"totalYen\":1243468},{\"date\":\"2026-12-19\","
                + "\"totalYen\":1234567}],"
                + "\"updatedAt\":\"2026-12-18T23:00:00.000Z\"}");
        java.util.List<org.json.JSONObject> rows =
                NewsStore.parseAssetSnapshot(snapshot);
        // Dashboard + 支払いリスト only: the 保有資産 holdings
        // list was removed (口座別一覧 already lists every
        // account), debts live in 口座別一覧, and category
        // rows are not duplicated.
        assertTrue("asset rows: " + rows.size(), rows.size() == 2);
        // 支払いリスト is the trailing row.
        org.json.JSONObject paymentRow = rows.get(1);
        assertEquals("支払いリスト",
                paymentRow.optString("marketName"));
        org.json.JSONArray payments =
                paymentRow.optJSONArray("assetPayments");
        // 家賃・楽天 are 先回り into 来月支払い too (Jan 27).
        assertTrue(payments != null && payments.length() == 4);
        org.json.JSONObject rakutenPay = payments.optJSONObject(1);
        assertEquals("楽天カード",
                rakutenPay.optString("name"));
        assertTrue(rakutenPay.optLong("amount") == 16080);
        assertEquals("2026-12-28", rakutenPay.optString("date"));
        assertEquals("ゆうちょ銀行", rakutenPay.optString("bank"));
        // ゆうちょ残高 ¥100 in this fixture cannot cover ¥16,080.
        assertTrue(rakutenPay.optBoolean("hasBalance"));
        assertFalse(rakutenPay.optBoolean("sufficient"));
        assertTrue(rakutenPay.optString("statusText")
                .contains("不足 ¥51,310"));
        // Recurring bank debit (家賃) joins the same list and
        // cumulative sufficiency check.
        org.json.JSONObject rentPay = payments.optJSONObject(0);
        // 支払いリスト is exactly 今月支払い / 来月支払い groups
        // (snapshot month = 2026-12 JST): Dec 28 payments are
        // 今月, January ones 来月, February+ excluded for now.
        assertEquals("今月支払い (12月)", rentPay.optString("group"));
        assertEquals("今月支払い (12月)", rakutenPay.optString("group"));
        long dec19 = 1797634800000L; // 2026-12-19 08:00 JST
        assertEquals("来月支払い (1月)",
                NewsStore.paymentGroup("2027-01-31", dec19));
        assertEquals("",
                NewsStore.paymentGroup("2027-02-15", dec19));
        assertEquals("家賃", rentPay.optString("name"));
        assertTrue(rentPay.optLong("amount") == 35330);
        assertTrue(rakutenPay.optLong("cumulativeYen") == 51410);
        // 来月分: 家賃 ¥35,330 on Jan 27 (nominal 27th, not
        // the weekend-shifted Dec 28 + 1 month) and 楽天
        // リボ ¥15,948 (元金 ¥9,000 + 手数料 ¥6,948 on the
        // post-December balance ¥472,674).
        org.json.JSONObject rentJan = payments.optJSONObject(2);
        assertEquals("家賃", rentJan.optString("name"));
        assertEquals("2027-01-27", rentJan.optString("date"));
        assertEquals("来月支払い (1月)", rentJan.optString("group"));
        org.json.JSONObject rakutenJan = payments.optJSONObject(3);
        assertEquals("楽天カード",
                rakutenJan.optString("name"));
        assertEquals("2027-01-27", rakutenJan.optString("date"));
        assertTrue(rakutenJan.optLong("amount") == 15948);
        assertTrue(rakutenJan.optString("detail")
                .contains("手数料 ¥6,948"));
        // Heading carries the group total.
        assertEquals("今月支払い (12月) 総額51,410",
                NewsStore.paymentGroupHeading(
                        "今月支払い (12月)", 51410));
        assertEquals("来月支払い (1月) 総額51,278",
                NewsStore.paymentGroupHeading(
                        "来月支払い (1月)", 35330 + 15948));
        assertEquals("純資産", rows.get(0).optString("marketName"));
        assertEquals("¥1,234,567",
                rows.get(0).optString("marketPrice"));
        assertTrue(rows.get(0).optString("marketChange")
                .startsWith("前日比 -¥8,901"));
        // History truncated to start 2026-12-19 (12-18 dropped).
        assertTrue(rows.get(0).optJSONArray("marketSeries")
                .length() == 1);
        // MF-style dashboard header data.
        assertTrue(rows.get(0).optBoolean("assetDashboard"));
        assertTrue(rows.get(0).optLong("assetGross") == 1000000);
        assertTrue(rows.get(0).optJSONArray("assetCategories")
                .length() == 1);
        assertEquals("SBI証券", rows.get(0)
                .optJSONArray("assetAccounts").optJSONObject(0)
                .optString("name"));
        // No holdings rows below the dashboard.
        for (org.json.JSONObject row : rows) {
            assertFalse("ファンドA".equals(
                    row.optString("marketName")));
            assertFalse("普通預金".equals(
                    row.optString("marketName")));
        }
        // Debt detail rides on the dashboard for the 口座別一覧
        // debt-row tap; no debt row in the bottom list.
        for (org.json.JSONObject row : rows) {
            assertFalse(row.optString("marketName")
                    .startsWith("借金："));
        }
        org.json.JSONArray debtDetails =
                rows.get(0).optJSONArray("assetDebtDetails");
        assertTrue(debtDetails != null
                && debtDetails.length() == 1);
        org.json.JSONObject debtRow = debtDetails.optJSONObject(0);
        // 口座別一覧 gains the debt row (not in categories here)
        // with a link to that detail, liabilities below assets.
        org.json.JSONArray dashAccounts =
                rows.get(0).optJSONArray("assetAccounts");
        org.json.JSONObject debtAccount =
                dashAccounts.optJSONObject(
                        dashAccounts.length() - 1);
        assertEquals("楽天カード",
                debtAccount.optString("name"));
        assertTrue(debtAccount.optLong("amount") == -481674);
        assertTrue(debtAccount.optInt("debtDetailIndex", -1) == 0);
        // No auxiliary notes anywhere in 口座別一覧.
        assertTrue("account note removed: " + debtAccount,
                debtAccount.optString("note").isEmpty());
        assertEquals("借金：楽天カード",
                debtRow.optString("marketName"));
        assertEquals("-¥481,674", debtRow.optString("marketPrice"));
        assertTrue(debtRow.optString("marketChange")
                .contains("今月支払 ¥16,080"));
        assertTrue(debtRow.optString("body")
                .contains("114回（9年6か月）"));
        assertTrue(debtRow.optString("body")
                .contains("手数料総額　¥323,390"));
        // Credit-card usage section (native parity).
        org.json.JSONObject card = new org.json.JSONObject(
                "{\"monthTotalYen\":21671,\"prevMonthTotalYen\":12815,"
                + "\"month\":\"2026-12\",\"prevMonth\":\"2026-11\","
                + "\"prevItems\":[{\"date\":\"2026-11-30\","
                + "\"place\":\"店P\",\"amountYen\":4648}],\"items\":["
                + "{\"date\":\"2026-12-18\",\"place\":\"AMAZON\","
                + "\"amountYen\":10000,\"detail\":\"イヤホン\"},"
                + "{\"date\":\"2026-12-17\",\"place\":\"AMAZON\","
                + "\"amountYen\":2000},"
                + "{\"date\":\"2026-12-16\",\"place\":\"電気\","
                + "\"amountYen\":7912},"
                + "{\"date\":\"2026-12-15\",\"place\":\"店A\","
                + "\"amountYen\":1000},"
                + "{\"date\":\"2026-12-14\",\"place\":\"店B\","
                + "\"amountYen\":500},"
                + "{\"date\":\"2026-12-13\",\"place\":\"店C\","
                + "\"amountYen\":259}],"
                + "\"updatedAt\":\"2026-12-18T23:00:00.000Z\"}");
        java.util.List<org.json.JSONObject> cardRows =
                NewsStore.parseAssetSnapshot(snapshot, card);
        org.json.JSONObject dash = cardRows.get(0);
        assertTrue(dash.optBoolean("cardUsage"));
        assertTrue(dash.optLong("cardTotal") == 21671);
        assertTrue(dash.optLong("cardRemaining") == 8329);
        assertTrue(NewsStore.cardRemainingYen(35000) == -5000);
        org.json.JSONArray places = dash.optJSONArray("cardPlaces");
        // Top 4 merchants (AMAZON merged) + その他, summing to total.
        assertTrue("places: " + places, places.length() == 5);
        assertEquals("AMAZON",
                places.optJSONObject(0).optString("name"));
        assertTrue(places.optJSONObject(0).optLong("amount")
                == 12000);
        assertEquals("その他",
                places.optJSONObject(4).optString("name"));
        assertTrue(places.optJSONObject(4).optLong("amount")
                == 259);
        assertTrue(dash.optJSONArray("cardRecent").length() == 3);
        // 使った額: all items this month + last month toggle data.
        assertTrue(dash.optJSONArray("cardItems").length() == 6);
        assertTrue(dash.optJSONArray("cardPrevItems").length() == 1);
        assertTrue(dash.optLong("cardPrevTotal") == 12815);
        assertEquals("2026-12", dash.optString("cardMonth"));
        assertEquals("2026-11", dash.optString("cardPrevMonth"));
        assertEquals("AMAZON (イヤホン)", NewsStore.cardPlaceLabel(
                dash.optJSONArray("cardRecent").optJSONObject(0)));
        // 使った額明細: detail goes on its own second line;
        // items without detail stay single-line (empty label).
        assertEquals("(イヤホン)", NewsStore.cardDetailLabel(
                dash.optJSONArray("cardItems").optJSONObject(0)));
        assertEquals("", NewsStore.cardDetailLabel(
                dash.optJSONArray("cardItems").optJSONObject(1)));
        assertTrue(dash.optString("body")
                .contains("AMAZON (イヤホン)"));
        // Bottom order: 家計簿/天気/ニュース/メール/カクヨム/XXX
        // (フェリス tab removed 2026-12-28);
        // startup default is ニュース > Yahoo! > 主要.
        assertEquals("資産", MainActivity.SOURCES[0]);
        // Tab shows as 家計簿; internal key and the 資産
        // category stay 資産.
        assertEquals("家計簿",
                MainActivity.bottomTabLabel("資産"));
        assertEquals("メール",
                MainActivity.bottomTabLabel("メール"));
        assertEquals("天気", MainActivity.SOURCES[1]);
        assertEquals("ニュース", MainActivity.SOURCES[2]);
        assertEquals("メール", MainActivity.SOURCES[3]);
        assertEquals("カクヨム", MainActivity.SOURCES[4]);
        assertEquals("LLM", MainActivity.SOURCES[5]);
        assertEquals("マイホーム", MainActivity.SOURCES[6]);
        assertEquals("XXX", MainActivity.SOURCES[7]);
        assertEquals(8, MainActivity.SOURCES.length);
        // 睡眠 system removed: no tab, no auto-refresh key.
        assertFalse(NewsStore.allAutoRefreshKeys()
                .contains("睡眠"));
        assertEquals(0,
                NewsStore.sourceCategoryLabels("睡眠").length);
        assertEquals("Yahoo!", MainActivity.DEFAULT_SOURCE);
        assertTrue(MainActivity.isNewsService("Yahoo!"));
        assertFalse(MainActivity.isNewsService("Togetter"));
        assertFalse(MainActivity.isNewsService("Gigazine"));
        assertEquals("ニュース",
                MainActivity.bottomTabOf("Yahoo!"));
        // Olive normal unpaid appears in 口座別一覧 as a negative
        // estimate from the mail aggregation (electricity incl.),
        // and is reflected in debt/net.
        // Unpaid = last month (Nov ¥12,815, drawn Dec 26) + this
        // month so far (Dec ¥21,671, drawn Jan 26).
        assertTrue(NewsStore.oliveNormalUnpaidYen(card,
                1797634800000L) == -34486);
        org.json.JSONArray accounts =
                dash.optJSONArray("assetAccounts");
        org.json.JSONObject olive = null;
        for (int i = 0; i < accounts.length(); i++) {
            org.json.JSONObject account = accounts.optJSONObject(i);
            if ("Oliveカード".equals(
                    account.optString("name"))) {
                olive = account;
            }
        }
        assertTrue("olive account: " + accounts, olive != null);
        assertTrue(olive.optLong("amount") == -34486);
        assertTrue("olive note removed: " + olive,
                olive.optString("note").isEmpty());
        assertTrue(dash.optLong("assetNet") == 1234567 - 34486);
        assertTrue(dash.optString("body")
                .contains("Oliveカード　-¥34,486"));
        // Olive payment joins 支払いリスト, debiting 三井住友銀行
        // (balance unknown until that bank is linked).
        org.json.JSONArray cardPayments = cardRows.get(
                cardRows.size() - 1).optJSONArray("assetPayments");
        assertTrue(cardPayments != null
                && cardPayments.length() == 6);
        org.json.JSONObject olivePay = null;
        for (int i = 0; i < cardPayments.length(); i++) {
            org.json.JSONObject payment =
                    cardPayments.optJSONObject(i);
            if ("Oliveカード".equals(payment.optString("name"))) {
                olivePay = payment;
            }
        }
        assertTrue("olive payment: " + cardPayments,
                olivePay != null);
        // This month's Olive payment is last month's usage
        // (Nov notices ¥4,648 + Nov Octopus bill ¥8,167).
        org.json.JSONObject oliveDecPay = null;
        for (int i = 0; i < cardPayments.length(); i++) {
            org.json.JSONObject payment =
                    cardPayments.optJSONObject(i);
            if ("Oliveカード".equals(payment.optString("name"))
                    && "2026-12-28".equals(
                            payment.optString("date"))) {
                oliveDecPay = payment;
            }
        }
        assertTrue("olive dec payment: " + cardPayments,
                oliveDecPay != null);
        assertEquals("今月支払い (12月)",
                oliveDecPay.optString("group"));
        assertTrue(oliveDecPay.optLong("amount") == 12815);
        assertEquals("来月支払い (1月)", olivePay.optString("group"));
        assertEquals("三井住友銀行", olivePay.optString("bank"));
        // Olive: 月末締め・翌月26日払い (Dec usage -> Jan 26).
        assertEquals("2027-01-26", olivePay.optString("date"));
        assertTrue(olivePay.optLong("amount") == 21671);
        assertFalse(olivePay.optBoolean("hasBalance"));
        assertEquals("残高不明", olivePay.optString("statusText"));
        // 家計簿 tab categories: 資産 / 支出 / 口座引き落とし.
        org.json.JSONArray assetLabels = new org.json.JSONArray(
                NewsStore.sourceCategoryLabels("資産"));
        assertEquals("[\"資産\",\"支出\",\"口座引き落とし\",\"株価\"]",
                assetLabels.toString());
        assertEquals("資産",
                NewsStore.sourceCategoryKey("資産", "資産"));
        // Renamed categories keep their pre-rename store keys.
        assertEquals("資産:使った額",
                NewsStore.sourceCategoryKey("資産", "支出"));
        assertEquals("資産:支払い管理",
                NewsStore.sourceCategoryKey("資産", "口座引き落とし"));
        assertEquals("資産:株価",
                NewsStore.sourceCategoryKey("資産", "株価"));
        // 株価 is no longer a bottom tab.
        assertFalse(java.util.Arrays.asList(MainActivity.SOURCES)
                .contains("株価"));
        // Fund NAV parsing + code mapping (kinds follow MF
        // holdings; unknown funds fall back to holding value).
        assertEquals("04311181", NewsStore.fundCodeForName(
                "iFreeNEXT FANG+インデックス"));
        assertEquals("", NewsStore.fundCodeForName("未知ファンド"));
        // MF name variants: spacing / S&P500 naming / full-width.
        assertEquals("04314208", NewsStore.fundCodeForName(
                "iFreeレバレッジFANG+"));
        assertEquals("04314208", NewsStore.fundCodeForName(
                "iFreeレバレッジ FANG+"));
        assertEquals("03311187", NewsStore.fundCodeForName(
                "eMAXIS Slim 米国株式（S&P500）"));
        assertEquals("03311187", NewsStore.fundCodeForName(
                "eMAXIS Slim S&P500"));
        assertEquals("9I31115A", NewsStore.fundCodeForName(
                "楽天日本株４．３倍ブル"));
        // Current Yahoo markup nests spans between every token.
        String[] navNested = NewsStore.parseFundNav(
                "<span class=\"_CommonPriceBoard__price_x\">"
                + "<span><span>94,111</span></span></span>"
                + "<dl><dt>前日比</dt><dd><span><span>+4,077</span>"
                + "</span><span><span>(</span><span>+4.53</span>"
                + "<span>%</span><span>)</span></span></dd></dl>"
                + "<ul><li><time>12/18</time></li></ul>");
        assertTrue(navNested != null
                && "94,111".equals(navNested[0])
                && navNested[1].contains("+4,077")
                && "12/18".equals(navNested[2]));
        // NAV history page -> graph series (newest first).
        java.util.List<String[]> fundHistory =
                NewsStore.parseFundHistory(
                        "<table><tr><td>2026/12/18</td>"
                        + "<td>94,111</td><td>+4,077</td></tr>"
                        + "<tr><td>2026/12/17</td>"
                        + "<td>90,034</td><td>+2,031</td></tr>"
                        + "<tr><td>2026/12/16</td>"
                        + "<td>88,003</td><td>-695</td></tr>"
                        + "</table>");
        assertTrue(fundHistory.size() == 3
                && "94,111".equals(fundHistory.get(0)[1])
                && NewsStore.parseYenAmount(
                        fundHistory.get(2)[2]) == -695);
        String[] nav = NewsStore.parseFundNav(
                "<div class=\"CommonPriceBoard__price_x\">"
                + "<span>94,111</span> 前日比 +4,077 "
                + "( +4.53 % ) 12/18</div>");
        assertEquals("+4,077 (+4.53%)",
                NewsStore.signedFundChange("4,077 (4.53%)"));
        assertEquals("-123 (-0.10%)",
                NewsStore.signedFundChange("-123 (-0.10%)"));
        // 日経225先物（ラージ）only; no CME / ドル建て row.
        assertEquals("日経225先物（ラージ）",
                NewsStore.MARKET_INSTRUMENTS[0][0]);
        for (String[] inst : NewsStore.MARKET_INSTRUMENTS) {
            assertFalse(inst[0].contains("CME"));
            assertFalse(inst[0].contains("ドル建"));
        }
        assertTrue(nav != null && "94,111".equals(nav[0])
                && nav[1].contains("+4,077")
                && "12/18".equals(nav[2]));
        // 使った額: card dashboard row only.
        java.util.List<org.json.JSONObject> spentRows =
                NewsStore.parseAssetSnapshot(snapshot, card, "spent");
        assertTrue(spentRows.size() == 1);
        assertEquals("spent",
                spentRows.get(0).optString("assetView"));
        assertTrue(spentRows.get(0).optBoolean("cardUsage"));
        // 支払い: payment list only.
        java.util.List<org.json.JSONObject> payRows =
                NewsStore.parseAssetSnapshot(
                        snapshot, card, "payments");
        assertTrue(payRows.size() == 1);
        assertTrue(payRows.get(0)
                .optJSONArray("assetPayments") != null);
        // 資産: dashboard only, no payment list.
        java.util.List<org.json.JSONObject> assetRows =
                NewsStore.parseAssetSnapshot(
                        snapshot, card, "assets");
        for (org.json.JSONObject row : assetRows) {
            assertTrue(row.optJSONArray("assetPayments") == null);
        }
        assertEquals("assets",
                assetRows.get(0).optString("assetView"));
        assertTrue(assetRows.size() == 1);
        // Assets above, liabilities below, even when the liability
        // is larger than a small asset account.
        assertEquals("SBI証券",
                accounts.optJSONObject(0).optString("name"));
        assertEquals("ゆうちょ銀行",
                accounts.optJSONObject(1).optString("name"));
        // Liabilities below assets, largest first: 楽天リボ
        // (-481,674) above Olive (-21,671).
        assertEquals("楽天カード",
                accounts.optJSONObject(2).optString("name"));
        assertEquals("Oliveカード",
                accounts.optJSONObject(3).optString("name"));
        assertTrue(NewsStore.compareAssetAmounts(100, -999999) < 0);
        assertTrue(NewsStore.compareAssetAmounts(-100, -999999) > 0);
        assertTrue(NewsStore.compareAssetAmounts(100, 999999) > 0);
        assertTrue(dash.optString("body")
                .contains("クレカ利用額　¥21,671"));
        assertTrue(dash.optString("body")
                .contains("あと使える額　¥8,329"));
        // SMBC revolving (minimum / 長期コース) + normal unpaid debts.
        assertTrue(NewsStore.smbcRevolvingPayment(782000) == 40000);
        assertTrue(NewsStore.smbcRevolvingPayment(100000) == 5000);
        assertTrue(NewsStore.smbcRevolvingPayment(100001) == 10000);
        // Current 設定額 ¥20,000 (below the ¥40,000 official
        // minimum): fixed-payment simulation.
        long[] smbcSim = NewsStore.simulateSmbcRevolving(
                782000, 1500, 20000);
        assertTrue("smbc months: " + smbcSim[0], smbcSim[0] == 55);
        assertTrue("smbc fee: " + smbcSim[1], smbcSim[1] == 298093);
        // 現金 − 今月支払額 heading: 余剰 / 不足.
        assertEquals("余剰 ¥65,320",
                NewsStore.cashSurplusText(122618, 57298));
        assertEquals("不足 ¥10,000",
                NewsStore.cashSurplusText(40000, 50000));
        // 余剰の原資は銀行預金のみ: SBI証券の
        // 預り金・MRFや投資信託は含めない。
        org.json.JSONArray surplusCategories =
                new org.json.JSONArray(
                "[{\"name\":\"普通預金\",\"amountYen\":116728,"
                + "\"accounts\":[{\"name\":\"ゆうちょ銀行\","
                + "\"amountYen\":112028},{\"name\":\"三井住友銀行\","
                + "\"amountYen\":4700}]},"
                + "{\"name\":\"預り金・MRF\",\"amountYen\":112705,"
                + "\"accounts\":[{\"name\":\"SBI証券\","
                + "\"amountYen\":112705}]},"
                + "{\"name\":\"投資信託\",\"amountYen\":103119,"
                + "\"accounts\":[{\"name\":\"SBI証券\","
                + "\"amountYen\":103119}]}]");
        assertTrue(NewsStore.bankCashYen(surplusCategories)
                == 116728L);
        assertTrue(NewsStore.bankCashYen(
                new org.json.JSONArray()) == null);
        org.json.JSONObject snapshot2 = new org.json.JSONObject(
                snapshot.toString());
        snapshot2.put("debts", new org.json.JSONArray(
                "[{\"name\":\"三井住友カード リボ\","
                + "\"kind\":\"smbc-revolving\","
                + "\"balanceYen\":782000,"
                + "\"monthlyPaymentYen\":20000,"
                + "\"principalYen\":10225,\"feeYen\":9775,"
                + "\"rateBps\":1500,"
                + "\"nextPaymentDate\":\"2027-01-10\"},"
                + "{\"name\":\"三井住友カード 通常未払\","
                + "\"kind\":\"smbc-normal\","
                + "\"balanceYen\":79000,"
                + "\"monthlyPaymentYen\":79000,"
                + "\"principalYen\":79000,\"feeYen\":0,"
                + "\"rateBps\":0,"
                + "\"nextPaymentDate\":\"2027-01-10\"}]"));
        java.util.List<org.json.JSONObject> debtRows =
                NewsStore.parseAssetSnapshot(snapshot2);
        // Dashboard + trailing 支払いリスト row even with two
        // debts; no holdings rows.
        assertTrue("debt rows listed: " + debtRows.size(),
                debtRows.size() == 2);
        org.json.JSONArray smbcPayments = debtRows.get(1)
                .optJSONArray("assetPayments");
        // 通常分＋リボは合計1行（内訳併記）: 家賃 + 三井住友合計.
        // 家賃 Dec + Jan (先回り) + 三井住友合計.
        assertTrue(smbcPayments != null
                && smbcPayments.length() == 3);
        assertEquals("ゆうちょ銀行",
                smbcPayments.optJSONObject(0).optString("bank"));
        org.json.JSONObject smbcCombined =
                smbcPayments.optJSONObject(1);
        assertEquals("三井住友カード",
                smbcCombined.optString("name"));
        assertTrue(smbcCombined.optLong("amount") == 99000);
        assertEquals("通常分 ¥79,000＋リボ ¥20,000",
                smbcCombined.optString("detail"));
        // 口座引き落とし body: one item per line, no
        // breakdown explanation (user request 2026-12-20).
        assertTrue(!debtRows.get(1).optString("body")
                .contains("通常分"));
        assertTrue(!debtRows.get(1).optString("body")
                .contains("リボ"));
        // 翌月繰越 dated the month's last day (unsigned);
        // 前月繰越 dated the month's first day, income-style
        // with "+" (user request 2026-12-20).
        // (snapshot2 has no bank cash, so use a cash-bearing
        // clone for the body check.)
        org.json.JSONObject snapshot3 = new org.json.JSONObject(
                snapshot2.toString());
        snapshot3.put("categories", new org.json.JSONArray(
                "[{\"name\":\"普通預金\",\"amountYen\":200000,"
                + "\"accounts\":[{\"name\":\"ゆうちょ銀行\","
                + "\"amountYen\":200000}]}]"));
        String carryBody = NewsStore.parseAssetSnapshot(
                snapshot3).get(1).optString("body");
        assertTrue(carryBody.contains(
                "2026-12-31　翌月繰越　¥164,670"));
        assertTrue(carryBody.contains(
                "2027-01-31　翌月繰越　¥30,340"));
        assertTrue(!debtRows.get(1).optString("body")
                .contains("月末残り"));
        assertTrue(carryBody.contains(
                "2026-12-01　前月繰越　+¥200,000"));
        assertTrue(carryBody.contains(
                "2027-01-01　前月繰越　+¥164,670"));
        // Negative month-end balance reads 不足 with a
        // signed amount instead of 翌月繰越 (2026-12-21).
        org.json.JSONObject snapshot4 = new org.json.JSONObject(
                snapshot2.toString());
        snapshot4.put("categories", new org.json.JSONArray(
                "[{\"name\":\"普通預金\",\"amountYen\":10000,"
                + "\"accounts\":[{\"name\":\"ゆうちょ銀行\","
                + "\"amountYen\":10000}]}]"));
        String shortBody = NewsStore.parseAssetSnapshot(
                snapshot4).get(1).optString("body");
        assertTrue(shortBody, shortBody.contains(
                "2026-12-31　不足　-¥25,330"));
        assertTrue(shortBody, !shortBody.contains("翌月繰越"));
        long dec19b = 1797634800000L; // 2026-12-19 JST
        assertEquals("12/31",
                MainActivity.monthEndText(dec19b, 0));
        assertEquals("1/31",
                MainActivity.monthEndText(dec19b, 1));
        assertEquals("12/1",
                MainActivity.monthStartText(dec19b, 0));
        assertEquals("1/1",
                MainActivity.monthStartText(dec19b, 1));
        assertTrue(smbcCombined.optLong("cumulativeYen")
                == 134330);
        org.json.JSONArray smbcDetails = debtRows.get(0)
                .optJSONArray("assetDebtDetails");
        assertTrue(smbcDetails != null
                && smbcDetails.length() == 2);
        org.json.JSONObject smbcRow =
                smbcDetails.optJSONObject(0);
        assertEquals("-¥861,000", smbcRow.optString("marketPrice"));
        assertTrue(smbcRow.optString("marketChange")
                .contains("今月支払 ¥20,000（元金¥10,225＋手数料¥9,775）"));
        assertTrue(smbcRow.optString("body").contains("55回"));
        assertTrue(smbcRow.optString("body")
                .contains("手数料総額　¥298,093"));
        assertTrue(smbcRow.optString("body")
                .contains("公式最低額"));
        assertTrue(smbcRow.optString("body")
                .contains("¥40,000"));
        org.json.JSONObject normalRow =
                smbcDetails.optJSONObject(1);
        assertEquals("-¥79,000", normalRow.optString("marketPrice"));
        assertTrue(normalRow.optString("body")
                .contains("1回払い等"));
        assertFalse(normalRow.optString("body")
                .contains("通常未払"));
        assertEquals("借金：三井住友カード",
                normalRow.optString("marketName"));
        // 口座別一覧: 通常分＋リボは「三井住友カード」1行に
        // 統合され金額は合算、補助文なし。
        org.json.JSONArray smbcAccounts = debtRows.get(0)
                .optJSONArray("assetAccounts");
        org.json.JSONObject smbcAccount = null;
        int smbcAccountCount = 0;
        for (int i = 0; i < smbcAccounts.length(); i++) {
            org.json.JSONObject account =
                    smbcAccounts.optJSONObject(i);
            assertFalse("三井住友カード リボ".equals(
                    account.optString("name")));
            if ("三井住友カード".equals(
                    account.optString("name"))) {
                smbcAccount = account;
                smbcAccountCount++;
            }
        }
        assertTrue("smbc account: " + smbcAccounts,
                smbcAccount != null && smbcAccountCount == 1);
        assertTrue(smbcAccount.optLong("amount") == -861000);
        assertTrue("smbc note removed: " + smbcAccount,
                smbcAccount.optString("note").isEmpty());
        assertTrue(smbcRow.optString("body").contains(
                "内訳　通常分 ¥79,000＋リボ ¥782,000"));
        // Negative net assets: percent base is yesterday's gross,
        // never "+-8.90%", and a debt-inclusion cliff is labeled.
        org.json.JSONObject neg = new org.json.JSONObject(
                "{\"totalYen\":-1116812,\"dayChangeYen\":109134,"
                + "\"categories\":[{\"name\":\"普通預金\","
                + "\"amountYen\":116728,\"accounts\":[]},"
                + "{\"name\":\"投資信託\",\"amountYen\":109134,"
                + "\"accounts\":[]},{\"name\":\"負債\","
                + "\"amountYen\":-1342674,\"accounts\":[]}],"
                + "\"holdings\":[],\"debts\":[],"
                + "\"history\":[{\"date\":\"2026-12-18\","
                + "\"totalYen\":116728},{\"date\":\"2026-12-19\","
                + "\"totalYen\":-1116812}],"
                + "\"updatedAt\":\"2026-12-18T23:00:00.000Z\"}");
        org.json.JSONObject negDash =
                NewsStore.parseAssetSnapshot(neg).get(0);
        assertEquals("前日比 +¥109,134 (+93.49%)",
                negDash.optString("marketChange"));
        // History starts 2026-12-19: the 12-18 point (and its
        // cliff) is truncated, leaving a single point.
        assertTrue(negDash.optString("assetSeriesNote").isEmpty());
        assertTrue(negDash.optJSONArray("marketSeries").length()
                == 1);
        assertTrue(negDash.optLong("assetGross") == 225862);
        assertTrue(negDash.optLong("assetDebt") == 1342674);
        // Graph caption data: max/min/current with dates.
        assertTrue(negDash.optLong("assetSeriesMax") == -1116812);
        assertEquals("2026-12-19",
                negDash.optString("assetSeriesMaxDate"));
        assertTrue(negDash.optLong("assetSeriesMin") == -1116812);
        assertEquals("2026-12-19",
                negDash.optString("assetSeriesMinDate"));
        assertTrue(negDash.optLong("assetSeriesCurrent")
                == -1116812);
        // Salary payday: 10th, 前倒し over Sat/Sun/祝日.
        // 2027-01-10 Sun + 01-11 成人の日 -> Fri 01-08.
        assertEquals("2027-01-08",
                NewsStore.salaryPaymentDate(2027, 1));
        assertEquals("2026-12-10",
                NewsStore.salaryPaymentDate(2026, 12));
        // 2026-05-10 Sun -> Fri 05-08; 2026-10-10 Sat -> 10-09.
        assertEquals("2026-05-08",
                NewsStore.salaryPaymentDate(2026, 5));
        assertEquals("2026-10-09",
                NewsStore.salaryPaymentDate(2026, 10));
        assertTrue(NewsStore.isJapaneseHoliday(2027, 1, 11));
        assertFalse(NewsStore.isJapaneseHoliday(2027, 1, 8));
        // Salary income rows: Dec actual (already in cash, not
        // added again) + Jan reference (future, counts toward
        // cumulative sufficiency).
        org.json.JSONArray salaryPayments =
                NewsStore.buildAssetPayments(
                        new org.json.JSONArray(),
                        new org.json.JSONArray(
                                "[{\"name\":\"家賃\","
                                + "\"amountYen\":35330,"
                                + "\"bank\":\"ゆうちょ銀行\","
                                + "\"nextPaymentDate\":"
                                + "\"2026-12-28\","
                                + "\"intervalMonths\":1,"
                                + "\"dayOfMonth\":27}]"),
                        null,
                        java.util.Collections.singletonMap(
                                "ゆうちょ銀行", 100000L),
                        dec19,
                        new org.json.JSONArray(
                                "[{\"name\":\"給料\","
                                + "\"amountYen\":263390,"
                                + "\"bank\":\"ゆうちょ銀行\","
                                + "\"date\":\"2026-12-10\","
                                + "\"actual\":true},"
                                + "{\"name\":\"給料\","
                                + "\"amountYen\":263390,"
                                + "\"bank\":\"ゆうちょ銀行\","
                                + "\"date\":\"2027-01-08\","
                                + "\"actual\":false}]"));
        assertTrue(salaryPayments.length() == 4);
        org.json.JSONObject decSalary =
                salaryPayments.optJSONObject(0);
        assertEquals("2026-12-10", decSalary.optString("date"));
        assertTrue(decSalary.optBoolean("income"));
        assertFalse(decSalary.optBoolean("futureIncome"));
        assertEquals("入金済み", decSalary.optString("statusText"));
        org.json.JSONObject janSalary =
                salaryPayments.optJSONObject(2);
        assertEquals("2027-01-08", janSalary.optString("date"));
        assertTrue(janSalary.optBoolean("futureIncome"));
        // 来月給料 is always the ¥200,000 assumption, even
        // when the aggregation sends last year's actual.
        assertTrue(janSalary.optLong("amount") == 200000);
        assertTrue(janSalary.optString("detail")
                .contains("200,000円仮定"));
        // Jan rent cumulative: Dec rent 35,330 - Jan salary
        // 200,000 + Jan rent 35,330 = -129,340 (covered).
        org.json.JSONObject janRent =
                salaryPayments.optJSONObject(3);
        assertEquals("2027-01-27", janRent.optString("date"));
        assertTrue(janRent.optLong("cumulativeYen") == -129340);
        assertTrue(janRent.optBoolean("sufficient"));
        // 支払い済み: listed with 支払い済み status, counted in
        // the group total, but excluded from cumulative
        // sufficiency (already reflected in the cash balance).
        org.json.JSONArray paidPayments =
                NewsStore.buildAssetPayments(
                        new org.json.JSONArray(),
                        new org.json.JSONArray(
                                "[{\"name\":\"家賃\","
                                + "\"amountYen\":35330,"
                                + "\"bank\":\"ゆうちょ銀行\","
                                + "\"nextPaymentDate\":"
                                + "\"2026-12-28\","
                                + "\"intervalMonths\":1,"
                                + "\"dayOfMonth\":27}]"),
                        null,
                        java.util.Collections.singletonMap(
                                "ゆうちょ銀行", 100000L),
                        dec19,
                        new org.json.JSONArray(),
                        new org.json.JSONArray(
                                "[{\"name\":\"水道代\","
                                + "\"amountYen\":2438,"
                                + "\"bank\":\"ゆうちょ銀行\","
                                + "\"date\":\"2026-12-15\"},"
                                + "{\"name\":\"イオンフィナンシャル\","
                                + "\"amountYen\":79019,"
                                + "\"bank\":\"ゆうちょ銀行\","
                                + "\"date\":\"2026-12-02\"}]"));
        // Dec: イオン(済)・水道(済)・家賃, Jan: 家賃.
        assertTrue(paidPayments.length() == 4);
        org.json.JSONObject aeonPaid =
                paidPayments.optJSONObject(0);
        assertEquals("イオンフィナンシャル",
                aeonPaid.optString("name"));
        assertTrue(aeonPaid.optBoolean("paid"));
        assertEquals("支払い済み",
                aeonPaid.optString("statusText"));
        assertEquals("今月支払い (12月)",
                aeonPaid.optString("group"));
        assertTrue(aeonPaid.optLong("cumulativeYen") == 0);
        org.json.JSONObject decRentPaid =
                paidPayments.optJSONObject(2);
        assertEquals("家賃", decRentPaid.optString("name"));
        // Cumulative ignores the paid ¥81,457.
        assertTrue(decRentPaid.optLong("cumulativeYen")
                == 35330);
        assertTrue(decRentPaid.optBoolean("sufficient"));
        // Group total includes paid: 79,019+2,438+35,330.
        long decTotal = 0;
        for (int i = 0; i < paidPayments.length(); i++) {
            org.json.JSONObject row =
                    paidPayments.optJSONObject(i);
            if ("今月支払い (12月)".equals(
                    row.optString("group"))
                    && !row.optBoolean("income")) {
                decTotal += row.optLong("amount");
            }
        }
        assertTrue(decTotal == 116787);
        assertEquals("今月支払い (12月) 総額116,787",
                NewsStore.paymentGroupHeading(
                        "今月支払い (12月)", decTotal));
        // Month-end surplus: Dec ends at cash 100,000 - unpaid rent
        // 35,330 (paid ¥81,457 already in cash); Jan starts
        // from that 前月繰越 and subtracts Jan rent.
        long[] balances = NewsStore.paymentGroupBalances(
                paidPayments, 100000, dec19);
        assertTrue(balances[0] == 64670);
        assertTrue(balances[1] == 64670 - 35330);
        // Olive 定額自動入金 transfer: Dec 28 debit from
        // ゆうちょ, Jan 5 credit to 三井住友銀行. Movement
        // rows adjust per-bank cumulative only; surplus
        // balances are unchanged, and the Jan 26 Olive
        // payment becomes covered.
        java.util.Map<String, Long> transferBanks =
                new java.util.HashMap<>();
        transferBanks.put("ゆうちょ銀行", 112028L);
        transferBanks.put("三井住友銀行", 4700L);
        org.json.JSONArray transferPayments =
                NewsStore.buildAssetPayments(
                        new org.json.JSONArray(),
                        new org.json.JSONArray(),
                        new org.json.JSONObject(
                                "{\"monthTotalYen\":21520,"
                                + "\"prevMonthTotalYen\":4648}"),
                        transferBanks, dec19,
                        new org.json.JSONArray(),
                        new org.json.JSONArray(),
                        new org.json.JSONArray(
                                "[{\"name\":\"定額自動入金（Olive）\","
                                + "\"amountYen\":30000,"
                                + "\"fromBank\":\"ゆうちょ銀行\","
                                + "\"toBank\":\"三井住友銀行\","
                                + "\"debitDate\":\"2026-12-28\","
                                + "\"creditDate\":\"2027-01-05\"},"
                                + "{\"name\":\"定額自動入金（Olive）\","
                                + "\"amountYen\":30000,"
                                + "\"fromBank\":\"ゆうちょ銀行\","
                                + "\"toBank\":\"三井住友銀行\","
                                + "\"debitDate\":\"2027-01-27\","
                                + "\"creditDate\":\"2027-02-02\"}]"));
        // Dec: Olive 12/26, transfer-out 12/28. Jan:
        // transfer-in 1/5, Olive 1/26, transfer-out 1/27.
        // Feb credit is beyond 来月 and dropped.
        assertTrue(transferPayments.length() == 5);
        org.json.JSONObject janOlive = null;
        for (int i = 0; i < transferPayments.length(); i++) {
            org.json.JSONObject row =
                    transferPayments.optJSONObject(i);
            if ("2027-01-26".equals(row.optString("date"))) {
                janOlive = row;
            }
        }
        // 定額自動入金 sides read 定額自動出金 (debit bank)
        // / 定額自動入金 (credit bank).
        for (int i = 0; i < transferPayments.length(); i++) {
            org.json.JSONObject row =
                    transferPayments.optJSONObject(i);
            if (!row.optBoolean("transfer")) continue;
            assertEquals(row.optBoolean("transferIn")
                    ? "定額自動入金（Olive）"
                    : "定額自動出金（Olive）",
                    row.optString("name"));
        }
        assertTrue(janOlive != null);
        // 4,648 - 30,000 + 21,520 = -3,832 <= 4,700: covered.
        assertTrue(janOlive.optLong("cumulativeYen") == -3832);
        assertTrue(janOlive.optBoolean("sufficient"));
        long[] transferBalances =
                NewsStore.paymentGroupBalances(
                        transferPayments, 116728, dec19);
        assertTrue(transferBalances[0] == 116728 - 4648);
        assertTrue(transferBalances[1]
                == 116728 - 4648 - 21520);
        // Self-repair (2026-12-20 error patterns): duplicate
        // income rows dedupe, and a debit dated before the
        // balance date is already in cash (paid, cumulative 0)
        // instead of being subtracted a second time.
        org.json.JSONArray repairPayments =
                NewsStore.buildAssetPayments(
                        new org.json.JSONArray(),
                        new org.json.JSONArray(
                                "[{\"name\":\"家賃\","
                                + "\"amountYen\":35330,"
                                + "\"bank\":\"ゆうちょ銀行\","
                                + "\"nextPaymentDate\":"
                                + "\"2026-12-15\","
                                + "\"intervalMonths\":0,"
                                + "\"dayOfMonth\":0}]"),
                        null,
                        java.util.Collections.singletonMap(
                                "ゆうちょ銀行", 100000L),
                        dec19,
                        new org.json.JSONArray(
                                "[{\"name\":\"給料\","
                                + "\"amountYen\":200000,"
                                + "\"bank\":\"ゆうちょ銀行\","
                                + "\"date\":\"2027-01-08\","
                                + "\"actual\":false},"
                                + "{\"name\":\"給料\","
                                + "\"amountYen\":200000,"
                                + "\"bank\":\"ゆうちょ銀行\","
                                + "\"date\":\"2027-01-08\","
                                + "\"actual\":false}]"),
                        new org.json.JSONArray(),
                        new org.json.JSONArray(),
                        "2026-12-19");
        int salaryRows = 0;
        org.json.JSONObject pastRent = null;
        for (int i = 0; i < repairPayments.length(); i++) {
            org.json.JSONObject row =
                    repairPayments.optJSONObject(i);
            if (row.optBoolean("income")) salaryRows++;
            if ("家賃".equals(row.optString("name"))) {
                pastRent = row;
            }
        }
        assertTrue(salaryRows == 1);
        assertTrue(pastRent != null
                && pastRent.optBoolean("paid"));
        assertTrue(pastRent.optLong("cumulativeYen") == 0);
        long[] repairBalances =
                NewsStore.paymentGroupBalances(
                        repairPayments, 100000, dec19);
        assertTrue(repairBalances[0] == 100000);
        assertTrue(repairBalances[1] == 300000);
        // Settled ad-hoc transfer (臨時送金, already inside
        // both balances: ゆうちょ 112,028 / 三井住友 4,700
        // after the ¥4,700 move): display rows only. They
        // must not move surplus, per-bank month ends, or
        // per-row 残り a second time.
        org.json.JSONArray settledPayments =
                NewsStore.buildAssetPayments(
                        new org.json.JSONArray(),
                        new org.json.JSONArray(),
                        new org.json.JSONObject(
                                "{\"monthTotalYen\":21520,"
                                + "\"prevMonthTotalYen\":4648}"),
                        transferBanks, dec19,
                        new org.json.JSONArray(),
                        new org.json.JSONArray(),
                        new org.json.JSONArray(
                                "[{\"name\":\"送金\","
                                + "\"amountYen\":4700,"
                                + "\"fromBank\":\"ゆうちょ銀行\","
                                + "\"toBank\":\"三井住友銀行\","
                                + "\"debitDate\":\"2026-12-19\","
                                + "\"creditDate\":\"2026-12-19\","
                                + "\"settled\":true}]"));
        // Dec: Olive 12/26 + settled out/in 12/19.
        // Jan: Olive 1/26.
        assertTrue(settledPayments.length() == 4);
        int settledRows = 0;
        for (int i = 0; i < settledPayments.length(); i++) {
            org.json.JSONObject row =
                    settledPayments.optJSONObject(i);
            if (!row.optBoolean("settled")) continue;
            settledRows++;
            assertTrue(row.optBoolean("paid"));
            assertTrue(row.optLong("cumulativeYen") == 0);
            assertEquals(row.optBoolean("transferIn")
                    ? "入金済み（移動）" : "出金済み（移動）",
                    row.optString("statusText"));
            // Each bank column reads from its own side:
            // ゆうちょ 出金 / 三井住友銀行 入金, never the
            // shared entry name 送金 (2026-12-20).
            assertEquals(row.optBoolean("transferIn")
                    ? "入金" : "出金",
                    row.optString("name"));
            assertEquals(row.optBoolean("transferIn")
                    ? "三井住友銀行" : "ゆうちょ銀行",
                    row.optString("bank"));
            assertTrue(NewsStore.paymentRowEffect(row)
                    == null);
        }
        assertTrue(settledRows == 2);
        long[] settledBalances =
                NewsStore.paymentGroupBalances(
                        settledPayments, 116728, dec19);
        assertTrue(settledBalances[0] == 116728 - 4648);
        assertTrue(settledBalances[1]
                == 116728 - 4648 - 21520);
        org.json.JSONObject settledCash =
                new org.json.JSONObject(
                "{\"ゆうちょ銀行\":112028,"
                + "\"三井住友銀行\":4700}");
        java.util.List<java.util.Map<String, Long>>
                settledEnds = NewsStore.paymentBankMonthEnds(
                        settledPayments, settledCash, dec19);
        // Dec ends: ゆうちょ untouched 112,028 (settled out
        // already in balance), 三井住友 4,700-4,648=52.
        assertTrue(settledEnds.get(0).get("ゆうちょ銀行")
                == 112028L);
        assertTrue(settledEnds.get(0).get("三井住友銀行")
                == 52L);
        assertTrue(settledEnds.get(1).get("三井住友銀行")
                == 52L - 21520L);
        // Regression 2026-12-20: aggregation dropped the
        // settled flag (and duplicated the entry), so the
        // executed ¥4,700 was added again as 入金予定 and
        // SMBC looked double-funded. The app must repair:
        // ad-hoc 送金 dated on/before the balance date is
        // settled, duplicates merge, Dec SMBC end is ¥52.
        org.json.JSONArray brokenPayments =
                NewsStore.buildAssetPayments(
                        new org.json.JSONArray(),
                        new org.json.JSONArray(),
                        new org.json.JSONObject(
                                "{\"monthTotalYen\":21520,"
                                + "\"prevMonthTotalYen\":4648}"),
                        transferBanks, dec19,
                        new org.json.JSONArray(),
                        new org.json.JSONArray(),
                        new org.json.JSONArray(
                                "[{\"name\":\"送金\","
                                + "\"amountYen\":4700,"
                                + "\"fromBank\":\"ゆうちょ銀行\","
                                + "\"toBank\":\"三井住友銀行\","
                                + "\"debitDate\":\"2026-12-19\","
                                + "\"creditDate\":\"2026-12-19\","
                                + "\"settled\":false},"
                                + "{\"name\":\"送金\","
                                + "\"amountYen\":4700,"
                                + "\"fromBank\":\"ゆうちょ銀行\","
                                + "\"toBank\":\"三井住友銀行\","
                                + "\"debitDate\":\"2026-12-19\","
                                + "\"creditDate\":\"2026-12-19\","
                                + "\"settled\":false}]"),
                        "2026-12-19");
        assertTrue(brokenPayments.length() == 4);
        int brokenSettled = 0;
        for (int i = 0; i < brokenPayments.length(); i++) {
            org.json.JSONObject row =
                    brokenPayments.optJSONObject(i);
            if (!row.optBoolean("transfer")) {
                continue;
            }
            brokenSettled++;
            assertTrue(row.optBoolean("settled"));
            assertTrue(row.optBoolean("paid"));
            assertTrue(NewsStore.paymentRowEffect(row)
                    == null);
        }
        assertTrue(brokenSettled == 2);
        java.util.List<java.util.Map<String, Long>>
                brokenEnds = NewsStore.paymentBankMonthEnds(
                        brokenPayments, settledCash, dec19);
        assertTrue(brokenEnds.get(0).get("ゆうちょ銀行")
                == 112028L);
        assertTrue(brokenEnds.get(0).get("三井住友銀行")
                == 52L);
        // Per-side settled: 定額自動入金 debited Dec 28
        // (already in ゆうちょ balance) credited Jan 5
        // (not yet in SMBC). Dec ゆうちょ must not be
        // debited twice; Jan SMBC still receives ¥30,000.
        // The December debit row is history in January and
        // must not reappear in the January group.
        long jan2 = java.time.LocalDate.of(2027, 1, 2)
                .atStartOfDay(java.time.ZoneId.of(
                        "Asia/Tokyo")).toInstant()
                .toEpochMilli();
        java.util.Map<String, Long> janBanks =
                new java.util.HashMap<>();
        janBanks.put("ゆうちょ銀行", 25714L);
        janBanks.put("三井住友銀行", 52L);
        org.json.JSONArray transitPayments =
                NewsStore.buildAssetPayments(
                        new org.json.JSONArray(),
                        new org.json.JSONArray(),
                        new org.json.JSONObject(
                                "{\"monthTotalYen\":0,"
                                + "\"prevMonthTotalYen\":21520,"
                                + "\"month\":\"2027-01\","
                                + "\"prevMonth\":\"2026-12\"}"),
                        janBanks, jan2,
                        new org.json.JSONArray(),
                        new org.json.JSONArray(),
                        new org.json.JSONArray(
                                "[{\"name\":\"定額自動入金（Olive）\","
                                + "\"amountYen\":30000,"
                                + "\"fromBank\":\"ゆうちょ銀行\","
                                + "\"toBank\":\"三井住友銀行\","
                                + "\"debitDate\":\"2026-12-28\","
                                + "\"creditDate\":\"2027-01-05\","
                                + "\"debitSettled\":true,"
                                + "\"creditSettled\":false}]"),
                        "2027-01-02");
        for (int i = 0; i < transitPayments.length(); i++) {
            org.json.JSONObject row =
                    transitPayments.optJSONObject(i);
            assertTrue(!"2026-12-28".equals(
                    row.optString("date")));
        }
        org.json.JSONObject janCash = new org.json.JSONObject(
                "{\"ゆうちょ銀行\":25714,"
                + "\"三井住友銀行\":52}");
        java.util.List<java.util.Map<String, Long>>
                transitEnds = NewsStore.paymentBankMonthEnds(
                        transitPayments, janCash, jan2);
        // Jan: ゆうちょ untouched 25,714; SMBC
        // 52+30,000-21,520=8,532.
        assertTrue(transitEnds.get(0).get("ゆうちょ銀行")
                == 25714L);
        assertTrue(transitEnds.get(0).get("三井住友銀行")
                == 8532L);
        // 月×口座 columns: per-bank month-end remaining and
        // per-row 残り, with an Olive 定額自動入金 transfer
        // (Dec 28 out of ゆうちょ, Jan 5 into 三井住友銀行).
        org.json.JSONArray columnPayments =
                new org.json.JSONArray(
                "[{\"name\":\"Oliveカード\",\"amount\":4648,"
                + "\"date\":\"2026-12-26\","
                + "\"bank\":\"三井住友銀行\"},"
                + "{\"name\":\"家賃\",\"amount\":35330,"
                + "\"date\":\"2026-12-28\","
                + "\"bank\":\"ゆうちょ銀行\"},"
                + "{\"name\":\"定額自動入金（Olive）\","
                + "\"amount\":30000,\"transfer\":true,"
                + "\"transferOut\":true,"
                + "\"date\":\"2026-12-28\","
                + "\"bank\":\"ゆうちょ銀行\"},"
                + "{\"name\":\"定額自動入金（Olive）\","
                + "\"amount\":30000,\"transfer\":true,"
                + "\"transferIn\":true,"
                + "\"date\":\"2027-01-05\","
                + "\"bank\":\"三井住友銀行\"},"
                + "{\"name\":\"給料\",\"amount\":200000,"
                + "\"income\":true,\"futureIncome\":true,"
                + "\"date\":\"2027-01-08\","
                + "\"bank\":\"ゆうちょ銀行\"},"
                + "{\"name\":\"Oliveカード\",\"amount\":21520,"
                + "\"date\":\"2027-01-26\","
                + "\"bank\":\"三井住友銀行\"}]");
        org.json.JSONObject columnCash =
                new org.json.JSONObject(
                "{\"ゆうちょ銀行\":112028,"
                + "\"三井住友銀行\":4700}");
        assertEquals("[ゆうちょ銀行, 三井住友銀行]",
                NewsStore.paymentBanks(columnPayments,
                        columnCash).toString());
        java.util.List<java.util.Map<String, Long>> bankEnds =
                NewsStore.paymentBankMonthEnds(columnPayments,
                        columnCash, dec19);
        // Dec: ゆうちょ 112,028-35,330-30,000=46,698;
        // 三井住友 4,700-4,648=52 (30,000 in transit).
        assertTrue(bankEnds.get(0).get("ゆうちょ銀行")
                == 46698L);
        assertTrue(bankEnds.get(0).get("三井住友銀行")
                == 52L);
        // Jan: ゆうちょ 46,698+200,000=246,698;
        // 三井住友 52+30,000-21,520=8,532 (covered).
        assertTrue(bankEnds.get(1).get("ゆうちょ銀行")
                == 246698L);
        assertTrue(bankEnds.get(1).get("三井住友銀行")
                == 8532L);
        java.util.Map<Integer, Long> remainings =
                NewsStore.paymentRowRemainings(columnPayments,
                        columnCash);
        assertTrue(remainings.get(0) == 52L);
        assertTrue(remainings.get(1) == 76698L);
        assertTrue(remainings.get(2) == 46698L);
        assertTrue(remainings.get(3) == 30052L);
        assertTrue(remainings.get(5) == 8532L);
        // Overall surplus ignores the transfer (movement,
        // not payment/income): Dec 116,728-4,648-35,330.
        // While the 30,000 is in transit (debited Dec 28,
        // credited Jan 5) the bank-column sum sits exactly
        // 30,000 below it; in Jan the credit lands and the
        // two agree again.
        long[] columnBalances =
                NewsStore.paymentGroupBalances(
                        columnPayments, 116728, dec19);
        assertTrue(columnBalances[0] == 76750L);
        assertTrue(bankEnds.get(0).get("ゆうちょ銀行")
                + bankEnds.get(0).get("三井住友銀行")
                == columnBalances[0] - 30000L);
        assertTrue(columnBalances[1] == 255230L);
        assertTrue(bankEnds.get(1).get("ゆうちょ銀行")
                + bankEnds.get(1).get("三井住友銀行")
                == columnBalances[1]);
        // No bank cash (old cache): no remainings, no ends.
        assertTrue(NewsStore.paymentRowRemainings(
                columnPayments, null).isEmpty());
        assertTrue(NewsStore.paymentBankMonthEnds(
                columnPayments, null, dec19).get(0).isEmpty());
        // Sliding minimum principal table.
        assertTrue(NewsStore.revolvingPrincipal(200000) == 3000);
        assertTrue(NewsStore.revolvingPrincipal(200001) == 4000);
        assertTrue(NewsStore.revolvingPrincipal(481674) == 9000);
    }

    @Test
    public void paymentRowSimplification() {
        // 口座引き落とし is one item per line with no
        // breakdown explanation second line (user request
        // 2026-12-20); paymentDetailText is gone and the
        // row renderer takes no detail.
        // Short status labels.
        assertEquals("済", MainActivity.shortPaymentStatus(
                "支払い済み"));
        assertEquals("済", MainActivity.shortPaymentStatus(
                "出金済み（移動）"));
        assertEquals("済（推）",
                MainActivity.shortPaymentStatus(
                        "入金済み（推定・移動）"));
        assertEquals("予定", MainActivity.shortPaymentStatus(
                "入金予定"));
        // Redundant qualifier trimmed from the name.
        assertEquals("定額自動入金",
                MainActivity.shortPaymentName(
                        "定額自動入金（Olive）"));
        // Bundled official icons; generic rows fall back
        // to the initial badge (resource 0).
        assertEquals(R.drawable.service_yucho,
                MainActivity.serviceIconResource("ゆうちょ銀行"));
        assertEquals(R.drawable.service_smbc_bank,
                MainActivity.serviceIconResource("三井住友銀行"));
        assertEquals(R.drawable.service_olive,
                MainActivity.serviceIconResource("Oliveカード"));
        assertEquals(R.drawable.service_olive,
                MainActivity.serviceIconResource("定額自動入金"));
        assertEquals(R.drawable.service_smbc_card,
                MainActivity.serviceIconResource("三井住友カード"));
        assertEquals(R.drawable.service_rakuten_card,
                MainActivity.serviceIconResource("楽天カード"));
        assertEquals(R.drawable.service_aeon,
                MainActivity.serviceIconResource(
                        "イオンフィナンシャル"));
        assertEquals(R.drawable.service_epos,
                MainActivity.serviceIconResource("エポスカード"));
        assertEquals(R.drawable.service_jasso,
                MainActivity.serviceIconResource("奨学金返済"));
        assertEquals(R.drawable.service_octopus,
                MainActivity.serviceIconResource("電気代"));
        assertEquals(R.drawable.service_sbi,
                MainActivity.serviceIconResource("SBI証券"));
        // Card-pie merchants (使った額 legend / 明細).
        assertEquals(R.drawable.service_octopus,
                MainActivity.serviceIconResource(
                        "オクトパスエナジー"));
        assertEquals(R.drawable.service_familymart,
                MainActivity.serviceIconResource(
                        "ファミリーマート"));
        assertEquals(R.drawable.service_amazon,
                MainActivity.serviceIconResource("Amazon"));
        assertEquals(R.drawable.service_amazon,
                MainActivity.serviceIconResource(
                        "AMAZON CO JP"));
        assertEquals(R.drawable.service_yaoko,
                MainActivity.serviceIconResource(
                        "ヤオコー川越今福店"));
        assertEquals(0,
                MainActivity.serviceIconResource("その他"));
        assertEquals(0,
                MainActivity.serviceIconResource("家賃"));
        assertEquals(0,
                MainActivity.serviceIconResource("送金"));
        // Mail sender icons: matched by address domain and
        // display name, bundled (no runtime fetch); unknown
        // senders keep the initial disc (resource 0).
        assertEquals(R.drawable.service_amazon,
                MainActivity.mailSenderIconResource(
                        "Amazon.co.jp <auto-confirm@amazon.co.jp>"));
        assertEquals(R.drawable.service_smbc_card,
                MainActivity.mailSenderIconResource(
                        "三井住友カード <statement@vpass.ne.jp>"));
        assertEquals(R.drawable.service_octopus,
                MainActivity.mailSenderIconResource(
                        "オクトパスエナジー <info@octopusenergy.co.jp>"));
        assertEquals(R.drawable.service_rakuten_card,
                MainActivity.mailSenderIconResource(
                        "楽天カード <info@mail.rakuten-card.co.jp>"));
        assertEquals(R.drawable.service_aeon,
                MainActivity.mailSenderIconResource(
                        "イオンフィナンシャル <info@aeon.co.jp>"));
        assertEquals(R.drawable.service_epos,
                MainActivity.mailSenderIconResource(
                        "エポスカード <info@eposcard.co.jp>"));
        assertEquals(R.drawable.service_dmm,
                MainActivity.mailSenderIconResource(
                        "DMM <info@mail.dmm.com>"));
        assertEquals(R.drawable.service_google,
                MainActivity.mailSenderIconResource(
                        "Google <no-reply@accounts.google.com>"));
        assertEquals(R.drawable.service_yahoo,
                MainActivity.mailSenderIconResource(
                        "Yahoo! JAPAN <info@mail.yahoo.co.jp>"));
        assertEquals(R.drawable.service_moneyforward,
                MainActivity.mailSenderIconResource(
                        "マネーフォワード ME <info@moneyforward.com>"));
        assertEquals(R.drawable.service_cloudflare,
                MainActivity.mailSenderIconResource(
                        "Cloudflare <noreply@cloudflare.com>"));
        assertEquals(R.drawable.service_sbi,
                MainActivity.mailSenderIconResource(
                        "SBI証券 <info@sbisec.co.jp>"));
        // Morning icon collection (2026-12-20): ヤマト運輸 /
        // GitHub / DoorDash / カクヨム bundled official icons.
        assertEquals(R.drawable.service_yamato,
                MainActivity.mailSenderIconResource(
                        "ヤマト運輸 <info@kuronekoyamato.co.jp>"));
        assertEquals(R.drawable.service_github,
                MainActivity.mailSenderIconResource(
                        "GitHub <notifications@github.com>"));
        assertEquals(R.drawable.service_doordash,
                MainActivity.mailSenderIconResource(
                        "DoorDash <no-reply@doordash.com>"));
        assertEquals(R.drawable.service_kakuyomu,
                MainActivity.mailSenderIconResource(
                        "カクヨム <info@kakuyomu.jp>"));
        assertEquals(0,
                MainActivity.mailSenderIconResource(
                        "山田太郎 <taro@example.com>"));
        assertEquals(0,
                MainActivity.mailSenderIconResource(""));
        // Card pie slices follow the icon brand colors;
        // その他 falls back to the palette, and similar
        // brand colors are lightness-shifted apart.
        int[] pie = MainActivity.cardPieColors(new String[]{
                "オクトパスエナジー", "ファミリーマート",
                "Amazon", "ヤオコー川越今福店", "その他"});
        assertEquals(android.graphics.Color.rgb(240, 85, 205),
                pie[0]);
        assertEquals(android.graphics.Color.rgb(0, 165, 75),
                pie[1]);
        assertEquals(android.graphics.Color.rgb(245, 146, 0),
                pie[2]);
        assertEquals(android.graphics.Color.rgb(230, 35, 35),
                pie[3]);
        for (int i = 0; i < pie.length; i++) {
            for (int j = i + 1; j < pie.length; j++) {
                int dr = android.graphics.Color.red(pie[i])
                        - android.graphics.Color.red(pie[j]);
                int dg = android.graphics.Color.green(pie[i])
                        - android.graphics.Color.green(pie[j]);
                int db = android.graphics.Color.blue(pie[i])
                        - android.graphics.Color.blue(pie[j]);
                assertTrue("pie colors distinct " + i + "/" + j,
                        Math.sqrt(dr * dr + dg * dg + db * db)
                                >= 110);
            }
        }
        int[] reds = MainActivity.cardPieColors(new String[]{
                "ヤオコー", "楽天カード"});
        assertTrue("similar reds separated",
                reds[0] != reds[1]);
        assertEquals(0,
                MainActivity.serviceBrandColor("その他"));
    }

    @Test
    public void allCategoriesAutoRefreshWithinSixHours() {
        long hour = 60L * 60 * 1000;
        java.util.List<String> keys =
                NewsStore.allAutoRefreshKeys();
        // Yahoo 主要 only + one representative feed each for
        // 5chまとめ / Gigazine / Qiita / Zenn / Togetter / 匿名 /
        // デイリーポータルZ / NHK特集 (8)
        // + 資産 4 (株価含む) + メール 1 (未読は表示フィルタ)
        // + 天気 1, no duplicates.
        // Removed genres/subcategories leave auto-refresh.
        assertTrue("all keys covered: " + keys.size(),
                keys.size() == 7);
        assertTrue(new java.util.HashSet<>(keys).size()
                == keys.size());
        assertTrue(keys.contains("主要"));
        for (String genre : new String[]{"国内", "経済", "国際",
                "IT", "科学", "エンタメ"}) {
            assertFalse("genre not auto-refreshed: " + genre,
                    keys.contains(genre));
        }
        assertFalse(keys.contains("はてブ:ゲーム"));
        assertFalse(keys.contains("note"));
        assertFalse(keys.contains("5chまとめ"));
        assertFalse(keys.contains("5chまとめ:痛いニュース"));
        assertFalse(keys.contains("Gigazine"));
        assertFalse(keys.contains("Gigazine:社会"));
        assertFalse(keys.contains("Qiita"));
        assertFalse(keys.contains("Qiita:新着"));
        assertFalse(keys.contains("Zenn"));
        assertFalse(keys.contains("Zenn:Idea"));
        assertFalse(keys.contains("Togetter"));
        assertFalse(keys.contains("Togetter:ネタ"));
        assertFalse(keys.contains("匿名はてな"));
        assertFalse(keys.contains("匿名はてな:注目"));
        assertTrue(keys.contains("資産:株価"));
        assertTrue(keys.contains("資産"));
        assertTrue(keys.contains("資産:使った額"));
        assertTrue(keys.contains("資産:支払い管理"));
        assertTrue(keys.contains("資産:株価"));
        assertTrue(keys.contains("メール"));
        assertFalse(keys.contains("メール:未読"));
        assertTrue(keys.contains("天気"));
        // 天気: WMO code labels (pictograms are drawn vector
        // shapes in MainActivity, Yahoo!天気-equivalent).
        assertEquals("快晴", NewsStore.weatherCodeLabel(0));
        assertEquals("大雨", NewsStore.weatherCodeLabel(65));
        assertEquals("雷雨", NewsStore.weatherCodeLabel(95));
        assertEquals("雪", NewsStore.weatherCodeLabel(73));
        assertTrue(NewsStore.isSupportedCategory("天気"));
        // Native-dashboard weather reuse: WeatherNews icon
        // families map onto the shared WMO pictograms, and
        // the cloud state builds a panel starting at the
        // current hour (stale copies fall back to Open-Meteo).
        assertEquals(1, NewsStore.weatherNewsIconToCode("100", 0));
        assertEquals(3, NewsStore.weatherNewsIconToCode("200", 0));
        assertEquals(63, NewsStore.weatherNewsIconToCode("300", 1));
        assertEquals(73, NewsStore.weatherNewsIconToCode("400", 0));
        assertEquals(2, NewsStore.weatherNewsIconToCode("600", 0));
        assertEquals(63, NewsStore.weatherNewsIconToCode("650", 0));
        assertEquals(73, NewsStore.weatherNewsIconToCode("950", 0));
        assertEquals(63, NewsStore.weatherNewsIconToCode("", 2));
        try {
            org.json.JSONObject hourly = new org.json.JSONObject();
            for (int offset = 0; offset < 12; offset++) {
                org.json.JSONObject entry =
                        new org.json.JSONObject();
                entry.put("temp", 4.0 + offset);
                entry.put("pop", offset * 5);
                entry.put("humidity", 60 - offset);
                entry.put("rainMm", 0);
                entry.put("icon", offset < 6 ? "100" : "300");
                hourly.put(String.valueOf((7 + offset) % 24),
                        entry);
            }
            org.json.JSONObject cloud = new org.json.JSONObject();
            cloud.put("city", "川越市");
            cloud.put("startHour", 7);
            cloud.put("windowStartAt",
                    "2026-12-19T22:00:00.000Z");
            cloud.put("generatedAt",
                    "2026-12-19T22:03:00.000Z");
            cloud.put("hourly", hourly);
            // JST 2026-12-20 08:30: current hour is 8時.
            long now = NewsStore.parseIsoMillis(
                    "2026-12-19T23:30:00.000Z");
            org.json.JSONObject panel =
                    NewsStore.buildCloudWeatherPanel(cloud, now);
            assertTrue(panel != null);
            assertEquals("川越市",
                    panel.optString("weatherPlace"));
            assertEquals(5.0, panel.optDouble("weatherTemp"),
                    0.001);
            assertEquals(15.0, panel.optDouble("weatherMax"),
                    0.001);
            assertEquals(4.0, panel.optDouble("weatherMin"),
                    0.001);
            assertEquals(55, panel.optInt("weatherPopMax"));
            assertEquals("ウェザーニュース",
                    panel.optString("weatherSourceLabel"));
            org.json.JSONArray strip =
                    panel.optJSONArray("weatherHourly");
            assertEquals(11, strip.length());
            assertEquals(8, strip.optJSONObject(0).optInt("hour"));
            assertEquals("12/20",
                    strip.optJSONObject(0).optString("day"));
            // Four hours after generation the cloud copy is
            // stale: no panel, caller falls back.
            assertEquals(null, NewsStore.buildCloudWeatherPanel(
                    cloud, now + 4L * 60 * 60 * 1000));
            assertEquals(null, NewsStore.buildCloudWeatherPanel(
                    null, now));
        } catch (Exception e) {
            throw new AssertionError(e);
        }
        // Resident-notification weather line + house small icon
        // (the generic sym_def_app_icon rendered as a square).
        try {
            org.json.JSONObject panel = new org.json.JSONObject();
            panel.put("weatherCode", 1);
            panel.put("weatherTemp", 12.4);
            panel.put("weatherMax", 15.2);
            panel.put("weatherMin", 3.6);
            panel.put("weatherPopMax", 20);
            assertEquals("気温12℃",
                    NewsStore.formatWeatherSummary(panel));
            org.json.JSONObject bare = new org.json.JSONObject();
            bare.put("weatherCode", 3);
            // No outside temperature: no weather part at all.
            assertEquals(null,
                    NewsStore.formatWeatherSummary(bare));
            // No weather mark (2026-12-26); the
            // precipitation chance stays dropped.
            org.json.JSONObject rainy = new org.json.JSONObject();
            rainy.put("weatherCode", 63);
            rainy.put("weatherTemp", 9.0);
            rainy.put("weatherMax", 11.0);
            rainy.put("weatherMin", 6.0);
            rainy.put("weatherPopMax", 80);
            assertEquals("気温9℃",
                    NewsStore.formatWeatherSummary(rainy));
            org.json.JSONObject night = new org.json.JSONObject();
            night.put("weatherCode", 0);
            night.put("weatherIsDay", 0);
            night.put("weatherTemp", 5.0);
            assertEquals("気温5℃",
                    NewsStore.formatWeatherSummary(night));
            // Room temperature / CO2 line for the same
            // resident notification.
            org.json.JSONObject env = new org.json.JSONObject();
            env.put("temperature", 23.46);
            env.put("co2", 812);
            assertEquals("室温23.5℃ CO2 812ppm",
                    NewsStore.formatEnvironmentSummary(env));
            // High CO2 carries no ventilation alert.
            env.put("co2", 1200);
            assertEquals("室温23.5℃ CO2 1200ppm",
                    NewsStore.formatEnvironmentSummary(env));
            org.json.JSONObject envBare =
                    new org.json.JSONObject();
            assertEquals(null,
                    NewsStore.formatEnvironmentSummary(envBare));
            // A telemetry pause of several hours (PC off /
            // Onward) must not blank the room line; only a
            // full day without a newer observation drops it.
            long envNow = 1_800_000_000_000L;
            assertTrue(NewsStore.environmentSummaryFresh(
                    envNow - 7L * 60 * 60 * 1000, envNow));
            assertTrue(NewsStore.environmentSummaryFresh(
                    envNow - 24L * 60 * 60 * 1000, envNow));
            assertTrue(!NewsStore.environmentSummaryFresh(
                    envNow - 25L * 60 * 60 * 1000, envNow));
            assertTrue(!NewsStore.environmentSummaryFresh(
                    0, envNow));
        } catch (Exception e) {
            throw new AssertionError(e);
        }
        assertTrue(R.drawable.ic_stat_home != 0);
        assertNotNull(RuntimeEnvironment.getApplication()
                .getDrawable(R.drawable.ic_stat_home));
        // Notification icons are told apart by source
        // (2026-12-25): resident keeps the house, Felis
        // messages get a chat bubble, mail gets an M.
        assertTrue(R.drawable.ic_stat_message != 0
                && R.drawable.ic_stat_message
                        != R.drawable.ic_stat_home);
        assertTrue(R.drawable.ic_stat_mail_m != 0
                && R.drawable.ic_stat_mail_m
                        != R.drawable.ic_stat_home
                && R.drawable.ic_stat_mail_m
                        != R.drawable.ic_stat_message);
        assertNotNull(RuntimeEnvironment.getApplication()
                .getDrawable(R.drawable.ic_stat_message));
        assertNotNull(RuntimeEnvironment.getApplication()
                .getDrawable(R.drawable.ic_stat_mail_m));
        // 1h tick x 3 runs per 3h cycle must cover all keys.
        int batch = NewsStore.backgroundBatchSize();
        long runs = NewsStore.AUTO_REFRESH_CYCLE_MS
                / NewsStore.backgroundJobIntervalMs(
                        NewsStore.AUTO_REFRESH_CYCLE_MS);
        assertTrue("batch covers cycle: " + batch,
                batch * runs >= keys.size());
        assertTrue("batch stays small: " + batch, batch <= 6);
        // Due selection: never-fetched first, then stalest; fresh
        // categories wait, recent failures back off for an hour
        // without blocking the rest.
        long now = 1_000_000_000_000L;
        java.util.Map<String, Long> fetched =
                new java.util.HashMap<>();
        java.util.Map<String, Long> errors =
                new java.util.HashMap<>();
        for (String key : keys) fetched.put(key, now - hour);
        fetched.put("主要", 0L);            // never opened
        fetched.put("資産", now - 6 * hour); // stalest fetched
        fetched.put("メール", now - 6 * hour);
        errors.put("メール", now - 10 * 60 * 1000); // in backoff
        fetched.put("天気", now - 6 * hour);
        errors.put("天気", now - 2 * hour); // backoff expired
        java.util.List<String> due = NewsStore.dueAutoRefreshKeys(
                now, fetched, errors,
                NewsStore.BACKGROUND_MIN_AGE_MS);
        assertTrue("due keys: " + due, due.size() == 3);
        assertTrue("never-fetched first",
                "主要".equals(due.get(0)));
        assertTrue("failing category backed off",
                !due.contains("メール"));
        assertTrue("expired backoff due again",
                due.contains("天気"));
        assertTrue("fresh categories not due",
                !due.contains("資産:株価"));
    }

    @Test
    public void refreshResilienceRetryAndBackupRestore()
            throws Exception {
        // Retry policy: transient statuses retry with backoff,
        // permanent 4xx fail fast.
        assertTrue(NewsStore.isRetryableStatus(429));
        assertTrue(NewsStore.isRetryableStatus(503));
        assertTrue(NewsStore.isRetryableStatus(408));
        assertFalse(NewsStore.isRetryableStatus(404));
        assertFalse(NewsStore.isRetryableStatus(403));
        assertTrue(NewsStore.retryBackoffMs(1)
                > NewsStore.retryBackoffMs(0));
        // Corrupt main store restores the previous good backup
        // instead of blanking the cache.
        seedCache();
        File dir = new File(RuntimeEnvironment.getApplication()
                .getFilesDir(), "news");
        java.nio.file.Files.copy(
                new File(dir, "articles.json").toPath(),
                new File(dir, "articles.json.bak").toPath(),
                java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        try (FileOutputStream os = new FileOutputStream(
                new File(dir, "articles.json"))) {
            os.write("{corrupt".getBytes(StandardCharsets.UTF_8));
        }
        org.json.JSONArray loaded = NewsStore.load(
                RuntimeEnvironment.getApplication(), "主要");
        assertTrue("backup articles restored", loaded.length() >= 2);
        // Refresh error record surfaces via loadCategory.
        try (FileOutputStream os = new FileOutputStream(
                new File(dir, "refresh-errors.json"))) {
            os.write(("{" + "\"主要\":{\"at\":"
                    + System.currentTimeMillis()
                    + ",\"message\":\"HTTP 503\"}}")
                    .getBytes(StandardCharsets.UTF_8));
        }
        org.json.JSONObject meta = NewsStore.loadCategory(
                RuntimeEnvironment.getApplication(), "主要");
        assertTrue(meta.optLong("errorAt", 0) > 0);
        assertTrue("HTTP 503".equals(meta.optString("error")));
    }

    @Test
    public void splitStoreMigrationAndCategoryIsolation()
            throws Exception {
        // Legacy schema-2 single file with two news
        // categories and an encrypted 資産 wrapper row.
        File dir = new File(RuntimeEnvironment.getApplication()
                .getFilesDir(), "news");
        dir.mkdirs();
        long now = System.currentTimeMillis();
        String json = "{\"schemaVersion\":2,\"fetchedAt\":" + now
                + ",\"fetchedAtByCategory\":{\"主要\":" + now
                + ",\"Qiita\":" + now + ",\"資産\":" + now + "}"
                + ",\"articles\":[{"
                + "\"title\":\"分割テスト主要\",\"category\":\"主要\","
                + "\"url\":\"https://example.com/a\",\"body\":\"本文\","
                + "\"source\":\"共同通信\",\"image\":\"\","
                + "\"commentCount\":1,\"comments\":[],"
                + "\"fetchedAt\":" + now
                + ",\"pubEpoch\":" + (now - 60000)
                + "},{"
                + "\"title\":\"分割テストQiita\",\"category\":\"Qiita\","
                + "\"url\":\"https://qiita.com/x/items/1\","
                + "\"body\":\"本文\",\"source\":\"@x\",\"image\":\"\","
                + "\"commentCount\":2,\"comments\":[],"
                + "\"fetchedAt\":" + now
                + ",\"pubEpoch\":" + (now - 60000)
                + "},{"
                + "\"category\":\"資産\",\"pubEpoch\":" + now
                + ",\"enc\":\"ZmFrZS1jaXBoZXJ0ZXh0\"}]}";
        try (FileOutputStream os = new FileOutputStream(
                new File(dir, "articles.json"))) {
            os.write(json.getBytes(StandardCharsets.UTF_8));
        }
        android.content.Context app =
                RuntimeEnvironment.getApplication();
        // Loading one category migrates the whole legacy file
        // into per-category files and deletes it.
        org.json.JSONArray main = NewsStore.load(app, "主要");
        assertEquals(1, main.length());
        assertTrue("legacy file migrated away",
                !new File(dir, "articles.json").exists());
        File storeDir = new File(dir, "store");
        assertTrue("meta exists",
                new File(storeDir, "meta.json").exists());
        // The 資産 wrapper stays encrypted in its split file:
        // no plaintext sensitive fields anywhere.
        StringBuilder all = new StringBuilder();
        File qiitaFile = null;
        for (File file : storeDir.listFiles()) {
            if (!file.getName().endsWith(".json")) continue;
            String text = new String(java.nio.file.Files
                    .readAllBytes(file.toPath()),
                    StandardCharsets.UTF_8);
            all.append(text);
            if (text.contains("分割テストQiita")) {
                qiitaFile = file;
            }
        }
        assertTrue("encrypted wrapper preserved",
                all.toString().contains("ZmFrZS1jaXBoZXJ0ZXh0"));
        assertNotNull("qiita category file", qiitaFile);
        assertEquals(now, NewsStore.lastFetch(app, "Qiita"));
        // Corrupting one category file neither breaks other
        // categories nor loses its own backup copy.
        // Replace (not truncate in place: the .bak is a hard
        // link to the previous inode, as with atomic writes).
        qiitaFile.delete();
        try (FileOutputStream os =
                new FileOutputStream(qiitaFile)) {
            os.write("{corrupt".getBytes(StandardCharsets.UTF_8));
        }
        assertEquals(1, NewsStore.load(app, "主要").length());
        org.json.JSONArray qiita = NewsStore.load(app, "Qiita");
        assertEquals("backup restored", 1, qiita.length());
        // A legacy file written meanwhile (downgrade) with a
        // newer fetch stamp replaces that category on the
        // next load and is deleted again.
        String downgrade = "{\"schemaVersion\":2,\"fetchedAt\":"
                + (now + 60000)
                + ",\"fetchedAtByCategory\":{\"主要\":"
                + (now + 60000) + "}"
                + ",\"articles\":[{"
                + "\"title\":\"ダウングレード主要\","
                + "\"category\":\"主要\","
                + "\"url\":\"https://example.com/b\","
                + "\"body\":\"本文\",\"source\":\"共同通信\","
                + "\"image\":\"\",\"commentCount\":0,"
                + "\"comments\":[],\"fetchedAt\":" + (now + 60000)
                + ",\"pubEpoch\":" + now + "}]}";
        try (FileOutputStream os = new FileOutputStream(
                new File(dir, "articles.json"))) {
            os.write(downgrade.getBytes(StandardCharsets.UTF_8));
        }
        org.json.JSONArray merged = NewsStore.load(app, "主要");
        assertEquals(1, merged.length());
        assertTrue("downgrade category merged",
                "ダウングレード主要".equals(
                        merged.optJSONObject(0)
                                .optString("title")));
        assertTrue("legacy file deleted after merge",
                !new File(dir, "articles.json").exists());
        // Other categories survive the downgrade merge.
        assertEquals(1, NewsStore.load(app, "Qiita").length());
    }

    private void seedMailCache() throws Exception {
        GmailImap.configuredOverrideForTest = true;
        File dir = new File(RuntimeEnvironment.getApplication()
                .getFilesDir(), "news");
        dir.mkdirs();
        long now = System.currentTimeMillis();
        String json = "{\"schemaVersion\":2,\"fetchedAt\":" + now
                + ",\"fetchedAtByCategory\":{\"メール\":" + now + "}"
                + ",\"articles\":[{"
                + "\"title\":\"件名テスト\",\"category\":\"メール\","
                + "\"url\":\"mail:42\",\"mailId\":\"42\","
                + "\"body\":\"メール本文です。\","
                + "\"source\":\"送信者 <sender@example.com>\","
                + "\"description\":\"メール本文です。\","
                + "\"image\":\"\",\"commentCount\":0,\"comments\":[],"
                + "\"commentsDisabled\":true,\"unread\":true,"
                + "\"fetchedAt\":" + now
                + ",\"pubEpoch\":" + (now - 3600000)
                + "}]}";
        try (FileOutputStream os = new FileOutputStream(
                new File(dir, "articles.json"))) {
            os.write(json.getBytes(StandardCharsets.UTF_8));
        }
    }

    private void seedQiitaZennCache() throws Exception {
        File dir = new File(RuntimeEnvironment.getApplication()
                .getFilesDir(), "news");
        dir.mkdirs();
        long now = System.currentTimeMillis();
        String json = "{\"schemaVersion\":2,\"fetchedAt\":" + now
                + ",\"fetchedAtByCategory\":{\"Qiita\":" + now
                + ",\"Zenn\":" + now + "}"
                + ",\"articles\":[{"
                + "\"title\":\"Qiita人気記事\",\"category\":\"Qiita\","
                + "\"url\":\"https://qiita.com/alice/items/abc\","
                + "\"body\":\"Qiita本文です。十分な長さがあります。\","
                + "\"source\":\"@alice\",\"image\":\"\","
                + "\"commentCount\":42,\"comments\":[],"
                + "\"commentsDisabled\":true,"
                + "\"fetchedAt\":" + now
                + ",\"pubEpoch\":" + (now - 3600000)
                + "},{"
                + "\"title\":\"Zennトレンド記事\",\"category\":\"Zenn\","
                + "\"url\":\"https://zenn.dev/bob/articles/xyz\","
                + "\"body\":\"Zenn本文です。十分な長さがあります。\","
                + "\"source\":\"@bob\",\"image\":\"\","
                + "\"commentCount\":54,\"comments\":[],"
                + "\"commentsDisabled\":true,"
                + "\"fetchedAt\":" + now
                + ",\"pubEpoch\":" + (now - 3600000)
                + "}]}";
        try (FileOutputStream os = new FileOutputStream(
                new File(dir, "articles.json"))) {
            os.write(json.getBytes(StandardCharsets.UTF_8));
        }
    }

    private void seedTogetterCache() throws Exception {
        File dir = new File(RuntimeEnvironment.getApplication()
                .getFilesDir(), "news");
        dir.mkdirs();
        long now = System.currentTimeMillis();
        String json = "{\"schemaVersion\":2,\"fetchedAt\":" + now
                + ",\"fetchedAtByCategory\":{\"Togetter\":" + now + "}"
                + ",\"articles\":[{"
                + "\"title\":\"まとめ見出し\",\"category\":\"Togetter\","
                + "\"url\":\"https://togetter.com/li/1\","
                + "\"body\":\"@Real_Gushiken\\nポスト本文です。\","
                + "\"source\":\"Togetter\",\"image\":\"\","
                + "\"commentCount\":1,\"comments\":[],"
                + "\"posts\":[{\"name\":\"具志堅 用高\","
                + "\"handle\":\"Real_Gushiken\","
                + "\"text\":\"ポスト本文です。\","
                + "\"timeEpoch\":" + (now - 7 * 3600000) + "}],"
                + "\"fetchedAt\":" + now
                + ",\"pubEpoch\":" + (now - 3600000)
                + "}]}";
        try (FileOutputStream os = new FileOutputStream(
                new File(dir, "articles.json"))) {
            os.write(json.getBytes(StandardCharsets.UTF_8));
        }
    }

    private void seedCache() throws Exception {
        File dir = new File(RuntimeEnvironment.getApplication()
                .getFilesDir(), "news");
        dir.mkdirs();
        long now = System.currentTimeMillis();
        String json = "{\"schemaVersion\":2,\"fetchedAt\":" + now
                + ",\"fetchedAtByCategory\":{\"主要\":" + now + "}"
                + ",\"articles\":[{"
                + "\"title\":\"テスト見出し\",\"category\":\"主要\","
                + "\"url\":\"https://news.yahoo.co.jp/articles/test\","
                + "\"body\":\"本文です。十分な長さの本文です。\","
                + "\"source\":\"共同通信\",\"image\":\"\","
                + "\"commentCount\":12,\"comments\":[{"
                + "\"name\":\"テストユーザー\",\"time\":\"1時間前\","
                + "\"text\":\"テストコメント本文です。十分な長さがあります。\","
                + "\"good\":10,\"insight\":2,\"bad\":1,\"reply\":3,"
                + "\"repliesFetched\":true,\"replies\":[{"
                + "\"name\":\"返信ユーザー\",\"time\":\"30分前\","
                + "\"text\":\"テスト返信本文です。\","
                + "\"good\":5,\"insight\":1,\"bad\":0}]}],"
                + "\"fetchedAt\":" + now + ",\"pubEpoch\":" + (now - 3600000)
                + "},{"
                + "\"title\":\"新着低コメント見出し\",\"category\":\"主要\","
                + "\"url\":\"https://news.yahoo.co.jp/articles/test2\","
                + "\"body\":\"新着本文です。\",\"source\":\"共同通信\","
                + "\"image\":\"\",\"commentCount\":1,\"comments\":[],"
                + "\"fetchedAt\":" + now + ",\"pubEpoch\":" + (now - 60000)
                + "},{"
                + "\"title\":\"削除カテゴリ見出し\",\"category\":\"スポーツ\","
                + "\"url\":\"https://news.yahoo.co.jp/articles/test3\","
                + "\"body\":\"本文\",\"source\":\"共同通信\",\"image\":\"\","
                + "\"commentCount\":3,\"comments\":[],"
                + "\"fetchedAt\":" + now + ",\"pubEpoch\":" + (now - 120000)
                + "},{"
                + "\"title\":\"化学カテゴリ見出し\",\"category\":\"化学\","
                + "\"url\":\"https://news.yahoo.co.jp/articles/test4\","
                + "\"body\":\"本文\",\"source\":\"共同通信\",\"image\":\"\","
                + "\"commentCount\":3,\"comments\":[],"
                + "\"fetchedAt\":" + now + ",\"pubEpoch\":" + (now - 180000)
                + "}]}";
        try (FileOutputStream os = new FileOutputStream(
                new File(dir, "articles.json"))) {
            os.write(json.getBytes(StandardCharsets.UTF_8));
        }
    }

    @Test
    public void felisTabRemovedNoChat() throws Exception {
        MainActivity activity = Robolectric
                .buildActivity(MainActivity.class).create().get();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertFalse(java.util.Arrays.asList(MainActivity.SOURCES)
                .contains("フェリス"));
        assertTrue("フェリス tab should be gone",
                findLastText(activity, "フェリス") == null);
        assertTrue("chat input should be gone",
                findByDescription(activity,
                        "フェリスにメッセージ") == null);
        assertNotNull("bottom nav lost",
                findLastText(activity, "ニュース"));
        assertNotNull("bottom nav mail lost",
                findLastText(activity, "メール"));
    }

    private void layout(MainActivity activity) {
        ViewGroup content = activity.findViewById(android.R.id.content);
        View root = content.getChildAt(0);
        assertNotNull("content root missing", root);
        root.measure(
                View.MeasureSpec.makeMeasureSpec(W, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(H, View.MeasureSpec.EXACTLY));
        root.layout(0, 0, W, H);
    }

    private List<TextView> textViews(View view) {
        List<TextView> out = new ArrayList<>();
        if (view instanceof TextView) out.add((TextView) view);
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                out.addAll(textViews(group.getChildAt(i)));
            }
        }
        return out;
    }

    private List<TextView> allText(MainActivity activity) {
        ViewGroup content = activity.findViewById(android.R.id.content);
        return textViews(content);
    }

    private TextView findText(MainActivity activity, String text) {
        for (TextView tv : allText(activity)) {
            if (text.equals(String.valueOf(tv.getText()))
                    && tv.getVisibility() == View.VISIBLE) return tv;
        }
        return null;
    }

    /** Last match in tree order (bottom nav below top chrome). */
    private TextView findLastText(MainActivity activity, String text) {
        TextView found = null;
        for (TextView tv : allText(activity)) {
            if (text.equals(String.valueOf(tv.getText()))
                    && tv.getVisibility() == View.VISIBLE) found = tv;
        }
        return found;
    }

    private TextView findContaining(MainActivity activity, String part) {
        for (TextView tv : allText(activity)) {
            if (String.valueOf(tv.getText()).contains(part)
                    && tv.getVisibility() == View.VISIBLE) return tv;
        }
        return null;
    }

    private View findByDescription(MainActivity activity,
                                   String description) {
        ViewGroup content = activity.findViewById(android.R.id.content);
        return findByDescription(content, description);
    }

    private View findByDescription(View view, String description) {
        if (description.equals(String.valueOf(
                view.getContentDescription()))) return view;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                View found = findByDescription(
                        group.getChildAt(i), description);
                if (found != null) return found;
            }
        }
        return null;
    }

    private int countByDescription(MainActivity activity,
                                   String description) {
        ViewGroup content = activity.findViewById(android.R.id.content);
        return countByDescription(content, description);
    }

    private int countByDescription(View view, String description) {
        int count = description.equals(String.valueOf(
                view.getContentDescription()))
                && view.getVisibility() == View.VISIBLE ? 1 : 0;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                count += countByDescription(
                        group.getChildAt(i), description);
            }
        }
        return count;
    }

    private int topOf(View view) {
        int top = 0;
        View v = view;
        while (v != null && !(v.getParent() instanceof ViewGroup
                && ((ViewGroup) v.getParent()).getId()
                        == android.R.id.content)) {
            top += v.getTop();
            if (!(v.getParent() instanceof View)) break;
            v = (View) v.getParent();
        }
        return top;
    }

    private int bottomOf(View view) {
        return topOf(view) + view.getHeight();
    }

    private void forceLayout(View view) {
        view.requestLayout();
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                forceLayout(group.getChildAt(i));
            }
        }
    }

    /** Selected category tab center == screen center (carousel). */
    private void assertTabCentered(MainActivity activity, String label) {
        for (int i = 0; i < 3; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            // Manual layout() with unchanged bounds short-circuits;
            // force the traversal the tab row's padding change
            // requested (on device requestLayout does this).
            ViewGroup content =
                    activity.findViewById(android.R.id.content);
            forceLayout(content.getChildAt(0));
            layout(activity);
        }
        TextView tab = findText(activity, label);
        assertNotNull("category tab " + label + " missing", tab);
        // The tab's own row (ニュース has a service row above the
        // category row, so the first scroll view is not it).
        android.widget.HorizontalScrollView scroll = null;
        for (View v = tab; v.getParent() instanceof View;
                v = (View) v.getParent()) {
            if (v.getParent() instanceof
                    android.widget.HorizontalScrollView) {
                scroll = (android.widget.HorizontalScrollView)
                        v.getParent();
                break;
            }
        }
        assertNotNull("category tab row missing", scroll);
        int center = tab.getLeft() - scroll.getScrollX()
                + tab.getWidth() / 2;
        assertTrue(label + " tab centered: center=" + center
                        + " expected=" + (W / 2)
                        + " tabLeft=" + tab.getLeft()
                        + " tabWidth=" + tab.getWidth()
                        + " scrollX=" + scroll.getScrollX()
                        + " scrollWidth=" + scroll.getWidth()
                        + " rowPadding=" + ((ViewGroup) tab.getParent())
                                .getPaddingLeft(),
                Math.abs(center - W / 2) <= 2);
    }

    private void assertOnScreen(String name, View view) {
        assertTrue(name + " height must be > 0", view.getHeight() > 0);
        assertTrue(name + " top on-screen: " + topOf(view),
                topOf(view) >= 0 && topOf(view) < H);
        assertTrue(name + " bottom on-screen: " + bottomOf(view),
                bottomOf(view) > 0 && bottomOf(view) <= H);
    }
    @Test
    public void marketQuoteParsingAndOrder() throws Exception {
        String json = "{\"chart\":{\"result\":[{\"meta\":{"
                + "\"regularMarketPrice\":60985.0,"
                + "\"chartPreviousClose\":61115.0,"
                + "\"regularMarketDayHigh\":61080.0,"
                + "\"regularMarketDayLow\":60345.0,"
                + "\"regularMarketTime\":1797573300}}],\"error\":null}}";
        org.json.JSONObject item = NewsStore.parseYahooChart(
                json, "CME日経225先物（円建）", 0, 1, "717");
        assertTrue("market item parsed", item != null
                && item.optString("marketPrice").equals("60,985")
                && item.optString("marketChange")
                        .equals("前日比 -130 (-0.21%)")
                && !item.optBoolean("marketUp")
                && item.optString("body").contains("前日終値　61,115")
                && item.optBoolean("commentsDisabled"));
        assertTrue("no price -> null", NewsStore.parseYahooChart(
                "{\"chart\":{\"result\":null,\"error\":{}}}",
                "x", 0, 1, "111") == null);
        // Fixed instrument order regardless of quote times/counts.
        org.json.JSONObject second = NewsStore.parseYahooChart(
                json, "ドル円", 2, 4, "511");
        java.util.List<org.json.JSONObject> list =
                new java.util.ArrayList<>();
        list.add(second);
        list.add(item);
        NewsStore.sortForDisplay(list, System.currentTimeMillis());
        assertTrue("market order fixed",
                list.get(0).optInt("marketOrder") == 1);
        // Daily history -> 1週間比 vs the close 7 days before the
        // latest bar, plus the chart series.
        long day = 24L * 60 * 60;
        long last = 1797573300L;
        StringBuilder stamps = new StringBuilder();
        StringBuilder closes = new StringBuilder();
        double[] daily = {58000, 58500, 59000, 59500, 60000, 60500,
                60200, 60985};
        for (int i = 0; i < daily.length; i++) {
            if (i > 0) { stamps.append(','); closes.append(','); }
            stamps.append(last - (daily.length - 1 - i) * day);
            closes.append(daily[i]);
        }
        String history = "{\"chart\":{\"result\":[{\"timestamp\":["
                + stamps + "],\"indicators\":{\"quote\":[{\"close\":["
                + closes + "]}]}}],\"error\":null}}";
        org.json.JSONObject withWeek = NewsStore.parseYahooChart(
                json, history, "CME日経225先物（円建）", 0, 1, "717");
        // 7 days before the latest bar is the first close (58,000):
        // +2,985 (+5.15%).
        assertTrue("week change parsed",
                withWeek.optString("marketWeekChange")
                        .equals("+2,985 (+5.15%)")
                && withWeek.optString("marketWeekPct").equals("+5.15%")
                && withWeek.optBoolean("marketWeekUp")
                && withWeek.optString("body").contains("1週間比")
                && withWeek.optJSONArray("marketSeries") != null
                && withWeek.optJSONArray("marketSeries").length()
                        == daily.length);
        // Intraday bars -> fixed last-24h window: bars older than
        // 24h before "now" are dropped (last one kept as the
        // pre-window carry), and a cash-style early close keeps
        // its last-bar time so the UI can label the flat gap.
        long nowSec = last + 6L * 60 * 60; // 20:55 JST
        StringBuilder dayStamps = new StringBuilder();
        StringBuilder dayCloses = new StringBuilder();
        // -30h (pre-window), -23h, -12h, -6h (=15:55? last bar
        // 14:55 is -6h from now); trading ends 6h before "now".
        long[] bars = {nowSec - 30L * 3600, nowSec - 23L * 3600,
                nowSec - 12L * 3600, last};
        double[] barCloses = {59000, 59500, 60500, 60985};
        for (int i = 0; i < bars.length; i++) {
            if (i > 0) { dayStamps.append(','); dayCloses.append(','); }
            dayStamps.append(bars[i]);
            dayCloses.append(barCloses[i]);
        }
        String dayJson = "{\"chart\":{\"result\":[{\"meta\":{"
                + "\"regularMarketPrice\":60985.0,"
                + "\"previousClose\":61115.0,"
                + "\"chartPreviousClose\":57590.0,"
                + "\"regularMarketTime\":" + last + "},"
                + "\"timestamp\":[" + dayStamps + "],"
                + "\"indicators\":{\"quote\":[{\"close\":["
                + dayCloses + "]}]}}],\"error\":null}}";
        org.json.JSONObject dayItem = NewsStore.parseYahooChart(
                dayJson, null, "日経平均", 0, 3, "111",
                nowSec * 1000L);
        assertTrue("24h window slice + prev carry + end time",
                dayItem.optJSONArray("marketDayTimes").length() == 3
                && dayItem.optJSONArray("marketDayValues")
                        .optDouble(0) == 59500
                && dayItem.optDouble("marketDayPrevValue") == 59000
                && dayItem.optLong("marketChartEnd") == nowSec * 1000L
                && dayItem.optLong("marketLastBar") == last * 1000L
                // previousClose wins over chartPreviousClose
                // (5d range), so 前日比 stays vs prior session.
                && dayItem.optString("marketChange")
                        .equals("前日比 -130 (-0.21%)"));
        assertTrue("instruments: 日経225先物（ラージ）/fx/us/oil/gold",
                NewsStore.MARKET_INSTRUMENTS.length == 9
                && NewsStore.MARKET_INSTRUMENTS[0][1].equals("NIY=F"));
    }

    @Test
    public void imageSampleSizeTargetsDisplayEdge() {
        // 4000x3000 photo into a 204px thumb: sample 16 -> 250x187.
        assertEquals(16, MainActivity.sampleSizeFor(4000, 3000, 204));
        // Hero 720px: sample 4 -> 1000x750.
        assertEquals(4, MainActivity.sampleSizeFor(4000, 3000, 720));
        // Already small: no sampling.
        assertEquals(1, MainActivity.sampleSizeFor(320, 240, 720));
        assertEquals(1, MainActivity.sampleSizeFor(0, 0, 204));
    }

    @Test
    public void trustedWifiGatesAutoSync() throws Exception {
        // SSID normalization: quotes stripped, redacted
        // and absent forms become null.
        assertEquals("HomeWifi",
                TrustedWifi.normalizeSsid("\"HomeWifi\""));
        assertNull(TrustedWifi.normalizeSsid(
                "<unknown ssid>"));
        assertNull(TrustedWifi.normalizeSsid(null));
        assertNull(TrustedWifi.normalizeSsid(""));
        java.util.List<String> none =
                java.util.Collections.emptyList();
        java.util.List<String> home =
                java.util.Collections.singletonList("HomeWifi");
        // Metered never auto-syncs; unmetered non-Wi-Fi
        // (ethernet) always may.
        assertFalse(TrustedWifi.autoSyncAllowed(
                false, true, "HomeWifi", home));
        assertTrue(TrustedWifi.autoSyncAllowed(
                true, false, null, home));
        // Empty list keeps the legacy any-Wi-Fi behaviour
        // until the first registration.
        assertTrue(TrustedWifi.autoSyncAllowed(
                true, true, "CafeWifi", none));
        // Once registered: only the trusted SSID, public
        // Wi-Fi and unreadable SSIDs count as mobile.
        assertTrue(TrustedWifi.autoSyncAllowed(
                true, true, "HomeWifi", home));
        assertFalse(TrustedWifi.autoSyncAllowed(
                true, true, "CafeWifi", home));
        assertFalse(TrustedWifi.autoSyncAllowed(
                true, true, null, home));
        // Speech (2026-12-27 report: voice on 4G):
        // Wi-Fi only. Unregistered may speak on any
        // connected Wi-Fi but never on mobile (no Wi-Fi
        // SSID); once registered, only on a trusted SSID.
        assertFalse(TrustedWifi.speechAllowed(none, none));
        assertTrue(TrustedWifi.speechAllowed(
                java.util.Collections.singletonList("CafeWifi"),
                none));
        assertTrue(TrustedWifi.speechAllowed(home, home));
        assertFalse(TrustedWifi.speechAllowed(none, home));
        assertFalse(TrustedWifi.speechAllowed(
                java.util.Collections.singletonList("CafeWifi"),
                home));
        // Background redaction (2026-12-26 report): SSID
        // unreadable, but the connected handle is the exact
        // connection verified as trusted earlier -> speak.
        // A different handle (public Wi-Fi / reconnect)
        // stays silent, and a readable untrusted SSID wins
        // over the cache.
        java.util.List<Long> handles =
                java.util.Collections.singletonList(42L);
        assertTrue(TrustedWifi.speechAllowedCached(
                none, handles, 42L, "HomeWifi", home));
        assertFalse(TrustedWifi.speechAllowedCached(
                none, handles, 43L, "HomeWifi", home));
        assertFalse(TrustedWifi.speechAllowedCached(
                java.util.Collections.singletonList("CafeWifi"),
                handles, 42L, "HomeWifi", home));
        assertFalse(TrustedWifi.speechAllowedCached(
                none, handles, 42L, "CafeWifi", home));
        // Unregistered + redacted SSID: a present Wi-Fi
        // handle may speak; no Wi-Fi network (mobile)
        // stays silent.
        assertTrue(TrustedWifi.speechAllowedCached(
                none, handles, -1L, null, none));
        assertFalse(TrustedWifi.speechAllowedCached(
                none, java.util.Collections.<Long>emptyList(),
                -1L, null, none));
        // Active network is cellular (4G) while a trusted
        // Wi-Fi is connected: silent (2026-12-27). Same
        // for the unregistered any-Wi-Fi case and the
        // verified-handle cache.
        assertFalse(TrustedWifi.speechAllowedCached(
                true, home, handles, 42L, "HomeWifi", home));
        assertFalse(TrustedWifi.speechAllowedCached(
                true, home, handles, -1L, null, none));
        assertFalse(TrustedWifi.speechAllowedCached(
                true, none, handles, 42L, "HomeWifi", home));
        assertTrue(TrustedWifi.speechAllowedCached(
                false, home, handles, 42L, "HomeWifi", home));
        // Store round-trip and the settings panel.
        seedCache();
        MainActivity activity = Robolectric
                .buildActivity(MainActivity.class)
                .create().get();
        assertTrue(TrustedWifi.trustedSsids(activity)
                .isEmpty());
        assertTrue(TrustedWifi.addTrusted(activity,
                "\"HomeWifi\""));
        assertEquals(home,
                TrustedWifi.trustedSsids(activity));
        View gear = null;
        for (int i = 0; i < 100 && gear == null; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            layout(activity);
            gear = findByDescription(activity, "設定");
            if (gear == null) Thread.sleep(50);
        }
        assertNotNull("settings gear missing", gear);
        gear.performClick();
        layout(activity);
        assertNotNull("trusted Wi-Fi section missing",
                findText(activity, "信頼するWi-Fi"));
        assertNotNull("registered SSID shown",
                findText(activity, "HomeWifi"));
        View remove = findByDescription(activity,
                "信頼Wi-Fi解除 HomeWifi");
        assertNotNull("remove button missing", remove);
        remove.performClick();
        layout(activity);
        assertTrue("removal empties the list",
                TrustedWifi.trustedSsids(activity).isEmpty());
        assertNotNull("empty state shown",
                findText(activity, "登録済み: なし"));
        // The register/permission button never vanishes
        // (2026-12-26 report), even with no Wi-Fi/SSID.
        assertTrue("trusted Wi-Fi button present",
                findByDescription(activity,
                        "このWi-Fiを信頼する") != null
                        || findText(activity,
                                "権限を許可してSSIDを表示")
                                != null);
    }

    @Test
    public void settingsShowsUsageAndUpdateButton()
            throws Exception {
        // Byte formatting for the usage lines.
        assertEquals("512 B", MainActivity.formatBytes(512));
        assertEquals("1.5 KB", MainActivity.formatBytes(1536));
        assertEquals("2.0 MB",
                MainActivity.formatBytes(2L * 1024 * 1024));
        seedCache();
        MainActivity activity =
                Robolectric.buildActivity(MainActivity.class).create().get();
        View gear = null;
        for (int i = 0; i < 100 && gear == null; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            layout(activity);
            gear = findByDescription(activity, "設定");
            if (gear == null) Thread.sleep(50);
        }
        assertNotNull("settings gear missing", gear);
        layout(activity);
        assertTrue("gear at top-left",
                gear.getLeft() < W / 4 && topOf(gear) < H / 4);
        gear.performClick();
        TextView usage = null;
        for (int i = 0; i < 100; i++) {
            shadowOf(Looper.getMainLooper()).idle();
            layout(activity);
            usage = findContaining(activity, "キャッシュ合計");
            if (usage != null) break;
            Thread.sleep(50);
        }
        assertNotNull("usage stats missing", usage);
        assertNotNull("voice volume row missing",
                findContaining(activity, "読み上げ音量"));
        View volumeUp = findByDescription(activity,
                "読み上げ音量を上げる");
        assertNotNull("voice volume increase button missing",
                volumeUp);
        volumeUp.performClick();
        assertNotNull("voice volume did not update",
                findText(activity, "+1"));
        assertTrue("article counts shown",
                findContaining(activity, "件・コメント") != null);
        assertNotNull("update button missing",
                findText(activity, "アップデートを確認"));
        // 端末ペアリング section: state, code input, button.
        // Unpaired in tests, so there is no bearer credential.
        assertNotNull("pairing section missing",
                findText(activity, "端末ペアリング"));
        assertNotNull("pairing state missing",
                findContaining(activity, "未ペアリング"));
        assertNotNull("pairing code input missing",
                findByDescription(activity, "ペアリングコード"));
        assertNotNull("pairing button missing",
                findText(activity, "ペアリングする"));
        assertFalse("unpaired in tests",
                Pairing.isPaired(activity));
        assertEquals("", Pairing.bearer(activity));
        assertNotNull("current version shown",
                findContaining(activity, "フェリス "));
        assertTrue("app update above data usage",
                topOf(findText(activity, "アプリ更新"))
                        < topOf(findText(activity, "データ使用量")));
        // 同期リズム picker: default 3時間 selected, all
        // options shown, changes apply to the jobs at once.
        assertNotNull("sync rhythm section missing",
                findText(activity, "同期リズム"));
        for (String label : new String[]{"1時間", "3時間",
                "6時間", "12時間", "オフ"}) {
            assertNotNull("sync option " + label + " missing",
                    findByDescription(activity,
                            "同期リズム " + label));
        }
        assertTrue("3h selected by default",
                findByDescription(activity, "同期リズム 3時間")
                        .isSelected());
        android.app.job.JobScheduler jobs = activity
                .getSystemService(
                        android.app.job.JobScheduler.class);
        assertNotNull("periodic sync job registered",
                jobs.getPendingJob(MainActivity.SYNC_JOB_ID));
        // Off cancels the sync jobs but keeps the mail poll.
        findByDescription(activity, "同期リズム オフ")
                .performClick();
        assertEquals(0, NewsStore.syncCycleHours(activity));
        assertNull("sync job cancelled when off",
                jobs.getPendingJob(MainActivity.SYNC_JOB_ID));
        assertNull("catch-up job cancelled when off",
                jobs.getPendingJob(
                        MainActivity.SYNC_NOW_JOB_ID));
        assertNotNull("mail poll survives sync off",
                jobs.getPendingJob(MainActivity.MAIL_JOB_ID));
        // Turning back on shorter queues an unmetered catch-up
        // run so the new rhythm applies immediately.
        findByDescription(activity, "同期リズム 1時間")
                .performClick();
        assertEquals(1, NewsStore.syncCycleHours(activity));
        assertNotNull("periodic sync job re-registered",
                jobs.getPendingJob(MainActivity.SYNC_JOB_ID));
        android.app.job.JobInfo catchUp =
                jobs.getPendingJob(MainActivity.SYNC_NOW_JOB_ID);
        assertNotNull("catch-up job queued", catchUp);
        assertEquals(android.app.job.JobInfo
                        .NETWORK_TYPE_UNMETERED,
                catchUp.getNetworkType());
        // Lengthening cancels the pending catch-up.
        findByDescription(activity, "同期リズム 6時間")
                .performClick();
        assertEquals(6, NewsStore.syncCycleHours(activity));
        assertNull("catch-up cancelled when lengthened",
                jobs.getPendingJob(
                        MainActivity.SYNC_NOW_JOB_ID));
        assertNotNull("periodic sync job kept",
                jobs.getPendingJob(MainActivity.SYNC_JOB_ID));
        // Restore the default for other tests; drop the
        // catch-up this shortening queued.
        findByDescription(activity, "同期リズム 3時間")
                .performClick();
        assertEquals(3, NewsStore.syncCycleHours(activity));
        jobs.cancel(MainActivity.SYNC_NOW_JOB_ID);
        // Back returns to the list.
        activity.onBackPressed();
        shadowOf(Looper.getMainLooper()).idle();
        layout(activity);
        assertNotNull("back to list",
                findContaining(activity, "更新 "));
        // Reopening settings shows the previous usage text
        // immediately, with no one-line "集計中…" placeholder
        // flicker while the background recompute runs.
        View gearAgain = findByDescription(activity, "設定");
        assertNotNull("settings gear missing on reopen", gearAgain);
        gearAgain.performClick();
        layout(activity);
        assertNotNull("cached usage shown immediately",
                findContaining(activity, "キャッシュ合計"));
        assertNull("no aggregating placeholder on reopen",
                findContaining(activity, "集計中"));
    }

    @Test
    public void externalSourceCategories() throws Exception {
        // ニュース is Yahoo! only (2026-12-28): former external
        // news sources are unsupported (cache pruned, no
        // auto-refresh), and swipe inside ニュース clamps.
        for (String source : new String[]{"5chまとめ", "Gigazine",
                "Qiita", "Zenn", "Togetter", "匿名はてな",
                "デイリーポータルZ", "NHK特集", "AI"}) {
            assertEquals(source + " labels gone", 0,
                    NewsStore.sourceCategoryLabels(source).length);
            assertFalse(source + " unsupported",
                    NewsStore.isSupportedCategory(source));
            assertFalse(source + " not auto-refreshed",
                    NewsStore.allAutoRefreshKeys().contains(source));
        }
        assertTrue(NewsStore.allAutoRefreshKeys().contains("主要"));
        assertTrue(MainActivity.newsSwipeTarget("Yahoo!", "主要", 1)
                == null);
        assertTrue(MainActivity.newsSwipeTarget("Yahoo!", "主要", -1)
                == null);
        // 資産 keeps its category row; メール is one inbox
        // store with a 未読 display filter.
        assertTrue(NewsStore.sourceCategoryLabels("資産").length > 1);
        assertEquals(1,
                NewsStore.sourceCategoryLabels("メール").length);
        // 匿名 block filter.
        String anond = "<div id=\"popularentriesblock\"><ul>"
                + "<li><a href=\"/20261217203138\">人気タイトル</a>"
                + "</li></ul></div>"
                + "<div id=\"hotentriesblock\"><ul>"
                + "<li><a href=\"/20261217161334\">注目タイトル</a>"
                + "</li></ul></div>";
        assertTrue("anond popular only",
                NewsStore.parseAnondPopular(anond,
                        "popularentriesblock").size() == 1);
        assertTrue("anond hot only",
                NewsStore.parseAnondPopular(anond,
                        "hotentriesblock").get(0).optString("title")
                        .equals("注目タイトル"));
        // メール tab: one inbox store (未読 is a display
        // filter), IMAP snapshot parsing, local search,
        // verification-code extraction.
        assertEquals("メール", MainActivity.SOURCES[3]);
        assertEquals(1,
                NewsStore.sourceCategoryLabels("メール").length);
        assertEquals("受信トレイ",
                NewsStore.sourceCategoryLabels("メール")[0]);
        assertFalse(NewsStore.isSupportedCategory(
                NewsStore.LEGACY_MAIL_UNREAD_KEY));
        org.json.JSONObject snapshot = new org.json.JSONObject(
                "{\"messages\":["
                + "{\"id\":\"1\",\"from\":\"a@example.com\","
                + "\"subject\":\"認証コードのお知らせ\","
                + "\"snippet\":\"認証番号は 123456 です\","
                + "\"body\":\"本文1\",\"dateMs\":2000,"
                + "\"unread\":true},"
                + "{\"id\":\"2\",\"from\":\"b@example.com\","
                + "\"subject\":\"請求書\",\"snippet\":\"金額\","
                + "\"body\":\"本文2\",\"dateMs\":1000,"
                + "\"unread\":false}]}");
        java.util.List<org.json.JSONObject> inbox =
                NewsStore.parseMailSnapshot(snapshot,
                        java.util.Collections.emptySet());
        assertEquals(2, inbox.size());
        assertEquals("認証コードのお知らせ",
                inbox.get(0).optString("title"));
        org.json.JSONArray all = new org.json.JSONArray();
        for (org.json.JSONObject mail : inbox) all.put(mail);
        // 未読 display filter + search compose over the one
        // inbox list; the unread count rides the chip.
        assertEquals(1,
                MainActivity.filterMail(all, "", true).length());
        assertEquals(1, MainActivity.unreadMailCount(all));
        assertEquals("未読 1", MainActivity.unreadChipText(1));
        assertEquals("未読", MainActivity.unreadChipText(0));
        assertEquals(0, MainActivity.filterMail(
                all, "請求", true).length());
        assertEquals(1, MainActivity.filterMail(
                all, "認証", true).length());
        assertEquals(1, MainActivity.filterMail(all, "請求").length());
        assertEquals(1, MainActivity.filterMail(
                all, "A@EXAMPLE").length());
        // Gmail-style rows: sender name/address split, relative
        // time, and label chips for recognizable mail.
        assertEquals("三井住友カード", MainActivity.mailSenderName(
                "三井住友カード <statement@vpass.ne.jp>"));
        assertEquals("statement@vpass.ne.jp",
                MainActivity.mailSenderEmail(
                        "三井住友カード <statement@vpass.ne.jp>"));
        assertEquals("a", MainActivity.mailSenderName("a@example.com"));
        long noon = java.util.Calendar.getInstance()
                .getTimeInMillis();
        assertTrue("today shows H:mm",
                MainActivity.mailTimeText(noon, noon)
                        .matches("\\d{1,2}:\\d{2}"));
        assertEquals("昨日", MainActivity.mailTimeText(
                noon - 24L * 3600 * 1000, noon));
        assertEquals("認証", MainActivity.mailLabel(inbox.get(0)));
        assertEquals("支払い", MainActivity.mailLabel(inbox.get(1)));
        // No-change load/auto-sync detection: identical
        // content signs the same (rebind skipped), an
        // unread flip or a new mail signs differently.
        org.json.JSONArray sameAll = new org.json.JSONArray(
                all.toString());
        assertEquals(MainActivity.mailRowsSignature(all),
                MainActivity.mailRowsSignature(sameAll));
        sameAll.optJSONObject(0).put("unread", false);
        assertTrue(MainActivity.mailRowsSignature(all)
                != MainActivity.mailRowsSignature(sameAll));
        assertEquals("Quoted", MainActivity.mailSenderName(
                "\"Quoted\" <q@example.com>"));
        // Mail body URL linkification: trailing punctuation and
        // unbalanced brackets are trimmed, Japanese text glued to
        // a URL is not swallowed, balanced parens stay.
        android.text.SpannableString linked =
                MainActivity.linkifyUrls(
                        "詳細は https://example.com/a?b=1。次に"
                        + "（https://example.jp/x_(y)）と"
                        + "https://example.net/pathです。");
        android.text.style.URLSpan[] spans = linked.getSpans(
                0, linked.length(),
                android.text.style.URLSpan.class);
        assertEquals(3, spans.length);
        java.util.List<String> urls = new java.util.ArrayList<>();
        for (android.text.style.URLSpan span : spans) {
            urls.add(span.getURL());
            assertEquals(span.getURL(), linked.subSequence(
                    linked.getSpanStart(span),
                    linked.getSpanEnd(span)).toString());
        }
        assertTrue(urls.contains("https://example.com/a?b=1"));
        assertTrue(urls.contains("https://example.jp/x_(y)"));
        assertTrue(urls.contains("https://example.net/path"));
        assertEquals(0, MainActivity.linkifyUrls("URLなし本文")
                .getSpans(0, 7,
                        android.text.style.URLSpan.class).length);
        // URL censor: legitimate official / ordinary URLs linkify,
        // unnatural / phishing-looking ones stay plain text.
        String[] safeUrls = {
                "https://www.amazon.co.jp/dp/B000000000",
                "https://statement.vpass.ne.jp/login",
                "https://www.smbc-card.com/mem/index.jsp",
                "https://accounts.google.com/signin",
                "https://login.microsoftonline.com/common/oauth2",
                "https://www.city.kawagoe.saitama.jp/info/",
                "https://news.yahoo.co.jp/articles/abc123",
                "https://www.rakuten-card.co.jp/e-navi/",
                "https://example.co.jp/a-b-c",
        };
        for (String safe : safeUrls) {
            assertTrue("safe: " + safe,
                    MainActivity.isSafeLinkUrl(safe));
            assertEquals("linkified: " + safe, 1,
                    MainActivity.linkifyUrls("x " + safe + " y")
                            .getSpans(0, safe.length() + 4,
                                    android.text.style.URLSpan.class)
                            .length);
        }
        String[] censoredUrls = {
                "http://www.example.com:80/path",
                "https://amazon-secure.s3.amazonaws.com/",
                "https://olive-secure.example.com/",
                "https://ama-zon.example.com/",
                "https://a.mazon.example.com/",
                "https://evil.example.com/amazon.co.jp/login",
                "https://192.168.1.1/login",
                "https://[2001:db8::1]/login",
                "https://amazon.co.jp@evil.example.com/",
                "https://user:pass@example.com/",
                "https://amazon-secure.example.com/login",
                "https://amazon.co.jp.evil.example.com/",
                "https://amaz0n.example.com/",
                "https://secure-rakuten-verify.example.net/",
                "https://vpass.ne.jp.evil.example.com/",
                "https://xn--amazon-9ua.example.jp/",
                "https://bit.ly/3abcXYZ",
                "https://tinyurl.com/abc123",
                "https://example.xyz/login",
                "https://example.tk/login",
                "https://secure-login-verify-account.example.com/",
                "https://a.b.c.d.e.f.g.example.com/",
                "https://example.com:8080/login",
                "https://123456789012.example.com/",
                "https://very-long-host-name-with-many-hyphens-here.example.com/",
                "https://localhost/admin",
                "https://example.123/",
        };
        for (String censored : censoredUrls) {
            assertTrue("censored: " + censored,
                    !MainActivity.isSafeLinkUrl(censored));
            android.text.SpannableString plain =
                    MainActivity.linkifyUrls("x " + censored + " y");
            assertEquals("not linkified: " + censored, 0,
                    plain.getSpans(0, plain.length(),
                            android.text.style.URLSpan.class).length);
            assertTrue("text kept: " + censored,
                    plain.toString().contains(censored));
        }
        assertEquals("123456", MailNotifier.extractCode(
                "認証コードのお知らせ", "認証番号は 123456 です"));
        assertEquals("9876", MailNotifier.extractCode(
                "ワンタイムパスワード", "コード: ９８７６"));
        // Real formats surveyed 2026-12-25 (digits invented):
        // colon form, parenthetical + own line, grouped,
        // Google G- prefix, code-first, alphanumeric, and a
        // code buried past the snippet head in the body.
        assertEquals("123456", MailNotifier.extractCode(
                "【クロネコメンバーズ】ワンタイムパスワード発行のお知らせ",
                "2段階認証画面に、下記のワンタイムパスワードを"
                        + "入力してください。\n\n"
                        + "ワンタイムパスワード：123456\n\n"
                        + "本メールのワンタイムパスワードは10分間有効です。"));
        assertEquals("654321", MailNotifier.extractCode(
                "【チケプラ】ログイン認証コードのお知らせ",
                "ログイン時の認証コードをお知らせします。\n"
                        + "Here is your login verification code:\n"
                        + "───────────\n"
                        + "認証コード(Verification Code):\n654321\n"));
        assertEquals("123456", MailNotifier.extractCode(
                "Google Verification Code",
                "Your Google verification code is G-123456"));
        assertEquals("123456", MailNotifier.extractCode(
                "認証コードのお知らせ", "認証コード：123 456"));
        assertEquals("123456", MailNotifier.extractCode(
                "確認コード", "123456 があなたの確認コードです"));
        assertEquals("AB12CD", MailNotifier.extractCode(
                "認証コードのお知らせ", "認証コード：AB12CD"));
        assertEquals("778899", MailNotifier.extractCode(
                "ワンタイムパスワードのご案内",
                "ご利用ありがとうございます。" + "あ".repeat(200)
                        + "\n暗証番号は778899です。"));
        // A reference/order number in the same mail must not
        // block or replace the real code.
        assertEquals("112233", MailNotifier.extractCode(
                "ネットショッピング認証コードのご案内",
                "ReferenceCode: 99887766 を確認のうえ、"
                        + "認証コード 112233 をご入力ください。"));
        assertEquals(null, MailNotifier.extractCode(
                "ご利用のお知らせ", "金額は 123456 円です。"));
        // Realtime IMAP IDLE: pushed-change line classification.
        assertTrue(GmailImap.isIdleChangeLine("* 123 EXISTS"));
        assertTrue(GmailImap.isIdleChangeLine("* 1 RECENT"));
        assertTrue(GmailImap.isIdleChangeLine(
                "* 5 FETCH (FLAGS (\\Seen))"));
        assertTrue(!GmailImap.isIdleChangeLine("* OK Still here"));
        assertTrue(!GmailImap.isIdleChangeLine("+ idling"));
        assertTrue(!GmailImap.isIdleChangeLine(null));
        // Incremental inbox refresh: sequence window + UID diff,
        // so a no-new-mail refresh downloads no bodies.
        assertEquals(1, GmailImap.windowStart(0));
        assertEquals(1, GmailImap.windowStart(100));
        assertEquals(51, GmailImap.windowStart(150));
        assertEquals(java.util.Arrays.asList(103L),
                GmailImap.missingUids(
                        java.util.Arrays.asList(101L, 102L, 103L),
                        new java.util.HashSet<>(
                                java.util.Arrays.asList(101L, 102L))));
        assertTrue(GmailImap.missingUids(
                java.util.Arrays.asList(101L),
                new java.util.HashSet<>(
                        java.util.Arrays.asList(101L))).isEmpty());
        // First sync on a new device owes the full
        // newest-100 window, fetched newest-first in small
        // chunks so one slow chunk cannot discard every
        // body; afterwards the same diff is empty.
        java.util.List<Long> window100 = new java.util.ArrayList<>();
        for (long uid = 1; uid <= 100; uid++) window100.add(uid);
        java.util.List<Long> missing100 =
                GmailImap.missingUidsNewestFirst(window100,
                        new java.util.HashSet<>());
        assertEquals(100, missing100.size());
        assertEquals(Long.valueOf(100), missing100.get(0));
        assertEquals(Long.valueOf(1), missing100.get(99));
        java.util.List<java.util.List<Long>> chunks =
                GmailImap.bodyFetchChunks(missing100);
        assertEquals(10, chunks.size());
        for (java.util.List<Long> chunk : chunks) {
            assertEquals(GmailImap.BODY_FETCH_CHUNK,
                    chunk.size());
        }
        assertTrue(GmailImap.missingUidsNewestFirst(window100,
                new java.util.HashSet<>(window100)).isEmpty());
        assertEquals(java.util.Arrays.asList(103L, 102L),
                GmailImap.missingUidsNewestFirst(
                        java.util.Arrays.asList(101L, 102L, 103L),
                        new java.util.HashSet<>(
                                java.util.Arrays.asList(101L))));
        // Notification prefetch: bodies downloaded for the
        // notification merge into the inbox cache, and the
        // mail list load unions that cache over the store so
        // a tapped notification opens with the body present.
        android.content.Context ctx =
                RuntimeEnvironment.getApplication();
        GmailImap.Message fresh = new GmailImap.Message();
        fresh.uid = 777;
        fresh.from = "sender@example.com";
        fresh.subject = "新着の件名";
        fresh.body = "通知で先読みした本文";
        fresh.dateMs = 3000;
        fresh.unread = true;
        assertEquals(1, GmailImap.mergeIntoInboxCache(ctx, 42,
                java.util.Collections.singletonList(fresh)));
        org.json.JSONObject cachedSnap =
                GmailImap.cachedInboxSnapshot(ctx);
        assertEquals(1,
                cachedSnap.optJSONArray("messages").length());
        org.json.JSONArray mergedMail = NewsStore.mergeCachedMail(
                ctx, all);
        boolean foundPrefetched = false;
        for (int i = 0; i < mergedMail.length(); i++) {
            org.json.JSONObject mail = mergedMail.optJSONObject(i);
            if (mail != null
                    && "777".equals(mail.optString("mailId"))) {
                foundPrefetched = mail.optString("body")
                        .contains("通知で先読みした本文");
            }
        }
        assertTrue("prefetched mail in list load",
                foundPrefetched);

        assertTrue("no code in plain mail",
                MailNotifier.extractCode("請求書", "金額は 123456 円")
                        == null);
        // 2026-12-26 report: a bank debit notice whose body
        // mentions authentication boilerplate was titled
        // 認証番号のメールが届きました over the debit subject.
        // Title/body/sender must stay the same mail: only a
        // subject announcing a code earns the code title,
        // and bare 認証 in the body is not a code mail.
        String debitSubject =
                "【三井住友銀行】口座引き落としの事前お知らせ";
        String debitBody = "口座引き落としの事前お知らせです。"
                + "本人認証やワンタイムパスワードのご案内は"
                + "公式サイトをご確認ください。";
        assertFalse(MailNotifier.isCodeMailSubject(debitSubject));
        assertFalse(MailNotifier.looksLikeCodeMail(
                debitSubject, debitBody));
        assertEquals(null, MailNotifier.extractCode(
                debitSubject, debitBody));
        assertTrue(MailNotifier.isCodeMailSubject(
                "【チケプラ】ログイン認証コードのお知らせ"));
        assertTrue(MailNotifier.looksLikeCodeMail(
                "お知らせ", "認証コード：AB12CD"));
        assertEquals("AB12CD", MailNotifier.extractCode(
                "お知らせ", "認証コード：AB12CD"));
        // Latest mail only (2026-12-25 user request): every
        // mail posts into one fixed notification slot, so a
        // newer mail replaces the shown one instead of
        // stacking. The slot stays clear of the abolished
        // summary (4210), the old resident ID (4300) and the
        // Felis inbox ID (4400).
        assertEquals(MailNotifier.notificationId(777),
                MailNotifier.notificationId(778));
        assertEquals(MailNotifier.NOTIFICATION_ID,
                MailNotifier.notificationId(4_000_000_000L));
        assertTrue(MailNotifier.NOTIFICATION_ID != 4210
                && MailNotifier.NOTIFICATION_ID != 4300
                && MailNotifier.NOTIFICATION_ID != 4400);
        // A batch notifies only its newest mail, regardless
        // of arrival order; empty/null batches notify none.
        GmailImap.Message olderMail = new GmailImap.Message();
        olderMail.uid = 777;
        GmailImap.Message newerMail = new GmailImap.Message();
        newerMail.uid = 778;
        assertEquals(newerMail, MailNotifier.latestMail(
                java.util.Arrays.asList(olderMail, newerMail)));
        assertEquals(newerMail, MailNotifier.latestMail(
                java.util.Arrays.asList(newerMail, olderMail)));
        assertEquals(null, MailNotifier.latestMail(
                java.util.Collections.emptyList()));
        assertEquals(null, MailNotifier.latestMail(null));
        // Stacked per-mail notifications from older versions
        // (mail channel, any other ID) are stale and get
        // cancelled; the single slot and other channels stay.
        assertTrue(MailNotifier.isStaleMailNotification(
                MailNotifier.CHANNEL_ID, 100_777));
        assertFalse(MailNotifier.isStaleMailNotification(
                MailNotifier.CHANNEL_ID,
                MailNotifier.NOTIFICATION_ID));
        assertFalse(MailNotifier.isStaleMailNotification(
                "felis-inbox", 4400));
        assertFalse(MailNotifier.isStaleMailNotification(
                null, 100_777));
        // Mail keeps its own notification channel and IDs.
        assertTrue(!MailNotifier.CHANNEL_ID
                .equals(FelisInbox.CHANNEL_ID));
        assertTrue(MailNotifier.SUMMARY_ID
                != FelisInbox.SUMMARY_ID);
        assertTrue(MailNotifier.SUMMARY_ID
                != FelisInbox.NOTIFICATION_ID);
        // chibi voice: final-text sentence split
        // feeds on-device synthesis when chunks missed.
        assertEquals(2, FelisInbox.splitSpoken(
                "こんにちは。元気？").size());
        assertEquals(0, FelisInbox.splitSpoken("  ").size());
        // Read-aloud follows device media volume:
        // USAGE_MEDIA speech for clip and TTS alike.
        assertEquals(android.media.AudioAttributes.USAGE_MEDIA,
                FelisInbox.voiceAttributes().getUsage());
        assertEquals(
                android.media.AudioAttributes.CONTENT_TYPE_SPEECH,
                FelisInbox.voiceAttributes().getContentType());
        assertTrue(MailNotifier.NOTIFICATION_ID
                != MailNotifier.SUMMARY_ID);
        assertFalse(MailNotifier.isStaleMailNotification(
                MailNotifier.CHANNEL_ID,
                MailNotifier.SUMMARY_ID));
        // Notifications show sender name + subject only, never
        // the address: a bare address or address-only header
        // yields no sender line at all.
        assertEquals("テスト送信者", MailNotifier.senderDisplayName(
                "テスト送信者 <sender@example.com>"));
        assertEquals("Quoted Name", MailNotifier.senderDisplayName(
                "\"Quoted Name\" <sender@example.com>"));
        assertEquals("", MailNotifier.senderDisplayName(
                "sender@example.com"));
        assertEquals("", MailNotifier.senderDisplayName(
                "<sender@example.com>"));
        assertEquals("", MailNotifier.senderDisplayName(""));
        assertEquals("", MailNotifier.senderDisplayName(null));

        // Standalone Gmail (IMAP): MIME parsing, encoded-word
        // headers, multipart text preference, attachments.
        String raw = "From: =?UTF-8?B?44OG44K544OI?="
                + " <test@example.com>\r\n"
                + "Subject: =?ISO-2022-JP?B?"
                + "GyRCJDMkcyRLJEEkTxsoQg==?=\r\n"
                + "Content-Type: multipart/mixed;"
                + " boundary=\"BB\"\r\n\r\n"
                + "--BB\r\n"
                + "Content-Type: text/plain; charset=UTF-8\r\n"
                + "Content-Transfer-Encoding: base64\r\n\r\n"
                + "44GT44KT44Gr44Gh44Gv5pys5paH44Gn44GZ"
                + "\r\n--BB\r\n"
                + "Content-Type: application/pdf;"
                + " name=\"a.pdf\"\r\n"
                + "Content-Disposition: attachment;"
                + " filename=\"a.pdf\"\r\n"
                + "Content-Transfer-Encoding: base64\r\n\r\n"
                + "aGVsbG8=\r\n--BB--\r\n";
        GmailImap.Message parsed = GmailImap.parseMessage(
                raw.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertEquals("テスト <test@example.com>", parsed.from);
        assertEquals("こんにちは", parsed.subject);
        assertEquals("こんにちは本文です", parsed.body.trim());
        assertEquals(1, parsed.attachments.size());
        assertEquals("a.pdf", parsed.attachments.get(0)[0]);
        // Attachment size is measured without decoding.
        assertEquals("5", parsed.attachments.get(0)[1]);
        assertEquals(5, GmailImap.decodedLength(
                "aGVsbG8=".getBytes(
                        java.nio.charset.StandardCharsets.UTF_8),
                0, 8, "base64"));
        assertEquals(4, GmailImap.decodedLength(
                "=E3=81=82x".getBytes(
                        java.nio.charset.StandardCharsets.UTF_8),
                0, 10, "quoted-printable"));

        // Multipart alternative: a sufficient plain part
        // wins and the HTML part is never decoded; a stub
        // plain part still falls back to formatted HTML.
        String alt = "From: a@example.com\r\n"
                + "Subject: alt\r\n"
                + "Content-Type: multipart/alternative;"
                + " boundary=\"AA\"\r\n\r\n"
                + "--AA\r\n"
                + "Content-Type: text/plain; charset=UTF-8\r\n\r\n"
                + "これは十分な長さのプレーンテキスト本文です。"
                + "HTML側は読まれません。\r\n"
                + "--AA\r\n"
                + "Content-Type: text/html; charset=UTF-8\r\n\r\n"
                + "<p>HTML側の本文</p>\r\n--AA--\r\n";
        GmailImap.Message altParsed = GmailImap.parseMessage(
                alt.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertTrue(altParsed.body.contains("プレーンテキスト"));
        assertTrue(!altParsed.body.contains("HTML側の本文"));
        String stub = alt.replace(
                "これは十分な長さのプレーンテキスト本文です。"
                        + "HTML側は読まれません。", "短い");
        GmailImap.Message stubParsed = GmailImap.parseMessage(
                stub.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertTrue(stubParsed.body.contains("HTML側の本文"));

        // HTML mail: formatted text extraction (headings,
        // table rows, bullets, links), hidden preheader and
        // tracking image dropped, entities decoded.
        String html = "<html><head><style>.x{color:red}</style>"
                + "</head><body>"
                + "<div style=\"display:none\">プレヘッダー秘密"
                + "</div>"
                + "<h1>請求のお知らせ</h1>"
                + "<p>ご利用ありがとうございます&amp;よろしく"
                + "お願いします。</p>"
                + "<table><tr><td>請求金額</td>"
                + "<td>7,632円</td></tr>"
                + "<tr><td>使用量</td><td>211kWh</td></tr>"
                + "</table>"
                + "<ul><li>項目その1</li><li>項目その2</li></ul>"
                + "<p><a href=\"https://example.com/detail"
                + "?a=1&amp;b=2\">詳細はこちら</a></p>"
                + "<img src=\"https://tracker.example.com/p.gif\""
                + " width=\"1\" height=\"1\">"
                + "<script>alert(1)</script>"
                + "</body></html>";
        String formatted = GmailImap.htmlToText(html);
        assertTrue("heading marked",
                formatted.contains("■ 請求のお知らせ"));
        assertTrue("table row as item: value",
                formatted.contains("請求金額: 7,632円"));
        assertTrue("table row 2",
                formatted.contains("使用量: 211kWh"));
        assertTrue("bullet list",
                formatted.contains("・項目その1"));
        assertTrue("link text plus decoded URL",
                formatted.contains("詳細はこちら "
                        + "(https://example.com/detail?a=1&b=2)"));
        assertTrue("entity decoded",
                formatted.contains("ありがとうございます&よろしく"));
        assertFalse("hidden preheader dropped",
                formatted.contains("プレヘッダー秘密"));
        assertFalse("script dropped",
                formatted.contains("alert"));
        assertFalse("tracking image dropped",
                formatted.contains("tracker.example.com"));

        // Plain part wins when it carries the real body;
        // a stub plain part falls back to formatted HTML.
        String longPlain = "これは十分に長いプレーンテキスト本文で、"
                + "HTML版より優先されるべき内容です。";
        assertEquals(longPlain,
                GmailImap.chooseBody(longPlain, formatted));
        assertEquals(formatted,
                GmailImap.chooseBody("HTML形式のメールです",
                        formatted));
        assertEquals(formatted,
                GmailImap.chooseBody("", formatted));
        assertEquals(longPlain,
                GmailImap.chooseBody(longPlain, ""));

        // 家計簿 shows the last received cloud payload as-is:
        // no on-device re-aggregation, no roll-forward
        // (abolished 2026-12-20 after an unchanged-payload
        // skip left the cloud timestamp at the morning run
        // and the device fallback fired in the evening).
        // Freshness: aggregation time shown, delay note only
        // after a missed 08:00/20:00 run (>13h).
        long aggAt = epoch(2026, 12, 19);
        long hourMs = 3600_000L;
        assertEquals("集計 12/19 12:00",
                NewsStore.freshnessText(aggAt, aggAt + hourMs));
        assertEquals("集計 12/19 12:00",
                NewsStore.freshnessText(
                        aggAt, aggAt + 14 * hourMs));
        // Slot revalidation: a 07:59 payload is due once the
        // 20:00 run plus grace has passed, not before; a
        // 20:03 payload stays current until the next slot.
        long morning = aggAt - 4 * hourMs - 60_000L;
        assertFalse(NewsStore.aggregationSlotDue(
                morning, aggAt + 8 * hourMs + 10 * 60_000L));
        assertTrue(NewsStore.aggregationSlotDue(
                morning, aggAt + 8 * hourMs + 16 * 60_000L));
        long evening = aggAt + 8 * hourMs + 3 * 60_000L;
        assertFalse(NewsStore.aggregationSlotDue(
                evening, aggAt + 11 * hourMs));
        assertFalse(NewsStore.aggregationSlotDue(
                evening, aggAt + 20 * hourMs + 10 * 60_000L));
        assertTrue(NewsStore.aggregationSlotDue(
                evening, aggAt + 20 * hourMs + 16 * 60_000L));
        assertTrue(NewsStore.aggregationSlotDue(
                0, aggAt + 11 * hourMs));
        assertEquals("2027-01-26",
                NewsStore.cardDueDate("2026-12"));
        assertEquals("", NewsStore.cardDueDate(""));
        // An old payload renders anchored to its own
        // aggregation month: December payments stay December
        // groups with no 推定 transitions, however late it is
        // viewed, and amounts are the payload's own.
        org.json.JSONObject oldSnapshot = new org.json.JSONObject(
                "{\"totalYen\":116728,\"categories\":[],"
                + "\"debts\":[],\"holdings\":[],\"history\":[],"
                + "\"recurringPayments\":[{\"name\":\"家賃\","
                + "\"amountYen\":35330,\"bank\":\"ゆうちょ銀行\","
                + "\"nextPaymentDate\":\"2026-12-28\","
                + "\"intervalMonths\":1,\"dayOfMonth\":27}],"
                + "\"incomes\":[{\"name\":\"給料\","
                + "\"amountYen\":200000,\"bank\":\"ゆうちょ銀行\","
                + "\"date\":\"2027-01-08\",\"actual\":false}],"
                + "\"paidPayments\":[],\"transfers\":[],"
                + "\"updatedAt\":\"2026-12-19T03:00:00.000Z\"}");
        org.json.JSONObject oldCard = new org.json.JSONObject(
                "{\"monthTotalYen\":21520,\"month\":\"2026-12\","
                + "\"prevMonthTotalYen\":4648,"
                + "\"prevMonth\":\"2026-11\",\"items\":[],"
                + "\"updatedAt\":\"2026-12-19T03:00:00.000Z\"}");
        java.util.List<org.json.JSONObject> oldRows =
                NewsStore.parseAssetSnapshot(
                        oldSnapshot, oldCard, "payments");
        org.json.JSONArray oldPayments = oldRows.get(0)
                .optJSONArray("assetPayments");
        java.util.Map<String, org.json.JSONObject> byKey =
                new java.util.HashMap<>();
        for (int i = 0; i < oldPayments.length(); i++) {
            org.json.JSONObject row =
                    oldPayments.optJSONObject(i);
            byKey.put(row.optString("date") + "|"
                    + row.optString("name"), row);
            assertFalse("no estimated transition: " + row,
                    row.optString("statusText")
                            .contains("推定"));
            assertFalse(row.has("estimated"));
        }
        assertEquals("今月支払い (12月)",
                byKey.get("2026-12-28|家賃")
                        .optString("group"));
        assertEquals("今月支払い (12月)",
                byKey.get("2026-12-28|Oliveカード")
                        .optString("group"));
        assertTrue(byKey.get("2026-12-28|Oliveカード")
                .optLong("amount") == 4648);
        assertEquals("来月支払い (1月)",
                byKey.get("2027-01-08|給料")
                        .optString("group"));
        assertFalse("no synthesized Feb salary",
                byKey.containsKey("2027-02-10|給料"));
        // Migration: derived rows from fallback versions are
        // invalidated once and the buffer prefs wiped.
        android.content.Context assetGenCtx =
                RuntimeEnvironment.getApplication();
        assetGenCtx.getSharedPreferences("asset-cache",
                android.content.Context.MODE_PRIVATE)
                .edit().clear().commit();
        assetGenCtx.getSharedPreferences("card-usage-buffer",
                android.content.Context.MODE_PRIVATE)
                .edit().putString("json", "{}").commit();
        NewsStore.ensureAssetCacheGeneration(assetGenCtx);
        assertFalse(assetGenCtx.getSharedPreferences(
                "card-usage-buffer",
                android.content.Context.MODE_PRIVATE)
                .contains("json"));
        assertEquals(0, NewsStore.loadCategory(
                assetGenCtx, "資産:payments")
                .optJSONArray("articles").length());
        // Traffic accounting: baseline offset + private
        // session exclusion, never negative, rebased on
        // reboot. Counters are injected, so this is exact.
        android.content.Context trafficCtx =
                RuntimeEnvironment.getApplication();
        trafficCtx.getSharedPreferences("traffic-accounting",
                android.content.Context.MODE_PRIVATE)
                .edit().clear().commit();
        long t0 = epoch(2026, 12, 20);
        // First run baselines at current counters: display 0
        // however large the since-boot totals already are.
        long[] shown = NewsStore.trafficDisplay(trafficCtx,
                1_580_000_000L, 27_900_000L, 7, t0);
        assertTrue(shown[0] == 0 && shown[1] == 0);
        assertTrue(shown[2] == t0);
        // Ordinary traffic counts from the baseline.
        shown = NewsStore.trafficDisplay(trafficCtx,
                1_590_000_000L, 28_400_000L, 7, t0 + 3600_000L);
        assertTrue(shown[0] == 10_000_000L);
        assertTrue(shown[1] == 500_000L);
        // A private session's traffic is excluded, including
        // while it is still open.
        NewsStore.notePrivateTrafficStart(trafficCtx,
                1_590_000_000L, 28_400_000L, 7, t0 + 3600_000L);
        shown = NewsStore.trafficDisplay(trafficCtx,
                1_900_000_000L, 28_600_000L, 7,
                t0 + 2 * 3600_000L);
        assertTrue(shown[0] == 10_000_000L);
        assertTrue(shown[1] == 500_000L);
        NewsStore.notePrivateTrafficEnd(trafficCtx,
                1_900_000_000L, 28_600_000L);
        shown = NewsStore.trafficDisplay(trafficCtx,
                1_905_000_000L, 28_700_000L, 7,
                t0 + 3 * 3600_000L);
        assertTrue(shown[0] == 15_000_000L);
        assertTrue(shown[1] == 600_000L);
        // Reset rebaselines and clears the exclusion.
        NewsStore.resetTraffic(trafficCtx);
        // (resetTraffic reads live counters, so re-baseline
        // deterministically for the assertions below)
        trafficCtx.getSharedPreferences("traffic-accounting",
                android.content.Context.MODE_PRIVATE)
                .edit().clear().commit();
        shown = NewsStore.trafficDisplay(trafficCtx,
                1_905_000_000L, 28_700_000L, 7,
                t0 + 4 * 3600_000L);
        assertTrue(shown[0] == 0 && shown[1] == 0);
        // Reboot: counters restart near zero and BOOT_COUNT
        // moves; the baseline is rebased instead of going
        // negative or huge.
        shown = NewsStore.trafficDisplay(trafficCtx,
                2_000_000L, 100_000L, 8, t0 + 5 * 3600_000L);
        assertTrue(shown[0] == 0 && shown[1] == 0);
        shown = NewsStore.trafficDisplay(trafficCtx,
                3_000_000L, 150_000L, 8, t0 + 6 * 3600_000L);
        assertTrue(shown[0] == 1_000_000L);
        assertTrue(shown[1] == 50_000L);
        // Pure math floor.
        long[] floored = NewsStore.trafficDisplayValues(
                100, 100, 1000, 1000, 500, 500);
        assertTrue(floored[0] == 0 && floored[1] == 0);
        assertTrue(NewsStore.trafficNeedsRebase(
                0, 7, 7, 0, 0, 0, 0));
        assertTrue(NewsStore.trafficNeedsRebase(
                t0, 8, 7, 0, 0, 0, 0));
        assertFalse(NewsStore.trafficNeedsRebase(
                t0, 7, 7, 2000, 2000, 1000, 1000));
        // Second run is a no-op (generation recorded).
        NewsStore.ensureAssetCacheGeneration(assetGenCtx);
        assertTrue(assetGenCtx.getSharedPreferences("asset-cache",
                android.content.Context.MODE_PRIVATE)
                .getInt("generation", 0) >= 2);
    }

    @Test
    public void listRetention()
            throws Exception {
        // ListView retention: showList() re-attaches the
        // same ListView (scrap pool survives tab switches)
        // instead of building a fresh one each time.
        MainActivity activity = Robolectric
                .buildActivity(MainActivity.class).create().get();
        shadowOf(Looper.getMainLooper()).idle();
        java.lang.reflect.Field listField =
                MainActivity.class.getDeclaredField("listView");
        listField.setAccessible(true);
        Object first = listField.get(activity);
        assertNotNull(first);
        java.lang.reflect.Method showList =
                MainActivity.class.getDeclaredMethod("showList");
        showList.setAccessible(true);
        showList.invoke(activity);
        shadowOf(Looper.getMainLooper()).idle();
        assertTrue("same ListView retained",
                first == listField.get(activity));
        assertNotNull(((android.widget.ListView) first)
                .getParent());
    }

    @Test
    public void kakuyomuParsers() {
        String list = "<a href=\"/works/111\">勇者は、滅亡を願ふ。</a>"
                + "<a href=\"/users/haizuki17\">@haizuki17</a>"
                + "<span>★3,046</span><span>現代ファンタジー</span>"
                + "<span>連載中 30話</span>"
                + "<a href=\"/works/222\">別の作品タイトル</a>"
                + "<span>★10</span>";
        java.util.List<KakuyomuViewer.Work> works =
                KakuyomuViewer.parseWorks(list);
        assertEquals(2, works.size());
        assertEquals("勇者は、滅亡を願ふ。", works.get(0).title);
        assertEquals("3,046", works.get(0).stars);
        assertEquals("現代ファンタジー", works.get(0).genre);
        assertEquals("@haizuki17", works.get(0).author);

        String workHtml = "<meta property=\"og:title\""
                + " content=\"勇者は、滅亡を願ふ。 - カクヨム\">"
                + "<p>作者 <a href=\"/users/haizuki17\">"
                + "@haizuki17</a></p><span>★3,046</span>"
                + "<span>現代ファンタジー 連載中 30話</span>"
                + "<p>30話 2026/12/06 公開 2026/12/19 更新</p>"
                + "<div class=\"introduction\">あらすじ "
                + "もう誰も救さない。すべての人間に死を。"
                + "魔物が出現し、世界が一変してから6年。</div>"
                + "<a href=\"/works/111/episodes/1001\">"
                + "第1話 人類の救世主</a><span>2026/12/06</span>"
                + "<a href=\"/works/111/episodes/1002\">"
                + "第2話 裏切り</a>"
                + "<span>フォローする</span>";
        KakuyomuViewer.Work work =
                KakuyomuViewer.parseWork(workHtml, "111");
        assertEquals("勇者は、滅亡を願ふ。", work.title);
        assertEquals(2, work.episodes.size());
        assertEquals("第1話 人類の救世主",
                work.episodes.get(0).title);
        assertTrue(work.intro.contains("もう誰も救さない"));
        assertFalse(work.following);
        // 目次 header dates come from the work page meta.
        assertEquals("2026年12月6日", work.startedDate);
        assertEquals("2026年12月19日", work.updatedDate);
        assertEquals("38話　連載開始 2026年12月8日"
                        + "　更新 2026年12月19日",
                KakuyomuViewer.tocMetaLabel(38,
                        "2026/12/08", "2026年12月19日"));
        assertEquals("38話",
                KakuyomuViewer.tocMetaLabel(38, "", ""));

        String episodeHtml = "<h1>第27話 日本滅亡</h1>"
                + "<p id=\"p1\">Side 雨宮直人</p>"
                + "<p id=\"p2\">『雨宮さん、連絡が取れません』</p>"
                + "<span>689 件の応援</span>"
                + "<span>25 件のコメント</span>"
                + "<a href=\"/works/111/episodes/1026\">"
                + "前のエピソード</a>"
                + "<a href=\"/works/111/episodes/1028\">"
                + "次のエピソード 第28話 日本滅亡</a>";
        KakuyomuViewer.EpisodePage episode =
                KakuyomuViewer.parseEpisode(episodeHtml, "111", "1027");
        assertEquals("第27話 日本滅亡", episode.title);
        assertTrue(episode.body.contains("Side 雨宮直人"));
        assertEquals("689", episode.supportCount);
        assertEquals("25", episode.commentCount);
        assertEquals("1026", episode.prevId);
        assertEquals("1028", episode.nextId);
        // Real episode pages: h1 is the WORK title, the
        // episode title is widget-episodeTitle. The top
        // bar must show the episode title, never the work.
        KakuyomuViewer.EpisodePage realEpisode =
                KakuyomuViewer.parseEpisode(
                        "<h1 id=\"workTitle\">勇者は、滅亡を願ふ。</h1>"
                        + "<h2 class=\"widget-episodeTitle\">"
                        + "第27話 日本滅亡</h2>"
                        + "<p id=\"p1\">本文</p>",
                        "111", "1027");
        assertEquals("第27話 日本滅亡", realEpisode.title);
        // Full 目次 from __NEXT_DATA__: rendered anchors
        // only carry the open 30話 tab, the Apollo cache
        // carries every chapter/episode + official total.
        StringBuilder tocJson = new StringBuilder();
        tocJson.append("<meta property=\"og:title\"")
                .append(" content=\"長編 - カクヨム\">")
                .append("<span>連載中 75話</span>")
                .append("<a class=\"widget-toc-episode\"")
                .append(" href=\"/works/333/episodes/1\">")
                .append("第1話</a>")
                .append("<script id=\"__NEXT_DATA__\">")
                .append("{\"props\":{\"pageProps\":{")
                .append("\"__APOLLO_STATE__\":{")
                .append("\"Work:333\":{\"id\":\"333\",")
                .append("\"totalEpisodeCount\":75,")
                .append("\"tableOfContents\":[")
                .append("{\"__ref\":\"TableOfContentsChapter:c1\"},")
                .append("{\"__ref\":\"TableOfContentsChapter:c2\"}]},");
        for (int c = 1; c <= 2; c++) {
            tocJson.append("\"TableOfContentsChapter:c")
                    .append(c).append("\":{\"episodeUnions\":[");
            int from = c == 1 ? 1 : 31;
            int to = c == 1 ? 30 : 75;
            for (int i = from; i <= to; i++) {
                if (i > from) tocJson.append(",");
                tocJson.append("{\"__ref\":\"Episode:")
                        .append(i).append("\"}");
            }
            tocJson.append("]},");
        }
        for (int i = 1; i <= 75; i++) {
            tocJson.append("\"Episode:").append(i)
                    .append("\":{\"__typename\":\"Episode\",")
                    .append("\"id\":\"").append(i).append("\",")
                    .append("\"title\":\"第").append(i)
                    .append("話\",\"publishedAt\":")
                    .append("\"2026-12-01T00:00:00+09:00\"}");
            if (i < 75) tocJson.append(",");
        }
        tocJson.append("}}}}}</script>");
        KakuyomuViewer.Work longWork =
                KakuyomuViewer.parseWork(
                        tocJson.toString(), "333");
        assertEquals(75, longWork.episodes.size());
        assertEquals("第75話",
                longWork.episodes.get(74).title);
        assertEquals(75,
                KakuyomuViewer.displayEpisodeCount(longWork));
        assertTrue(longWork.meta.contains("75話"));
        assertTrue(episode.nextTitle.contains("第28話"));
        // Real work page shape (2026-12-28): meta is
        // "連載中 全1,689話" and the Apollo total field is
        // publicEpisodeCount. Both must be read, and a
        // short 目次 must trigger the GraphQL fallback.
        KakuyomuViewer.Work realWork =
                KakuyomuViewer.parseWork(
                        "<meta property=\"og:title\""
                        + " content=\"長編 - カクヨム\">"
                        + "<span>連載中 全1,689話</span>"
                        + "<a class=\"widget-toc-episode\""
                        + " href=\"/works/444/episodes/1\">"
                        + "第1話</a>"
                        + "<script id=\"__NEXT_DATA__\">"
                        + "{\"props\":{\"pageProps\":{"
                        + "\"__APOLLO_STATE__\":{"
                        + "\"Work:444\":{\"id\":\"444\","
                        + "\"publicEpisodeCount\":1689,"
                        + "\"tableOfContents\":[{\"__ref\":"
                        + "\"TableOfContentsChapter:c1\"}]},"
                        + "\"TableOfContentsChapter:c1\":{"
                        + "\"episodeUnions\":[{\"__ref\":"
                        + "\"Episode:1\"}]},"
                        + "\"Episode:1\":{\"__typename\":"
                        + "\"Episode\",\"id\":\"1\","
                        + "\"title\":\"第1話\","
                        + "\"publishedAt\":"
                        + "\"2026-12-01T00:00:00+09:00\"}"
                        + "}}}}}</script>", "444");
        assertEquals(1689, realWork.totalEpisodes);
        assertEquals(1689,
                KakuyomuViewer.displayEpisodeCount(realWork));
        assertTrue(realWork.meta.contains("1689話"));
        assertTrue(KakuyomuViewer.needsFullToc(realWork));
        StringBuilder gql = new StringBuilder(
                "{\"data\":{\"work\":{"
                + "\"publicEpisodeCount\":3,"
                + "\"tableOfContents\":[{\"episodeUnions\":["
                + "{\"__typename\":\"Chapter\","
                + "\"id\":\"c\",\"title\":\"章\"},");
        for (int i = 1; i <= 3; i++) {
            if (i > 1) gql.append(",");
            gql.append("{\"__typename\":\"Episode\",")
                    .append("\"id\":\"").append(i)
                    .append("\",\"title\":\"第")
                    .append(i).append("話\",")
                    .append("\"publishedAt\":")
                    .append("\"2026-12-01T00:00:00+09:00\"}");
        }
        gql.append("]}]}}}");
        KakuyomuViewer.Work gqlWork =
                new KakuyomuViewer.Work();
        java.util.List<KakuyomuViewer.Episode> gqlEps =
                KakuyomuViewer.parseGraphqlToc(
                        gql.toString(), gqlWork);
        assertEquals(3, gqlEps.size());
        assertEquals("第3話", gqlEps.get(2).title);
        assertEquals(3, gqlWork.totalEpisodes);

        // 直近更新 ordering key: update dates parse to epoch.
        assertTrue(KakuyomuViewer.parseDateEpoch(
                "2026年12月19日 12:00更新")
                > KakuyomuViewer.parseDateEpoch("2026/12/06"));
        assertEquals(0, KakuyomuViewer.parseDateEpoch(""));

        // Account antenna / 閲覧履歴 items: unread count and the
        // 続きから読む episode come from the account page.
        String antenna = "<li class=\"widget-antennaList-item\">"
                + "<a href=\"/works/111\">勇者は、滅亡を願ふ。</a>"
                + "<p class=\"widget-antennaList-author\">"
                + "@haizuki17</p>"
                + "<li class=\"widget-antennaList-unreadEpisodeCount\">"
                + "未読 3話</li>"
                + "<span>2026年12月19日 10:00更新</span>"
                + "<a class=\"widget-antennaList-continueReading\""
                + " href=\"/works/111/episodes/1027\">読む</a></li>"
                + "<li class=\"widget-antennaList-item\">"
                + "<a href=\"/works/222\">別の作品タイトル</a>"
                + "<a href=\"/works/222/episodes/2001\">"
                + "第5話 つづき</a></li>";
        java.util.List<KakuyomuViewer.Work> account =
                KakuyomuViewer.parseAntennaWorks(antenna);
        assertEquals(2, account.size());
        assertEquals("111", account.get(0).id);
        assertEquals("@haizuki17", account.get(0).author);
        assertEquals("未読3話", account.get(0).unread);
        assertEquals("1027", account.get(0).continueEpisodeId);
        assertTrue(account.get(0).updatedAt > 0);
        assertEquals("2001", account.get(1).continueEpisodeId);
        assertEquals("第5話 つづき",
                account.get(1).continueEpisodeTitle);

        // Compact official-app rows: the account anchor wraps
        // the whole card, so title/author/activity/unread/
        // status must split into separate fields, not repeat
        // as one huge title.
        String cardBlob = "<li class=\"widget-antennaList-item\">"
                + "<a href=\"/works/333\">時給1200円の魔物通訳士<br>"
                + "心瑛タケハル<br><br>46分前閲覧<br><br>"
                + "未読55話<br><br>連載中56話</a>"
                + "<p class=\"widget-antennaList-author\">"
                + "心瑛タケハル</p>"
                + "<a href=\"/works/333/episodes/3001\">読む</a>"
                + "</li>";
        java.util.List<KakuyomuViewer.Work> blob =
                KakuyomuViewer.parseAntennaWorks(cardBlob);
        assertEquals(1, blob.size());
        assertEquals("時給1200円の魔物通訳士", blob.get(0).title);
        assertEquals("心瑛タケハル", blob.get(0).author);
        assertEquals("46分前閲覧", blob.get(0).activity);
        assertEquals("未読55話", blob.get(0).unread);
        assertEquals("連載中 56話", blob.get(0).status);
        assertEquals("3001", blob.get(0).continueEpisodeId);

        // Ranking / search card: catchphrase anchor first, then
        // the title anchor; meta carries stars, genre, status,
        // character count and update date for one meta line.
        String ranking = "<a href=\"/works/444\">"
                + "もう誰も救さない。すべての人間に死を。</a>"
                + "<h3><a href=\"/works/444\">"
                + "勇者は、人類の滅亡を願ふ。 ／@haizuki17</a></h3>"
                + "<a href=\"/users/haizuki17\">@haizuki17</a>"
                + "<span>★3,163</span><span>現代ファンタジー</span>"
                + "<span>連載中 30話</span>"
                + "<span>223,841文字</span>"
                + "<span>2026年12月19日更新</span>"
                + "<a href=\"/works/555\">次の作品タイトル</a>";
        java.util.List<KakuyomuViewer.Work> ranked =
                KakuyomuViewer.parseWorks(ranking);
        assertEquals(2, ranked.size());
        assertEquals("勇者は、人類の滅亡を願ふ。",
                ranked.get(0).title);
        assertEquals("もう誰も救さない。すべての人間に死を。",
                ranked.get(0).catchphrase);
        assertEquals("@haizuki17", ranked.get(0).author);
        assertEquals("連載中 30話", ranked.get(0).status);
        assertEquals("223,841文字", ranked.get(0).charCount);
        assertEquals("2026年12月19日更新",
                ranked.get(0).updatedLabel);

        // Real ranking card markup: catchphrase heading
        // (widget-catchphrase-title, which itself contains
        // "title"), a review link to another work, the title
        // heading, and a long introduction anchor. The title
        // must stay the work title, the review work must not
        // become an entry, and the introduction must never
        // demote the title to catchphrase.
        String intro = "あらすじの長い文章。".repeat(40);
        String realCard = "<div class=\"widget-work\">"
                + "<p class=\"widget-work-rank\">1</p>"
                + "<h4 class=\"widget-catchphrase-title\">"
                + "<a href=\"/works/444\">"
                + "もう誰も救さない。すべての人間に死を。</a></h4>"
                + "<a class=\"widget-workCard-authorLabel\""
                + " href=\"/users/haizuki17\">@haizuki17</a>"
                + "<a href=\"/works/444/reviews/999\">"
                + "おすすめレビューのタイトル</a>"
                + "<a href=\"/users/reviewer\">@reviewer</a>"
                + "<h3 class=\"widget-workCard-title\">"
                + "<a class=\"widget-workCard-titleLabel\""
                + " href=\"/works/444\">"
                + "勇者は、人類の滅亡を願ふ。</a>"
                + "<span>最新</span> ／"
                + "<a class=\"widget-workCard-authorLabel\""
                + " href=\"/users/haizuki17\">@haizuki17</a></h3>"
                + "<p class=\"widget-workCard-introduction\">"
                + "<a href=\"/works/444\">" + intro + "</a></p>"
                + "<span>★3,163</span>"
                + "<span>現代ファンタジー</span></div>"
                // No catchphrase: title + introduction only.
                + "<div class=\"widget-work\">"
                + "<h3 class=\"widget-workCard-title\">"
                + "<a class=\"widget-workCard-titleLabel\""
                + " href=\"/works/555\">"
                + "キャッチなし作品タイトル</a></h3>"
                + "<p class=\"widget-workCard-introduction\">"
                + "<a href=\"/works/555\">" + intro + "</a></p>"
                + "</div>"
                // Search-style order: title first, catchphrase
                // after, introduction last.
                + "<div class=\"widget-work\">"
                + "<h3 class=\"widget-workCard-title\">"
                + "<a class=\"widget-workCard-titleLabel\""
                + " href=\"/works/666\">検索作品タイトル</a></h3>"
                + "<h4 class=\"widget-catchphrase-title\">"
                + "<a href=\"/works/666\">検索キャッチコピー</a>"
                + "</h4>"
                + "<p class=\"widget-workCard-introduction\">"
                + "<a href=\"/works/666\">" + intro + "</a></p>"
                + "</div>";
        java.util.List<KakuyomuViewer.Work> real =
                KakuyomuViewer.parseWorks(realCard);
        assertEquals(3, real.size());
        assertEquals("444", real.get(0).id);
        assertEquals("勇者は、人類の滅亡を願ふ。",
                real.get(0).title);
        assertEquals("もう誰も救さない。すべての人間に死を。",
                real.get(0).catchphrase);
        assertEquals("@haizuki17", real.get(0).author);
        assertEquals("キャッチなし作品タイトル",
                real.get(1).title);
        assertEquals("", real.get(1).catchphrase);
        assertEquals("検索作品タイトル", real.get(2).title);
        assertEquals("検索キャッチコピー",
                real.get(2).catchphrase);
        // Re-parsing the same page is deterministic.
        java.util.List<KakuyomuViewer.Work> realAgain =
                KakuyomuViewer.parseWorks(realCard);
        for (int i = 0; i < real.size(); i++) {
            assertEquals(real.get(i).title,
                    realAgain.get(i).title);
            assertEquals(real.get(i).catchphrase,
                    realAgain.get(i).catchphrase);
        }

        // Cache vs fresh fetch: a swapped title/catchphrase
        // pair is restored to the cached assignment.
        KakuyomuViewer.Work cachedWork =
                new KakuyomuViewer.Work();
        cachedWork.id = "444";
        cachedWork.title = "勇者は、人類の滅亡を願ふ。";
        cachedWork.catchphrase =
                "もう誰も救さない。すべての人間に死を。";
        KakuyomuViewer.Work freshWork =
                new KakuyomuViewer.Work();
        freshWork.id = "444";
        freshWork.title = cachedWork.catchphrase;
        freshWork.catchphrase = cachedWork.title;
        KakuyomuViewer.reconcileTitles(
                java.util.List.of(cachedWork),
                java.util.List.of(freshWork));
        assertEquals(cachedWork.title, freshWork.title);
        assertEquals(cachedWork.catchphrase,
                freshWork.catchphrase);

        // ランキング AI-tag exclusion: official tags and
        // variants count, letter sequences inside other
        // words do not, and only tags are judged.
        assertTrue(KakuyomuViewer.isAiTag("AI本文利用"));
        assertTrue(KakuyomuViewer.isAiTag("AI本文一部利用"));
        assertTrue(KakuyomuViewer.isAiTag("AI補助利用"));
        assertTrue(KakuyomuViewer.isAiTag("ＡＩ生成"));
        assertTrue(KakuyomuViewer.isAiTag("生成AI"));
        assertTrue(KakuyomuViewer.isAiTag("AI執筆"));
        assertTrue(KakuyomuViewer.isAiTag("ChatGPT"));
        assertTrue(KakuyomuViewer.isAiTag("#AI"));
        assertTrue(!KakuyomuViewer.isAiTag("SAI"));
        assertTrue(!KakuyomuViewer.isAiTag("Aiko"));
        assertTrue(!KakuyomuViewer.isAiTag("異世界転生"));
        assertTrue(!KakuyomuViewer.isAiTag(""));
        // Card tag lists are extracted per work; a card
        // without a tag list stays unknown for the
        // work-page supplement / verdict cache.
        String taggedRanking = "<div class=\"widget-work\">"
                + "<h3 class=\"widget-workCard-title\">"
                + "<a class=\"widget-workCard-titleLabel\""
                + " href=\"/works/777\">AI作品タイトル</a></h3>"
                + "<ul class=\"widget-workCard-tags\">"
                + "<li><a href=\"/tags/AI%E6%9C%AC%E6%96%87"
                + "%E5%88%A9%E7%94%A8\">AI本文利用</a></li>"
                + "<li><a href=\"/tags/%E7%95%B0%E4%B8%96%E7%95%8C\">"
                + "異世界</a></li></ul></div>"
                + "<div class=\"widget-work\">"
                + "<h3 class=\"widget-workCard-title\">"
                + "<a class=\"widget-workCard-titleLabel\""
                + " href=\"/works/888\">通常作品タイトル</a></h3>"
                + "<ul class=\"widget-workCard-tags\">"
                + "<li><a href=\"/tags/%E9%AD%94%E6%B3%95\">"
                + "魔法</a></li></ul></div>"
                + "<div class=\"widget-work\">"
                + "<h3 class=\"widget-workCard-title\">"
                + "<a class=\"widget-workCard-titleLabel\""
                + " href=\"/works/999\">タグなし作品</a></h3>"
                + "</div>";
        java.util.List<KakuyomuViewer.Work> tagged =
                KakuyomuViewer.parseWorks(taggedRanking);
        assertEquals(3, tagged.size());
        assertTrue(tagged.get(0).tagsKnown);
        assertTrue(KakuyomuViewer.hasAiTag(
                tagged.get(0).tags));
        assertTrue(tagged.get(1).tagsKnown);
        assertTrue(!KakuyomuViewer.hasAiTag(
                tagged.get(1).tags));
        assertTrue(!tagged.get(2).tagsKnown);
        // Verdict cache: fresh verdicts judge tagless
        // works, expired ones are unknown again.
        java.util.Map<String, long[]> verdicts =
                new java.util.LinkedHashMap<>();
        long verdictNow = 1_800_000_000_000L;
        verdicts.put("999", new long[]{1, verdictNow});
        assertTrue(KakuyomuViewer.isAiTagged(
                tagged.get(2), verdicts, verdictNow));
        assertTrue(!KakuyomuViewer.isAiTagged(
                tagged.get(2), verdicts,
                verdictNow
                        + KakuyomuViewer.AI_TAG_VERDICT_TTL_MS
                        + 1));
        // Work-page tags stop before 関連小説 so a related
        // work's AI tag never judges this work.
        assertTrue(KakuyomuViewer.extractWorkPageTags(
                "<a href=\"/tags/%E9%AD%94%E6%B3%95\">魔法</a>"
                        + "<h2>関連小説</h2>"
                        + "<a href=\"/tags/AI%E6%9C%AC%E6%96%87"
                        + "%E5%88%A9%E7%94%A8\">AI本文利用</a>")
                .equals(java.util.List.of("魔法")));
        // Tags survive the persisted list cache round trip.
        KakuyomuViewer.Work restoredTagged =
                KakuyomuViewer.workFromJson(
                        KakuyomuViewer.workToJson(tagged.get(0)));
        assertTrue(restoredTagged.tagsKnown);
        assertTrue(KakuyomuViewer.hasAiTag(restoredTagged.tags));

        // Logged-in work page: 続きから読む link is the account
        // position.
        String workContinue = workHtml
                + "<a href=\"/works/111/episodes/1002\">"
                + "続きから読む</a>";
        assertEquals("1002", KakuyomuViewer
                .parseWork(workContinue, "111").continueEpisodeId);

        // 新規で読む / 続きから読む distinction: unread
        // covering every episode is new even with a continue
        // link (it points at episode 1); unread below the
        // total means started. Without counts, a continue
        // position or 閲覧履歴 membership decides.
        assertTrue(!KakuyomuViewer.isStartedReading(
                "未読56話", "連載中 56話", true, false));
        assertTrue(KakuyomuViewer.isStartedReading(
                "未読55話", "連載中 56話", true, true));
        assertTrue(KakuyomuViewer.isStartedReading(
                "未読0話", "完結 56話", true, true));
        assertTrue(KakuyomuViewer.isStartedReading(
                "", "", true, false));
        assertTrue(!KakuyomuViewer.isStartedReading(
                "", "", false, false));
        assertTrue(KakuyomuViewer.isStartedReading(
                "", "", false, true));
        assertEquals("新規で読む",
                KakuyomuViewer.listReadLabel(false));
        assertEquals("続きから読む",
                KakuyomuViewer.listReadLabel(true));
        assertEquals("最初から読む",
                KakuyomuViewer.workReadLabel(false));
        assertEquals("続きから読む",
                KakuyomuViewer.workReadLabel(true));
        // Work page shows both buttons only for a started
        // work with a known first episode; a new work gets
        // 最初から読む alone.
        assertTrue(KakuyomuViewer.showFirstReadButton(
                true, true));
        assertTrue(!KakuyomuViewer.showFirstReadButton(
                false, true));
        assertTrue(!KakuyomuViewer.showFirstReadButton(
                true, false));

        // 目次 greying: the しおり episode (last read, where
        // 続きから読む lands) and everything before it are
        // grey, the しおり row carries the blue ●, and a
        // first-episode しおり still greys that episode.
        java.util.List<KakuyomuViewer.Episode> toc =
                KakuyomuViewer.parseWork(workHtml, "111").episodes;
        assertTrue(toc.size() >= 2);
        String firstId = toc.get(0).id;
        String secondId = toc.get(1).id;
        assertEquals(0, KakuyomuViewer.continueIndex(
                toc, firstId, ""));
        assertEquals(0, KakuyomuViewer.lastReadIndex(0));
        assertEquals(1, KakuyomuViewer.continueIndex(
                toc, firstId, secondId));
        assertEquals(1, KakuyomuViewer.lastReadIndex(1));
        assertEquals(-1, KakuyomuViewer.continueIndex(
                toc, "", "999999"));
        assertEquals(-1, KakuyomuViewer.lastReadIndex(-1));
        // Continue target: device mid-page position wins
        // over the account next-unread link; TOC title is
        // the opened episode title.
        assertEquals("1001", KakuyomuViewer.continueTargetId(
                "1001", "1002"));
        assertEquals("1002", KakuyomuViewer.continueTargetId(
                "", "1002"));
        assertEquals("", KakuyomuViewer.continueTargetId(
                "", ""));
        assertEquals(toc.get(1).title,
                KakuyomuViewer.tocTitleFor(
                        KakuyomuViewer.parseWork(workHtml, "111"),
                        secondId));
        assertEquals("", KakuyomuViewer.tocTitleFor(
                null, secondId));
        // しおり derived from the unread count when no
        // continue id matches the 目次: unread episodes sit
        // after the しおり, so 未読37話 of 38 puts it on the
        // first episode and 未読0話 on the last. A fully
        // unread or unknown count derives nothing.
        assertEquals(0, KakuyomuViewer.unreadBookmarkIndex(
                "未読37話", "連載中 38話", 38));
        assertEquals(10, KakuyomuViewer.unreadBookmarkIndex(
                "未読27話", "連載中 38話", 38));
        assertEquals(37, KakuyomuViewer.unreadBookmarkIndex(
                "未読0話", "完結 38話", 38));
        assertEquals(-1, KakuyomuViewer.unreadBookmarkIndex(
                "未読38話", "連載中 38話", 38));
        assertEquals(-1, KakuyomuViewer.unreadBookmarkIndex(
                "", "", 38));
        assertEquals(5, KakuyomuViewer.unreadBookmarkIndex(
                "未読2話", "", 8));

        // 目次 order: the 続きから読む card above the 目次
        // links the continue episode (title + relative
        // time) before 第1話. It must not pull that episode
        // to the top of the 目次 nor hide 続きから読む by
        // making it look like the first episode. Row labels
        // carry the 公開日, split off for right-aligned
        // small display.
        String tocClass =
                " class=\"widget-toc-episode-episodeTitle\"";
        String workCard = "<meta property=\"og:title\""
                + " content=\"勇者は、滅亡を願ふ。 - カクヨム\">"
                + "<a href=\"/works/111/episodes/1027\">"
                + "第27話 日本滅亡IV 11時間前</a>"
                + "<a href=\"/works/111/episodes/1027\">"
                + "続きから読む</a>"
                + "<a" + tocClass
                + " href=\"/works/111/episodes/1001\">"
                + "第1話 人類の救世主 2026年12月6日 公開</a>"
                + "<a" + tocClass
                + " href=\"/works/111/episodes/1002\">"
                + "第2話 裏切り 2026年12月6日 公開</a>"
                + "<a" + tocClass
                + " href=\"/works/111/episodes/1027\">"
                + "第27話 日本滅亡IV 2026年12月19日 公開</a>";
        KakuyomuViewer.Work cardWork =
                KakuyomuViewer.parseWork(workCard, "111");
        assertEquals(3, cardWork.episodes.size());
        assertEquals("1001", cardWork.episodes.get(0).id);
        assertEquals("第1話 人類の救世主",
                cardWork.episodes.get(0).title);
        assertEquals("2026年12月6日",
                cardWork.episodes.get(0).date);
        assertEquals("1002", cardWork.episodes.get(1).id);
        assertEquals("1027", cardWork.episodes.get(2).id);
        assertEquals("第27話 日本滅亡IV",
                cardWork.episodes.get(2).title);
        assertEquals("2026年12月19日",
                cardWork.episodes.get(2).date);
        // Without meta dates, 連載開始 / 更新 fall back to
        // the earliest / latest episode dates.
        assertEquals("2026年12月6日", cardWork.startedDate);
        assertEquals("2026年12月19日", cardWork.updatedDate);
        assertEquals("1027", cardWork.continueEpisodeId);
        int cardIdx = KakuyomuViewer.continueIndex(
                cardWork.episodes,
                cardWork.continueEpisodeId, "");
        assertEquals(2, cardIdx);
        assertTrue(KakuyomuViewer.workStarted(cardIdx,
                cardWork.continueEpisodeId, "", "", ""));
        // Same page without recognisable 目次 classes: the
        // dated formal row still wins its published place.
        KakuyomuViewer.Work plainWork = KakuyomuViewer
                .parseWork(workCard.replace(tocClass, ""),
                        "111");
        assertEquals(3, plainWork.episodes.size());
        assertEquals("1001", plainWork.episodes.get(0).id);
        assertEquals("1027", plainWork.episodes.get(2).id);
        assertEquals("2026年12月19日",
                plainWork.episodes.get(2).date);
        // 目次 anchor / date splitting / started judgement.
        assertTrue(KakuyomuViewer.isTocEpisodeAnchor(
                " class=\"WorkTocSection_link__ocg9K\""
                        + " href=\"/works/111/episodes/1001\""));
        assertFalse(KakuyomuViewer.isTocEpisodeAnchor(
                " href=\"/works/111/episodes/1027\""));
        assertEquals("第1話 人類の救世主",
                KakuyomuViewer.splitEpisodeDate(
                        "第1話 人類の救世主 2026年12月6日 公開")[0]);
        assertEquals("2026年12月6日",
                KakuyomuViewer.splitEpisodeDate(
                        "第1話 人類の救世主 2026年12月6日 公開")[1]);
        assertEquals("",
                KakuyomuViewer.splitEpisodeDate("第1話")[1]);
        assertFalse(KakuyomuViewer.workStarted(
                0, "1001", "", "未読30話", "連載中 30話"));
        assertTrue(KakuyomuViewer.workStarted(
                -1, "", "1027", "", ""));
        assertTrue(KakuyomuViewer.workStarted(
                0, "", "", "未読3話", "連載中 30話"));
        assertFalse(KakuyomuViewer.workStarted(
                -1, "", "", "", ""));

        // Horizontal swipe switches 検索/ランキング/直近更新/
        // 閲覧履歴, clamped at both ends.
        assertEquals("ランキング",
                KakuyomuViewer.tabAfterSwipe("検索", 1));
        assertEquals("直近更新",
                KakuyomuViewer.tabAfterSwipe("ランキング", 1));
        assertEquals("閲覧履歴",
                KakuyomuViewer.tabAfterSwipe("直近更新", 1));
        assertEquals("ランキング",
                KakuyomuViewer.tabAfterSwipe("直近更新", -1));
        assertEquals("検索",
                KakuyomuViewer.tabAfterSwipe("ランキング", -1));
        assertEquals(null,
                KakuyomuViewer.tabAfterSwipe("検索", -1));
        assertEquals(null,
                KakuyomuViewer.tabAfterSwipe("閲覧履歴", 1));

        // Gesture direction lock (dpPx = 1): vertical scroll
        // starts win early, taps and short drifts stay
        // undecided, only a long clearly-sideways drag locks
        // horizontal. Regression: the list ScrollView used to
        // swallow vertical drags, and a small sideways drift
        // switched tabs by mistake.
        assertEquals(KakuyomuViewer.GESTURE_VERTICAL,
                KakuyomuViewer.gestureDecision(4, 40, 1f));
        assertEquals(KakuyomuViewer.GESTURE_VERTICAL,
                KakuyomuViewer.gestureDecision(30, 30, 1f));
        assertEquals(KakuyomuViewer.GESTURE_VERTICAL,
                KakuyomuViewer.gestureDecision(-50, 35, 1f));
        assertEquals(KakuyomuViewer.GESTURE_UNDECIDED,
                KakuyomuViewer.gestureDecision(10, 6, 1f));
        assertEquals(KakuyomuViewer.GESTURE_UNDECIDED,
                KakuyomuViewer.gestureDecision(24, 2, 1f));
        assertEquals(KakuyomuViewer.GESTURE_HORIZONTAL,
                KakuyomuViewer.gestureDecision(-60, 10, 1f));
        assertEquals(KakuyomuViewer.GESTURE_HORIZONTAL,
                KakuyomuViewer.gestureDecision(45, 15, 1f));
        assertTrue(KakuyomuViewer.SWIPE_SWITCH_DP
                > MainActivity.SWIPE_SWITCH_THRESHOLD_DP);

        // List loading always terminates: per-stage timeouts
        // are capped by the overall deadline, and the UI
        // watchdog fires after it. Regression: 直近更新 /
        // 閲覧履歴 stayed on 読み込み中… (queued stale loads on
        // the single-thread executor plus unbounded enrichment
        // fetches), and short loading/error lists did not take
        // the tab swipe because touches landed on empty area.
        assertEquals(8000, KakuyomuViewer.cappedTimeoutMs(
                100_000, 0, 8000));
        assertEquals(3000, KakuyomuViewer.cappedTimeoutMs(
                100_000, 97_000, 8000));
        assertEquals(0, KakuyomuViewer.cappedTimeoutMs(
                100_000, 100_000, 8000));
        assertEquals(0, KakuyomuViewer.cappedTimeoutMs(
                100_000, 101_000, 8000));
        assertTrue(KakuyomuViewer.LIST_WATCHDOG_MS
                > KakuyomuViewer.LIST_DEADLINE_MS);
        assertTrue(KakuyomuViewer.ENRICH_BUDGET_MS
                < KakuyomuViewer.LIST_DEADLINE_MS);

        // Genre ranking / keyword search URLs.
        assertTrue(KakuyomuViewer.rankingUrl("")
                .endsWith("/rankings/all/weekly"));
        assertTrue(KakuyomuViewer.rankingUrl("fantasy")
                .contains("genre_name=fantasy"));
        assertTrue(KakuyomuViewer.rankingUrl("fantasy")
                .contains("order=weekly_ranking"));
        assertTrue(KakuyomuViewer.searchUrl("勇者")
                .startsWith("https://kakuyomu.jp/search?q="));
        assertEquals(13, KakuyomuViewer.RANKING_GENRES.length);

        // List / work text sizes match the official app and
        // stay below the old oversized values; the Aa size
        // (default 17) must not leak into these screens.
        assertTrue(KakuyomuViewer.WORK_TITLE_SP < 21);
        assertTrue(KakuyomuViewer.WORK_INTRO_SP < 15);
        assertTrue(KakuyomuViewer.EPISODE_TITLE_SP < 16);
        assertTrue(KakuyomuViewer.LIST_CATCH_SP < 16);
        assertTrue(KakuyomuViewer.LIST_TITLE_SP < 15);
        assertTrue(KakuyomuViewer.LIST_META_SP
                < KakuyomuViewer.LIST_TITLE_SP);
        assertTrue(KakuyomuViewer.WORK_TITLE_SP
                > KakuyomuViewer.DEFAULT_TEXT_SIZE_SP);

        // Account cache round-trip: list-row fields survive
        // serialisation so 直近更新 / 閲覧履歴 can render from
        // the persisted cache before refreshing behind it.
        KakuyomuViewer.Work cacheWork = new KakuyomuViewer.Work();
        cacheWork.id = "123";
        cacheWork.title = "作品名";
        cacheWork.author = "作者名";
        cacheWork.unread = "未読3話";
        cacheWork.status = "連載中 10話";
        cacheWork.continueEpisodeId = "456";
        cacheWork.updatedAt = 123456789L;
        KakuyomuViewer.Work restored = KakuyomuViewer.workFromJson(
                KakuyomuViewer.workToJson(cacheWork));
        assertEquals("123", restored.id);
        assertEquals("作品名", restored.title);
        assertEquals("作者名", restored.author);
        assertEquals("未読3話", restored.unread);
        assertEquals("連載中 10話", restored.status);
        assertEquals("456", restored.continueEpisodeId);
        assertEquals(123456789L, restored.updatedAt);
        assertTrue(KakuyomuViewer.isAccountTab("直近更新"));
        assertTrue(KakuyomuViewer.isAccountTab("閲覧履歴"));
        assertTrue(!KakuyomuViewer.isAccountTab("ランキング"));

        // Periodic refresh due terms match the news rotation:
        // fresh cache not due, 2.5h+ old due (3h cycle),
        // failure backs off for an hour, never-fetched due.
        long nowMs = 100L * 60 * 60 * 1000;
        assertTrue(!KakuyomuViewer.accountCacheDue(
                nowMs, nowMs - 60_000, 0));
        assertTrue(KakuyomuViewer.accountCacheDue(
                nowMs,
                nowMs - NewsStore.BACKGROUND_MIN_AGE_MS, 0));
        assertTrue(KakuyomuViewer.accountCacheDue(nowMs, 0, 0));
        assertTrue(!KakuyomuViewer.accountCacheDue(
                nowMs, 0, nowMs - 60_000));
        assertTrue(KakuyomuViewer.accountCacheDue(
                nowMs, 0,
                nowMs - NewsStore.BACKGROUND_FAILURE_BACKOFF_MS));
        // The due age follows the selected 同期リズム: at 1h
        // the cache is due at 50 min, and off is never due.
        long oneHourMinAge = NewsStore.backgroundMinAgeMs(
                NewsStore.syncCycleMs(1));
        assertTrue(!KakuyomuViewer.accountCacheDue(
                nowMs, nowMs - 49L * 60 * 1000, 0,
                oneHourMinAge));
        assertTrue(KakuyomuViewer.accountCacheDue(
                nowMs, nowMs - 50L * 60 * 1000, 0,
                oneHourMinAge));
        assertTrue(!KakuyomuViewer.accountCacheDue(
                nowMs, 0, 0,
                NewsStore.backgroundMinAgeMs(
                        NewsStore.syncCycleMs(0))));

        // Foreground opens skip the refetch while the cache
        // is fresh (直近更新 must not visibly reload on
        // every open); stale / never-fetched / future
        // timestamps fetch behind the cache as before.
        assertTrue(KakuyomuViewer.listCacheFresh(
                nowMs, nowMs - 60_000));
        assertTrue(KakuyomuViewer.listCacheFresh(nowMs,
                nowMs - KakuyomuViewer.FOREGROUND_FRESH_MS + 1));
        assertTrue(!KakuyomuViewer.listCacheFresh(nowMs,
                nowMs - KakuyomuViewer.FOREGROUND_FRESH_MS));
        assertTrue(!KakuyomuViewer.listCacheFresh(nowMs, 0));
        assertTrue(!KakuyomuViewer.listCacheFresh(
                nowMs, nowMs + 60_000));

        // Work/episode page cache TTL: revisits inside
        // 30 min render the cache only (no refetch +
        // full re-render); stale/never-fetched refetch.
        assertTrue(KakuyomuViewer.pageCacheFresh(
                nowMs, nowMs - 60_000));
        assertTrue(KakuyomuViewer.pageCacheFresh(nowMs,
                nowMs - KakuyomuViewer.PAGE_CACHE_TTL_MS + 1));
        assertTrue(!KakuyomuViewer.pageCacheFresh(nowMs,
                nowMs - KakuyomuViewer.PAGE_CACHE_TTL_MS));
        assertTrue(!KakuyomuViewer.pageCacheFresh(nowMs, 0));

        // ランキング (週間集計) / 直近更新 / 閲覧履歴 are
        // daily: 24h foreground freshness, periodic due
        // only at 23.5h even on a shorter sync rhythm, and
        // sync off stays off. 検索 keeps 15 min.
        assertEquals(KakuyomuViewer.DAILY_FRESH_MS,
                KakuyomuViewer.foregroundFreshMs("ランキング"));
        assertEquals(KakuyomuViewer.DAILY_FRESH_MS,
                KakuyomuViewer.foregroundFreshMs("直近更新"));
        assertEquals(KakuyomuViewer.DAILY_FRESH_MS,
                KakuyomuViewer.foregroundFreshMs("閲覧履歴"));
        assertEquals(KakuyomuViewer.FOREGROUND_FRESH_MS,
                KakuyomuViewer.foregroundFreshMs("検索"));
        assertTrue(KakuyomuViewer.listCacheFresh(nowMs,
                nowMs - 23L * 60 * 60 * 1000,
                KakuyomuViewer.DAILY_FRESH_MS));
        assertTrue(!KakuyomuViewer.listCacheFresh(nowMs,
                nowMs - KakuyomuViewer.DAILY_FRESH_MS,
                KakuyomuViewer.DAILY_FRESH_MS));
        assertEquals(KakuyomuViewer.DAILY_MIN_AGE_MS,
                KakuyomuViewer.dailyMinAgeMs(
                        NewsStore.BACKGROUND_MIN_AGE_MS));
        assertEquals(KakuyomuViewer.DAILY_MIN_AGE_MS,
                KakuyomuViewer.dailyMinAgeMs(oneHourMinAge));
        assertEquals(Long.MAX_VALUE,
                KakuyomuViewer.dailyMinAgeMs(Long.MAX_VALUE));
        assertTrue(!KakuyomuViewer.accountCacheDue(
                nowMs, nowMs - 3L * 60 * 60 * 1000, 0,
                KakuyomuViewer.dailyMinAgeMs(
                        NewsStore.BACKGROUND_MIN_AGE_MS)));
        assertTrue(KakuyomuViewer.accountCacheDue(
                nowMs,
                nowMs - KakuyomuViewer.DAILY_MIN_AGE_MS, 0,
                KakuyomuViewer.dailyMinAgeMs(
                        NewsStore.BACKGROUND_MIN_AGE_MS)));

        // Mail poll skips while IDLE proved alive within
        // 20 min (9-min rounds); dead/absent IDLE polls.
        assertEquals(9L * 60 * 1000,
                GmailImap.IDLE_ROUND_MS);
        assertTrue(GmailImap.idleHealthy(
                nowMs, nowMs - 19L * 60 * 1000));
        assertTrue(!GmailImap.idleHealthy(
                nowMs, nowMs - GmailImap.IDLE_HEALTHY_MS));
        assertTrue(!GmailImap.idleHealthy(nowMs, 0));

        // Relative 更新 activity becomes the sort time, so
        // antenna cards need no work-page enrichment;
        // 閲覧 times never count as update times.
        assertEquals(nowMs - 3L * 60 * 60 * 1000,
                KakuyomuViewer.relativeUpdateEpoch(
                        "3時間前更新", nowMs));
        assertEquals(nowMs - 30L * 60 * 1000,
                KakuyomuViewer.relativeUpdateEpoch(
                        "30分前更新", nowMs));
        assertEquals(nowMs - 2L * 24 * 60 * 60 * 1000,
                KakuyomuViewer.relativeUpdateEpoch(
                        "2日前更新", nowMs));
        assertEquals(nowMs, KakuyomuViewer
                .relativeUpdateEpoch("たった今更新", nowMs));
        assertEquals(0L, KakuyomuViewer
                .relativeUpdateEpoch("3時間前閲覧", nowMs));
        assertEquals(0L, KakuyomuViewer
                .relativeUpdateEpoch("", nowMs));

        // ランキング persisted cache is per genre, and the
        // pull-to-refresh arm distance matches the news list.
        assertEquals("rankingCache:",
                KakuyomuViewer.rankingCacheKey(""));
        assertEquals("rankingCache:fantasy",
                KakuyomuViewer.rankingCacheKey("fantasy"));
        assertEquals(MainActivity.PULL_ARM_DP,
                KakuyomuViewer.PULL_ARM_DP);

        // Reading settings clamp to their slider ranges.
        assertEquals(KakuyomuViewer.MIN_TEXT_SIZE_SP,
                KakuyomuViewer.clampTextSize(5));
        assertEquals(KakuyomuViewer.MAX_TEXT_SIZE_SP,
                KakuyomuViewer.clampTextSize(99));
        assertEquals(17, KakuyomuViewer.clampTextSize(17));
        assertTrue(KakuyomuViewer.clampLineSpacing(0.5f)
                == KakuyomuViewer.MIN_LINE_SPACING);
        assertTrue(KakuyomuViewer.clampLineSpacing(9f)
                == KakuyomuViewer.MAX_LINE_SPACING);
        assertTrue(KakuyomuViewer.clampLineSpacing(1.65f)
                == 1.65f);
    }


    @Test
    public void similarBugAuditRegressions() throws Exception {
        // Togetter body: an image-only post must not steal the
        // next post's text (boundary-crossing .*?).
        String togetter =
                "<div class='list_box type_tweet' data-user='alice'>"
                + "<img src='x.jpg'></div>"
                + "<div class='list_box type_tweet' data-user='bob'>"
                + "<p class='tweet'>bobの本文です</p></div>";
        String body = NewsStore.extractTogetterBody(togetter);
        assertTrue(body.contains("@bob"));
        assertTrue(body.contains("bobの本文です"));
        assertFalse(body.contains("@alice"));

        // 匿名はてな: entries between a title and a later
        // same-ID trackback link must not be consumed.
        String anond = "<div id=\"popularentriesblock\"><ul>"
                + "<li><a href=\"/20261219010101\">一つ目の記事</a></li>"
                + "<li><a href=\"/20261219020202\">二つ目の記事</a>"
                + " <a href=\"/20261219020202#tb\""
                + " class=\"trackback\">12</a></li>"
                + "<li><a href=\"/20261219010101#tb\""
                + " class=\"trackback\">34</a></li>"
                + "</ul></div>";
        java.util.List<org.json.JSONObject> anondItems =
                NewsStore.parseAnondPopular(anond);
        assertEquals(2, anondItems.size());
        assertEquals("二つ目の記事",
                anondItems.get(1).optString("title"));
        assertEquals(12,
                anondItems.get(1).optInt("commentCount"));

        // NHK: a date inside the headline stays in the title;
        // a short first anchor does not swallow the real one.
        String nhk = "<a href=\"/newsweb/na/nd-abc\">速報</a>"
                + "<a href=\"/newsweb/na/nd-abc\">"
                + "12月25日に開幕する大会の見どころ</a>"
                + "<a href=\"/newsweb/na/nd-def\">"
                + "特集記事のタイトル 12月19日 10:30</a>";
        java.util.List<org.json.JSONObject> nhkItems =
                NewsStore.parseNhkEditorialPage(nhk);
        assertEquals(2, nhkItems.size());
        boolean nhkTitleKept = false;
        for (org.json.JSONObject item : nhkItems) {
            if (item.optString("title")
                    .contains("12月25日に開幕")) {
                nhkTitleKept = true;
            }
        }
        assertTrue(nhkTitleKept);

        // Yahoo ranking: a plain anchor to the same article
        // before the ranking row must not swallow the row.
        String ranking = "<a href=\"/articles/0123456789abcdef\">"
                + "サムネイル</a>"
                + "<a href=\"/articles/0123456789abcdef\">"
                + "<span>1</span><span>ランキング見出しの記事</span>"
                + "<span>共同通信</span><span>12/19(土) 11:59</span>"
                + "<span>120件/時</span></a>";
        java.util.List<org.json.JSONObject> ranked =
                NewsStore.parseCommentRanking(ranking, "主要");
        assertEquals(1, ranked.size());
        assertEquals("ランキング見出しの記事",
                ranked.get(0).optString("title"));

        // Kakuyomu 目次: a 続きから読む button before the 目次
        // is not the episode title, and the next row's date
        // does not attach to a dateless row.
        String workHtml = "<meta property=\"og:title\""
                + " content=\"作品名 - カクヨム\">"
                + "<a href=\"/works/111/episodes/1002\">"
                + "続きから読む</a>"
                + "<a href=\"/works/111/episodes/1001\">第1話</a>"
                + "<a href=\"/works/111/episodes/1002\">第2話</a>"
                + "<span>2026/12/06</span>";
        KakuyomuViewer.Work work =
                KakuyomuViewer.parseWork(workHtml, "111");
        assertEquals(2, work.episodes.size());
        assertEquals("第1話", work.episodes.get(0).title);
        assertEquals("", work.episodes.get(0).date);
        assertEquals("第2話", work.episodes.get(1).title);
        assertEquals("2026/12/06", work.episodes.get(1).date);
        assertEquals("1002", work.continueEpisodeId);

        // Genre: earliest occurrence wins; SF needs boundaries.
        assertEquals("恋愛", KakuyomuViewer.genreIn(
                "恋愛とホラーの話"));
        assertEquals("", KakuyomuViewer.genreIn("ASFの話"));
        assertEquals("SF", KakuyomuViewer.genreIn("SF 恋愛"));

        // Swipe lock strictness (Kakuyomu parity).
        assertFalse(MainActivity.isHorizontalSwipe(100, 60, 28));
        assertTrue(MainActivity.isHorizontalSwipe(100, 40, 28));
        assertFalse(MainActivity.isHorizontalSwipe(20, 0, 28));

        // readAll deadline: an already-expired deadline fails
        // instead of drip-reading forever.
        try {
            NewsStore.readAll(new java.io.ByteArrayInputStream(
                    new byte[100]), 1024,
                    System.currentTimeMillis() - 1);
            org.junit.Assert.fail("deadline must throw");
        } catch (java.io.IOException expected) {
            assertTrue(expected.getMessage()
                    .contains("deadline"));
        }
    }

    @Test
    public void debitReconcileRegressions() throws Exception {
        // 2026-12-28 実測: balanceAsOf 当日の引き落とし
        // (楽天16,080 ゆうちょ / Olive4,648 三井住友) は
        // 残高に反映済み。未済のまま残高から二重に引いて
        // 不足扱いにしない。
        long dec28 = epoch(2026, 12, 28);
        java.util.Map<String, Long> banks =
                new java.util.HashMap<>();
        banks.put("ゆうちょ銀行", 25717L);
        banks.put("三井住友銀行", 52L);
        org.json.JSONArray payments = NewsStore.buildAssetPayments(
                new org.json.JSONArray(
                        "[{\"name\":\"楽天カード リボ\","
                        + "\"kind\":\"rakuten-sliding\","
                        + "\"balanceYen\":481674,"
                        + "\"monthlyPaymentYen\":16080,"
                        + "\"principalYen\":9000,"
                        + "\"rateBps\":1764,"
                        + "\"nextPaymentDate\":\"2026-12-28\"}]"),
                new org.json.JSONArray(),
                new org.json.JSONObject(
                        "{\"monthTotalYen\":54875,"
                        + "\"month\":\"2026-12\","
                        + "\"prevMonthTotalYen\":4648,"
                        + "\"prevMonth\":\"2026-11\"}"),
                banks, dec28, new org.json.JSONArray(),
                new org.json.JSONArray(),
                new org.json.JSONArray(), "2026-12-28");
        boolean rakutenPaid = false;
        boolean olivePaid = false;
        for (int i = 0; i < payments.length(); i++) {
            org.json.JSONObject row = payments.optJSONObject(i);
            if ("2026-12-28".equals(row.optString("date"))
                    && row.optString("name").contains("楽天")) {
                rakutenPaid = row.optBoolean("paid");
                assertEquals("支払い済み",
                        row.optString("statusText"));
            }
            if ("2026-12-28".equals(row.optString("date"))
                    && "Oliveカード".equals(row.optString("name"))) {
                olivePaid = row.optBoolean("paid");
                assertEquals("支払い済み",
                        row.optString("statusText"));
            }
            if ("2026-12-28".equals(row.optString("date"))) {
                assertFalse("no shortage from settled debit: " + row,
                        row.optString("statusText").contains("不足"));
            }
        }
        assertTrue(rakutenPaid);
        assertTrue(olivePaid);
        // Olive 前月分は残高日を過ぎたら未払負債に数えない。
        org.json.JSONObject card = new org.json.JSONObject(
                "{\"monthTotalYen\":54875,\"month\":\"2026-12\","
                + "\"prevMonthTotalYen\":4648,"
                + "\"prevMonth\":\"2026-11\","
                + "\"updatedAt\":\"2026-12-28T00:00:00.000Z\"}");
        assertTrue(NewsStore.oliveNormalUnpaidYen(
                card, dec28, "2026-12-28") == -54875);
        assertTrue(NewsStore.oliveNormalUnpaidYen(
                card, dec28, "2026-12-27") == -(54875 + 4648));
        // Stamp marker parser still recognizes bundled
        // Felis stamp names.
        assertEquals("thanks-2", FelisInbox.stampName(
                "![thanks-2.webp](sandbox://workspace/"
                + "felis-stamps/thanks-2.webp)"));
    }

    @Test
    public void debitAuditRegressions() throws Exception {
        // 残高日を過ぎても Olive 前月分は当月中は支払い済み行で残る。
        long dec29 = epoch(2026, 12, 29);
        java.util.Map<String, Long> banks =
                new java.util.HashMap<>();
        banks.put("ゆうちょ銀行", 25717L);
        banks.put("三井住友銀行", 52L);
        org.json.JSONArray payments = NewsStore.buildAssetPayments(
                new org.json.JSONArray(),
                new org.json.JSONArray(),
                new org.json.JSONObject(
                        "{\"monthTotalYen\":54875,"
                        + "\"month\":\"2026-12\","
                        + "\"prevMonthTotalYen\":4648,"
                        + "\"prevMonth\":\"2026-11\"}"),
                banks, dec29, new org.json.JSONArray(),
                new org.json.JSONArray(
                        "[{\"name\":\"Oliveカード\","
                        + "\"amountYen\":4648,"
                        + "\"date\":\"2026-12-28\","
                        + "\"bank\":\"三井住友銀行\"}]"),
                new org.json.JSONArray(), "2026-12-29");
        int oliveDec28 = 0;
        for (int i = 0; i < payments.length(); i++) {
            org.json.JSONObject row = payments.optJSONObject(i);
            if ("2026-12-28".equals(row.optString("date"))
                    && "Oliveカード".equals(row.optString("name"))) {
                oliveDec28++;
                assertTrue(row.optBoolean("paid"));
                assertEquals("支払い済み",
                        row.optString("statusText"));
            }
        }
        assertEquals(1, oliveDec28);
        // 古い当月分 (期日<=残高日) は未払負債に数えない。
        org.json.JSONObject stale = new org.json.JSONObject(
                "{\"monthTotalYen\":4648,\"month\":\"2026-11\","
                + "\"prevMonthTotalYen\":0,"
                + "\"prevMonth\":\"2026-10\","
                + "\"updatedAt\":\"2026-12-29T00:00:00.000Z\"}");
        assertTrue(NewsStore.oliveNormalUnpaidYen(
                stale, dec29, "2026-12-29") == 0);
        assertTrue(NewsStore.oliveNormalUnpaidYen(
                stale, dec29, "2026-12-27") == -4648);
    }

    @Test
    public void comprehensiveAuditRegressions() throws Exception {
        // Olive 26th on Saturday debits the next business day;
        // prev month stays unpaid through that day.
        assertEquals("2026-12-28",
                NewsStore.cardDueDate("2026-11"));
        assertTrue(NewsStore.olivePrevMonthStillUnpaid(
                epoch(2026, 12, 27)));
        assertTrue(NewsStore.olivePrevMonthStillUnpaid(
                epoch(2026, 12, 28)));
        assertFalse(NewsStore.olivePrevMonthStillUnpaid(
                epoch(2026, 12, 29)));
        // Order numbers are not verification codes.
        assertEquals(null, MailNotifier.extractCode(
                "注文番号 12345678", ""));
        assertEquals("123456", MailNotifier.extractCode(
                "認証番号は123456です", ""));
        // Link censor bypasses.
        assertFalse(MainActivity.isSafeLinkUrl(
                "https://www.bit.ly/xxxx"));
        assertFalse(MainActivity.isSafeLinkUrl(
                "https://securelogin-verify.example.com/"));
        assertFalse(MainActivity.isSafeLinkUrl(
                "https://jcb-secure.example.com/"));
        // BOM decoding.
        byte[] bom = new byte[]{(byte) 0xEF, (byte) 0xBB,
                (byte) 0xBF, 'a'};
        assertEquals("a", NewsStore.decodeText(bom));
        // Points never count as assets.
        assertTrue(NewsStore.isPointsName("ポイント"));
        assertFalse(NewsStore.isPointsName("普通預金"));
        // Update APK cleanup: installed/superseded/partial go,
        // the pending newer APK stays.
        java.io.File dir = java.nio.file.Files
                .createTempDirectory("apk-cleanup").toFile();
        for (String name : new String[]{"News-137.apk",
                "News-138.apk", "News-139.apk",
                "News-140.apk.tmp", "keep.txt"}) {
            assertTrue(new java.io.File(dir, name)
                    .createNewFile());
        }
        int deleted = AppUpdater.cleanupOldApks(dir, 138, 139);
        assertEquals(3, deleted);
        assertTrue(new java.io.File(dir, "News-139.apk")
                .exists());
        assertTrue(new java.io.File(dir, "keep.txt").exists());
        assertFalse(new java.io.File(dir, "News-137.apk")
                .exists());
    }

    @Test
    public void continuationAuditRegressions() throws Exception {
        // Payoff month anchors on the next payment date:
        // 12 payments starting 2026-12-28 end 2027-11, not
        // a month earlier/later from the aggregation day.
        assertEquals("2027年11月", NewsStore.payoffMonthText(
                "2026-12-28", epoch(2026, 12, 19), 12));
        assertEquals("2027年1月", NewsStore.payoffMonthText(
                "2026/12/28", epoch(2026, 12, 19), 2));
        // Unknown date: first payment next month.
        assertEquals("2027年1月", NewsStore.payoffMonthText(
                "", epoch(2026, 12, 19), 1));

        // Weather freshness label + stale threshold.
        long fetched = epoch(2026, 12, 19);
        assertTrue(MainActivity.weatherFreshnessText(
                fetched, fetched + 30 * 60_000)
                .contains("30分前"));
        assertTrue(MainActivity.weatherFreshnessText(
                fetched, fetched + 5L * 3_600_000)
                .contains("5時間前"));
        assertEquals("", MainActivity.weatherFreshnessText(
                0, fetched));
        assertFalse(MainActivity.weatherStale(
                fetched, fetched + 3_600_000));
        assertTrue(MainActivity.weatherStale(
                fetched, fetched + 4L * 3_600_000));

        // Mail notification trampoline record: consumed
        // once, stale records ignored.
        android.content.Context context =
                RuntimeEnvironment.getApplication();
        context.getSharedPreferences(
                        MailNotificationActivity.PREFS,
                        android.content.Context.MODE_PRIVATE)
                .edit()
                .putLong(MailNotificationActivity.KEY_UID, 42)
                .putLong(MailNotificationActivity.KEY_AT, 1000)
                .commit();
        assertEquals(42, MailNotificationActivity
                .consumePending(context, 2000));
        assertEquals(-1, MailNotificationActivity
                .consumePending(context, 2000));
        context.getSharedPreferences(
                        MailNotificationActivity.PREFS,
                        android.content.Context.MODE_PRIVATE)
                .edit()
                .putLong(MailNotificationActivity.KEY_UID, 43)
                .putLong(MailNotificationActivity.KEY_AT, 1000)
                .commit();
        assertEquals(-1, MailNotificationActivity
                .consumePending(context,
                        1000 + MailNotificationActivity
                                .MAX_AGE_MS + 1));

        // Manifest: trampoline not exported, Main
        // singleTask (notification taps reuse the running
        // instance instead of stacking a second one).
        android.content.pm.PackageManager pm =
                context.getPackageManager();
        assertFalse(pm.getActivityInfo(
                new android.content.ComponentName(context,
                        MailNotificationActivity.class), 0)
                .exported);
        assertEquals(android.content.pm.ActivityInfo
                        .LAUNCH_SINGLE_TASK,
                pm.getActivityInfo(
                        new android.content.ComponentName(
                                context, MainActivity.class), 0)
                        .launchMode);

        // Saved state: tab/category/search survive a
        // recreate; XXX never restores as XXX.
        android.os.Bundle bundle = new android.os.Bundle();
        bundle.putString("source", "資産");
        bundle.putString("newsService", "Qiita");
        bundle.putString("sub:資産", "支払い管理");
        bundle.putString("screen", "LIST");
        MainActivity restored = Robolectric
                .buildActivity(MainActivity.class)
                .create(bundle).get();
        shadowOf(Looper.getMainLooper()).idle();
        // Legacy 支払い管理 label restores as 口座引き落とし.
        assertNotNull("口座引き落とし restored",
                findText(restored, "口座引き落とし"));

        android.os.Bundle xxxBundle = new android.os.Bundle();
        xxxBundle.putString("source", "XXX");
        xxxBundle.putString("sourceBeforeXxx", "Yahoo!");
        xxxBundle.putString("screen", "LIST");
        MainActivity xxxRestored = Robolectric
                .buildActivity(MainActivity.class)
                .create(xxxBundle).get();
        shadowOf(Looper.getMainLooper()).idle();
        assertNotNull("falls back to news tab",
                findLastText(xxxRestored, "ニュース"));

        // Kakuyomu state validation: bogus tab/ids/URL are
        // dropped instead of trusted.
        KakuyomuViewer viewer = new KakuyomuViewer(
                restored, () -> new android.widget.LinearLayout(
                        restored));
        android.os.Bundle kakuyomu = new android.os.Bundle();
        kakuyomu.putString("tab", "存在しない");
        kakuyomu.putString("page", "WEB");
        kakuyomu.putString("workId", "12x");
        kakuyomu.putString("webUrl",
                "https://example.com/works/1");
        viewer.restoreState(kakuyomu, "");
        android.os.Bundle roundTrip = new android.os.Bundle();
        viewer.saveState(roundTrip, "");
        assertEquals("ランキング",
                roundTrip.getString("tab"));
        assertEquals("", roundTrip.getString("workId"));
        assertEquals("", roundTrip.getString("webUrl"));

        // Posts chunking constant bounds first render.
        assertTrue(MainActivity.POSTS_CHUNK > 0
                && MainActivity.POSTS_CHUNK <= 50);
    }


    @Test
    public void novelViewerParsers() throws Exception {
        // R18 API JSON: first element is allcount, works follow.
        String json = "[{\"allcount\":2},"
                + "{\"title\":\"作品A\",\"ncode\":\"N1234AB\","
                + "\"writer\":\"作者\",\"story\":\"あらすじ\","
                + "\"keyword\":\"キーワード\","
                + "\"general_firstup\":\"2026-01-01 00:00:00\","
                + "\"general_lastup\":\"2026-12-19 00:00:00\","
                + "\"noveltype\":1,\"end\":1,\"general_all_no\":42,"
                + "\"length\":123456,\"global_point\":1000,"
                + "\"weekly_point\":300,\"fav_novel_cnt\":50}]";
        List<NovelViewer.Work> works =
                NovelViewer.parseWorksJson(json);
        assertEquals(1, works.size());
        assertEquals("n1234ab", works.get(0).ncode);
        assertEquals(42, works.get(0).allNo);
        assertEquals(300, works.get(0).pointFor("weeklypoint"));
        assertEquals("連載中", works.get(0).statusLabel());

        // BL exclusion: tag / description carrying the
        // word BL erases the work at parse time (ranking,
        // search, recent and the ranking cache all share
        // this path), ranks close up, and Latin words
        // merely containing the letters stay.
        String blJson = "[{\"allcount\":6},"
                + "{\"title\":\"通常\",\"ncode\":\"N0001AA\","
                + "\"story\":\"あらすじ\",\"keyword\":\"恋愛\"},"
                + "{\"title\":\"タグBL\",\"ncode\":\"N0002AA\","
                + "\"story\":\"あらすじ\","
                + "\"keyword\":\"BL R18\"},"
                + "{\"title\":\"説明BL\",\"ncode\":\"N0003AA\","
                + "\"story\":\"※BL要素があります\","
                + "\"keyword\":\"恋愛\"},"
                + "{\"title\":\"全角\",\"ncode\":\"N0004AA\","
                + "\"story\":\"あらすじ\","
                + "\"keyword\":\"ＢＬ\"},"
                + "{\"title\":\"英語\",\"ncode\":\"N0005AA\","
                + "\"story\":\"BLUEな空とBLACKな服\","
                + "\"keyword\":\"problem\"},"
                + "{\"title\":\"展開\",\"ncode\":\"N0006AA\","
                + "\"story\":\"ボーイズラブです\","
                + "\"keyword\":\"恋愛\"}]";
        List<NovelViewer.Work> blWorks =
                NovelViewer.parseWorksJson(blJson);
        assertEquals(2, blWorks.size());
        assertEquals("n0001aa", blWorks.get(0).ncode);
        assertEquals("n0005aa", blWorks.get(1).ncode);
        assertTrue(NovelViewer.containsBlWord("bl注意"));
        assertTrue(NovelViewer.containsBlWord("[BL]"));
        assertFalse(NovelViewer.containsBlWord("BLUE"));
        assertFalse(NovelViewer.containsBlWord(""));
        assertFalse(NovelViewer.containsBlWord(null));

        // History rows carry no keyword / story, so the
        // recorded blNg verdict erases them there too.
        List<org.json.JSONObject> history =
                new java.util.ArrayList<>();
        history.add(new org.json.JSONObject(
                "{\"ncode\":\"n0001aa\",\"title\":\"通常\"}"));
        history.add(new org.json.JSONObject(
                "{\"ncode\":\"n0002aa\",\"title\":\"BL\","
                        + "\"blNg\":true}"));
        List<NovelViewer.Work> historyWorks =
                NovelViewer.worksFromHistory(history);
        assertEquals(1, historyWorks.size());
        assertEquals("n0001aa", historyWorks.get(0).ncode);

        // The R18 API answers gzip=5 as application/x-gzip
        // with no Content-Encoding header; the body must be
        // inflated by magic bytes or ranking/search parse as
        // empty. Plain bodies stay plain even if labelled.
        java.io.ByteArrayOutputStream gzBytes =
                new java.io.ByteArrayOutputStream();
        try (java.util.zip.GZIPOutputStream gz =
                new java.util.zip.GZIPOutputStream(gzBytes)) {
            gz.write(json.getBytes(
                    java.nio.charset.StandardCharsets.UTF_8));
        }
        assertEquals(json, NovelViewer.readResponseText(
                new java.io.ByteArrayInputStream(
                        gzBytes.toByteArray()),
                null, "application/x-gzip"));
        assertEquals(json, NovelViewer.readResponseText(
                new java.io.ByteArrayInputStream(json.getBytes(
                        java.nio.charset.StandardCharsets.UTF_8)),
                "gzip", "application/json"));

        // 目次 links are deduped and sorted by episode number.
        String toc = "<a href=\"/n1234ab/2/\">第2話</a>"
                + "<a href=\"/n1234ab/1/\">第1話</a>"
                + "<a href=\"/n1234ab/2/\">重複</a>";
        List<NovelViewer.Episode> episodes =
                NovelViewer.parseToc(toc);
        assertEquals(2, episodes.size());
        assertEquals(1, episodes.get(0).no);
        assertEquals("第2話", episodes.get(1).title);

        // Episode body: preface + body blocks, ruby kept.
        String html = "<h1 class=\"p-novel__title\">第1話 始まり</h1>"
                + "<div class=\"js-novel-text p-novel__text "
                + "p-novel__text--preface\"><p>前書き</p></div>"
                + "<div class=\"js-novel-text p-novel__text\">"
                + "<p><ruby>漢字<rp>《</rp><rt>かんじ</rt>"
                + "<rp>》</rp></ruby>の本文。</p><p>二行目。</p></div>"
                + "<div class=\"p-novel__text--afterword\"></div>";
        String[] parsed = NovelViewer.parseEpisode(html);
        assertEquals("第1話 始まり", parsed[0]);
        assertTrue(parsed[1].contains("前書き"));
        assertTrue(parsed[1].contains("漢字《かんじ》の本文。"));
        assertTrue(parsed[1].contains("二行目。"));
    }

    @Test
    public void novelSecretStorageMigratesPlaintext() {
        // Fake reversible transform stands in for the Keystore
        // AES-GCM (unavailable on the JVM); the migration and
        // no-plaintext-fallback logic is what is under test.
        NovelViewer.Encryptor fake = new NovelViewer.Encryptor() {
            @Override
            public String encrypt(String plain) {
                return "enc:" + new StringBuilder(plain)
                        .reverse();
            }

            @Override
            public String decrypt(String encoded) {
                if (!encoded.startsWith("enc:")) {
                    throw new IllegalArgumentException();
                }
                return new StringBuilder(
                        encoded.substring(4)).reverse().toString();
            }
        };
        android.content.SharedPreferences prefs =
                RuntimeEnvironment.getApplication()
                        .getSharedPreferences("novel-test",
                                android.content.Context.MODE_PRIVATE);
        prefs.edit().clear()
                .putString("history", "[{\"title\":\"作品A\"}]")
                .commit();

        // First read returns the data and migrates it: the
        // plaintext key is gone, only ciphertext remains.
        assertEquals("[{\"title\":\"作品A\"}]",
                NovelViewer.loadSecret(prefs, "history", fake));
        assertFalse(prefs.contains("history"));
        assertTrue(prefs.getString("historyEnc", "")
                .startsWith("enc:"));
        assertFalse(prefs.getString("historyEnc", "")
                .contains("作品A"));

        // Subsequent reads decrypt; saves overwrite encrypted
        // and never write plaintext.
        assertEquals("[{\"title\":\"作品A\"}]",
                NovelViewer.loadSecret(prefs, "history", fake));
        assertTrue(NovelViewer.saveSecret(prefs, "history",
                "[{\"title\":\"作品B\"}]", fake));
        assertFalse(prefs.contains("history"));
        assertEquals("[{\"title\":\"作品B\"}]",
                NovelViewer.loadSecret(prefs, "history", fake));

        // Encryption failure must not fall back to plaintext.
        NovelViewer.Encryptor broken =
                new NovelViewer.Encryptor() {
                    @Override
                    public String encrypt(String plain)
                            throws Exception {
                        throw new Exception("no key");
                    }

                    @Override
                    public String decrypt(String encoded)
                            throws Exception {
                        throw new Exception("no key");
                    }
                };
        prefs.edit().clear()
                .putString("ranking_weeklypoint", "[]")
                .commit();
        assertFalse(NovelViewer.saveSecret(prefs,
                "ranking_weeklypoint", "[{\"title\":\"作品C\"}]",
                broken));
        assertEquals("[]",
                prefs.getString("ranking_weeklypoint", ""));
        // Undecryptable ciphertext reads as empty, not crash.
        prefs.edit().clear()
                .putString("historyEnc", "garbage")
                .commit();
        assertEquals("",
                NovelViewer.loadSecret(prefs, "history", fake));
        prefs.edit().clear().commit();
    }


    @Test
    public void kakuyomuAndAssetsSecretStorage() throws Exception {
        // Same fake transform as the novel test: migration
        // and no-plaintext-fallback logic is under test.
        KeystoreCrypto.Encryptor fake =
                new KeystoreCrypto.Encryptor() {
            @Override
            public String encrypt(String plain) {
                return "enc:" + new StringBuilder(plain)
                        .reverse();
            }

            @Override
            public String decrypt(String encoded) {
                if (!encoded.startsWith("enc:")) {
                    throw new IllegalArgumentException();
                }
                return new StringBuilder(
                        encoded.substring(4)).reverse().toString();
            }
        };
        android.content.SharedPreferences prefs =
                RuntimeEnvironment.getApplication()
                        .getSharedPreferences("kakuyomu-test",
                                android.content.Context.MODE_PRIVATE);
        prefs.edit().clear()
                .putString("continue",
                        "[{\"workTitle\":\"作品A\"}]")
                .commit();
        assertEquals("[{\"workTitle\":\"作品A\"}]",
                KeystoreCrypto.loadSecret(prefs, "continue",
                        fake));
        assertFalse(prefs.contains("continue"));
        assertFalse(prefs.getString("continueEnc", "")
                .contains("作品A"));
        assertEquals("[{\"workTitle\":\"作品A\"}]",
                KeystoreCrypto.loadSecret(prefs, "continue",
                        fake));
        prefs.edit().clear().commit();

        // 資産 rows are wrapped encrypted inside the store;
        // other categories pass through untouched and the
        // caller's objects stay plaintext for display.
        org.json.JSONArray articles = new org.json.JSONArray();
        org.json.JSONObject asset = new org.json.JSONObject();
        asset.put("category", "資産:支払い管理");
        asset.put("title", "家賃 -¥35,330");
        asset.put("pubEpoch", 123L);
        articles.put(asset);
        org.json.JSONObject news = new org.json.JSONObject();
        news.put("category", "主要");
        news.put("title", "ニュース見出し");
        articles.put(news);

        org.json.JSONArray stored =
                NewsStore.encryptAssetArticles(articles, fake);
        assertFalse(stored.toString().contains("家賃"));
        assertTrue(stored.toString().contains("ニュース見出し"));
        assertEquals("家賃 -¥35,330", asset.optString("title"));
        org.json.JSONObject wrapped = stored.optJSONObject(0);
        assertEquals("資産:支払い管理",
                wrapped.optString("category"));
        assertFalse(wrapped.has("title"));

        org.json.JSONArray restored =
                NewsStore.decryptAssetArticles(stored, fake);
        assertEquals("家賃 -¥35,330",
                restored.optJSONObject(0).optString("title"));
        assertEquals("ニュース見出し",
                restored.optJSONObject(1).optString("title"));

        // Encryption failure throws (writeStore then persists
        // without 資産 rows instead of plaintext); a row that
        // no longer decrypts is dropped, not crashed on.
        KeystoreCrypto.Encryptor broken =
                new KeystoreCrypto.Encryptor() {
            @Override
            public String encrypt(String plain) throws Exception {
                throw new Exception("no key");
            }

            @Override
            public String decrypt(String encoded)
                    throws Exception {
                throw new Exception("no key");
            }
        };
        boolean threw = false;
        try {
            NewsStore.encryptAssetArticles(articles, broken);
        } catch (Exception e) {
            threw = true;
        }
        assertTrue(threw);
        org.json.JSONArray dropped =
                NewsStore.decryptAssetArticles(stored, broken);
        assertEquals(1, dropped.length());
        assertEquals("ニュース見出し",
                dropped.optJSONObject(0).optString("title"));
    }


    @Test
    public void mailUnreadFilterAndInboxDelta()
            throws Exception {
        // Locally-read ids: ordered list + legacy set union,
        // and parseMailSnapshot applies them without
        // mutating the snapshot rows (the inbox cache's own
        // objects).
        java.util.Set<String> read = NewsStore.parseMailReadIds(
                "10\n11\n",
                new java.util.HashSet<>(
                        java.util.Collections.singletonList("12")));
        assertEquals(3, read.size());
        assertTrue(NewsStore.parseMailReadIds(null, null)
                .isEmpty());
        org.json.JSONObject snapshot = new org.json.JSONObject(
                "{\"messages\":[{\"id\":\"10\","
                + "\"from\":\"a@example.com\","
                + "\"subject\":\"既読化済み\","
                + "\"snippet\":\"s\",\"body\":\"b\","
                + "\"dateMs\":1000,\"unread\":true}]}");
        java.util.List<org.json.JSONObject> parsed =
                NewsStore.parseMailSnapshot(snapshot, read);
        assertFalse(parsed.get(0).optBoolean("unread", true));
        assertTrue(snapshot.optJSONArray("messages")
                .optJSONObject(0).optBoolean("unread", false));

        // Inbox delta journal records: upsert / flag patch /
        // delete apply in order; a new UIDVALIDITY resets.
        java.util.Map<Long, org.json.JSONObject> byUid =
                new java.util.HashMap<>();
        byUid.put(1L, new org.json.JSONObject(
                "{\"id\":\"1\",\"unread\":true,"
                + "\"body\":\"old\"}"));
        byUid.put(2L, new org.json.JSONObject(
                "{\"id\":\"2\",\"unread\":true}"));
        org.json.JSONObject delta = new org.json.JSONObject(
                "{\"uidValidity\":42,"
                + "\"upserts\":[{\"id\":\"3\","
                + "\"unread\":true,\"body\":\"new\"}],"
                + "\"patches\":[{\"id\":1,"
                + "\"unread\":false}],"
                + "\"deletes\":[2]}");
        assertEquals(42L,
                GmailImap.applyInboxDelta(byUid, 42, delta));
        assertEquals(2, byUid.size());
        assertFalse(byUid.get(1L).optBoolean("unread", true));
        assertEquals("new", byUid.get(3L).optString("body"));
        org.json.JSONObject reset = new org.json.JSONObject(
                "{\"uidValidity\":43,\"upserts\":"
                + "[{\"id\":\"9\",\"unread\":true}]}");
        assertEquals(43L,
                GmailImap.applyInboxDelta(byUid, 42, reset));
        assertEquals(1, byUid.size());
        assertTrue(byUid.containsKey(9L));

        // Only changed bodies earn a delta record.
        java.util.List<org.json.JSONObject> fresh =
                java.util.Arrays.asList(
                        new org.json.JSONObject(
                                "{\"id\":\"9\","
                                + "\"unread\":true}"),
                        new org.json.JSONObject(
                                "{\"id\":\"10\","
                                + "\"unread\":true}"));
        java.util.List<org.json.JSONObject> changed =
                GmailImap.changedUpserts(byUid, fresh);
        assertEquals(1, changed.size());
        assertEquals("10", changed.get(0).optString("id"));

        // Compaction thresholds fold the journal into the
        // base only once it is worth a whole-file rewrite.
        assertFalse(GmailImap.shouldCompactJournal(1024, 1));
        assertTrue(GmailImap.shouldCompactJournal(
                600L * 1024, 1));
        assertTrue(GmailImap.shouldCompactJournal(1024, 65));
        // Delta generation guard: lines from an older base
        // generation never replay over a newer base.
        assertTrue(GmailImap.deltaGenMatches(2,
                new org.json.JSONObject("{\"gen\":2}")));
        assertFalse(GmailImap.deltaGenMatches(2,
                new org.json.JSONObject("{\"gen\":1}")));
        assertTrue(GmailImap.deltaGenMatches(0,
                new org.json.JSONObject("{}")));

        // IDLE connection reuse guards + new-unread UID
        // selection / watermark advance.
        assertTrue(GmailImap.canReuseIdleClient(
                true, true, 3, 3));
        assertFalse(GmailImap.canReuseIdleClient(
                true, true, 3, 4));
        assertFalse(GmailImap.canReuseIdleClient(
                true, false, 3, 3));
        assertFalse(GmailImap.canReuseIdleClient(
                false, true, 3, 3));
        assertEquals(java.util.Arrays.asList(101L, 103L),
                GmailImap.selectNewUnreadUids(
                        java.util.Arrays.asList(
                                103L, 99L, 101L), 100));
        assertEquals(103L, GmailImap.nextWatermark(
                java.util.Arrays.asList(101L, 103L), 100, 200));
        assertEquals(199L, GmailImap.nextWatermark(
                java.util.Collections.emptyList(), 100, 200));
        java.util.List<Long> many = new java.util.ArrayList<>();
        for (long uid = 1; uid <= 30; uid++) many.add(uid);
        assertEquals(20,
                GmailImap.selectNewUnreadUids(many, 0).size());
    }

    @Test
    public void routesDecodeToConnectionDestinations() {
        // Obfuscated at rest in the APK; runtime values must
        // stay exactly the routes the app has always used.
        assertTrue(Routes.cloudBase().startsWith("https://"));
        assertTrue(Routes.xxxUrl().equals(Routes.cloudBase() + "/"));
        assertTrue(Routes.assetsUrl()
                .endsWith("/v1/assets"));
        assertTrue(Routes.cardUsageUrl()
                .endsWith("/v1/card-usage"));
        assertTrue(Routes.environmentUrl()
                .endsWith("/v1/environment"));
        assertTrue(Routes.manifestUrl()
                .endsWith("/v1/kurashi-update/manifest"));
        // manga4-v1
        assertEquals(4, Routes.mangaUrls().length);
        assertEquals(4, Routes.mangaHosts().length);
        for (int i = 0; i < 4; i++) {
            assertTrue(Routes.mangaUrls()[i].contains(
                    Routes.mangaHosts()[i]));
        }
        assertTrue(Routes.novelApi().contains("nocgenre")
                || Routes.novelApi().contains("novel18api"));
        assertEquals(2, Routes.novelFallbackOrigins().length);
        assertTrue(Routes.isNovelHost(
                Routes.novelFallbackOrigins()[0]
                        .replace("https://", "")));
        assertFalse(Routes.isNovelHost("example.com"));
        assertFalse(Routes.isNovelHost(null));
        // Self-update pinning + Kakuyomu URL gate + mail rows
        // are sensitive-category encrypted like assets.
        assertTrue(AppUpdater.isAllowedApkUrl(
                "https://example.com/v1/kurashi-update/apk/News-229.apk",
                "https://example.com/v1/kurashi-update/manifest", 229));
        assertFalse(AppUpdater.isAllowedApkUrl(
                "https://evil.example.com/v1/kurashi-update/apk/News-229.apk",
                "https://example.com/v1/kurashi-update/manifest", 229));
        assertFalse(AppUpdater.isAllowedApkUrl(
                "https://example.com/v1/kurashi-update/apk/News-228.apk",
                "https://example.com/v1/kurashi-update/manifest", 229));
        assertFalse(AppUpdater.isAllowedApkUrl(
                "https://example.com/v1/kurashi-update/apk/News-x.apk",
                "https://example.com/v1/kurashi-update/manifest", 229));
        // In-app update only (2026-12-28): a signed
        // browser-download URL is not an allowed APK URL.
        assertFalse(AppUpdater.isAllowedApkUrl(
                "https://example.com/v1/kurashi-update/apk/News-230.apk?exp=1798312516&sig=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                "https://example.com/v1/kurashi-update/manifest", 230));
        assertTrue(AppUpdater.isSha256Hex(
                "0123456789abcdef0123456789abcdef"
                        + "0123456789abcdef0123456789abcdef"));
        assertFalse(AppUpdater.isSha256Hex(""));
        assertFalse(AppUpdater.isSha256Hex("xyz"));
        // lan-home-v1: appliance target/action gate,
        // state labels, and the HMAC signing shape the
        // bridge verifies (nonce/method/path/body-hash).
        assertTrue(LanDirect.validTargetAction("tv", "on"));
        assertTrue(LanDirect.validTargetAction(
                "tablet", "off"));
        assertTrue(LanDirect.validTargetAction("pc", "off"));
        assertFalse(LanDirect.validTargetAction(
                "tv", "explode"));
        assertFalse(LanDirect.validTargetAction(
                "door", "on"));
        assertFalse(LanDirect.validTargetAction(null, "on"));
        assertEquals("オン", LanDirect.stateLabel("on"));
        assertEquals("オフ", LanDirect.stateLabel("off"));
        assertEquals("不明", LanDirect.stateLabel("?"));
        assertEquals("不明", LanDirect.stateLabel(null));
        String keyHex = LanDirect.sha256Hex(
                "test-secret".getBytes(
                        java.nio.charset.StandardCharsets.UTF_8));
        String sig = LanDirect.sign(keyHex, "nonce1",
                "GET", "/v1/home/state",
                LanDirect.sha256Hex(new byte[0]));
        assertTrue(AppUpdater.isSha256Hex(sig));
        assertFalse(sig.equals(LanDirect.sign(keyHex,
                "nonce2", "GET", "/v1/home/state",
                LanDirect.sha256Hex(new byte[0]))));
        assertFalse(sig.equals(LanDirect.sign(keyHex,
                "nonce1", "POST", "/v1/home/state",
                LanDirect.sha256Hex(new byte[0]))));
        assertFalse(LanDirect.origin().endsWith(
                "/v1/local-llm"));
        assertTrue(KakuyomuViewer.isKakuyomuUrl(
                android.net.Uri.parse(
                        "https://kakuyomu.jp/works/1")));
        assertFalse(KakuyomuViewer.isKakuyomuUrl(
                android.net.Uri.parse(
                        "http://kakuyomu.jp/works/1")));
        assertFalse(KakuyomuViewer.isKakuyomuUrl(
                android.net.Uri.parse(
                        "https://kakuyomu.jp.evil.example/")));
        assertTrue(NewsStore.isSensitiveCategory("メール"));
        assertTrue(NewsStore.isSensitiveCategory("資産:株価"));
        assertFalse(NewsStore.isSensitiveCategory("主要"));
        assertEquals("ab", GmailImap.stripInvisibleControls(
                "a\u202eb\u200b"));
    }

    @Test
    public void xxxMangaTabBarOpensNovelAndReturns()
            throws Exception {
        // 漫画1-4 / 動画メニュー -> 小説 and back, through the
        // native tab switcher overlay. Regression: the 小説
        // button looked dead from 漫画1 (tiny tap target over
        // the reader's right-edge page-turn zone).
        MainActivity activity = Robolectric
                .buildActivity(MainActivity.class).create().get();
        XxxPlayer player = new XxxPlayer(activity,
                new XxxPlayer.Host() {
                    @Override
                    public void setXxxOrientation(int o) {}
                    @Override
                    public void onXxxAuthCancelled() {}
                });
        android.widget.FrameLayout container =
                new android.widget.FrameLayout(activity);
        activity.setContentView(container);
        player.attach(container);
        setField(player, "authenticated", true);
        invoke(player, "showManga", 1);
        shadowOf(Looper.getMainLooper()).idle();
        assertEquals(1, getIntField(player, "mangaPage"));

        // Manga loading bar: pinned to the top edge while the
        // page loads, hidden once progress completes.
        android.widget.ProgressBar progress =
                (android.widget.ProgressBar) getField(
                        player, "mangaProgressBar");
        assertNotNull("manga progress bar missing", progress);
        assertEquals(View.VISIBLE, progress.getVisibility());
        android.widget.FrameLayout.LayoutParams progressLp =
                (android.widget.FrameLayout.LayoutParams)
                        progress.getLayoutParams();
        assertEquals(android.view.Gravity.TOP,
                progressLp.gravity);
        java.lang.reflect.Method updateProgress =
                XxxPlayer.class.getDeclaredMethod(
                        "updateMangaProgress", int.class);
        updateProgress.setAccessible(true);
        updateProgress.invoke(player, 55);
        assertEquals(55, progress.getProgress());
        assertEquals(View.VISIBLE, progress.getVisibility());
        updateProgress.invoke(player, 100);
        assertEquals(View.GONE, progress.getVisibility());

        // Every manga page reaches the novel viewer, and the
        // novel viewer reaches every manga page back.
        for (int page = 1; page <= 4; page++) {
            if (page > 1) {
                clickTab(player, "漫" + page);
                assertEquals(page,
                        getIntField(player, "mangaPage"));
                assertFalse(getBoolField(player, "novelOpen"));
            }
            TextView novelTab = tabView(player, "小説");
            assertNotNull("小説 tab missing on 漫画" + page,
                    novelTab);
            float density = novelTab.getResources()
                    .getDisplayMetrics().density;
            assertTrue("小説 tap target too small",
                    novelTab.getMinHeight() >= 40 * density
                            && novelTab.getMinWidth()
                                    >= 36 * density);
            novelTab.performClick();
            shadowOf(Looper.getMainLooper()).idle();
            assertTrue("novel did not open from 漫画" + page,
                    getBoolField(player, "novelOpen"));
            assertEquals(0, getIntField(player, "mangaPage"));
            assertNull("manga progress bar left behind",
                    getField(player, "mangaProgressBar"));
            assertNotNull("novel header title",
                    findText(activity, "ノクターンノベル"));
        }

        // Novel -> video menu closes the viewer.
        clickTab(player, "縦");
        shadowOf(Looper.getMainLooper()).idle();
        assertFalse(getBoolField(player, "novelOpen"));
        assertEquals(0, getIntField(player, "mangaPage"));

        // A stale novelOpen flag (viewer gone) must not make
        // the 小説 button a no-op.
        invoke(player, "showManga", 1);
        setField(player, "novelOpen", true);
        clickTab(player, "小説");
        shadowOf(Looper.getMainLooper()).idle();
        assertTrue(getBoolField(player, "novelOpen"));
        assertNotNull(getField(player, "novelViewer"));
    }

    @Test
    public void xxxResetClearsDeviceStateAndSelfHealsPrefs()
            throws Exception {
        // xxx-reset-v1 regression: corrupt / old-format
        // novel prefs must not break opening, and the
        // settings reset must erase XXX device state.
        MainActivity activity = Robolectric
                .buildActivity(MainActivity.class).create().get();
        android.content.SharedPreferences prefs = activity
                .getSharedPreferences("novel_viewer",
                        android.content.Context.MODE_PRIVATE);
        prefs.edit()
                .putString("over18", "yes")
                .putString("fontSize", "big")
                .putFloat("lineSpacing", Float.NaN)
                .putString("historyEnc", "cipher")
                .putString("ranking_weeklypoint_at", "soon")
                .commit();
        NovelViewer novel = new NovelViewer(activity);
        java.lang.reflect.Method over18 =
                NovelViewer.class.getDeclaredMethod("over18");
        over18.setAccessible(true);
        assertFalse((Boolean) over18.invoke(novel));
        java.lang.reflect.Method fontSize =
                NovelViewer.class.getDeclaredMethod("fontSize");
        fontSize.setAccessible(true);
        assertEquals(17f, (Float) fontSize.invoke(novel), 0.01f);
        java.lang.reflect.Method lineSpacing =
                NovelViewer.class
                        .getDeclaredMethod("lineSpacing");
        lineSpacing.setAccessible(true);
        assertEquals(1.7f,
                (Float) lineSpacing.invoke(novel), 0.01f);
        assertFalse(prefs.contains("over18"));
        assertFalse(prefs.contains("fontSize"));
        assertFalse(prefs.contains("lineSpacing"));

        // Settings button -> confirm dialog -> cleared.
        prefs.edit().putBoolean("over18", true)
                .putString("historyEnc", "cipher").commit();
        java.lang.reflect.Method showSettings =
                MainActivity.class
                        .getDeclaredMethod("showSettings");
        showSettings.setAccessible(true);
        showSettings.invoke(activity);
        shadowOf(Looper.getMainLooper()).idle();
        TextView reset = findText(activity,
                "XXX設定をリセット");
        assertNotNull("xxx reset button missing", reset);
        reset.performClick();
        shadowOf(Looper.getMainLooper()).idle();
        android.app.AlertDialog dialog =
                org.robolectric.shadows.ShadowAlertDialog
                        .getLatestAlertDialog();
        assertNotNull("xxx reset dialog missing", dialog);
        dialog.getButton(
                android.app.AlertDialog.BUTTON_POSITIVE)
                .performClick();
        shadowOf(Looper.getMainLooper()).idle();
        assertTrue("novel prefs not cleared",
                prefs.getAll().isEmpty());

        // xxx-reset-token-v1: deleteOrigin alone does
        // not clear localStorage, so the admin token
        // survived. The reset must also clear DOM
        // storage from JS per XXX origin.
        java.lang.reflect.Method clearDom =
                XxxPlayer.class.getDeclaredMethod(
                        "clearDomStorage",
                        android.content.Context.class,
                        java.util.Collection.class);
        clearDom.setAccessible(true);
        clearDom.invoke(null, activity,
                java.util.Collections.singletonList(
                        "https://example.invalid"));
        shadowOf(Looper.getMainLooper()).idle();
    }

    @Test
    public void xxxJsBridgeRoutesMangaNovelAndOrientation()
            throws Exception {
        // The web menu reaches manga / novel / orientation
        // lock only through the JS bridge. Regression
        // (1.8.130-1.8.148): R8 stripped the
        // @JavascriptInterface runtime annotation, so the
        // bridge object existed in JS with no methods and
        // every bridge action was a silent no-op while
        // in-page tab switching kept working. The dex
        // side is guarded in publish-update.sh; here the
        // annotation presence and the native routing of
        // every bridge entry point are pinned.
        Class<?> bridgeClass = null;
        for (Class<?> inner : XxxPlayer.class
                .getDeclaredClasses()) {
            if (inner.getSimpleName().equals("NativeBridge")) {
                bridgeClass = inner;
            }
        }
        assertNotNull("NativeBridge missing", bridgeClass);
        String[] bridgeMethods = {
                "isLandscape", "getDisplayRotationDegrees",
                "usesPortraitFixedTouchAxes", "openManga",
                "openMangaPage", "openNovel",
                "lockOrientation" };
        for (String name : bridgeMethods) {
            boolean annotated = false;
            for (java.lang.reflect.Method m : bridgeClass
                    .getDeclaredMethods()) {
                if (m.getName().equals(name)
                        && m.isAnnotationPresent(
                                android.webkit
                                        .JavascriptInterface
                                        .class)) {
                    annotated = true;
                }
            }
            assertTrue(name + " lacks @JavascriptInterface",
                    annotated);
        }

        MainActivity activity = Robolectric
                .buildActivity(MainActivity.class).create().get();
        final int[] orientation = { -1 };
        XxxPlayer player = new XxxPlayer(activity,
                new XxxPlayer.Host() {
                    @Override
                    public void setXxxOrientation(int o) {
                        orientation[0] = o;
                    }
                    @Override
                    public void onXxxAuthCancelled() {}
                });
        android.widget.FrameLayout container =
                new android.widget.FrameLayout(activity);
        activity.setContentView(container);
        player.attach(container);
        setField(player, "authenticated", true);
        java.lang.reflect.Constructor<?> ctor = bridgeClass
                .getDeclaredConstructor(XxxPlayer.class);
        ctor.setAccessible(true);
        Object bridge = ctor.newInstance(player);

        // 横 / アニメ lock landscape, 縦 locks portrait.
        bridgeClass.getMethod("lockOrientation", String.class)
                .invoke(bridge, "landscape");
        shadowOf(Looper.getMainLooper()).idle();
        assertEquals(
                android.content.pm.ActivityInfo
                        .SCREEN_ORIENTATION_LANDSCAPE,
                orientation[0]);
        bridgeClass.getMethod("lockOrientation", String.class)
                .invoke(bridge, "portrait");
        shadowOf(Looper.getMainLooper()).idle();
        assertEquals(
                android.content.pm.ActivityInfo
                        .SCREEN_ORIENTATION_PORTRAIT,
                orientation[0]);

        // 漫画1-4 and 小説 open through the bridge.
        for (int page = 1; page <= 4; page++) {
            bridgeClass.getMethod("openMangaPage", int.class)
                    .invoke(bridge, page);
            shadowOf(Looper.getMainLooper()).idle();
            assertEquals(page,
                    getIntField(player, "mangaPage"));
            assertFalse(getBoolField(player, "novelOpen"));
        }
        bridgeClass.getMethod("openNovel").invoke(bridge);
        shadowOf(Looper.getMainLooper()).idle();
        assertTrue(getBoolField(player, "novelOpen"));
        assertEquals(0, getIntField(player, "mangaPage"));
    }

    private static TextView tabView(Object player, String label)
            throws Exception {
        View bar = (View) getField(player, "mangaTabBar");
        assertNotNull("manga tab bar missing", bar);
        ViewGroup group = (ViewGroup) bar;
        for (int i = 0; i < group.getChildCount(); i++) {
            View child = group.getChildAt(i);
            if (child instanceof TextView
                    && label.equals(((TextView) child)
                            .getText().toString())) {
                return (TextView) child;
            }
        }
        return null;
    }

    private static void clickTab(Object player, String label)
            throws Exception {
        TextView tab = tabView(player, label);
        assertNotNull(label + " tab missing", tab);
        tab.performClick();
        shadowOf(Looper.getMainLooper()).idle();
    }

    private static java.lang.reflect.Field field(Object target,
            String name) throws Exception {
        java.lang.reflect.Field f =
                target.getClass().getDeclaredField(name);
        f.setAccessible(true);
        return f;
    }

    private static Object getField(Object target, String name)
            throws Exception {
        return field(target, name).get(target);
    }

    @Test
    public void mailJobTickRevivesThenPollsOnlyWhenUnhealthy() {
        java.util.List<String> calls = new ArrayList<>();
        // Healthy IDLE: neither revival nor poll (no waste).
        RefreshJobService.mailJobTick(true,
                () -> calls.add("revive"),
                () -> calls.add("poll"));
        assertTrue(calls.isEmpty());
        // Unhealthy (killed / dead thread / reconnecting):
        // revive first, then one poll to cover a refused
        // background start.
        RefreshJobService.mailJobTick(false,
                () -> calls.add("revive"),
                () -> calls.add("poll"));
        assertEquals(java.util.Arrays.asList("revive", "poll"),
                calls);
    }

    @Test
    public void mailRevivalJobIsOneOffAndPersisted() {
        android.content.Context app =
                RuntimeEnvironment.getApplication();
        android.app.job.JobInfo job =
                MailIdleService.revivalJob(app, 10_000);
        assertEquals(MainActivity.MAIL_REVIVE_JOB_ID, job.getId());
        assertTrue(job.getId() != MainActivity.MAIL_JOB_ID
                && job.getId() != MainActivity.SYNC_JOB_ID
                && job.getId() != MainActivity.SYNC_NOW_JOB_ID);
        assertEquals(10_000, job.getMinLatencyMillis());
        assertFalse(job.isPeriodic());
        // Persisted since 1.8.186 so revival survives a
        // reboot even if the boot broadcast is swallowed.
        assertTrue(job.isPersisted());
        assertEquals(RefreshJobService.class.getName(),
                job.getService().getClassName());
    }

    @Test
    public void mailRevivalNotScheduledWhenUnconfigured() {
        android.content.Context app =
                RuntimeEnvironment.getApplication();
        android.app.job.JobScheduler scheduler = app
                .getSystemService(
                        android.app.job.JobScheduler.class);
        // No Gmail account in the test app: neither a direct
        // schedule nor a task swipe may queue a revival, so
        // an explicit account delete never resurrects IDLE.
        MailIdleService.scheduleRevival(app, 10_000);
        assertNull(scheduler.getPendingJob(
                MainActivity.MAIL_REVIVE_JOB_ID));
        MailIdleService service = Robolectric
                .buildService(MailIdleService.class)
                .create().get();
        service.onTaskRemoved(new android.content.Intent());
        assertNull(scheduler.getPendingJob(
                MainActivity.MAIL_REVIVE_JOB_ID));
        service.onDestroy();
        // Explicit stop cancels a revival queued earlier.
        scheduler.schedule(
                MailIdleService.revivalJob(app, 10_000));
        assertNotNull(scheduler.getPendingJob(
                MainActivity.MAIL_REVIVE_JOB_ID));
        MailIdleService.stop(app);
        assertNull(scheduler.getPendingJob(
                MainActivity.MAIL_REVIVE_JOB_ID));
    }


    @Test
    public void lightweightContinuationGuards() throws Exception {
        // Signature: volatile stamps ignored, display
        // fields detected, for feed and snapshot rows.
        org.json.JSONArray feedA = new org.json.JSONArray(
                "[{\"url\":\"u1\",\"title\":\"t\","
                + "\"body\":\"abc\",\"commentCount\":3,"
                + "\"fetchedAt\":100,\"probedAt\":100}]");
        org.json.JSONArray feedB = new org.json.JSONArray(
                "[{\"url\":\"u1\",\"title\":\"t\","
                + "\"body\":\"abc\",\"commentCount\":3,"
                + "\"fetchedAt\":999,\"probedAt\":999}]");
        assertEquals(MainActivity.rowsSignature("主要", feedA),
                MainActivity.rowsSignature("主要", feedB));
        feedB.getJSONObject(0).put("commentCount", 4);
        assertTrue(MainActivity.rowsSignature("主要", feedA)
                != MainActivity.rowsSignature("主要", feedB));
        org.json.JSONArray snapA = new org.json.JSONArray(
                "[{\"title\":\"資産\",\"fetchedAt\":1,"
                + "\"rows\":[{\"name\":\"現金\","
                + "\"amount\":100}]}]");
        org.json.JSONArray snapB = new org.json.JSONArray(
                "[{\"title\":\"資産\",\"fetchedAt\":2,"
                + "\"rows\":[{\"name\":\"現金\","
                + "\"amount\":100}]}]");
        assertEquals(MainActivity.rowsSignature("資産", snapA),
                MainActivity.rowsSignature("資産", snapB));
        snapB.getJSONObject(0).getJSONArray("rows")
                .getJSONObject(0).put("amount", 101);
        assertTrue(MainActivity.rowsSignature("資産", snapA)
                != MainActivity.rowsSignature("資産", snapB));

        // cleanVersion: stamped/generated rows skip
        // cleaning; unstamped feed rows clean once+stamp.
        org.json.JSONObject stamped = new org.json.JSONObject(
                "{\"title\":\"t\",\"body\":\"b\","
                + "\"cleanVersion\":"
                + NewsStore.CLEAN_VERSION + "}");
        assertFalse(NewsStore.needsCleaning(stamped, "主要"));
        assertFalse(NewsStore.needsCleaning(
                new org.json.JSONObject(), "資産"));
        assertFalse(NewsStore.needsCleaning(
                new org.json.JSONObject(), "天気"));
        assertFalse(NewsStore.needsCleaning(
                new org.json.JSONObject(), "メール"));
        org.json.JSONObject dirty = new org.json.JSONObject(
                "{\"title\":\"t\",\"body\":\"本文\"}");
        assertTrue(NewsStore.needsCleaning(dirty, "主要"));
        NewsStore.cleanArticle(dirty, "主要");
        assertEquals(NewsStore.CLEAN_VERSION,
                dirty.optInt("cleanVersion", 0));
        assertFalse(NewsStore.needsCleaning(dirty, "主要"));

        // Mail store row: body dropped to snippet, caller
        // row keeps full body, metadata preserved.
        org.json.JSONObject mail = new org.json.JSONObject(
                "{\"mailId\":\"1\",\"title\":\"件名\","
                + "\"description\":\"snippet\","
                + "\"body\":\"full body text\","
                + "\"unread\":true}");
        org.json.JSONObject stored = NewsStore.mailStoreRow(mail);
        assertEquals("snippet", stored.optString("body"));
        assertEquals("full body text", mail.optString("body"));
        assertEquals("件名", stored.optString("title"));
        assertTrue(stored.optBoolean("unread", false));

        // Stub: heavy fields dropped, count fields kept,
        // original untouched.
        org.json.JSONObject article = new org.json.JSONObject(
                "{\"url\":\"u\",\"title\":\"t\","
                + "\"body\":\"long\",\"image\":\"i.jpg\","
                + "\"commentCount\":42,"
                + "\"comments\":[{\"text\":\"c\"}],"
                + "\"fetchedAt\":123}");
        org.json.JSONObject stub = NewsStore.stubOf(article);
        assertTrue(stub.optBoolean("stub", false));
        assertEquals("", stub.optString("body"));
        assertEquals("", stub.optString("image"));
        assertEquals(0, stub.getJSONArray("comments").length());
        assertEquals(42, stub.optInt("commentCount", 0));
        assertEquals("long", article.optString("body"));

        // 漫1-4: no page intervention (2026-12-30).
        // The injected-JS constants must stay deleted.
        for (String field : new String[] {
                "MANGA_CLEAN_JS", "MANGA_INJECT_JS",
                "MANGA2_GUARD_JS", "mangaGuardArmed"}) {
            boolean present = true;
            try {
                XxxPlayer.class.getDeclaredField(field);
            } catch (NoSuchFieldException e) {
                present = false;
            }
            assertFalse(field, present);
        }
    }

    @Test
    public void episodeOverscrollAndNovelEntranceSwipe() {
        // Bottom overscroll (finger up, scroll-down drag):
        // only a long, clearly vertical release arms 次の話.
        assertTrue(KakuyomuViewer.episodeSwipeNext(
                0, -200, 2f));
        assertFalse(KakuyomuViewer.episodeSwipeNext(
                0, -100, 2f)); // 50dp: too short
        assertFalse(KakuyomuViewer.episodeSwipeNext(
                -150, -200, 2f)); // diagonal
        assertFalse(KakuyomuViewer.episodeSwipeNext(
                0, 200, 2f)); // wrong direction
        // Top overscroll (finger down) arms 前の話.
        assertTrue(KakuyomuViewer.episodeSwipePrev(
                0, 200, 2f));
        assertFalse(KakuyomuViewer.episodeSwipePrev(
                0, 100, 2f));
        assertFalse(KakuyomuViewer.episodeSwipePrev(
                150, 200, 2f));
        assertFalse(KakuyomuViewer.episodeSwipePrev(
                0, -200, 2f));
        // Novel entrances: ランキング(0) / 検索(1) /
        // 直近更新(2) / 閲覧履歴(3), clamped at both ends.
        assertEquals(1, NovelViewer.entranceAfterSwipe(0, 1));
        assertEquals(0, NovelViewer.entranceAfterSwipe(1, -1));
        assertEquals(3, NovelViewer.entranceAfterSwipe(2, 1));
        assertEquals(-1, NovelViewer.entranceAfterSwipe(0, -1));
        assertEquals(-1, NovelViewer.entranceAfterSwipe(3, 1));
    }

    private static int getIntField(Object target, String name)
            throws Exception {
        return field(target, name).getInt(target);
    }

    private static boolean getBoolField(Object target,
            String name) throws Exception {
        return field(target, name).getBoolean(target);
    }


    @Test
    public void screenTransitionIsConsumedOnce()
            throws Exception {
        MainActivity activity = Robolectric
                .buildActivity(MainActivity.class)
                .create().get();
        // A pending tab transition is consumed by the next
        // setContentViewWithInsets, so same-screen rebuilds
        // afterwards do not re-animate.
        setField(activity, "pendingTransition", 2);
        android.widget.LinearLayout root =
                new android.widget.LinearLayout(activity);
        activity.setContentViewWithInsets(root);
        assertEquals(0, field(activity, "pendingTransition")
                .getInt(activity));
        // Tab/category switches do not animate at all: no
        // fade, no vertical rise (flicker report 2026-12-20).
        assertEquals(1f, root.getAlpha(), 0.001f);
        assertEquals(0f, root.getTranslationX(), 0.001f);
        assertEquals(0f, root.getTranslationY(), 0.001f);
        // Forward navigation slides sideways only, staying
        // fully opaque.
        setField(activity, "pendingTransition", 1);
        android.widget.LinearLayout forward =
                new android.widget.LinearLayout(activity);
        activity.setContentViewWithInsets(forward);
        assertEquals(1f, forward.getAlpha(), 0.001f);
        assertEquals(0f, forward.getTranslationY(), 0.001f);
        org.junit.Assert.assertTrue(
                forward.getTranslationX() > 0f);
        // No pending transition: root stays fully opaque.
        android.widget.LinearLayout still =
                new android.widget.LinearLayout(activity);
        activity.setContentViewWithInsets(still);
        assertEquals(1f, still.getAlpha(), 0.001f);
        assertEquals(0f, still.getTranslationY(), 0.001f);
    }


    // Notification reply (2026-12-25 "通知送信はできないね"):
    // the NoDisplay reply activity must finish() inside
    // onCreate. Finishing after an async post crashes the
    // process at onResume ("did not call finish() prior to
    // onResume() completing"), killing the post and the
    // resident poll loop. The typed text must land in the
    // persisted outbox queue instead.
    private static void setField(Object target, String name,
            Object value) throws Exception {
        field(target, name).set(target, value);
    }

    private static void invoke(Object target, String name,
            int arg) throws Exception {
        java.lang.reflect.Method m = target.getClass()
                .getDeclaredMethod(name, int.class);
        m.setAccessible(true);
        m.invoke(target, arg);
    }

    private static GmailImap.Message mailMessage(String subject,
            String body) {
        GmailImap.Message message = new GmailImap.Message();
        message.subject = subject;
        message.body = body;
        return message;
    }

    private static long epoch(int year, int month, int day) {
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        cal.set(year, month - 1, day, 12, 0, 0);
        cal.set(java.util.Calendar.MILLISECOND, 0);
        return cal.getTimeInMillis();
    }

    @Test
    public void crashLogFormat() {
        // Crash record (2026-12-25 abnormal exit): class
        // chain + frames, no exception message (it can
        // carry user text).
        RuntimeException error = new RuntimeException(
                "secret body text",
                new IllegalStateException("inner secret"));
        String formatted = CrashLog.format(
                1_800_000_000_000L, "main", error);
        assertTrue(formatted.contains("[main]"));
        assertTrue(formatted.contains(
                "java.lang.RuntimeException"));
        assertTrue(formatted.contains(
                "java.lang.IllegalStateException"));
        assertFalse(formatted.contains("secret"));
        assertTrue(formatted.length() <= 2000);

        // Exit reasons bypassing the Java handler
        // (2026-12-26): readable name, flattened capped
        // system description.
        String exit = CrashLog.formatExit(
                1_800_000_000_000L, 3, 0, 400,
                "low memory\n  killer");
        assertTrue(exit.contains("low-memory"));
        assertTrue(exit.contains("(low memory killer)"));
        assertEquals("crash-native",
                CrashLog.reasonName(5));
        assertEquals("reason-99",
                CrashLog.reasonName(99));
        // Isolated-process reaps are not abnormal exits
        // (2026-12-26 23:43 "isolated not needed").
        assertFalse(CrashLog.isReportableExit(13,
                "com.tarematsu.news:isolated",
                "com.tarematsu.news", "isolated not needed"));
        assertFalse(CrashLog.isReportableExit(13,
                "com.tarematsu.news", "com.tarematsu.news",
                "isolated not needed"));
        assertFalse(CrashLog.isReportableExit(16,
                "com.tarematsu.news", "com.tarematsu.news",
                null));
        assertTrue(CrashLog.isReportableExit(3,
                "com.tarematsu.news", "com.tarematsu.news",
                "low memory"));

    }

    @Test
    public void aiNewsDigestRows() throws Exception {
        // AI category rows arrive complete: rank title,
        // summary body with source links, no comments.
        org.json.JSONObject payload = new org.json.JSONObject(
                "{\"items\":[{\"rank\":1,\"title\":\"話題\","
                + "\"summary\":\"要約本文\",\"outlets\":3,"
                + "\"articles\":5,\"newest\":1766700000,"
                + "\"sources\":[{\"outlet\":\"NHK\","
                + "\"title\":\"元記事\","
                + "\"url\":\"https://example.com/a\","
                + "\"epoch\":1766700000}]}]}");
        java.util.List<org.json.JSONObject> rows =
                NewsStore.parseAiNewsDigest(payload);
        assertEquals(1, rows.size());
        assertEquals("1位 話題", rows.get(0).optString("title"));
        assertEquals("AI", rows.get(0).optString("category"));
        assertTrue(rows.get(0).optString("body")
                .contains("要約本文"));
        assertTrue(rows.get(0).optString("body")
                .contains("https://example.com/a"));
        assertTrue(rows.get(0).optBoolean("commentsDisabled"));
    }

    @Test
    public void voicePrefToggleIndependentOfGate() {
        // 2027-01-02: on 4G the settings toggle was
        // OFF-fixed because it flipped the gated
        // voiceEnabled(). The raw pref must flip
        // regardless of the speech gate.
        android.content.Context ctx =
                RuntimeEnvironment.getApplication();
        boolean before = FelisInbox.voicePrefEnabled(ctx);
        try {
            FelisInbox.setVoiceEnabled(ctx, false);
            assertFalse(FelisInbox.voicePrefEnabled(ctx));
            FelisInbox.setVoiceEnabled(ctx, true);
            assertTrue(FelisInbox.voicePrefEnabled(ctx));
        } finally {
            FelisInbox.setVoiceEnabled(ctx, before);
        }
    }

    @Test
    public void xxxOpenSilencesAutoVoice() {
        // XXX open: no automatic speech (2026-12-26);
        // closing XXX restores the previous gate result.
        android.content.Context ctx =
                RuntimeEnvironment.getApplication();
        boolean before = FelisInbox.voiceEnabled(ctx);
        try {
            FelisInbox.setXxxOpen(true);
            assertFalse(FelisInbox.voiceEnabled(ctx));
        } finally {
            FelisInbox.setXxxOpen(false);
        }
        assertEquals(before, FelisInbox.voiceEnabled(ctx));
    }
}
