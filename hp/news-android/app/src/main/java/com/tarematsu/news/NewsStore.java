package com.tarematsu.news;

import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.location.Location;
import android.location.LocationManager;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Yahoo!ニュース top-picks RSS + article pages, cached to local storage
 * for offline viewing. Articles older than 30 days (or beyond 300 items)
 * and their images are deleted on refresh.
 *
 * Comments: the top {@link #PREFETCH_COMMENTS} recommended-order comments
 * are prefetched per article (10 per page, so up to 5 pages), together
 * with the total comment count when the page exposes it. More comments
 * can be fetched on demand via {@link #fetchMoreComments}.
 */
final class NewsStore {
    /**
     * Category name -> RSS path under https://news.yahoo.co.jp/rss/,
     * plus the ヤフコメランキング slug under /ranking/comment/.
     * The category RSS alone is newest-first wire copy, so the
     * high-comment topical articles the original app surfaces were
     * often missing; the comment ranking (件/時 velocity) is merged
     * into the candidate pool for every category. 主要 uses the
     * overall ranking (top-picks RSS carries only ~8 items).
     */
    // Yahoo! is 主要 only; the former genre categories
    // (国内/経済/国際/科学/エンタメ) were removed, so their
    // cached articles are pruned and they leave auto-refresh.
    static final String[][] CATEGORIES = {
        {"主要", "topics/top-picks.xml", ""},
    };
    static final String DEFAULT_CATEGORY = "主要";
    /**
     * Non-Yahoo sources, switched from the bottom tab bar. Each is
     * stored under its own category key so the existing cache,
     * offline list, pull-to-refresh and Wi-Fi auto-refresh
     * machinery applies unchanged. Yahoo categories above stay
     * inside the Yahoo! tab.
     */
    // ニュース is Yahoo! only (2026-12-28): the former
    // external news sources are gone, so their caches are
    // pruned and they leave auto-refresh.
    static final String[] EXTERNAL_SOURCES = {
        "資産", "メール", "天気",
    };

    /**
     * Feed definitions per external source: {label, fetch parameter}.
     * The first entry keeps the legacy bare-source store key
     * (existing cache carries over); any further entries are stored
     * under "source:label" keys. Inside ニュース every service
     * shows a single feed with no subcategory row (Yahoo! is
     * 主要 only): 5chまとめ (総合), Qiita (人気), Zenn (Tech),
     * Togetter (注目), 匿名はてな (人気＋注目), Gigazine (新着),
     * デイリーポータルZ (新着) and NHK特集 (深掘りコンテンツ)
     * each expose their single representative feed. 資産 keeps
     * its own category row. メール is a single 受信トレイ store:
     * 未読 is a display filter over it (MainActivity), not a
     * second synced/encrypted copy of the same bodies.
     */
    static final String[][][] SOURCE_CATEGORIES = {
        {{"資産", ""}, {"支出", "spent"},
         {"口座引き落とし", "payments"}, {"株価", "market"}},
        {{"受信トレイ", ""}},
        {{"天気", ""}},
    };

    /**
     * Store key of the former 未読 category. No longer a
     * category: pruneRemovedCategories deletes its file/meta
     * on upgrade, and clearMailArticles deletes it on account
     * switch/delete even if that prune has not run yet, so
     * the old account's bodies never survive either path.
     */
    static final String LEGACY_MAIL_UNREAD_KEY = "メール:未読";

    /** Category labels for a bottom-tab source (Yahoo! excluded). */
    static String[] sourceCategoryLabels(String source) {
        for (int i = 0; i < EXTERNAL_SOURCES.length; i++) {
            if (EXTERNAL_SOURCES[i].equals(source)) {
                String[] labels =
                        new String[SOURCE_CATEGORIES[i].length];
                for (int j = 0; j < labels.length; j++) {
                    labels[j] = SOURCE_CATEGORIES[i][j][0];
                }
                return labels;
            }
        }
        return new String[0];
    }

    /** Store key for a source subcategory (first = legacy key).
     * 家計簿 categories 支出 / 口座引き落とし keep their
     * pre-rename keys (資産:使った額 / 資産:支払い管理) so
     * the encrypted cache survives the rename. */
    static String sourceCategoryKey(String source, String label) {
        String[] labels = sourceCategoryLabels(source);
        if (labels.length == 0 || labels[0].equals(label)) {
            return source;
        }
        if ("資産".equals(source) && "支出".equals(label)) {
            return "資産:使った額";
        }
        if ("資産".equals(source)
                && "口座引き落とし".equals(label)) {
            return "資産:支払い管理";
        }
        return source + ":" + label;
    }

    /** Bottom-tab source owning a store key. */
    static String sourceOfKey(String key) {
        int colon = key.indexOf(':');
        String head = colon > 0 ? key.substring(0, colon) : key;
        for (String source : EXTERNAL_SOURCES) {
            if (source.equals(head)) return source;
        }
        return key;
    }

    private static String sourceCategoryParam(String key) {
        String source = sourceOfKey(key);
        for (int i = 0; i < EXTERNAL_SOURCES.length; i++) {
            if (!EXTERNAL_SOURCES[i].equals(source)) continue;
            for (String[] entry : SOURCE_CATEGORIES[i]) {
                if (sourceCategoryKey(source, entry[0]).equals(key)) {
                    return entry[1];
                }
            }
        }
        return "";
    }

    static boolean isExternalSource(String category) {
        String source = sourceOfKey(category);
        for (String external : EXTERNAL_SOURCES) {
            if (external.equals(source)) {
                // Bare source or a defined subcategory key only;
                // removed subcategory keys are no longer external
                // feeds and get pruned from the cache.
                if (category.equals(source)) return true;
                for (String label : sourceCategoryLabels(source)) {
                    if (sourceCategoryKey(source, label)
                            .equals(category)) {
                        return true;
                    }
                }
                return false;
            }
        }
        return false;
    }
    private static final int MAX_ARTICLES_PER_CATEGORY = 300;
    // Total across categories: 7 categories x 300 articles with bodies
    // and 50 comments each makes a store file too large to parse
    // reliably on device, which left the list blank. Keep the newest.
    private static final int MAX_ARTICLES_TOTAL = 1200;
    // Schema 3 splits the store per category (store/meta.json
    // + one file per category) so a cold start parses and
    // decrypts only the category being opened instead of the
    // whole 5-20MB articles.json. Schema 2 was that single
    // file; it is migrated on first use and then deleted.
    private static final int SCHEMA_VERSION = 3;
    // Bump when cleanBody / title / comment cleaning
    // changes: rows stamped below this are re-cleaned
    // once on load, stamped rows skip the regex passes.
    static final int CLEAN_VERSION = 1;
    private static final int LEGACY_SCHEMA_VERSION = 2;
    private static final long MAX_STORE_BYTES = 40L * 1024 * 1024;
    private static final int FETCH_ARTICLES = 35;
    private static final int FETCH_CATEGORY_ARTICLES = 25;
    // Candidates probed per refresh before ranking by comment count.
    // Category feeds carry ~50 items; only the top FETCH_* by comment
    // count get body+image+50 comments prefetched, the rest are kept
    // as count-only stubs (hidden from the list) so the next refresh
    // can rank them without re-probing.
    private static final int CANDIDATE_ARTICLES = 90;
    private static final long MAX_AGE_MS = 30L * 24 * 60 * 60 * 1000;
    /** Comments prefetched per article at refresh time (popular first). */
    static final int PREFETCH_COMMENTS = 50;
    /** Extra comments fetched per tap of the "コメント追加取得" button. */
    static final int MORE_COMMENTS = 50;
    private static final int COMMENTS_PER_PAGE = 10;
    // Replies: the comments page JSON only carries reply counts
    // (reply.comments is empty); the actual replies live in
    // userComment.reply.comments on each comment's permalink page
    // (verified live 2026-12-18, up to 10 embedded, newest first).
    // Prefetch replies for the top comments that have any, keeping
    // the most-empathized ones, so they expand offline.
    // Reply pages for the top comments only: each is a
    // full permalink page fetch, and 20 per new article
    // was over half the Yahoo enrich traffic. 10 keeps
    // the most-recommended threads offline; expanding a
    // later comment fetches on demand (fetchMoreComments).
    private static final int PREFETCH_REPLY_COMMENTS = 10;
    private static final int PREFETCH_REPLIES = 10;
    // Prefetch depth tiers: the ranked top 10 keep the full
    // 50 comments + replies for 10 comment threads; ranks
    // 11+ (still selected for body+image) prefetch only
    // 20 comments + replies for 5 threads. Comment pages
    // are ~45KB each, so the light tier saves 3 pages and
    // up to 5 reply permalink pages per lower article.
    // Articles already holding more keep everything (the
    // targets only gate further fetching, never truncate),
    // and promotion into the top 10 tops them up.
    static final int PREFETCH_FULL_RANK = 10;
    static final int PREFETCH_COMMENTS_LIGHT = 20;
    private static final int PREFETCH_REPLY_COMMENTS_LIGHT = 5;
    // External sources: the first 10 feed items enrich
    // fully; the rest fetch the body only (no hero image,
    // no Togetter extra pages / post images, no hatena
    // bookmark comments). Promotion into the top 10 on a
    // later refresh backfills the skipped pieces.
    static final int EXTERNAL_FULL_ENRICH = 10;

    /** Comment prefetch target for a 0-based display rank. */
    static int yahooCommentTarget(int rank) {
        return rank < PREFETCH_FULL_RANK
                ? PREFETCH_COMMENTS : PREFETCH_COMMENTS_LIGHT;
    }

    /** Reply-thread prefetch target for a 0-based rank. */
    static int yahooReplyTarget(int rank) {
        return rank < PREFETCH_FULL_RANK
                ? PREFETCH_REPLY_COMMENTS
                : PREFETCH_REPLY_COMMENTS_LIGHT;
    }

    /** True when an external feed index enriches fully. */
    static boolean externalFullEnrich(int index) {
        return index < EXTERNAL_FULL_ENRICH;
    }

    /**
     * True when a Togetter item fetched light (page 1 of a
     * multi-page matome) still owes its extra pages.
     * fetchedPages 0 = legacy cache from before tiering,
     * which always fetched up to 4 pages: not incomplete,
     * so no refetch storm on upgrade.
     */
    static boolean togetterPagesIncomplete(int fetchedPages,
            int totalPages) {
        return fetchedPages > 0
                && fetchedPages < Math.min(
                        Math.max(totalPages, 1), 4);
    }
    static final String UA =
            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 "
                    + "(KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";

    private static final String TAG = "NewsStore";
    // Yahoo answers in ~1-2s per request; a sequential refresh
    // (probes + enrich + 5 comment pages + reply pages per article)
    // took many minutes and often died mid-way with nothing saved.
    // A small pool keeps total time bounded without hammering.
    private static final int FETCH_THREADS = 3;
    private static final int FETCH_ATTEMPTS = 3;

    // Clock-skew allowance for timestamps written by another
    // clock (aggregation server, native PC, cloud). A stamp
    // further in the future than this is not "fresh forever":
    // freshness checks treat it as invalid (age unknown) and
    // stamps we persist are clamped to now, so a future-dated
    // value cannot pin itself fresh until real time catches up.
    static final long FUTURE_TIMESTAMP_SKEW_MS = 60L * 60 * 1000;

    /** True when {@code at} is implausibly far in the future. */
    static boolean isFutureTimestamp(long at, long now) {
        return at > now + FUTURE_TIMESTAMP_SKEW_MS;
    }

    /** Stamp clamped to now (small skew reads as just-now). */
    static long clampFutureTimestamp(long at, long now) {
        return Math.min(at, now);
    }

    /**
     * Timestamp usable for freshness math: 0 when missing or
     * implausibly future-dated, otherwise clamped to now.
     */
    static long saneTimestamp(long at, long now) {
        if (at <= 0 || isFutureTimestamp(at, now)) return 0;
        return Math.min(at, now);
    }

    private NewsStore() {}

    static File dir(Context context) {
        File dir = new File(context.getFilesDir(), "news");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    static File imageFile(Context context, String name) {
        return new File(new File(dir(context), "img"), name);
    }

    // ---- split store layout (schema 3) ----
    // news/store/meta.json        fetchedAt + per-category
    //                              counts/comments/bytes/hash
    // news/store/cat-<hash>.json  one category's articles
    //                              (sensitive rows encrypted
    //                              wrappers, as in schema 2)
    // Each file keeps a .bak hard link of its previous good
    // copy and a .corrupt quarantine slot, mirroring the old
    // single-file guarantees per category: one category's
    // torn write can no longer blank the others.
    private static File storeDir(Context context) {
        File dir = new File(dir(context), "store");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private static File metaFile(Context context) {
        return new File(storeDir(context), "meta.json");
    }

    private static File legacyStoreFile(Context context) {
        return new File(dir(context), "articles.json");
    }

    /** Deterministic per-category file (hash of the key, so
     *  Japanese names and ':' never reach the filesystem). */
    private static final java.util.Map<String, String>
            CATEGORY_FILE_NAMES =
            new java.util.concurrent.ConcurrentHashMap<>();

    private static File categoryFile(Context context,
            String category) {
        String name = CATEGORY_FILE_NAMES.computeIfAbsent(
                category, key -> "cat-"
                        + sha256Hex(key).substring(0, 32)
                        + ".json");
        return new File(storeDir(context), name);
    }

    private static String sha256Hex(String text) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(text.getBytes(
                            StandardCharsets.UTF_8));
            StringBuilder out = new StringBuilder();
            for (byte b : digest) {
                out.append(String.format(Locale.ROOT,
                        "%02x", b & 0xff));
            }
            return out.toString();
        } catch (Exception e) {
            return Integer.toHexString(text.hashCode());
        }
    }

    /** Hash of the plaintext articles JSON, retrying while
     *  a straggler mutates shared article objects. */
    private static String plainHash(JSONArray articles) {
        for (int attempt = 0; ; attempt++) {
            try {
                return sha256Hex(articles.toString());
            } catch (RuntimeException e) {
                if (attempt >= 4) return "";
                try {
                    Thread.sleep(50L * (attempt + 1));
                } catch (InterruptedException ignored) {
                }
            }
        }
    }

    /** Every store key this version knows (主要 + external
     *  source categories). */
    private static List<String> knownCategories() {
        List<String> keys = new ArrayList<>();
        keys.add(DEFAULT_CATEGORY);
        for (String source : EXTERNAL_SOURCES) {
            for (String label : sourceCategoryLabels(source)) {
                keys.add(sourceCategoryKey(source, label));
            }
        }
        return keys;
    }

    private static long fileStamp(File file) {
        long modified = file.lastModified();
        if (modified == 0) return 0;
        return modified * 31 + file.length();
    }

    /** Cheap change stamp for one category's store file
     *  (mtime+size, plus meta for the fetch stamp). Lets the
     *  UI skip re-parsing on a category switch when nothing
     *  was written since the rows in memory were parsed, and
     *  a write to another category no longer invalidates
     *  this one. 0 when absent. */
    static long storeStamp(Context context, String category) {
        long stamp = fileStamp(categoryFile(context, category));
        if (stamp == 0) {
            // Not migrated yet: the legacy file is the store.
            return fileStamp(legacyStoreFile(context));
        }
        // Category file only: meta changes on every category
        // write and would invalidate every cached category.
        return stamp;
    }

    // Per-category refresh locks: fetch/enrich (network,
    // minutes) runs under only its own category's lock, so
    // a background news refresh no longer blocks a manual
    // mail refresh behind the class lock. The class lock
    // now covers only the final merge+write
    // (writeCategoryMerged reloads the store there, so
    // categories written meanwhile are preserved).
    private static final java.util.concurrent.ConcurrentHashMap<
            String, Object> REFRESH_LOCKS =
            new java.util.concurrent.ConcurrentHashMap<>();

    private static Object refreshLock(String category) {
        return REFRESH_LOCKS.computeIfAbsent(
                category, k -> new Object());
    }

    // Snapshot + card usage fetched for one 資産 view,
    // handed to refresh() on the same thread so the other
    // two views （資産/使った額/支払い管理） can be written
    // from the same fetch instead of each downloading the
    // identical snapshot (aggregation changes twice a
    // day; the three keys each refreshed per sync cycle
    // meant 3x snapshot + 3x card downloads and parses).
    private static final ThreadLocal<JSONObject[]>
            ASSET_SNAPSHOT_HOLDER = new ThreadLocal<>();

    // Bumped when cached mail is cleared (account
    // switch/delete): a mail refresh that started before
    // the clear must not write the old account's rows back.
    private static volatile long mailClearGeneration;

    // load/lastFetch are deliberately NOT synchronized: the UI
    // thread reads the cache on every category tap, and
    // blocking there froze the list mid-layout and swallowed
    // taps. Reads are safe unlocked because writeStore
    // replaces the file atomically.
    static JSONArray load(Context context) {
        return load(context, DEFAULT_CATEGORY);
    }

    /** Remove every cached mail row (account switch/delete:
     *  bodies must not survive the account). With the split
     *  store this is just deleting the mail category files
     *  (main + .bak + .corrupt) and their meta entries; no
     *  other category is parsed or rewritten. */
    static void clearMailArticles(Context context) {
        mailClearGeneration++;
        synchronized (NewsStore.class) {
            try {
                ensureMigratedLocked(context);
                JSONObject meta = loadMeta(context);
                boolean metaChanged = false;
                List<String> mailKeys = knownCategories();
                mailKeys.add(LEGACY_MAIL_UNREAD_KEY);
                for (String key : mailKeys) {
                    if (!"メール".equals(sourceOfKey(key))) {
                        continue;
                    }
                    File file = categoryFile(context, key);
                    file.delete();
                    new File(file.getPath() + ".bak").delete();
                    new File(file.getPath() + ".corrupt")
                            .delete();
                    if (metaCategories(meta).remove(key)
                            != null) {
                        metaChanged = true;
                    }
                    if (fetchedAtByCategory(meta).remove(key)
                            != null) {
                        metaChanged = true;
                    }
                }
                if (metaChanged) writeMeta(context, meta);
                // A legacy single file that could not be
                // migrated yet may still hold the old
                // account's mail: strip it the old way.
                if (legacyStoreFile(context).exists()) {
                    JSONObject root = parseLegacyStore(
                            legacyStoreFile(context));
                    if (root != null) {
                        JSONArray all =
                                root.optJSONArray("articles");
                        JSONArray kept = new JSONArray();
                        if (all != null) {
                            for (int i = 0; i < all.length();
                                    i++) {
                                JSONObject article =
                                        all.optJSONObject(i);
                                if (article == null) continue;
                                if ("メール".equals(sourceOfKey(
                                        categoryOf(article)))) {
                                    continue;
                                }
                                kept.put(article);
                            }
                        }
                        JSONObject fetched =
                                fetchedAtByCategory(root);
                        List<String> keys = new ArrayList<>();
                        Iterator<String> it = fetched.keys();
                        while (it.hasNext()) keys.add(it.next());
                        for (String key : keys) {
                            if ("メール".equals(
                                    sourceOfKey(key))) {
                                fetched.remove(key);
                            }
                        }
                        writeLegacyStore(context, kept, fetched);
                        File dir = dir(context);
                        new File(dir, "articles.json.bak")
                                .delete();
                        new File(dir, "articles.json.corrupt")
                                .delete();
                    }
                }
            } catch (Exception ignored) {
            }
        }
    }

    /** Cached articles for one category (legacy entries count as 主要). */
    static JSONArray load(Context context, String category) {
        return loadFromArticles(
                loadCategoryArticles(context, category),
                category);
    }

    private static JSONArray loadFromArticles(JSONArray all,
            String category) {
        if (all == null) return new JSONArray();
        // Latest first, then the cached tail continuing below:
        // dedupe by URL and sort newest-first regardless of store order.
        List<JSONObject> merged = new ArrayList<>();
        Set<String> seenUrls = new HashSet<>();
        long now = System.currentTimeMillis();
        for (int i = 0; i < all.length(); i++) {
            JSONObject article = all.optJSONObject(i);
            if (article == null || !category.equals(categoryOf(article))) {
                continue;
            }
            if (article.optBoolean("stub", false)) continue;
            // Legacy cached debt rows (marketOrder 1000+) are no
            // longer listed below the dashboard: debts live in
            // 口座別一覧, whose rows open the repayment detail.
            if ("資産".equals(sourceOfKey(category))
                    && article.optInt("marketOrder", 0) >= 1000) {
                continue;
            }
            long fetchedAt = article.optLong("fetchedAt", 0);
            if (fetchedAt > 0 && now - fetchedAt > MAX_AGE_MS) continue;
            String url = article.optString("url");
            if (!url.isEmpty() && !seenUrls.add(url)) continue;
            if (needsCleaning(article, category)) {
                cleanCachedTitle(article);
            }
            merged.add(article);
        }
        sortForDisplay(merged, now);
        JSONArray articles = new JSONArray();
        for (JSONObject article : merged) articles.put(article);
        // Clean boilerplate out of articles cached by older
        // versions, once: stamped rows (cleanVersion) and
        // generated bodies (資産/天気/メール) skip every
        // regex pass. In memory only on this read path;
        // refresh() persists the stamp.
        for (int i = 0; i < articles.length(); i++) {
            JSONObject article = articles.optJSONObject(i);
            if (article != null) {
                cleanArticle(article, category);
            }
        }
        return articles;
    }


    /** Generated bodies carry no page boilerplate. */
    static boolean needsCleaning(JSONObject article,
            String category) {
        String source = sourceOfKey(category);
        if ("資産".equals(source) || "天気".equals(source)
                || "メール".equals(source)) {
            return false;
        }
        return article.optInt("cleanVersion", 0)
                < CLEAN_VERSION;
    }

    /**
     * One-time cleaning of a cached/fetched article:
     * title noise, mismatched comments, body boilerplate
     * (plus 5ch/Togetter extras), then stamp so later
     * loads skip it entirely.
     */
    static void cleanArticle(JSONObject article,
            String category) {
        if (article == null
                || !needsCleaning(article, category)) {
            return;
        }
        cleanCachedTitle(article);
        dropMismatchedComments(article);
        String body = article.optString("body");
        String cleaned = cleanBody(body);
        String source = sourceOfKey(category);
        if ("5chまとめ".equals(source)) {
            cleaned = cleanMatomeText(cleaned);
        }
        if ("Togetter".equals(source)) {
            cleaned = cleanTogetterText(cleaned);
            JSONArray posts = article.optJSONArray("posts");
            if (posts != null) {
                for (int k = 0; k < posts.length(); k++) {
                    JSONObject post = posts.optJSONObject(k);
                    if (post == null) continue;
                    String text = post.optString("text");
                    String clean = cleanTogetterText(text);
                    if (!clean.equals(text)) {
                        try {
                            post.put("text", clean);
                        } catch (Exception ignored) {
                        }
                    }
                }
            }
        }
        try {
            if (!cleaned.equals(body)) {
                article.put("body", cleaned);
            }
            article.put("cleanVersion", CLEAN_VERSION);
        } catch (Exception ignored) {
        }
    }

    /**
     * Articles + last-fetch time for one category. Only that
     * category's file is parsed (and, for 資産/メール, only
     * its rows decrypted); the fetch stamp comes from the
     * tiny meta file.
     */
    static JSONObject loadCategory(Context context, String category) {
        if (isAssetCategory(category)) {
            ensureAssetCacheGeneration(context);
        }
        JSONObject meta = loadMeta(context);
        JSONObject out = new JSONObject();
        try {
            JSONArray articles;
            if ("メール".equals(sourceOfKey(category))) {
                // The IMAP inbox cache and the store category
                // hold the same newest-100 snapshot (the store
                // copy is written from the cache at refresh,
                // and notification prefetch only makes the
                // cache newer). When the cache covers the
                // stored count, parsing + decrypting the 100
                // store rows just to union them under the
                // cache rows was the mail list's main load
                // cost, so serve the cache rows directly.
                // A short/empty cache (corrupt, cleared)
                // falls back to the store union below.
                JSONArray cachedOnly = mergeCachedMail(
                        context, new JSONArray());
                JSONObject entry = metaCategories(meta)
                        .optJSONObject(category);
                int storedCount = entry == null ? 0
                        : entry.optInt("count", 0);
                if (cachedOnly.length() > 0
                        && cachedOnly.length() >= storedCount) {
                    articles = cachedOnly;
                } else {
                    articles = mergeCachedMail(context,
                            loadFromArticles(
                                    loadCategoryArticles(
                                            context, category),
                                    category));
                }
            } else {
                articles = loadFromArticles(
                        loadCategoryArticles(context, category),
                        category);
            }
            out.put("articles", articles);
            long at = fetchedAtByCategory(meta)
                    .optLong(category, 0);
            // Future stamps clamp to now for display/freshness.
            out.put("fetchedAt", clampFutureTimestamp(
                    at, System.currentTimeMillis()));
            JSONObject error = refreshErrors(context)
                    .optJSONObject(category);
            if (error != null) {
                out.put("errorAt", clampFutureTimestamp(
                        error.optLong("at", 0),
                        System.currentTimeMillis()));
                out.put("error", error.optString("message"));
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    /** Newest first: publication time, then fetch time as tiebreak. */
    private static void sortNewestFirst(List<JSONObject> list) {
        Collections.sort(list, (a, b) -> {
            int ma = a.optInt("marketOrder", 0);
            int mb = b.optInt("marketOrder", 0);
            if (ma > 0 && mb > 0 && ma != mb) {
                return Integer.compare(ma, mb);
            }
            long pa = a.optLong("pubEpoch", 0);
            long pb = b.optLong("pubEpoch", 0);
            if (pa != pb) return Long.compare(pb, pa);
            return Long.compare(b.optLong("fetchedAt", 0),
                    a.optLong("fetchedAt", 0));
        });
    }

    /**
     * Topicality score balancing comment volume, comment velocity
     * (件/時 from the ranking, else count/age) and freshness, so a
     * fresh article gathering comments fast outranks an older viral
     * one, which still outranks fresh low-comment wire copy.
     */
    static double score(JSONObject article, long now) {
        int count = article.optInt("commentCount", 0);
        JSONArray comments = article.optJSONArray("comments");
        if (comments != null) count = Math.max(count, comments.length());
        long pub = article.optLong("pubEpoch", 0);
        double ageHours = pub > 0
                ? Math.max(0, (now - pub) / 3600000.0) : 24;
        double rate = article.optDouble("commentRate", 0);
        double velocity = rate > 0 ? rate : count / (ageHours + 2);
        return Math.log1p(count) * 10
                + Math.min(velocity, 500) / 10
                - Math.min(ageHours, 72) * 0.5;
    }

    /**
     * Ordering within the recent window: articles in the overall
     * ヤフコメランキング (総合ランキング, not the category ranking)
     * first, by their overall rank (1位 first — the rank number is
     * internal data, never part of the displayed title), so within
     * 国内 they appear as e.g. 5, 6, 12, 14位. Everything outside
     * the overall ranking follows by 新着×コメント数 composite.
     */
    static int compareByRankThenScore(JSONObject a, JSONObject b,
                                      long now) {
        int rankA = a.optInt("overallRank", 0);
        int rankB = b.optInt("overallRank", 0);
        if ((rankA > 0) != (rankB > 0)) return rankA > 0 ? -1 : 1;
        if (rankA > 0 && rankA != rankB) {
            return Integer.compare(rankA, rankB);
        }
        int byScore = Double.compare(score(b, now), score(a, now));
        if (byScore != 0) return byScore;
        return Long.compare(b.optLong("pubEpoch", 0),
                a.optLong("pubEpoch", 0));
    }

    /**
     * Older versions glued ranking-row noise onto the title:
     * the rank at the front ("2日銀、利上げ...",
     * "10“私的訓練”...", "131:00【速報】..." = 13位 + "1:00...")
     * and the publisher + date at the back
     * ("...37年ぶり共同通信12/18(金) 11:59",
     * "...15年間禁止 共同通信 12/18(金) 6:18"). Strip it back
     * off for articles known to come from a ranking page
     * (commentRate present) — but only where the noise is
     * unambiguous, because this also runs on enriched copies
     * whose title is the legitimate og:title. A headline that
     * itself starts with a time ("13:00【速報】...", "1:00...") or
     * a number ("3等陸曹...", "5G...", "3.11...") must survive:
     * a glued rank + time has 3-4 digits before the colon, a
     * plain time at most 2; a rank glued onto Japanese text is
     * only stripped when the trailing publisher/date noise (or
     * a matching overallRank) proves the title came from a
     * ranking row. The glued number was the category rank, not
     * the overall rank, so it is not kept as ordering data;
     * overallRank is (re)assigned on refresh.
     */
    static void cleanCachedTitle(JSONObject article) {
        article.remove("commentRank"); // legacy category-rank field
        if (article.optDouble("commentRate", 0) <= 0) return;
        String title = article.optString("title").trim();
        if (title.isEmpty()) return;
        String cleaned = title;

        // Trailing publisher + date noise. A M/d(E) H:mm suffix
        // never ends a legitimate headline, so its presence also
        // proves a glued leading rank.
        boolean rankingNoise = false;
        Matcher date = Pattern.compile(
                "\\s*\\d{1,2}/\\d{1,2}\\([日月火水木金土]\\)"
                        + "\\s*\\d{1,2}:\\d{2}\\s*$").matcher(cleaned);
        if (date.find()) {
            cleaned = cleaned.substring(0, date.start()).trim();
            rankingNoise = true;
            // Publisher glued (or spaced) before the date: drop
            // the known source, else the final space-separated
            // token (multi-word publishers keep their tail, but
            // the date at least is gone).
            String source = article.optString("source").trim();
            if (!source.isEmpty() && cleaned.endsWith(source)
                    && cleaned.length() > source.length()) {
                cleaned = cleaned.substring(
                        0, cleaned.length() - source.length()).trim();
            } else {
                int space = cleaned.lastIndexOf(' ');
                if (space > 0 && cleaned.length() - space <= 31) {
                    cleaned = cleaned.substring(0, space).trim();
                }
            }
        } else {
            // Date already stripped by an intermediate version,
            // publisher still glued on: only the known source
            // suffix is safe to remove, and only when a leading
            // rank is also present (see below) — handled there.
            String source = article.optString("source").trim();
            Matcher lead = Pattern.compile(
                    "^([1-9]\\d?)(?=[^\\d\\s:.%％])").matcher(cleaned);
            if (!source.isEmpty() && cleaned.endsWith(source)
                    && cleaned.length() > source.length() + 4
                    && lead.find()
                    && Integer.parseInt(lead.group(1)) <= 40) {
                cleaned = cleaned.substring(
                        0, cleaned.length() - source.length()).trim();
                rankingNoise = true;
            }
        }

        String rest = stripGluedRankTime(cleaned);
        if (rest != null) {
            cleaned = rest;
        } else {
            Matcher m = Pattern.compile(
                    "^([1-9]\\d?)(\\s*)(?=[^\\d\\s:.%％])")
                    .matcher(cleaned);
            if (m.find()) {
                int rank = Integer.parseInt(m.group(1));
                boolean quoteLed = "“〈「『【《".indexOf(
                        cleaned.charAt(m.end())) >= 0;
                boolean rankMatches = rank > 0 && rank <= 40
                        && rank == article.optInt("overallRank", 0);
                if (rank <= 40 && (quoteLed || rankingNoise
                        || rankMatches)) {
                    cleaned = cleaned.substring(m.end()).trim();
                }
            }
        }
        if (!cleaned.isEmpty() && !cleaned.equals(title)) {
            try {
                article.put("title", cleaned);
            } catch (Exception ignored) {
            }
        }
    }

    /**
     * "131:00【速報】..." (13位 + "1:00...") -> "1:00【速報】...".
     * Returns null unless 3-4 digits precede the colon and they
     * split into a rank (1-40) plus a valid time (hour 0-23 with
     * no leading zero, minute 00-59), so plain times like
     * "13:00..." / "1:00..." are never touched. Ambiguous splits
     * ("113:00" = 1位+"13:00" or 11位+"3:00") prefer the
     * 1-digit rank: a two-digit hour in a headline is far more
     * common than a one-digit one.
     */
    private static String stripGluedRankTime(String title) {
        Matcher m = Pattern.compile("^(\\d{3,4}):([0-5]\\d)(.*)$",
                Pattern.DOTALL).matcher(title);
        if (!m.matches()) return null;
        String digits = m.group(1);
        for (int rankLen = 1; rankLen <= 2; rankLen++) {
            String hour = digits.substring(rankLen);
            if (hour.length() > 1 && hour.startsWith("0")) continue;
            int rank = Integer.parseInt(digits.substring(0, rankLen));
            if (rank < 1 || rank > 40) continue;
            if (Integer.parseInt(hour) > 23) continue;
            return hour + ":" + m.group(2) + m.group(3);
        }
        return null;
    }

    static int commentTotal(JSONObject article) {
        int count = article.optInt("commentCount", 0);
        JSONArray comments = article.optJSONArray("comments");
        if (comments != null) count = Math.max(count, comments.length());
        return count;
    }

    /**
     * Display order for every category and source: articles from
     * the last 24h as a comment-count ranking (most comments
     * first, newest breaks ties; hero = #1), then the older
     * cached tail newest-first for the infinite scroll.
     */
    static void sortForDisplay(List<JSONObject> list, long now) {
        Collections.sort(list, (a, b) -> {
            int ma = a.optInt("marketOrder", 0);
            int mb = b.optInt("marketOrder", 0);
            if (ma > 0 && mb > 0 && ma != mb) {
                return Integer.compare(ma, mb);
            }
            long pa = a.optLong("pubEpoch", 0);
            long pb = b.optLong("pubEpoch", 0);
            boolean aRecent = pa > 0
                    && now - pa < 24L * 60 * 60 * 1000;
            boolean bRecent = pb > 0
                    && now - pb < 24L * 60 * 60 * 1000;
            if (aRecent != bRecent) return aRecent ? -1 : 1;
            if (aRecent) {
                int byCount = Integer.compare(
                        commentTotal(b), commentTotal(a));
                if (byCount != 0) return byCount;
            }
            if (pa != pb) return Long.compare(pb, pa);
            return Long.compare(b.optLong("fetchedAt", 0),
                    a.optLong("fetchedAt", 0));
        });
    }

    private static String categoryOf(JSONObject article) {
        String category = article.optString("category");
        return category.isEmpty() ? DEFAULT_CATEGORY : category;
    }

    static boolean isSupportedCategory(String category) {
        for (String[] entry : CATEGORIES) {
            if (entry[0].equals(category)) return true;
        }
        String source = sourceOfKey(category);
        for (String label : sourceCategoryLabels(source)) {
            if (sourceCategoryKey(source, label).equals(category)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Drops cached articles / fetch stamps of removed categories
     * (old Yahoo! genres and the former non-Yahoo! ニュース
     * subcategories) and their images. With the split store
     * this only deletes the removed categories' files and
     * meta entries; nothing is parsed. No-op when none.
     */
    static synchronized void pruneRemovedCategories(Context context)
            throws Exception {
        ensureMigratedLocked(context);
        JSONObject meta = loadMeta(context);
        boolean changed = false;
        List<String> removed = new ArrayList<>();
        Iterator<String> keys = metaCategories(meta).keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (!isSupportedCategory(key)) removed.add(key);
        }
        Iterator<String> stamps =
                fetchedAtByCategory(meta).keys();
        while (stamps.hasNext()) {
            String key = stamps.next();
            if (!isSupportedCategory(key)
                    && !removed.contains(key)) {
                removed.add(key);
            }
        }
        // The former 未読 store file may outlive its meta
        // entry (interrupted write); delete it by name too.
        if (!removed.contains(LEGACY_MAIL_UNREAD_KEY)) {
            File legacyUnread = categoryFile(context,
                    LEGACY_MAIL_UNREAD_KEY);
            if (legacyUnread.exists()
                    || new File(legacyUnread.getPath()
                            + ".bak").exists()
                    || new File(legacyUnread.getPath()
                            + ".corrupt").exists()) {
                removed.add(LEGACY_MAIL_UNREAD_KEY);
            }
        }
        for (String key : removed) {
            File file = categoryFile(context, key);
            file.delete();
            new File(file.getPath() + ".bak").delete();
            new File(file.getPath() + ".corrupt").delete();
            metaCategories(meta).remove(key);
            fetchedAtByCategory(meta).remove(key);
            changed = true;
        }
        if (!changed) return;
        writeMeta(context, meta);
        // Images only the removed categories referenced are
        // now unreferenced; pruneImages scans the remaining
        // category files for references.
        pruneImages(context, new JSONArray());
    }

    /**
     * Storage usage for the settings screen: store/image bytes and
     * cached article counts per category. Counts and comment
     * totals come from meta (recorded at write time), so this
     * no longer parses the store at all.
     */
    // ---- traffic accounting (settings データ使用量) ----
    // TrafficStats counters are per-uid since device boot
    // and cannot be reset, so the displayed 通信量 is a
    // baseline offset: current - baseline - excluded,
    // where excluded accumulates the private-viewing
    // sessions (entry/exit snapshots) so their traffic
    // never counts. First launch of this version baselines
    // at the then-current counters (a reset: everything
    // before, private traffic included, drops out). A
    // device reboot resets the counters, detected via
    // BOOT_COUNT (or counters moving backwards), and the
    // baseline/excluded are rebased then; traffic across
    // the reboot itself is not counted. Nothing here polls:
    // snapshots happen only on entry/exit, settings display,
    // reset, and launch.
    private static final String TRAFFIC_PREFS =
            "traffic-accounting";
    private static volatile boolean trafficSessionOpen;

    static int bootCount(Context context) {
        try {
            return android.provider.Settings.Global.getInt(
                    context.getContentResolver(),
                    android.provider.Settings.Global.BOOT_COUNT,
                    -1);
        } catch (Exception e) {
            return -1;
        }
    }

    private static long[] uidTraffic() {
        int uid = android.os.Process.myUid();
        return new long[] {
                android.net.TrafficStats.getUidRxBytes(uid),
                android.net.TrafficStats.getUidTxBytes(uid)};
    }

    /** Pure display math: never negative. */
    static long[] trafficDisplayValues(long rx, long tx,
            long baseRx, long baseTx,
            long excludedRx, long excludedTx) {
        return new long[] {
                Math.max(0, rx - baseRx - excludedRx),
                Math.max(0, tx - baseTx - excludedTx)};
    }

    /** True when the stored baseline cannot describe the
     *  current counters (first run, reboot, counter reset). */
    static boolean trafficNeedsRebase(long baseAt, int boot,
            int storedBoot, long rx, long tx,
            long baseRx, long baseTx) {
        if (baseAt <= 0) return true;
        if (boot >= 0 && storedBoot >= 0
                && boot != storedBoot) {
            return true;
        }
        return rx < baseRx || tx < baseTx;
    }

    private static android.content.SharedPreferences
            trafficPrefs(Context context) {
        return context.getSharedPreferences(TRAFFIC_PREFS,
                Context.MODE_PRIVATE);
    }

    private static void rebaseTraffic(Context context,
            long rx, long tx, int boot, long now) {
        trafficPrefs(context).edit()
                .putLong("baseRx", Math.max(0, rx))
                .putLong("baseTx", Math.max(0, tx))
                .putLong("baseAt", now)
                .putInt("boot", boot)
                .putLong("excludedRx", 0)
                .putLong("excludedTx", 0)
                .putLong("openRx", -1)
                .putLong("openTx", -1)
                .putLong("openAt", 0)
                .apply();
        trafficSessionOpen = false;
    }

    /**
     * Launch/display-time housekeeping: baseline on first
     * run, rebase after a reboot, and close a private
     * session left open by process death (its traffic up
     * to now stays excluded; the small non-private traffic
     * in between is the accepted error).
     */
    static void ensureTrafficBaseline(Context context) {
        long[] now = uidTraffic();
        if (now[0] < 0 || now[1] < 0) return;
        ensureTrafficBaseline(context, now[0], now[1],
                bootCount(context),
                System.currentTimeMillis());
    }

    static void ensureTrafficBaseline(Context context,
            long rx, long tx, int boot, long now) {
        android.content.SharedPreferences prefs =
                trafficPrefs(context);
        if (trafficNeedsRebase(prefs.getLong("baseAt", 0),
                boot, prefs.getInt("boot", -1), rx, tx,
                prefs.getLong("baseRx", 0),
                prefs.getLong("baseTx", 0))) {
            rebaseTraffic(context, rx, tx, boot, now);
            return;
        }
        long openRx = prefs.getLong("openRx", -1);
        if (openRx >= 0 && !trafficSessionOpen) {
            long openTx = prefs.getLong("openTx", -1);
            prefs.edit()
                    .putLong("excludedRx",
                            prefs.getLong("excludedRx", 0)
                                    + Math.max(0, rx - openRx))
                    .putLong("excludedTx",
                            prefs.getLong("excludedTx", 0)
                                    + Math.max(0, tx - openTx))
                    .putLong("openRx", -1)
                    .putLong("openTx", -1)
                    .putLong("openAt", 0)
                    .apply();
        }
    }

    static void notePrivateTrafficStart(Context context) {
        long[] now = uidTraffic();
        if (now[0] < 0 || now[1] < 0) return;
        notePrivateTrafficStart(context, now[0], now[1],
                bootCount(context),
                System.currentTimeMillis());
    }

    static void notePrivateTrafficStart(Context context,
            long rx, long tx, int boot, long now) {
        ensureTrafficBaseline(context, rx, tx, boot, now);
        trafficPrefs(context).edit()
                .putLong("openRx", rx)
                .putLong("openTx", tx)
                .putLong("openAt", now)
                .apply();
        trafficSessionOpen = true;
    }

    static void notePrivateTrafficEnd(Context context) {
        long[] now = uidTraffic();
        if (now[0] < 0 || now[1] < 0) {
            trafficSessionOpen = false;
            return;
        }
        notePrivateTrafficEnd(context, now[0], now[1]);
    }

    static void notePrivateTrafficEnd(Context context,
            long rx, long tx) {
        android.content.SharedPreferences prefs =
                trafficPrefs(context);
        long openRx = prefs.getLong("openRx", -1);
        trafficSessionOpen = false;
        if (openRx < 0) return;
        long openTx = prefs.getLong("openTx", -1);
        prefs.edit()
                .putLong("excludedRx",
                        prefs.getLong("excludedRx", 0)
                                + Math.max(0, rx - openRx))
                .putLong("excludedTx",
                        prefs.getLong("excludedTx", 0)
                                + Math.max(0, tx - openTx))
                .putLong("openRx", -1)
                .putLong("openTx", -1)
                .putLong("openAt", 0)
                .apply();
    }

    /** True while a private session is open in this
     *  process (background sync defers to it). A session
     *  left open by process death older than 6h is stale
     *  and does not block sync. */
    static boolean privateTrafficSessionOpen(
            Context context) {
        if (trafficSessionOpen) return true;
        android.content.SharedPreferences prefs =
                trafficPrefs(context);
        long openAt = prefs.getLong("openAt", 0);
        return prefs.getLong("openRx", -1) >= 0
                && openAt > 0
                && System.currentTimeMillis() - openAt
                        < 6L * 3600_000;
    }

    static void resetTraffic(Context context) {
        long[] now = uidTraffic();
        if (now[0] < 0 || now[1] < 0) return;
        rebaseTraffic(context, now[0], now[1],
                bootCount(context),
                System.currentTimeMillis());
    }

    /**
     * Display values {rx, tx, baseAt} for the settings
     * line, or null when TrafficStats is unsupported.
     * A session still open counts as excluded up to now,
     * so the figure never jumps when it closes.
     */
    static long[] trafficDisplay(Context context) {
        long[] now = uidTraffic();
        if (now[0] < 0 || now[1] < 0) return null;
        return trafficDisplay(context, now[0], now[1],
                bootCount(context),
                System.currentTimeMillis());
    }

    static long[] trafficDisplay(Context context,
            long rx, long tx, int boot, long now) {
        ensureTrafficBaseline(context, rx, tx, boot, now);
        android.content.SharedPreferences prefs =
                trafficPrefs(context);
        long excludedRx = prefs.getLong("excludedRx", 0);
        long excludedTx = prefs.getLong("excludedTx", 0);
        long openRx = prefs.getLong("openRx", -1);
        if (openRx >= 0) {
            excludedRx += Math.max(0, rx - openRx);
            excludedTx += Math.max(0,
                    tx - prefs.getLong("openTx", -1));
        }
        long[] values = trafficDisplayValues(rx, tx,
                prefs.getLong("baseRx", 0),
                prefs.getLong("baseTx", 0),
                excludedRx, excludedTx);
        return new long[] {values[0], values[1],
                prefs.getLong("baseAt", now)};
    }

    static JSONObject usageStats(Context context) throws Exception {
        ensureMigrated(context);
        JSONObject stats = new JSONObject();
        File newsDir = dir(context);
        long storeBytes = metaFile(context).length();
        long backupBytes = new File(
                metaFile(context).getPath() + ".bak").length();
        File[] storeFiles = storeDir(context).listFiles();
        if (storeFiles != null) {
            for (File file : storeFiles) {
                String name = file.getName();
                if (!name.startsWith("cat-")) continue;
                if (name.endsWith(".json")) {
                    storeBytes += file.length();
                } else if (name.endsWith(".json.bak")) {
                    backupBytes += file.length();
                }
            }
        }
        // An unmigrated legacy file still counts as store.
        storeBytes += legacyStoreFile(context).length();
        backupBytes += new File(newsDir,
                "articles.json.bak").length();
        stats.put("storeBytes", storeBytes);
        stats.put("backupBytes", backupBytes);
        long imageBytes = 0;
        int imageCount = 0;
        File[] images = new File(newsDir, "img").listFiles();
        if (images != null) {
            for (File image : images) {
                if (image.isFile()) {
                    imageBytes += image.length();
                    imageCount++;
                }
            }
        }
        stats.put("imageBytes", imageBytes);
        stats.put("imageCount", imageCount);
        stats.put("cacheDirBytes", dirBytes(context.getCacheDir()));
        JSONObject counts = new JSONObject();
        int total = 0;
        int comments = 0;
        JSONObject categories = metaCategories(loadMeta(context));
        Iterator<String> keys = categories.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            JSONObject entry = categories.optJSONObject(key);
            if (entry == null) continue;
            int count = entry.optInt("count", 0);
            counts.put(key, count);
            total += count;
            comments += entry.optInt("comments", 0);
        }
        stats.put("articleCounts", counts);
        stats.put("articleTotal", total);
        stats.put("commentTotal", comments);
        return stats;
    }

    private static long dirBytes(File dir) {
        if (dir == null || !dir.exists()) return 0;
        if (dir.isFile()) return dir.length();
        long total = 0;
        File[] children = dir.listFiles();
        if (children != null) {
            for (File child : children) total += dirBytes(child);
        }
        return total;
    }

    static long lastFetch(Context context) {
        return lastFetch(context, DEFAULT_CATEGORY);
    }

    static long lastFetch(Context context, String category) {
        return fetchedAtByCategory(loadMeta(context))
                .optLong(category, 0);
    }

    private static JSONObject fetchedAtByCategory(JSONObject root) {
        JSONObject map = root.optJSONObject("fetchedAtByCategory");
        if (map == null) {
            map = new JSONObject();
            try {
                root.put("fetchedAtByCategory", map);
            } catch (Exception ignored) {
            }
        }
        return map;
    }

    private static JSONObject metaCategories(JSONObject meta) {
        JSONObject map = meta.optJSONObject("categories");
        if (map == null) {
            map = new JSONObject();
            try {
                meta.put("categories", map);
            } catch (Exception ignored) {
            }
        }
        return map;
    }

    private static JSONObject emptyMeta() {
        JSONObject meta = new JSONObject();
        try {
            meta.put("schemaVersion", SCHEMA_VERSION);
            meta.put("fetchedAtByCategory", new JSONObject());
            meta.put("categories", new JSONObject());
        } catch (Exception ignored) {
        }
        return meta;
    }

    /** Parsed meta, or null when missing/corrupt/newer. */
    private static JSONObject parseMetaFile(File file) {
        try {
            if (!file.exists() || file.length() == 0
                    || file.length() > 4L * 1024 * 1024) {
                return null;
            }
            JSONObject meta = new JSONObject(new String(
                    readAll(new FileInputStream(file)),
                    StandardCharsets.UTF_8));
            if (meta.optInt("schemaVersion", 0)
                    > SCHEMA_VERSION) {
                newerSchemaStore = true;
                return null;
            }
            fetchedAtByCategory(meta);
            metaCategories(meta);
            return meta;
        } catch (Throwable e) {
            return null;
        }
    }

    /** Meta without triggering legacy migration (internal). */
    private static JSONObject loadMetaRaw(Context context) {
        JSONObject meta = parseMetaFile(metaFile(context));
        if (meta != null) return meta;
        File bak = new File(metaFile(context).getPath() + ".bak");
        JSONObject backup = parseMetaFile(bak);
        if (backup != null) {
            synchronized (NewsStore.class) {
                // Restore the previous good meta atomically.
                try {
                    File tmp = new File(storeDir(context),
                            "meta.json.restore."
                                    + uniqueTmpSuffix() + ".tmp");
                    java.nio.file.Files.copy(bak.toPath(),
                            tmp.toPath(),
                            java.nio.file.StandardCopyOption
                                    .REPLACE_EXISTING);
                    if (!tmp.renameTo(metaFile(context))) {
                        tmp.delete();
                    }
                } catch (Exception ignored) {
                }
            }
            return backup;
        }
        return emptyMeta();
    }

    /** Meta (fetch stamps + per-category counts). Migrates a
     *  legacy single-file store first when one is present. */
    private static JSONObject loadMeta(Context context) {
        ensureMigrated(context);
        return loadMetaRaw(context);
    }

    private static void writeMeta(Context context,
            JSONObject meta) throws Exception {
        try {
            meta.put("schemaVersion", SCHEMA_VERSION);
        } catch (Exception ignored) {
        }
        atomicReplace(metaFile(context),
                serializeStore(meta));
    }

    /**
     * One category's stored articles (plaintext shape;
     * sensitive rows decrypted). Only this category's file
     * is read. Corrupt/missing main file restores its .bak;
     * a newer-schema file is preserved and reads empty.
     */
    private static JSONArray loadCategoryArticles(
            Context context, String category) {
        ensureMigrated(context);
        if (isNewerSchemaStore(legacyStoreFile(context))) {
            newerSchemaStore = true;
            return new JSONArray();
        }
        File file = categoryFile(context, category);
        JSONArray articles = parseCategoryFile(file);
        if (articles != null) return articles;
        if (isNewerSchemaStore(file)) {
            newerSchemaStore = true;
            Log.w(TAG, "category store schema newer than "
                    + "this version; preserving it untouched");
            return new JSONArray();
        }
        synchronized (NewsStore.class) {
            JSONArray again = parseCategoryFile(file);
            if (again != null) return again;
            File bak = new File(file.getPath() + ".bak");
            JSONArray backup = parseCategoryFile(bak);
            if (backup != null) {
                Log.w(TAG, "category store unreadable; "
                        + "restored backup for " + category);
                try {
                    File tmp = new File(storeDir(context),
                            file.getName() + ".restore."
                                    + uniqueTmpSuffix() + ".tmp");
                    java.nio.file.Files.copy(bak.toPath(),
                            tmp.toPath(),
                            java.nio.file.StandardCopyOption
                                    .REPLACE_EXISTING);
                    if (!tmp.renameTo(file)) tmp.delete();
                } catch (Exception ignored) {
                }
                return backup;
            }
            if (file.exists()) quarantine(file);
            // Unmigrated legacy store (migration aborted,
            // e.g. encryption unavailable): serve from it
            // rather than blanking the cache.
            JSONObject legacy = parseLegacyStore(
                    legacyStoreFile(context));
            if (legacy != null) {
                JSONArray all = legacy.optJSONArray("articles");
                JSONArray out = new JSONArray();
                if (all != null) {
                    for (int i = 0; i < all.length(); i++) {
                        JSONObject article =
                                all.optJSONObject(i);
                        if (article != null && category.equals(
                                categoryOf(article))) {
                            out.put(article);
                        }
                    }
                }
                return out;
            }
            return new JSONArray();
        }
    }

    /** Parsed+decrypted articles of a category file, or
     *  null when missing/oversized/corrupt/newer-schema. */
    private static JSONArray parseCategoryFile(File file) {
        try {
            if (!file.exists() || file.length() == 0
                    || file.length() > MAX_STORE_BYTES) {
                return null;
            }
            JSONObject root = new JSONObject(new String(
                    readAll(new FileInputStream(file)),
                    StandardCharsets.UTF_8));
            if (root.optInt("schemaVersion", 0)
                    > SCHEMA_VERSION) {
                newerSchemaStore = true;
                return null;
            }
            JSONArray articles = root.optJSONArray("articles");
            if (articles == null) return null;
            return decryptAssetArticles(articles,
                    ASSETS_CRYPTO);
        } catch (Throwable e) {
            return null;
        }
    }

    /**
     * Whole-store root assembled from the split files.
     * Only for rare background paths (full rewrite, image
     * reference clearing); display paths load one category.
     */
    private static JSONObject loadRoot(Context context) {
        ensureMigrated(context);
        JSONObject meta = loadMetaRaw(context);
        JSONArray all = new JSONArray();
        Iterator<String> keys = metaCategories(meta).keys();
        while (keys.hasNext()) {
            JSONArray articles = loadCategoryArticles(
                    context, keys.next());
            for (int i = 0; i < articles.length(); i++) {
                all.put(articles.opt(i));
            }
        }
        if (all.length() == 0) {
            JSONObject legacy = parseLegacyStore(
                    legacyStoreFile(context));
            if (legacy != null) return legacy;
        }
        JSONObject root = new JSONObject();
        try {
            root.put("schemaVersion", SCHEMA_VERSION);
            root.put("fetchedAt", fetchedAtByCategory(meta)
                    .optLong(DEFAULT_CATEGORY, 0));
            root.put("fetchedAtByCategory",
                    fetchedAtByCategory(meta));
            root.put("articles", all);
        } catch (Exception ignored) {
        }
        return root;
    }

    /** Parsed legacy single-file store (decrypted), or null. */
    private static JSONObject parseLegacyStore(File file) {
        try {
            if (!file.exists() || file.length() == 0
                    || file.length() > MAX_STORE_BYTES) {
                return null;
            }
            JSONObject root = new JSONObject(new String(
                    readAll(new FileInputStream(file)),
                    StandardCharsets.UTF_8));
            if (root.optInt("schemaVersion", 0)
                    > SCHEMA_VERSION) {
                newerSchemaStore = true;
                return null;
            }
            JSONArray articles = root.optJSONArray("articles");
            if (articles == null) return null;
            root.put("articles", decryptAssetArticles(
                    articles, ASSETS_CRYPTO));
            if (!root.has("fetchedAtByCategory")) {
                JSONObject fetched = new JSONObject();
                long at = root.optLong("fetchedAt", 0);
                if (at > 0) fetched.put(DEFAULT_CATEGORY, at);
                root.put("fetchedAtByCategory", fetched);
            }
            return root;
        } catch (Throwable e) {
            return null;
        }
    }

    private static void ensureMigrated(Context context) {
        if (!legacyStoreFile(context).exists()
                && (metaFile(context).exists()
                        || !new File(dir(context),
                                "articles.json.bak").exists())) {
            return;
        }
        synchronized (NewsStore.class) {
            ensureMigratedLocked(context);
        }
    }

    /**
     * Split a legacy articles.json into per-category files.
     * Sensitive rows already stored as encrypted wrappers
     * keep their ciphertext (no decrypt/re-encrypt);
     * plaintext sensitive rows are encrypted now, and if
     * encryption is unavailable the migration aborts with
     * the legacy file untouched for a later retry (never a
     * plaintext split file). When a split store already
     * exists (downgrade wrote a legacy file meanwhile), a
     * category is replaced only when the legacy fetch stamp
     * is at least as new. The legacy files are deleted only
     * after the split files and meta are written.
     */
    private static void ensureMigratedLocked(Context context) {
        File legacy = legacyStoreFile(context);
        File legacyBak = new File(dir(context),
                "articles.json.bak");
        File source = legacy.exists() ? legacy
                : (!metaFile(context).exists()
                        && legacyBak.exists() ? legacyBak
                        : null);
        if (source == null) return;
        if (isNewerSchemaStore(source)
                || isNewerSchemaStore(legacyBak)) {
            newerSchemaStore = true;
            Log.w(TAG, "legacy store schema newer than this "
                    + "version; preserving it untouched");
            return;
        }
        JSONObject root = null;
        try {
            if (source.length() > 0
                    && source.length() <= MAX_STORE_BYTES) {
                root = new JSONObject(new String(
                        readAll(new FileInputStream(source)),
                        StandardCharsets.UTF_8));
            }
        } catch (Throwable ignored) {
        }
        if (root == null
                || root.optJSONArray("articles") == null) {
            // Corrupt main: fall back to the backup copy.
            if (source == legacy && legacyBak.exists()
                    && !isNewerSchemaStore(legacyBak)) {
                try {
                    root = new JSONObject(new String(
                            readAll(new FileInputStream(
                                    legacyBak)),
                            StandardCharsets.UTF_8));
                } catch (Throwable ignored) {
                    root = null;
                }
            }
            if (root == null
                    || root.optJSONArray("articles") == null) {
                if (legacy.exists()) quarantine(legacy);
                return;
            }
        }
        if (root.optInt("schemaVersion", 0)
                > SCHEMA_VERSION) {
            newerSchemaStore = true;
            return;
        }
        JSONArray all = root.optJSONArray("articles");
        java.util.Map<String, JSONArray> byCategory =
                new java.util.LinkedHashMap<>();
        for (int i = 0; i < all.length(); i++) {
            JSONObject article = all.optJSONObject(i);
            if (article == null) continue;
            byCategory.computeIfAbsent(categoryOf(article),
                    k -> new JSONArray()).put(article);
        }
        JSONObject legacyFetched = fetchedAtByCategory(root);
        if (!root.has("fetchedAtByCategory")
                && root.optLong("fetchedAt", 0) > 0) {
            try {
                legacyFetched.put(DEFAULT_CATEGORY,
                        root.optLong("fetchedAt", 0));
            } catch (Exception ignored) {
            }
        }
        JSONObject meta = loadMetaRaw(context);
        JSONObject metaFetched = fetchedAtByCategory(meta);
        // Encrypt plaintext sensitive rows up front: any
        // failure aborts before a single split file is
        // written, leaving the legacy store as-is.
        java.util.Map<String, JSONArray> storedByCategory =
                new java.util.LinkedHashMap<>();
        try {
            for (java.util.Map.Entry<String, JSONArray> e
                    : byCategory.entrySet()) {
                storedByCategory.put(e.getKey(),
                        encryptAssetArticles(e.getValue(),
                                ASSETS_CRYPTO));
            }
        } catch (Exception e) {
            Log.w(TAG, "legacy store migration deferred: "
                    + "encryption unavailable");
            return;
        }
        try {
            for (java.util.Map.Entry<String, JSONArray> e
                    : storedByCategory.entrySet()) {
                String category = e.getKey();
                long legacyAt = legacyFetched
                        .optLong(category, 0);
                long metaAt = metaFetched
                        .optLong(category, 0);
                boolean present = metaCategories(meta)
                        .has(category)
                        && categoryFile(context, category)
                                .exists();
                if (present && legacyAt < metaAt) continue;
                JSONArray plain = byCategory.get(category);
                JSONArray stored = e.getValue();
                writeCategoryFile(context, category, stored);
                // Fresh migration has no previous file to
                // keep as backup; link the new file so a
                // later torn write still has a good copy.
                File file = categoryFile(context, category);
                File bak = new File(file.getPath() + ".bak");
                if (!bak.exists()) {
                    try {
                        java.nio.file.Files.createLink(
                                bak.toPath(), file.toPath());
                    } catch (Exception ignored) {
                    }
                }
                JSONObject entry = new JSONObject();
                entry.put("count", stored.length());
                entry.put("comments",
                        commentCountOf(plain));
                entry.put("bytes", file.length());
                // Plaintext hash only when the stored form
                // is the plaintext form (non-sensitive, or
                // sensitive rows we just encrypted from
                // plaintext); wrapper-carrying sensitive
                // categories get an empty hash so the next
                // full write rewrites them once.
                entry.put("hash", isSensitiveCategory(category)
                        && hasEncryptedWrapper(plain)
                        ? "" : plainHash(plain));
                metaCategories(meta).put(category, entry);
                if (legacyAt > metaAt) {
                    metaFetched.put(category, legacyAt);
                }
            }
            writeMeta(context, meta);
        } catch (Exception e) {
            Log.w(TAG, "legacy store migration failed: "
                    + shortError(e));
            return;
        }
        legacy.delete();
        legacyBak.delete();
        new File(dir(context), "articles.json.corrupt")
                .delete();
        Log.i(TAG, "legacy store split into "
                + storedByCategory.size() + " categories");
    }

    private static boolean hasEncryptedWrapper(
            JSONArray articles) {
        for (int i = 0; i < articles.length(); i++) {
            JSONObject article = articles.optJSONObject(i);
            if (article != null && article.has("enc")) {
                return true;
            }
        }
        return false;
    }

    private static int commentCountOf(JSONArray articles) {
        int comments = 0;
        for (int i = 0; i < articles.length(); i++) {
            JSONObject article = articles.optJSONObject(i);
            if (article == null) continue;
            JSONArray cached =
                    article.optJSONArray("comments");
            if (cached != null) comments += cached.length();
        }
        return comments;
    }

    // Set once a store/backup written by a newer app version
    // is seen (diagnostic state; write/prune guards re-check
    // the files directly so a re-upgrade is never blocked).
    private static volatile boolean newerSchemaStore;

    /**
     * True when the file is a newer-schema store. Cheap head
     * check first (writers put schemaVersion first, and this
     * runs before writes/prunes); full parse only when the
     * head carries no version.
     */
    private static boolean isNewerSchemaStore(File file) {
        try {
            if (!file.exists() || file.length() == 0
                    || file.length() > MAX_STORE_BYTES) {
                return false;
            }
            byte[] head = new byte[512];
            int read;
            try (FileInputStream in = new FileInputStream(file)) {
                read = in.read(head);
            }
            if (read > 0) {
                Matcher m = Pattern.compile(
                        "\"schemaVersion\"\\s*:\\s*(\\d+)")
                        .matcher(new String(head, 0, read,
                                StandardCharsets.UTF_8));
                if (m.find()) {
                    return Long.parseLong(m.group(1))
                            > SCHEMA_VERSION;
                }
            }
            JSONObject root = new JSONObject(new String(
                    readAll(new FileInputStream(file)),
                    StandardCharsets.UTF_8));
            return root.optInt("schemaVersion", 0)
                    > SCHEMA_VERSION
                    && (root.optJSONArray("articles") != null
                            || root.optJSONObject(
                                    "categories") != null);
        } catch (Throwable e) {
            return false;
        }
    }

    /**
     * True when a store file belongs to a newer app version;
     * checked before any write/prune that could destroy it.
     */
    private static boolean newerSchemaStorePresent(
            Context context) {
        File dir = dir(context);
        boolean present = isNewerSchemaStore(
                new File(dir, "articles.json"))
                || isNewerSchemaStore(
                        new File(dir, "articles.json.bak"))
                || isNewerSchemaStore(metaFile(context))
                || isNewerSchemaStore(new File(
                        metaFile(context).getPath() + ".bak"));
        if (present) newerSchemaStore = true;
        return present;
    }


    // ---- assets cache encryption ----
    // 資産 / 使った額 / 支払い管理 / 株価 rows hold balances,
    // debts, payment schedules and card details, and メール
    // rows hold subjects/senders/bodies, so inside the
    // split store each such article is stored only as
    // {category, pubEpoch, enc}: the full article JSON
    // AES-GCM encrypted under a Keystore key (KeystoreCrypto,
    // same scheme as the XXX novel / Kakuyomu caches,
    // separate alias). Category and timestamps stay
    // plaintext, like the other caches' fetch stamps.
    // Category loads decrypt transparently, so display and
    // sync behaviour are unchanged. The received cloud
    // payload cache uses the same alias via
    // loadSecret/saveSecret.
    private static final String ASSETS_KEYSTORE_ALIAS =
            "kurashi-assets";
    private static final KeystoreCrypto.Encryptor ASSETS_CRYPTO =
            KeystoreCrypto.forAlias(ASSETS_KEYSTORE_ALIAS);

    static boolean isAssetCategory(String category) {
        return "資産".equals(sourceOfKey(category));
    }

    /** Categories encrypted at rest inside the store:
     *  資産 (balances/debts/payments/card details) and
     *  メール (subjects/senders/bodies). */
    static boolean isSensitiveCategory(String category) {
        String source = sourceOfKey(category);
        return "資産".equals(source) || "メール".equals(source);
    }

    /**
     * Copy of the article list with every sensitive article
     * replaced by its encrypted wrapper. The caller's
     * objects are never mutated (they stay plaintext in
     * memory for display). Throws when encryption fails so
     * the caller can decide; never returns plaintext
     * sensitive rows as a fallback.
     */
    static JSONArray encryptAssetArticles(JSONArray articles,
            KeystoreCrypto.Encryptor crypto) throws Exception {
        JSONArray out = new JSONArray();
        for (int i = 0; i < articles.length(); i++) {
            JSONObject article = articles.optJSONObject(i);
            if (article == null
                    || !isSensitiveCategory(categoryOf(article))
                    || article.has("enc")) {
                out.put(articles.opt(i));
                continue;
            }
            JSONObject wrapped = new JSONObject();
            wrapped.put("category", categoryOf(article));
            wrapped.put("pubEpoch",
                    article.optLong("pubEpoch", 0));
            wrapped.put("enc", crypto.encrypt(article.toString()));
            out.put(wrapped);
        }
        return out;
    }

    /**
     * Inverse of encryptAssetArticles. Rows whose
     * ciphertext no longer decrypts (key invalidated) are
     * dropped: they are unrecoverable and the next refresh
     * refetches the snapshot from the cloud.
     */
    static JSONArray decryptAssetArticles(JSONArray articles,
            KeystoreCrypto.Encryptor crypto) {
        JSONArray out = new JSONArray();
        for (int i = 0; i < articles.length(); i++) {
            JSONObject article = articles.optJSONObject(i);
            if (article == null || !article.has("enc")
                    || !isSensitiveCategory(categoryOf(article))) {
                out.put(articles.opt(i));
                continue;
            }
            try {
                out.put(new JSONObject(crypto.decrypt(
                        article.optString("enc"))));
            } catch (Exception e) {
                Log.w(TAG, "sensitive cache row undecryptable; "
                        + "dropping it");
            }
        }
        return out;
    }

    /**
     * Erase pre-encryption plaintext sensitive data at app
     * launch. Called on the UI thread from onCreate, so it
     * must stay cheap: the old implementation fully parsed
     * articles.json AND its backup on every cold start just
     * to check for plaintext rows. Now the split migration
     * (which encrypts any plaintext sensitive rows and
     * deletes the legacy files) runs on a background thread;
     * the first category load joins it via ensureMigrated.
     * Once migrated, write paths always encrypt, so no
     * per-launch scan is needed at all.
     */
    static void migrateLegacyAssetStorage(Context context) {
        try {
            ensureAssetCacheGeneration(context);
            if (legacyStoreFile(context).exists()) {
                Context app = context.getApplicationContext();
                new Thread(() -> ensureMigrated(app),
                        "news-store-migrate").start();
            }
        } catch (Exception ignored) {
        }
    }

    /**
     * One-time invalidation of derived 家計簿 rows written
     * by versions with the on-device aggregation fallback
     * (card IMAP buffer / payment roll-forward, abolished
     * 2026-12-20): those rows mix device-computed amounts
     * into what looks like cloud data, and the payments
     * category carries no flag to tell them apart, so all
     * three asset views restart empty and refill from the
     * next cloud fetch (empty only until then). The old
     * buffer prefs (totals + parsed-mail cache) are wiped
     * with them.
     */
    static void ensureAssetCacheGeneration(Context context) {
        android.content.SharedPreferences prefs =
                context.getSharedPreferences("asset-cache",
                        Context.MODE_PRIVATE);
        if (prefs.getInt("generation", 0) >= 2) return;
        synchronized (NewsStore.class) {
            if (prefs.getInt("generation", 0) >= 2) return;
            context.getSharedPreferences("card-usage-buffer",
                    Context.MODE_PRIVATE).edit().clear().apply();
            boolean cleared = true;
            for (String key : new String[] {
                    "資産", "資産:spent", "資産:payments"}) {
                try {
                    cleared &= writeCategory(context, key,
                            new JSONArray(), 0L);
                } catch (Exception e) {
                    cleared = false;
                }
            }
            // A newer-schema store blocks writes; retry on
            // the next launch instead of marking it done.
            if (cleared) {
                prefs.edit().putInt("generation", 2).apply();
            }
        }
    }

    // Last refresh failure per category, kept in a tiny side file so
    // the status line can show it even though the (old) cache is
    // still displayed. Cleared on the next successful refresh.
    private static JSONObject refreshErrors(Context context) {
        try {
            File file = new File(dir(context), "refresh-errors.json");
            if (!file.exists()) return new JSONObject();
            return new JSONObject(new String(
                    readAll(new FileInputStream(file)),
                    StandardCharsets.UTF_8));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static final Object REFRESH_ERROR_LOCK = new Object();

    private static void recordRefreshError(Context context,
            String category, String message) {
        synchronized (REFRESH_ERROR_LOCK) {
        try {
            JSONObject errors = refreshErrors(context);
            if (message == null && !errors.has(category)) {
                return; // unchanged: no write + fsync
            }
            if (message != null) {
                JSONObject prev = errors.optJSONObject(category);
                if (prev != null && message.equals(
                        prev.optString("message"))
                        && System.currentTimeMillis()
                                - prev.optLong("at", 0)
                                < 60L * 60 * 1000) {
                    return; // same failure, fresh stamp
                }
            }
            if (message == null) {
                errors.remove(category);
            } else {
                JSONObject error = new JSONObject();
                error.put("at", System.currentTimeMillis());
                error.put("message", message);
                errors.put(category, error);
            }
            File tmp = new File(dir(context), "refresh-errors.json.tmp");
            try (FileOutputStream os = new FileOutputStream(tmp)) {
                os.write(errors.toString()
                        .getBytes(StandardCharsets.UTF_8));
                os.getFD().sync();
            }
            File file = new File(dir(context), "refresh-errors.json");
            if (!tmp.renameTo(file)) tmp.delete();
        } catch (Exception ignored) {
        }
        }
    }

    static String shortError(Throwable e) {
        String message = e.getMessage();
        if (message == null || message.isEmpty()) {
            message = e.getClass().getSimpleName();
        } else {
            message = e.getClass().getSimpleName() + ": " + message;
        }
        // Exception messages can embed full URLs (the weather
        // URL carries coordinates); logs and the persisted
        // refresh-errors file keep only scheme + host.
        message = message.replaceAll(
                "https?://([^/\\s]+)[^\\s]*", "https://$1/…");
        return message.length() > 80
                ? message.substring(0, 80) : message;
    }

    private static void quarantine(File file) {
        // A newer-schema store is preserved, never quarantined.
        if (isNewerSchemaStore(file)) {
            newerSchemaStore = true;
            return;
        }
        try {
            // Never delete the backup here: move the corrupt
            // main file aside under its own name.
            File aside = new File(file.getPath() + ".corrupt");
            if (aside.exists()) aside.delete();
            if (!file.renameTo(aside)) file.delete();
        } catch (Exception ignored) {
        }
    }

    /**
     * Atomically replace a store file, keeping the previous
     * good copy as <name>.bak (hard link when possible, so
     * no multi-MB copy per refresh). Unlocked readers never
     * see a partial file; a failed rename keeps the old
     * file untouched.
     */
    private static void atomicReplace(File file, byte[] payload)
            throws Exception {
        File parent = file.getParentFile();
        if (parent != null && !parent.exists()) {
            parent.mkdirs();
        }
        if (file.exists() && file.length() <= MAX_STORE_BYTES) {
            File bakTmp = new File(parent,
                    file.getName() + ".bak."
                            + uniqueTmpSuffix() + ".tmp");
            try {
                try {
                    java.nio.file.Files.createLink(
                            bakTmp.toPath(), file.toPath());
                } catch (Exception linkFailed) {
                    java.nio.file.Files.copy(file.toPath(),
                            bakTmp.toPath(),
                            java.nio.file.StandardCopyOption
                                    .REPLACE_EXISTING);
                }
                File bak = new File(file.getPath() + ".bak");
                if (!bakTmp.renameTo(bak)) bakTmp.delete();
            } catch (Exception ignored) {
            } finally {
                if (bakTmp.exists()) bakTmp.delete();
            }
        }
        File tmp = new File(parent,
                file.getName() + "." + uniqueTmpSuffix()
                        + ".tmp");
        try {
            try (FileOutputStream os =
                    new FileOutputStream(tmp)) {
                os.write(payload);
                os.getFD().sync();
            }
            if (!tmp.renameTo(file)) {
                tmp.delete();
                throw new java.io.IOException(
                        "store rename failed: "
                                + file.getName());
            }
        } finally {
            if (tmp.exists()) tmp.delete();
        }
    }

    /** Serialize one category file from its stored-form
     *  articles (sensitive rows already encrypted wrappers). */
    private static void writeCategoryFile(Context context,
            String category, JSONArray storedArticles)
            throws Exception {
        JSONObject root = new JSONObject();
        root.put("schemaVersion", SCHEMA_VERSION);
        root.put("category", category);
        root.put("articles", storedArticles);
        atomicReplace(categoryFile(context, category),
                serializeStore(root));
    }

    /**
     * Persist one category (plaintext articles in, sensitive
     * rows encrypted at rest) and its meta entry. Only this
     * category's file is rewritten. fetchedAt null keeps the
     * recorded stamp. Returns false when a newer-schema
     * store blocks the write (downgrade preservation).
     */
    private static boolean writeCategory(Context context,
            String category, JSONArray articles, Long fetchedAt)
            throws Exception {
        if (newerSchemaStorePresent(context)
                || isNewerSchemaStore(
                        categoryFile(context, category))) {
            Log.w(TAG, "writeCategory skipped: "
                    + "newer-schema store");
            return false;
        }
        // A runParallel straggler may still be mutating the
        // shared article objects; serializing concurrently
        // can tear the JSON or throw.
        awaitParallelStragglers(WRITE_STRAGGLER_WAIT_MS);
        synchronized (NewsStore.class) {
            ensureMigratedLocked(context);
            JSONObject meta = loadMetaRaw(context);
            writeCategoryLocked(context, category, articles,
                    fetchedAt, meta);
            writeMeta(context, meta);
            return true;
        }
    }

    /** writeCategory body under the class lock; updates the
     *  passed meta in place (caller writes it). */
    private static void writeCategoryLocked(Context context,
            String category, JSONArray articles, Long fetchedAt,
            JSONObject meta) throws Exception {
        JSONArray plain = articles;
        JSONArray stored;
        try {
            stored = encryptAssetArticles(plain, ASSETS_CRYPTO);
        } catch (Exception e) {
            // Never fall back to plaintext sensitive rows:
            // persist the rest without them (display keeps
            // the in-memory copy, next refresh retries).
            Log.w(TAG, "sensitive cache encryption failed; "
                    + "persisting without sensitive rows");
            plain = new JSONArray();
            for (int i = 0; i < articles.length(); i++) {
                JSONObject article = articles.optJSONObject(i);
                if (article != null && isSensitiveCategory(
                        categoryOf(article))) {
                    continue;
                }
                plain.put(articles.opt(i));
            }
            stored = plain;
        }
        // Never write a file the loader would reject as
        // oversized: drop the tail until it fits.
        while (true) {
            JSONObject root = new JSONObject();
            root.put("schemaVersion", SCHEMA_VERSION);
            root.put("category", category);
            root.put("articles", stored);
            byte[] payload = serializeStore(root);
            if (payload.length <= MAX_STORE_BYTES
                    || stored.length() == 0) {
                atomicReplace(
                        categoryFile(context, category),
                        payload);
                break;
            }
            int drop = Math.max(1, stored.length() / 10);
            JSONArray trimmedStored = new JSONArray();
            JSONArray trimmedPlain = new JSONArray();
            for (int i = 0; i < stored.length() - drop; i++) {
                trimmedStored.put(stored.opt(i));
                if (i < plain.length()) {
                    trimmedPlain.put(plain.opt(i));
                }
            }
            stored = trimmedStored;
            plain = trimmedPlain;
        }
        JSONObject entry = new JSONObject();
        entry.put("count", stored.length());
        entry.put("comments", commentCountOf(plain));
        entry.put("bytes",
                categoryFile(context, category).length());
        entry.put("hash", plainHash(plain));
        metaCategories(meta).put(category, entry);
        if (fetchedAt != null) {
            fetchedAtByCategory(meta).put(category,
                    fetchedAt.longValue());
        }
    }

    /**
     * Full-store rewrite (rare background paths): group by
     * category and rewrite only the category files whose
     * plaintext hash changed; categories absent from the
     * list are removed. This keeps the old writeStore
     * contract without rewriting every file.
     */
    private static void writeStore(Context context,
            JSONArray articles,
            JSONObject fetchedAtByCategory)
            throws Exception {
        if (newerSchemaStorePresent(context)) {
            Log.w(TAG, "writeStore skipped: newer-schema store");
            return;
        }
        awaitParallelStragglers(WRITE_STRAGGLER_WAIT_MS);
        synchronized (NewsStore.class) {
            ensureMigratedLocked(context);
            if (legacyStoreFile(context).exists()) {
                // Migration could not complete (encryption
                // unavailable): keep the legacy contract.
                writeLegacyStore(context, articles,
                        fetchedAtByCategory);
                return;
            }
            java.util.Map<String, JSONArray> byCategory =
                    new java.util.LinkedHashMap<>();
            for (int i = 0; i < articles.length(); i++) {
                JSONObject article = articles.optJSONObject(i);
                if (article == null) continue;
                byCategory.computeIfAbsent(
                        categoryOf(article),
                        k -> new JSONArray()).put(article);
            }
            JSONObject meta = loadMetaRaw(context);
            JSONObject categories = metaCategories(meta);
            List<String> existing = new ArrayList<>();
            Iterator<String> keys = categories.keys();
            while (keys.hasNext()) existing.add(keys.next());
            for (String key : existing) {
                if (!byCategory.containsKey(key)) {
                    // Keep .bak/.corrupt: if this category was
                    // absent because its file was corrupt at
                    // load time, the backup can still restore
                    // it on the next category load.
                    categoryFile(context, key).delete();
                    categories.remove(key);
                }
            }
            for (java.util.Map.Entry<String, JSONArray> e
                    : byCategory.entrySet()) {
                String category = e.getKey();
                JSONArray plain = e.getValue();
                JSONObject entry =
                        categories.optJSONObject(category);
                String hash = plainHash(plain);
                if (entry != null
                        && hash.equals(entry.optString("hash"))
                        && categoryFile(context, category)
                                .exists()) {
                    continue; // unchanged: keep file + bak
                }
                writeCategoryLocked(context, category, plain,
                        null, meta);
            }
            // Fetch stamps are the caller's full map.
            JSONObject fetched = new JSONObject();
            Iterator<String> stampKeys =
                    fetchedAtByCategory.keys();
            while (stampKeys.hasNext()) {
                String key = stampKeys.next();
                fetched.put(key,
                        fetchedAtByCategory.optLong(key, 0));
            }
            meta.put("fetchedAtByCategory", fetched);
            writeMeta(context, meta);
        }
    }

    /** Legacy single-file write, only while migration is
     *  blocked (encryption unavailable). Schema 2 shape,
     *  sensitive rows encrypted, never plaintext fallback. */
    private static void writeLegacyStore(Context context,
            JSONArray articles,
            JSONObject fetchedAtByCategory)
            throws Exception {
        JSONArray kept;
        try {
            kept = encryptAssetArticles(articles, ASSETS_CRYPTO);
        } catch (Exception e) {
            Log.w(TAG, "sensitive cache encryption failed; "
                    + "persisting without sensitive rows");
            kept = new JSONArray();
            for (int i = 0; i < articles.length(); i++) {
                JSONObject article = articles.optJSONObject(i);
                if (article != null && isSensitiveCategory(
                        categoryOf(article))) {
                    continue;
                }
                kept.put(articles.opt(i));
            }
        }
        byte[] payload;
        while (true) {
            JSONObject root = new JSONObject();
            root.put("schemaVersion", LEGACY_SCHEMA_VERSION);
            root.put("fetchedAt",
                    fetchedAtByCategory.optLong(
                            DEFAULT_CATEGORY, 0));
            root.put("fetchedAtByCategory", fetchedAtByCategory);
            root.put("articles", kept);
            payload = serializeStore(root);
            if (payload.length <= MAX_STORE_BYTES
                    || kept.length() == 0) {
                break;
            }
            int drop = Math.max(1, kept.length() / 10);
            JSONArray trimmed = new JSONArray();
            for (int i = 0; i < kept.length() - drop; i++) {
                trimmed.put(kept.opt(i));
            }
            kept = trimmed;
        }
        atomicReplace(legacyStoreFile(context), payload);
    }

    /** Unique suffix so concurrent writers never share a tmp. */
    private static String uniqueTmpSuffix() {
        return Thread.currentThread().getId() + "-"
                + System.nanoTime();
    }

    /**
     * Serializes a store object, retrying briefly when a
     * straggler task mutates a shared article object mid-walk
     * (JSONObject is not thread-safe; a concurrent put can
     * throw ConcurrentModificationException or tear output).
     */
    private static byte[] serializeStore(JSONObject root)
            throws Exception {
        for (int attempt = 0; ; attempt++) {
            try {
                return root.toString()
                        .getBytes(StandardCharsets.UTF_8);
            } catch (RuntimeException e) {
                if (attempt >= 4) throw e;
                Thread.sleep(50L * (attempt + 1));
            }
        }
    }

    /** Fetches RSS + article bodies/images/comments. Returns article count. */
    static int refresh(Context context) throws Exception {
        return refresh(context, DEFAULT_CATEGORY);
    }

    // Every category of every source auto-refreshes on the
    // user-selected cycle (1h / 3h / 6h / 12h / off, default 3h;
    // Wi-Fi/unmetered only, manual pull-to-refresh unaffected).
    // The whole app rides this one rotation: ニュース services,
    // 天気, 株価, 資産 / 使った額 / 支払い管理 (the 資産 keys) and
    // メール is a key below. The カクヨム
    // account lists + ランキング join from RefreshJobService
    // but refresh only once a day. (Mail IDLE realtime is
    // separate and
    // unchanged.) The background job tick is linked to the
    // rhythm (1h:30m, 3h:1h, 6h:2h, 12h:4h) and refreshes
    // the stalest few, sized so all categories are covered
    // within the selected cycle without fetching everything
    // at once (3 runs/cycle x batch 5 = 15 slots for the
    // current 15 keys; the 1h rhythm keeps 30m ticks x 8).
    // A category becomes due
    // shortly before the cycle ends, so in steady state it is
    // refreshed roughly once per cycle. Never-opened
    // subcategories are included (fetchedAt 0 = stalest), so
    // their cache is ready offline.
    static final int[] SYNC_CYCLE_OPTIONS_HOURS = {1, 3, 6, 12, 0};
    static final int DEFAULT_SYNC_CYCLE_HOURS = 3;
    static final String SYNC_CYCLE_PREF = "syncCycleHours";
    static final long AUTO_REFRESH_CYCLE_MS =
            DEFAULT_SYNC_CYCLE_HOURS * 60L * 60 * 1000;
    static final long BACKGROUND_JOB_INTERVAL_MS = 30L * 60 * 1000;
    static final long BACKGROUND_MIN_AGE_MS =
            AUTO_REFRESH_CYCLE_MS - BACKGROUND_JOB_INTERVAL_MS;
    // A failing category is retried at most hourly and does not
    // block the rotation behind it.
    static final long BACKGROUND_FAILURE_BACKOFF_MS = 60L * 60 * 1000;

    /** Only the offered rhythms are valid; anything else (old
     *  or corrupt prefs) falls back to the 3h default. 0 = off. */
    static int normalizeSyncCycleHours(int hours) {
        for (int option : SYNC_CYCLE_OPTIONS_HOURS) {
            if (hours == option) return hours;
        }
        return DEFAULT_SYNC_CYCLE_HOURS;
    }

    static int syncCycleHours(Context context) {
        if (context == null) return DEFAULT_SYNC_CYCLE_HOURS;
        try {
            return normalizeSyncCycleHours(context
                    .getSharedPreferences("news-ui",
                            Context.MODE_PRIVATE)
                    .getInt(SYNC_CYCLE_PREF,
                            DEFAULT_SYNC_CYCLE_HOURS));
        } catch (Exception e) {
            return DEFAULT_SYNC_CYCLE_HOURS;
        }
    }

    static long syncCycleMs(int hours) {
        return normalizeSyncCycleHours(hours) * 60L * 60 * 1000;
    }

    static long syncCycleMs(Context context) {
        return syncCycleMs(syncCycleHours(context));
    }

    /**
     * Cache age at which a category becomes due: shortly before
     * the cycle ends (one 30-min job interval early, but never
     * more than a sixth of the cycle, so the 1h rhythm does not
     * degenerate into refreshing every 30 min). Off = never due.
     */
    /** Job tick for a rhythm: longer rhythms wake less
     *  often (48/day at 30m -> 24/12/6 per day for
     *  3h/6h/12h) and take a larger batch instead. */
    static long backgroundJobIntervalMs(long cycleMs) {
        if (cycleMs <= 0) return BACKGROUND_JOB_INTERVAL_MS;
        return Math.max(BACKGROUND_JOB_INTERVAL_MS,
                cycleMs / 3);
    }

    static long backgroundJobIntervalMs(Context context) {
        return backgroundJobIntervalMs(syncCycleMs(context));
    }

    static long backgroundMinAgeMs(long cycleMs) {
        if (cycleMs <= 0) return Long.MAX_VALUE;
        long early = Math.min(
                backgroundJobIntervalMs(cycleMs),
                cycleMs / 6);
        return cycleMs - early;
    }

    static long backgroundMinAgeMs(Context context) {
        return backgroundMinAgeMs(syncCycleMs(context));
    }

    /** Every store key covered by the auto-refresh cycle. */
    static List<String> allAutoRefreshKeys() {
        List<String> keys = new ArrayList<>();
        for (String[] entry : CATEGORIES) keys.add(entry[0]);
        for (String source : EXTERNAL_SOURCES) {
            for (String label : sourceCategoryLabels(source)) {
                keys.add(sourceCategoryKey(source, label));
            }
        }
        return keys;
    }

    /** Categories per background run, sized to cover all keys
     *  within one cycle at the job interval (ceil division).
     *  Off (cycle 0) refreshes nothing. */
    static int backgroundBatchSize(long cycleMs) {
        if (cycleMs <= 0) return 0;
        long runsPerCycle = Math.max(1,
                cycleMs / backgroundJobIntervalMs(cycleMs));
        int keys = allAutoRefreshKeys().size();
        return (int) Math.max(1,
                (keys + runsPerCycle - 1) / runsPerCycle);
    }

    static int backgroundBatchSize() {
        return backgroundBatchSize(AUTO_REFRESH_CYCLE_MS);
    }

    static int backgroundBatchSize(Context context) {
        return backgroundBatchSize(syncCycleMs(context));
    }

    /**
     * Due keys, stalest first: cache at least {@code minAgeMs} old
     * (never fetched counts as stalest) and not in failure backoff
     * (last error newer than the cache and under
     * {@link #BACKGROUND_FAILURE_BACKOFF_MS} old).
     */
    static List<String> dueAutoRefreshKeys(long now,
            java.util.Map<String, Long> fetchedAt,
            java.util.Map<String, Long> errorAt, long minAgeMs) {
        List<String[]> due = new ArrayList<>();
        for (String key : allAutoRefreshKeys()) {
            // Future-dated stamps (clock moved back / corrupt)
            // must not suppress refresh until real time catches
            // up: they read as never-fetched / no failure.
            long at = saneTimestamp(
                    fetchedAt.getOrDefault(key, 0L), now);
            if (now - at < minAgeMs) continue;
            long failedAt = saneTimestamp(
                    errorAt.getOrDefault(key, 0L), now);
            if (failedAt > at
                    && now - failedAt
                            < BACKGROUND_FAILURE_BACKOFF_MS) {
                continue;
            }
            due.add(new String[]{key, String.valueOf(at)});
        }
        Collections.sort(due, (a, b) -> Long.compare(
                Long.parseLong(a[1]), Long.parseLong(b[1])));
        List<String> keys = new ArrayList<>();
        for (String[] entry : due) keys.add(entry[0]);
        return keys;
    }

    /**
     * Refreshes up to {@code maxCategories} due categories, stalest
     * first. Used by the periodic Wi-Fi job so all categories
     * rotate through the selected sync cycle instead of all
     * being refetched
     * every run. Each refresh also re-measures recent articles'
     * comment counts. Attempts are capped at twice the batch so a
     * run full of failures still ends quickly; failed categories
     * back off for an hour (see dueAutoRefreshKeys) and the next
     * run moves on to the rest. Returns how many were refreshed,
     * 0 when attempts were made but all failed, or -1 when nothing
     * was due.
     */
    /** Set by RefreshJobService.onStopJob; checked between
     *  categories and fetch retries. Scoped to the
     *  background run (inherited by its fetch pool): a
     *  stopped job must not poison manual refreshes, which
     *  previously failed with "cancelled" until the next
     *  background run reset the flag. */
    static volatile boolean backgroundCancelled;
    private static final InheritableThreadLocal<Boolean>
            BACKGROUND_SCOPE = new InheritableThreadLocal<>();

    static boolean fetchCancelled() {
        return backgroundCancelled
                && Boolean.TRUE.equals(BACKGROUND_SCOPE.get());
    }

    static int refreshStale(Context context, long minAgeMs,
            int maxCategories) {
        BACKGROUND_SCOPE.set(Boolean.TRUE);
        try {
            return refreshStaleScoped(
                    context, minAgeMs, maxCategories);
        } finally {
            BACKGROUND_SCOPE.remove();
        }
    }

    private static int refreshStaleScoped(Context context,
            long minAgeMs, int maxCategories) {
        JSONObject fetchedJson =
                fetchedAtByCategory(loadMeta(context));
        JSONObject errorsJson = refreshErrors(context);
        java.util.Map<String, Long> fetchedAt =
                new java.util.HashMap<>();
        java.util.Map<String, Long> errorAt =
                new java.util.HashMap<>();
        for (String key : allAutoRefreshKeys()) {
            fetchedAt.put(key, fetchedJson.optLong(key, 0));
            JSONObject error = errorsJson.optJSONObject(key);
            if (error != null) {
                errorAt.put(key, error.optLong("at", 0));
            }
        }
        long batchStart = System.currentTimeMillis();
        List<String> due = dueAutoRefreshKeys(
                batchStart, fetchedAt, errorAt, minAgeMs);
        if (due.isEmpty()) return -1;
        int done = 0;
        int attempts = 0;
        for (String key : due) {
            if (backgroundCancelled) break;
            if (done >= maxCategories
                    || attempts >= maxCategories * 2) {
                break;
            }
            // One refresh can stamp sibling categories too
            // (資産/使った額/支払い管理 share one snapshot
            // fetch and write all three). Without this
            // recheck the batch fetched the same snapshot
            // up to three times and rewrote the siblings
            // each time. A key stamped after the batch
            // started is already fresh: skip it without
            // spending an attempt.
            long stamped = fetchedAtByCategory(loadMeta(context))
                    .optLong(key, 0);
            if (stamped > batchStart) continue;
            attempts++;
            try {
                refresh(context, key);
                done++;
            } catch (Exception e) {
                Log.w(TAG, "refreshStale " + key
                        + " failed: " + shortError(e));
            }
        }
        return done;
    }

    /**
     * Final write of one refreshed category, under the class
     * lock. Only this category's file is rewritten; other
     * categories refreshed/cleared while this one was
     * enriching are untouched by construction. Returns the
     * written article array, or null when a mail clear
     * during the fetch vetoed the write.
     */
    private static JSONArray writeCategoryMerged(
            Context context, String category,
            JSONArray categoryArticles, long now,
            long mailGenerationAtStart) throws Exception {
        synchronized (NewsStore.class) {
            if ("メール".equals(sourceOfKey(category))
                    && mailGenerationAtStart
                            != mailClearGeneration) {
                return null;
            }
            List<JSONObject> merged = new ArrayList<>();
            Set<String> seenUrls = new HashSet<>();
            for (int i = 0; i < categoryArticles.length(); i++) {
                JSONObject o = categoryArticles.optJSONObject(i);
                if (o == null
                        || !category.equals(categoryOf(o))) {
                    continue;
                }
                long fetchedAt = o.optLong("fetchedAt", 0);
                if (fetchedAt > 0
                        && now - fetchedAt > MAX_AGE_MS) {
                    continue;
                }
                if (o.optBoolean("stub", false)
                        && fetchedAt > 0
                        && now - fetchedAt
                                > 2L * 24 * 60 * 60 * 1000) {
                    continue;
                }
                if (!o.optString("url").isEmpty()
                        && !seenUrls.add(o.optString("url"))) {
                    continue;
                }
                merged.add(o);
            }
            sortNewestFirst(merged);
            JSONArray out = new JSONArray();
            for (JSONObject o : merged) out.put(o);
            if (!writeCategory(context, category, out, now)) {
                return out;
            }
            enforceTotalCapLocked(context, category);
            return out;
        }
    }

    /**
     * Keep the whole cache within MAX_ARTICLES_TOTAL using
     * meta counts (no parsing in the common case). When a
     * refresh pushes the total over, trim the largest other
     * categories' tails (stubs first, then oldest) in this
     * background path; the just-refreshed category and
     * snapshot categories (資産/メール/天気, whose rows are
     * a complete snapshot, not an accumulating feed) are
     * never trimmed here.
     */
    private static void enforceTotalCapLocked(Context context,
            String keepCategory) {
        try {
            for (int guard = 0; guard < 32; guard++) {
                JSONObject meta = loadMetaRaw(context);
                JSONObject categories = metaCategories(meta);
                int total = 0;
                String largest = null;
                int largestCount = 100;
                Iterator<String> keys = categories.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    JSONObject entry =
                            categories.optJSONObject(key);
                    if (entry == null) continue;
                    int count = entry.optInt("count", 0);
                    total += count;
                    String source = sourceOfKey(key);
                    if (!key.equals(keepCategory)
                            && !"資産".equals(source)
                            && !"メール".equals(source)
                            && !"天気".equals(source)
                            && count > largestCount) {
                        largest = key;
                        largestCount = count;
                    }
                }
                if (total <= MAX_ARTICLES_TOTAL
                        || largest == null) {
                    return;
                }
                int excess = total - MAX_ARTICLES_TOTAL;
                int target = Math.max(100,
                        largestCount - excess);
                JSONArray articles = loadCategoryArticles(
                        context, largest);
                List<JSONObject> sorted = new ArrayList<>();
                for (int i = 0; i < articles.length(); i++) {
                    JSONObject o = articles.optJSONObject(i);
                    if (o != null) sorted.add(o);
                }
                sortNewestFirst(sorted);
                JSONArray kept = new JSONArray();
                for (int pass = 0; pass < 2; pass++) {
                    for (JSONObject o : sorted) {
                        if (kept.length() >= target) break;
                        boolean stub =
                                o.optBoolean("stub", false);
                        if ((pass == 0) == stub) continue;
                        kept.put(o);
                    }
                }
                if (kept.length() >= articles.length()) {
                    return; // no progress; avoid spinning
                }
                writeCategory(context, largest, kept, null);
            }
        } catch (Exception ignored) {
        }
    }

    /**
     * Refreshes one category from its RSS feed and merges it into the
     * shared cache, keeping other categories (and still-fresh articles
     * of this category that left the feed) for offline viewing.
     * Returns this category's cached article count.
     */
    static int refresh(Context context, String category)
            throws Exception {
        long startedAt = System.currentTimeMillis();
        try {
            int count;
            // Fetch+enrich under only this category's lock;
            // the class lock covers just merge+write inside
            // writeCategoryMerged.
            long mailGeneration = mailClearGeneration;
            if ("資産".equals(sourceOfKey(category))) {
                ensureAssetCacheGeneration(context);
            }
            ASSET_SNAPSHOT_HOLDER.remove();
            synchronized (refreshLock(category)) {
                if (isExternalSource(category)) {
                    List<JSONObject> items =
                            fetchExternalItems(context, category);
                    count = refreshExternalCategory(context,
                            category, items, mailGeneration);
                } else {
                    count = refreshCategory(context, category);
                }
            }
            // 資産/使った額/支払い管理 share one snapshot:
            // write the sibling views from the fetch just
            // made and stamp them fresh, so the rotation
            // does not download the same snapshot twice
            // more. 株価 keeps its own refresh (market data).
            JSONObject[] assetSnapshot =
                    ASSET_SNAPSHOT_HOLDER.get();
            ASSET_SNAPSHOT_HOLDER.remove();
            if (assetSnapshot != null
                    && "資産".equals(sourceOfKey(category))) {
                String[][] siblings = {
                    {"資産", "assets"},
                    {"資産:spent", "spent"},
                    {"資産:payments", "payments"},
                };
                for (String[] sibling : siblings) {
                    if (sibling[0].equals(category)) continue;
                    try {
                        synchronized (refreshLock(sibling[0])) {
                            refreshExternalCategory(context,
                                    sibling[0],
                                    parseAssetSnapshot(
                                            assetSnapshot[0],
                                            assetSnapshot[1],
                                            sibling[1]),
                                    mailGeneration);
                        }
                        recordRefreshError(context,
                                sibling[0], null);
                    } catch (Exception e) {
                        Log.w(TAG, "asset sibling "
                                + sibling[0] + " failed: "
                                + shortError(e));
                    }
                }
            }
            Log.i(TAG, "refresh " + category + " ok: " + count
                    + " articles in "
                    + (System.currentTimeMillis() - startedAt) + "ms");
            if (DEFAULT_CATEGORY.equals(category)) {
                // ニュース widget shows this cache; refresh
                // it now instead of on a periodic timer.
                NewsWidgetProvider.updateAll(context);
            }
            return count;
        } catch (Exception e) {
            // Old cache stays untouched (writeStore is last and
            // atomic); record the failure for the status line and
            // leave fetchedAt unstamped so auto-refresh retries.
            // A background-job cancellation (Wi-Fi constraint
            // lost / job stopped mid-refresh) is not a source
            // failure: recording it showed 更新失敗 for the
            // slowest category (5chまとめ, 30 livedoor pages)
            // and put it in the 1h failure backoff, so it kept
            // looking broken while every other source updated.
            Log.w(TAG, "refresh " + category + " failed after "
                    + (System.currentTimeMillis() - startedAt)
                    + "ms: " + shortError(e));
            if (!isRefreshCancellation(e)) {
                recordRefreshError(context, category,
                        shortError(e));
            }
            throw e;
        }
    }

    /** True when a refresh died because the background job
     *  was stopped / its worker interrupted, not because the
     *  source failed. Such a refresh records no error and
     *  earns no failure backoff; the next job retries it. */
    static boolean isRefreshCancellation(Throwable e) {
        for (Throwable cause = e; cause != null;
                cause = cause.getCause()) {
            if (cause instanceof InterruptedException) {
                return true;
            }
            String message = cause.getMessage();
            if ("cancelled".equals(message)) return true;
            if (cause.getCause() == cause) break;
        }
        return false;
    }

    private static int refreshCategory(Context context, String category)
            throws Exception {
        String rssPath = null;
        String rankingSlug = null;
        for (String[] entry : CATEGORIES) {
            if (entry[0].equals(category)) {
                rssPath = entry[1];
                rankingSlug = entry[2];
            }
        }
        if (rssPath == null) throw new IllegalArgumentException(category);
        // RSS and ranking are independent sources: either one alone
        // can carry the refresh. Previously an RSS failure (or an
        // empty/error page parsed as 0 items) killed or silently
        // "succeeded" the whole update and stamped it fresh.
        List<JSONObject> items = new ArrayList<>();
        Exception sourceError = null;
        try {
            items = parseRss(fetchFeedText(context,
                    "https://news.yahoo.co.jp/rss/" + rssPath), category);
            if (items.isEmpty()) {
                throw new java.io.IOException("RSS 0件");
            }
        } catch (Exception e) {
            sourceError = e;
            Log.w(TAG, "RSS " + category + " failed: "
                    + shortError(e));
        }
        // Merge the category's ヤフコメランキング (top 40 by comment
        // velocity) into the candidate pool, ranking first: these are
        // the topical high-comment articles the original app leads
        // with and the newest-first RSS often lacks.
        List<JSONObject> rankedItems = new ArrayList<>();
        try {
            rankedItems = parseCommentRanking(fetchFeedText(context,
                    "https://news.yahoo.co.jp/ranking/comment"
                            + (rankingSlug.isEmpty()
                                    ? "" : "/" + rankingSlug)), category);
            if (rankedItems.isEmpty()) {
                throw new java.io.IOException("ランキング0件");
            }
        } catch (Exception e) {
            if (sourceError == null) sourceError = e;
            Log.w(TAG, "ranking " + category + " failed: "
                    + shortError(e));
        }
        if (items.isEmpty() && rankedItems.isEmpty()) {
            throw sourceError != null ? sourceError
                    : new java.io.IOException("取得0件");
        }
        {
            Set<String> seen = new HashSet<>();
            List<JSONObject> merged = new ArrayList<>();
            for (JSONObject item : rankedItems) {
                if (seen.add(item.optString("url"))) merged.add(item);
            }
            for (JSONObject item : items) {
                if (seen.add(item.optString("url"))) merged.add(item);
            }
            items = merged;
        }
        // Ordering uses the OVERALL ranking position, not the
        // category one: within 国内 the overall ranks scatter
        // (5, 6, 12, 14...). 主要's ranking already is overall;
        // other categories fetch it just for the rank lookup
        // (its articles are not added to this category).
        try {
            List<JSONObject> overallRanked = rankingSlug.isEmpty()
                    ? rankedItems
                    : parseCommentRanking(fetchFeedText(context,
                            "https://news.yahoo.co.jp"
                                    + "/ranking/comment"), category);
            if (!overallRanked.isEmpty()) {
                applyOverallRanks(items, overallRanked);
            }
        } catch (Exception e) {
            Log.w(TAG, "overall ranking failed: " + shortError(e));
        }
        // Only this category's file is parsed; the enriched
        // copy reuse below is same-category (Yahoo! is 主要
        // only, so cross-category reuse no longer exists).
        JSONArray previous =
                loadCategoryArticles(context, category);
        // Correct any misattributed comments in the existing cache:
        // only comments verified to belong to their article (by
        // article id) survive; legacy unverified ones are dropped
        // and refetched below for selected articles.
        for (int i = 0; i < previous.length(); i++) {
            JSONObject old = previous.optJSONObject(i);
            if (old != null) {
                sanitizeComments(old);
                cleanArticle(old, category);
            }
        }
        JSONArray out = new JSONArray();
        long now = System.currentTimeMillis();
        int limit = DEFAULT_CATEGORY.equals(category)
                ? FETCH_ARTICLES : FETCH_CATEGORY_ARTICLES;
        // Phase 1: prepare up to CANDIDATE_ARTICLES candidates and
        // learn each one's comment count. Cached articles already
        // know theirs; new ones are probed with a single comments
        // page (the article page itself exposes no count).
        List<JSONObject> candidates = new ArrayList<>();
        // Network work runs on a small pool (see FETCH_THREADS);
        // each task touches only its own article object.
        List<Runnable> probeTasks = new ArrayList<>();
        java.util.concurrent.atomic.AtomicInteger failures =
                new java.util.concurrent.atomic.AtomicInteger();
        // URL index over the previous copy: a linear
        // findByUrl per candidate was up to 90 x 300 string
        // compares per refresh. Body-bearing rows win.
        java.util.Map<String, JSONObject> previousByUrl =
                new java.util.HashMap<>();
        for (int i = 0; i < previous.length(); i++) {
            JSONObject old = previous.optJSONObject(i);
            if (old == null) continue;
            String oldUrl = old.optString("url");
            JSONObject have = previousByUrl.get(oldUrl);
            if (have == null
                    || (have.optString("body").isEmpty()
                            && !old.optString("body")
                                    .isEmpty())) {
                previousByUrl.put(oldUrl, old);
            }
        }
        for (JSONObject item : items) {
            if (candidates.size() >= CANDIDATE_ARTICLES) break;
            String url = item.optString("url");
            JSONObject cached = previousByUrl.get(url);
            if (cached != null && cached.optString("body").length() > 0) {
                // Reuse the enriched object itself: previous
                // was parsed locally for this refresh, feed
                // URLs are deduped above, and the tail loop
                // skips candidate URLs, so nothing else
                // shares it. The old JSON round-trip deep
                // copy (body + 50 comments + replies) per
                // reused candidate was pure waste. Body was
                // already cleaned by cleanArticle above.
                JSONObject copy = cached;
                copy.put("category", category);
                // Keep the enriched (og:title) headline; the ranking
                // item title carries publisher noise. Only fill a
                // missing title from the feed item.
                cleanCachedTitle(copy);
                if (copy.optString("title").isEmpty()) {
                    copy.put("title", item.optString("title"));
                } else if (!item.optString("title").isEmpty()
                        && item.optString("title").length() >= 8
                        && copy.optString("title")
                                .contains(item.optString("title"))
                        && !copy.optString("title")
                                .equals(item.optString("title"))) {
                    // Cached headline still carries ranking noise
                    // around the clean feed headline (glued rank /
                    // publisher / date that cleanCachedTitle could
                    // not unambiguously split): take the feed one.
                    copy.put("title", item.optString("title"));
                }
                syncRank(copy, item);
                if (item.optDouble("commentRate", 0) > 0) {
                    copy.put("commentRate",
                            item.optDouble("commentRate", 0));
                }
                copy.remove("stub");
                if (copy.optString("source").isEmpty()) {
                    copy.put("source", item.optString("source"));
                }
                // Ranking-derived velocity already orders
                // these; re-measuring the total every cycle
                // cost a ~45KB comments page per article
                // (the single largest refresh traffic).
                // Velocity articles re-probe every 6h, the
                // rest hourly; counts can lag that long.
                long probeIntervalMs =
                        item.optDouble("commentRate", 0) > 0
                                ? 6L * 60 * 60 * 1000
                                : 60L * 60 * 1000;
                if (isRecent(copy, now)
                        && now - saneTimestamp(
                                copy.optLong("probedAt", 0), now)
                                > probeIntervalMs) {
                    double rate = item.optDouble("commentRate", 0);
                    probeTasks.add(() -> {
                        if (!refreshCommentCount(copy, rate)) {
                            failures.incrementAndGet();
                        }
                    });
                }
                candidates.add(copy);
                continue;
            }
            if (cached != null && cached.optBoolean("stub", false)) {
                JSONObject copy = cached;
                copy.put("category", category);
                copy.put("title", item.optString("title"));
                syncRank(copy, item);
                if (item.optDouble("commentRate", 0) > 0) {
                    copy.put("commentRate",
                            item.optDouble("commentRate", 0));
                }
                copy.put("fetchedAt", now);
                if (now - saneTimestamp(
                                copy.optLong("probedAt", 0), now)
                        > 3L * 60 * 60 * 1000) {
                    copy.put("commentsExhausted", false);
                    double rate = item.optDouble("commentRate", 0);
                    probeTasks.add(() -> {
                        if (!refreshCommentCount(copy, rate)) {
                            failures.incrementAndGet();
                        }
                    });
                }
                candidates.add(copy);
                continue;
            }
            // Ranking items already carry comment velocity; probing
            // each would double the refresh requests for little gain
            // (enrich reads the real total for selected articles).
            if (item.optDouble("commentRate", 0) <= 0) {
                probeTasks.add(() -> {
                    // Only stamp probedAt on success, so a failed
                    // probe is retried next refresh instead of
                    // ranking with count 0 for hours.
                    if (probeCommentCount(item)) {
                        try {
                            item.put("probedAt", now);
                        } catch (Exception ignored) {
                        }
                    } else {
                        failures.incrementAndGet();
                    }
                });
            } else {
                item.put("probedAt", now);
            }
            item.put("fetchedAt", now);
            candidates.add(item);
        }
        runParallel(probeTasks);
        // Recent cached articles that already left the feed/ranking
        // still show in the list; re-measure their comment counts too
        // (bounded, newest first) so their score/display stay current.
        // Older cache keeps accumulating untouched below.
        {
            Set<String> candidateUrls = new HashSet<>();
            for (JSONObject c : candidates) {
                candidateUrls.add(c.optString("url"));
            }
            List<JSONObject> tail = new ArrayList<>();
            for (int i = 0; i < previous.length(); i++) {
                JSONObject old = previous.optJSONObject(i);
                if (old == null || old.optBoolean("stub", false)) continue;
                if (!category.equals(categoryOf(old))) continue;
                if (candidateUrls.contains(old.optString("url"))) continue;
                if (isRecent(old, now)) tail.add(old);
            }
            sortNewestFirst(tail);
            List<Runnable> tailTasks = new ArrayList<>();
            for (JSONObject old : tail) {
                if (tailTasks.size() >= 8) break;
                if (now - saneTimestamp(
                        old.optLong("probedAt", 0), now)
                        <= 3L * 60 * 60 * 1000) continue;
                tailTasks.add(() -> {
                    if (!refreshCommentCount(old, 0)) {
                        failures.incrementAndGet();
                    }
                });
            }
            runParallel(tailTasks);
        }
        // Phase 2: rank by comment count (newest breaks ties) and
        // fully prefetch body+image+top comments for the top `limit`.
        // Already-enriched articles are always kept; unselected new
        // ones become count-only stubs for the next ranking.
        List<JSONObject> ranked = new ArrayList<>(candidates);
        sortForDisplay(ranked, now);
        Set<String> selected = new HashSet<>();
        for (JSONObject article : ranked) {
            if (selected.size() >= limit) break;
            selected.add(article.optString("url"));
        }
        java.util.Map<JSONObject, Integer> rankByArticle =
                new java.util.IdentityHashMap<>();
        for (int i = 0; i < ranked.size(); i++) {
            rankByArticle.put(ranked.get(i), i);
        }
        List<Runnable> enrichTasks = new ArrayList<>();
        for (JSONObject article : candidates) {
            boolean hasBody = article.optString("body").length() > 0;
            if (!selected.contains(article.optString("url"))) {
                out.put(hasBody ? article : stubOf(article));
                continue;
            }
            int rank = rankByArticle.getOrDefault(
                    article, Integer.MAX_VALUE);
            int commentTarget = yahooCommentTarget(rank);
            int replyTarget = yahooReplyTarget(rank);
            if (!hasBody) {
                enrichTasks.add(() -> {
                    try {
                        enrich(context, article, commentTarget,
                                replyTarget);
                    } catch (Exception e) {
                        // Headline-only entry; body retried next
                        // refresh. Counted for the status line.
                        failures.incrementAndGet();
                        Log.w(TAG, "enrich failed: "
                                + shortError(e));
                    }
                });
            } else if (needsCommentPrefetch(article, commentTarget)
                    || needsReplyPrefetch(article, replyTarget)
                    || (!article.optString("rssImage").isEmpty()
                            && !articleImageUsable(
                                    context, article))) {
                enrichTasks.add(() -> {
                    try {
                        // Image file pruned by the 256MB cap or
                        // corrupt: re-download from rssImage
                        // instead of pinning a missing image.
                        if (!article.optString("rssImage")
                                        .isEmpty()
                                && !articleImageUsable(
                                        context, article)) {
                            try {
                                downloadImage(context, article,
                                        article.optString(
                                                "rssImage"));
                            } catch (Exception ignored) {
                                if (parallelTaskStale()) {
                                    throw ignored;
                                }
                            }
                        }
                        if (needsCommentPrefetch(article,
                                commentTarget)) {
                            fetchComments(article, commentTarget);
                        } else if (missingPermalinks(article,
                                replyTarget)) {
                            // Legacy cache: re-read fetched pages
                            // to learn comment permalinks (only
                            // the pages this tier prefetches, so
                            // a light article does not re-read
                            // 5 pages every refresh).
                            fetchComments(article, commentTarget,
                                    Math.max(1, Math.min(article.optInt(
                                                    "commentPages", 0),
                                            (commentTarget
                                                    + COMMENTS_PER_PAGE
                                                    - 1)
                                                    / COMMENTS_PER_PAGE)));
                        }
                        if (needsCommentPrefetch(article,
                                        commentTarget)
                                || needsReplyPrefetch(article,
                                        replyTarget)) {
                            fetchReplies(article, replyTarget);
                        }
                    } catch (Exception e) {
                        failures.incrementAndGet();
                    }
                });
            }
            article.remove("stub");
            out.put(article);
        }
        runParallel(enrichTasks);
        int categoryCount = 0;
        for (int i = 0; i < out.length(); i++) {
            JSONObject o = out.optJSONObject(i);
            if (o != null && !o.optBoolean("stub", false)) categoryCount++;
        }
        // Keep still-fresh previous articles of this
        // category up to its cap. Other categories are
        // merged from the freshest store at write time
        // (writeCategoryMerged), not from this snapshot.
        for (int i = 0; i < previous.length(); i++) {
            JSONObject old = previous.optJSONObject(i);
            if (old == null) continue;
            if (!category.equals(categoryOf(old))) continue;
            if (now - old.optLong("fetchedAt", 0) > MAX_AGE_MS) continue;
            if (old.optBoolean("stub", false)
                    && now - old.optLong("fetchedAt", 0)
                            > 2L * 24 * 60 * 60 * 1000) continue;
            if (findByUrlInCategory(out, old.optString("url"),
                    category) != null) continue;
            // No longer in the feed/ranking: its rank is stale.
            old.remove("overallRank");
            old.remove("commentRank");
            if (!old.optBoolean("stub", false)) {
                if (categoryCount >= MAX_ARTICLES_PER_CATEGORY) {
                    continue;
                }
                categoryCount++;
            }
            out.put(old);
        }
        for (int i = 0; i < out.length(); i++) {
            JSONObject row = out.optJSONObject(i);
            if (row != null) cleanArticle(row, category);
        }
        JSONArray written = writeCategoryMerged(
                context, category, out, now, mailClearGeneration);
        if (written != null) pruneImages(context, written);
        if (failures.get() > 0) {
            Log.w(TAG, "refresh " + category + " partial: "
                    + failures.get() + " fetch failures");
            // Partial enrich failures on a successful write are
            // not a refresh failure (cold-start devices hit
            // them on nearly every first fetch); log only.
            recordRefreshError(context, category, null);
        } else {
            recordRefreshError(context, category, null);
        }
        return categoryCount;
    }

    // ---- External sources (5chまとめ / Gigazine / Qiita / Zenn / 匿名) ----

    private static final int EXTERNAL_FETCH_ARTICLES = 30;

    /**
     * Refreshes one external source into the shared cache with the
     * same merge rules as Yahoo categories: fresh items replace
     * their cached copies, older cached articles keep accumulating
     * below (30 days / per-category cap), other categories and
     * sources are untouched, and the store write is atomic.
     */

    /** Store copy of a mail row without the body (see
     *  refreshExternalCategory): metadata + snippet only.
     *  The caller's row keeps its body for display. */
    static JSONObject mailStoreRow(JSONObject item)
            throws Exception {
        JSONObject row = new JSONObject();
        java.util.Iterator<String> keys = item.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if ("body".equals(key)) continue;
            row.put(key, item.opt(key));
        }
        row.put("body", item.optString("description"));
        return row;
    }

    private static int refreshExternalCategory(Context context,
            String category, List<JSONObject> items,
            long mailGenerationAtStart)
            throws Exception {
        if (items.isEmpty()
                && !"メール".equals(sourceOfKey(category))) {
            throw new java.io.IOException(category + " 取得0件");
        }
        // 資産 is a snapshot (dashboard + payment list), not a
        // feed: keep every row and drop the previous snapshot
        // wholesale below so stale rows do not linger.
        boolean assetSnapshot = "資産".equals(sourceOfKey(category))
                || "メール".equals(sourceOfKey(category))
                || "天気".equals(sourceOfKey(category))
                || "AI".equals(sourceOfKey(category));
        if (!assetSnapshot && items.size() > EXTERNAL_FETCH_ARTICLES) {
            items = new ArrayList<>(
                    items.subList(0, EXTERNAL_FETCH_ARTICLES));
        }
        // Snapshot categories replace their rows wholesale
        // and never read the previous copy; parsing +
        // decrypting it (100 mail bodies) on every
        // auto-sync was pure contention with the list the
        // user was looking at.
        JSONArray previous = assetSnapshot
                ? new JSONArray()
                : loadCategoryArticles(context, category);
        long now = System.currentTimeMillis();
        java.util.concurrent.atomic.AtomicInteger failures =
                new java.util.concurrent.atomic.AtomicInteger();
        List<Runnable> tasks = new ArrayList<>();
        for (int index = 0; index < items.size(); index++) {
            JSONObject item = items.get(index);
            boolean fullEnrich = externalFullEnrich(index);
            item.put("fetchedAt", now);
            item.put("probedAt", now);
            JSONObject cached = findByUrlInCategory(
                    previous, item.optString("url"), category);
            if (!"株価".equals(sourceOfKey(category))
                    && !"資産".equals(sourceOfKey(category))
                    && !"メール".equals(sourceOfKey(category))
                    && !"天気".equals(sourceOfKey(category))
                    && cached != null
                    && cached.optString("body").length() > 0) {
                // Keep the prefetched body/comments; refresh the
                // counts so ranking and display stay current.
                // Togetter caches from before the X-style post
                // layout have no posts: leave the body empty so
                // enrichExternal refetches and parses them. The
                // same applies to posts parsed before multi-photo
                // imageUrls (only the first :thumb photo was
                // kept): refetch once so all photos at :medium
                // resolution land in the cache.
                JSONArray cachedPosts = cached.optJSONArray("posts");
                if (cachedPosts != null && cachedPosts.length() > 0
                        && !togetterPostsStale(cachedPosts)) {
                    item.put("posts", cachedPosts);
                }
                // 5chまとめ caches from when the feed teaser
                // (image + 続きを読む) was stored as the body:
                // leave it empty so enrichExternal fetches the
                // article page and extracts the thread.
                boolean matomeStale = "5chまとめ".equals(sourceOfKey(category))
                        && matomeBodyStale(cached.optString("body"));
                if (!matomeStale
                        && (!"Togetter".equals(sourceOfKey(category))
                                || item.optJSONArray("posts") != null)) {
                    item.put("body", cached.optString("body"));
                }
                item.put("image", cached.optString("image"));
                if (!articleImageUsable(context, item)) {
                    // Pruned/corrupt file: clear the reference
                    // so enrichExternal re-downloads it from
                    // rssImage below.
                    item.put("image", "");
                }
                if (item.optString("rssImage").isEmpty()) {
                    item.put("rssImage",
                            cached.optString("rssImage"));
                }
                item.put("comments",
                        cached.optJSONArray("comments") == null
                                ? new JSONArray()
                                : cached.optJSONArray("comments"));
                // Togetter light-tier page markers ride along
                // so promotion knows extra pages are owed.
                if (cached.has("togetterPages")) {
                    item.put("togetterPages",
                            cached.optInt("togetterPages", 0));
                    item.put("togetterPageTotal",
                            cached.optInt("togetterPageTotal", 0));
                }
                if (item.optInt("commentCount", 0) == 0) {
                    item.put("commentCount",
                            cached.optInt("commentCount", 0));
                }
            }
            if ("メール".equals(sourceOfKey(category))
                    || "資産".equals(sourceOfKey(category))
                    || "天気".equals(sourceOfKey(category))
                    || "AI".equals(sourceOfKey(category))) {
                // Snapshot rows are complete at fetch time;
                // enrichExternal is a no-op for them, and 100
                // pool tasks per mail refresh was pure overhead.
                continue;
            }
            tasks.add(() -> {
                try {
                    enrichExternal(context, category, item,
                            fullEnrich);
                } catch (Throwable e) {
                    // One article's enrich (incl. Error系 from
                    // a huge livedoor page) must not kill the
                    // whole category refresh.
                    failures.incrementAndGet();
                    Log.w(TAG, "enrich " + category + " failed: "
                            + shortError(e));
                }
            });
        }
        // Interim write: the feed itself already succeeded, so
        // persist the fresh list (cached bodies reused above,
        // missing bodies still empty) and clear any recorded
        // error BEFORE the slow per-article enrich. 5chまとめ
        // enriches 30 livedoor article pages; when that ran
        // long, was cancelled with the background job, or the
        // process died, the whole update counted as failed
        // and the list stayed stale even though the feeds
        // were fine. Body-less rows self-heal: the next
        // refresh refetches them (cached-body reuse requires
        // a non-empty body). Only when some body is actually
        // owed, so steady-state refreshes write once.
        boolean bodyOwed = false;
        for (JSONObject item : items) {
            if (item.optString("body").isEmpty()) {
                bodyOwed = true;
                break;
            }
        }
        if (!assetSnapshot && bodyOwed && !tasks.isEmpty()) {
            try {
                JSONArray interim = buildExternalOut(items,
                        previous, category, now, assetSnapshot,
                        true);
                if (writeCategoryMerged(context, category,
                        interim, now,
                        mailGenerationAtStart) != null) {
                    recordRefreshError(context, category, null);
                }
            } catch (Throwable e) {
                // Interim is best-effort; the final write
                // after enrich stays authoritative.
                Log.w(TAG, "interim write " + category
                        + " failed: " + shortError(e));
            }
        }
        runParallel(tasks);
        JSONArray out = buildExternalOut(items, previous,
                category, now, assetSnapshot, false);
        int categoryCount = out.length();
        JSONArray written = writeCategoryMerged(context,
                category, out, now, mailGenerationAtStart);
        if (written == null) return 0;
        if (!assetSnapshot) {
            // Mail/asset/weather rows carry no cached images;
            // scanning the image dir on every mail refresh
            // only added latency.
            pruneImages(context, written);
        }
        // Partial enrich failures on a successful write are
        // not a refresh failure (cold-start devices hit
        // them on nearly every first fetch); log only.
        if (failures.get() > 0) {
            Log.w(TAG, "refresh " + category + " partial: "
                    + failures.get() + " enrich failures");
        }
        recordRefreshError(context, category, null);
        return categoryCount;
    }

    /**
     * Fresh items + same-category cached tail, cleaned.
     * copyFresh deep-copies the fresh rows (interim write):
     * cleanArticle stamps cleanVersion, and stamping a row
     * whose body has not been enriched yet would skip body
     * cleaning on the final write.
     */
    private static JSONArray buildExternalOut(
            List<JSONObject> items, JSONArray previous,
            String category, long now, boolean assetSnapshot,
            boolean copyFresh) throws Exception {
        JSONArray out = new JSONArray();
        Set<String> freshUrls = new HashSet<>();
        boolean mail = "メール".equals(sourceOfKey(category));
        for (JSONObject item : items) {
            freshUrls.add(item.optString("url"));
            // Mail bodies live in the IMAP inbox cache
            // (encrypted, journaled); the store category
            // only needs metadata + snippet as an offline
            // fallback list. Storing all 100 bodies again
            // meant a full encrypt + file rewrite of the
            // same text on every mail refresh. Display
            // reads bodies from the cache union
            // (mergeCachedMail); if the cache is corrupt
            // the snippet still shows and the next refresh
            // refetches bodies.
            out.put(mail ? mailStoreRow(item)
                    : copyFresh
                            ? new JSONObject(item.toString())
                            : item);
        }
        int categoryCount = items.size();
        // Same-category tail only; other categories merge
        // from the freshest store at write time.
        for (int i = 0; i < previous.length(); i++) {
            JSONObject old = previous.optJSONObject(i);
            if (old == null) continue;
            if (!category.equals(categoryOf(old))) continue;
            if (now - old.optLong("fetchedAt", 0) > MAX_AGE_MS) {
                continue;
            }
            if (old.optBoolean("stub", false)) continue;
            if (assetSnapshot) continue;
            if (freshUrls.contains(old.optString("url"))) {
                continue;
            }
            if (categoryCount >= MAX_ARTICLES_PER_CATEGORY) {
                continue;
            }
            categoryCount++;
            out.put(old);
        }
        for (int i = 0; i < out.length(); i++) {
            JSONObject row = out.optJSONObject(i);
            if (row != null) cleanArticle(row, category);
        }
        return out;
    }

    private static List<JSONObject> fetchExternalItems(Context context,
            String category)
            throws Exception {
        String source = sourceOfKey(category);
        String param = sourceCategoryParam(category);
        List<JSONObject> items;
        if ("匿名はてな".equals(source)) {
            items = parseAnondPopular(fetchFeedText(context,
                    "https://anond.hatelabo.jp/"),
                    param.isEmpty() ? null : param);
        } else if ("資産".equals(source)) {
            items = fetchAssetItems(context,
                    param.isEmpty() ? "assets" : param);
        } else if ("メール".equals(source)) {
            items = fetchMailItems(context);
        } else if ("天気".equals(source)) {
            items = fetchWeatherItems(context);
        } else if ("AI".equals(source)) {
            items = fetchAiNewsItems(context);
        } else if ("Gigazine".equals(source)) {
            items = parseGigazineRss(fetchFeedText(context,
                    "https://gigazine.net/news/rss_2.0/"));
            if (!param.isEmpty()) {
                // No category feed: genre = keyword filter over
                // the new-items RSS (title + description).
                Pattern genre = Pattern.compile(param);
                List<JSONObject> filtered = new ArrayList<>();
                for (JSONObject item : items) {
                    if (genre.matcher(item.optString("title") + " "
                            + item.optString("description")).find()) {
                        filtered.add(item);
                    }
                }
                items = filtered;
            }
        } else if ("Qiita".equals(source)) {
            items = fetchQiitaItems(context, param);
        } else if ("Zenn".equals(source)) {
            items = fetchZennItems(context, param);
        } else if ("Togetter".equals(source)) {
            items = fetchTogetterItems(context, param);
        } else if ("デイリーポータルZ".equals(source)) {
            // Headline RSS 2.0 (title/link/pubDate/dc:creator,
            // CDATA description with thumbnail + excerpt).
            items = parseDailyPortalRss(fetchFeedText(context,
                    "https://dailyportalz.jp/feed/headline"));
        } else if ("NHK特集".equals(source)) {
            // 深掘りコンテンツ index: no RSS, so the article
            // links (title + date) are parsed from the page.
            items = parseNhkEditorialPage(fetchFeedText(context,
                    "https://news.web.nhk/newsweb/dk/"
                            + "editorial-nwa-news-0000000001"));
        } else {
            // 5chまとめ: 総合 merges the sites, subcategories are
            // one site each. The three livedoor feeds fetch in
            // parallel (sequential was ~3x the slowest feed on
            // every refresh), and each falls back to the same
            // blog's atom.xml when index.rdf fails or parses
            // to 0 items (error page / format drift), so one
            // broken feed shape cannot fail the whole source.
            String[][] feeds = {
                {"オレ的ゲーム速報＠刃", "https://jin115.com/index.rdf",
                 "jin115", "https://jin115.com/atom.xml"},
                {"ハムスター速報", "https://hamusoku.com/index.rdf",
                 "hamusoku", "https://hamusoku.com/atom.xml"},
                {"痛いニュース", "https://itainews.com/index.rdf",
                 "itainews", "https://itainews.com/atom.xml"},
            };
            List<List<JSONObject>> perFeed =
                    new ArrayList<>();
            List<Exception> feedErrors = new ArrayList<>();
            List<Runnable> feedTasks = new ArrayList<>();
            for (String[] feed : feeds) {
                if (!param.isEmpty() && !param.equals(feed[2])) {
                    continue;
                }
                int slot = perFeed.size();
                perFeed.add(null);
                feedErrors.add(null);
                feedTasks.add(() -> {
                    try {
                        List<JSONObject> parsed = parseRdf(
                                fetchFeedText(context, feed[1]),
                                category, feed[0]);
                        if (parsed.isEmpty()) {
                            throw new java.io.IOException(
                                    feed[0] + " RDF 0件");
                        }
                        perFeed.set(slot, parsed);
                    } catch (Exception rdfError) {
                        try {
                            List<JSONObject> parsed =
                                    parseMatomeAtom(
                                            fetchFeedText(
                                                    context,
                                                    feed[3]),
                                            category, feed[0]);
                            if (parsed.isEmpty()) {
                                throw rdfError;
                            }
                            Log.w(TAG, "matome " + feed[0]
                                    + " RDF failed ("
                                    + shortError(rdfError)
                                    + "); atom.xml fallback ok");
                            perFeed.set(slot, parsed);
                        } catch (Exception e) {
                            feedErrors.set(slot, e);
                            Log.w(TAG, "matome " + feed[0]
                                    + " failed: "
                                    + shortError(e));
                        }
                    }
                });
            }
            runParallel(feedTasks);
            items = new ArrayList<>();
            Exception error = null;
            for (int i = 0; i < perFeed.size(); i++) {
                if (perFeed.get(i) != null) {
                    items.addAll(perFeed.get(i));
                } else if (feedErrors.get(i) != null) {
                    error = feedErrors.get(i);
                }
            }
            if (items.isEmpty() && error != null) throw error;
            sortNewestFirst(items);
        }
        for (JSONObject item : items) item.put("category", category);
        return items;
    }

    /**
     * Qiita 人気 is the official popular-items Atom feed (the
     * trend list; no likes/body in the feed, both are filled
     * per article from the official API in enrichExternal).
     * 新着 is the official API v2 item list, which carries
     * likes and the rendered body in one request. Unauthenticated
     * API use is capped at 60 requests/hour per IP, so bodies
     * are only fetched for articles not already cached.
     */
    private static List<JSONObject> fetchQiitaItems(Context context,
            String param) throws Exception {
        if ("latest".equals(param)) {
            return parseQiitaItemsJson(fetchFeedText(context,
                    "https://qiita.com/api/v2/items"
                            + "?page=1&per_page=20"));
        }
        return parseQiitaPopularFeed(fetchFeedText(context,
                "https://qiita.com/popular-items/feed"));
    }

    /**
     * Zenn Tech is filtered from the daily trend list (mixed types in
     * one response, filtered locally by article_type); 新着 is
     * the latest list. Both come from the site's public JSON
     * endpoint with liked_count, so the 24h ranking uses likes
     * exactly like comment counts elsewhere. Bodies are
     * prefetched from the article page in enrichExternal.
     */
    private static List<JSONObject> fetchZennItems(Context context,
            String param) throws Exception {
        if ("latest".equals(param)) {
            return parseZennArticlesJson(fetchFeedText(context,
                    "https://zenn.dev/api/articles"
                            + "?order=latest&count=30"), null);
        }
        return parseZennArticlesJson(fetchFeedText(context,
                "https://zenn.dev/api/articles"
                        + "?order=daily&count=48"), param);
    }

    private static List<JSONObject> fetchTogetterItems(
            Context context, String param) throws Exception {
        if ("hot".equals(param) || "popular".equals(param)
                || "news".equals(param)) {
            // 注目 is the legacy merged view (hot + popular);
            // 人気/ニュース are single feeds.
            String[] feeds = "hot".equals(param)
                    ? new String[] {"https://togetter.com/rss/hot",
                            "https://togetter.com/rss/popular"}
                    : new String[] {"https://togetter.com/rss/" + param};
            List<JSONObject> items = new ArrayList<>();
            Set<String> seen = new HashSet<>();
            Exception error = null;
            for (String feed : feeds) {
                try {
                    for (JSONObject item : parseTogetterRss(
                            fetchFeedText(context, feed))) {
                        if (seen.add(item.optString("url"))) {
                            items.add(item);
                        }
                    }
                } catch (Exception e) {
                    error = e;
                    Log.w(TAG, "togetter " + feed + " failed: "
                            + shortError(e));
                }
            }
            if (items.isEmpty() && error != null) throw error;
            sortNewestFirst(items);
            return items;
        }
        // Tag pages have no RSS; parse the matome list links.
        String html = fetchFeedText(context, "https://togetter.com/t/"
                + java.net.URLEncoder.encode(param, "UTF-8"));
        return parseTogetterTagPage(html);
    }

    /** Togetter tag page: /li/<id> links with their titles. */
    static List<JSONObject> parseTogetterTagPage(String html)
            throws Exception {
        List<JSONObject> items = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Matcher m = Pattern.compile(
                "href=\"(?:https://togetter\\.com)?(/li/(\\d+))\""
                        + "[^>]*>(?:<[^>]+>)*([^<]{4,120})<",
                Pattern.DOTALL).matcher(html);
        while (m.find() && items.size() < 30) {
            String url = "https://togetter.com" + m.group(1);
            String title = unescape(m.group(3)).trim();
            if (title.isEmpty() || !seen.add(url)) continue;
            JSONObject item = externalItem("Togetter", title, url,
                    "Togetter", 0);
            item.put("commentsDisabled", true);
            items.add(item);
        }
        return items;
    }


    // ---- 天気 (Yahoo!天気-style hourly strip + rain radar) ----
    // Standalone on-device fetch, like news/mail/株価: hourly
    // forecast from Open-Meteo (no API key), rain radar tiles
    // from JMA (気象庁 nowcast hrpns) over GSI pale base tiles
    // (国土地理院), composited into one PNG at fetch time so the
    // cached panel renders offline. Location is the device's
    // last known fix when permission is granted, otherwise a
    // fixed default point. Two snapshot items: the hourly panel
    // (marketOrder 1) and the radar image (marketOrder 2).
    static final double WEATHER_DEFAULT_LAT = 35.89;
    static final double WEATHER_DEFAULT_LON = 139.49;

    /** WMO weather code -> Japanese label (Open-Meteo codes). */
    static String weatherCodeLabel(int code) {
        switch (code) {
            case 0: return "快晴";
            case 1: return "晴れ";
            case 2: return "晴れ時々曇り";
            case 3: return "曇り";
            case 45: case 48: return "霧";
            case 51: case 53: case 55: return "霧雨";
            case 56: case 57: return "着氷性の霧雨";
            case 61: return "小雨";
            case 63: return "雨";
            case 65: return "大雨";
            case 66: case 67: return "着氷性の雨";
            case 71: return "小雪";
            case 73: return "雪";
            case 75: return "大雪";
            case 77: return "霧雪";
            case 80: return "にわか雨";
            case 81: return "にわか雨";
            case 82: return "激しいにわか雨";
            case 85: case 86: return "にわか雪";
            case 95: return "雷雨";
            case 96: case 99: return "雹を伴う雷雨";
            default: return "—";
        }
    }

    // One-line weather summary for the mail foreground-service
    // notification (user request: show the forecast there too).
    // Saved to prefs at fetch time so the notification never has
    // to parse the whole store file; the lazy cache read below
    // only covers caches written before this existed. No extra
    // network: it reuses the weather tab's auto-refresh cache.
    // v2: monochrome-symbol format; the new key drops the
    // old text format instead of showing it until next fetch.
    // v3: high/low dropped from the line (user request).
    // v4: weather mark / precipitation chance dropped too;
    // only the outside temperature remains (user request).
    // v5: current-weather mark back between the outside and
    // room temperatures (user request); precipitation
    // chance / high-low stay dropped.
    private static final String KEY_WEATHER_SUMMARY =
            "weatherSummaryTextV6";
    private static final String KEY_WEATHER_SUMMARY_AT =
            "weatherSummaryAtV6";
    private static final long WEATHER_SUMMARY_MAX_AGE_MS =
            12L * 60 * 60 * 1000;

    /**
     * "気温12℃" or null, for the resident notification
     * line 気温○℃ 室温○℃ CO2 ○ppm (2026-12-26 user
     * request: full labels, no weather mark). The panel
     * code comes from the native-shared WeatherNews
     * state (or the Open-Meteo fallback).
     */
    static String formatWeatherSummary(JSONObject panel) {
        if (panel == null) return null;
        double temp = panel.optDouble("weatherTemp", Double.NaN);
        if (Double.isNaN(temp)) return null;
        return "気温" + Math.round(temp) + "℃";
    }

    private static void saveWeatherSummary(Context context,
            JSONObject panel, long at) {
        String text = formatWeatherSummary(panel);
        if (text == null) return;
        // Clamp future stamps so the line cannot stay fresh
        // until real time catches up with a bad clock.
        long now = System.currentTimeMillis();
        long clamped = clampFutureTimestamp(at, now);
        // Never let older data replace a newer line: the
        // cloud (native) copy and the Open-Meteo fallback
        // both write here, stamped by their data time.
        android.content.SharedPreferences prefs =
                context.getSharedPreferences("news-ui",
                        Context.MODE_PRIVATE);
        if (prefs.getString(KEY_WEATHER_SUMMARY, null) != null
                && clamped < saneTimestamp(prefs.getLong(
                        KEY_WEATHER_SUMMARY_AT, 0), now)) {
            return;
        }
        prefs.edit()
                .putString(KEY_WEATHER_SUMMARY, text)
                .putLong(KEY_WEATHER_SUMMARY_AT, clamped)
                .apply();
    }

    /** True while a summary stamp is within its max age. */
    static boolean summaryFresh(long at, long now,
            long maxAgeMs) {
        long sane = saneTimestamp(at, now);
        return sane > 0 && now - sane <= maxAgeMs;
    }

    /**
     * Fresh-enough weather summary line, or null when the cache
     * is missing/stale (notification falls back to its plain
     * waiting text).
     */
    static String weatherSummaryLine(Context context) {
        try {
            android.content.SharedPreferences prefs =
                    context.getSharedPreferences("news-ui",
                            Context.MODE_PRIVATE);
            String text = prefs.getString(KEY_WEATHER_SUMMARY,
                    null);
            long at = prefs.getLong(KEY_WEATHER_SUMMARY_AT, 0);
            long now = System.currentTimeMillis();
            if (text != null) {
                return summaryFresh(at, now,
                        WEATHER_SUMMARY_MAX_AGE_MS) ? text : null;
            }
            // Cache written before summaries were saved: derive
            // once from the weather panel and remember it (with
            // the data's own fetch time, so staleness is honest).
            JSONObject category = loadCategory(context, "天気");
            long fetchedAt = category.optLong("fetchedAt", 0);
            JSONArray articles = category.optJSONArray("articles");
            JSONObject panel = null;
            if (articles != null) {
                for (int i = 0; i < articles.length(); i++) {
                    JSONObject item = articles.optJSONObject(i);
                    if (item != null && item.optBoolean(
                            "weatherPanel", false)) {
                        panel = item;
                        break;
                    }
                }
            }
            if (panel == null) return null;
            saveWeatherSummary(context, panel,
                    fetchedAt > 0 ? fetchedAt : now);
            if (fetchedAt > 0 && !summaryFresh(fetchedAt, now,
                    WEATHER_SUMMARY_MAX_AGE_MS)) {
                return null;
            }
            return formatWeatherSummary(panel);
        } catch (Exception e) {
            return null;
        }
    }

    // Native-dashboard weather reuse (user request): the
    // weather tab and the resident notification's outside
    // temperature come from the same cloud weather state the
    // native HomePanel dashboard shows (WeatherNews hourly,
    // 12-hour window), read as a paired device. When the
    // cloud copy is missing or stale (unpaired, cloud down,
    // refresh stalled) the tab falls back to the standalone
    // Open-Meteo fetch below, so the app still works on its
    // own. The rain radar stays JMA/GSI either way.
    static final String WEATHER_CLOUD_URL = Routes.weatherUrl();
    private static final long CLOUD_WEATHER_MAX_AGE_MS =
            3L * 60 * 60 * 1000;
    private static final String KEY_WEATHER_FETCH_AT =
            "weatherCloudFetchAt";

    /**
     * WeatherNews wxicon code -> WMO code, so the existing
     * pictogram/label rendering is shared. Families follow
     * the native panel's fallback chain (1xx sun, 2xx cloud,
     * 3xx rain, 4xx snow; 600 cloud, 650/850 rain, 950 snow).
     */
    static int weatherNewsIconToCode(String icon, double rainMm) {
        if (icon == null || icon.isEmpty()) {
            return rainMm > 0 ? 63 : 3;
        }
        if ("600".equals(icon)) return 2;
        if ("650".equals(icon) || "850".equals(icon)) return 63;
        if ("950".equals(icon)) return 73;
        switch (icon.charAt(0)) {
            case '1': return 1;
            case '2': return 3;
            case '3': return 63;
            case '4': return 73;
            default: return rainMm > 0 ? 63 : 3;
        }
    }

    /** ISO-8601 UTC ("2026-12-19T22:03:00.000Z") -> epoch ms, 0 on junk. */
    static long parseIsoMillis(String text) {
        if (text == null || text.isEmpty()) return 0;
        String[] patterns = {
            "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
            "yyyy-MM-dd'T'HH:mm:ss'Z'",
        };
        for (String pattern : patterns) {
            try {
                SimpleDateFormat format = new SimpleDateFormat(
                        pattern, Locale.US);
                format.setTimeZone(java.util.TimeZone
                        .getTimeZone("UTC"));
                format.setLenient(false);
                return format.parse(text).getTime();
            } catch (Exception ignored) {
            }
        }
        return 0;
    }

    /**
     * Build the weather panel item from the cloud weather
     * state, or null when it is stale/incomplete and the
     * caller should fall back to Open-Meteo. The strip starts
     * at the current hour; past hours of the 12-hour window
     * still count toward the high/low/pop-max chips.
     */
    static JSONObject buildCloudWeatherPanel(JSONObject cloud,
            long nowMs) throws Exception {
        if (cloud == null) return null;
        long generatedAt = parseIsoMillis(
                cloud.optString("generatedAt"));
        long windowStartAt = parseIsoMillis(
                cloud.optString("windowStartAt"));
        JSONObject hourly = cloud.optJSONObject("hourly");
        if (generatedAt <= 0 || windowStartAt <= 0
                || hourly == null) {
            return null;
        }
        // Stale cloud copy (refresh stalled / Muse or cloud
        // down for hours): the standalone fetch is fresher.
        if (nowMs - generatedAt > CLOUD_WEATHER_MAX_AGE_MS
                || generatedAt - nowMs > 10L * 60 * 1000) {
            return null;
        }
        int startHour = cloud.optInt("startHour", -1);
        if (startHour < 0 || startHour > 23) return null;
        int currentOffset = -1;
        double max = Double.NaN;
        double min = Double.NaN;
        int popMax = -1;
        for (int offset = 0; offset < 12; offset++) {
            int hour = (startHour + offset) % 24;
            JSONObject entry = hourly.optJSONObject(
                    String.valueOf(hour));
            if (entry == null) continue;
            long at = windowStartAt + offset * 3600_000L;
            if (currentOffset < 0 && at + 3600_000L > nowMs) {
                currentOffset = offset;
            }
            double temp = entry.optDouble("temp", Double.NaN);
            if (!Double.isNaN(temp)) {
                if (Double.isNaN(max) || temp > max) max = temp;
                if (Double.isNaN(min) || temp < min) min = temp;
            }
            int pop = entry.optInt("pop", -1);
            if (pop > popMax) popMax = pop;
        }
        // Need the current hour plus a usable strip ahead.
        if (currentOffset < 0 || 12 - currentOffset < 4) {
            return null;
        }
        JSONObject current = hourly.optJSONObject(String.valueOf(
                (startHour + currentOffset) % 24));
        if (current == null) return null;
        double currentTemp = current.optDouble("temp",
                Double.NaN);
        if (Double.isNaN(currentTemp)) return null;
        int currentHour = (startHour + currentOffset) % 24;
        int code = weatherNewsIconToCode(
                current.optString("icon"),
                current.optDouble("rainMm", 0));
        String city = cloud.optString("city").trim();
        String place = city.isEmpty()
                || "Configured location".equals(city)
                ? "既定地点" : city;
        JSONArray strip = new JSONArray();
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        for (int offset = currentOffset; offset < 12; offset++) {
            int hour = (startHour + offset) % 24;
            JSONObject entry = hourly.optJSONObject(
                    String.valueOf(hour));
            if (entry == null) continue;
            cal.setTimeInMillis(
                    windowStartAt + offset * 3600_000L);
            JSONObject item = new JSONObject();
            item.put("hour", hour);
            item.put("day", (cal.get(java.util.Calendar.MONTH)
                    + 1) + "/" + cal.get(
                    java.util.Calendar.DAY_OF_MONTH));
            item.put("temp", entry.optDouble("temp",
                    Double.NaN));
            item.put("pop", entry.optInt("pop", -1));
            item.put("code", weatherNewsIconToCode(
                    entry.optString("icon"),
                    entry.optDouble("rainMm", 0)));
            item.put("isDay", hour >= 5 && hour < 18 ? 1 : 0);
            strip.put(item);
        }
        if (strip.length() < 4) return null;
        JSONObject panel = externalItem("天気",
                "天気 " + weatherCodeLabel(code),
                "weather://hourly", "ウェザーニュース", nowMs);
        panel.put("weatherPanel", true);
        panel.put("marketOrder", 1);
        panel.put("commentsDisabled", true);
        panel.put("weatherPlace", place);
        panel.put("weatherCode", code);
        panel.put("weatherIsDay",
                currentHour >= 5 && currentHour < 18 ? 1 : 0);
        panel.put("weatherTemp", currentTemp);
        panel.put("weatherHumidity",
                current.optInt("humidity", -1));
        if (!Double.isNaN(max)) panel.put("weatherMax", max);
        if (!Double.isNaN(min)) panel.put("weatherMin", min);
        if (popMax >= 0) panel.put("weatherPopMax", popMax);
        panel.put("weatherPopLabel", "降水確率（最大）");
        panel.put("weatherSourceLabel", "ウェザーニュース");
        panel.put("weatherHourly", strip);
        panel.put("body", place + " " + weatherCodeLabel(code)
                + "\nデータ: ウェザーニュース（ネイティブと共通）");
        return panel;
    }

    /** Raw cloud weather state, or null (unpaired / error). */
    private static JSONObject fetchCloudWeather(Context context) {
        try {
            String token = Pairing.bearer(context);
            if (token.isEmpty()) return null;
            HttpURLConnection conn = (HttpURLConnection)
                    new URL(WEATHER_CLOUD_URL).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("User-Agent", UA);
            conn.setRequestProperty("Authorization",
                    "Bearer " + token);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(15000);
            boolean read = false;
            try {
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) return null;
                String json;
                try (InputStream in = conn.getInputStream()) {
                    json = new String(readAll(in, 64 * 1024),
                            StandardCharsets.UTF_8);
                }
                read = true;
                return new JSONObject(json);
            } finally {
                if (!read) conn.disconnect();
            }
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Refresh the resident notification's outside-temperature
     * line from the cloud weather state. Piggybacks on the
     * mail IDLE reconnect cadence like the room line (own
     * 20-minute throttle, no extra wakeups); failures keep
     * the previous value, which the weather tab's fallback
     * fetch also maintains.
     */
    static void refreshCloudWeatherSummary(Context context) {
        try {
            android.content.SharedPreferences prefs =
                    context.getSharedPreferences("news-ui",
                            Context.MODE_PRIVATE);
            long now = System.currentTimeMillis();
            if (now - saneTimestamp(prefs.getLong(
                    KEY_WEATHER_FETCH_AT, 0), now)
                    < ENV_FETCH_MIN_INTERVAL_MS) {
                return;
            }
            if (Pairing.bearer(context).isEmpty()) return;
            prefs.edit().putLong(KEY_WEATHER_FETCH_AT, now)
                    .apply();
            JSONObject cloud = fetchCloudWeather(context);
            JSONObject panel = buildCloudWeatherPanel(cloud, now);
            if (panel == null) return;
            long generatedAt = parseIsoMillis(
                    cloud.optString("generatedAt"));
            saveWeatherSummary(context, panel,
                    generatedAt > 0 ? generatedAt : now);
        } catch (Exception ignored) {
            // Keep the previous cached line.
        }
    }

    // Room temperature / CO2 for the same resident
    // notification (user request). Values come from the
    // homepanel-cloud environment state (native telemetry,
    // 15-minute buckets) via a lightweight GET with the
    // embedded assets token; the formatted line is cached in
    // prefs so building the notification never touches the
    // network. Fetches are throttled and piggyback on the
    // mail IDLE reconnect cadence.
    // v5: 室 -> 室温 label (2026-12-26). The v4 cache
    // held old-format text for up to 24h, so the device
    // kept showing 室 after 1.8.258 fixed the formatter;
    // the new key drops that cached line at once.
    private static final String KEY_ENV_SUMMARY =
            "environmentSummaryTextV5";
    private static final String KEY_ENV_SUMMARY_AT =
            "environmentSummaryAtV5";
    private static final String KEY_ENV_FETCH_AT =
            "environmentFetchAt";
    // The native telemetry source can pause for hours (PC off,
    // Onward, restart windows); a 2-hour expiry blanked the
    // room line for the rest of the day even though the last
    // observed values were still the best available. Keep the
    // last normal values for a day; only truly stale data
    // (over 24 hours without a newer observation) is dropped.
    private static final long ENV_SUMMARY_MAX_AGE_MS =
            24L * 60 * 60 * 1000;
    private static final long ENV_FETCH_MIN_INTERVAL_MS =
            20L * 60 * 1000;
    // Obfuscated in Routes (cloud endpoints).
    static final String ENVIRONMENT_URL =
            Routes.environmentUrl();

    /** "室温23.5℃ CO2 812ppm" or null (no ventilation alert). */
    static String formatEnvironmentSummary(JSONObject env) {
        if (env == null) return null;
        StringBuilder out = new StringBuilder();
        double temp = env.optDouble("temperature", Double.NaN);
        if (!Double.isNaN(temp)) {
            out.append("室温").append(String.format(
                    Locale.JAPAN, "%.1f", temp)).append("℃");
        }
        int co2 = env.optInt("co2", -1);
        if (co2 >= 0) {
            if (out.length() > 0) out.append(' ');
            out.append("CO2 ").append(co2).append("ppm");
        }
        return out.length() == 0 ? null : out.toString();
    }

    /** True while the cached room line may still be shown. */
    static boolean environmentSummaryFresh(long at, long now) {
        return summaryFresh(at, now, ENV_SUMMARY_MAX_AGE_MS);
    }

    /** Cached room line, or null when missing/stale. */
    static String environmentSummaryLine(Context context) {
        try {
            android.content.SharedPreferences prefs =
                    context.getSharedPreferences("news-ui",
                            Context.MODE_PRIVATE);
            String text = prefs.getString(KEY_ENV_SUMMARY, null);
            long at = prefs.getLong(KEY_ENV_SUMMARY_AT, 0);
            if (text == null) return null;
            if (!environmentSummaryFresh(
                    at, System.currentTimeMillis())) {
                return null;
            }
            // Legacy cached lines may still carry the old
            // one-char label; never show it again.
            return text.replaceFirst("^室(?=[0-9])", "室温");
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Refresh the cached room line from the cloud (throttled;
     * failures keep the previous value). Call off the UI
     * thread — the mail IDLE loop does, on its reconnect
     * cadence, so no extra wakeups are added.
     */
    static void refreshEnvironmentSummary(Context context) {
        // Same cadence refreshes the outside-temperature
        // line from the native-dashboard weather state.
        refreshCloudWeatherSummary(context);
        try {
            android.content.SharedPreferences prefs =
                    context.getSharedPreferences("news-ui",
                            Context.MODE_PRIVATE);
            long now = System.currentTimeMillis();
            long sinceFetch = now - saneTimestamp(
                    prefs.getLong(KEY_ENV_FETCH_AT, 0), now);
            // local-inbox-env-v1 env: at home the tablet
            // bridge serves the latest room values over
            // the LAN (5-minute panel cadence, no extra
            // wakeups: still piggybacked on the mail IDLE
            // loop), so the resident line keeps updating
            // with the internet line down as far as the
            // bridge's panel feed reaches. Cloud stays
            // the 20-minute-throttled fallback/outside
            // route; weather above is cache/cloud as
            // before.
            if (LocalDirect.eligible(context)
                    && sinceFetch >= 5L * 60 * 1000) {
                try {
                    byte[] bytes = LocalDirect.request(
                            context, "GET",
                            "/v1/environment", null,
                            64 * 1024, 8000);
                    JSONObject env = new JSONObject(
                            new String(bytes,
                                    StandardCharsets.UTF_8));
                    if (saveEnvironmentSummary(context,
                            prefs, env, now)) {
                        return;
                    }
                } catch (Exception e) {
                    LocalDirect.markDown();
                }
            }
            // Throttle on attempts, not only successes.
            if (sinceFetch < ENV_FETCH_MIN_INTERVAL_MS) {
                return;
            }
            String token = Pairing.bearer(context);
            if (token.isEmpty()) return;
            prefs.edit().putLong(KEY_ENV_FETCH_AT, now)
                    .apply();
            HttpURLConnection conn = (HttpURLConnection)
                    new URL(ENVIRONMENT_URL).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("User-Agent", UA);
            conn.setRequestProperty("Authorization",
                    "Bearer " + token);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(15000);
            boolean envRead = false;
            try {
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) return;
                String json;
                try (InputStream in = conn.getInputStream()) {
                    json = new String(readAll(in, 64 * 1024),
                            StandardCharsets.UTF_8);
                }
                envRead = true;
                saveEnvironmentSummary(context, prefs,
                        new JSONObject(json), now);
            } finally {
                if (!envRead) conn.disconnect();
            }
        } catch (Exception ignored) {
            // Keep the previous cached line; staleness
            // expiry drops it eventually.
        }
    }

    /** Cache a room line unless an older observation
     *  would replace a newer one. True when saved. */
    private static boolean saveEnvironmentSummary(
            Context context,
            android.content.SharedPreferences prefs,
            JSONObject env, long now) {
        String text = formatEnvironmentSummary(env);
        if (text == null) return false;
        long observedAt = env.optLong("observedAt", 0);
        long summaryAt = observedAt > 0
                ? clampFutureTimestamp(observedAt, now)
                : now;
        if (prefs.getString(KEY_ENV_SUMMARY, null) != null
                && summaryAt < saneTimestamp(prefs.getLong(
                        KEY_ENV_SUMMARY_AT, 0), now)) {
            prefs.edit()
                    .putLong(KEY_ENV_FETCH_AT, now)
                    .apply();
            return false;
        }
        prefs.edit()
                .putLong(KEY_ENV_FETCH_AT, now)
                .putString(KEY_ENV_SUMMARY, text)
                .putLong(KEY_ENV_SUMMARY_AT, summaryAt)
                .apply();
        return true;
    }

    private static double[] weatherLocation(Context context) {
        try {
            if (context.checkSelfPermission(
                    "android.permission.ACCESS_COARSE_LOCATION")
                    == PackageManager.PERMISSION_GRANTED) {
                LocationManager manager = (LocationManager) context
                        .getSystemService(Context.LOCATION_SERVICE);
                if (manager != null) {
                    String[] providers = {
                        LocationManager.NETWORK_PROVIDER,
                        LocationManager.GPS_PROVIDER,
                        LocationManager.PASSIVE_PROVIDER,
                    };
                    Location best = null;
                    for (String provider : providers) {
                        Location fix = manager
                                .getLastKnownLocation(provider);
                        if (fix != null && (best == null
                                || fix.getTime()
                                        > best.getTime())) {
                            best = fix;
                        }
                    }
                    // A days-old fix from another place must
                    // not pose as 現在地.
                    long nowMs = System.currentTimeMillis();
                    if (best != null
                            && nowMs - saneTimestamp(
                                    best.getTime(), nowMs)
                                    < 6L * 60 * 60 * 1000) {
                        return new double[]{best.getLatitude(),
                                best.getLongitude(), 1};
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return new double[]{WEATHER_DEFAULT_LAT,
                WEATHER_DEFAULT_LON, 0};
    }

    private static List<JSONObject> fetchWeatherItems(Context context)
            throws Exception {
        double[] location = weatherLocation(context);
        double lat = location[0];
        double lon = location[1];
        boolean deviceFix = location[2] > 0;
        // Native-dashboard weather first (same numbers as the
        // HomePanel panel); Open-Meteo below is the fallback
        // when the cloud copy is missing or stale.
        JSONObject cloud = fetchCloudWeather(context);
        JSONObject cloudPanel = buildCloudWeatherPanel(cloud,
                System.currentTimeMillis());
        if (cloudPanel != null) {
            long generatedAt = parseIsoMillis(
                    cloud.optString("generatedAt"));
            saveWeatherSummary(context, cloudPanel,
                    generatedAt > 0 ? generatedAt
                            : System.currentTimeMillis());
            List<JSONObject> items = new ArrayList<>();
            items.add(cloudPanel);
            try {
                JSONObject radar = fetchRainRadarItem(context,
                        lat, lon);
                if (radar != null) items.add(radar);
            } catch (Exception e) {
                Log.w(TAG, "rain radar failed: "
                        + shortError(e));
            }
            return items;
        }
        String url = "https://api.open-meteo.com/v1/forecast"
                + "?latitude=" + lat + "&longitude=" + lon
                + "&current=temperature_2m,relative_humidity_2m,"
                + "weather_code,wind_speed_10m,is_day"
                + "&hourly=temperature_2m,precipitation_probability,"
                + "weather_code,is_day"
                + "&daily=weather_code,temperature_2m_max,"
                + "temperature_2m_min,"
                + "precipitation_probability_max"
                + "&timezone=Asia%2FTokyo&forecast_days=7"
                + "&forecast_hours=48";
        JSONObject root = new JSONObject(fetchText(url));
        JSONObject current = root.optJSONObject("current");
        JSONObject hourly = root.optJSONObject("hourly");
        if (current == null || hourly == null) {
            throw new java.io.IOException("天気データがありません");
        }
        JSONArray times = hourly.optJSONArray("time");
        JSONArray temps = hourly.optJSONArray("temperature_2m");
        JSONArray pops = hourly.optJSONArray(
                "precipitation_probability");
        JSONArray codes = hourly.optJSONArray("weather_code");
        JSONArray isDays = hourly.optJSONArray("is_day");
        if (times == null || temps == null || codes == null) {
            throw new java.io.IOException("時間別予報がありません");
        }
        // Start the strip at the current JST hour, 24 hours wide
        // (Yahoo!天気 shows a horizontally sliding hourly strip).
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        String hourPrefix = String.format(Locale.JAPAN,
                "%04d-%02d-%02dT%02d",
                cal.get(java.util.Calendar.YEAR),
                cal.get(java.util.Calendar.MONTH) + 1,
                cal.get(java.util.Calendar.DAY_OF_MONTH),
                cal.get(java.util.Calendar.HOUR_OF_DAY));
        int start = 0;
        for (int i = 0; i < times.length(); i++) {
            if (times.optString(i).startsWith(hourPrefix)) {
                start = i;
                break;
            }
        }
        JSONArray strip = new JSONArray();
        for (int i = start; i < Math.min(times.length(), start + 24);
                i++) {
            String time = times.optString(i);
            JSONObject entry = new JSONObject();
            entry.put("time", time);
            entry.put("hour", time.length() >= 13
                    ? Integer.parseInt(time.substring(11, 13)) : 0);
            entry.put("day", time.length() >= 10
                    ? time.substring(5, 10).replace('-', '/') : "");
            entry.put("temp", temps.optDouble(i, Double.NaN));
            entry.put("pop", pops == null ? -1 : pops.optInt(i, -1));
            entry.put("code", codes.optInt(i, 3));
            entry.put("isDay", isDays == null ? -1
                    : isDays.optInt(i, -1));
            strip.put(entry);
        }
        JSONObject daily = root.optJSONObject("daily");
        int code = current.optInt("weather_code", 3);
        String place = deviceFix ? "現在地" : "既定地点";
        JSONObject panel = externalItem("天気",
                "天気 " + weatherCodeLabel(code),
                "weather://hourly", "Open-Meteo",
                System.currentTimeMillis());
        panel.put("weatherPanel", true);
        panel.put("marketOrder", 1);
        panel.put("commentsDisabled", true);
        panel.put("weatherPlace", place);
        panel.put("weatherCode", code);
        panel.put("weatherIsDay", current.optInt("is_day", -1));
        panel.put("weatherTemp",
                current.optDouble("temperature_2m", Double.NaN));
        panel.put("weatherHumidity",
                current.optInt("relative_humidity_2m", -1));
        panel.put("weatherWind",
                current.optDouble("wind_speed_10m", Double.NaN));
        if (daily != null) {
            JSONArray max = daily.optJSONArray("temperature_2m_max");
            JSONArray min = daily.optJSONArray("temperature_2m_min");
            JSONArray popMax = daily.optJSONArray(
                    "precipitation_probability_max");
            if (max != null && max.length() > 0) {
                panel.put("weatherMax", max.optDouble(0, Double.NaN));
            }
            if (min != null && min.length() > 0) {
                panel.put("weatherMin", min.optDouble(0, Double.NaN));
            }
            if (popMax != null && popMax.length() > 0) {
                panel.put("weatherPopMax", popMax.optInt(0, -1));
            }
        }
        if (daily != null) {
            JSONArray dTimes = daily.optJSONArray("time");
            JSONArray dCodes = daily.optJSONArray("weather_code");
            JSONArray dMax = daily.optJSONArray(
                    "temperature_2m_max");
            JSONArray dMin = daily.optJSONArray(
                    "temperature_2m_min");
            JSONArray dPop = daily.optJSONArray(
                    "precipitation_probability_max");
            if (dTimes != null && dCodes != null) {
                JSONArray week = new JSONArray();
                for (int i = 0; i < Math.min(7, dTimes.length());
                        i++) {
                    JSONObject day = new JSONObject();
                    day.put("date", dTimes.optString(i));
                    day.put("code", dCodes.optInt(i, 3));
                    day.put("max", dMax == null ? Double.NaN
                            : dMax.optDouble(i, Double.NaN));
                    day.put("min", dMin == null ? Double.NaN
                            : dMin.optDouble(i, Double.NaN));
                    day.put("pop", dPop == null ? -1
                            : dPop.optInt(i, -1));
                    week.put(day);
                }
                panel.put("weatherDaily", week);
            }
        }
        panel.put("weatherHourly", strip);
        panel.put("weatherPopLabel", "降水確率（今日最大）");
        panel.put("weatherSourceLabel", "Open-Meteo");
        panel.put("body", place + " " + weatherCodeLabel(code)
                + "\nデータ: Open-Meteo（時間別予報）");
        saveWeatherSummary(context, panel,
                System.currentTimeMillis());
        List<JSONObject> items = new ArrayList<>();
        items.add(panel);
        // Rain radar is best-effort: the hourly panel still shows
        // if JMA/GSI tiles fail.
        try {
            JSONObject radar = fetchRainRadarItem(context, lat, lon);
            if (radar != null) items.add(radar);
        } catch (Exception e) {
            Log.w(TAG, "rain radar failed: " + shortError(e));
        }
        return items;
    }

    /**
     * Latest JMA nowcast (hrpns) rain tiles over GSI pale base
     * tiles, composited at zoom 10 into a 768x512 PNG centered on
     * the location, with a center marker. Returns null when no
     * observed frame is published.
     */
    private static JSONObject fetchRainRadarItem(Context context,
            double lat, double lon) throws Exception {
        JSONArray entries = new JSONArray(fetchText(
                "https://www.jma.go.jp/bosai/jmatile/data/nowc/"
                        + "targetTimes_N1.json"));
        String baseTime = "";
        for (int i = 0; i < entries.length(); i++) {
            JSONObject entry = entries.optJSONObject(i);
            if (entry == null) continue;
            String base = entry.optString("basetime");
            if (!base.equals(entry.optString("validtime"))) continue;
            JSONArray elements = entry.optJSONArray("elements");
            boolean hrpns = false;
            if (elements != null) {
                for (int j = 0; j < elements.length(); j++) {
                    if ("hrpns".equals(elements.optString(j))) {
                        hrpns = true;
                    }
                }
            }
            if (hrpns && base.compareTo(baseTime) > 0) baseTime = base;
        }
        if (baseTime.isEmpty()) return null;
        // Same basetime + location already composited:
        // reuse the image instead of refetching 12-24
        // tiles and re-encoding the PNG on every refresh
        // (manual pulls within the same nowcast frame).
        String name = sha1("weather-radar-" + baseTime + "-"
                + Math.round(lat * 100) + "-"
                + Math.round(lon * 100)) + ".img";
        boolean composited = cachedImageDecodable(
                imageFile(context, name));
        int zoom = 10;
        int width = 768;
        int height = 512;
        double scale = Math.pow(2, zoom) * 256;
        double worldX = (lon + 180) / 360 * scale;
        double latRad = Math.max(-85.05112878,
                Math.min(85.05112878, lat)) * Math.PI / 180;
        double worldY = (1 - Math.log(Math.tan(latRad)
                + 1 / Math.cos(latRad)) / Math.PI) / 2 * scale;
        int left = (int) Math.round(worldX - width / 2.0);
        int top = (int) Math.round(worldY - height / 2.0);
        Bitmap bitmap = composited ? null
                : Bitmap.createBitmap(width, height,
                        Bitmap.Config.ARGB_8888);
        Canvas canvas = composited ? null : new Canvas(bitmap);
        if (canvas != null) {
            canvas.drawColor(Color.rgb(238, 240, 242));
        }
        Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
        int minTileX = Math.floorDiv(left, 256);
        int maxTileX = Math.floorDiv(left + width - 1, 256);
        int minTileY = Math.floorDiv(top, 256);
        int maxTileY = Math.floorDiv(top + height - 1, 256);
        // Base map first, rain overlay second (semi-transparent).
        // Tile budget: a blackholed tile server must not hold
        // the weather refresh for 24 sequential fetches; a
        // partial radar still renders.
        long tileDeadline = System.currentTimeMillis() + 20_000;
        for (int pass = 0; !composited && pass < 2; pass++) {
            paint.setAlpha(pass == 0 ? 255 : 200);
            for (int ty = minTileY; ty <= maxTileY; ty++) {
                for (int tx = minTileX; tx <= maxTileX; tx++) {
                    if (System.currentTimeMillis()
                            > tileDeadline) break;
                    String tileUrl = pass == 0
                            ? "https://cyberjapandata.gsi.go.jp/xyz/"
                                    + "pale/" + zoom + "/" + tx + "/"
                                    + ty + ".png"
                            : "https://www.jma.go.jp/bosai/jmatile/"
                                    + "data/nowc/" + baseTime
                                    + "/none/" + baseTime
                                    + "/surf/hrpns/" + zoom + "/" + tx
                                    + "/" + ty + ".png";
                    try {
                        // GSI base tiles are effectively
                        // static; cache them on disk so a
                        // radar refresh only fetches the
                        // rain overlay (half the tiles).
                        File tileCache = pass == 0
                                ? new File(new File(dir(context),
                                        "tiles"),
                                        "gsi-" + zoom + "-" + tx
                                                + "-" + ty
                                                + ".png")
                                : null;
                        byte[] bytes = null;
                        if (tileCache != null
                                && tileCache.exists()
                                && tileCache.length() > 0) {
                            bytes = readAll(new FileInputStream(
                                    tileCache));
                        }
                        if (bytes == null) {
                            bytes = fetchBytes(tileUrl,
                                    1024 * 1024);
                            if (tileCache != null
                                    && looksLikeImage(bytes)) {
                                try {
                                    tileCache.getParentFile()
                                            .mkdirs();
                                    File tileTmp = new File(
                                            tileCache
                                                    .getParentFile(),
                                            tileCache.getName()
                                                    + "."
                                                    + uniqueTmpSuffix()
                                                    + ".tmp");
                                    try (FileOutputStream os =
                                            new FileOutputStream(
                                                    tileTmp)) {
                                        os.write(bytes);
                                    }
                                    if (!tileTmp.renameTo(
                                            tileCache)) {
                                        tileTmp.delete();
                                    }
                                } catch (Exception ignored) {
                                }
                            }
                        }
                        // Sampled: remote tile bytes are
                        // size-capped compressed, but a
                        // crafted/huge-dimension image
                        // decoded unsampled is an OOM
                        // (an Error) waiting to kill us.
                        BitmapFactory.Options tileBounds =
                                new BitmapFactory.Options();
                        tileBounds.inJustDecodeBounds = true;
                        BitmapFactory.decodeByteArray(bytes,
                                0, bytes.length, tileBounds);
                        BitmapFactory.Options tileOpts =
                                new BitmapFactory.Options();
                        int tileSample = 1;
                        while (Math.max(tileBounds.outWidth,
                                tileBounds.outHeight)
                                / (tileSample * 2) >= 256) {
                            tileSample *= 2;
                        }
                        tileOpts.inSampleSize = tileSample;
                        Bitmap tile = BitmapFactory
                                .decodeByteArray(bytes, 0,
                                        bytes.length, tileOpts);
                        if (tile != null) {
                            canvas.drawBitmap(tile,
                                    tx * 256 - left, ty * 256 - top,
                                    paint);
                            tile.recycle();
                        }
                    } catch (Throwable ignored) {
                        // Missing tile = no rain / off-map; the
                        // base color shows through. Throwable
                        // so a decode OOM cannot kill us.
                    }
                }
            }
        }
        // Center marker (current/default location).
        if (!composited) {
        Paint marker = new Paint(Paint.ANTI_ALIAS_FLAG);
        marker.setColor(Color.rgb(220, 40, 40));
        canvas.drawCircle(width / 2f, height / 2f, 7, marker);
        marker.setStyle(Paint.Style.STROKE);
        marker.setStrokeWidth(3);
        marker.setColor(Color.WHITE);
        canvas.drawCircle(width / 2f, height / 2f, 7, marker);
        checkParallelTaskLive();
        File file = imageFile(context, name);
        file.getParentFile().mkdirs();
        File tmp = new File(file.getParentFile(),
                name + "." + uniqueTmpSuffix() + ".tmp");
        try (FileOutputStream os = new FileOutputStream(tmp)) {
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, os);
        }
        bitmap.recycle();
        checkParallelTaskLive();
        if (!tmp.renameTo(file)) {
            tmp.delete();
            throw new java.io.IOException("radar image write failed");
        }
        }
        // basetime is UTC (yyyyMMddHHmmss); label in JST.
        String label = baseTime;
        try {
            java.util.Calendar utc = java.util.Calendar.getInstance(
                    java.util.TimeZone.getTimeZone("UTC"));
            utc.set(Integer.parseInt(baseTime.substring(0, 4)),
                    Integer.parseInt(baseTime.substring(4, 6)) - 1,
                    Integer.parseInt(baseTime.substring(6, 8)),
                    Integer.parseInt(baseTime.substring(8, 10)),
                    Integer.parseInt(baseTime.substring(10, 12)), 0);
            SimpleDateFormat format = new SimpleDateFormat(
                    "M/d H:mm", Locale.JAPAN);
            format.setTimeZone(
                    java.util.TimeZone.getTimeZone("Asia/Tokyo"));
            label = format.format(utc.getTime());
        } catch (Exception ignored) {
        }
        JSONObject radar = externalItem("天気", "雨雲レーダー",
                "weather://radar", "気象庁",
                System.currentTimeMillis());
        radar.put("weatherRadar", true);
        radar.put("marketOrder", 2);
        radar.put("commentsDisabled", true);
        radar.put("image", name);
        radar.put("weatherRadarTime", label);
        radar.put("body", "雨雲レーダー " + label
                + " 時点\nデータ: 気象庁（降水ナウキャスト）"
                + "／地図: 国土地理院");
        return radar;
    }

    // ---- 株価 (full-time futures / FX, cf. nikkei225jp.com/cme) ----
    // Mostly instruments that trade around the clock (CME futures,
    // FX, WTI/gold futures) plus the Nikkei cash index as reference.
    // Values come from Yahoo Finance's public chart endpoint
    // (meta.regularMarketPrice etc.); nikkei225jp.com itself loads
    // its table via JS with no stable data endpoint. Each quote is
    // cached as an article-shaped item, so offline display, pull
    // refresh and Wi-Fi auto-refresh work unchanged; the same URL
    // per instrument means a refresh replaces the previous quote.
    // {display name, Yahoo symbol, decimals, nikkei225jp code}
    static final String[][] MARKET_INSTRUMENTS = {
        {"日経225先物（ラージ）", "NIY=F", "0", "717"},
        {"日経平均", "^N225", "0", "111"},
        {"ドル円", "JPY=X", "2", "511"},
        {"NYダウ先物", "YM=F", "0", "721"},
        {"ナスダック100先物", "NQ=F", "0", "214"},
        {"S&P500先物", "ES=F", "0", "213"},
        {"WTI原油先物", "CL=F", "2", "921"},
        {"NY金先物", "GC=F", "1", "931"},
        {"VIX恐怖指数", "^VIX", "2", "621"},
    };

    // Daily-granularity public data (1mo daily closes for
    // the 1週間比, fund NAV history) changes once a day,
    // but the 株価 refresh runs every sync cycle and every
    // 5 min in the foreground. Cache per JST date in prefs
    // (public market data, no encryption needed) so those
    // refreshes only fetch the intraday chart.
    private static String dailyCacheGet(Context context,
            String key) {
        try {
            String today = new SimpleDateFormat("yyyyMMdd",
                    Locale.JAPAN).format(new java.util.Date());
            String value = context.getSharedPreferences(
                    "market-cache", Context.MODE_PRIVATE)
                    .getString(key, null);
            if (value != null && value.startsWith(today + "\n")) {
                return value.substring(today.length() + 1);
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static void dailyCachePut(Context context,
            String key, String value) {
        try {
            String today = new SimpleDateFormat("yyyyMMdd",
                    Locale.JAPAN).format(new java.util.Date());
            context.getSharedPreferences("market-cache",
                    Context.MODE_PRIVATE).edit()
                    .putString(key, today + "\n" + value)
                    .apply();
        } catch (Exception ignored) {
        }
    }

    private static List<JSONObject> fetchMarketItems(
            Context context) throws Exception {
        List<JSONObject> items = Collections.synchronizedList(
                new ArrayList<>());
        List<Runnable> tasks = new ArrayList<>();
        java.util.concurrent.atomic.AtomicReference<Exception> error =
                new java.util.concurrent.atomic.AtomicReference<>();
        for (int i = 0; i < MARKET_INSTRUMENTS.length; i++) {
            final int order = i + 11; // held funds first
            final String[] inst = MARKET_INSTRUMENTS[i];
            tasks.add(() -> {
                try {
                    String symbol = java.net.URLEncoder.encode(
                            inst[1], "UTF-8");
                    // 5d/15m so the chart can slice a fixed
                    // last-24h window (a 1d range starts at the
                    // session open, only hours back for futures).
                    // meta.previousClose stays the prior session
                    // close at any range; chartPreviousClose does
                    // not, so parseYahooChart prefers the former.
                    String json = fetchText(
                            "https://query1.finance.yahoo.com"
                                    + "/v8/finance/chart/" + symbol
                                    + "?range=5d&interval=15m");
                    // Daily history for the 1週間比 + chart; a
                    // failure here only drops those, not the quote.
                    String history = dailyCacheGet(context,
                            "hist:" + inst[1]);
                    if (history == null) {
                        try {
                            history = fetchText(
                                    "https://query1.finance.yahoo.com"
                                            + "/v8/finance/chart/"
                                            + symbol
                                            + "?range=1mo&interval=1d");
                            dailyCachePut(context,
                                    "hist:" + inst[1], history);
                        } catch (Exception ignored) {
                        }
                    }
                    JSONObject item = parseYahooChart(json, history,
                            inst[0], Integer.parseInt(inst[2]), order,
                            inst[3]);
                    if (item != null) items.add(item);
                } catch (Exception e) {
                    error.compareAndSet(null, e);
                    Log.w(TAG, "market " + inst[1] + " failed: "
                            + shortError(e));
                }
            });
        }
        runParallel(tasks);
        if (items.isEmpty() && error.get() != null) throw error.get();
        Collections.sort(items, (a, b) -> Integer.compare(
                a.optInt("marketOrder", 0), b.optInt("marketOrder", 0)));
        return items;
    }

    static String formatMarketValue(double value, int decimals) {
        return String.format(Locale.JAPAN, "%,." + decimals + "f", value);
    }

    static JSONObject parseYahooChart(String json, String name,
            int decimals, int order, String nikkeiCode)
            throws Exception {
        return parseYahooChart(json, null, name, decimals, order,
                nikkeiCode);
    }

    /**
     * One Yahoo chart response -> cached 株価 item (null if no price).
     * historyJson (range=1mo&interval=1d, may be null) supplies the
     * daily closes for the 1週間比 (vs the close closest to 7 days
     * before the latest bar) and the sparkline/detail chart series.
     */
    static JSONObject parseYahooChart(String json, String historyJson,
            String name, int decimals, int order, String nikkeiCode)
            throws Exception {
        return parseYahooChart(json, historyJson, name, decimals,
                order, nikkeiCode, System.currentTimeMillis());
    }

    static JSONObject parseYahooChart(String json, String historyJson,
            String name, int decimals, int order, String nikkeiCode,
            long nowMs) throws Exception {
        JSONObject chart = new JSONObject(json).optJSONObject("chart");
        JSONArray result = chart == null
                ? null : chart.optJSONArray("result");
        JSONObject first = result == null || result.length() == 0
                ? null : result.optJSONObject(0);
        JSONObject meta = first == null
                ? null : first.optJSONObject("meta");
        if (meta == null || !meta.has("regularMarketPrice")) return null;
        double price = meta.optDouble("regularMarketPrice", 0);
        if (!(price > 0) || Double.isNaN(price)) return null;
        double prev = meta.optDouble("previousClose",
                meta.optDouble("chartPreviousClose", 0));
        double change = prev > 0 ? price - prev : 0;
        double pct = prev > 0 ? change / prev * 100 : 0;
        if (Math.abs(pct) < 0.005) pct = 0;
        long time = meta.optLong("regularMarketTime", 0) * 1000L;
        String priceText = formatMarketValue(price, decimals);
        String sign = change > 0 ? "+" : "";
        String changeText = prev > 0
                ? "前日比 " + sign
                        + formatMarketValue(change, decimals)
                        + " (" + sign
                        + String.format(Locale.JAPAN, "%.2f", pct) + "%)"
                : "";
        // Daily closes from the history response.
        java.util.List<Long> seriesTimes = new ArrayList<>();
        java.util.List<Double> seriesCloses = new ArrayList<>();
        if (historyJson != null) {
            try {
                JSONObject hChart = new JSONObject(historyJson)
                        .optJSONObject("chart");
                JSONArray hResult = hChart == null ? null
                        : hChart.optJSONArray("result");
                JSONObject hFirst = hResult == null
                        || hResult.length() == 0 ? null
                        : hResult.optJSONObject(0);
                JSONArray stamps = hFirst == null ? null
                        : hFirst.optJSONArray("timestamp");
                JSONObject indicators = hFirst == null ? null
                        : hFirst.optJSONObject("indicators");
                JSONArray quotes = indicators == null ? null
                        : indicators.optJSONArray("quote");
                JSONArray closes = quotes == null || quotes.length() == 0
                        ? null : quotes.optJSONObject(0)
                                .optJSONArray("close");
                if (stamps != null && closes != null) {
                    int n = Math.min(stamps.length(), closes.length());
                    for (int i = 0; i < n; i++) {
                        if (closes.isNull(i)) continue;
                        double close = closes.optDouble(i, 0);
                        if (close > 0) {
                            seriesTimes.add(stamps.optLong(i, 0));
                            seriesCloses.add(close);
                        }
                    }
                }
            } catch (Exception ignored) {
                seriesTimes.clear();
                seriesCloses.clear();
            }
        }
        double weekBase = 0;
        if (seriesCloses.size() >= 2) {
            long target = seriesTimes.get(seriesTimes.size() - 1)
                    - 7L * 24 * 60 * 60;
            long bestDiff = Long.MAX_VALUE;
            for (int i = 0; i < seriesCloses.size() - 1; i++) {
                long diff = Math.abs(seriesTimes.get(i) - target);
                if (diff < bestDiff) {
                    bestDiff = diff;
                    weekBase = seriesCloses.get(i);
                }
            }
            // A base 30 days away is not a 1週間比.
            if (bestDiff > 3L * 24 * 60 * 60) weekBase = 0;
        }
        double weekChange = weekBase > 0 ? price - weekBase : 0;
        if (Math.abs(weekChange) < 0.005) weekChange = 0;
        if (Math.abs(change) < 0.005) change = 0;
        double weekPct = weekBase > 0
                ? weekChange / weekBase * 100 : 0;
        if (Math.abs(weekPct) < 0.005) weekPct = 0;
        String weekSign = weekChange > 0 ? "+" : "";
        String weekText = weekBase > 0
                ? weekSign + formatMarketValue(weekChange, decimals)
                        + " (" + weekSign
                        + String.format(Locale.JAPAN, "%.2f", weekPct)
                        + "%)" : "";
        JSONObject item = externalItem("株価",
                name + "　" + priceText,
                "https://nikkei225jp.com/_ssi/if/?c=" + nikkeiCode,
                changeText, time);
        item.put("marketOrder", order);
        item.put("marketName", name);
        item.put("marketPrice", priceText);
        item.put("marketChange", changeText);
        item.put("marketUp", change >= 0);
        item.put("marketWeekChange", weekText);
        item.put("marketWeekPct", weekBase > 0
                ? weekSign + String.format(Locale.JAPAN, "%.2f",
                        weekPct) + "%" : "");
        item.put("marketWeekUp", weekChange >= 0);
        item.put("marketDecimals", decimals);
        if (seriesCloses.size() >= 2) {
            JSONArray series = new JSONArray();
            for (double close : seriesCloses) series.put(close);
            item.put("marketSeries", series);
            SimpleDateFormat day = new SimpleDateFormat("M/d",
                    Locale.JAPAN);
            day.setTimeZone(java.util.TimeZone.getTimeZone(
                    "Asia/Tokyo"));
            item.put("marketSeriesFrom", day.format(new java.util.Date(
                    seriesTimes.get(0) * 1000L)));
            item.put("marketSeriesTo", day.format(new java.util.Date(
                    seriesTimes.get(seriesTimes.size() - 1) * 1000L)));
        }
        // Intraday bars -> fixed last-24h chart window
        // [end-24h, end], end = fetch time ("now" at refresh).
        // Non-futures stop mid-window (cash close, VIX hours):
        // keep the last bar time + the last close before the
        // window so the UI can shade the flat gap after the
        // close and label when trading ended.
        try {
            JSONArray stamps = first.optJSONArray("timestamp");
            JSONObject indicators = first.optJSONObject("indicators");
            JSONArray quotes = indicators == null ? null
                    : indicators.optJSONArray("quote");
            JSONArray closes = quotes == null || quotes.length() == 0
                    ? null : quotes.optJSONObject(0)
                            .optJSONArray("close");
            if (stamps != null && closes != null) {
                long endMs = Math.max(nowMs, time);
                long fromMs = endMs - 24L * 60 * 60 * 1000;
                JSONArray dayTimes = new JSONArray();
                JSONArray dayValues = new JSONArray();
                long prevTimeMs = 0;
                double prevValue = 0;
                long lastTimeMs = 0;
                int n = Math.min(stamps.length(), closes.length());
                for (int i = 0; i < n; i++) {
                    if (closes.isNull(i)) continue;
                    double close = closes.optDouble(i, 0);
                    long barMs = stamps.optLong(i, 0) * 1000L;
                    if (close <= 0 || barMs <= 0 || barMs > endMs) {
                        continue;
                    }
                    lastTimeMs = barMs;
                    if (barMs < fromMs) {
                        prevTimeMs = barMs;
                        prevValue = close;
                    } else {
                        dayTimes.put(barMs);
                        dayValues.put(close);
                    }
                }
                if (lastTimeMs > 0) {
                    item.put("marketDayTimes", dayTimes);
                    item.put("marketDayValues", dayValues);
                    item.put("marketChartEnd", endMs);
                    item.put("marketLastBar", lastTimeMs);
                    if (prevValue > 0) {
                        item.put("marketDayPrevTime", prevTimeMs);
                        item.put("marketDayPrevValue", prevValue);
                    }
                }
            }
        } catch (Exception ignored) {
        }
        item.put("commentsDisabled", true);
        item.put("commentsExhausted", true);
        StringBuilder body = new StringBuilder();
        body.append(name).append("\n\n");
        body.append("現在値　").append(priceText).append("\n");
        if (prev > 0) {
            body.append(changeText).append("\n");
        }
        if (weekBase > 0) {
            body.append("1週間比　").append(weekText).append("\n");
            body.append("1週間前終値　")
                    .append(formatMarketValue(weekBase, decimals))
                    .append("\n");
        }
        if (prev > 0) {
            body.append("前日終値　")
                    .append(formatMarketValue(prev, decimals))
                    .append("\n");
        }
        double high = meta.optDouble("regularMarketDayHigh", 0);
        double low = meta.optDouble("regularMarketDayLow", 0);
        if (high > 0) {
            body.append("高値　")
                    .append(formatMarketValue(high, decimals))
                    .append("\n");
        }
        if (low > 0) {
            body.append("安値　")
                    .append(formatMarketValue(low, decimals))
                    .append("\n");
        }
        if (time > 0) {
            body.append("時刻　").append(new SimpleDateFormat(
                    "M/d(E) H:mm", Locale.JAPAN)
                    .format(new java.util.Date(time))).append("\n");
        }
        body.append("\n出典: Yahoo Finance（遅延あり）／"
                + "参考: nikkei225jp.com");
        item.put("body", body.toString());
        return item;
    }

    // ---- 資産 (Money Forward ME via homepanel-cloud) ----
    // The daily Muse job reads Money Forward balances/holdings and
    // POSTs a snapshot to the cloud (R2); this app only reads it
    // back as a paired device (see Pairing).
    static final String ASSETS_URL = Routes.assetsUrl();
    static final String CARD_USAGE_URL = Routes.cardUsageUrl();
    /** Monthly card budget scale, same as the native panel. */
    static final long CARD_BUDGET_YEN = 30_000;
    /** Aggregation runs 08:00/20:00 JST; past 13h a run was
     *  missed (Muse outage), past 26h both runs were missed. */
    static final long AGGREGATION_STALE_MS = 13L * 3600_000;
    static final long AGGREGATION_WARN_MS = 26L * 3600_000;
    /** Grace after a scheduled 08:00/20:00 aggregation before
     *  the app revalidates its cached copy on tab display. */
    static final long AGGREGATION_SLOT_GRACE_MS = 15L * 60_000;

    /** Aggregation timestamp of a card-usage record (the
     *  cloud sends ISO updatedAt). */
    static long cardUpdatedAtMs(JSONObject card) {
        if (card == null) return 0;
        long epoch = card.optLong("updatedAt", 0);
        if (epoch > 0) return epoch;
        epoch = parseIsoDate(card.optString("updatedAt"));
        if (epoch > 0) return epoch;
        epoch = card.optLong("updated_at", 0);
        if (epoch > 0) return epoch;
        return parseIsoDate(card.optString("updated_at"));
    }

    /**
     * Freshness label for the 資産 tab status line: the
     * aggregation time itself (not when the app fetched it),
     * with a delay note once a scheduled run was missed.
     */
    static String freshnessText(long updatedAt, long now) {
        if (saneTimestamp(updatedAt, now) <= 0) {
            return "集計時刻不明";
        }
        updatedAt = clampFutureTimestamp(updatedAt, now);
        SimpleDateFormat format = new SimpleDateFormat(
                "M/d HH:mm", Locale.JAPAN);
        format.setTimeZone(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        // Always just the aggregation time (2026-12-25 user
        // request: no delay note, however old the payload).
        return "集計 " + format.format(
                new java.util.Date(updatedAt));
    }

    /**
     * True when the cached aggregation predates the latest
     * scheduled 08:00/20:00 JST run (plus a grace for the run
     * itself): the cloud may already hold a newer payload
     * that the 3h sync rotation has not picked up yet, so
     * showing the 家計簿 tab revalidates once (ETag) instead
     * of waiting for the rotation. The numbers themselves
     * are never recomputed on-device (2026-12-20: the old
     * on-device fallback was abolished; the last received
     * cloud payload is shown as-is, however old).
     */
    static boolean aggregationSlotDue(long updatedAt, long now) {
        if (updatedAt <= 0) return true;
        if (isFutureTimestamp(updatedAt, now)) return false;
        java.util.Calendar cal = java.util.Calendar
                .getInstance(java.util.TimeZone
                        .getTimeZone("Asia/Tokyo"));
        cal.setTimeInMillis(now);
        int hour = cal.get(java.util.Calendar.HOUR_OF_DAY);
        // Latest scheduled slot at or before now.
        cal.set(java.util.Calendar.MINUTE, 0);
        cal.set(java.util.Calendar.SECOND, 0);
        cal.set(java.util.Calendar.MILLISECOND, 0);
        if (hour >= 20) {
            cal.set(java.util.Calendar.HOUR_OF_DAY, 20);
        } else if (hour >= 8) {
            cal.set(java.util.Calendar.HOUR_OF_DAY, 8);
        } else {
            cal.add(java.util.Calendar.DAY_OF_MONTH, -1);
            cal.set(java.util.Calendar.HOUR_OF_DAY, 20);
        }
        long slot = cal.getTimeInMillis();
        return now >= slot + AGGREGATION_SLOT_GRACE_MS
                && updatedAt < slot;
    }

    // ---- last received cloud payloads (assets / card) ----
    // The raw JSON exactly as received, encrypted at rest,
    // with its ETag for conditional revalidation. Display
    // always derives from these payloads (or the derived-row
    // store cache); amounts are never recomputed on-device,
    // so a delayed aggregation simply shows the previous
    // payload with its aggregation time.
    private static final String CLOUD_CACHE_PREFS =
            "cloud-asset-cache";

    private static JSONObject cachedCloudPayload(
            Context context, String key) {
        try {
            String json = KeystoreCrypto.loadSecret(
                    context.getSharedPreferences(
                            CLOUD_CACHE_PREFS,
                            Context.MODE_PRIVATE),
                    key, ASSETS_CRYPTO);
            return json.isEmpty() ? null : new JSONObject(json);
        } catch (Exception e) {
            return null;
        }
    }

    private static void saveCloudPayload(Context context,
            String key, String etagKey, JSONObject payload,
            String etag) {
        android.content.SharedPreferences prefs =
                context.getSharedPreferences(CLOUD_CACHE_PREFS,
                        Context.MODE_PRIVATE);
        // Encrypted at rest; on encryption failure the
        // payload still displays, it just is not cached
        // (never a plaintext fallback). The ETag is only
        // kept alongside a cached body it can revalidate.
        boolean saved = KeystoreCrypto.saveSecret(prefs, key,
                payload.toString(), ASSETS_CRYPTO);
        prefs.edit().putString(etagKey,
                saved && etag != null ? etag : "").apply();
    }

    private static String cachedCloudEtag(Context context,
            String etagKey, String key) {
        android.content.SharedPreferences prefs =
                context.getSharedPreferences(CLOUD_CACHE_PREFS,
                        Context.MODE_PRIVATE);
        String etag = prefs.getString(etagKey, "");
        // An ETag without its cached body cannot answer a
        // 304; revalidate unconditionally instead.
        if (etag == null || etag.isEmpty()
                || cachedCloudPayload(context, key) == null) {
            return "";
        }
        return etag;
    }

    private static List<JSONObject> fetchAssetItems(Context context,
            String view)
            throws Exception {
        String token = Pairing.bearer(context);
        if (token.isEmpty()) {
            throw new java.io.IOException(
                    "資産データを取得できません"
                            + "（設定の端末ペアリングを確認）");
        }
        JSONObject snapshot = fetchAssetsCloud(context, token);
        if ("market".equals(view)) {
            // 株価 category (moved from the bottom tab):
            // futures/FX instruments plus the NAV of each
            // 投資信託 currently held (from the MF snapshot,
            // so fund kinds follow buys/sells automatically).
            // Own assets (held funds) at the very top,
            // then futures/FX instruments.
            List<JSONObject> market =
                    fetchFundNavItems(context, snapshot);
            market.addAll(fetchMarketItems(context));
            return market;
        }
        JSONObject card = fetchCardUsage(context, token);
        ASSET_SNAPSHOT_HOLDER.set(
                new JSONObject[] {snapshot, card});
        return parseAssetSnapshot(snapshot, card, view);
    }

    /**
     * Asset snapshot from the cloud, conditional on the
     * cached copy's ETag: unchanged payloads answer 304 and
     * the received copy is reused. Any failure throws, so
     * the derived-row cache stays on screen untouched.
     */
    private static JSONObject fetchAssetsCloud(Context context,
            String token) throws Exception {
        // lan-sync-v1: at home the tablet bridge serves
        // its cached aggregation over the LAN (HMAC
        // verified, amounts verbatim -- never recomputed
        // or estimated here). A LAN copy older than the
        // cached one never replaces it; any LAN failure
        // falls through to the cloud route unchanged.
        try {
            JSONObject lan = new JSONObject(new String(
                    LocalDirect.get(context,
                            "/v1/finance/assets",
                            1024 * 1024),
                    StandardCharsets.UTF_8));
            if (lan.has("totalYen")) {
                JSONObject cached = cachedCloudPayload(
                        context, "assetsJson");
                long lanAt = parseIsoDate(
                        lan.optString("updatedAt"));
                long cachedAt = cached == null ? 0
                        : parseIsoDate(cached.optString(
                                "updatedAt"));
                if (cached == null || lanAt >= cachedAt) {
                    saveCloudPayload(context, "assetsJson",
                            "assetsEtag", lan, "");
                    return lan;
                }
                return cached;
            }
        } catch (Exception ignored) {
            // Not home / bridge down: cloud below.
        }
        String etag = cachedCloudEtag(
                context, "assetsEtag", "assetsJson");
        HttpURLConnection conn = (HttpURLConnection)
                new URL(ASSETS_URL).openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setRequestProperty("User-Agent", UA);
        conn.setRequestProperty("Authorization",
                "Bearer " + token);
        if (!etag.isEmpty()) {
            conn.setRequestProperty("If-None-Match", etag);
        }
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(15000);
        boolean snapshotRead = false;
        try {
            int status = conn.getResponseCode();
            if (status == 304) {
                JSONObject cached = cachedCloudPayload(
                        context, "assetsJson");
                if (cached != null) {
                    snapshotRead = true;
                    return cached;
                }
                throw new java.io.IOException(
                        "資産データを取得できません");
            }
            if (status == 401 || status == 403) {
                throw new java.io.IOException(
                        "資産データの認証に失敗しました"
                                + "（設定の端末ペアリングを確認）");
            }
            if (status == 404) {
                throw new java.io.IOException(
                        "資産データ未取得（毎朝8時に更新）");
            }
            if (status < 200 || status >= 300) {
                throw new java.io.IOException("HTTP " + status);
            }
            String json;
            try (InputStream in = conn.getInputStream()) {
                json = new String(readAll(in, 1024 * 1024),
                        StandardCharsets.UTF_8);
            }
            JSONObject snapshot = new JSONObject(json);
            snapshotRead = true;
            saveCloudPayload(context, "assetsJson",
                    "assetsEtag", snapshot,
                    conn.getHeaderField("ETag"));
            return snapshot;
        } finally {
            if (!snapshotRead) conn.disconnect();
        }
    }

    /**
     * Union store mail rows with the IMAP inbox cache (which
     * notification prefetch keeps current). Cache rows win on
     * duplicate mailId; result newest-first.
     */
    // Derived mail rows for the current inbox-cache
    // version: rebuilding them (snapshot sort + 100 item
    // JSONs with bodies) on every list load was pure
    // latency when nothing had changed. Rows are shared;
    // the only mutation callers make is the idempotent
    // local-read flag, and a server-side flag flip bumps
    // the version and rebuilds.
    private static volatile JSONArray cachedMailRows;
    private static volatile long cachedMailRowsVersion = -1;

    static JSONArray mergeCachedMail(Context context,
            JSONArray stored) {
        long version = GmailImap.inboxCacheVersion();
        if (stored.length() == 0
                && cachedMailRows != null
                && cachedMailRowsVersion == version) {
            return cachedMailRows;
        }
        try {
            List<JSONObject> cached = parseMailSnapshot(
                    GmailImap.cachedInboxSnapshot(context),
                    java.util.Collections.emptySet());
            if (cached.isEmpty()) return stored;
            if (stored.length() == 0) {
                JSONArray out = new JSONArray();
                for (JSONObject mail : cached) out.put(mail);
                if (GmailImap.inboxCacheVersion() == version) {
                    cachedMailRows = out;
                    cachedMailRowsVersion = version;
                }
                return out;
            }
            java.util.Map<String, JSONObject> byId =
                    new java.util.LinkedHashMap<>();
            for (int i = 0; i < stored.length(); i++) {
                JSONObject mail = stored.optJSONObject(i);
                if (mail != null) {
                    byId.put(mail.optString("mailId"), mail);
                }
            }
            for (JSONObject mail : cached) {
                byId.put(mail.optString("mailId"), mail);
            }
            List<JSONObject> merged =
                    new ArrayList<>(byId.values());
            sortNewestFirst(merged);
            JSONArray out = new JSONArray();
            for (JSONObject mail : merged) out.put(mail);
            return out;
        } catch (Exception ignored) {
            return stored;
        }
    }

    // ---- メール (Gmail inbox, standalone via IMAP) ----
    // The device connects directly to imap.gmail.com with a
    // Google app password entered once in the app (GmailImap);
    // no Muse / cloud intermediary. Rows reuse the article
    // shape: title = subject, source = sender, description =
    // snippet, body = full text. Read-only: BODY.PEEK never
    // marks mail as read; send / archive stay in Gmail.
    private static List<JSONObject> fetchMailItems(Context context)
            throws Exception {
        if (!GmailImap.isConfigured(context)) {
            // Fresh device before mail setup: refresh is a
            // no-op, not a failure (and never a crash path).
            return new ArrayList<>();
        }
        JSONObject snapshot = GmailImap.fetchInboxSnapshot(context);
        // Apply on-device read state (server stays BODY.PEEK).
        // Both the ordered id list MainActivity maintains and
        // the legacy set count; reading only the legacy set
        // left locally-read mail stored as unread.
        java.util.Set<String> read;
        try {
            android.content.SharedPreferences prefs =
                    context.getSharedPreferences(
                            "news-ui", Context.MODE_PRIVATE);
            read = parseMailReadIds(
                    prefs.getString("mailReadIdsOrdered", ""),
                    prefs.getStringSet("mailReadIds",
                            java.util.Collections.emptySet()));
        } catch (ClassCastException e) {
            // Corrupt-typed prefs read as no local read state;
            // the UI re-applies its own copy on display.
            read = java.util.Collections.emptySet();
        }
        // Read state is applied while parsing, never by
        // mutating the snapshot: its rows are the inbox
        // cache's own objects, and flipping their unread
        // flag here made every later refresh see a phantom
        // flag change and rewrite the cache.
        return parseMailSnapshot(snapshot, read);
    }

    /** Locally-read mail ids from the ordered list plus the
     *  legacy set (either may be absent/corrupt-typed). */
    static java.util.Set<String> parseMailReadIds(
            String ordered, java.util.Set<String> legacy) {
        java.util.Set<String> read = new HashSet<>();
        if (ordered != null) {
            for (String id : ordered.split("\n")) {
                if (!id.isEmpty()) read.add(id);
            }
        }
        if (legacy != null) read.addAll(legacy);
        return read;
    }

    static List<JSONObject> parseMailSnapshot(JSONObject snapshot,
            java.util.Set<String> readIds) throws Exception {
        JSONArray messages = snapshot.optJSONArray("messages");
        List<JSONObject> items = new ArrayList<>();
        if (messages == null) return items;
        for (int i = 0; i < messages.length(); i++) {
            JSONObject mail = messages.optJSONObject(i);
            if (mail == null) continue;
            String id = mail.optString("id");
            boolean unread = mail.optBoolean("unread", false)
                    && (readIds == null
                            || !readIds.contains(id));
            JSONObject item = new JSONObject();
            item.put("url", "mail:" + id);
            item.put("mailId", id);
            String subject = mail.optString("subject").trim();
            item.put("title", subject.isEmpty() ? "（件名なし）" : subject);
            item.put("source", mail.optString("from"));
            item.put("description", mail.optString("snippet"));
            String body = mail.optString("body");
            if (body.trim().isEmpty()) body = mail.optString("snippet");
            JSONArray attachments =
                    mail.optJSONArray("attachments");
            if (attachments != null && attachments.length() > 0) {
                StringBuilder note = new StringBuilder();
                note.append("\n\n添付ファイル（名前のみ）:");
                for (int k = 0; k < attachments.length(); k++) {
                    JSONObject attachment =
                            attachments.optJSONObject(k);
                    if (attachment == null) continue;
                    note.append("\n・")
                            .append(attachment.optString("name"));
                    long size = attachment.optLong("size", -1);
                    if (size >= 0) {
                        note.append("（").append(size / 1024)
                                .append(" KB）");
                    }
                }
                body = body + note;
            }
            item.put("body", body);
            item.put("pubEpoch", mail.optLong("dateMs", 0));
            item.put("unread", unread);
            item.put("commentsDisabled", true);
            item.put("commentCount", 0);
            item.put("comments", new JSONArray());
            items.add(item);
        }
        sortNewestFirst(items);
        return items;
    }

    /** Fund name keyword -> Yahoo! Finance JP fund code. */
    static final String[][] FUND_CODES = {
        {"iFreeNEXT FANG+", "04311181"},
        {"iFreeレバレッジFANG+", "04314208"},
        {"eMAXIS Slim 米国株式", "03311187"},
        {"eMAXIS Slim S&P500", "03311187"},
        {"楽天日本株4.3倍ブル", "9I31115A"},
    };

    /** MF holding names vary in spacing / full-width digits. */
    static String normalizeFundName(String name) {
        if (name == null) return "";
        StringBuilder out = new StringBuilder();
        for (char c : name.toCharArray()) {
            if (c == ' ' || c == '\u3000') continue;
            if (c >= '\uff10' && c <= '\uff19') {
                c = (char) ('0' + c - '\uff10');
            } else if (c == '\uff0e') {
                c = '.';
            } else if (c == '\uff0b') {
                c = '+';
            }
            out.append(c);
        }
        return out.toString();
    }

    static String fundCodeForName(String name) {
        String normalized = normalizeFundName(name);
        if (normalized.isEmpty()) return "";
        for (String[] entry : FUND_CODES) {
            if (normalized.contains(
                    normalizeFundName(entry[0]))) {
                return entry[1];
            }
        }
        return "";
    }

    /** {navYen, changeText, dateText} from a Yahoo JP fund page. */
    static String[] parseFundNav(String html) {
        if (html == null) return null;
        int anchor = html.indexOf("CommonPriceBoard__price");
        String segment = anchor >= 0
                ? html.substring(anchor,
                        Math.min(html.length(), anchor + 4000))
                : html;
        String text = segment.replaceAll("<[^>]+>", " ")
                .replaceAll("\\s+", " ");
        java.util.regex.Matcher m = java.util.regex.Pattern.compile(
                "([0-9,]+)\\s*前日比\\s*([+-]?[0-9,]+)"
                        + "\\s*\\(\\s*([+-]?[0-9.]+)\\s*%\\s*\\)"
                        + "\\s*([0-9]{1,2}/[0-9]{1,2})")
                .matcher(text);
        if (!m.find()) return null;
        return new String[] {m.group(1),
                m.group(2) + " (" + m.group(3) + "%)", m.group(4)};
    }

    /**
     * NAV history rows {date, navYen, changeYen} (newest first)
     * from a Yahoo JP fund /history page. This is the graph
     * series for held funds; the quote page alone has no series.
     */
    static java.util.List<String[]> parseFundHistory(String html) {
        java.util.List<String[]> rows = new ArrayList<>();
        if (html == null) return rows;
        String text = html.replaceAll("<[^>]+>", " ")
                .replaceAll("\\s+", " ");
        java.util.regex.Matcher m = java.util.regex.Pattern.compile(
                "(20[0-9]{2}/[0-9]{1,2}/[0-9]{1,2})\\s+"
                        + "([0-9,]+)\\s+([+-][0-9,]+)")
                .matcher(text);
        java.util.Set<String> seen = new HashSet<>();
        while (m.find() && rows.size() < 60) {
            if (seen.add(m.group(1))) {
                rows.add(new String[] {
                        m.group(1), m.group(2), m.group(3)});
            }
        }
        return rows;
    }

    /** "+123 (+0.45%)" style, matching futures change text. */
    static String signedFundChange(String change) {
        if (change == null || change.isEmpty()
                || change.startsWith("-")
                || change.startsWith("+")) {
            return change == null ? "" : change;
        }
        return "+" + change.replace("(", "(+");
    }

    /**
     * NAV rows for the 投資信託 in the current MF snapshot.
     * Kinds follow holdings: a sold fund disappears, a newly
     * bought one appears (NAV shown when its code is known;
     * otherwise the holding value is shown instead).
     */
    private static List<JSONObject> fetchFundNavItems(
            Context context, JSONObject snapshot)
            throws Exception {
        List<JSONObject> items = new ArrayList<>();
        JSONArray holdings = snapshot.optJSONArray("holdings");
        if (holdings == null) return items;
        int order = 1;
        for (int i = 0; i < holdings.length(); i++) {
            JSONObject holding = holdings.optJSONObject(i);
            if (holding == null
                    || !"投資信託".equals(
                            holding.optString("category"))) {
                continue;
            }
            String name = holding.optString("name");
            long value = holding.optLong("valueYen", 0);
            if (name.isEmpty() || value <= 0) continue;
            String code = fundCodeForName(name);
            // NAV + graph series from the Yahoo JP history page
            // (one fetch; the quote page has no series and its
            // markup broke the old parser, which silently fell
            // back to showing the holding value).
            java.util.List<String[]> history =
                    new ArrayList<>();
            if (!code.isEmpty()) {
                // NAV history page is a full HTML fetch per
                // fund per refresh; the parsed rows change
                // once a day, so cache them per JST date.
                String cachedNav = dailyCacheGet(context,
                        "nav:" + code);
                if (cachedNav != null) {
                    try {
                        JSONArray rows =
                                new JSONArray(cachedNav);
                        for (int r = 0; r < rows.length(); r++) {
                            JSONArray row =
                                    rows.optJSONArray(r);
                            if (row != null
                                    && row.length() >= 3) {
                                history.add(new String[] {
                                    row.optString(0),
                                    row.optString(1),
                                    row.optString(2)});
                            }
                        }
                    } catch (Exception ignored) {
                        history.clear();
                    }
                }
                if (history.isEmpty()) {
                    try {
                        history = parseFundHistory(fetchText(
                                "https://finance.yahoo.co.jp/quote/"
                                        + code + "/history"));
                        if (!history.isEmpty()) {
                            JSONArray rows = new JSONArray();
                            for (String[] row : history) {
                                JSONArray entry = new JSONArray();
                                entry.put(row[0]);
                                entry.put(row[1]);
                                entry.put(row[2]);
                                rows.put(entry);
                            }
                            dailyCachePut(context,
                                    "nav:" + code,
                                    rows.toString());
                        }
                    } catch (Exception ignored) {
                    }
                }
            }
            String[] latest = history.isEmpty()
                    ? null : history.get(0);
            long navYen = latest == null ? 0 : parseYenAmount(
                    latest[1]);
            long changeYen = latest == null ? 0
                    : parseYenAmount(latest[2]);
            boolean hasNav = navYen > 0;
            String price = hasNav
                    ? formatMarketValue(navYen, 0)
                    : formatYen(value);
            String change;
            if (hasNav) {
                long prev = navYen - changeYen;
                double pct = prev > 0
                        ? changeYen * 100.0 / prev : 0;
                String sign = changeYen > 0 ? "+" : "";
                change = "前日比 " + sign
                        + formatMarketValue(changeYen, 0)
                        + " (" + sign + String.format(
                                Locale.JAPAN, "%.2f", pct)
                        + "%)";
            } else {
                change = "保有評価額（基準価額未対応）";
            }
            JSONObject item = externalItem("資産",
                    name + "　" + price,
                    code.isEmpty()
                            ? "https://moneyforward.com/#fund-"
                                    + order
                            : "https://finance.yahoo.co.jp/quote/"
                                    + code,
                    change, System.currentTimeMillis());
            item.put("marketOrder", order++);
            item.put("marketName", name);
            item.put("marketPrice", price);
            item.put("marketChange", change);
            item.put("marketUp", !hasNav || changeYen >= 0);
            item.put("marketDecimals", 0);
            item.put("marketFund", true);
            if (history.size() >= 2) {
                // Ascending NAV series for sparkline/detail chart.
                JSONArray series = new JSONArray();
                for (int j = history.size() - 1; j >= 0; j--) {
                    series.put((double) parseYenAmount(
                            history.get(j)[1]));
                }
                item.put("marketSeries", series);
                item.put("marketSeriesFrom",
                        history.get(history.size() - 1)[0]
                                .substring(5));
                item.put("marketSeriesTo",
                        latest[0].substring(5));
            }
            item.put("commentsDisabled", true);
            item.put("commentsExhausted", true);
            item.put("body", name + "\n\n"
                    + (hasNav
                            ? "基準価額　¥" + price + "（"
                                    + latest[0].substring(5)
                                    + "）\n" + change + "\n"
                            : "")
                    + "保有評価額　" + formatYen(value)
                    + "\n\n出典: Yahoo!ファイナンス／"
                    + "マネーフォワード ME保有");
            items.add(item);
        }
        return items;
    }

    /** "94,111" / "+4,077" / "-695" -> yen amount (0 on junk). */
    static long parseYenAmount(String text) {
        if (text == null) return 0;
        try {
            return Long.parseLong(text.replace(",", "")
                    .replace("+", "").trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /**
     * Credit-card usage （使った額）: only the Muse
     * aggregation served from the cloud, conditional on
     * the cached copy's ETag. A failed fetch keeps the
     * last received payload (never an on-device
     * re-aggregation; abolished 2026-12-20), and null only
     * when nothing has ever been received, so the 資産 tab
     * still shows without the card section.
     */
    private static JSONObject fetchCardUsage(Context context,
            String token) {
        // lan-sync-v1: LAN first at home (see assets);
        // a stale LAN copy defers to the cloud, and the
        // last received payload still wins over nothing.
        try {
            JSONObject lan = new JSONObject(new String(
                    LocalDirect.get(context,
                            "/v1/finance/card-usage",
                            256 * 1024),
                    StandardCharsets.UTF_8));
            if (lan.has("monthTotalYen")) {
                JSONObject cached = cachedCloudPayload(
                        context, "cardJson");
                if (cached == null || cardUpdatedAtMs(lan)
                        >= cardUpdatedAtMs(cached)) {
                    saveCloudPayload(context, "cardJson",
                            "cardEtag", lan, "");
                    return lan;
                }
            }
        } catch (Exception ignored) {
            // Not home / bridge down: cloud below.
        }
        JSONObject cloud = fetchCardUsageCloud(context, token);
        if (cloud != null) return cloud;
        return cachedCloudPayload(context, "cardJson");
    }

    private static JSONObject fetchCardUsageCloud(
            Context context, String token) {
        String etag = cachedCloudEtag(
                context, "cardEtag", "cardJson");
        HttpURLConnection conn = null;
        boolean cardRead = false;
        try {
            conn = (HttpURLConnection)
                    new URL(CARD_USAGE_URL).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("User-Agent", UA);
            conn.setRequestProperty("Authorization",
                    "Bearer " + token);
            if (!etag.isEmpty()) {
                conn.setRequestProperty("If-None-Match", etag);
            }
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(15000);
            int status = conn.getResponseCode();
            if (status == 304) {
                cardRead = true;
                return cachedCloudPayload(context, "cardJson");
            }
            if (status < 200 || status >= 300) return null;
            String json;
            try (InputStream in = conn.getInputStream()) {
                json = new String(readAll(in, 256 * 1024),
                        StandardCharsets.UTF_8);
            }
            JSONObject card = new JSONObject(json);
            cardRead = true;
            if (!card.has("monthTotalYen")) return null;
            saveCloudPayload(context, "cardJson", "cardEtag",
                    card, conn.getHeaderField("ETag"));
            return card;
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null && !cardRead) conn.disconnect();
        }
    }

    /**
     * Recent-item label: merchant plus the optional detail
     * annotation (abbreviated Amazon product name matched from
     * the order-confirmation mail), e.g. "AMAZON CO JP (イヤホン)".
     * Pie aggregation stays by place.
     */
    static String cardPlaceLabel(JSONObject item) {
        String place = item.optString("place").trim();
        String detail = item.optString("detail").trim();
        return detail.isEmpty() ? place : place + " (" + detail + ")";
    }

    /**
     * Second-line label for the spent-items list: the detail
     * annotation alone in parentheses, e.g. "(イヤホン)", so the
     * first line stays "date + merchant" and the product name
     * is not squeezed into one ellipsized line. Empty when the
     * item has no detail (single-line row).
     */
    static String cardDetailLabel(JSONObject item) {
        String detail = item.optString("detail").trim();
        return detail.isEmpty() ? "" : "(" + detail + ")";
    }

    /** Remaining budget; negative means over. */
    static long cardRemainingYen(long monthTotalYen) {
        return CARD_BUDGET_YEN - monthTotalYen;
    }

    /**
     * Oliveカード estimate: the mail-notification month
     * total (Olive usage notices plus the Octopus electricity
     * bill, aggregated every morning by the card-usage job) as a
     * negative account balance. The user accepts estimation
     * error; the morning aggregation keeps it current. This is
     * separate from the SMBC-card revolving/normal debts in the
     * asset snapshot, so it is added to debt/net here rather
     * than double-counted.
     */
    /**
     * Olive unpaid balance judged at {@code now} (the
     * aggregation time of the payload being shown): this
     * month's usage so far (drawn on the 26th of next month)
     * plus last month's usage total (prevMonthTotalYen from
     * last month's notification mail + that month's Octopus
     * bill; 月末締め・翌月26日払い) while its debit day is
     * still ahead. An invalid reference (or a card record
     * with no valid updatedAt) never counts the previous
     * month as unpaid.
     */
    static long oliveNormalUnpaidYen(JSONObject card, long now) {
        return oliveNormalUnpaidYen(card, now, "");
    }

    /**
     * As above, but the prev-month debit is judged against
     * the asset snapshot's balance date: once the debit day
     * is on/before it, the debit is already inside the bank
     * balance, so counting it as unpaid debt as well would
     * double-subtract it from net assets.
     */
    static long oliveNormalUnpaidYen(JSONObject card, long now,
            String balanceAsOf) {
        if (card == null) return 0;
        long total = Math.max(0, card.optLong("monthTotalYen", 0));
        // Stale card month whose debit day is already
        // on/before the balance date: that debit is inside
        // the bank balance, so the month total is no longer
        // unpaid debt (double-subtract otherwise).
        if (total > 0 && balanceAsOf != null
                && balanceAsOf.length() == 10) {
            String due = cardDueDate(card.optString("month"));
            if (!due.isEmpty()
                    && due.compareTo(balanceAsOf) <= 0) {
                total = 0;
            }
        }
        boolean prevUnpaid = now > 0 && saneTimestamp(
                cardUpdatedAtMs(card), now) > 0
                && olivePrevMonthStillUnpaid(card, now);
        if (prevUnpaid && balanceAsOf != null
                && balanceAsOf.length() == 10) {
            String due = cardDueDate(card.optString("prevMonth"));
            if (!due.isEmpty()
                    && due.compareTo(balanceAsOf) <= 0) {
                prevUnpaid = false;
            }
        }
        if (prevUnpaid) {
            total += Math.max(0,
                    card.optLong("prevMonthTotalYen", 0));
        }
        return -total;
    }

    /**
     * True while the card's prevMonth debit (26th of the
     * following month, business-day shifted) is today or
     * ahead. Falls back to this month's debit day when the
     * card record carries no prevMonth.
     */
    static boolean olivePrevMonthStillUnpaid(JSONObject card,
            long now) {
        if (now <= 0) return false;
        String due = card == null ? ""
                : cardDueDate(card.optString("prevMonth"));
        if (!due.isEmpty()) {
            java.util.Calendar cal =
                    java.util.Calendar.getInstance(
                            java.util.TimeZone.getTimeZone(
                                    "Asia/Tokyo"));
            cal.setTimeInMillis(now);
            return formatDay(cal).compareTo(due) <= 0;
        }
        return olivePrevMonthStillUnpaid(now);
    }

    /** Shift forward to the next bank business day (Sat/Sun,
     *  祝日, and the Dec 31-Jan 3 bank closure). */
    static void shiftToBusinessDay(java.util.Calendar cal) {
        while (true) {
            int dow = cal.get(java.util.Calendar.DAY_OF_WEEK);
            int month = cal.get(java.util.Calendar.MONTH) + 1;
            int day = cal.get(java.util.Calendar.DAY_OF_MONTH);
            boolean bankClosed = (month == 12 && day == 31)
                    || (month == 1 && day <= 3);
            if (dow != java.util.Calendar.SATURDAY
                    && dow != java.util.Calendar.SUNDAY
                    && !bankClosed
                    && !isJapaneseHoliday(cal)) {
                return;
            }
            cal.add(java.util.Calendar.DAY_OF_MONTH, 1);
        }
    }

    static String formatDay(java.util.Calendar cal) {
        SimpleDateFormat format = new SimpleDateFormat(
                "yyyy-MM-dd", Locale.JAPAN);
        format.setTimeZone(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        return format.format(cal.getTime());
    }

    /** True while this month's Olive debit (26th, shifted to
     *  the next business day) is still ahead of {@code now}.
     *  E.g. 2026-12-26 is Saturday, so the debit is 12-28 and
     *  the previous month stays unpaid through the 28th. An
     *  invalid reference time is never "still unpaid". */
    static boolean olivePrevMonthStillUnpaid(long now) {
        if (now <= 0) return false;
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        cal.setTimeInMillis(now);
        String today = formatDay(cal);
        cal.set(java.util.Calendar.DAY_OF_MONTH, 26);
        shiftToBusinessDay(cal);
        return today.compareTo(formatDay(cal)) <= 0;
    }

    /** This month's payment day (yyyy-MM-dd). */
    static String thisMonthPaymentDate(long fromMs, int day) {
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        cal.setTimeInMillis(fromMs);
        cal.set(java.util.Calendar.DAY_OF_MONTH, day);
        shiftToBusinessDay(cal);
        return formatDay(cal);
    }

    /**
     * Merchant totals for the card pie: top 4 places plus その他
     * (which also absorbs items truncated from the 31-item list,
     * so the slices always sum to the month total).
     */
    static JSONArray cardPlaceTotals(JSONArray items, long totalYen)
            throws Exception {
        java.util.Map<String, Long> byPlace =
                new java.util.LinkedHashMap<>();
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                String place = item.optString("place").trim();
                if (place.isEmpty()) continue;
                byPlace.merge(place,
                        item.optLong("amountYen", 0), Long::sum);
            }
        }
        byPlace.values().removeIf(v -> v <= 0);
        List<java.util.Map.Entry<String, Long>> sorted =
                new ArrayList<>(byPlace.entrySet());
        Collections.sort(sorted, (a, b) -> Long.compare(
                b.getValue(), a.getValue()));
        JSONArray places = new JSONArray();
        long shown = 0;
        for (int i = 0; i < Math.min(4, sorted.size()); i++) {
            JSONObject entry = new JSONObject();
            entry.put("name", sorted.get(i).getKey());
            entry.put("amount", sorted.get(i).getValue().longValue());
            places.put(entry);
            shown += sorted.get(i).getValue();
        }
        long other = totalYen - shown;
        if (other > 0) {
            JSONObject entry = new JSONObject();
            entry.put("name", "その他");
            entry.put("amount", other);
            places.put(entry);
        }
        return places;
    }

    /**
     * Asset/liability ordering used everywhere (口座別一覧・内訳):
     * assets (non-negative) first, liabilities below,
     * each group by absolute amount descending.
     */
    static int compareAssetAmounts(long a, long b) {
        boolean aDebt = a < 0;
        boolean bDebt = b < 0;
        if (aDebt != bDebt) return aDebt ? 1 : -1;
        return Long.compare(Math.abs(b), Math.abs(a));
    }

    static String formatYen(long yen) {
        return (yen < 0 ? "-¥" : "¥")
                + String.format(Locale.JAPAN, "%,d", Math.abs(yen));
    }

    static String formatSignedYen(long yen) {
        return (yen > 0 ? "+" : "") + formatYen(yen);
    }

    /**
     * Rakuten revolving minimum principal (残高スライド定額
     * With-out): ¥3,000 up to ¥200,000 balance, then ¥4,000 plus
     * ¥1,000 per additional ¥50,000. Fee is added on top
     * (実質年率17.64% for standard cards, monthly = balance x
     * rate / 12). Verified against the actual bill: balance
     * ¥481,674 -> principal ¥9,000, fee ¥7,080.
     */
    static long revolvingPrincipal(long balanceYen) {
        if (balanceYen <= 200_000) return 3_000;
        return 4_000 + 1_000 * ((balanceYen - 200_001) / 50_000);
    }

    /** {months, totalFeeYen} paying only the sliding minimum. */
    static long[] simulateRevolving(long balanceYen, long rateBps) {
        long balance = balanceYen;
        long totalFee = 0;
        long months = 0;
        while (balance > 0 && months < 1200) {
            long fee = balance * rateBps / 10_000 / 12;
            long principal = Math.min(
                    revolvingPrincipal(balance), balance);
            totalFee += fee;
            balance -= principal;
            months++;
        }
        return new long[] {months, totalFee};
    }

    /**
     * SMBC revolving minimum monthly payment (長期コース,
     * 元利定額): ¥5,000 per ¥100,000 of closing balance
     * (¥5,000 up to ¥100,000, ¥10,000 up to ¥200,000, then
     * +¥5,000 per additional ¥100,000), interest included, so
     * the principal portion is payment minus balance x rate / 12.
     */
    static long smbcRevolvingPayment(long balanceYen) {
        if (balanceYen <= 0) return 0;
        return ((balanceYen + 99_999) / 100_000) * 5_000;
    }

    /**
     * {months, totalFeeYen} paying a fixed monthly amount
     * (the user's current 設定額, ¥20,000 since 2026-12-19),
     * no new use. Note this is below the official 長期コース
     * minimum for the current balance (¥40,000 at ¥782,000);
     * the detail text flags that difference.
     */
    static long[] simulateSmbcRevolving(long balanceYen,
            long rateBps, long monthlyPaymentYen) {
        long balance = balanceYen;
        long totalFee = 0;
        long months = 0;
        long payment = Math.max(1, monthlyPaymentYen);
        while (balance > 0 && months < 1200) {
            long fee = balance * rateBps / 10_000 / 12;
            long principal = Math.min(
                    Math.max(1, payment - fee), balance);
            totalFee += fee;
            balance -= principal;
            months++;
        }
        return new long[] {months, totalFee};
    }

    /**
     * Payoff month text for a repayment simulation of
     * {@code months} payments. The first payment is the
     * next payment date when known (so the last is that
     * month + months - 1); anchoring on the aggregation
     * time instead shifted the payoff a month whenever the
     * aggregation ran before/after the payment day within
     * the month. Without a known date, the first payment
     * is assumed to fall in the month after aggregation.
     */
    static String payoffMonthText(String nextPaymentDate,
            long updatedAt, long months) {
        java.util.Calendar payoff =
                java.util.Calendar.getInstance(
                        java.util.TimeZone.getTimeZone(
                                "Asia/Tokyo"));
        java.util.regex.Matcher m = java.util.regex.Pattern
                .compile("(\\d{4})[-/](\\d{1,2})[-/](\\d{1,2})")
                .matcher(nextPaymentDate == null
                        ? "" : nextPaymentDate);
        if (m.find()) {
            payoff.clear();
            payoff.set(Integer.parseInt(m.group(1)),
                    Integer.parseInt(m.group(2)) - 1,
                    Integer.parseInt(m.group(3)));
            payoff.add(java.util.Calendar.MONTH,
                    (int) Math.max(0, months - 1));
        } else {
            payoff.setTimeInMillis(updatedAt);
            payoff.add(java.util.Calendar.MONTH,
                    (int) Math.max(0, months));
        }
        return new SimpleDateFormat("yyyy年M月", Locale.JAPAN)
                .format(payoff.getTime());
    }

    /** Debts sorted liabilities-below style: largest first. */
    private static List<JSONObject> sortedDebts(JSONArray debts) {
        List<JSONObject> sorted = new ArrayList<>();
        if (debts != null) {
            for (int i = 0; i < debts.length(); i++) {
                JSONObject debt = debts.optJSONObject(i);
                if (debt != null) sorted.add(debt);
            }
        }
        Collections.sort(sorted, (a, b) ->
                compareAssetAmounts(-a.optLong("balanceYen", 0),
                        -b.optLong("balanceYen", 0)));
        return sorted;
    }

    /**
     * Display name for a debt: 通常未払 wording is dropped and
     * revolving rows merge into the card name itself
     * (楽天カード リボ -> 楽天カード, 三井住友カード リボ ->
     * 三井住友カード), so existing snapshot data is renamed
     * at display time without changing the stored breakdown.
     */
    private static String displayDebtName(String name) {
        return name == null ? ""
                : name.replace("楽天カード リボ", "楽天カード")
                        .replace("楽天カードリボ", "楽天カード")
                        .replace("三井住友カード リボ",
                                "三井住友カード")
                        .replace("三井住友カードリボ",
                                "三井住友カード")
                        .replace(" 通常未払", "")
                        .replace("通常未払", "").trim();
    }

    /** One-line debt summary shown in 口座別一覧 and the detail. */
    private static String debtChangeText(JSONObject debt) {
        if ("smbc-normal".equals(debt.optString("kind"))) {
            // No auxiliary note on the 三井住友カード row
            // (same as Olive); revolving rows keep 今月支払.
            return "";
        }
        return "今月支払 "
                + formatYen(debt.optLong("monthlyPaymentYen", 0))
                + "（元金"
                + formatYen(debt.optLong("principalYen", 0))
                + "＋手数料"
                + formatYen(debt.optLong("feeYen", 0)) + "）";
    }

    /** Index into sortedDebts matching an account name, or -1. */
    private static int debtIndexForAccount(
            List<JSONObject> sortedDebts, String accountName) {
        String account = displayDebtName(accountName);
        // Exact (normalized) match first, so 三井住友カード does
        // not bind to 三井住友カード リボ by substring.
        for (int i = 0; i < sortedDebts.size(); i++) {
            String debtName = displayDebtName(
                    sortedDebts.get(i).optString("name"));
            if (!debtName.isEmpty() && debtName.equals(account)) {
                return i;
            }
        }
        for (int i = 0; i < sortedDebts.size(); i++) {
            String debtName = displayDebtName(
                    sortedDebts.get(i).optString("name"));
            if (!debtName.isEmpty()
                    && (debtName.contains(account)
                            || account.contains(debtName))) {
                return i;
            }
        }
        return -1;
    }


    /** Payment bank for a debt: 三井住友カード and 楽天カード
     *  debit ゆうちょ銀行; Olive debits 三井住友銀行. */
    static String paymentBankForDebt(JSONObject debt) {
        String kind = debt.optString("kind");
        String name = debt.optString("name");
        if (kind.startsWith("smbc") || name.contains("三井住友")
                || name.contains("楽天")) {
            return "ゆうちょ銀行";
        }
        if (name.contains("Olive")) return "三井住友銀行";
        return "";
    }

    /** Balance of a payment bank from account totals, or null
     *  when that bank is not in the snapshot (e.g. 三井住友銀行
     *  not yet linked in Money Forward). */
    static Long bankBalanceYen(
            java.util.Map<String, Long> accountTotals, String bank) {
        if (bank == null || bank.trim().isEmpty()) return null;
        String normalized = normalizeBankName(bank);
        if ("未設定".equals(normalized)) return null;
        // Exact normalized match; card/securities accounts
        // whose names contain the bank name (三井住友カード)
        // are debts, never the bank balance.
        for (java.util.Map.Entry<String, Long> entry
                : accountTotals.entrySet()) {
            String key = entry.getKey();
            if (key.contains("カード") || key.contains("証券")
                    || key.contains("リボ")) {
                continue;
            }
            if (normalizeBankName(key).equals(normalized)) {
                return entry.getValue();
            }
        }
        String core = normalized.replace("銀行", "");
        for (java.util.Map.Entry<String, Long> entry
                : accountTotals.entrySet()) {
            String key = entry.getKey();
            if (key.contains("カード") || key.contains("証券")
                    || key.contains("リボ")) {
                continue;
            }
            if (key.contains(core) && entry.getValue() > 0) {
                return entry.getValue();
            }
        }
        return null;
    }

    /** Payment day in the month after fromMs (yyyy-MM-dd). */
    static String nextMonthPaymentDate(long fromMs, int day) {
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        cal.setTimeInMillis(fromMs);
        cal.add(java.util.Calendar.MONTH, 1);
        cal.set(java.util.Calendar.DAY_OF_MONTH, day);
        shiftToBusinessDay(cal);
        return formatDay(cal);
    }

    /** Next occurrence of a monthly payment day (yyyy-MM-dd). */
    static String nextMonthlyPaymentDate(long fromMs, int day) {
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        cal.setTimeInMillis(fromMs);
        if (cal.get(java.util.Calendar.DAY_OF_MONTH) > day) {
            cal.add(java.util.Calendar.MONTH, 1);
        }
        cal.set(java.util.Calendar.DAY_OF_MONTH, day);
        return new SimpleDateFormat("yyyy-MM-dd", Locale.JAPAN)
                .format(cal.getTime());
    }

    /**
     * Nominal monthly payment date (yyyy-MM-dd) in the month
     * `months` after `date`, shifted forward over Sat/Sun
     * (bank debit on the next business day; national holidays
     * are not modeled). nominalDay <= 0 keeps date's day.
     * Used to 先回り: a monthly payment due this month also
     * appears in 来月支払い (家賃・奨学金・楽天カード等).
     */
    static String addMonthsPaymentDate(
            String date, int months, int nominalDay) {
        if (date == null || date.length() < 10) return "";
        try {
            java.util.Calendar cal =
                    java.util.Calendar.getInstance(
                            java.util.TimeZone.getTimeZone(
                                    "Asia/Tokyo"));
            cal.set(Integer.parseInt(date.substring(0, 4)),
                    Integer.parseInt(date.substring(5, 7)) - 1, 1);
            cal.add(java.util.Calendar.MONTH, months);
            int day = nominalDay > 0 ? nominalDay
                    : Integer.parseInt(date.substring(8, 10));
            day = Math.min(day, cal.getActualMaximum(
                    java.util.Calendar.DAY_OF_MONTH));
            cal.set(java.util.Calendar.DAY_OF_MONTH, day);
            shiftToBusinessDay(cal);
            return formatDay(cal);
        } catch (NumberFormatException e) {
            return "";
        }
    }

    /** "今月支払い (12月) 総額60,000" heading with group total. */
    static String paymentGroupHeading(String group, long total) {
        return group + " 総額"
                + String.format(Locale.JAPAN, "%,d", total);
    }

    /** Japanese national holiday (祝日) check, incl. Happy
     *  Monday, equinoxes, 振替休日 and 国民の休日. */
    static boolean isJapaneseHoliday(int year, int month, int day) {
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        cal.set(year, month - 1, day);
        return isJapaneseHoliday(cal);
    }

    private static boolean isJapaneseHoliday(
            java.util.Calendar cal) {
        if (isBaseHoliday(cal)) return true;
        int dow = cal.get(java.util.Calendar.DAY_OF_WEEK);
        // 振替休日: a holiday on Sunday moves to the next
        // weekday that is not itself a holiday.
        java.util.Calendar prev = (java.util.Calendar) cal.clone();
        for (int i = 0; i < 3; i++) {
            prev.add(java.util.Calendar.DAY_OF_MONTH, -1);
            if (prev.get(java.util.Calendar.DAY_OF_WEEK)
                    == java.util.Calendar.SUNDAY) {
                if (isBaseHoliday(prev)) return true;
                break;
            }
            if (!isBaseHoliday(prev)) break;
        }
        // 国民の休日: weekday sandwiched between two holidays.
        if (dow != java.util.Calendar.SUNDAY
                && dow != java.util.Calendar.SATURDAY) {
            java.util.Calendar before =
                    (java.util.Calendar) cal.clone();
            before.add(java.util.Calendar.DAY_OF_MONTH, -1);
            java.util.Calendar after =
                    (java.util.Calendar) cal.clone();
            after.add(java.util.Calendar.DAY_OF_MONTH, 1);
            if (isBaseHoliday(before) && isBaseHoliday(after)) {
                return true;
            }
        }
        return false;
    }

    private static boolean isBaseHoliday(java.util.Calendar cal) {
        int year = cal.get(java.util.Calendar.YEAR);
        int month = cal.get(java.util.Calendar.MONTH) + 1;
        int day = cal.get(java.util.Calendar.DAY_OF_MONTH);
        int dow = cal.get(java.util.Calendar.DAY_OF_WEEK);
        int nthMonday = (day - 1) / 7 + 1;
        switch (month) {
            case 1:
                return day == 1
                        || (dow == java.util.Calendar.MONDAY
                                && nthMonday == 2); // 成人の日
            case 2:
                return day == 11 || day == 23;
            case 3:
                return day == (int) Math.floor(
                        20.8431 + 0.242194 * (year - 1980)
                                - (year - 1980) / 4);
            case 4:
                return day == 29;
            case 5:
                return day == 3 || day == 4 || day == 5;
            case 7:
                return dow == java.util.Calendar.MONDAY
                        && nthMonday == 3; // 海の日
            case 8:
                return day == 11;
            case 9:
                return (dow == java.util.Calendar.MONDAY
                                && nthMonday == 3) // 敬老の日
                        || day == (int) Math.floor(
                                23.2488 + 0.242194 * (year - 1980)
                                        - (year - 1980) / 4);
            case 10:
                return dow == java.util.Calendar.MONDAY
                        && nthMonday == 2; // スポーツの日
            case 11:
                return day == 3 || day == 23;
            default:
                return false;
        }
    }

    /**
     * Salary payday (yyyy-MM-dd): the 10th, moved earlier
     * (前倒し) over Sat/Sun/祝日 to the previous business day.
     * E.g. 2027-01-10 is Sunday and 01-11 is 成人の日, so
     * payday is 2027-01-08 (Friday).
     */
    static String salaryPaymentDate(int year, int month) {
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        cal.set(year, month - 1, 10);
        while (true) {
            int dow = cal.get(java.util.Calendar.DAY_OF_WEEK);
            if (dow != java.util.Calendar.SATURDAY
                    && dow != java.util.Calendar.SUNDAY
                    && !isJapaneseHoliday(cal)) {
                break;
            }
            cal.add(java.util.Calendar.DAY_OF_MONTH, -1);
        }
        SimpleDateFormat format = new SimpleDateFormat(
                "yyyy-MM-dd", Locale.JAPAN);
        format.setTimeZone(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        return format.format(cal.getTime());
    }

    /** Group headings with the actual month, e.g.
     *  "今月支払い (12月)" / "来月支払い (1月)" (JST). */
    static String[] paymentGroupLabels(long updatedAt) {
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        cal.setTimeInMillis(updatedAt);
        int month = cal.get(java.util.Calendar.MONTH) + 1;
        return new String[] {
                "今月支払い (" + month + "月)",
                "来月支払い (" + (month % 12 + 1) + "月)"};
    }

    /**
     * Payment group relative to the snapshot month (JST):
     * 今月支払い (M月) for this month (or an undated/past-due
     * entry), 来月支払い (M月) for next month, "" beyond that
     * (the list is exactly these two groups; e.g. a 2か月ごと
     * の水道代 due in February enters 来月支払い once January
     * arrives).
     */
    static String paymentGroup(String date, long updatedAt) {
        String[] labels = paymentGroupLabels(updatedAt);
        if (date == null || date.length() < 7) return labels[0];
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        cal.setTimeInMillis(updatedAt);
        int now = cal.get(java.util.Calendar.YEAR) * 12
                + cal.get(java.util.Calendar.MONTH);
        int due;
        try {
            due = Integer.parseInt(date.substring(0, 4)) * 12
                    + Integer.parseInt(date.substring(5, 7)) - 1;
        } catch (NumberFormatException e) {
            return labels[0];
        }
        if (due <= now) return labels[0];
        if (due == now + 1) return labels[1];
        return "";
    }

    /** 現金 − 今月支払額 as 余剰 / 不足 for the group heading. */
    static String cashSurplusText(long cashYen, long monthTotal) {
        long surplus = cashYen - monthTotal;
        return surplus >= 0
                ? "余剰 " + formatYen(surplus)
                : "不足 " + formatYen(-surplus);
    }

    /**
     * Month-end surplus per payment group [今月, 来月]: this
     * month ends at 現金 + future income − unpaid payments
     * (支払い済み already reflected in 現金); next month starts
     * from that balance, adds its income and subtracts all
     * its payments. Display shows only the per-bank
     * 翌月繰越 row dated the month's last day; no 月末残り /
     * 前月繰越 / 差し引き余剰 lines (2026-12-20).
     */
    static long[] paymentGroupBalances(JSONArray payments,
            long cashYen, long updatedAt) {
        String[] labels = paymentGroupLabels(updatedAt);
        long futureIncome0 = 0;
        long unpaid0 = 0;
        long income1 = 0;
        long total1 = 0;
        if (payments != null) {
            for (int i = 0; i < payments.length(); i++) {
                JSONObject payment = payments.optJSONObject(i);
                if (payment == null) continue;
                String group = paymentGroup(
                        payment.optString("date"), updatedAt);
                long amount = payment.optLong("amount", 0);
                // Inter-account transfers move cash between
                // banks; they never change the surplus total.
                if (payment.optBoolean("transfer")) continue;
                if (labels[0].equals(group)) {
                    if (payment.optBoolean("income")) {
                        if (payment.optBoolean("futureIncome")) {
                            futureIncome0 += amount;
                        }
                    } else if (!payment.optBoolean("paid")) {
                        unpaid0 += amount;
                    }
                } else if (labels[1].equals(group)) {
                    if (payment.optBoolean("income")) {
                        // Actual income is already in cash.
                        if (!payment.optBoolean("actual")) {
                            income1 += amount;
                        }
                    } else if (!payment.optBoolean("paid")) {
                        total1 += amount;
                    }
                }
            }
        }
        long balance0 = cashYen + futureIncome0 - unpaid0;
        return new long[] {balance0, balance0 + income1 - total1};
    }

    /**
     * Bank cash backing the surplus: ordinary/current
     * bank deposits only (ゆうちょ銀行・三井住友銀行など).
     * Securities-account assets — SBI証券の預り金・MRF・現金残高
     * や投資信託 — never count toward the surplus (user
     * request 2026-12-19); they stay in 純資産・資産内訳.
     * Returns null when no bank deposit category is present.
     */
    /** Canonical bank column name; empty becomes 未設定 so
     *  the row is visible instead of silently affecting the
     *  surplus from off-screen. */
    static String normalizeBankName(String bank) {
        if (bank == null || bank.trim().isEmpty()) return "未設定";
        String name = bank.trim();
        if (name.contains("ゆうちょ")) return "ゆうちょ銀行";
        if (name.contains("Olive") || name.contains("オリーブ")) {
            return "三井住友銀行";
        }
        // 三井住友カード is a card, not the bank account:
        // mapping it to the bank would merge card liabilities
        // into bank cash.
        if (name.contains("三井住友") && !name.contains("カード")) {
            return "三井住友銀行";
        }
        return name;
    }

    static Long bankCashYen(JSONArray categories) {
        java.util.Map<String, Long> byBank =
                bankCashByBank(categories);
        if (byBank.isEmpty()) return null;
        long cashYen = 0;
        for (long amount : byBank.values()) cashYen += amount;
        return cashYen;
    }

    /**
     * Bank cash per bank (ゆうちょ銀行 / 三井住友銀行 ...),
     * same deposit-only rule as bankCashYen. A deposit
     * category without an account breakdown is keyed by the
     * category name. Empty when no bank deposit is present.
     */
    static java.util.Map<String, Long> bankCashByBank(
            JSONArray categories) {
        java.util.Map<String, Long> byBank =
                new java.util.LinkedHashMap<>();
        if (categories == null) return byBank;
        for (int i = 0; i < categories.length(); i++) {
            JSONObject category = categories.optJSONObject(i);
            if (category == null) continue;
            String name = category.optString("name");
            if (!name.contains("普通預金")
                    && !name.contains("当座預金")) {
                continue;
            }
            JSONArray accounts = category.optJSONArray("accounts");
            if (accounts == null || accounts.length() == 0) {
                // No breakdown: the total may include
                // securities cash, so it cannot back the
                // surplus (SBI exclusion rule).
                continue;
            }
            for (int j = 0; j < accounts.length(); j++) {
                JSONObject account = accounts.optJSONObject(j);
                if (account == null) continue;
                String accountName = account.optString("name");
                // A securities account parked inside a deposit
                // category still is not bank cash.
                if (accountName.contains("証券")) {
                    continue;
                }
                byBank.merge(normalizeBankName(accountName),
                        account.optLong("amountYen", 0),
                        Long::sum);
            }
        }
        return byBank;
    }

    /** Banks shown as 支払い管理 columns, in display order:
     *  ゆうちょ銀行, 三井住友銀行, then any other bank that
     *  has a payment row or known cash, in encounter order. */
    static List<String> paymentBanks(JSONArray payments,
            JSONObject bankCash) {
        List<String> banks = new ArrayList<>();
        // Normalize here too: an empty-bank debt must land in
        // the visible 未設定 column, not vanish from display
        // while still moving the surplus.
        java.util.function.Consumer<String> add = bank -> {
            String normalized = normalizeBankName(bank);
            if (!banks.contains(normalized)) {
                banks.add(normalized);
            }
        };
        // Preferred order first when present at all.
        java.util.Set<String> present =
                new java.util.HashSet<>();
        if (payments != null) {
            for (int i = 0; i < payments.length(); i++) {
                JSONObject payment = payments.optJSONObject(i);
                if (payment != null) {
                    present.add(normalizeBankName(
                            payment.optString("bank")));
                }
            }
        }
        if (bankCash != null) {
            java.util.Iterator<String> keys = bankCash.keys();
            while (keys.hasNext()) {
                present.add(normalizeBankName(keys.next()));
            }
        }
        for (String preferred : new String[] {
                "ゆうちょ銀行", "三井住友銀行"}) {
            if (present.contains(preferred)) add.accept(preferred);
        }
        if (payments != null) {
            for (int i = 0; i < payments.length(); i++) {
                JSONObject payment = payments.optJSONObject(i);
                if (payment != null) {
                    add.accept(payment.optString("bank"));
                }
            }
        }
        if (bankCash != null) {
            java.util.Iterator<String> keys = bankCash.keys();
            while (keys.hasNext()) add.accept(keys.next());
        }
        return banks;
    }

    /**
     * Signed effect of one payment row on its bank's cash:
     * unpaid payment / transfer-out subtract, future income /
     * transfer-in add. 支払い済み and already-received income
     * are inside the current cash balance, so they move
     * nothing. Returns null for rows with no cash effect.
     */
    static Long paymentRowEffect(JSONObject payment) {
        if (payment == null) return null;
        long amount = payment.optLong("amount", 0);
        if (payment.optBoolean("paid")) return null;
        if (payment.optBoolean("transferIn")) return amount;
        if (payment.optBoolean("transfer")) return -amount;
        if (payment.optBoolean("income")) {
            return payment.optBoolean("futureIncome")
                    ? amount : null;
        }
        return -amount;
    }

    /**
     * Per-bank projected month-end remaining for 支払い管理
     * columns: [今月, 来月] maps of bank -> remaining yen,
     * starting from each bank's current cash and applying
     * that bank's rows (payments, future income, transfers)
     * in date order. Banks without known cash are absent.
     * Transfer cash in transit between months makes the
     * column sum differ from the overall surplus by
     * the in-transit amount; that is the real cash position.
     */
    static List<java.util.Map<String, Long>>
            paymentBankMonthEnds(JSONArray payments,
                    JSONObject bankCash, long updatedAt) {
        List<java.util.Map<String, Long>> ends =
                new ArrayList<>();
        ends.add(new java.util.LinkedHashMap<>());
        ends.add(new java.util.LinkedHashMap<>());
        if (bankCash == null) return ends;
        String[] labels = paymentGroupLabels(updatedAt);
        java.util.Map<String, Long> running =
                new java.util.LinkedHashMap<>();
        java.util.Iterator<String> keys = bankCash.keys();
        while (keys.hasNext()) {
            String bank = keys.next();
            running.merge(normalizeBankName(bank),
                    bankCash.optLong(bank, 0), Long::sum);
        }
        for (int groupIndex = 0; groupIndex < 2; groupIndex++) {
            if (payments != null) {
                for (int i = 0; i < payments.length(); i++) {
                    JSONObject payment =
                            payments.optJSONObject(i);
                    if (payment == null) continue;
                    if (!labels[groupIndex].equals(paymentGroup(
                            payment.optString("date"),
                            updatedAt))) {
                        continue;
                    }
                    String bank = normalizeBankName(
                            payment.optString("bank"));
                    Long effect = paymentRowEffect(payment);
                    if (effect == null
                            || !running.containsKey(bank)) {
                        continue;
                    }
                    running.put(bank,
                            running.get(bank) + effect);
                }
            }
            ends.get(groupIndex).putAll(running);
        }
        return ends;
    }

    /**
     * Projected bank remaining right after each payment row
     * (for the one-line "残り○○円" display), keyed by row
     * index in the payments array. Rows with no cash effect
     * （支払い済み・入金済み) or unknown bank cash are absent.
     * Rows are applied in array order, which
     * buildAssetPayments keeps date-sorted across both
     * months, so 来月 rows continue from 今月's remaining.
     */
    static java.util.Map<Integer, Long> paymentRowRemainings(
            JSONArray payments, JSONObject bankCash) {
        java.util.Map<Integer, Long> remainings =
                new java.util.HashMap<>();
        if (payments == null || bankCash == null) {
            return remainings;
        }
        java.util.Map<String, Long> running =
                new java.util.HashMap<>();
        java.util.Iterator<String> keys = bankCash.keys();
        while (keys.hasNext()) {
            String bank = keys.next();
            running.merge(normalizeBankName(bank),
                    bankCash.optLong(bank, 0), Long::sum);
        }
        for (int i = 0; i < payments.length(); i++) {
            JSONObject payment = payments.optJSONObject(i);
            if (payment == null) continue;
            String bank = normalizeBankName(
                    payment.optString("bank"));
            Long effect = paymentRowEffect(payment);
            if (effect == null || !running.containsKey(bank)) {
                continue;
            }
            long remaining = running.get(bank) + effect;
            running.put(bank, remaining);
            remainings.put(i, remaining);
        }
        return remainings;
    }

    /** Olive due date for a usage month "yyyy-MM": the 26th
     *  of the next month (月末締め・翌月26日払い). "" if the
     *  month is not parseable. */
    static String cardDueDate(String month) {
        if (month == null || month.length() != 7) return "";
        try {
            int year = Integer.parseInt(month.substring(0, 4));
            int mon = Integer.parseInt(month.substring(5, 7));
            if (mon < 1 || mon > 12) return "";
            if (mon == 12) { year++; mon = 1; } else { mon++; }
            java.util.Calendar cal =
                    java.util.Calendar.getInstance(
                            java.util.TimeZone.getTimeZone(
                                    "Asia/Tokyo"));
            cal.set(year, mon - 1, 26);
            shiftToBusinessDay(cal);
            return formatDay(cal);
        } catch (NumberFormatException e) {
            return "";
        }
    }

    /**
     * Display name of one side of an account transfer.
     * A transfer entry carries one name for both banks
     * （送金 / 定額自動入金（Olive）), but each bank column
     * must read from that bank's side: the debit side is
     * 出金, the credit side is 入金 (user request
     * 2026-12-20; ゆうちょことら出金 / 三井住友CT入金).
     * Names already carrying 入金/出金 flip that word;
     * anything else gains it as a suffix.
     */
    static String transferRowName(String name,
            boolean transferIn) {
        String base = name == null ? "" : name.trim();
        if (base.isEmpty() || "送金".equals(base)) {
            return transferIn ? "入金" : "出金";
        }
        if (transferIn) {
            return base.contains("出金")
                    ? base.replace("出金", "入金")
                    : base.contains("入金") ? base
                    : base + " 入金";
        }
        return base.contains("入金")
                ? base.replace("入金", "出金")
                : base.contains("出金") ? base
                : base + " 出金";
    }

    /**
     * Upcoming payments (支払いリスト), split
     * into 今月支払い / 来月支払い groups: each debt's monthly
     * payment plus Olive's month-to-date card total, with
     * payment date, debit bank, and whether that bank's
     * balance covers the cumulative payments drawn on it
     * (in date order, across both groups). Unknown bank
     * balance (not linked) is reported as 残高不明 rather
     * than guessed. Money Forward's connector exposes no
     * scheduled card-payment amount (balances/holdings carry
     * points only for the card; transactions are usage), so
     * card payments stay estimated from usage history.
     */
    static JSONArray buildAssetPayments(JSONArray debts,
            JSONArray recurring,
            JSONObject card,
            java.util.Map<String, Long> accountTotals,
            long updatedAt) throws Exception {
        return buildAssetPayments(debts, recurring, card,
                accountTotals, updatedAt, null, null, null);
    }

    static JSONArray buildAssetPayments(JSONArray debts,
            JSONArray recurring,
            JSONObject card,
            java.util.Map<String, Long> accountTotals,
            long updatedAt,
            JSONArray incomes) throws Exception {
        return buildAssetPayments(debts, recurring, card,
                accountTotals, updatedAt, incomes, null, null);
    }

    static JSONArray buildAssetPayments(JSONArray debts,
            JSONArray recurring,
            JSONObject card,
            java.util.Map<String, Long> accountTotals,
            long updatedAt,
            JSONArray incomes,
            JSONArray paidPayments) throws Exception {
        return buildAssetPayments(debts, recurring, card,
                accountTotals, updatedAt, incomes, paidPayments,
                null);
    }

    static JSONArray buildAssetPayments(JSONArray debts,
            JSONArray recurring,
            JSONObject card,
            java.util.Map<String, Long> accountTotals,
            long updatedAt,
            JSONArray incomes,
            JSONArray paidPayments,
            JSONArray transfers) throws Exception {
        return buildAssetPayments(debts, recurring, card,
                accountTotals, updatedAt, incomes, paidPayments,
                transfers, "");
    }

    /**
     * Payment rows for the received snapshot, grouped and
     * judged at its aggregation time (updatedAt). Nothing
     * is rolled forward to today on-device: a delayed
     * aggregation shows this payload as-is (2026-12-20).
     */
    static JSONArray buildAssetPayments(JSONArray debts,
            JSONArray recurring,
            JSONObject card,
            java.util.Map<String, Long> accountTotals,
            long updatedAt,
            JSONArray incomes,
            JSONArray paidPayments,
            JSONArray transfers,
            String balanceAsOf) throws Exception {
        SimpleDateFormat dayFmt = new SimpleDateFormat(
                "yyyy-MM-dd", Locale.JAPAN);
        dayFmt.setTimeZone(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        String refDay = dayFmt.format(new java.util.Date(updatedAt));
        String snapshotDay = refDay;
        List<JSONObject> payments = new ArrayList<>();
        if (debts != null) {
            // 三井住友カード通常分とリボ払いは同じ引き落としなので
            // 合計1行で表示し、内訳を併記する。
            JSONObject smbcNormal = null;
            JSONObject smbcRevolving = null;
            for (int i = 0; i < debts.length(); i++) {
                JSONObject debt = debts.optJSONObject(i);
                if (debt == null) continue;
                if ("smbc-normal".equals(debt.optString("kind"))) {
                    smbcNormal = debt;
                } else if ("smbc-revolving".equals(
                        debt.optString("kind"))) {
                    smbcRevolving = debt;
                }
            }
            boolean smbcCombined = smbcNormal != null
                    && smbcRevolving != null;
            if (smbcCombined) {
                long normal = smbcNormal.optLong(
                        "monthlyPaymentYen", 0);
                long revolving = smbcRevolving.optLong(
                        "monthlyPaymentYen", 0);
                if (normal + revolving > 0) {
                    JSONObject payment = new JSONObject();
                    payment.put("name", "三井住友カード");
                    payment.put("amount", normal + revolving);
                    payment.put("detail", "通常分 "
                            + formatYen(normal) + "＋リボ "
                            + formatYen(revolving));
                    String date = smbcNormal.optString(
                            "nextPaymentDate");
                    if (date.isEmpty()) {
                        date = smbcRevolving.optString(
                                "nextPaymentDate");
                    }
                    payment.put("date", date);
                    payment.put("bank", normalizeBankName(
                            paymentBankForDebt(smbcNormal)));
                    payments.add(payment);
                }
            }
            for (int i = 0; i < debts.length(); i++) {
                JSONObject debt = debts.optJSONObject(i);
                if (debt == null) continue;
                if (smbcCombined && (debt == smbcNormal
                        || debt == smbcRevolving)) {
                    continue;
                }
                long amount = debt.optLong("monthlyPaymentYen", 0);
                if (amount <= 0) continue;
                JSONObject payment = new JSONObject();
                payment.put("name",
                        displayDebtName(debt.optString("name")));
                payment.put("amount", amount);
                payment.put("date",
                        debt.optString("nextPaymentDate"));
                payment.put("bank", normalizeBankName(
                        paymentBankForDebt(debt)));
                payments.add(payment);
                // 楽天カード リボ (残高スライド): next month's
                // payment is calculable now (balance after this
                // month's principal, sliding principal + fee),
                // so 先回りして来月支払いにも載せる. The group
                // filter below drops it when it falls beyond
                // 来月 (e.g. current payment already next month).
                if ("rakuten-sliding".equals(
                                debt.optString("kind"))
                        || (debt.optString("kind").isEmpty()
                                && debt.optString("name")
                                        .contains("楽天"))) {
                    long balanceAfter = debt.optLong(
                            "balanceYen", 0)
                            - debt.optLong("principalYen", 0);
                    String nextDate = addMonthsPaymentDate(
                            debt.optString("nextPaymentDate"),
                            1, 27);
                    if (balanceAfter > 0 && !nextDate.isEmpty()) {
                        long principalNext = Math.min(
                                revolvingPrincipal(balanceAfter),
                                balanceAfter);
                        long feeNext = balanceAfter
                                * debt.optLong("rateBps", 1764)
                                / 10_000 / 12;
                        JSONObject next = new JSONObject();
                        next.put("name", displayDebtName(
                                debt.optString("name")));
                        next.put("amount",
                                principalNext + feeNext);
                        next.put("detail", "元金 "
                                + formatYen(principalNext)
                                + "＋手数料 "
                                + formatYen(feeNext) + "（推定）");
                        next.put("date", nextDate);
                        next.put("bank", normalizeBankName(
                                paymentBankForDebt(debt)));
                        payments.add(next);
                    }
                }
            }
        }
        // Recurring bank debits detected from past Money
        // Forward transactions (家賃・奨学金・水道等), sent in
        // the snapshot by the aggregation job. Card-billed
        // subscriptions are excluded there (already inside the
        // card payment), as are the debts above.
        if (recurring != null) {
            java.util.Set<String> seen = new java.util.HashSet<>();
            for (JSONObject payment : payments) {
                seen.add(payment.optString("name") + "|"
                        + payment.optString("date"));
            }
            for (int i = 0; i < recurring.length(); i++) {
                JSONObject entry = recurring.optJSONObject(i);
                if (entry == null) continue;
                String name = entry.optString("name").trim();
                long amount = entry.optLong("amountYen", 0);
                if (name.isEmpty() || amount <= 0) continue;
                int interval = entry.optInt("intervalMonths", 1);
                int nominalDay = entry.optInt("dayOfMonth", 0);
                String date = entry.optString("nextPaymentDate");
                // 先回り: monthly (or bimonthly) debits due
                // this month also appear next month, so
                // 来月支払い is complete before the month turns
                // (家賃・奨学金等). One-off (interval 0) stays
                // single. Occurrences beyond 来月 are dropped
                // by the group filter below.
                for (int occurrence = 0; occurrence < 4;
                        occurrence++) {
                    if (date.isEmpty()
                            || seen.contains(name + "|" + date)) {
                        break;
                    }
                    seen.add(name + "|" + date);
                    JSONObject payment = new JSONObject();
                    payment.put("name", name);
                    payment.put("amount", amount);
                    payment.put("date", date);
                    payment.put("bank", normalizeBankName(
                            entry.optString("bank")));
                    payments.add(payment);
                    if (interval <= 0) break;
                    String advanced = addMonthsPaymentDate(
                            date, interval, nominalDay);
                    if (advanced.isEmpty()
                            || paymentGroup(advanced, updatedAt)
                                    .isEmpty()) {
                        break;
                    }
                    date = advanced;
                }
            }
        }
        if (card != null) {
            // Olive credit mode is fixed 月末締め・翌月26日支払い
            // (official; no 10日 option). Last month's usage
            // total (prevMonthTotalYen, from last month's
            // notification mail + that month's Octopus bill) is
            // drawn on the 26th of this month; this month's
            // usage so far is next month's provisional payment.
            // Electricity belongs to the month its bill arrives
            // in, so each bill is counted exactly once.
            long prevAmount = Math.max(0,
                    card.optLong("prevMonthTotalYen", 0));
            // Due dates derive from the card months (月末締め・
            // 翌月26日), not the reference day.
            String prevDue = cardDueDate(
                    card.optString("prevMonth"));
            if (prevDue.isEmpty()) {
                prevDue = thisMonthPaymentDate(updatedAt, 26);
            }
            String cardBalanceDay = balanceAsOf != null
                    && balanceAsOf.length() == 10
                    ? balanceAsOf : snapshotDay;
            // Show the prev-month debit while it is still
            // ahead of the balance date, and keep it as a
            // 支払い済み row for the rest of its month once
            // the balance date passes it (aggregation's paid
            // row alone vanished on re-aggregation when the
            // scheduled debit rolled to next month).
            if (prevAmount > 0
                    && (prevDue.compareTo(cardBalanceDay) >= 0
                        || prevDue.substring(0, 7).equals(
                                snapshotDay.substring(0, 7)))) {
                JSONObject payment = new JSONObject();
                payment.put("name", "Oliveカード");
                payment.put("amount", prevAmount);
                payment.put("date", prevDue);
                payment.put("bank", "三井住友銀行");
                // Debit day on/before the balance date is
                // already reflected in the bank balance
                // (MF same-day debits are in the balance;
                // the Olive debit itself may not appear in
                // MF transactions). Show 支払い済み instead
                // of subtracting it from cash again.
                if (prevDue.compareTo(cardBalanceDay) <= 0) {
                    payment.put("paid", true);
                }
                payments.add(payment);
            }
            long oliveAmount =
                    Math.max(0, card.optLong("monthTotalYen", 0));
            if (oliveAmount > 0) {
                String due = cardDueDate(card.optString("month"));
                if (due.isEmpty()) {
                    due = nextMonthPaymentDate(updatedAt, 26);
                }
                // Stale card month whose debit already passed
                // the balance date: already in cash, never
                // project it a second time.
                if (due.compareTo(cardBalanceDay) < 0) {
                    oliveAmount = 0;
                }
            }
            if (oliveAmount > 0) {
                String due = cardDueDate(card.optString("month"));
                if (due.isEmpty()) {
                    due = nextMonthPaymentDate(updatedAt, 26);
                }
                JSONObject payment = new JSONObject();
                payment.put("name", "Oliveカード");
                payment.put("amount", oliveAmount);
                payment.put("date", due);
                payment.put("bank", "三井住友銀行");
                payments.add(payment);
            }
        }
        // Payments already debited this month (支払い済み,
        // supplied by the aggregation job from Money Forward
        // bank debits): listed and included in the group
        // total (総額には支払い済みも含める), but excluded
        // from the surplus / sufficiency projection below
        // because the debit is already reflected in 現金.
        if (paidPayments != null) {
            java.util.Set<String> scheduled = new java.util.HashSet<>();
            for (JSONObject payment : payments) {
                // Name+date only: the scheduled amount can
                // differ from the actual debit (estimate vs
                // settled), and listing both double-counts
                // the group total. The scheduled row is
                // marked paid by the balance-day repair.
                scheduled.add(payment.optString("name") + "|"
                        + payment.optString("date"));
            }
            for (int i = 0; i < paidPayments.length(); i++) {
                JSONObject entry = paidPayments.optJSONObject(i);
                if (entry == null) continue;
                String name = entry.optString("name").trim();
                long amount = entry.optLong("amountYen", 0);
                String date = entry.optString("date");
                if (name.isEmpty() || amount <= 0
                        || date.isEmpty()) continue;
                // Never double-list a payment that is still
                // also scheduled for the same date/amount.
                if (scheduled.contains(name + "|" + date)) continue;
                JSONObject payment = new JSONObject();
                payment.put("name", name);
                payment.put("amount", amount);
                payment.put("paid", true);
                String detail = entry.optString("detail");
                if (!detail.isEmpty()) {
                    payment.put("detail", detail);
                }
                payment.put("date", date);
                payment.put("bank", normalizeBankName(
                        entry.optString("bank")));
                payments.add(payment);
            }
        }
        // Salary income (給料, 10th 前倒し): before payday the
        // amount is the previous year's actual as a reference
        // (参考値); after payday the aggregation job replaces
        // it with the Money Forward actual (実額). Future
        // income counts toward the surplus / bank sufficiency;
        // income already paid is inside the cash balance, so
        // it is shown but not added again.
        if (incomes != null) {
            SimpleDateFormat dayFormat = new SimpleDateFormat(
                    "yyyy-MM-dd", Locale.JAPAN);
            dayFormat.setTimeZone(
                    java.util.TimeZone.getTimeZone("Asia/Tokyo"));
            String today = snapshotDay;
            for (int i = 0; i < incomes.length(); i++) {
                JSONObject entry = incomes.optJSONObject(i);
                if (entry == null) continue;
                long amount = entry.optLong("amountYen", 0);
                String date = entry.optString("date");
                if (amount <= 0 || date.isEmpty()) continue;
                boolean actual = entry.optBoolean("actual");
                // 来月給料 is always the ¥200,000 assumption
                // (user rule), whatever reference amount the
                // aggregation sent.
                boolean nextMonthSalary = !actual
                        && date.length() >= 7
                        && date.substring(0, 7).compareTo(
                                snapshotDay.substring(0, 7)) > 0;
                if (nextMonthSalary) amount = 200_000;
                JSONObject payment = new JSONObject();
                payment.put("name", entry.optString(
                        "name", "給料"));
                payment.put("amount", amount);
                payment.put("income", true);
                payment.put("actual", actual);
                payment.put("futureIncome",
                        date.compareTo(today) > 0);
                payment.put("detail", actual
                        ? "収入（実額）"
                        : nextMonthSalary
                        ? "収入（200,000円仮定）"
                        : "収入（前年実績の参考値）");
                payment.put("date", date);
                payment.put("bank", normalizeBankName(
                        entry.optString(
                                "bank", "ゆうちょ銀行")));
                payments.add(payment);
            }
        }
        // Inter-account transfers (Olive 定額自動入金: debit
        // the 27th, credit 4 business days later; 臨時送金):
        // movement, not payment/income. Two rows adjust each
        // bank's cumulative balance on its own date; surplus
        // totals skip them (paymentGroupBalances).
        // Self-repair (2026-12-20 double-count): the settled
        // flag was once dropped by aggregation, so an executed
        // ¥4,700 送金 already inside both balances was added
        // again as 入金予定 (SMBC looked double-funded, no 済).
        // Defenses here: per-side debit/credit settled flags,
        // duplicate entries merged, and an ad-hoc 送金 whose
        // both dates are on/before the balance date is forced
        // settled (it only exists because it was executed).
        // Scheduled 定額自動入金 is never inferred from dates:
        // a stale snapshot's balances predate it.
        if (transfers != null) {
            String balanceDay = balanceAsOf != null
                    && balanceAsOf.length() == 10
                    ? balanceAsOf : snapshotDay;
            String snapshotMonth = snapshotDay.substring(0, 7);
            java.util.Map<String, JSONObject> merged =
                    new java.util.LinkedHashMap<>();
            for (int i = 0; i < transfers.length(); i++) {
                JSONObject entry = transfers.optJSONObject(i);
                if (entry == null) continue;
                String key = entry.optString("name") + "|"
                        + entry.optLong("amountYen", 0) + "|"
                        + entry.optString("fromBank") + "|"
                        + entry.optString("toBank") + "|"
                        + entry.optString("debitDate") + "|"
                        + entry.optString("creditDate");
                JSONObject prevEntry = merged.get(key);
                if (prevEntry == null) {
                    merged.put(key, new JSONObject(
                            entry.toString()));
                } else {
                    // Duplicate: keep the stronger settled
                    // evidence, never double-list the move.
                    prevEntry.put("debitSettled",
                            prevEntry.optBoolean("debitSettled")
                            || entry.optBoolean("debitSettled")
                            || entry.optBoolean("settled"));
                    prevEntry.put("creditSettled",
                            prevEntry.optBoolean("creditSettled")
                            || entry.optBoolean("creditSettled")
                            || entry.optBoolean("settled"));
                    prevEntry.put("settled",
                            prevEntry.optBoolean("settled")
                            || entry.optBoolean("settled"));
                }
            }
            for (JSONObject entry : merged.values()) {
                long amount = entry.optLong("amountYen", 0);
                String name = entry.optString("name").trim();
                String from = normalizeBankName(
                        entry.optString("fromBank"));
                String to = normalizeBankName(
                        entry.optString("toBank"));
                String debit = entry.optString("debitDate");
                String credit = entry.optString("creditDate");
                if (amount <= 0 || name.isEmpty()
                        || debit.isEmpty() || credit.isEmpty()
                        || from.equals(to)) {
                    continue;
                }
                boolean debitSettled =
                        entry.optBoolean("debitSettled")
                        || entry.optBoolean("settled");
                boolean creditSettled =
                        entry.optBoolean("creditSettled")
                        || entry.optBoolean("settled");
                if ("送金".equals(name)
                        && debit.compareTo(balanceDay) <= 0
                        && credit.compareTo(balanceDay) <= 0) {
                    debitSettled = true;
                    creditSettled = true;
                }
                // A settled side dated before the snapshot
                // month is history: no row, no effect. An
                // unsettled overdue side stays as projection.
                if (!(debitSettled
                        && debit.substring(0, 7)
                                .compareTo(snapshotMonth) < 0)) {
                    JSONObject out = new JSONObject();
                    out.put("name",
                            transferRowName(name, false));
                    out.put("amount", amount);
                    out.put("transfer", true);
                    out.put("transferOut", true);
                    if (debitSettled) {
                        out.put("settled", true);
                        out.put("paid", true);
                    }
                    out.put("date", debit);
                    out.put("bank", from);
                    out.put("detail", from + "→" + to + "（移動）");
                    payments.add(out);
                }
                if (!(creditSettled
                        && credit.substring(0, 7)
                                .compareTo(snapshotMonth) < 0)) {
                    JSONObject in = new JSONObject();
                    in.put("name",
                            transferRowName(name, true));
                    in.put("amount", amount);
                    in.put("transfer", true);
                    in.put("transferIn", true);
                    if (creditSettled) {
                        in.put("settled", true);
                        in.put("paid", true);
                    }
                    in.put("date", credit);
                    in.put("bank", to);
                    in.put("detail", from + "→" + to + "（移動）");
                    payments.add(in);
                }
            }
        }
        // Self-repair (2026-12-20 error patterns): duplicate
        // rows from a partial/retry aggregation must not
        // double-count, and a debit dated before the balance
        // date is already reflected in cash (mark paid so the
        // projection never subtracts it twice).
        {
            String repairBalanceDay = balanceAsOf != null
                    && balanceAsOf.length() == 10
                    ? balanceAsOf : snapshotDay;
            java.util.Set<String> seenRows =
                    new java.util.HashSet<>();
            List<JSONObject> repaired = new ArrayList<>();
            for (JSONObject payment : payments) {
                String key = payment.optString("name") + "|"
                        + payment.optString("date") + "|"
                        + payment.optLong("amount", 0) + "|"
                        + payment.optString("bank") + "|"
                        + payment.optBoolean("income") + "|"
                        + payment.optBoolean("transfer") + "|"
                        + payment.optBoolean("transferIn");
                if (!seenRows.add(key)) continue;
                String date = payment.optString("date");
                if (!payment.optBoolean("income")
                        && !payment.optBoolean("transfer")
                        && !payment.optBoolean("paid")
                        && date.length() == 10
                        && date.compareTo(repairBalanceDay) <= 0) {
                    // Balance-day debits are already inside
                    // the MF balance (2026-12-28 measured:
                    // same-day bank debits in both txs and
                    // balance), so <=, not <. Otherwise a
                    // passed debit stays unpaid and is
                    // subtracted from cash a second time,
                    // reading as 不足.
                    payment.put("paid", true);
                }
                repaired.add(payment);
            }
            payments = repaired;
        }
        Collections.sort(payments, (a, b) -> {
            String da = a.optString("date");
            String db = b.optString("date");
            if (da.isEmpty() != db.isEmpty()) {
                return da.isEmpty() ? 1 : -1;
            }
            int byDate = da.compareTo(db);
            if (byDate != 0) return byDate;
            return Long.compare(b.optLong("amount", 0),
                    a.optLong("amount", 0));
        });
        java.util.Map<String, Long> cumulative =
                new java.util.HashMap<>();
        JSONArray out = new JSONArray();
        for (JSONObject payment : payments) {
            String group = paymentGroup(
                    payment.optString("date"), updatedAt);
            if (group.isEmpty()) continue;
            payment.put("group", group);
            String bank = normalizeBankName(
                    payment.optString("bank"));
            payment.put("bank", bank);
            long amount = payment.optLong("amount", 0);
            boolean income = payment.optBoolean("income");
            boolean paid = payment.optBoolean("paid");
            boolean transfer = payment.optBoolean("transfer");
            long drawn = cumulative.getOrDefault(bank, 0L)
                    + (paid ? 0
                            : payment.optBoolean("transferIn")
                            ? -amount
                            : income
                            ? (payment.optBoolean("futureIncome")
                                    ? -amount : 0)
                            : amount);
            cumulative.put(bank, drawn);
            Long balance = bankBalanceYen(accountTotals, bank);
            payment.put("cumulativeYen", drawn);
            if (transfer && payment.optBoolean("settled")) {
                payment.put("hasBalance", true);
                payment.put("sufficient", true);
                payment.put("statusText",
                        payment.optBoolean("transferIn")
                                ? "入金済み（移動）"
                                : "出金済み（移動）");
            } else if (paid) {
                payment.put("hasBalance", true);
                payment.put("sufficient", true);
                payment.put("statusText", "支払い済み");
            } else if (transfer) {
                payment.put("hasBalance", balance != null);
                boolean sufficient = balance == null
                        || drawn <= balance;
                payment.put("sufficient", sufficient);
                payment.put("statusText",
                        payment.optBoolean("transferIn")
                                ? "入金予定（移動）"
                                : sufficient
                                ? "出金予定（移動）"
                                : "不足 " + formatYen(
                                        drawn - balance)
                                        + "（移動）");
            } else if (income) {
                payment.put("hasBalance", balance != null);
                payment.put("sufficient", true);
                payment.put("statusText",
                        payment.optBoolean("actual")
                                ? "入金済み" : "入金予定");
            } else if (balance == null) {
                payment.put("hasBalance", false);
                payment.put("sufficient", false);
                payment.put("statusText", "残高不明");
            } else {
                payment.put("hasBalance", true);
                payment.put("balanceYen", balance.longValue());
                boolean sufficient = drawn <= balance;
                payment.put("sufficient", sufficient);
                payment.put("statusText", sufficient
                        ? "足りています（支払後 残り "
                                + formatYen(balance - drawn) + "）"
                        : "不足 " + formatYen(drawn - balance)
                                + "（残高 " + formatYen(balance)
                                + "）");
            }
            out.put(payment);
        }
        return out;
    }

    /** Points balances are never part of assets (user rule). */
    static boolean isPointsName(String name) {
        return name != null && name.contains("ポイント");
    }

    /** Cloud asset snapshot -> market-shaped rows. */
    static List<JSONObject> parseAssetSnapshot(JSONObject snapshot)
            throws Exception {
        return parseAssetSnapshot(snapshot, null);
    }

    static List<JSONObject> parseAssetSnapshot(JSONObject snapshot,
            JSONObject card) throws Exception {
        return parseAssetSnapshot(snapshot, card, "");
    }

    /**
     * Asset tab categories: 資産 (dashboard only),
     * 使った額 (card usage only), 支払い管理 (payment list only).
     * Empty view keeps the legacy combined layout (old cache /
     * tests). All three read the same snapshot + card usage.
     */
    static List<JSONObject> parseAssetSnapshot(JSONObject snapshot,
            JSONObject card, String view) throws Exception {
        List<JSONObject> items = new ArrayList<>();
        long total = snapshot.optLong("totalYen", 0);
        long updatedAt = parseIsoDate(snapshot.optString("updatedAt"));
        // Missing updatedAt must not look freshly aggregated.
        if (updatedAt <= 0) updatedAt = 0;
        // The received payload is shown exactly as aggregated:
        // grouping and transitions anchor to its aggregation
        // time, never to today. A delayed aggregation shows
        // the previous payload with its 集計 time instead of
        // rolling payments forward on-device (abolished
        // 2026-12-20).
        long refAt = updatedAt;
        boolean hasChange = !snapshot.isNull("dayChangeYen");
        long dayChange = snapshot.optLong("dayChangeYen", 0);
        JSONArray categories = snapshot.optJSONArray("categories");
        // Gross (positive categories) vs debt, needed up front:
        // dayChange is the gross-asset change shown under 総資産,
        // so its percent base is yesterday's gross. Using net
        // (negative once debts are counted) produced "+-8.90%".
        long grossAssets = 0;
        long debtAssets = 0;
        if (categories != null) {
            for (int i = 0; i < categories.length(); i++) {
                JSONObject category = categories.optJSONObject(i);
                if (category == null
                        || isPointsName(
                                category.optString("name"))) {
                    continue;
                }
                long amount = category.optLong("amountYen", 0);
                if (amount >= 0) grossAssets += amount;
                else debtAssets += -amount;
            }
        }
        String changeText = "";
        if (hasChange) {
            long base = grossAssets - dayChange;
            changeText = "前日比 " + formatSignedYen(dayChange)
                    + (base > 0
                            ? " (" + String.format(Locale.JAPAN,
                                            "%+.2f%%",
                                            dayChange * 100.0 / base)
                                    + ")"
                            : "");
        }
        JSONArray history = snapshot.optJSONArray("history");

        StringBuilder body = new StringBuilder();
        body.append("純資産　").append(formatYen(total)).append("\n");
        if (!changeText.isEmpty()) body.append(changeText).append("\n");
        if (categories != null && categories.length() > 0) {
            body.append("\n【内訳】\n");
            List<JSONObject> sortedCategories = new ArrayList<>();
            for (int i = 0; i < categories.length(); i++) {
                JSONObject category = categories.optJSONObject(i);
                if (category != null) sortedCategories.add(category);
            }
            Collections.sort(sortedCategories, (a, b) ->
                    compareAssetAmounts(a.optLong("amountYen", 0),
                            b.optLong("amountYen", 0)));
            for (JSONObject category : sortedCategories) {
                if (category == null
                        || isPointsName(
                                category.optString("name"))) {
                    continue;
                }
                body.append(category.optString("name")).append("　")
                        .append(formatYen(
                                category.optLong("amountYen", 0)))
                        .append("\n");
                JSONArray accounts =
                        category.optJSONArray("accounts");
                if (accounts != null) {
                    List<JSONObject> sortedAccounts =
                            new ArrayList<>();
                    for (int j = 0; j < accounts.length(); j++) {
                        JSONObject account =
                                accounts.optJSONObject(j);
                        if (account != null) {
                            sortedAccounts.add(account);
                        }
                    }
                    Collections.sort(sortedAccounts, (a, b) ->
                            compareAssetAmounts(
                                    a.optLong("amountYen", 0),
                                    b.optLong("amountYen", 0)));
                    for (JSONObject account : sortedAccounts) {
                        body.append("　")
                                .append(account.optString("name"))
                                .append("　").append(formatYen(
                                        account.optLong(
                                                "amountYen", 0)))
                                .append("\n");
                    }
                }
            }
        }
        JSONArray debts = snapshot.optJSONArray("debts");
        if (debts != null && debts.length() > 0) {
            body.append("\n【借金】\n");
            // Same display name (三井住友カード通常分＋リボ)
            // merges into one summed line.
            java.util.Map<String, Long> debtTotals =
                    new java.util.LinkedHashMap<>();
            for (int i = 0; i < debts.length(); i++) {
                JSONObject debt = debts.optJSONObject(i);
                if (debt == null) continue;
                debtTotals.merge(
                        displayDebtName(debt.optString("name")),
                        -debt.optLong("balanceYen", 0),
                        Long::sum);
            }
            for (java.util.Map.Entry<String, Long> entry
                    : debtTotals.entrySet()) {
                body.append(entry.getKey())
                        .append("　")
                        .append(formatYen(entry.getValue()))
                        .append("\n");
            }
        }
        body.append("\n出典: マネーフォワード ME＋楽天カード請求メール"
                + "（毎朝8時更新）");
        JSONObject totalItem = externalItem("資産",
                "純資産　" + formatYen(total),
                "https://moneyforward.com/", changeText, updatedAt);
        totalItem.put("marketOrder", 1);
        totalItem.put("marketName", "純資産");
        totalItem.put("marketPrice", formatYen(total));
        totalItem.put("marketChange", changeText);
        totalItem.put("marketUp", dayChange >= 0);
        totalItem.put("marketDecimals", 0);
        if (history != null && history.length() >= 1) {
            JSONArray series = new JSONArray();
            String from = "";
            String to = "";
            java.util.TreeMap<String, Long> byDate =
                    new java.util.TreeMap<>();
            for (int i = 0; i < history.length(); i++) {
                JSONObject point = history.optJSONObject(i);
                if (point == null || !point.has("totalYen")) {
                    continue;
                }
                String date = point.optString("date");
                // History starts 2026-12-19; older points are
                // truncated and never displayed.
                if (date.compareTo("2026-12-19") < 0) continue;
                byDate.put(date, point.optLong("totalYen", 0));
            }
            for (java.util.Map.Entry<String, Long> e
                    : byDate.entrySet()) {
                series.put(e.getValue().longValue());
                if (from.isEmpty()) from = e.getKey();
                to = e.getKey();
            }
            if (series.length() >= 1) {
                // Debt inclusion changed the history basis (gross
                // -> net) at some point, leaving a cliff; label it
                // instead of looking like a one-day crash.
                for (int i = 1; i < series.length(); i++) {
                    long drop = series.optLong(i - 1, 0)
                            - series.optLong(i, 0);
                    if (drop > Math.max(100_000L, grossAssets)) {
                        totalItem.put("assetSeriesNote",
                                "※負債の計上範囲が変わったため"
                                        + "段差があります");
                        break;
                    }
                }
                totalItem.put("marketSeries", series);
                totalItem.put("marketSeriesFrom", from);
                totalItem.put("marketSeriesTo", to);
                // Max / min / current with dates for the graph
                // caption, plus a mid axis tick.
                long maxV = Long.MIN_VALUE;
                long minV = Long.MAX_VALUE;
                String maxDate = "";
                String minDate = "";
                String midDate = "";
                int pointIndex = 0;
                for (java.util.Map.Entry<String, Long> e
                        : byDate.entrySet()) {
                    long value = e.getValue();
                    String date = e.getKey();
                    if (value > maxV) { maxV = value; maxDate = date; }
                    if (value < minV) { minV = value; minDate = date; }
                    if (pointIndex == series.length() / 2) {
                        midDate = date;
                    }
                    pointIndex++;
                }
                totalItem.put("assetSeriesMax", maxV);
                totalItem.put("assetSeriesMaxDate", maxDate);
                totalItem.put("assetSeriesMin", minV);
                totalItem.put("assetSeriesMinDate", minDate);
                totalItem.put("assetSeriesMid", midDate);
                totalItem.put("assetSeriesCurrent",
                        series.optLong(series.length() - 1, 0));
                totalItem.put("assetSeriesCurrentDate", to);
            }
        }
        totalItem.put("body", body.toString());
        totalItem.put("commentsDisabled", true);
        totalItem.put("commentsExhausted", true);
        // Money Forward-style dashboard data for the list header:
        // gross assets, debt, category breakdown (pie) and
        // per-account totals aggregated across categories.
        long gross = grossAssets;
        long debtTotal = debtAssets;
        JSONArray dashCategories = new JSONArray();
        java.util.Map<String, Long> accountTotals =
                new java.util.LinkedHashMap<>();
        if (categories != null) {
            for (int i = 0; i < categories.length(); i++) {
                JSONObject category = categories.optJSONObject(i);
                if (category == null
                        || isPointsName(
                                category.optString("name"))) {
                    continue;
                }
                long amount = category.optLong("amountYen", 0);
                JSONObject entry = new JSONObject();
                entry.put("name", category.optString("name"));
                entry.put("amount", amount);
                dashCategories.put(entry);
                JSONArray accounts =
                        category.optJSONArray("accounts");
                if (accounts != null) {
                    List<JSONObject> sortedAccounts =
                            new ArrayList<>();
                    for (int j = 0; j < accounts.length(); j++) {
                        JSONObject account =
                                accounts.optJSONObject(j);
                        if (account != null) {
                            sortedAccounts.add(account);
                        }
                    }
                    Collections.sort(sortedAccounts, (a, b) ->
                            compareAssetAmounts(
                                    a.optLong("amountYen", 0),
                                    b.optLong("amountYen", 0)));
                    for (JSONObject account : sortedAccounts) {
                        String accountName = displayDebtName(
                                account.optString("name"));
                        if (isPointsName(accountName)) continue;
                        accountTotals.merge(accountName,
                                account.optLong("amountYen", 0),
                                Long::sum);
                    }
                }
            }
        }
        // Judged at the aggregation time, like every other
        // figure from this payload; an invalid snapshot
        // stamp drops the previous month instead of guessing.
        long oliveUnpaid = oliveNormalUnpaidYen(card,
                updatedAt > 0 ? updatedAt : 0);
        if (card != null) {
            accountTotals.merge("Oliveカード",
                    oliveUnpaid, Long::sum);
        }
        // Debts are shown only in 口座別一覧. The snapshot
        // categories usually carry them as liability accounts;
        // add any debt not already there so every debt has a
        // tappable row opening its repayment simulation.
        List<JSONObject> sortedDebtList = sortedDebts(debts);
        // 三井住友カード通常分とリボは口座別一覧で1行に統合し
        // 金額を合算する (内訳は debts 側に保持され、支払い
        // 合計・逆算・返済シミュレーションは従来通り)。
        JSONObject smbcNormalDebt = null;
        JSONObject smbcRevolvingDebt = null;
        for (JSONObject debt : sortedDebtList) {
            if ("smbc-normal".equals(debt.optString("kind"))) {
                smbcNormalDebt = debt;
            } else if ("smbc-revolving".equals(
                    debt.optString("kind"))) {
                smbcRevolvingDebt = debt;
            }
        }
        boolean smbcPair = smbcNormalDebt != null
                && smbcRevolvingDebt != null;
        if (smbcPair) {
            long combined = -(smbcNormalDebt.optLong(
                    "balanceYen", 0)
                    + smbcRevolvingDebt.optLong(
                            "balanceYen", 0));
            Long existing = accountTotals.get("三井住友カード");
            if (existing == null) {
                accountTotals.put("三井住友カード", combined);
            } else if (existing > 0) {
                accountTotals.merge("三井住友カード",
                        combined, Long::sum);
            } else if (existing.longValue() != combined) {
                // Categories carried only one part (or a stale
                // combined figure); the debts breakdown is
                // authoritative for the combined row.
                accountTotals.put("三井住友カード", combined);
            }
        }
        for (JSONObject debt : sortedDebtList) {
            if (smbcPair && (debt == smbcNormalDebt
                    || debt == smbcRevolvingDebt)) {
                continue;
            }
            String debtName =
                    displayDebtName(debt.optString("name"));
            if (debtName.isEmpty()) continue;
            boolean present = false;
            for (java.util.Map.Entry<String, Long> account
                    : accountTotals.entrySet()) {
                // Amount must match too: 三井住友カード is a
                // substring of 三井住友カード リボ, so name-only
                // matching would swallow the normal row.
                if (account.getValue().longValue()
                                == -debt.optLong("balanceYen", 0)
                        && debtIndexForAccount(
                                java.util.Collections
                                        .singletonList(debt),
                                account.getKey()) >= 0) {
                    present = true;
                    break;
                }
            }
            if (!present) {
                accountTotals.put(debtName,
                        -debt.optLong("balanceYen", 0));
            }
        }
        // 内訳: assets above, liabilities below.
        List<JSONObject> dashCategoryList = new ArrayList<>();
        for (int i = 0; i < dashCategories.length(); i++) {
            JSONObject entry = dashCategories.optJSONObject(i);
            if (entry != null) dashCategoryList.add(entry);
        }
        Collections.sort(dashCategoryList, (a, b) ->
                compareAssetAmounts(a.optLong("amount", 0),
                        b.optLong("amount", 0)));
        dashCategories = new JSONArray();
        for (JSONObject entry : dashCategoryList) {
            dashCategories.put(entry);
        }
        List<java.util.Map.Entry<String, Long>> accountList =
                new ArrayList<>(accountTotals.entrySet());
        Collections.sort(accountList, (a, b) ->
                compareAssetAmounts(a.getValue(), b.getValue()));
        JSONArray dashAccounts = new JSONArray();
        for (java.util.Map.Entry<String, Long> entry : accountList) {
            JSONObject account = new JSONObject();
            account.put("name", entry.getKey());
            account.put("amount", entry.getValue().longValue());
            int debtIndex = debtIndexForAccount(
                    sortedDebtList, entry.getKey());
            if (debtIndex >= 0 && entry.getValue() < 0) {
                // No auxiliary note in 口座別一覧 (user request);
                // payment details live in 支払いリスト and in
                // the repayment detail.
                account.put("debtDetailIndex", debtIndex);
            }
            dashAccounts.put(account);
        }
        totalItem.put("assetDashboard", true);
        totalItem.put("assetUpdatedAt", updatedAt);
        if (card != null) {
            totalItem.put("cardUpdatedAt",
                    cardUpdatedAtMs(card));
        }
        totalItem.put("assetView", view == null ? "" : view);
        totalItem.put("assetGross", gross);
        totalItem.put("assetDebt", debtTotal - oliveUnpaid);
        totalItem.put("assetNet", total + oliveUnpaid);
        totalItem.put("assetCategories", dashCategories);
        totalItem.put("assetAccounts", dashAccounts);

        // Credit-card usage section (native panel parity): month
        // total, remaining budget, merchant pie on the ¥30,000
        // scale, and recent items.
        if (card != null) {
            long cardTotal = card.optLong("monthTotalYen", 0);
            JSONArray cardItems = card.optJSONArray("items");
            totalItem.put("cardUsage", true);
            totalItem.put("cardTotal", cardTotal);
            totalItem.put("cardRemaining",
                    cardRemainingYen(cardTotal));
            totalItem.put("cardPlaces",
                    cardPlaceTotals(cardItems, cardTotal));
            // 使った額: ALL items of this month + last month,
            // with a 前月/今月 toggle in the UI.
            totalItem.put("cardItems",
                    cardItems == null ? new JSONArray() : cardItems);
            JSONArray prevItems = card.optJSONArray("prevItems");
            long prevTotal = card.optLong("prevMonthTotalYen", 0);
            totalItem.put("cardPrevItems",
                    prevItems == null ? new JSONArray() : prevItems);
            totalItem.put("cardPrevTotal", prevTotal);
            totalItem.put("cardPrevPlaces",
                    cardPlaceTotals(prevItems, prevTotal));
            totalItem.put("cardMonth", card.optString("month"));
            totalItem.put("cardPrevMonth",
                    card.optString("prevMonth"));
            JSONArray recent = new JSONArray();
            StringBuilder cardBody = new StringBuilder();
            cardBody.append("\n【クレカ】\nOliveカード　")
                    .append(formatYen(oliveUnpaid)).append("\n");
            cardBody.append("クレカ利用額　")
                    .append(formatYen(cardTotal)).append("\n");
            long remaining = cardRemainingYen(cardTotal);
            cardBody.append("あと使える額　")
                    .append(formatYen(Math.max(0, remaining)));
            if (remaining < 0) {
                cardBody.append("（超過 ")
                        .append(formatYen(-remaining)).append("）");
            }
            cardBody.append("\n");
            if (cardItems != null) {
                for (int i = 0; i < cardItems.length(); i++) {
                    JSONObject item = cardItems.optJSONObject(i);
                    if (item == null) continue;
                    if (recent.length() < 3) recent.put(item);
                    cardBody.append(item.optString("date"))
                            .append("　")
                            .append(cardPlaceLabel(item))
                            .append("　")
                            .append(formatYen(
                                    item.optLong("amountYen", 0)))
                            .append("\n");
                }
            }
            totalItem.put("cardRecent", recent);
            totalItem.put("body",
                    totalItem.optString("body") + cardBody);
        }
        items.add(totalItem);

        // Category rows are not listed separately: the dashboard
        // header already shows 内訳 (donut) and 口座別一覧, and
        // duplicate rows only added clutter (and a share percent
        // against negative net assets). The 保有資産 holdings
        // list was removed for the same reason (user request
        // 2026-12-20): 口座別一覧 already lists every account,
        // so holdings are no longer emitted as rows. Snapshot
        // holdings still feed the 株価 category's owned-fund
        // selection elsewhere.

        if (debts != null) {
            // Debt details ride on the dashboard item; they are
            // opened by tapping the debt row in 口座別一覧, not
            // listed as rows below it.
            List<JSONObject> sortedDebts = sortedDebtList;
            JSONObject smbcNormalForDetail = null;
            for (JSONObject debt : sortedDebts) {
                if ("smbc-normal".equals(
                        debt.optString("kind"))) {
                    smbcNormalForDetail = debt;
                }
            }
            JSONArray debtDetails = new JSONArray();
            for (int i = 0; i < sortedDebts.size(); i++) {
                JSONObject debt = sortedDebts.get(i);
                long balance = debt.optLong("balanceYen", 0);
                long rateBps = debt.optLong("rateBps", 1764);
                String kind = debt.optString("kind",
                        "rakuten-sliding");
                boolean smbcRevolving =
                        "smbc-revolving".equals(kind);
                boolean smbcNormal = "smbc-normal".equals(kind);
                long[] simulation = smbcNormal
                        ? new long[] {1, 0}
                        : smbcRevolving
                                ? simulateSmbcRevolving(
                                        balance, rateBps,
                                        debt.optLong(
                                                "monthlyPaymentYen",
                                                20000))
                                : simulateRevolving(
                                        balance, rateBps);
                long months = simulation[0];
                long totalFee = simulation[1];
                String payoffText = payoffMonthText(
                        debt.optString("nextPaymentDate"),
                        updatedAt, months);
                String change = debtChangeText(debt);
                // The combined 三井住友カード row opens the
                // revolving detail; show the combined balance
                // with the breakdown, while the simulation
                // below stays on the revolving balance only.
                long displayBalance = balance
                        + (smbcRevolving
                                && smbcNormalForDetail != null
                                ? smbcNormalForDetail.optLong(
                                        "balanceYen", 0)
                                : 0);
                StringBuilder debtBody = new StringBuilder();
                debtBody.append(displayDebtName(debt.optString("name")))
                        .append("\n\n残高　")
                        .append(formatYen(displayBalance))
                        .append("\n");
                if (displayBalance != balance) {
                    debtBody.append("内訳　通常分 ")
                            .append(formatYen(
                                    smbcNormalForDetail.optLong(
                                            "balanceYen", 0)))
                            .append("＋リボ ")
                            .append(formatYen(balance))
                            .append("\n");
                }
                if (!change.isEmpty()) {
                    debtBody.append(change).append("\n");
                }
                String nextDate = debt.optString("nextPaymentDate");
                if (!nextDate.isEmpty()) {
                    debtBody.append("次回支払日　").append(nextDate)
                            .append("\n");
                }
                if (smbcNormal) {
                    debtBody.append("1回払い等の分です。"
                            + "総利用残高からリボ残高を引いた額を"
                            + "基準に、使用履歴から推定しています。\n");
                } else {
                    debtBody.append("手数料率　実質年率")
                            .append(String.format(Locale.JAPAN,
                                    "%.2f%%", rateBps / 100.0))
                            .append(smbcRevolving
                                    ? "（現在の返済額"
                                            + formatYen(debt.optLong(
                                                    "monthlyPaymentYen",
                                                    20000))
                                            + "前提。公式最低額"
                                            + "（長期コース、残高"
                                            + "10万円ごとに5千円・"
                                            + "利息込み）は"
                                            + formatYen(
                                                    smbcRevolvingPayment(
                                                            balance))
                                            + "で差異があります）\n"
                                    : "（残高スライド定額With-out）\n");
                }
                debtBody.append("\n【返済シミュレーション】\n");
                debtBody.append(smbcNormal
                        ? "次回支払いで精算される分："
                        : smbcRevolving
                                ? "新規利用なし・現在の返済額"
                                        + "のままの場合："
                                : "最低返済のみの場合：")
                        .append(months).append("回（")
                        .append(months / 12).append("年")
                        .append(months % 12).append("か月）、")
                        .append(payoffText).append("頃完済\n");
                debtBody.append("手数料総額　")
                        .append(formatYen(totalFee)).append("\n");
                debtBody.append("支払総額　")
                        .append(formatYen(balance + totalFee))
                        .append("\n");
                if (!smbcNormal && !smbcRevolving) {
                    debtBody.append("\n※残高が減ると最低支払元金も"
                            + "下がるため、完済まで長くかかります。");
                }
                if (smbcRevolving) {
                    debtBody.append("\n※残高は2026-12-18時点の"
                            + "申告値（総利用残高86.1万円・リボ"
                            + "78.2万円）を基準に、月末締め・翌月26日の支払いで"
                            + "元金分（支払額−利息）を引いて推定"
                            + "しています。");
                }
                JSONObject item = externalItem("資産",
                        displayDebtName(debt.optString("name"))
                                + "　"
                                + formatYen(-displayBalance),
                        "https://moneyforward.com/#debt-" + i,
                        change, updatedAt);
                item.put("marketOrder", 1000 + i);
                item.put("marketName",
                        "借金：" + displayDebtName(
                                debt.optString("name")));
                item.put("marketPrice",
                        formatYen(-displayBalance));
                item.put("marketChange", change);
                item.put("marketUp", false);
                item.put("body", debtBody.toString());
                item.put("commentsDisabled", true);
                item.put("commentsExhausted", true);
                debtDetails.put(item);
            }
            totalItem.put("assetDebtDetails", debtDetails);
        }

        // 支払いリスト: a trailing row (marketOrder 900)
        // listing each upcoming
        // payment with its date, debit bank and balance check.
        JSONArray payments = buildAssetPayments(
                debts, snapshot.optJSONArray("recurringPayments"),
                card, accountTotals, refAt,
                snapshot.optJSONArray("incomes"),
                snapshot.optJSONArray("paidPayments"),
                snapshot.optJSONArray("transfers"),
                snapshot.optString("balanceAsOf"));
        // 現金 for the surplus: bank deposits only.
        // SBI証券の現金（預り金・MRF）や投資信託は余剰に
        // 含めない (user request 2026-12-19).
        // Bank names were normalized at ingestion inside
        // buildAssetPayments, so cumulative/balance math and
        // the display columns already agree (empty -> 未設定).
        boolean hasCash = bankCashYen(categories) != null;
        if (payments.length() > 0) {
            StringBuilder paymentBody = new StringBuilder();
            String[] groupLabels = paymentGroupLabels(refAt);
            JSONObject bankCashJson = new JSONObject();
            for (java.util.Map.Entry<String, Long> entry
                    : bankCashByBank(categories).entrySet()) {
                bankCashJson.put(entry.getKey(),
                        entry.getValue().longValue());
            }
            List<String> banks = paymentBanks(payments,
                    hasCash ? bankCashJson : null);
            List<java.util.Map<String, Long>> bankEnds =
                    paymentBankMonthEnds(payments,
                            hasCash ? bankCashJson : null,
                            refAt);
            java.util.Map<Integer, Long> remainings =
                    paymentRowRemainings(payments,
                            hasCash ? bankCashJson : null);
            // 月×口座 columns, one line per row:
            // "12/28 家賃 ¥35,330 残り¥55,714".
            for (int groupIndex = 0; groupIndex < 2;
                    groupIndex++) {
                paymentBody.append(groupLabels[groupIndex])
                        .append("\n");
                for (String bank : banks) {
                    List<Integer> rows = new ArrayList<>();
                    for (int i = 0; i < payments.length(); i++) {
                        JSONObject payment =
                                payments.optJSONObject(i);
                        if (payment != null
                                && bank.equals(payment
                                        .optString("bank"))
                                && groupLabels[groupIndex]
                                        .equals(paymentGroup(
                                                payment.optString(
                                                        "date"),
                                                refAt))) {
                            rows.add(i);
                        }
                    }
                    Long end = bankEnds.get(groupIndex)
                            .get(bank);
                    Long opening = groupIndex == 0
                            ? (hasCash && bankCashJson.has(bank)
                                    ? bankCashJson.optLong(bank)
                                    : null)
                            : bankEnds.get(0).get(bank);
                    if (rows.isEmpty() && end == null
                            && opening == null) continue;
                    paymentBody.append("【").append(bank)
                            .append("】\n");
                    if (opening != null) {
                        java.util.Calendar cal =
                                java.util.Calendar.getInstance(
                                        java.util.TimeZone
                                                .getTimeZone(
                                                        "Asia/Tokyo"));
                        cal.setTimeInMillis(refAt);
                        cal.add(java.util.Calendar.MONTH,
                                groupIndex);
                        paymentBody.append(cal.get(
                                        java.util.Calendar.YEAR))
                                .append("-")
                                .append(String.format(Locale.JAPAN,
                                        "%02d-01",
                                        cal.get(java.util.Calendar
                                                .MONTH) + 1))
                                .append("　前月繰越　")
                                .append(opening >= 0 ? "+" : "-")
                                .append(formatYen(
                                        Math.abs(opening)))
                                .append("\n");
                    }
                    for (int i : rows) {
                        JSONObject payment =
                                payments.optJSONObject(i);
                        boolean income = payment
                                .optBoolean("income");
                        boolean transferIn = payment
                                .optBoolean("transferIn");
                        boolean transfer = payment
                                .optBoolean("transfer");
                        paymentBody.append(payment
                                        .optString("date"))
                                .append("　")
                                .append(payment.optString("name"))
                                .append("　")
                                .append(income || transferIn
                                        ? "+" : transfer
                                        ? "-" : "")
                                .append(formatYen(payment
                                        .optLong("amount", 0)));
                        Long remaining = remainings.get(i);
                        if (remaining != null) {
                            paymentBody.append("　")
                                    .append(remaining >= 0
                                            ? "残り"
                                            : "不足")
                                    .append(formatYen(
                                            Math.abs(remaining)));
                        } else if (payment.optBoolean("paid")) {
                            paymentBody.append("　")
                                    .append(transfer
                                            ? payment.optString(
                                                    "statusText")
                                            : "支払い済み");
                        }
                        // One item, one line: no breakdown
                        // explanation line (user request
                        // 2026-12-20).
                        paymentBody.append("\n");
                    }
                    // 翌月繰越 dated the month's last day;
                    // no 月末残り line (2026-12-20). Negative
                    // balance reads 不足 with a "-" amount
                    // (2026-12-21), matching the display row.
                    if (end != null) {
                        java.util.Calendar cal =
                                java.util.Calendar.getInstance(
                                        java.util.TimeZone
                                                .getTimeZone(
                                                        "Asia/Tokyo"));
                        cal.setTimeInMillis(refAt);
                        cal.add(java.util.Calendar.MONTH,
                                groupIndex);
                        paymentBody.append(cal.get(
                                        java.util.Calendar.YEAR))
                                .append("-")
                                .append(String.format(Locale.JAPAN,
                                        "%02d-%02d",
                                        cal.get(java.util.Calendar
                                                .MONTH) + 1,
                                        cal.getActualMaximum(
                                                java.util.Calendar
                                                        .DAY_OF_MONTH)))
                                .append(end < 0
                                        ? "　不足　-"
                                        : "　翌月繰越　")
                                .append(formatYen(
                                        Math.abs(end)))
                                .append("\n");
                    }
                }
            }
            JSONObject paymentItem = externalItem("資産",
                    "支払いリスト",
                    "https://moneyforward.com/#payments",
                    "", updatedAt);
            paymentItem.put("marketOrder", 900);
            paymentItem.put("marketName", "支払いリスト");
            paymentItem.put("assetPayments", payments);
            paymentItem.put("assetUpdatedAt", updatedAt);
            // Display grouping must use the same reference
            // time the rows were generated with, or the month
            // boundary regroups them wrongly until the next
            // aggregation.
            paymentItem.put("assetRefAt", refAt);
            if (hasCash) {
                // Per-bank cash for the 月×口座 columns and
                // each row's 残り display.
                paymentItem.put("assetBankCash", bankCashJson);
            }
            paymentItem.put("body", paymentBody.toString());
            paymentItem.put("commentsDisabled", true);
            paymentItem.put("commentsExhausted", true);
            items.add(paymentItem);
        }
        if ("spent".equals(view)) {
            // 使った額: card-usage dashboard row only.
            List<JSONObject> spent = new ArrayList<>();
            spent.add(totalItem);
            return spent;
        }
        if ("payments".equals(view)) {
            // 支払い管理: payment list only (may be empty).
            List<JSONObject> only = new ArrayList<>();
            for (JSONObject item : items) {
                if (item.optJSONArray("assetPayments") != null) {
                    only.add(item);
                }
            }
            return only;
        }
        if ("assets".equals(view)) {
            // 資産: dashboard only, no payment list
            // (that is the 支払い管理 category now).
            List<JSONObject> only = new ArrayList<>();
            for (JSONObject item : items) {
                if (item.optJSONArray("assetPayments") == null) {
                    only.add(item);
                }
            }
            return only;
        }
        return items;
    }


    /**
     * AI news digest from the cloud (2026-12-26): a VM
     * script clusters many headline RSS feeds and the
     * gaming-PC local LLM summarises the top stories of
     * the last week; rows arrive complete (summary +
     * source links) and replace wholesale like 天気.
     */
    private static List<JSONObject> fetchAiNewsItems(
            Context context) throws Exception {
        String token = Pairing.bearer(context);
        if (token.isEmpty()) {
            throw new java.io.IOException(
                    "AIまとめを取得できません"
                            + "（設定の端末ペアリングを確認）");
        }
        HttpURLConnection conn = (HttpURLConnection)
                new URL(Routes.aiNewsUrl()).openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setRequestProperty("User-Agent", UA);
        conn.setRequestProperty("Authorization",
                "Bearer " + token);
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(15000);
        boolean read = false;
        try {
            int status = conn.getResponseCode();
            if (status == 404) {
                throw new java.io.IOException(
                        "AIまとめはまだありません");
            }
            if (status < 200 || status >= 300) {
                throw new java.io.IOException("HTTP " + status);
            }
            String json;
            try (InputStream in = conn.getInputStream()) {
                json = new String(readAll(in, 512 * 1024),
                        StandardCharsets.UTF_8);
            }
            read = true;
            return parseAiNewsDigest(new JSONObject(json));
        } finally {
            if (!read) conn.disconnect();
        }
    }

    /** Cloud digest payload -> AI category rows. */
    static List<JSONObject> parseAiNewsDigest(
            JSONObject payload) throws Exception {
        List<JSONObject> items = new ArrayList<>();
        JSONArray rows = payload.optJSONArray("items");
        if (rows == null) return items;
        for (int i = 0; i < rows.length(); i++) {
            JSONObject row = rows.optJSONObject(i);
            if (row == null) continue;
            String title = row.optString("title").trim();
            String summary = row.optString("summary").trim();
            JSONArray sources = row.optJSONArray("sources");
            if (title.isEmpty() || summary.isEmpty()
                    || sources == null
                    || sources.length() == 0) continue;
            String firstUrl = sources.optJSONObject(0) == null
                    ? "" : sources.optJSONObject(0)
                            .optString("url");
            long newest = row.optLong("newest", 0);
            JSONObject item = externalItem("AI",
                    row.optInt("rank", i + 1) + "位 " + title,
                    firstUrl, "AIまとめ",
                    newest > 0 ? newest * 1000 : 0);
            StringBuilder body = new StringBuilder(summary);
            body.append("\n\n")
                    .append(row.optInt("outlets", 0))
                    .append("媒体・")
                    .append(row.optInt("articles", 0))
                    .append("本の記事からAIがまとめました。")
                    .append("\n\n出典:");
            for (int j = 0; j < sources.length(); j++) {
                JSONObject source = sources.optJSONObject(j);
                if (source == null) continue;
                body.append("\n・")
                        .append(source.optString("outlet"))
                        .append(": ")
                        .append(source.optString("title"))
                        .append("\n")
                        .append(source.optString("url"));
            }
            item.put("description", summary);
            item.put("body", body.toString());
            item.put("commentsDisabled", true);
            item.put("commentsExhausted", true);
            items.add(item);
        }
        return items;
    }

    private static JSONObject externalItem(String category, String title,
            String url, String source, long pubEpoch) throws Exception {
        JSONObject item = new JSONObject();
        item.put("title", title);
        item.put("category", category);
        item.put("url", url);
        item.put("articleId", "");
        item.put("commentsUrl", "");
        item.put("pubDate", "");
        item.put("pubEpoch", pubEpoch);
        item.put("source", source);
        item.put("rssImage", "");
        item.put("body", "");
        item.put("image", "");
        item.put("videoUrl", "");
        item.put("comments", new JSONArray());
        item.put("commentCount", 0);
        item.put("commentPages", 0);
        item.put("commentsExhausted", false);
        item.put("commentsDisabled", false);
        return item;
    }

    /**
     * RSS 1.0 (RDF) items: livedoor-blog matome feeds
     * (title/link/description/dc:date,
     * optional content:encoded body and hatena:bookmarkcount).
     */
    static List<JSONObject> parseRdf(String rdf, String category,
            String defaultSource) throws Exception {
        List<JSONObject> items = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        // Any <item> shape: livedoor RDF 1.0 carries
        // rdf:about, but a plain RSS 2.0 <item> (or extra
        // attributes / single quotes) must not parse to
        // 0 items and fail the whole source.
        Matcher m = Pattern.compile(
                "<item(?=[\\s>])([^>]*)>(.*?)</item>",
                Pattern.DOTALL).matcher(rdf);
        while (m.find()) {
            String block = m.group(2);
            String title = unescape(tag(block, "title")).trim();
            String url = unescape(tag(block, "link")).trim();
            if (url.isEmpty()) {
                Matcher about = Pattern.compile(
                        "rdf:about=[\"']([^\"']+)[\"']")
                        .matcher(m.group(1));
                if (about.find()) {
                    url = unescape(about.group(1)).trim();
                }
            }
            if (title.isEmpty() || url.isEmpty()
                    || !seen.add(url)) continue;
            long pubEpoch = parseIsoDate(tag(block, "dc:date"));
            if (pubEpoch == 0) {
                pubEpoch = parseRfc822Date(
                        tag(block, "pubDate"));
            }
            String source = defaultSource;
            if (source.isEmpty()) {
                try {
                    source = new URL(url).getHost();
                } catch (Exception ignored) {
                }
            }
            JSONObject item = externalItem(
                    category, title, url, source, pubEpoch);
            String image = unescape(tag(block, "hatena:imageurl"));
            if (image.isEmpty()) {
                Matcher img = Pattern.compile(
                        "<img[^>]+src=[\"']([^\"']+)[\"']")
                        .matcher(unescape(tag(block, "content:encoded")));
                if (img.find()) image = img.group(1);
            }
            item.put("rssImage", image);
            String bookmarks = tag(block, "hatena:bookmarkcount");
            if (!bookmarks.isEmpty()) {
                try {
                    item.put("commentCount",
                            Integer.parseInt(bookmarks.trim()));
                } catch (Exception ignored) {
                }
            }
            String encoded = tag(block, "content:encoded");
            String body = encoded.isEmpty() ? ""
                    : stripTags(unescape(encoded)
                            .replaceAll("(?i)<br[^>]*>", "\n")
                            .replaceAll("(?i)</(p|div|li)>", "\n"))
                            .replaceAll("\n{3,}", "\n\n").trim();
            if (body.length() < 80) {
                String description = stripTags(
                        unescape(tag(block, "description"))).trim();
                if (description.length() > body.length()) {
                    body = description;
                }
            }
            if ("5chまとめ".equals(sourceOfKey(category))) {
                // The matome feeds carry only a teaser (jin115 /
                // hamusoku: image + 続きを読む link; itainews: a
                // truncated thread), never the full body. Keep
                // it as the fallback description and leave body
                // empty so enrichExternal fetches the article
                // page and extracts the whole thread.
                item.put("description", cleanBody(body));
                item.put("commentsDisabled", true);
                item.put("commentsExhausted", true);
            } else {
                item.put("description", body);
            }
            items.add(item);
        }
        return items;
    }

    /** Tag text allowing attributes on the opening tag
     *  (Atom <content type="html">, <summary type="html">). */
    private static String attrTag(String block, String name) {
        Matcher m = Pattern.compile(
                "<" + name + "(?:\\s[^>]*)?>"
                        + "(?:<!\\[CDATA\\[)?(.*?)(?:]]>)?</"
                        + name + ">",
                Pattern.DOTALL).matcher(block);
        return m.find() ? m.group(1).trim() : "";
    }

    /**
     * livedoor-blog Atom (atom.xml) fallback for 5chまとめ,
     * same teaser-only shape as the RDF: title / link href /
     * published / CDATA content with image + 続きを読む.
     * Body stays empty so enrichExternal fetches the article
     * page, exactly like parseRdf items.
     */
    static List<JSONObject> parseMatomeAtom(String atom,
            String category, String defaultSource)
            throws Exception {
        List<JSONObject> items = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Matcher m = Pattern.compile(
                "<entry(?:\\s[^>]*)?>(.*?)</entry>",
                Pattern.DOTALL).matcher(atom);
        while (m.find()) {
            String block = m.group(1);
            String title = unescape(
                    attrTag(block, "title")).trim();
            String url = "";
            Matcher links = Pattern.compile(
                    "<link[^>]+href=[\"']([^\"']+)[\"'][^>]*>")
                    .matcher(block);
            while (links.find()) {
                String href = unescape(links.group(1)).trim();
                if (url.isEmpty()) url = href;
                if (links.group().contains("alternate")
                        || href.contains("/archives/")) {
                    url = href;
                    break;
                }
            }
            if (title.isEmpty() || url.isEmpty()
                    || !seen.add(url)) continue;
            long pubEpoch = parseIsoDate(
                    attrTag(block, "published"));
            if (pubEpoch == 0) {
                pubEpoch = parseIsoDate(
                        attrTag(block, "updated"));
            }
            JSONObject item = externalItem(category, title, url,
                    defaultSource, pubEpoch);
            String content = attrTag(block, "content");
            if (content.isEmpty()) {
                content = attrTag(block, "summary");
            }
            String contentHtml = unescape(content);
            Matcher img = Pattern.compile(
                    "<img[^>]+src=[\"']([^\"']+)[\"']")
                    .matcher(contentHtml);
            if (img.find()) {
                item.put("rssImage", img.group(1));
            }
            String teaser = stripTags(contentHtml
                    .replaceAll("(?i)<br[^>]*>", "\n")
                    .replaceAll("(?i)</(p|div|li)>", "\n"))
                    .replaceAll("\n{3,}", "\n\n").trim();
            item.put("description", cleanBody(teaser));
            item.put("commentsDisabled", true);
            item.put("commentsExhausted", true);
            items.add(item);
        }
        return items;
    }

    /**
     * GIGAZINE RSS 2.0 (plain <item>, dc:date, CDATA description
     * ending in a 続きを読む link, no image/comments in feed).
     * Bodies are prefetched from the article page in
     * enrichExternal; GIGAZINE has no comment section, so the
     * 24h ranking falls back to newest-first (all counts 0).
     */
    static List<JSONObject> parseGigazineRss(String rss)
            throws Exception {
        List<JSONObject> items = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Matcher m = Pattern.compile(
                "<item>(.*?)</item>", Pattern.DOTALL).matcher(rss);
        while (m.find()) {
            String block = m.group(1);
            String title = unescape(tag(block, "title")).trim();
            String url = unescape(tag(block, "link")).trim();
            if (title.isEmpty() || url.isEmpty()
                    || !seen.add(url)) continue;
            JSONObject item = externalItem("Gigazine", title, url,
                    "GIGAZINE", parseIsoDate(tag(block, "dc:date")));
            String description = stripTags(
                    unescape(tag(block, "description")))
                    .replace("続きを読む...", "").trim();
            item.put("description", description);
            item.put("commentsDisabled", true);
            item.put("commentsExhausted", true);
            items.add(item);
        }
        return items;
    }

    /**
     * デイリーポータルZ headline RSS 2.0: plain <item> with
     * RFC822 pubDate, dc:creator (author) and a CDATA
     * description holding a thumbnail <img> plus an excerpt.
     * Bodies are prefetched from the article page in
     * enrichExternal; there is no comment section, so the 24h
     * ranking falls back to newest-first (all counts 0).
     */
    static List<JSONObject> parseDailyPortalRss(String rss)
            throws Exception {
        List<JSONObject> items = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Matcher m = Pattern.compile(
                "<item>(.*?)</item>", Pattern.DOTALL).matcher(rss);
        while (m.find()) {
            String block = m.group(1);
            String title = unescape(tag(block, "title")).trim();
            String url = unescape(tag(block, "link")).trim();
            if (title.isEmpty() || url.isEmpty()
                    || !seen.add(url)) continue;
            String author = unescape(
                    tag(block, "dc:creator")).trim();
            JSONObject item = externalItem("デイリーポータルZ",
                    title, url,
                    author.isEmpty() ? "デイリーポータルZ" : author,
                    parseRfc822Date(tag(block, "pubDate")));
            String descriptionHtml = unescape(
                    tag(block, "description"));
            Matcher img = Pattern.compile(
                    "<img[^>]+src=[\"']([^\"']+)[\"']")
                    .matcher(descriptionHtml);
            if (img.find()) item.put("rssImage", img.group(1));
            item.put("description", stripTags(descriptionHtml)
                    .replaceAll("\\s+", " ").trim());
            item.put("commentsDisabled", true);
            item.put("commentsExhausted", true);
            items.add(item);
        }
        return items;
    }

    /**
     * NHK 深掘りコンテンツ index page: article anchors
     * (/newsweb/na/nd-...) whose text is "title M月D日 HH:mm",
     * grouped by genre with duplicates across groups. Dedupe by
     * URL, newest first. Bodies and og:image are prefetched
     * from the article page in enrichExternal; no comments.
     */
    static List<JSONObject> parseNhkEditorialPage(String html)
            throws Exception {
        List<JSONObject> items = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Matcher m = Pattern.compile(
                "href=\"((?:https://news\\.web\\.nhk)?"
                        + "/newsweb/na/nd-[A-Za-z0-9]+)\"[^>]*>"
                        + "(.*?)</a>",
                Pattern.DOTALL).matcher(html);
        Pattern date = Pattern.compile(
                "(\\d{1,2})月(\\d{1,2})日\\s*(\\d{1,2}):(\\d{2})");
        while (m.find()) {
            String path = m.group(1);
            String url = path.startsWith("http")
                    ? path : "https://news.web.nhk" + path;
            if (seen.contains(url)) continue;
            String text = stripTags(unescape(m.group(2)))
                    .replaceAll("\\s+", " ").trim();
            Matcher d = date.matcher(text);
            long pubEpoch = 0;
            String title = text;
            // Only a trailing date is the publish time; a
            // date inside the headline itself stays in the
            // title and does not become pubEpoch.
            if (d.find() && d.end() >= text.length() - 2
                    && d.start() > 0) {
                pubEpoch = nhkPubEpoch(
                        Integer.parseInt(d.group(1)),
                        Integer.parseInt(d.group(2)),
                        Integer.parseInt(d.group(3)),
                        Integer.parseInt(d.group(4)));
                title = (text.substring(0, d.start())
                        + text.substring(d.end())).trim();
            }
            if (title.length() < 4) continue;
            seen.add(url);
            JSONObject item = externalItem("NHK特集", title, url,
                    "NHK", pubEpoch);
            item.put("commentsDisabled", true);
            item.put("commentsExhausted", true);
            items.add(item);
        }
        sortNewestFirst(items);
        return items;
    }

    /** "M月D日 HH:mm" (JST, no year) -> epoch; a date more
     *  than two days in the future belongs to last year. */
    private static long nhkPubEpoch(int month, int day,
            int hour, int minute) {
        java.util.Calendar cal = java.util.Calendar.getInstance(
                java.util.TimeZone.getTimeZone("Asia/Tokyo"));
        int year = cal.get(java.util.Calendar.YEAR);
        cal.clear();
        cal.set(year, month - 1, day, hour, minute);
        long epoch = cal.getTimeInMillis();
        if (epoch - System.currentTimeMillis()
                > 2L * 24 * 60 * 60 * 1000) {
            cal.set(java.util.Calendar.YEAR, year - 1);
            epoch = cal.getTimeInMillis();
        }
        return epoch;
    }

    /**
     * Qiita popular-items Atom feed: entry title/link/published/
     * author and a body excerpt in summary. Likes and the full
     * body arrive via the API in enrichExternal; until then the
     * excerpt is the fallback description.
     */
    static List<JSONObject> parseQiitaPopularFeed(String atom)
            throws Exception {
        List<JSONObject> items = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Matcher m = Pattern.compile(
                "<entry>(.*?)</entry>", Pattern.DOTALL).matcher(atom);
        while (m.find()) {
            String block = m.group(1);
            String title = unescape(tag(block, "title")).trim();
            Matcher link = Pattern.compile(
                    "<link[^>]+href=\"([^\"]+)\"").matcher(block);
            String url = link.find() ? unescape(link.group(1)) : "";
            if (title.isEmpty() || url.isEmpty()
                    || !seen.add(url)) continue;
            String author = unescape(tag(block, "name")).trim();
            JSONObject item = externalItem("Qiita", title, url,
                    author.isEmpty() ? "Qiita" : "@" + author,
                    parseIsoDate(tag(block, "published")));
            item.put("description", stripTags(
                    unescape(tag(block, "summary"))).trim());
            item.put("commentsDisabled", true);
            item.put("commentsExhausted", true);
            items.add(item);
        }
        return items;
    }

    /** Qiita API v2 item list (新着): likes + rendered body. */
    static List<JSONObject> parseQiitaItemsJson(String json)
            throws Exception {
        List<JSONObject> items = new ArrayList<>();
        JSONArray array = new JSONArray(json);
        for (int i = 0; i < array.length(); i++) {
            JSONObject entry = array.optJSONObject(i);
            if (entry == null) continue;
            JSONObject item = qiitaItem(entry);
            if (item != null) items.add(item);
        }
        return items;
    }

    /** One Qiita API item -> store item, or null when unusable. */
    private static JSONObject qiitaItem(JSONObject entry)
            throws Exception {
        String title = entry.optString("title").trim();
        String url = entry.optString("url").trim();
        if (title.isEmpty() || url.isEmpty()) return null;
        JSONObject user = entry.optJSONObject("user");
        String author = user == null ? "" : user.optString("id");
        JSONObject item = externalItem("Qiita", title, url,
                author.isEmpty() ? "Qiita" : "@" + author,
                parseIsoDate(entry.optString("created_at")));
        // Likes drive the 24h popularity ranking, in the same
        // commentCount slot every other source uses.
        item.put("commentCount", entry.optInt("likes_count", 0));
        item.put("commentsDisabled", true);
        item.put("commentsExhausted", true);
        if (user != null) {
            item.put("rssImage",
                    user.optString("profile_image_url"));
        }
        StringBuilder tags = new StringBuilder();
        JSONArray tagArray = entry.optJSONArray("tags");
        if (tagArray != null) {
            for (int i = 0; i < tagArray.length(); i++) {
                JSONObject tag = tagArray.optJSONObject(i);
                if (tag == null) continue;
                if (tags.length() > 0) tags.append(" ");
                tags.append('#').append(tag.optString("name"));
            }
        }
        item.put("description", tags.toString());
        String rendered = entry.optString("rendered_body");
        String body = rendered.isEmpty() ? ""
                : extractTechBody(rendered);
        if (body.isEmpty()) {
            body = markdownToText(entry.optString("body"));
        }
        item.put("body", body);
        return item;
    }

    /**
     * Zenn article list JSON. When typeFilter is "tech"/"idea"
     * only that article_type is kept (daily trend mixes both).
     */
    static List<JSONObject> parseZennArticlesJson(String json,
            String typeFilter) throws Exception {
        List<JSONObject> items = new ArrayList<>();
        JSONArray array = new JSONObject(json)
                .optJSONArray("articles");
        if (array == null) return items;
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < array.length(); i++) {
            JSONObject entry = array.optJSONObject(i);
            if (entry == null) continue;
            if (typeFilter != null && !typeFilter.equals(
                    entry.optString("article_type"))) {
                continue;
            }
            String title = entry.optString("title").trim();
            String path = entry.optString("path").trim();
            if (title.isEmpty() || path.isEmpty()) continue;
            String url = path.startsWith("http")
                    ? path : "https://zenn.dev" + path;
            if (!seen.add(url)) continue;
            JSONObject user = entry.optJSONObject("user");
            String author = user == null
                    ? "" : user.optString("username");
            JSONObject item = externalItem("Zenn", title, url,
                    author.isEmpty() ? "Zenn" : "@" + author,
                    parseIsoDate(entry.optString("published_at")));
            item.put("commentCount",
                    entry.optInt("liked_count", 0));
            item.put("commentsDisabled", true);
            item.put("commentsExhausted", true);
            if (user != null) {
                item.put("rssImage",
                        user.optString("avatar_small_url"));
            }
            String emoji = entry.optString("emoji");
            item.put("description", emoji);
            items.add(item);
        }
        return items;
    }

    /**
     * Tech-article body (Qiita rendered_body / Zenn article
     * page) as plain text that keeps the structure the generic
     * paragraph extractor drops: headings become ■ lines, list
     * items ・ lines, code blocks keep their lines verbatim.
     * Zenn wraps the body in a .znc container; Qiita's
     * rendered_body is the fragment itself.
     */
    static String extractTechBody(String html) {
        if (html == null || html.isEmpty()) return "";
        String scope = html.replaceAll(
                "(?is)<(script|style|noscript|iframe|svg|form|"
                        + "button|select|textarea)[^>]*>.*?</\\1>",
                " ");
        Matcher znc = Pattern.compile(
                "<div\\b[^>]*class=\"[^\"]*\\bznc\\b[^\"]*\"[^>]*>",
                Pattern.CASE_INSENSITIVE).matcher(scope);
        if (znc.find()) {
            int end = blockEnd(scope, "div", znc.end());
            if (end > znc.end()) {
                scope = scope.substring(znc.end(), end);
            }
        }
        // Code blocks first: keep lines, drop highlight spans.
        StringBuilder buf = new StringBuilder();
        Matcher pre = Pattern.compile(
                "(?is)<pre\\b[^>]*>(.*?)</pre>").matcher(scope);
        while (pre.find()) {
            String code = unescape(pre.group(1)
                    .replaceAll("<[^>]+>", ""));
            pre.appendReplacement(buf, Matcher.quoteReplacement(
                    "\n\n" + code.trim() + "\n\n"));
        }
        pre.appendTail(buf);
        String text = buf.toString()
                .replaceAll("(?is)<h[1-6]\\b[^>]*>", "\n\n■ ")
                .replaceAll("(?i)</h[1-6]>", "\n")
                .replaceAll("(?is)<li\\b[^>]*>", "\n・")
                .replaceAll("(?i)</(p|div|blockquote|tr|table|"
                        + "ul|ol|figure|figcaption|details|summary)>",
                        "\n")
                .replaceAll("(?i)<br[^>]*>", "\n")
                .replaceAll("(?is)<img\\b[^>]*>", " ");
        text = stripTags(text);
        StringBuilder sb = new StringBuilder();
        for (String raw : text.split("\n")) {
            String line = raw.replaceAll("[ \t　]+$", "");
            if (line.trim().isEmpty()) {
                if (sb.length() > 0
                        && !sb.toString().endsWith("\n\n")) {
                    sb.append('\n');
                }
                continue;
            }
            if (sb.length() >= 30000) break;
            sb.append(line).append('\n');
        }
        return sb.toString().trim();
    }

    /** Markdown fallback when no rendered body is available. */
    static String markdownToText(String markdown) {
        if (markdown == null || markdown.isEmpty()) return "";
        String text = markdown
                .replaceAll("(?m)^#{1,6}\\s+", "■ ")
                .replaceAll("!\\[[^\\]]*\\]\\([^)]*\\)", " ")
                .replaceAll("\\[([^\\]]+)\\]\\([^)]*\\)", "$1")
                .replaceAll("(?m)^\\s*[-*+]\\s+", "・")
                .replaceAll("(?m)^>\\s?", "")
                .replaceAll("\\*\\*([^*]+)\\*\\*", "$1")
                .replaceAll("`([^`]+)`", "$1")
                .replaceAll("(?m)^```[^\\n]*$", "")
                .replaceAll("<[^>]+>", " ");
        return text.replaceAll("\n{3,}", "\n\n").trim();
    }

    /**
     * Togetter RSS 2.0 (注目のまとめ / 人気のまとめ): plain <item>
     * with CDATA description and RFC822 pubDate, no image or
     * counts in the feed. Bodies (the collected X posts) and the
     * og:image are prefetched in enrichExternal; there is no
     * comment section to prefetch, so the 24h ranking falls back
     * to newest-first (all counts 0).
     */
    static List<JSONObject> parseTogetterRss(String rss)
            throws Exception {
        List<JSONObject> items = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Matcher m = Pattern.compile(
                "<item>(.*?)</item>", Pattern.DOTALL).matcher(rss);
        while (m.find()) {
            String block = m.group(1);
            String title = unescape(tag(block, "title")).trim();
            String url = unescape(tag(block, "link")).trim();
            if (title.isEmpty() || url.isEmpty()
                    || !seen.add(url)) continue;
            JSONObject item = externalItem("Togetter", title, url,
                    "Togetter",
                    parseRfc822Date(tag(block, "pubDate")));
            item.put("description", stripTags(
                    unescape(tag(block, "description"))).trim());
            item.put("commentsDisabled", true);
            item.put("commentsExhausted", true);
            items.add(item);
        }
        return items;
    }

    private static long parseRfc822Date(String text) {
        if (text == null || text.trim().isEmpty()) return 0;
        try {
            return new SimpleDateFormat(
                    "EEE, dd MMM yyyy HH:mm:ss Z", Locale.US)
                    .parse(text.trim()).getTime();
        } catch (Exception ignored) {
            return 0;
        }
    }

    /**
     * Removes X media/status link text from a Togetter post:
     * pic.twitter.com/<code> (the photo itself is extracted as
     * an image), twitter.com/<user>/status/<id> links (incl.
     * the truncated "twitter.com/<user>/st..." display form),
     * and raw pbs.twimg.com media URLs. Other URLs stay.
     */
    static String cleanTogetterText(String text) {
        if (text == null) return "";
        String out = text
                .replaceAll("(?i)(?:https?://)?pic\\.(?:twitter|x)"
                        + "\\.com/[A-Za-z0-9]+", "")
                .replaceAll("(?i)(?:https?://)?(?:www\\.)?"
                        + "(?:twitter|x)\\.com/[A-Za-z0-9_]+"
                        + "/(?:status|statuses|st)(?:/\\d+)?"
                        + "(?:/photo/\\d+)?(?:\\.\\.\\.|…)?", "")
                .replaceAll("(?i)(?:https?://)?pbs\\.twimg\\.com"
                        + "/media/\\S+", "");
        return out.replaceAll("[ \\t]+\\n", "\n")
                .replaceAll("\\n[ \\t]+", "\n")
                .replaceAll("[ \\t]{2,}", " ")
                .replaceAll("\n{3,}", "\n\n").trim();
    }

    /**
     * Togetter matome body: the collected X posts in order, each
     * prefixed with its author handle. Generic extraction would
     * mix in related-matome links and promos around the posts.
     */
    static String extractTogetterBody(String html) {
        if (html == null || html.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        // Segment per post first (next list_box bounds it):
        // a bare .*? to the next <p class='tweet'> crossed
        // into the following post when this one had no text
        // paragraph (image-only / deleted), attaching Bob's
        // body to Alice and swallowing Bob's post.
        Matcher blocks = Pattern.compile(
                "list_box type_tweet[^>]*data-user='([^']*)'")
                .matcher(html);
        List<int[]> spans = new ArrayList<>();
        List<String> handles = new ArrayList<>();
        while (blocks.find()) {
            spans.add(new int[]{blocks.start(), blocks.end()});
            handles.add(blocks.group(1));
        }
        for (int i = 0; i < spans.size(); i++) {
            int end = i + 1 < spans.size()
                    ? spans.get(i + 1)[0] : html.length();
            String segment = html.substring(spans.get(i)[1],
                    Math.min(end, spans.get(i)[1] + 20000));
            Matcher m = Pattern.compile(
                    "<p class='tweet[^']*'>(.*?)</p>",
                    Pattern.DOTALL).matcher(segment);
            if (!m.find()) continue;
            String text = cleanTogetterText(stripTags(m.group(1)
                    .replaceAll("(?i)<br[^>]*>", "\n")));
            if (text.isEmpty()) continue;
            if (sb.length() >= 20000) break;
            if (sb.length() > 0) sb.append("\n\n");
            if (!handles.get(i).isEmpty()) {
                sb.append("@").append(handles.get(i)).append("\n");
            }
            sb.append(text);
        }
        return sb.toString();
    }

    /**
     * Togetter matome as structured X posts for the X-style
     * layout: display name, handle, post time, text, avatar and
     * attached photo, with the editor's markdown headings kept
     * as heading entries in order. Avatar/photo URLs are not in
     * the img tags (lazy placeholders); they live in the page's
     * usedImages array, indexed by each img's data-s attribute.
     * Entries are packed: "p<id>/<file>" is a profile image,
     * "m<file>" a media image, anything else a full URL.
     */
    static JSONArray parseTogetterPosts(String html) throws Exception {
        JSONArray posts = new JSONArray();
        if (html == null || html.isEmpty()) return posts;
        List<String> usedImages = new ArrayList<>();
        Matcher pack = Pattern.compile(
                "var usedImages = \\[(.*?)]", Pattern.DOTALL)
                .matcher(html);
        if (pack.find()) {
            Matcher entry = Pattern.compile("\"((?:[^\"\\\\]|\\\\.)*)\"")
                    .matcher(pack.group(1));
            while (entry.find()) {
                usedImages.add(decodeJsonString(entry.group(1)));
            }
        }
        // Tweet blocks and markdown headings in document order;
        // each segment runs to the next block start.
        Matcher blocks = Pattern.compile(
                "<div class='list_box type_tweet[^']*'"
                        + " data-index='\\d+' data-id='\\d+'"
                        + " data-user='([^']*)'"
                        + "|<div class=\"type_markdown\">(.*?)</div>",
                Pattern.DOTALL).matcher(html);
        List<int[]> spans = new ArrayList<>();
        List<String> handles = new ArrayList<>();
        List<String> headings = new ArrayList<>();
        while (blocks.find()) {
            spans.add(new int[] {blocks.start(), blocks.end()});
            handles.add(blocks.group(1));
            headings.add(blocks.group(2));
        }
        for (int i = 0; i < spans.size() && posts.length() < 160; i++) {
            if (headings.get(i) != null) {
                String heading = stripTags(headings.get(i)
                        .replaceAll("(?s)<button.*?</button>", ""))
                        .trim();
                if (!heading.isEmpty()) {
                    JSONObject entry = new JSONObject();
                    entry.put("heading", heading);
                    posts.put(entry);
                }
                continue;
            }
            int end = i + 1 < spans.size()
                    ? spans.get(i + 1)[0] : html.length();
            String segment = html.substring(spans.get(i)[0],
                    Math.min(end, spans.get(i)[0] + 20000));
            Matcher text = Pattern.compile(
                    "<p class='tweet[^']*'>(.*?)</p>", Pattern.DOTALL)
                    .matcher(segment);
            if (!text.find()) continue;
            // pic.twitter.com / status link text is dropped;
            // the photo is extracted as an image below. A post
            // that is only a pic link keeps an empty text and
            // still renders (image-only), so emptiness is only
            // rejected after image extraction.
            String body = cleanTogetterText(stripTags(text.group(1)
                    .replaceAll("(?i)<br[^>]*>", "\n")));
            JSONObject post = new JSONObject();
            post.put("handle", handles.get(i));
            Matcher name = Pattern.compile(
                    "<strong[^>]*>(.*?)</strong>", Pattern.DOTALL)
                    .matcher(segment);
            post.put("name", name.find()
                    ? stripTags(name.group(1)).trim()
                    : handles.get(i));
            Matcher time = Pattern.compile(
                    "class=\"link\"[^>]*>"
                            + "(\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2})</a>")
                    .matcher(segment);
            if (time.find()) {
                post.put("timeEpoch", parseTogetterTime(time.group(1)));
            }
            post.put("text", body);
            // First lazy img is the avatar; attached media
            // (keep up to 4, X-style grid) may sit in a
            // list_photo_box, another container on old matome,
            // or only as a pbs.twimg.com/media URL. Photo imgs
            // come as lzpk pack index (data-s=<n>), lazy
            // data-s/data-original/data-src=<url> (video
            // thumbnails), or plain src=<url>, with single or
            // double quotes and protocol-relative URLs on old
            // pages. A type_url link card in the segment
            // contributes its thumbnail when the post has no
            // attached photo; other list_box figures (amazon
            // ads etc.) between posts are not this post's.
            JSONArray imageUrls = new JSONArray();
            int photoAt = segment.indexOf("list_photo_box");
            int textAt = segment.indexOf("<p class='tweet");
            Matcher imgs = Pattern.compile("<img[^>]*>",
                    Pattern.CASE_INSENSITIVE).matcher(segment);
            while (imgs.find()) {
                String tag = imgs.group();
                String ref = imgAttr(tag, "data-s");
                if (ref.isEmpty()) ref = imgAttr(tag, "data-original");
                if (ref.isEmpty()) ref = imgAttr(tag, "data-src");
                if (ref.isEmpty()) ref = imgAttr(tag, "src");
                ref = unescape(ref);
                if (ref.startsWith("//")) ref = "https:" + ref;
                String url = ref.matches("\\d+")
                        ? resolveUsedImage(usedImages,
                                Integer.parseInt(ref))
                        : upgradeTogetterImageUrl(ref);
                if (url.isEmpty() || url.contains("p.gif")
                        || url.contains("noimage")
                        || url.contains("noicon")
                        || url.contains("placeholder")) {
                    continue;
                }
                String before = segment.substring(0, imgs.start());
                int boxAt = before.lastIndexOf("list_box type_");
                String boxType = boxAt >= 0
                        ? before.substring(boxAt + 14,
                                Math.min(before.length(),
                                        boxAt + 30))
                        : "";
                boolean mediaUrl = url.contains("pbs.twimg.com/media/")
                        || url.contains("ext_tw_video_thumb")
                        || url.contains("video_thumb");
                if (boxType.startsWith("url")) {
                    if (post.optString("cardImageUrl").isEmpty()) {
                        post.put("cardImageUrl", url);
                        Matcher card = Pattern.compile(
                                "class=[\"']title[\"'][^>]*>(.*?)</a>",
                                Pattern.DOTALL).matcher(segment);
                        if (card.find()) {
                            post.put("cardTitle", stripTags(
                                    card.group(1)).trim());
                        }
                    }
                } else if (!boxType.isEmpty()
                        && !boxType.startsWith("tweet")
                        && !mediaUrl) {
                    continue; // ad/other figure between posts
                } else if ((photoAt >= 0 && imgs.start() > photoAt)
                        || mediaUrl
                        || (textAt >= 0 && imgs.start() > textAt
                                && !post.optString("avatarUrl")
                                        .isEmpty())) {
                    addTogetterPhoto(imageUrls, url);
                } else if (post.optString("avatarUrl").isEmpty()
                        && (textAt < 0 || imgs.start() < textAt)) {
                    post.put("avatarUrl", url);
                } else if (textAt >= 0 && imgs.start() > textAt) {
                    addTogetterPhoto(imageUrls, url);
                }
            }
            // Photo link anchors (old matome wrap the photo in
            // a pbs.twimg.com/media href, or link it directly).
            Matcher links = Pattern.compile(
                    "href=[\"']((?:https?:)?//pbs\\.twimg\\.com"
                            + "/media/[^\"']+)[\"']",
                    Pattern.CASE_INSENSITIVE).matcher(segment);
            while (links.find()) {
                String url = unescape(links.group(1));
                if (url.startsWith("//")) url = "https:" + url;
                addTogetterPhoto(imageUrls,
                        upgradeTogetterImageUrl(url));
            }
            if (segment.contains("video_wrap")) {
                post.put("video", true);
            }
            if (body.isEmpty() && imageUrls.length() == 0
                    && post.optString("cardImageUrl").isEmpty()) {
                continue;
            }
            post.put("imageUrls", imageUrls);
            if (imageUrls.length() > 0) {
                post.put("imageUrl", imageUrls.optString(0));
            }
            posts.put(post);
        }
        return posts;
    }

    /** Attribute value from an img tag (either quote style). */
    private static String imgAttr(String tag, String name) {
        Matcher m = Pattern.compile(
                "(?i)(?:^|\\s)" + Pattern.quote(name)
                        + "\\s*=\\s*[\"']([^\"']*)[\"']")
                .matcher(tag);
        return m.find() ? m.group(1).trim() : "";
    }

    private static void addTogetterPhoto(JSONArray imageUrls,
            String url) {
        if (url == null || url.isEmpty()
                || imageUrls.length() >= 4) {
            return;
        }
        for (int k = 0; k < imageUrls.length(); k++) {
            if (url.equals(imageUrls.optString(k))) return;
        }
        imageUrls.put(url);
    }

    private static String resolveUsedImage(List<String> usedImages,
            int index) {
        if (index < 0 || index >= usedImages.size()) return "";
        String entry = usedImages.get(index);
        if (entry.contains("noicon") || entry.contains("noimage")
                || entry.contains("placeholder")) {
            return "";
        }
        if (entry.startsWith("p")) {
            return upgradeTogetterImageUrl(
                    "https://pbs.twimg.com/profile_images/"
                            + entry.substring(1));
        }
        if (entry.startsWith("m")) {
            return upgradeTogetterImageUrl(
                    "https://pbs.twimg.com/media/"
                            + entry.substring(1));
        }
        if (entry.startsWith("//")) {
            return upgradeTogetterImageUrl("https:" + entry);
        }
        if (entry.startsWith("/media/")
                || entry.startsWith("/profile_images/")) {
            return upgradeTogetterImageUrl(
                    "https://pbs.twimg.com" + entry);
        }
        return entry.startsWith("http")
                ? upgradeTogetterImageUrl(entry) : "";
    }

    /**
     * Togetter's usedImages pack points at tiny variants:
     * media ":thumb" is 150x150 (blurry stretched full-width)
     * and avatars "_normal" are 48x48. X serves larger sizes
     * from the same URL by swapping the suffix: media
     * ":medium" (~900-1200px) and avatar "_bigger" (73px).
     */
    static String upgradeTogetterImageUrl(String url) {
        if (url == null) return "";
        if (url.contains("pbs.twimg.com/media/")) {
            return url.replaceFirst(
                    "\\.(jpg|jpeg|png|gif):(thumb|small)$",
                    ".$1:medium")
                    .replaceFirst("((?:[?&]|&amp;)name=)"
                            + "(thumb|small)\\b", "$1medium");
        }
        if (url.contains("pbs.twimg.com/profile_images/")) {
            return url.replaceFirst(
                    "_normal\\.(jpg|jpeg|png|gif)$",
                    "_bigger.$1");
        }
        return url;
    }

    private static long parseTogetterTime(String text) {
        try {
            SimpleDateFormat format = new SimpleDateFormat(
                    "yyyy-MM-dd HH:mm:ss", Locale.JAPAN);
            format.setTimeZone(java.util.TimeZone.getTimeZone(
                    "Asia/Tokyo"));
            return format.parse(text).getTime();
        } catch (Exception ignored) {
            return 0;
        }
    }

    /**
     * はてな匿名ダイアリー top page: 人気エントリ + 注目エントリ
     * blocks (~10 each, deduped). The all-time bookmark ranking
     * (b.hatena site sort=count) is stale for a 24h list, and the
     * site RSS is just newest posts, so the top page is the
     * popular source. Publish time comes from the entry URL
     * timestamp; the trackback count seeds commentCount until
     * enrichExternal replaces it with the bookmark count.
     */
    static List<JSONObject> parseAnondPopular(String html)
            throws Exception {
        return parseAnondPopular(html, null);
    }

    static List<JSONObject> parseAnondPopular(String html,
            String onlyBlock) throws Exception {
        List<JSONObject> items = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (String blockId : new String[] {
                "popularentriesblock", "hotentriesblock"}) {
            if (onlyBlock != null && !onlyBlock.equals(blockId)) {
                continue;
            }
            int start = html.indexOf(blockId);
            if (start < 0) continue;
            int end = html.indexOf("</ul>", start);
            String block = end > start
                    ? html.substring(start, end) : html.substring(start);
            // Title anchors only: folding the optional
            // trackback link into this pattern let .*? cross
            // intervening entries to a later same-ID link,
            // consuming (dropping) everything between.
            Matcher m = Pattern.compile(
                    "<a href=\"/(\\d{14})\">([^<]+)</a>",
                    Pattern.DOTALL).matcher(block);
            while (m.find()) {
                String id = m.group(1);
                String url = "https://anond.hatelabo.jp/" + id;
                String title = unescape(m.group(2)).trim()
                        .replaceAll("\\.\\.$", "");
                if (title.isEmpty() || !seen.add(url)) continue;
                JSONObject item = externalItem("匿名はてな", title,
                        url, "はてな匿名ダイアリー",
                        parseAnondDate(id));
                // Trackback count from this entry's own tail:
                // up to the next entry anchor, capped short.
                Matcher nextEntry = Pattern.compile(
                        "<a href=\"/\\d{14}\">")
                        .matcher(block);
                int tailEnd = nextEntry.find(m.end())
                        ? nextEntry.start() : block.length();
                tailEnd = Math.min(tailEnd, m.end() + 600);
                Matcher tb = Pattern.compile(
                        "href=\"/" + id + "#tb\"[^>]*>"
                                + ".*?(\\d+)\\s*</a>",
                        Pattern.DOTALL).matcher(
                                block.substring(m.end(), tailEnd));
                if (tb.find()) {
                    item.put("commentCount",
                            Integer.parseInt(tb.group(1)));
                }
                items.add(item);
            }
        }
        return items;
    }

    private static long parseAnondDate(String id) {
        try {
            SimpleDateFormat format = new SimpleDateFormat(
                    "yyyyMMddHHmmss", Locale.JAPAN);
            format.setTimeZone(java.util.TimeZone.getTimeZone(
                    "Asia/Tokyo"));
            return format.parse(id).getTime();
        } catch (Exception ignored) {
            return 0;
        }
    }

    /** Entry body: paragraphs inside <div class="section">. */
    static String extractAnondBody(String html) {
        if (html == null || html.isEmpty()) return "";
        Matcher section = Pattern.compile(
                "<div class=\"section\">(.*?)"
                        + "<div class=\"sectionfooter\">",
                Pattern.DOTALL).matcher(html);
        if (!section.find()) return "";
        StringBuilder sb = new StringBuilder();
        Matcher m = Pattern.compile("<p[^>]*>(.*?)</p>",
                Pattern.DOTALL).matcher(section.group(1));
        while (m.find()) {
            String text = stripTags(m.group(1)
                    .replaceAll("(?i)<br[^>]*>", "\n"))
                    .replaceAll("\n{3,}", "\n\n").trim();
            if (text.isEmpty()) continue;
            if (sb.length() >= 20000) break;
            if (sb.length() > 0) sb.append("\n\n");
            sb.append(text);
        }
        return sb.toString();
    }

    /**
     * A cached 5chまとめ body that is only the feed teaser
     * (続きを読む link, CDATA markers) or too short to be a
     * thread: refetch the article page on the next refresh.
     */
    static boolean matomeBodyStale(String body) {
        if (body == null) return true;
        return body.contains("続きを読む")
                || cleanBody(body).length() < 80;
    }

    /**
     * 5chまとめ thread body from the article page. The feeds
     * carry only a teaser, so the thread (res lines, mostly
     * short and <br>-separated, which the generic extractor's
     * 30-char paragraph floor would drop) is read from the
     * livedoor-blog body containers: article_body +
     * article_bodymore (jin115), article-body (hamusoku, the
     * -inner/-more copies nested inside), main + mainmore
     * (itainews). Outermost containers only, so nested copies
     * are not duplicated; sibling head/more parts both count.
     */
    static String extractMatomeBody(String html) {
        if (html == null || html.isEmpty()) return "";
        String cleaned = html.replaceAll(
                "(?is)<(script|style|noscript|iframe|svg|form|"
                        + "button|select|textarea)[^>]*>.*?</\\1>", " ")
                .replaceAll("(?s)<!--.*?-->", " ");
        StringBuilder regions = new StringBuilder();
        Matcher open = Pattern.compile(
                "<div\\b[^>]*class=\"[^\"]*\\b(article_body|"
                        + "article_bodymore|article-body|mainmore|"
                        + "main entry-content)\\b[^\"]*\"[^>]*>",
                Pattern.CASE_INSENSITIVE).matcher(cleaned);
        int coveredUntil = -1;
        while (open.find()) {
            if (open.start() < coveredUntil) continue;
            int end = blockEnd(cleaned, "div", open.end());
            if (end < 0) continue;
            coveredUntil = end;
            regions.append(cleaned, open.end(), end).append('\n');
        }
        if (regions.length() == 0) return "";
        String scope = removeBlocks(regions.toString(), null,
                NOISE_CLASS);
        // Self-link related-article anchors and Amazon affiliate
        // tables are chrome, not thread text.
        scope = scope.replaceAll(
                "(?is)<a\\b[^>]*href=\"https?://(?:jin115\\.com|"
                        + "hamusoku\\.com|itainews\\.com)/archives/"
                        + "[^\"]*\"[^>]*>.*?</a>", " ");
        Matcher tables = Pattern.compile(
                "(?is)<table\\b[^>]*>.*?</table>").matcher(scope);
        StringBuilder noAffiliate = new StringBuilder();
        while (tables.find()) {
            tables.appendReplacement(noAffiliate,
                    Matcher.quoteReplacement(
                            tables.group().contains("amazon.co.jp")
                                    ? " " : tables.group()));
        }
        tables.appendTail(noAffiliate);
        String quoted = noAffiliate.toString()
                .replaceAll("(?is)<blockquote\\b[^>]*class=\"[^\"]*"
                        + "twitter-tweet[^\"]*\"[^>]*>", "\nXより<br>")
                .replaceAll("(?i)</blockquote>", "\n");
        String text = stripTags(quoted
                .replaceAll("(?i)</(p|div|li|h[1-6]|"
                        + "tr|table)>", "\n"));
        StringBuilder sb = new StringBuilder();
        for (String raw : text.split("\n")) {
            String line = raw.trim()
                    .replaceAll("[ \\t\\u3000]{2,}", " ");
            if (line.isEmpty() || isBoilerplateLine(line)) continue;
            if (MATOME_TAIL.matcher(line).find()) break;
            if (line.equals("■関連記事")
                    || line.equals("関連記事")) {
                continue;
            }
            if (sb.length() >= 20000) break;
            if (sb.length() > 0) sb.append('\n');
            sb.append(line);
        }
        return cleanBody(cleanMatomeText(sb.toString()));
    }

    /**
     * 5chまとめ readability: decode leftover HTML entities, drop
     * t.co / pic.twitter.com / status URLs, render embedded X
     * posts as a quote block (│ prefix), and put a blank line
     * before each response header so res blocks separate.
     * Idempotent; also applied to cached bodies on load.
     */
    static String cleanMatomeText(String body) {
        if (body == null || body.isEmpty()) return "";
        String text = unescape(body)
                .replaceAll("https?://t\\.co/\\S+", "")
                .replaceAll("(?i)pic\\.twitter\\.com/\\S+", "")
                .replaceAll("https?://(?:twitter|x)\\.com/\\S+/status/\\S+", "")
                .replaceAll("&[a-zA-Z][a-zA-Z0-9]+;", "");
        StringBuilder sb = new StringBuilder();
        boolean inQuote = false;
        for (String raw : text.split("\n")) {
            String line = raw.trim()
                    .replaceAll("[ \\t\\u3000]{2,}", " ");
            if (line.isEmpty()) continue;
            if (line.equals("Xより")) {
                inQuote = true;
                continue;
            }
            boolean resHeader = line.matches(
                    "^\\d+[:：].*|\\d+\\s+名前[:：].*");
            if (resHeader) inQuote = false;
            if (sb.length() > 0) {
                sb.append(resHeader ? "\n\n" : "\n");
            }
            if (inQuote && !line.startsWith("│")) sb.append("│ ");
            sb.append(line);
        }
        return sb.toString().trim();
    }

    /** Lines where the thread ends and blog chrome begins. */
    private static final Pattern MATOME_TAIL = Pattern.compile(
            "カテゴリの最新記事|今週の人気記事|人気記事一覧"
                    + "|^タグ\\s*[：:]|この記事へのコメント"
                    + "|コメント一覧|トラックバック"
                    + "|Amazon\\.co\\.jp で詳細を見る"
                    + "|^元スレ[：:]");

    private static long parseIsoDate(String text) {
        if (text == null || text.trim().isEmpty()) return 0;
        String value = text.trim();
        String[] patterns = {
            "yyyy-MM-dd'T'HH:mm:ssXXX",
            "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
            "yyyy-MM-dd'T'HH:mm:ss",
        };
        for (String pattern : patterns) {
            try {
                return new SimpleDateFormat(pattern, Locale.JAPAN)
                        .parse(value).getTime();
            } catch (Exception ignored) {
            }
        }
        return 0;
    }

    /**
     * Fills body (and, at the full tier, the incidental
     * pieces) for one external item. Light-tier items
     * (feed index {@link #EXTERNAL_FULL_ENRICH}+) fetch the
     * body only: no hero image, no Togetter pages 2-4 or
     * post avatars/photos, no hatena bookmark comments.
     * Everything skipped is backfilled if the item reaches
     * the top 10 on a later refresh (or the user taps the
     * more-comments button): the image via the empty
     * "image" check below, hatena comments via the empty
     * comments check, Togetter pages via the
     * togetterPages/togetterPageTotal markers. While an
     * item stays light nothing is re-fetched for the
     * skipped pieces, because the tier gate itself skips
     * them every refresh.
     */
    private static void enrichExternal(Context context, String category,
            JSONObject item, boolean full) throws Exception {
        // 天気 items are complete at fetch time (hourly panel +
        // composited radar image); nothing to enrich.
        String source = sourceOfKey(category);
        if ("天気".equals(source)) return;
        // AI digest rows are complete at fetch time
        // (summary + source links); nothing to enrich.
        if ("AI".equals(source)) return;
        if ("Qiita".equals(source)) {
            enrichQiita(item);
        } else if ("Gigazine".equals(source)
                || "Zenn".equals(source)
                || "Togetter".equals(source)
                || "5chまとめ".equals(source)
                || "デイリーポータルZ".equals(source)
                || "NHK特集".equals(source)
                || "匿名はてな".equals(source)) {
            boolean togetterPostsMissing = "Togetter".equals(source)
                    && (item.optJSONArray("posts") == null
                            || item.optJSONArray("posts").length() == 0);
            // Light-tier Togetter item promoted into the top
            // 10: its extra matome pages were never fetched.
            boolean togetterIncomplete = full
                    && "Togetter".equals(source)
                    && !togetterPostsMissing
                    && togetterPagesIncomplete(
                            item.optInt("togetterPages", 0),
                            item.optInt("togetterPageTotal", 0));
            if (full && "Togetter".equals(source)
                    && !togetterPostsMissing
                    && !item.optString("body").isEmpty()) {
                // Cached posts: self-heal image downloads that
                // failed (or were pruned) on an earlier refresh
                // instead of showing no photo forever.
                downloadPostImages(context,
                        item.optJSONArray("posts"));
            }
            if (item.optString("body").isEmpty()
                    || togetterPostsMissing
                    || togetterIncomplete) {
                String previousBody = item.optString("body");
                try {
                    String html = fetchText(item.optString("url"));
                    String body = "Togetter".equals(source)
                            ? extractTogetterBody(html)
                            : "匿名はてな".equals(source)
                                    ? extractAnondBody(html)
                                    : "5chまとめ".equals(source)
                                            ? extractMatomeBody(html)
                                            : "Zenn".equals(source)
                                                    ? extractTechBody(html)
                                                    : "";
                    if (body.isEmpty()) body = extractBody(html);
                    if (body.isEmpty()) {
                        body = item.optString("description");
                    }
                    // Promotion refetch must not clobber a
                    // cached body with an empty extraction.
                    if (body.isEmpty()) body = previousBody;
                    item.put("body", body);
                    if ("Togetter".equals(source)) {
                        JSONArray posts = parseTogetterPosts(html);
                        // Matome paginate (~20 posts/page); page 1
                        // alone dropped later posts and their
                        // photos. Full tier follows up to 4
                        // pages total; light tier stops at
                        // page 1 and records the debt.
                        int pages = togetterPageCount(html);
                        int lastPage = full
                                ? Math.min(pages, 4) : 1;
                        int fetchedPages = 1;
                        for (int page = 2; page <= lastPage
                                && posts.length() < 160; page++) {
                            try {
                                String sep = item.optString("url")
                                        .contains("?") ? "&" : "?";
                                String more = fetchText(
                                        item.optString("url")
                                                + sep + "page=" + page);
                                JSONArray extra =
                                        parseTogetterPosts(more);
                                for (int i = 0; i < extra.length()
                                        && posts.length() < 160; i++) {
                                    posts.put(extra.optJSONObject(i));
                                }
                                String extraBody =
                                        extractTogetterBody(more);
                                if (!extraBody.isEmpty()
                                        && body.length() < 40000) {
                                    body = body + "\n\n" + extraBody;
                                    item.put("body", body);
                                }
                                fetchedPages = page;
                            } catch (Exception ignored) {
                                break;
                            }
                        }
                        if (posts.length() >= 160) {
                            // Post cap reached: remaining
                            // pages are intentionally skipped,
                            // not owed (else every full
                            // refresh would refetch them).
                            fetchedPages = lastPage;
                        }
                        item.put("togetterPages", fetchedPages);
                        item.put("togetterPageTotal", pages);
                        if (full) {
                            downloadPostImages(context, posts);
                        }
                        JSONArray previousPosts =
                                item.optJSONArray("posts");
                        if (posts.length() > 0
                                || previousPosts == null
                                || previousPosts.length() == 0) {
                            item.put("posts", posts);
                        }
                    }
                    String ogImage = meta(html, "og:image");
                    if (!ogImage.isEmpty()
                            && ("Zenn".equals(source)
                                    || item.optString("rssImage")
                                            .isEmpty())) {
                        // Zenn's og:image is a generated title
                        // card, better than the author avatar
                        // seeded from the list JSON.
                        item.put("rssImage", ogImage);
                    }
                } catch (Exception e) {
                    // Keep a cached body (promotion refetch
                    // failure retries next refresh via the
                    // page markers); only a body-less item
                    // falls back to the feed description.
                    if (previousBody.isEmpty()) {
                        item.put("body",
                                item.optString("description"));
                    }
                    if (item.optString("body").isEmpty()) throw e;
                }
            }
            if (full && "匿名はてな".equals(source)) {
                // Bookmark comments for a day-old entry barely
                // move; refetching all 30 on every refresh was
                // up to ~240 requests/day. Fresh entries and
                // missing comments still fetch every time.
                JSONArray have = item.optJSONArray("comments");
                long pub = item.optLong("pubEpoch", 0);
                boolean fresh = pub == 0
                        || System.currentTimeMillis() - pub
                                < 24L * 60 * 60 * 1000;
                if (have == null || have.length() == 0
                        || fresh) {
                    fetchHatenaComments(item);
                }
            }
        }
        // Only the image may still be missing after the body
        // prefetch above. Light tier skips it (rssImage is
        // kept, so promotion downloads it then).
        String image = item.optString("rssImage");
        if (full && !image.isEmpty()
                && item.optString("image").isEmpty()) {
            try {
                downloadImage(context, item, image);
            } catch (Exception ignored) {
            }
        }
    }

    /**
     * Qiita 人気 items arrive body-less from the Atom feed:
     * fill body/likes/tags/avatar from the official API item
     * endpoint (id is the last URL segment). 新着 items and
     * cached bodies already carry everything, so no request is
     * made for them (unauthenticated API cap is 60/hour/IP).
     */
    private static void enrichQiita(JSONObject item)
            throws Exception {
        if (!item.optString("body").isEmpty()) return;
        String url = item.optString("url");
        String id = url.substring(url.lastIndexOf('/') + 1);
        try {
            JSONObject entry = new JSONObject(fetchText(
                    "https://qiita.com/api/v2/items/" + id));
            JSONObject full = qiitaItem(entry);
            if (full == null) throw new java.io.IOException("qiita");
            item.put("body", full.optString("body"));
            item.put("commentCount",
                    full.optInt("commentCount", 0));
            if (item.optString("rssImage").isEmpty()) {
                item.put("rssImage", full.optString("rssImage"));
            }
            if (!full.optString("description").isEmpty()) {
                item.put("description",
                        full.optString("description"));
            }
            if (item.optLong("pubEpoch", 0) == 0) {
                item.put("pubEpoch", full.optLong("pubEpoch", 0));
            }
        } catch (Exception e) {
            item.put("body", item.optString("description"));
            if (item.optString("body").isEmpty()) throw e;
        }
    }

    private static void downloadImage(Context context, JSONObject item,
            String image) throws Exception {
        item.put("image", downloadImageFile(context, image));
    }

    /**
     * True when the cached file actually decodes (bounds
     * only, no pixel allocation). A torn/corrupt file that
     * merely exists must be re-fetched, not pinned forever
     * as a permanently broken image.
     */
    static boolean cachedImageDecodable(File file) {
        try {
            if (file == null || !file.exists()
                    || file.length() == 0) {
                return false;
            }
            // Downloads land via tmp+rename and are only
            // accepted at >=1KB, so a file that size is a
            // complete image; bounds-decoding every cached
            // image on every refresh (30+ opens) bought
            // nothing. Tiny files still get verified.
            if (file.length() >= 1024) return true;
            BitmapFactory.Options options =
                    new BitmapFactory.Options();
            options.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(file.getPath(), options);
            return options.outWidth > 0
                    && options.outHeight > 0;
        } catch (Throwable e) {
            return false;
        }
    }

    /** True when an article's referenced image file is usable. */
    private static boolean articleImageUsable(Context context,
            JSONObject item) {
        String name = item.optString("image");
        return !name.isEmpty() && cachedImageDecodable(
                imageFile(context, name));
    }

    /** Downloads one image into the shared cache; returns its name. */
    // Detail / X-photo display decodes at most 1080px wide
    // (MainActivity loadImage maxEdge), so no cached image
    // ever needs to be wider. Height is capped far higher:
    // a tall screenshot still shows full-width, but an
    // unbounded height is a decode-memory hazard.
    static final int MAX_IMAGE_WIDTH = 1080;
    static final int MAX_IMAGE_HEIGHT = 4096;

    /**
     * Display-capped variant of an image URL where the CDN
     * supports it, matching the detail view's max display
     * width so nothing visible is lost. Yahoo's
     * newsatcl-pctr serves 1920px originals (~192KB) but
     * honors w=1080 (~88KB, verified live 2026-12-20).
     * The other rewrites only ever cap an explicit
     * oversize variant down (never add a size to a URL
     * that did not ask for one, which could upscale a
     * small avatar), and signed URLs are left alone:
     * Qiita's imgix profile URLs carry an s= signature
     * over the query, and Zenn's Cloudinary fetch URLs an
     * s--..-- signature over the transformation, so
     * editing either would just buy a failed request
     * before the original-URL fallback in
     * downloadImageFile. NHK / Gigazine / デイリーポータルZ
     * serve fixed files with no sizing parameter; those
     * are capped on save by transcodeImage instead.
     */
    static String sizedImageUrl(String image) {
        if (image == null) return null;
        String host = imageHost(image);
        if (host.isEmpty()) return image;
        if (host.equals("newsatcl-pctr.c.yimg.jp")) {
            if (image.matches(".*[?&]w=\\d+.*")) {
                return image.replaceFirst("([?&]w=)\\d+",
                        "$11080");
            }
            return image + (image.contains("?") ? "&" : "?")
                    + "w=1080";
        }
        if (host.equals("pbs.twimg.com")) {
            // X media renditions: large = 2048px, orig =
            // as uploaded; medium fits 1200px, still above
            // the 1080 display cap. (upgradeTogetterImageUrl
            // already raises thumb/small to medium; this
            // caps the other direction for og:image etc.)
            String sized = image
                    .replaceFirst("([?&]name=)"
                            + "(large|orig|4096x4096)\\b",
                            "$1medium")
                    .replaceFirst("\\.(jpg|jpeg|png|gif)"
                            + ":(large|orig)(?=$|[?#])",
                            ".$1:medium");
            // Avatars render at 40dp (144px decode cap);
            // _200x200 covers it, _400x400 is ~4x the bytes.
            return sized.replaceFirst(
                    "_400x400\\.(jpg|jpeg|png|gif)(?=$|[?#])",
                    "_200x200.$1");
        }
        if (host.endsWith(".imgix.net")
                || host.equals("images.microcms-assets.io")) {
            // Signed (s=) URLs cannot be edited. Unsigned:
            // cap an explicit w= only, never add one.
            if (image.matches(".*[?&]s=[^&]+.*")) return image;
            return capQueryWidth(image);
        }
        if (host.matches("i\\d+\\.wp\\.com")) {
            // WordPress Photon (5chまとめ og:image):
            // w=/h= or resize=w,h, scaled proportionally.
            String sized = capQueryWidth(image);
            Matcher resize = Pattern.compile(
                    "([?&]resize=)(\\d+)(,|%2[cC])(\\d+)")
                    .matcher(sized);
            if (resize.find()) {
                int w = Integer.parseInt(resize.group(2));
                int h = Integer.parseInt(resize.group(4));
                if (w > MAX_IMAGE_WIDTH) {
                    int cappedH = Math.max(1, (int) Math.round(
                            h * (double) MAX_IMAGE_WIDTH / w));
                    sized = resize.replaceFirst(
                            "$1" + MAX_IMAGE_WIDTH + "$3"
                                    + cappedH);
                }
            }
            return sized;
        }
        if (host.equals("cdn.image.st-hatena.com")) {
            // はてな scale proxy: ;width=N;height=M; in the
            // path, scaled proportionally or it distorts.
            Matcher width = Pattern.compile(
                    "(;width=)(\\d+)").matcher(image);
            Matcher height = Pattern.compile(
                    "(;height=)(\\d+)").matcher(image);
            if (width.find()) {
                int w = Integer.parseInt(width.group(2));
                if (w > MAX_IMAGE_WIDTH) {
                    String sized = width.replaceFirst(
                            "$1" + MAX_IMAGE_WIDTH);
                    if (height.find()) {
                        int h = Integer.parseInt(
                                height.group(2));
                        int cappedH = Math.max(1,
                                (int) Math.round(h
                                        * (double) MAX_IMAGE_WIDTH
                                        / w));
                        sized = Pattern.compile(
                                "(;height=)\\d+").matcher(sized)
                                .replaceFirst("$1" + cappedH);
                    }
                    return sized;
                }
            }
            return image;
        }
        if (host.endsWith(".googleusercontent.com")
                || host.endsWith(".ggpht.com")) {
            // =s0 is the original; =sN / =wN-hM explicit
            // sizes cap proportionally. No suffix = the
            // size the page already chose; leave it.
            String sized = image.replaceFirst(
                    "=s0(?=$|[-?#])", "=w1080");
            Matcher wh = Pattern.compile(
                    "=w(\\d+)-h(\\d+)").matcher(sized);
            if (wh.find()) {
                int w = Integer.parseInt(wh.group(1));
                int h = Integer.parseInt(wh.group(2));
                if (w > MAX_IMAGE_WIDTH) {
                    int cappedH = Math.max(1, (int) Math.round(
                            h * (double) MAX_IMAGE_WIDTH / w));
                    return wh.replaceFirst("=w" + MAX_IMAGE_WIDTH
                            + "-h" + cappedH);
                }
                return sized;
            }
            Matcher s = Pattern.compile("=s(\\d+)")
                    .matcher(sized);
            if (s.find()
                    && Integer.parseInt(s.group(1))
                            > MAX_IMAGE_WIDTH) {
                return s.replaceFirst("=s" + MAX_IMAGE_WIDTH);
            }
            return sized;
        }
        return image;
    }

    /** Lowercase host of an http(s) URL, or "" if none. */
    private static String imageHost(String image) {
        Matcher m = Pattern.compile(
                "^https?://([^/?#:]+)", Pattern.CASE_INSENSITIVE)
                .matcher(image);
        return m.find() ? m.group(1).toLowerCase(Locale.ROOT)
                : "";
    }

    /** Cap an explicit ?w=N / &w=N above the display width. */
    private static String capQueryWidth(String image) {
        Matcher w = Pattern.compile("([?&]w=)(\\d+)")
                .matcher(image);
        if (!w.find()
                || Integer.parseInt(w.group(2))
                        <= MAX_IMAGE_WIDTH) {
            return image;
        }
        String sized = w.replaceFirst("$1" + MAX_IMAGE_WIDTH);
        // A paired h= must scale with it or the CDN
        // stretches the image into the old box.
        Matcher h = Pattern.compile("([?&]h=)(\\d+)")
                .matcher(sized);
        if (h.find()) {
            int oldW = Integer.parseInt(w.group(2));
            int oldH = Integer.parseInt(h.group(2));
            int cappedH = Math.max(1, (int) Math.round(
                    oldH * (double) MAX_IMAGE_WIDTH / oldW));
            sized = h.replaceFirst("$1" + cappedH);
        }
        return sized;
    }

    private static String downloadImageFile(Context context,
            String image) throws Exception {
        checkParallelTaskLive();
        String sized = sizedImageUrl(image);
        String name = sha1(sized) + ".img";
        if (!sized.equals(image)) {
            // Pre-sizing cache entry under the original
            // URL's name: keep using it instead of
            // re-downloading every Yahoo image once.
            String legacyName = sha1(image) + ".img";
            File legacy = imageFile(context, legacyName);
            if (legacy.exists() && legacy.length() >= 1024) {
                return legacyName;
            }
        }
        File file = imageFile(context, name);
        if (file.exists() && file.length() > 0
                && (file.length() >= 1024
                        || cachedImageDecodable(file))) {
            // Downloads are validated decodable before the
            // atomic rename, so an existing file needs no
            // bounds decode on every hit (Togetter repair
            // walks every avatar/photo each refresh); only
            // suspiciously tiny files are re-checked.
            // Mark recent use so the 256MB cap prunes truly
            // cold images first, at most once a day.
            long nowMs = System.currentTimeMillis();
            if (nowMs - saneTimestamp(file.lastModified(),
                    nowMs) > 24L * 60 * 60 * 1000) {
                file.setLastModified(nowMs);
            }
            return name;
        }
        // Missing or corrupt: (re)download. The corrupt file
        // is replaced atomically below, never deleted first,
        // so a failed refetch keeps the old bytes.
        file.getParentFile().mkdirs();
        byte[] bytes;
        try {
            bytes = fetchBytes(sized, 4 * 1024 * 1024);
            if (!looksLikeImage(bytes)
                    || !imageBytesDecodable(bytes)) {
                throw new java.io.IOException("not an image");
            }
        } catch (Exception e) {
            if (sized.equals(image)) throw e;
            // Sized variant refused: fall back to original.
            bytes = fetchBytes(image, 4 * 1024 * 1024);
        }
        if (!looksLikeImage(bytes)
                || !imageBytesDecodable(bytes)) {
            // Error pages / hotlink placeholders must not be
            // cached as a photo that never decodes.
            throw new java.io.IOException(
                    "not an image: " + image);
        }
        bytes = transcodeImage(bytes);
        // A budget-expired straggler must not recreate a file
        // pruneImages may already have removed.
        checkParallelTaskLive();
        File tmp = new File(file.getParentFile(),
                name + "." + uniqueTmpSuffix() + ".tmp");
        try {
            try (FileOutputStream os = new FileOutputStream(tmp)) {
                os.write(bytes);
            }
            checkParallelTaskLive();
            if (!tmp.renameTo(file)) {
                // renameTo cannot always replace an existing
                // (corrupt) destination; drop it and retry.
                if (file.exists() && !cachedImageDecodable(file)) {
                    file.delete();
                }
                if (!tmp.renameTo(file)) {
                    throw new java.io.IOException(
                            "image cache write failed: " + image);
                }
            }
        } finally {
            if (tmp.exists()) tmp.delete();
        }
        return name;
    }

    /** Size an image is capped to on save (aspect kept). */
    static int[] imageTargetSize(int width, int height) {
        if (width <= 0 || height <= 0) {
            return new int[]{width, height};
        }
        double scale = Math.min(1.0, Math.min(
                (double) MAX_IMAGE_WIDTH / width,
                (double) MAX_IMAGE_HEIGHT / height));
        if (scale >= 1.0) return new int[]{width, height};
        return new int[]{
                Math.max(1, (int) Math.round(width * scale)),
                Math.max(1, (int) Math.round(height * scale))};
    }

    /**
     * Whether saving should shrink / recompress: oversize
     * dimensions, or a very heavy file at display size
     * (PNG screenshots, quality-100 JPEGs). GIF is never
     * touched (animation would freeze on frame one);
     * same-size WebP is already efficient. Small files
     * skip the decode+encode CPU entirely.
     */
    static boolean shouldTranscodeImage(int width, int height,
            int byteCount, String mimeType) {
        if (width <= 0 || height <= 0 || byteCount < 48 * 1024) {
            return false;
        }
        if ("image/gif".equals(mimeType)) return false;
        int[] target = imageTargetSize(width, height);
        if (target[0] != width || target[1] != height) {
            return true;
        }
        return byteCount >= 512 * 1024
                && ("image/png".equals(mimeType)
                        || "image/jpeg".equals(mimeType));
    }

    /**
     * Power-of-two sample for the transcode decode: decoded
     * pixels stay near the target (never a full 4K bitmap
     * just to shrink it) and under ~4.5M px transient.
     */
    static int transcodeSampleSize(int width, int height,
            int targetWidth, int targetHeight) {
        int sample = 1;
        while (width / (sample * 2) >= targetWidth
                && height / (sample * 2) >= targetHeight) {
            sample *= 2;
        }
        while ((long) (width / sample) * (height / sample)
                > 4_500_000L) {
            sample *= 2;
        }
        return sample;
    }

    /** True for APNG / animated WebP (chunk scan). */
    private static boolean animatedImage(byte[] bytes,
            String mimeType) {
        String chunk = "image/png".equals(mimeType) ? "acTL"
                : "image/webp".equals(mimeType) ? "ANIM" : null;
        if (chunk == null) return false;
        // Chunks sit near the head (before IDAT / image
        // data); scanning the first 64KB is plenty and a
        // false hit in compressed data only skips the
        // transcode, keeping the original.
        int limit = Math.min(bytes.length - 4, 64 * 1024);
        for (int i = 0; i < limit; i++) {
            if (bytes[i] == chunk.charAt(0)
                    && bytes[i + 1] == chunk.charAt(1)
                    && bytes[i + 2] == chunk.charAt(2)
                    && bytes[i + 3] == chunk.charAt(3)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Cap a downloaded image to the display size before it
     * enters the cache, so hosts with no sizing parameter
     * (NHK / Gigazine og:image originals, Togetter medium
     * photos) do not pin 1920px+ files that every decode
     * then samples down. Same cache name as before, so
     * existing entries stay valid and pruneImages' 256MB
     * accounting just sees smaller files; old oversize
     * entries age out through the normal prune instead of
     * a mass re-download. The transcoded bytes are kept
     * only when actually smaller; any failure keeps the
     * original. EXIF orientation is dropped, which
     * matches the display path (BitmapFactory decode with
     * no EXIF handling), so what shows does not change.
     */
    static byte[] transcodeImage(byte[] bytes) {
        Bitmap decoded = null;
        Bitmap scaled = null;
        try {
            BitmapFactory.Options bounds =
                    new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(
                    bytes, 0, bytes.length, bounds);
            int width = bounds.outWidth;
            int height = bounds.outHeight;
            String mime = bounds.outMimeType;
            if (!shouldTranscodeImage(
                    width, height, bytes.length, mime)
                    || animatedImage(bytes, mime)) {
                return bytes;
            }
            int[] target = imageTargetSize(width, height);
            BitmapFactory.Options options =
                    new BitmapFactory.Options();
            options.inSampleSize = transcodeSampleSize(
                    width, height, target[0], target[1]);
            options.inPreferredConfig = Bitmap.Config.ARGB_8888;
            decoded = BitmapFactory.decodeByteArray(
                    bytes, 0, bytes.length, options);
            if (decoded == null) return bytes;
            scaled = decoded;
            if (decoded.getWidth() != target[0]
                    || decoded.getHeight() != target[1]) {
                scaled = Bitmap.createScaledBitmap(decoded,
                        target[0], target[1], true);
            }
            // Alpha (and PNG line art / screenshots) goes
            // WebP, which keeps text edges cleaner than
            // JPEG at the same size; opaque photos JPEG.
            boolean webp = scaled.hasAlpha()
                    || "image/png".equals(mime)
                    || "image/webp".equals(mime);
            Bitmap.CompressFormat format = webp
                    ? Bitmap.CompressFormat.WEBP_LOSSY
                    : Bitmap.CompressFormat.JPEG;
            ByteArrayOutputStream out =
                    new ByteArrayOutputStream();
            if (!scaled.compress(format, webp ? 90 : 88, out)) {
                return bytes;
            }
            byte[] encoded = out.toByteArray();
            boolean resized = target[0] != width
                    || target[1] != height;
            // Same-size recompression must win clearly to
            // justify the generation loss; a resize only
            // has to win at all.
            int limit = resized ? bytes.length
                    : bytes.length * 3 / 4;
            return encoded.length < limit
                    && imageBytesDecodable(encoded)
                    ? encoded : bytes;
        } catch (Throwable e) {
            return bytes;
        } finally {
            if (scaled != null && scaled != decoded) {
                scaled.recycle();
            }
            if (decoded != null) decoded.recycle();
        }
    }

    private static boolean imageBytesDecodable(byte[] bytes) {
        try {
            BitmapFactory.Options options =
                    new BitmapFactory.Options();
            options.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(
                    bytes, 0, bytes.length, options);
            return options.outWidth > 0
                    && options.outHeight > 0;
        } catch (Throwable e) {
            return false;
        }
    }

    static boolean looksLikeImage(byte[] b) {
        if (b == null || b.length < 12) return false;
        if ((b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8) {
            return true; // JPEG
        }
        if ((b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N'
                && b[3] == 'G') {
            return true; // PNG
        }
        if (b[0] == 'G' && b[1] == 'I' && b[2] == 'F') {
            return true; // GIF
        }
        return b[0] == 'R' && b[1] == 'I' && b[2] == 'F'
                && b[3] == 'F' && b[8] == 'W' && b[9] == 'E'
                && b[10] == 'B' && b[11] == 'P'; // WebP
    }

    /** Total matome pages from the pager label ("1/3"). */
    static int togetterPageCount(String html) {
        if (html == null) return 1;
        Matcher m = Pattern.compile(
                "class=\"label\">\\d+/(\\d+)<").matcher(html);
        return m.find() ? Integer.parseInt(m.group(1)) : 1;
    }

    /**
     * Posts cached before multi-photo parsing have no imageUrls
     * array; they are refetched once on the next refresh.
     */
    static boolean togetterPostsStale(JSONArray posts) {
        if (posts == null) return true;
        for (int i = 0; i < posts.length(); i++) {
            JSONObject post = posts.optJSONObject(i);
            if (post == null
                    || !post.optString("heading").isEmpty()) {
                continue;
            }
            if (post.optJSONArray("imageUrls") == null) return true;
            // Posts cached before pic.twitter.com / status
            // link text was stripped (and their photos were
            // dropped by the narrower extraction): refetch
            // once so the image lands and the URL goes away.
            String text = post.optString("text");
            if (!cleanTogetterText(text).equals(text)) return true;
        }
        return false;
    }

    /**
     * Prefetches Togetter post avatars/photos for offline X-style
     * rendering. Deduped by URL (repeat authors share one file);
     * failures just leave the placeholder avatar / no photo.
     * Also repairs cached posts: tiny-variant URLs are upgraded
     * and missing files are retried.
     */
    private static void downloadPostImages(Context context,
            JSONArray posts) {
        if (posts == null) return;
        java.util.Map<String, String> byUrl =
                new java.util.HashMap<>();
        for (int i = 0; i < posts.length(); i++) {
            JSONObject post = posts.optJSONObject(i);
            if (post == null) continue;
            try {
                String avatarUrl = upgradeTogetterImageUrl(
                        post.optString("avatarUrl"));
                if (!avatarUrl.isEmpty()) {
                    post.put("avatarUrl", avatarUrl);
                    post.put("avatar", downloadCachedImage(
                            context, byUrl, avatarUrl));
                }
                JSONArray urls = post.optJSONArray("imageUrls");
                if (urls == null) {
                    urls = new JSONArray();
                    if (!post.optString("imageUrl").isEmpty()) {
                        urls.put(post.optString("imageUrl"));
                    }
                    post.put("imageUrls", urls);
                }
                JSONArray files = new JSONArray();
                for (int k = 0; k < urls.length(); k++) {
                    String url = upgradeTogetterImageUrl(
                            urls.optString(k));
                    urls.put(k, url);
                    try {
                        files.put(downloadCachedImage(
                                context, byUrl, url));
                    } catch (Exception ignored) {
                        files.put("");
                    }
                }
                post.put("images", files);
                if (urls.length() > 0) {
                    post.put("imageUrl", urls.optString(0));
                    post.put("image", files.optString(0));
                }
                String cardUrl = post.optString("cardImageUrl");
                if (!cardUrl.isEmpty()) {
                    post.put("cardImage", downloadCachedImage(
                            context, byUrl, cardUrl));
                }
            } catch (Exception ignored) {
            }
        }
    }

    private static String downloadCachedImage(Context context,
            java.util.Map<String, String> byUrl, String url)
            throws Exception {
        String name = byUrl.get(url);
        if (name == null) {
            name = downloadImageFile(context, url);
            byUrl.put(url, name);
        }
        return name;
    }

    /** Bookmark comments via the はてな entry JSON endpoint. */
    private static void fetchHatenaComments(JSONObject item)
            throws Exception {
        String url = item.optString("url");
        JSONObject entry = new JSONObject(fetchText(
                "https://b.hatena.ne.jp/entry/jsonlite/?url="
                        + java.net.URLEncoder.encode(url, "UTF-8")));
        JSONArray bookmarks = entry.optJSONArray("bookmarks");
        if (bookmarks == null) return;
        JSONArray comments = new JSONArray();
        for (int i = 0; i < bookmarks.length()
                && comments.length() < PREFETCH_COMMENTS; i++) {
            JSONObject b = bookmarks.optJSONObject(i);
            if (b == null) continue;
            String text = b.optString("comment").trim();
            if (text.isEmpty()) continue;
            JSONObject comment = new JSONObject();
            comment.put("name", b.optString("user"));
            comment.put("time", b.optString("timestamp"));
            comment.put("text", text);
            comment.put("good", 0);
            comment.put("insight", 0);
            comment.put("bad", 0);
            comment.put("reply", 0);
            comments.put(comment);
        }
        item.put("comments", comments);
        item.put("commentCount", Math.max(
                item.optInt("commentCount", 0), bookmarks.length()));
        item.put("commentPages", 1);
        item.put("commentsExhausted", true);
    }

    /**
     * Runs network tasks on the fetch pool and waits for all,
     * bounded by an overall budget: enrich/probe work is
     * best-effort (a missing body refetches next refresh), so
     * one drip-fed task must not hold the caller -- often the
     * store lock -- past the budget.
     *
     * Straggler safety: tasks mutate shared JSONObject items
     * in place, so a task that outlives the budget could
     * otherwise write into articles already serialized by
     * writeStore, recreate images pruneImages just deleted,
     * or race the store serialization itself. Defenses, in
     * order: (1) the batch is invalidated when
     * the budget expires, so a straggler aborts at its next
     * fetch/image-write instead of starting new work;
     * (2) stragglers are interrupted and given a bounded
     * grace wait (socket reads are not interruptible, but
     * read timeouts cap them); (3) any still running after
     * the grace are counted, and writeStore/pruneImages wait
     * a bounded time for that count to drain before touching
     * the shared objects/files. A straggler stuck in pure
     * CPU parsing past all bounds can still land one final
     * in-place put; writeStore's serialization retry covers
     * the torn-JSON case, and the next refresh re-reads the
     * store from disk.
     */
    static final long PARALLEL_BUDGET_MS = 90_000;
    /** Extra wait for interrupted stragglers to actually stop. */
    static final long PARALLEL_STRAGGLER_GRACE_MS = 20_000;
    /** Bounded drain wait before writeStore serializes. */
    static final long WRITE_STRAGGLER_WAIT_MS = 10_000;

    // Per-batch liveness flag (not a global generation: two
    // categories refresh concurrently under their own locks,
    // and one batch expiring must not invalidate the other).
    private static final ThreadLocal<
            java.util.concurrent.atomic.AtomicBoolean>
            PARALLEL_TASK_LIVE = new ThreadLocal<>();
    private static final java.util.concurrent.atomic.AtomicInteger
            PARALLEL_STRAGGLERS =
            new java.util.concurrent.atomic.AtomicInteger();

    /** True when this thread is a budget-expired parallel task. */
    static boolean parallelTaskStale() {
        java.util.concurrent.atomic.AtomicBoolean live =
                PARALLEL_TASK_LIVE.get();
        return live != null && !live.get();
    }

    /** Abort point for stale stragglers (fetch / file writes). */
    static void checkParallelTaskLive() throws java.io.IOException {
        if (parallelTaskStale()) {
            throw new java.io.IOException(
                    "parallel task budget exceeded");
        }
    }

    /** Bounded wait for counted stragglers to finish. */
    private static void awaitParallelStragglers(long maxWaitMs) {
        if (PARALLEL_TASK_LIVE.get() != null) {
            return; // never wait on our own batch
        }
        long deadline = System.currentTimeMillis() + maxWaitMs;
        while (PARALLEL_STRAGGLERS.get() > 0
                && System.currentTimeMillis() < deadline) {
            try {
                Thread.sleep(50);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return;
            }
        }
        if (PARALLEL_STRAGGLERS.get() > 0) {
            Log.w(TAG, "proceeding with "
                    + PARALLEL_STRAGGLERS.get()
                    + " parallel straggler(s) still running");
        }
    }

    private static void runParallel(List<Runnable> tasks)
            throws Exception {
        if (tasks.isEmpty()) return;
        final java.util.concurrent.atomic.AtomicBoolean live =
                new java.util.concurrent.atomic.AtomicBoolean(true);
        java.util.concurrent.ExecutorService pool =
                java.util.concurrent.Executors
                        .newFixedThreadPool(FETCH_THREADS);
        // Per-task state: 0 running, 1 done, 2 counted as a
        // straggler (the wrapper decrements when it exits).
        List<java.util.concurrent.atomic.AtomicInteger> states =
                new ArrayList<>();
        List<java.util.concurrent.Future<?>> futures =
                new ArrayList<>();
        try {
            for (Runnable task : tasks) {
                java.util.concurrent.atomic.AtomicInteger state =
                        new java.util.concurrent.atomic
                                .AtomicInteger();
                states.add(state);
                futures.add(pool.submit(() -> {
                    java.util.concurrent.atomic.AtomicBoolean
                            previous = PARALLEL_TASK_LIVE.get();
                    PARALLEL_TASK_LIVE.set(live);
                    try {
                        task.run();
                    } finally {
                        if (previous == null) {
                            PARALLEL_TASK_LIVE.remove();
                        } else {
                            PARALLEL_TASK_LIVE.set(previous);
                        }
                        if (state.compareAndSet(2, 1)) {
                            PARALLEL_STRAGGLERS.decrementAndGet();
                        } else {
                            state.set(1);
                        }
                    }
                }));
            }
            long deadline = System.currentTimeMillis()
                    + PARALLEL_BUDGET_MS;
            boolean expired = false;
            for (java.util.concurrent.Future<?> f : futures) {
                long remaining = deadline
                        - System.currentTimeMillis();
                if (remaining <= 0) {
                    expired = true;
                    f.cancel(true);
                    continue;
                }
                try {
                    f.get(remaining,
                            java.util.concurrent.TimeUnit.MILLISECONDS);
                } catch (java.util.concurrent.TimeoutException e) {
                    expired = true;
                    f.cancel(true);
                    Log.w(TAG, "parallel task budget exceeded; "
                            + "continuing with partial results");
                }
            }
            if (expired) {
                // Invalidate first so stragglers abort at
                // their next fetch/file operation, interrupt,
                // then give them a bounded grace to stop
                // before the caller writes/prunes shared state.
                live.set(false);
                for (java.util.concurrent.Future<?> f : futures) {
                    if (!f.isDone()) f.cancel(true);
                }
                pool.shutdownNow();
                try {
                    pool.awaitTermination(
                            PARALLEL_STRAGGLER_GRACE_MS,
                            java.util.concurrent.TimeUnit
                                    .MILLISECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                for (int i = 0; i < futures.size(); i++) {
                    if (!futures.get(i).isDone()
                            && states.get(i)
                                    .compareAndSet(0, 2)) {
                        PARALLEL_STRAGGLERS.incrementAndGet();
                        Log.w(TAG, "parallel straggler still "
                                + "running after grace wait");
                    }
                }
            }
        } finally {
            // Caller interrupted / task threw: any task still
            // running is a straggler from here on.
            for (java.util.concurrent.Future<?> f : futures) {
                if (!f.isDone()) live.set(false);
            }
            pool.shutdownNow();
        }
    }

    private static JSONObject findByUrlInCategory(JSONArray array, String url,
                                                  String category) {
        for (int i = 0; i < array.length(); i++) {
            JSONObject o = array.optJSONObject(i);
            if (o != null && url.equals(o.optString("url"))
                    && category.equals(categoryOf(o))) return o;
        }
        return null;
    }

    /**
     * True when the article holds fewer than {@code target}
     * comments and the pages that would carry them have not
     * been read yet. Holding more than the target (fetched
     * while ranked higher, or via the more-comments button)
     * never triggers a refetch or a truncation; a light
     * article that already read its 2 pages is done until
     * promotion raises the target.
     */
    static boolean needsCommentPrefetch(JSONObject article,
            int target) {
        if (article.optBoolean("commentsDisabled", false)) return false;
        JSONArray comments = article.optJSONArray("comments");
        int have = comments == null ? 0 : comments.length();
        // Zero extracted comments may be a parser failure cached by an
        // older version (marked exhausted); always retry those.
        if (have == 0) return true;
        if (article.optBoolean("commentsExhausted", false)) return false;
        // Legacy cache entries have no commentPages field at all.
        return have < target
                && article.optInt("commentPages", 0)
                        < (target + COMMENTS_PER_PAGE - 1)
                                / COMMENTS_PER_PAGE;
    }

    /**
     * Fetches the next batch of comments for one article (online),
     * appends them to the cached copy and persists it.
     * Returns how many new comments were added.
     */
    static int fetchMoreComments(Context context,
                                              JSONObject article)
            throws Exception {
        // Same per-category lock as refresh: network fetch
        // outside the class lock, merge+write inside it.
        synchronized (refreshLock(categoryOf(article))) {
            return fetchMoreCommentsLocked(context, article);
        }
    }

    private static int fetchMoreCommentsLocked(Context context,
                                              JSONObject article)
            throws Exception {
        if (isExternalSource(categoryOf(article))) {
            // External comments come in one batch (はてな jsonlite /
            // note comments API); re-fetch and persist the latest.
            JSONArray beforeArr = article.optJSONArray("comments");
            int beforeCount = beforeArr == null ? 0 : beforeArr.length();
            // Explicit user tap: always the full enrich,
            // even for an article cached at the light tier.
            enrichExternal(context, categoryOf(article), article,
                    true);
            synchronized (NewsStore.class) {
            JSONArray stored = loadCategoryArticles(
                    context, categoryOf(article));
            if (stored != null) {
                for (int i = 0; i < stored.length(); i++) {
                    JSONObject match = stored.optJSONObject(i);
                    if (match == null || match == article) continue;
                    if (!article.optString("url")
                            .equals(match.optString("url"))) continue;
                    if (!categoryOf(article)
                            .equals(categoryOf(match))) continue;
                    match.put("comments",
                            article.optJSONArray("comments"));
                    match.put("commentCount",
                            article.optInt("commentCount", 0));
                    match.put("commentsExhausted",
                            article.optBoolean("commentsExhausted",
                                    false));
                    // The tap ran a full enrich: persist any
                    // light-tier backfill (body/posts/image/
                    // Togetter pages) it produced, not just
                    // the comments.
                    if (!article.optString("body").isEmpty()) {
                        match.put("body",
                                article.optString("body"));
                    }
                    JSONArray posts = article.optJSONArray("posts");
                    if (posts != null && posts.length() > 0) {
                        match.put("posts", posts);
                    }
                    if (!article.optString("image").isEmpty()) {
                        match.put("image",
                                article.optString("image"));
                    }
                    if (article.has("togetterPages")) {
                        match.put("togetterPages", article.optInt(
                                "togetterPages", 0));
                        match.put("togetterPageTotal",
                                article.optInt(
                                        "togetterPageTotal", 0));
                    }
                }
                writeCategory(context, categoryOf(article),
                        stored, null);
            }
            }
            JSONArray afterArr = article.optJSONArray("comments");
            return Math.max(0, (afterArr == null ? 0
                    : afterArr.length()) - beforeCount);
        }
        sanitizeComments(article);
        JSONArray comments = article.optJSONArray("comments");
        int before = comments == null ? 0 : comments.length();
        if (before == 0 && article.optBoolean("commentsExhausted", false)) {
            // Nothing was ever extracted; allow a fresh retry from page 1
            // instead of treating the article as fully fetched.
            article.put("commentPages", 0);
            article.put("commentsExhausted", false);
        }
        fetchComments(article, before + MORE_COMMENTS);
        try {
            fetchReplies(article, PREFETCH_REPLY_COMMENTS + MORE_COMMENTS);
        } catch (Exception ignored) {
        }
        JSONArray after = article.optJSONArray("comments");
        int added = (after == null ? 0 : after.length()) - before;
        // Persist into the stored list (matched by URL).
        synchronized (NewsStore.class) {
        JSONArray stored = loadCategoryArticles(
                context, categoryOf(article));
        if (stored != null) {
            for (int i = 0; i < stored.length(); i++) {
                JSONObject match = stored.optJSONObject(i);
                if (match == null || match == article) continue;
                if (!article.optString("url")
                        .equals(match.optString("url"))) continue;
                if (!categoryOf(article).equals(categoryOf(match))) {
                    continue;
                }
                if (match.optBoolean("stub", false)) continue;
                match.put("comments", article.optJSONArray("comments"));
                match.put("commentCount", article.optInt("commentCount", 0));
                match.put("commentPages", article.optInt("commentPages", 0));
                match.put("commentsExhausted",
                        article.optBoolean("commentsExhausted", false));
            }
            writeCategory(context, categoryOf(article),
                    stored, null);
        }
        }
        return added;
    }

    /**
     * Fetches recommended-order comment pages until the article holds at
     * least {@code targetTotal} comments or pages run out. Updates
     * comments / commentCount / commentPages / commentsExhausted in place.
     */
    private static void fetchComments(JSONObject item, int targetTotal)
            throws Exception {
        fetchComments(item, targetTotal, 0);
    }

    private static void fetchComments(JSONObject item, int targetTotal,
                                      int forcePages) throws Exception {
        String articleId = articleIdOf(item.optString("url"));
        String commentsUrl = item.optString("commentsUrl");
        if (!articleId.isEmpty() && !commentsUrl.isEmpty()
                && !articleId.equals(articleIdOf(commentsUrl))) {
            // Stored comments URL points at another article: rebuild
            // it from the article URL instead of mixing comments in.
            commentsUrl = "";
            item.put("commentsUrl", "");
            item.put("comments", new JSONArray());
            item.put("commentPages", 0);
            item.put("commentsExhausted", false);
        }
        if (commentsUrl.isEmpty()) {
            if (item.optBoolean("commentsDisabled", false)) return;
            String url = item.optString("url");
            if (url.isEmpty()) return;
            commentsUrl = url.split("\\?")[0] + "/comments";
            item.put("commentsUrl", commentsUrl);
        }
        JSONArray comments = item.optJSONArray("comments");
        if (comments == null) comments = new JSONArray();
        // Normalize legacy string comments to objects.
        comments = normalizeComments(comments);
        Set<String> seen = new HashSet<>();
        java.util.Map<String, JSONObject> existing =
                new java.util.HashMap<>();
        for (int i = 0; i < comments.length(); i++) {
            JSONObject c = comments.optJSONObject(i);
            if (c != null) {
                seen.add(commentKey(c));
                existing.put(commentKey(c), c);
            }
        }
        List<String> refreshedOrder = new ArrayList<>();
        int page = forcePages > 0 ? 0 : item.optInt("commentPages", 0);
        boolean exhausted = forcePages == 0
                && item.optBoolean("commentsExhausted", false);
        if (comments.length() == 0) {
            // Nothing extracted yet: start over (an older parser may
            // have marked this exhausted without finding anything).
            page = 0;
            exhausted = false;
        }
        while ((!exhausted && comments.length() < targetTotal)
                || page < forcePages) {
            page++;
            String pageUrl = commentsUrl
                    + (commentsUrl.contains("?") ? "&" : "?")
                    + "order=recommended&page=" + page;
            String html = fetchText(pageUrl);
            int count = extractCommentCount(html);
            if (count > 0) item.put("commentCount", count);
            List<JSONObject> found = extractComments(html, articleId);
            int added = 0;
            for (JSONObject c : found) {
                if (forcePages > 0
                        && !refreshedOrder.contains(commentKey(c))) {
                    refreshedOrder.add(commentKey(c));
                }
                if (seen.add(commentKey(c))) {
                    comments.put(c);
                    existing.put(commentKey(c), c);
                    added++;
                } else {
                    // Refresh metadata (permalink/reply count) on the
                    // cached copy without losing fetched replies.
                    JSONObject old = existing.get(commentKey(c));
                    if (old != null) {
                        old.put("id", c.optString("id"));
                        old.put("permalink", c.optString("permalink"));
                        old.put("reply", c.optInt("reply", 0));
                        old.put("good", c.optInt("good", 0));
                        old.put("insight", c.optInt("insight", 0));
                        old.put("bad", c.optInt("bad", 0));
                        old.put("aid", c.optString("aid"));
                    }
                }
            }
            if (page > item.optInt("commentPages", 0)) {
                item.put("commentPages", page);
            }
            if (added == 0 && page >= forcePages) exhausted = true;
            int total = item.optInt("commentCount", 0);
            if (total > 0 && comments.length() >= total) exhausted = true;
            if (page < forcePages
                    || (!exhausted && comments.length() < targetTotal)) {
                Thread.sleep(150); // be gentle between pages
            }
        }
        if (forcePages > 0 && !refreshedOrder.isEmpty()) {
            // Re-read pages define the current recommended order;
            // previously cached comments not on them follow behind.
            JSONArray reordered = new JSONArray();
            Set<String> placed = new HashSet<>();
            for (String key : refreshedOrder) {
                JSONObject c = existing.get(key);
                if (c != null && placed.add(key)) reordered.put(c);
            }
            for (int i = 0; i < comments.length(); i++) {
                JSONObject c = comments.optJSONObject(i);
                if (c != null && placed.add(commentKey(c))) {
                    reordered.put(c);
                }
            }
            comments = reordered;
        }
        item.put("comments", comments);
        if (forcePages == 0) {
            item.put("commentsExhausted", exhausted);
        }
        if (item.optInt("commentCount", 0) < comments.length()) {
            item.put("commentCount", comments.length());
        }
    }

    /** Top {@code maxComments} reply threads still missing? */
    static boolean needsReplyPrefetch(JSONObject article,
            int maxComments) {
        JSONArray comments = article.optJSONArray("comments");
        if (comments == null) return false;
        int fetched = 0;
        for (int i = 0; i < comments.length()
                && fetched < maxComments; i++) {
            JSONObject c = comments.optJSONObject(i);
            if (c == null || c.optInt("reply", 0) == 0) continue;
            if (c.optBoolean("repliesFetched", false)) {
                fetched++;
            } else {
                return true;
            }
        }
        return false;
    }

    /**
     * True when one of the first {@code maxReplyComments}
     * reply-bearing comments (the ones this tier prefetches
     * replies for) lacks a permalink. Comments beyond the
     * tier do not count: re-reading pages for them every
     * refresh is exactly what the tier avoids, and
     * promotion re-checks with the full target.
     */
    static boolean missingPermalinks(JSONObject article,
            int maxReplyComments) {
        JSONArray comments = article.optJSONArray("comments");
        if (comments == null) return false;
        int seen = 0;
        for (int i = 0; i < comments.length(); i++) {
            JSONObject c = comments.optJSONObject(i);
            if (c == null || c.optInt("reply", 0) == 0) continue;
            if (seen >= maxReplyComments) break;
            seen++;
            if (!c.optBoolean("repliesFetched", false)
                    && c.optString("permalink").isEmpty()) {
                return true;
            }
        }
        return false;
    }

    /**
     * Prefetches top replies (most-empathized first, up to
     * {@link #PREFETCH_REPLIES} each) for the first
     * {@code maxComments} comments that have replies, from each
     * comment's permalink page. Stored inline as "replies" so the
     * detail screen expands them offline.
     */
    private static void fetchReplies(JSONObject item, int maxComments)
            throws Exception {
        JSONArray comments = item.optJSONArray("comments");
        if (comments == null) return;
        int fetched = 0;
        for (int i = 0; i < comments.length(); i++) {
            JSONObject c = comments.optJSONObject(i);
            if (c == null || c.optInt("reply", 0) == 0) continue;
            if (c.optBoolean("repliesFetched", false)) {
                fetched++;
                continue;
            }
            if (fetched >= maxComments) break;
            String permalink = c.optString("permalink");
            if (permalink.isEmpty()) continue;
            try {
                JSONArray replies = extractReplies(fetchText(permalink),
                        c.optString("id"));
                c.put("replies", replies);
                c.put("repliesFetched", true);
                fetched++;
            } catch (Exception ignored) {
                // Leave unfetched; a later refresh retries.
            }
            Thread.sleep(120); // be gentle between permalink pages
        }
    }

    /**
     * Replies from a comment permalink page:
     * __PRELOADED_STATE__ -> userComment.reply.comments (newest
     * first, up to 10 embedded). Returned most-empathized first.
     */
    static JSONArray extractReplies(String html, String commentId)
            throws Exception {
        JSONArray out = new JSONArray();
        JSONObject state = preloadedState(html);
        if (state == null) return out;
        JSONObject userComment = state.optJSONObject("userComment");
        if (!commentId.isEmpty() && userComment != null
                && !commentId.equals(
                        userComment.optString("commentId"))) {
            throw new Exception("reply page comment id mismatch");
        }
        JSONObject reply = userComment == null
                ? null : userComment.optJSONObject("reply");
        JSONArray list = reply == null
                ? null : reply.optJSONArray("comments");
        if (list == null) return out;
        List<JSONObject> replies = new ArrayList<>();
        for (int i = 0; i < list.length(); i++) {
            JSONObject c = list.optJSONObject(i);
            if (c == null) continue;
            String text = stripTags(c.optString("text")).trim();
            if (text.length() < 2) continue;
            JSONObject r = new JSONObject();
            r.put("name", c.optString("name"));
            r.put("time", c.optString("postDate"));
            r.put("text", text);
            r.put("good", c.optInt("empathyCount", 0));
            r.put("insight", c.optInt("insightCount", 0));
            r.put("bad", c.optInt("negativeCount", 0));
            replies.add(r);
        }
        Collections.sort(replies, (a, b) -> Integer.compare(
                b.optInt("good", 0), a.optInt("good", 0)));
        for (int i = 0; i < replies.size() && i < PREFETCH_REPLIES; i++) {
            out.put(replies.get(i));
        }
        return out;
    }

    /** Article id from a Yahoo article/comments URL, or "". */
    static String articleIdOf(String url) {
        if (url == null) return "";
        Matcher m = Pattern.compile("/articles/([0-9a-f]{16,})")
                .matcher(url);
        return m.find() ? m.group(1) : "";
    }

    /**
     * Drops comments not verified to belong to this article
     * (aid mismatch, including legacy comments cached before aid
     * tracking). Resets paging so they are refetched cleanly.
     */
    private static void sanitizeComments(JSONObject article) {
        String articleId = articleIdOf(article.optString("url"));
        if (articleId.isEmpty()) return;
        try {
            article.put("articleId", articleId);
            JSONArray comments = article.optJSONArray("comments");
            if (comments == null || comments.length() == 0) return;
            JSONArray kept = new JSONArray();
            for (int i = 0; i < comments.length(); i++) {
                JSONObject c = comments.optJSONObject(i);
                if (c != null && articleId.equals(c.optString("aid"))) {
                    kept.put(c);
                }
            }
            if (kept.length() != comments.length()) {
                article.put("comments", kept);
                article.put("commentPages", 0);
                article.put("commentsExhausted", false);
            }
        } catch (Exception ignored) {
        }
    }

    /** Load-time variant: hide only positively-mismatched comments. */
    private static void dropMismatchedComments(JSONObject article) {
        String articleId = articleIdOf(article.optString("url"));
        if (articleId.isEmpty()) return;
        JSONArray comments = article.optJSONArray("comments");
        if (comments == null) return;
        try {
            JSONArray kept = new JSONArray();
            for (int i = 0; i < comments.length(); i++) {
                JSONObject c = comments.optJSONObject(i);
                if (c == null) continue;
                String aid = c.optString("aid");
                if (aid.isEmpty() || articleId.equals(aid)) kept.put(c);
            }
            if (kept.length() != comments.length()) {
                article.put("comments", kept);
            }
        } catch (Exception ignored) {
        }
    }

    private static JSONArray normalizeComments(JSONArray comments)
            throws Exception {
        JSONArray out = new JSONArray();
        for (int i = 0; i < comments.length(); i++) {
            Object value = comments.opt(i);
            if (value instanceof JSONObject) {
                out.put(value);
            } else if (value != null) {
                JSONObject c = new JSONObject();
                c.put("name", "");
                c.put("time", "");
                c.put("text", String.valueOf(value));
                out.put(c);
            }
        }
        return out;
    }

    private static String commentKey(JSONObject c) {
        return c.optString("name") + "\n" + c.optString("text");
    }

    private static JSONObject findByUrl(JSONArray array, String url) {
        JSONObject fallback = null;
        for (int i = 0; i < array.length(); i++) {
            JSONObject o = array.optJSONObject(i);
            if (o == null || !url.equals(o.optString("url"))) continue;
            if (o.optString("body").length() > 0) return o;
            if (fallback == null) fallback = o;
        }
        return fallback;
    }

    /**
     * Learns an article's total comment count from its first comments
     * page (also keeping those first comments for later prefetch).
     * Best-effort: failures leave the count at 0.
     */
    private static boolean probeCommentCount(JSONObject item) {
        if (item.optBoolean("commentsDisabled", false)) return true;
        try {
            fetchComments(item, COMMENTS_PER_PAGE);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Re-measures an already-cached article's total comment count on
     * refresh (re-reading comments page 1, which also refreshes the
     * top comments' metadata/order), and updates its velocity so the
     * composite score and the displayed count reflect the change.
     * Ranking velocity wins; otherwise velocity is derived from the
     * count delta since the last probe, or cleared so score()
     * estimates it from count/age instead of using a stale rate.
     */
    private static boolean refreshCommentCount(JSONObject item,
                                            double rankingRate) {
        if (item.optBoolean("commentsDisabled", false)) return true;
        int before = item.optInt("commentCount", 0);
        long probedAt = item.optLong("probedAt", 0);
        long now = System.currentTimeMillis();
        try {
            JSONArray comments = item.optJSONArray("comments");
            int have = comments == null ? 0 : comments.length();
            fetchComments(item, Math.max(have, COMMENTS_PER_PAGE), 1);
        } catch (Exception e) {
            // Keep the old count/rate/probedAt: stamping a failed
            // probe as fresh hid count changes for hours.
            return false;
        }
        int after = item.optInt("commentCount", 0);
        try {
            updateCommentRate(item, before, after, probedAt, now,
                    rankingRate);
            JSONArray comments = item.optJSONArray("comments");
            int have = comments == null ? 0 : comments.length();
            if (after > before) {
                // New comments exist; allow prefetch to continue.
                item.put("commentsExhausted", have >= after);
            }
            item.put("probedAt", now);
        } catch (Exception ignored) {
        }
        return true;
    }

    static void updateCommentRate(JSONObject item, int before, int after,
                                  long probedAt, long now,
                                  double rankingRate) throws Exception {
        if (rankingRate > 0) {
            item.put("commentRate", rankingRate);
        } else if (probedAt > 0 && after >= before
                && now - probedAt >= 15L * 60 * 1000) {
            item.put("commentRate", (after - before)
                    / ((now - probedAt) / 3600000.0));
        } else {
            item.remove("commentRate");
        }
    }

    private static boolean isRecent(JSONObject article, long now) {
        long pub = article.optLong("pubEpoch", 0);
        return pub == 0 || now - pub < 48L * 60 * 60 * 1000;
    }

    /** Count-only placeholder for unselected candidates (hidden).
     *  Shallow copy excluding the heavy fields instead of a
     *  JSON round-trip that serialized body+comments only
     *  to drop them. */
    static JSONObject stubOf(JSONObject article) throws Exception {
        JSONObject stub = new JSONObject();
        java.util.Iterator<String> keys = article.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if ("body".equals(key) || "comments".equals(key)
                    || "image".equals(key)) {
                continue;
            }
            stub.put(key, article.opt(key));
        }
        stub.put("stub", true);
        stub.put("body", "");
        stub.put("image", "");
        stub.put("comments", new JSONArray());
        stub.put("commentPages", 0);
        stub.put("commentsExhausted", false);
        if (stub.optLong("probedAt", 0) == 0) {
            stub.put("probedAt", stub.optLong("fetchedAt", 0));
        }
        return stub;
    }


    /**
     * Parses a ヤフコメランキング page: article anchors carrying
     * title + publisher + M/d(E) H:mm + N件/時 comment velocity.
     * Title/publisher separation is imperfect here; enrich() rewrites
     * the title from og:title for selected articles.
     */
    /** Copies/clears the overall ranking position from a feed item. */
    private static void syncRank(JSONObject copy, JSONObject item)
            throws Exception {
        int rank = item.optInt("overallRank", 0);
        if (rank > 0) copy.put("overallRank", rank);
        else copy.remove("overallRank");
        copy.remove("commentRank");
    }

    /**
     * Stamps each item with its overall ヤフコメランキング position
     * (matched by URL), clearing it for items outside the overall
     * top 40. Category-ranking positions are not ordering data.
     */
    static void applyOverallRanks(List<JSONObject> items,
                                  List<JSONObject> overallRanked)
            throws Exception {
        java.util.Map<String, Integer> rankByUrl =
                new java.util.HashMap<>();
        for (JSONObject ranked : overallRanked) {
            int rank = ranked.optInt("commentRank", 0);
            if (rank > 0) rankByUrl.put(ranked.optString("url"), rank);
        }
        for (JSONObject item : items) {
            Integer rank = rankByUrl.get(item.optString("url"));
            if (rank != null) item.put("overallRank", rank);
            else item.remove("overallRank");
        }
    }

    static List<JSONObject> parseCommentRanking(String html,
                                                        String category)
            throws Exception {
        List<JSONObject> items = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Matcher m = Pattern.compile(
                "href=\"(?:https://news\\.yahoo\\.co\\.jp)?"
                        + "(/articles/([0-9a-f]{16,})[^\"]*)\"[^>]*>"
                        + "(.*?)</a>",
                Pattern.DOTALL).matcher(html);
        long now = System.currentTimeMillis();
        while (m.find() && items.size() < 40) {
            String url = "https://news.yahoo.co.jp/articles/" + m.group(2);
            if (seen.contains(url)) continue;
            // Ranking rows are separate elements (rank / [video
            // duration] / title / publisher / date / velocity).
            // Parse the text segments so the rank, publisher and
            // date never glue onto the headline — flattening the
            // anchor to one string produced titles like
            // "2日銀、利上げ...37年ぶり共同通信12/18(金) 11:59".
            List<String> segments = new ArrayList<>();
            for (String part : m.group(3).split("<[^>]+>")) {
                String segment = unescape(part).trim()
                        .replaceAll("\\s+", " ");
                if (!segment.isEmpty()) segments.add(segment);
            }
            double commentRate = 0;
            int dateIndex = -1;
            Matcher date = null;
            for (int i = 0; i < segments.size(); i++) {
                Matcher rate = Pattern.compile("([0-9,]+)\\s*件/時")
                        .matcher(segments.get(i));
                if (rate.find()) {
                    commentRate = Double.parseDouble(
                            rate.group(1).replace(",", ""));
                } else if (segments.get(i).equals("件/時") && i > 0) {
                    // Velocity count and unit are separate elements.
                    try {
                        commentRate = Double.parseDouble(
                                segments.get(i - 1).replace(",", ""));
                    } catch (Exception ignored) {
                    }
                }
                Matcher d = Pattern.compile(
                        "^(\\d{1,2})/(\\d{1,2})\\([^)]\\)\\s*"
                                + "(\\d{1,2}):(\\d{2})$")
                        .matcher(segments.get(i));
                if (d.matches()) {
                    dateIndex = i;
                    date = d;
                }
            }
            if (commentRate <= 0) continue; // ranking rows only
            long pubEpoch = 0;
            if (date != null) {
                java.util.Calendar cal = java.util.Calendar.getInstance(
                        Locale.JAPAN);
                cal.set(java.util.Calendar.MONTH,
                        Integer.parseInt(date.group(1)) - 1);
                cal.set(java.util.Calendar.DAY_OF_MONTH,
                        Integer.parseInt(date.group(2)));
                cal.set(java.util.Calendar.HOUR_OF_DAY,
                        Integer.parseInt(date.group(3)));
                cal.set(java.util.Calendar.MINUTE,
                        Integer.parseInt(date.group(4)));
                cal.set(java.util.Calendar.SECOND, 0);
                pubEpoch = cal.getTimeInMillis();
                if (pubEpoch > now + 24L * 60 * 60 * 1000) {
                    cal.add(java.util.Calendar.YEAR, -1);
                    pubEpoch = cal.getTimeInMillis();
                }
            }
            // Publisher is the segment right before the date; the
            // headline is the longest segment before that, skipping
            // the rank number and any video-duration overlay.
            int headEnd = dateIndex >= 0 ? dateIndex : segments.size();
            String source = "";
            if (dateIndex >= 2) {
                source = segments.get(dateIndex - 1);
                headEnd = dateIndex - 1;
            }
            int commentRank = 0;
            String title = "";
            for (int i = 0; i < headEnd; i++) {
                String segment = segments.get(i);
                if (i == 0 && segment.matches("\\d{1,2}")) {
                    commentRank = Integer.parseInt(segment);
                    continue;
                }
                if (segment.matches("\\d+:\\d{2}")) continue;
                if (segment.length() > title.length()) title = segment;
            }
            if (title.isEmpty()) continue;
            // Mark seen only for accepted ranking rows: a
            // thumbnail/plain anchor to the same article
            // earlier in the page must not swallow the row.
            seen.add(url);
            JSONObject item = new JSONObject();
            item.put("title", title);
            item.put("category", category);
            item.put("url", url);
            item.put("articleId", m.group(2));
            item.put("commentsUrl", url + "/comments");
            item.put("pubDate", "");
            item.put("pubEpoch", pubEpoch);
            item.put("source", source);
            item.put("rssImage", "");
            item.put("body", "");
            item.put("image", "");
            item.put("videoUrl", "");
            item.put("comments", new JSONArray());
            item.put("commentCount", 0);
            item.put("commentRate", commentRate);
            if (commentRank > 0) item.put("commentRank", commentRank);
            item.put("commentPages", 0);
            item.put("commentsExhausted", false);
            item.put("commentsDisabled", false);
            items.add(item);
        }
        return items;
    }

    private static List<JSONObject> parseRss(String rss, String category)
            throws Exception {
        List<JSONObject> items = new ArrayList<>();
        Matcher itemMatcher = Pattern.compile(
                "<item>(.*?)</item>", Pattern.DOTALL).matcher(rss);
        while (itemMatcher.find()) {
            String block = itemMatcher.group(1);
            String title = tag(block, "title");
            String comments = tag(block, "comments");
            String link = tag(block, "link");
            String pubDate = tag(block, "pubDate");
            if (title.isEmpty()) continue;
            String url = comments.endsWith("/comments")
                    ? comments.substring(0, comments.length() - "/comments".length())
                    : link.split("\\?")[0];
            // If the feed link is an article URL whose id disagrees
            // with the comments URL, trust the link and derive the
            // comments URL from it (never mix another article in).
            String linkId = articleIdOf(link);
            if (!linkId.isEmpty()
                    && !linkId.equals(articleIdOf(comments))) {
                url = link.split("\\?")[0];
                comments = url + "/comments";
            }
            JSONObject item = new JSONObject();
            String cleanTitle = unescape(title);
            String source = "";
            // Category feeds append the publisher, e.g. "見出し(共同通信)".
            Matcher suffix = Pattern.compile(
                    "[（(]([^）)]{1,30})[）)]\\s*$").matcher(cleanTitle);
            if (suffix.find()) {
                source = suffix.group(1);
                cleanTitle = cleanTitle.substring(0, suffix.start()).trim();
            }
            item.put("title", cleanTitle);
            item.put("category", category);
            item.put("url", url);
            item.put("articleId", articleIdOf(url));
            item.put("commentsUrl", comments);
            item.put("pubDate", pubDate);
            item.put("pubEpoch", parsePubDate(pubDate));
            item.put("source", source);
            item.put("rssImage", unescape(tag(block, "image")));
            item.put("body", "");
            item.put("image", "");
            item.put("videoUrl", "");
            item.put("comments", new JSONArray());
            item.put("commentCount", 0);
            item.put("commentPages", 0);
            item.put("commentsExhausted", false);
            // No <comments> in the feed = comments disabled (404 page).
            item.put("commentsDisabled", comments.isEmpty());
            items.add(item);
        }
        return items;
    }

    private static long parsePubDate(String pubDate) {
        try {
            return new SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss z",
                    Locale.US).parse(pubDate).getTime();
        } catch (Exception e) {
            return 0;
        }
    }

    private static void enrich(Context context, JSONObject item,
            int commentTarget, int replyTarget) throws Exception {
        String html = fetchText(item.optString("url"));
        String ogTitle = meta(html, "og:title");
        if (!ogTitle.isEmpty()) {
            String title = unescape(ogTitle)
                    .replaceAll("\\s*-\\s*Yahoo!ニュース\\s*$", "")
                    .trim();
            // og:title may append the publisher in parentheses.
            Matcher suffix = Pattern.compile(
                    "[（(]([^）)]{1,30})[）)]\\s*$").matcher(title);
            if (suffix.find() && item.optString("source").isEmpty()) {
                item.put("source", suffix.group(1));
            }
            if (suffix.find(0)) {
                title = title.substring(0, suffix.start()).trim();
            }
            if (!title.isEmpty()) item.put("title", title);
        }
        String image = meta(html, "og:image");
        if (image.isEmpty()) image = item.optString("rssImage");
        String video = meta(html, "og:video");
        if (video.isEmpty()) video = meta(html, "og:video:url");
        item.put("body", extractBody(html));
        item.put("videoUrl", video);
        String source = extractSource(html, item.optString("title"));
        if (!source.isEmpty()) item.put("source", source);
        int count = extractCommentCount(html);
        if (count > 0) item.put("commentCount", count);
        if (!image.isEmpty()) {
            try {
                item.put("image",
                        downloadImageFile(context, image));
            } catch (Exception ignored) {
                // Body/comments already landed; a bad image
                // must not fail the whole enrich (it retries
                // on a later refresh via rssImage).
                if (parallelTaskStale()) throw ignored;
            }
        }
        // Prefetch the most popular comments for offline reading,
        // plus top replies for the top comments that have any.
        try {
            fetchComments(item, commentTarget);
            fetchReplies(item, replyTarget);
        } catch (Exception ignored) {
        }
    }

    /** Publisher name, e.g. from og:site_name or the title suffix. */
    private static String extractSource(String html, String title) {
        String site = meta(html, "og:site_name");
        if (!site.isEmpty() && !site.contains("Yahoo")) return site;
        Matcher m = Pattern.compile(
                "\"(?:provider|publisher|mediaName|sourceName)\"\\s*:\\s*"
                        + "\"([^\"]{1,40})\"").matcher(html);
        while (m.find()) {
            String name = decodeJsonString(m.group(1));
            if (!name.contains("Yahoo")) return name;
        }
        Matcher suffix = Pattern.compile("[（(]([^）)]{1,30})[）)]\\s*$")
                .matcher(title);
        return suffix.find() ? suffix.group(1) : "";
    }

    /**
     * Generic article-body extraction (Yahoo, external link targets,
     * note). Publisher pages wrap the body in nav/ads/related-link
     * chrome whose text also sits in long <p> blocks (読売: a nav
     * paragraph with 朝刊記事/紙面ビューアー/社説…, coupon and
     * campaign promos after the body), so plain "all long
     * paragraphs" pulls that in. Instead: drop structural chrome
     * (header/footer/nav/aside/form… and noise-class blocks), pick
     * the best article region (<article>/<main>/article-body-like
     * container scored by usable paragraph text), then keep
     * paragraphs that pass link-density and boilerplate filters.
     */
    static String extractBody(String html) {
        if (html == null || html.isEmpty()) return "";
        String cleaned = html
                .replaceAll("(?is)<(script|style|noscript|iframe|svg|"
                        + "form|button|select|textarea)[^>]*>.*?</\\1>",
                        " ");
        for (String tag : new String[] {
                "header", "footer", "nav", "aside"}) {
            cleaned = removeBlocks(cleaned, tag, null);
        }
        cleaned = removeBlocks(cleaned, null, NOISE_CLASS);
        String region = bestArticleRegion(cleaned);
        String scope = region.isEmpty() ? cleaned : region;
        List<String> paragraphs = usableParagraphs(scope);
        int chars = 0;
        for (String p : paragraphs) chars += p.length();
        if (chars < 150 && !region.isEmpty()) {
            // Body not in <p> (some blogs): text lines of the
            // article region only, never the whole page.
            List<String> lines = usableLines(region);
            int lineChars = 0;
            for (String line : lines) lineChars += line.length();
            if (lineChars > chars) paragraphs = lines;
        }
        StringBuilder sb = new StringBuilder();
        for (String p : paragraphs) {
            if (sb.length() >= 20000) break;
            if (sb.length() > 0) sb.append("\n\n");
            sb.append(p);
        }
        return cleanBody(sb.toString());
    }

    /** class/id fragments marking chrome, not article text. */
    private static final Pattern NOISE_CLASS = Pattern.compile(
            "(?i)(^|[-_ ])(nav|header|footer|sidebar|side-bar|related|"
                    + "ranking|recommend|coupon|campaign|advert|promo|"
                    + "banner|breadcrumb|global-menu|utility|sns-share|"
                    + "share-button|follow-button|newsletter|"
                    + "subscription|paywall|cookie)([-_ ]|$)");

    /** class/id fragments marking the article body container. */
    private static final Pattern ARTICLE_CLASS = Pattern.compile(
            "(?i)(article|entry|post|story)[-_ ]?(body|content|text)"
                    + "|(body|main)[-_ ]?(text|content)"
                    + "|^article$|^entry$|^post$");

    /**
     * Removes balanced blocks of the given tag (any of
     * div/section/ul when tag is null) whose opening tag's class/id
     * matches classPattern (all blocks when null).
     */
    private static String removeBlocks(String html, String tag,
            Pattern classPattern) {
        String tags = tag != null ? tag : "div|section|ul";
        Matcher open = Pattern.compile(
                "<(" + tags + ")\\b[^>]*>", Pattern.CASE_INSENSITIVE)
                .matcher(html);
        StringBuilder out = new StringBuilder();
        int copied = 0;
        while (open.find()) {
            if (open.start() < copied) continue; // inside removed block
            if (classPattern != null
                    && !classPattern.matcher(open.group()).find()) {
                continue;
            }
            int end = blockEnd(html, open.group(1), open.end());
            if (end < 0) continue;
            out.append(html, copied, open.start()).append(' ');
            copied = end;
        }
        out.append(html, copied, html.length());
        return out.toString();
    }

    /** End index (exclusive) of the block opened before from, or -1. */
    private static int blockEnd(String html, String tag, int from) {
        Matcher m = Pattern.compile(
                "</?" + tag + "\\b[^>]*>", Pattern.CASE_INSENSITIVE)
                .matcher(html);
        m.region(from, html.length());
        int depth = 1;
        while (m.find()) {
            if (m.group().startsWith("</")) {
                if (--depth == 0) return m.end();
            } else if (!m.group().endsWith("/>")) {
                depth++;
            }
        }
        return -1;
    }

    /**
     * Best article region: <article>/<main> blocks and containers
     * with an article-body-like class/id, scored by usable
     * paragraph characters. Empty when nothing scores 150+ chars
     * (caller then scans the whole cleaned page).
     */
    private static String bestArticleRegion(String html) {
        String best = "";
        int bestScore = 149;
        Matcher open = Pattern.compile(
                "<(article|main|div|section)\\b[^>]*>",
                Pattern.CASE_INSENSITIVE).matcher(html);
        while (open.find()) {
            String name = open.group(1).toLowerCase(Locale.ROOT);
            boolean semantic = name.equals("article")
                    || name.equals("main");
            if (!semantic && !ARTICLE_CLASS.matcher(open.group())
                    .find()) {
                continue;
            }
            int end = blockEnd(html, name, open.end());
            if (end < 0) continue;
            String region = html.substring(open.end(), end);
            int score = 0;
            for (String p : usableParagraphs(region)) {
                score += p.length();
            }
            // Semantic containers win ties over class guesses.
            if (semantic) score += 50;
            if (score > bestScore) {
                bestScore = score;
                best = region;
            }
        }
        return best;
    }

    /** Paragraphs passing length, link-density and noise filters. */
    private static List<String> usableParagraphs(String html) {
        List<String> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Matcher m = Pattern.compile("<p\\b[^>]*>(.*?)</p>",
                Pattern.DOTALL | Pattern.CASE_INSENSITIVE).matcher(html);
        while (m.find()) {
            String inner = m.group(1);
            String text = cleanParagraph(stripTags(inner));
            if (text.length() < 30 || isBoilerplate(text)) continue;
            // Related-link / ranking blocks are mostly anchor text.
            int linkChars = 0;
            Matcher links = Pattern.compile("<a\\b[^>]*>(.*?)</a>",
                    Pattern.DOTALL | Pattern.CASE_INSENSITIVE)
                    .matcher(inner);
            while (links.find()) {
                linkChars += stripTags(links.group(1)).trim().length();
            }
            double density = (double) linkChars / text.length();
            if (density > 0.5
                    || (density > 0.35 && text.length() < 200)) {
                continue;
            }
            if (seen.add(text)) out.add(text);
        }
        return out;
    }

    /** Fallback text lines for bodies not marked up with <p>. */
    private static List<String> usableLines(String region) {
        String text = stripTags(region
                .replaceAll("(?i)</(div|li|td|h[1-6]|blockquote)>", "\n")
                .replaceAll("(?i)<br[^>]*>", "\n"));
        List<String> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (String line : text.split("\n")) {
            String p = line.trim();
            if (p.length() >= 30 && !isBoilerplate(p)
                    && seen.add(p)) {
                out.add(p);
            }
        }
        return out;
    }

    /** Drops boilerplate lines inside one paragraph, normalizes ws. */
    private static String cleanParagraph(String text) {
        StringBuilder sb = new StringBuilder();
        for (String line : text.split("\n")) {
            String p = line.trim().replaceAll("[ \\t\\u3000]{2,}", " ");
            if (p.isEmpty() || isBoilerplateLine(p)) continue;
            if (sb.length() > 0) sb.append('\n');
            sb.append(p);
        }
        return sb.toString().trim();
    }

    /** Whole-line nav/promo labels (exact or near-exact matches). */
    private static boolean isBoilerplateLine(String line) {
        if (line.length() <= 24 && BOILERPLATE_LINES.contains(line)) {
            return true;
        }
        return line.length() < 80 && BOILERPLATE_LINE_PATTERNS
                .matcher(line).find();
    }

    private static final Set<String> BOILERPLATE_LINES = new HashSet<>(
            java.util.Arrays.asList(
                    "朝刊記事", "紙面ビューアー", "社説", "English",
                    "さがす", "ヘルプ", "ログイン", "会員登録",
                    "マイページ", "トップ", "速報", "ランキング",
                    "関連記事", "おすすめ記事", "あわせて読みたい",
                    "新着クーポン", "クーポン", "広告", "PR",
                    "サイトマップ", "会社案内", "お問い合わせ",
                    "プライバシーポリシー", "利用規約", "利用規約等",
                    "English简体中文繁體中文"));

    private static final Pattern BOILERPLATE_LINE_PATTERNS =
            Pattern.compile("【[^】]*キャンペーン】|新着クーポン"
                    + "|クーポン一覧|お得なクーポン"
                    + "|^(関連記事|おすすめ|人気記事|注目記事|"
                    + "あわせて読みたい|こちらもおすすめ)"
                    + "|^[【\\[]\\s*(投稿あり|関連記事|関連|"
                    + "こちらも|あわせて読みたい|おすすめ記事|"
                    + "動画あり|写真あり|画像あり|PR|広告)\\s*[】\\]]"
                    + "|Copyright|All Rights Reserved"
                    + "|プライバシーポリシー|個人情報の取り扱い"
                    + "|この記事をシェア|SNSでシェア|フォローする$"
                    + "|^(ログイン|会員登録|無料会員|有料会員)"
                    + "|続きを読むには|会員限定記事"
                    // Feed teaser artifacts (5chまとめ / Gigazine):
                    // a lone 続きを読む link line and CDATA markers
                    // that leaked into cached bodies.
                    + "|^続きを読む(\\.\\.\\.|…)?$|^]]>$|^<!\\[CDATA\\[$");

    /**
     * Removes Yahoo page boilerplate (noscript/JavaScript notices) and
     * author-line noise from an article body. Applied at parse time and
     * to already-cached articles on load.
     */
    static String cleanBody(String body) {
        if (body == null || body.isEmpty()) return "";
        String text = body
                .replaceAll("Yahoo!ニュースのすべての機能を利用するためには、?"
                        + "\\s*JavaScriptの設定を有効にしてください。?", "")
                .replaceAll("JavaScriptの設定を変更する方法はこちら。?", "")
                .replaceAll("JavaScriptの設定を有効にしてください。?", "");
        StringBuilder sb = new StringBuilder();
        for (String paragraph : text.split("\n{2,}")) {
            // Also strip nav/promo lines glued into a cached
            // paragraph (older extractor kept whole chrome blocks).
            String p = cleanParagraph(paragraph);
            if (p.isEmpty() || isBoilerplate(p)) continue;
            if (sb.length() > 0) sb.append("\n\n");
            sb.append(p);
        }
        return sb.toString().trim();
    }

    private static boolean isBoilerplate(String text) {
        // GIGAZINE donation appeal appended to articles
        // (親愛なる読者…ご支援・寄付のお願い…).
        if (text.length() < 800
                && (text.contains("親愛なる読者")
                        || text.contains("寄付のお願い")
                        || text.contains("ご支援のお願い")
                        || (text.contains("GIGAZINE")
                                && (text.contains("寄付")
                                        || text.contains("支援を"))))) {
            return true;
        }
        if (text.contains("JavaScriptの設定")
                || text.contains("JavaScriptを有効")
                || text.contains("すべての機能を利用するためには")
                || text.contains("Cookieの設定を有効")
                || text.contains("ブラウザの設定でJavaScript")) {
            return true;
        }
        // Author line, e.g. "西山守桜美林大学准教授/コンサルタント"
        // + "フォロー12/18(金) 8:17（写真:…）".
        if (text.length() < 150
                && text.contains("フォロー")
                && Pattern.compile("\\d{1,2}/\\d{1,2}\\([日月火水木金土]\\)")
                        .matcher(text).find()) {
            return true;
        }
        // Embedded related-article link paragraphs publishers insert
        // mid-body, e.g. 【投稿あり】「…」…氏の… (女性自身 via
        // Yahoo), 【関連記事】…, ▶あわせて読みたい：…. The marker
        // label plus a headline, never article prose; length-capped
        // so a real paragraph merely mentioning the label survives.
        if (text.length() < 200
                && RELATED_LINK_PATTERNS.matcher(text).find()) {
            return true;
        }
        // Short promo/subscription paragraphs publishers append
        // around the body (coupons, campaigns, tie-ups, sign-ups).
        // Length-capped so real articles about campaigns survive.
        return text.length() < 200 && PROMO_PATTERNS.matcher(text).find();
    }

    private static final Pattern RELATED_LINK_PATTERNS = Pattern.compile(
            "^\\s*(?:[【\\[＜<]\\s*(?:投稿あり|関連記事|関連|"
                    + "こちらも(?:おすすめ|読みたい)?|あわせて読みたい|"
                    + "おすすめ記事|おすすめ|人気記事|注目記事|"
                    + "動画あり|写真あり|画像あり|PR|広告)\\s*[】\\]＞>]"
                    + "|[▶►※]\\s*(?:関連記事|こちらもおすすめ|"
                    + "あわせて読みたい|おすすめ記事|人気記事)"
                    + "|(?:関連記事|こちらもおすすめ|あわせて読みたい|"
                    + "おすすめ記事|人気記事|注目記事)\\s*[：:])");

    private static final Pattern PROMO_PATTERNS = Pattern.compile(
            "クーポン|タイアップ|お年玉キャンペーン"
                    + "|キャンペーン[^。]{0,30}(プレゼント|当たる|応募|"
                    + "を[0-9０-９]+人に|開催中)"
                    + "|月額[^。]{0,20}読み放題|読み放題プラン"
                    + "|有料会員(登録|限定)|会員登録(はこちら|すると)"
                    + "|Google検索で[^。]{0,30}優先的に表示"
                    + "|検索でお気に入り|詳しくはこちら[）)]?$"
                    + "|国内外約[0-9０-９]+の拠点"
                    + "|最新の情報を是非ご覧ください"
                    + "|会社案内サイト|グループ会社概要"
                    + "|Copyright|All Rights Reserved");

    /**
     * Total comment count as shown on the original pages (parent +
     * reply comments), or 0. Patterns are tried in priority order and
     * the first hit wins: a bare "commentCount" elsewhere on the page
     * usually belongs to a related article, not this one.
     */
    static int extractCommentCount(String html) {
        String[] patterns = {
            "\"parentAndReplyCommentTotalCount\"\\s*:\\s*(\\d+)",
            "コメント(?:<!-- -->)?\\s*([0-9,]+)\\s*(?:<!-- -->)?件",
            "([0-9,]+)\\s*件のコメント",
            "ヤフコメ\\s*[（(]?\\s*([0-9,]+)\\s*件",
            "コメント\\s*[（(]\\s*([0-9,]+)\\s*[）)]",
        };
        for (String pattern : patterns) {
            Matcher m = Pattern.compile(pattern).matcher(html);
            if (m.find()) {
                try {
                    return Integer.parseInt(m.group(1).replace(",", ""));
                } catch (NumberFormatException ignored) {
                }
            }
        }
        return 0;
    }

    /**
     * Extracts comments from a comments page. Tries, in order: embedded
     * JSON state (__NEXT_DATA__ and similar), JSON string fields, and
     * comment-class HTML paragraphs. Best-effort by design.
     */
    static List<JSONObject> extractComments(String html,
                                           String articleId) {
        List<JSONObject> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        // 1) window.__PRELOADED_STATE__ -> commentFull.userCommentList
        //    (the actual comment page structure; verified live).
        JSONObject state = preloadedState(html);
        if (state != null) {
            JSONObject full = state.optJSONObject("commentFull");
            JSONArray list = full == null
                    ? null : full.optJSONArray("userCommentList");
            if (list != null) {
                for (int i = 0; i < list.length(); i++) {
                    JSONObject c = list.optJSONObject(i);
                    if (c == null) continue;
                    if (!articleId.isEmpty()
                            && !articleId.equals(
                                    c.optString("commentArticleId"))) {
                        continue; // another article's comment
                    }
                    JSONObject reply = c.optJSONObject("reply");
                    addComment(out, seen, c.optString("name"),
                            c.optString("postDate"),
                            stripTags(c.optString("text")).trim(),
                            c.optInt("empathyCount", 0),
                            c.optInt("insightCount", 0),
                            c.optInt("negativeCount", 0),
                            reply == null ? 0
                                    : reply.optInt("totalResults", 0),
                            c.optString("commentId"),
                            c.optString("permalink"),
                            c.optString("commentArticleId"));
                }
            }
            // State present: never fall through to the loose
            // fallbacks, which would also collect commentRanking /
            // related-article comments from the same page.
            return out;
        }
        // 2) Other embedded JSON state.
        Matcher scripts = Pattern.compile(
                "<script[^>]*>(?:window\\.__PRELOADED_STATE__\\s*=\\s*)?"
                        + "(\\{.*\\})\\s*;?\\s*</script>", Pattern.DOTALL)
                .matcher(html);
        while (scripts.find() && out.size() < 100) {
            try {
                JSONObject json = new JSONObject(scripts.group(1));
                collectComments(json, out, seen, 0, articleId);
            } catch (Exception ignored) {
            }
        }
        if (!out.isEmpty()) return out;
        // 3) JSON string fields anywhere in the page.
        Matcher fields = Pattern.compile(
                "\"(?:comment|commentBody|commentText)\"\\s*:\\s*"
                        + "\"((?:\\\\.|[^\"\\\\]){5,2000})\"").matcher(html);
        while (fields.find() && out.size() < 100) {
            addComment(out, seen, "", "", decodeJsonString(fields.group(1)),
                    0, 0, 0, 0);
        }
        if (!out.isEmpty()) return out;
        // 4) HTML paragraphs whose class mentions comments.
        Matcher paras = Pattern.compile(
                "<p[^>]*class=\"[^\"]*[Cc]omment[^\"]*\"[^>]*>(.*?)</p>",
                Pattern.DOTALL).matcher(html);
        while (paras.find() && out.size() < 100) {
            String text = stripTags(paras.group(1)).trim();
            if (text.length() >= 5) {
                addComment(out, seen, "", "", text, 0, 0, 0, 0);
            }
        }
        return out;
    }

    /** Parses window.__PRELOADED_STATE__ = {...}; from a page, or null. */
    private static JSONObject preloadedState(String html) {
        int marker = html.indexOf("__PRELOADED_STATE__");
        if (marker < 0) return null;
        int start = html.indexOf('{', marker);
        int end = html.indexOf("</script>", start);
        if (start < 0 || end < 0) return null;
        String json = html.substring(start, end).trim();
        if (json.endsWith(";")) json = json.substring(0, json.length() - 1);
        try {
            return new JSONObject(json);
        } catch (Exception e) {
            return null;
        }
    }

    /** Recursively collects comment-like objects from embedded JSON. */
    private static void collectComments(Object node, List<JSONObject> out,
                                        Set<String> seen, int depth,
                                        String articleId) {
        if (depth > 12 || out.size() >= 100) return;
        if (node instanceof JSONArray) {
            JSONArray array = (JSONArray) node;
            for (int i = 0; i < array.length(); i++) {
                collectComments(array.opt(i), out, seen, depth + 1, articleId);
            }
            return;
        }
        if (!(node instanceof JSONObject)) return;
        JSONObject obj = (JSONObject) node;
        String text = firstString(obj,
                "comment", "commentBody", "commentText", "body", "text");
        String ownerId = obj.optString("commentArticleId");
        boolean commentLike = text.length() >= 5
                && (articleId.isEmpty() || ownerId.isEmpty()
                    || articleId.equals(ownerId))
                && (hasAny(obj, "userName", "nickname", "authorName",
                        "displayName", "user", "author")
                    || hasAny(obj, "goodCount", "agreeCount", "likeCount",
                        "positiveCount", "replyCount", "reactions",
                        "empathyCount")
                    || hasAny(obj, "postedAt", "createdAt", "commentedAt",
                        "postDate"));
        if (commentLike) {
            String name = firstString(obj, "userName", "nickname",
                    "authorName", "displayName", "name");
            if (name.isEmpty()) {
                JSONObject user = obj.optJSONObject("user");
                if (user == null) user = obj.optJSONObject("author");
                if (user != null) {
                    name = firstString(user, "name", "nickname",
                            "displayName", "userName");
                }
            }
            String time = firstString(obj, "postDate", "postedAt",
                    "createdAt", "commentedAt", "time", "date");
            addComment(out, seen, name, formatTime(time),
                    stripTags(text).trim(),
                    firstInt(obj, "empathyCount", "goodCount",
                            "agreeCount", "likeCount", "positiveCount"),
                    firstInt(obj, "insightCount"),
                    firstInt(obj, "badCount", "disagreeCount",
                            "negativeCount"),
                    firstInt(obj, "replyCount", "repliesCount"),
                    obj.optString("commentId"),
                    obj.optString("permalink"), ownerId);
        }
        Iterator<String> keys = obj.keys();
        while (keys.hasNext()) {
            collectComments(obj.opt(keys.next()), out, seen, depth + 1,
                    articleId);
        }
    }

    private static void addComment(List<JSONObject> out, Set<String> seen,
                                   String name, String time, String text,
                                   int good, int insight, int bad,
                                   int reply) {
        addComment(out, seen, name, time, text, good, insight, bad,
                reply, "", "", "");
    }

    private static void addComment(List<JSONObject> out, Set<String> seen,
                                   String name, String time, String text,
                                   int good, int insight, int bad,
                                   int reply, String id,
                                   String permalink, String articleId) {
        text = text == null ? "" : text.trim();
        if (text.length() < 5) return;
        if (text.contains("ヤフコメポリシー")
                || text.contains("コメントを削除しますか")) return;
        if (!seen.add(name + "\n" + text)) return;
        try {
            JSONObject c = new JSONObject();
            c.put("name", name == null ? "" : name);
            c.put("time", time == null ? "" : time);
            c.put("text", text);
            c.put("good", good);
            c.put("insight", insight);
            c.put("bad", bad);
            c.put("reply", reply);
            c.put("id", id == null ? "" : id);
            c.put("permalink", permalink == null ? "" : permalink);
            c.put("aid", articleId == null ? "" : articleId);
            out.add(c);
        } catch (Exception ignored) {
        }
    }

    private static boolean hasAny(JSONObject obj, String... keys) {
        for (String key : keys) if (obj.has(key)) return true;
        return false;
    }

    private static String firstString(JSONObject obj, String... keys) {
        for (String key : keys) {
            String value = obj.optString(key, "");
            if (!value.isEmpty()) return value;
        }
        return "";
    }

    private static int firstInt(JSONObject obj, String... keys) {
        for (String key : keys) {
            if (obj.has(key)) return obj.optInt(key, 0);
        }
        return 0;
    }

    /** Epoch/ISO timestamps become "M/d HH:mm"; relative text passes through. */
    private static String formatTime(String time) {
        if (time == null || time.isEmpty()) return "";
        try {
            long epoch = Long.parseLong(time);
            if (epoch < 10_000_000_000L) epoch *= 1000;
            return new SimpleDateFormat("M/d HH:mm", Locale.JAPAN)
                    .format(new java.util.Date(epoch));
        } catch (NumberFormatException ignored) {
        }
        Matcher iso = Pattern.compile(
                "(\\d{4})-(\\d{2})-(\\d{2})[T ](\\d{2}):(\\d{2})")
                .matcher(time);
        if (iso.find()) {
            return Integer.parseInt(iso.group(2)) + "/"
                    + Integer.parseInt(iso.group(3)) + " "
                    + iso.group(4) + ":" + iso.group(5);
        }
        return time.length() <= 20 ? time : "";
    }

    private static void pruneImages(Context context, JSONArray articles) {
        // Downgrade: the newer store's images are not ours to
        // prune (its references are invisible to this version).
        if (newerSchemaStorePresent(context)) return;
        // A straggler enrich may still be downloading into
        // this directory; give it a bounded chance to land
        // (batch-invalidated stragglers abort before rename,
        // so they cannot recreate files after this prune).
        // Throttle check first: listing + stat-ing every
        // cached image (thousands) on every refresh just to
        // decide "not yet" was the waste. The stamp is a
        // file mtime so it survives process death between
        // background job runs. Cap enforcement can lag by
        // up to the throttle window; per-refresh downloads
        // are a few MB at most against a 256MB soft cap.
        File pruneStamp = new File(dir(context), "prune-stamp");
        long pruneNow = System.currentTimeMillis();
        if (pruneNow - saneTimestamp(
                        pruneStamp.lastModified(), pruneNow)
                < 6L * 60 * 60 * 1000) {
            return;
        }
        awaitParallelStragglers(5_000);
        File imgDir = new File(dir(context), "img");
        File[] files = imgDir.listFiles();
        if (files == null) return;
        long totalBytes = 0;
        for (File file : files) {
            if (file.isFile()) totalBytes += file.length();
        }
        // Referenced name -> re-downloadable from a stored URL
        // (rssImage / post URLs / regenerated radar). The cap
        // below prefers deleting recoverable files and clears
        // their references, so a pruned image is re-fetched on
        // the next refresh instead of being permanently
        // missing behind a dangling file name.
        java.util.Map<String, Boolean> keep =
                new java.util.HashMap<>();
        for (int i = 0; i < articles.length(); i++) {
            JSONObject o = articles.optJSONObject(i);
            if (o == null) continue;
            if (!o.optString("image").isEmpty()) {
                boolean recoverable =
                        !o.optString("rssImage").isEmpty()
                                || o.optBoolean("weatherRadar",
                                        false);
                keep.merge(o.optString("image"), recoverable,
                        (a, b) -> a || b);
            }
            // Togetter post avatars/photos share the image cache.
            JSONArray posts = o.optJSONArray("posts");
            if (posts == null) continue;
            for (int j = 0; j < posts.length(); j++) {
                JSONObject post = posts.optJSONObject(j);
                if (post == null) continue;
                if (!post.optString("avatar").isEmpty()) {
                    keep.merge(post.optString("avatar"),
                            !post.optString("avatarUrl").isEmpty(),
                            (a, b) -> a || b);
                }
                if (!post.optString("image").isEmpty()) {
                    keep.merge(post.optString("image"),
                            !post.optString("imageUrl").isEmpty(),
                            (a, b) -> a || b);
                }
                if (!post.optString("cardImage").isEmpty()) {
                    keep.merge(post.optString("cardImage"),
                            !post.optString("cardImageUrl")
                                    .isEmpty(),
                            (a, b) -> a || b);
                }
                JSONArray images = post.optJSONArray("images");
                JSONArray urls = post.optJSONArray("imageUrls");
                if (images != null) {
                    for (int k = 0; k < images.length(); k++) {
                        if (!images.optString(k).isEmpty()) {
                            boolean recoverable = urls != null
                                    && !urls.optString(k)
                                            .isEmpty();
                            keep.merge(images.optString(k),
                                    recoverable, (a, b) -> a || b);
                        }
                    }
                }
            }
        }
        // The caller passes only the just-refreshed category
        // now, so references from other categories are found
        // by scanning their store files' raw bytes for image
        // file names (sha1 names, unique; no JSON parse or
        // decrypt). Scanned references count as
        // non-recoverable, so the cap deletes them last.
        java.util.Set<String> unreferenced = new HashSet<>();
        for (File file : files) {
            if (file.isFile()
                    && !keep.containsKey(file.getName())) {
                unreferenced.add(file.getName());
            }
        }
        if (!unreferenced.isEmpty()) {
            List<File> scan = new ArrayList<>();
            File[] storeFiles = storeDir(context).listFiles();
            if (storeFiles != null) {
                for (File file : storeFiles) {
                    if (file.getName().startsWith("cat-")
                            && file.getName().endsWith(".json")) {
                        scan.add(file);
                    }
                }
            }
            if (legacyStoreFile(context).exists()) {
                scan.add(legacyStoreFile(context));
            }
            // One regex pass per file extracting every
            // sha1 image name, instead of a contains() scan
            // of the whole store text per unreferenced file
            // (O(files x store bytes)).
            Pattern imageName = Pattern.compile(
                    "[0-9a-f]{40}\\.img");
            for (File file : scan) {
                if (unreferenced.isEmpty()) break;
                try {
                    String text = new String(
                            readAll(new FileInputStream(file)),
                            StandardCharsets.ISO_8859_1);
                    Matcher m = imageName.matcher(text);
                    while (m.find()
                            && !unreferenced.isEmpty()) {
                        if (unreferenced.remove(m.group())) {
                            keep.put(m.group(), false);
                        }
                    }
                } catch (Exception ignored) {
                }
            }
        }
        long now = System.currentTimeMillis();
        long keptBytes = 0;
        List<File> keptFiles = new ArrayList<>();
        for (File file : files) {
            if (keep.containsKey(file.getName())) {
                keptBytes += file.length();
                keptFiles.add(file);
                continue;
            }
            // A parallel enrich may have just downloaded this
            // image before its article merges into the store;
            // deleting it would pin a permanent missing image.
            // Future-dated mtimes (clock moved back) do not
            // earn the grace period forever.
            long age = now - saneTimestamp(
                    file.lastModified(), now);
            if (age < 10 * 60_000L) continue;
            file.delete();
        }
        // Total image cache cap: re-downloadable referenced
        // files go first (oldest first), then the rest oldest
        // first. References to deleted files are cleared and
        // persisted so the next refresh re-fetches them.
        long cap = 256L * 1024 * 1024;
        if (keptBytes > cap) {
            keptFiles.sort((a, b) -> {
                boolean ra = Boolean.TRUE.equals(
                        keep.get(a.getName()));
                boolean rb = Boolean.TRUE.equals(
                        keep.get(b.getName()));
                if (ra != rb) return ra ? -1 : 1;
                return Long.compare(a.lastModified(),
                        b.lastModified());
            });
            java.util.Set<String> deleted = new HashSet<>();
            for (File file : keptFiles) {
                if (keptBytes <= cap) break;
                keptBytes -= file.length();
                if (file.delete()) deleted.add(file.getName());
            }
            if (!deleted.isEmpty()) {
                clearImageReferences(articles, deleted);
                persistClearedImageReferences(context, deleted);
            }
        }
        try {
            if (!pruneStamp.exists()) {
                pruneStamp.createNewFile();
            }
            pruneStamp.setLastModified(
                    System.currentTimeMillis());
        } catch (Exception ignored) {
        }
    }

    /** Clears references to deleted image files in place. */
    private static boolean clearImageReferences(
            JSONArray articles, java.util.Set<String> deleted) {
        boolean changed = false;
        if (articles == null) return false;
        for (int i = 0; i < articles.length(); i++) {
            JSONObject o = articles.optJSONObject(i);
            if (o == null) continue;
            try {
                if (deleted.contains(o.optString("image"))) {
                    o.put("image", "");
                    changed = true;
                }
                JSONArray posts = o.optJSONArray("posts");
                if (posts == null) continue;
                for (int j = 0; j < posts.length(); j++) {
                    JSONObject post = posts.optJSONObject(j);
                    if (post == null) continue;
                    for (String key : new String[] {
                            "avatar", "image", "cardImage"}) {
                        if (deleted.contains(
                                post.optString(key))) {
                            post.put(key, "");
                            changed = true;
                        }
                    }
                    JSONArray images =
                            post.optJSONArray("images");
                    if (images != null) {
                        for (int k = 0; k < images.length();
                                k++) {
                            if (deleted.contains(
                                    images.optString(k))) {
                                images.put(k, "");
                                changed = true;
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
            }
        }
        return changed;
    }

    /**
     * Persists reference clearing against the freshest store
     * (not the caller's snapshot), so categories refreshed
     * since the prune started are preserved.
     */
    private static void persistClearedImageReferences(
            Context context, java.util.Set<String> deleted) {
        synchronized (NewsStore.class) {
            try {
                JSONObject root = loadRoot(context);
                JSONArray stored = root.optJSONArray("articles");
                if (stored != null && clearImageReferences(
                        stored, deleted)) {
                    writeStore(context, stored,
                            fetchedAtByCategory(root));
                }
            } catch (Exception ignored) {
            }
        }
    }

    private static String tag(String block, String name) {
        Matcher m = Pattern.compile(
                "<" + name + ">(?:<!\\[CDATA\\[)?(.*?)(?:]]>)?</" + name + ">",
                Pattern.DOTALL).matcher(block);
        return m.find() ? m.group(1).trim() : "";
    }

    private static String meta(String html, String property) {
        Matcher m = Pattern.compile(
                "<meta[^>]+property=[\"']" + Pattern.quote(property)
                        + "[\"'][^>]+content=[\"']([^\"']+)[\"']",
                Pattern.CASE_INSENSITIVE).matcher(html);
        if (m.find()) return unescape(m.group(1));
        m = Pattern.compile(
                "<meta[^>]+content=[\"']([^\"']+)[\"'][^>]+property=[\"']"
                        + Pattern.quote(property) + "[\"']",
                Pattern.CASE_INSENSITIVE).matcher(html);
        return m.find() ? unescape(m.group(1)) : "";
    }

    private static String stripTags(String html) {
        return unescape(html.replaceAll("<br[^>]*>", "\n")
                .replaceAll("<[^>]+>", ""));
    }

    static String unescape(String text) {
        String out = text.replace("&amp;", "&").replace("&lt;", "<")
                .replace("&gt;", ">").replace("&quot;", "\"")
                .replace("&#39;", "'").replace("&apos;", "'")
                .replace("&nbsp;", " ")
                .replace("&mdash;", "—").replace("&ndash;", "–")
                .replace("&hellip;", "…").replace("&middot;", "·")
                .replace("&bull;", "•").replace("&laquo;", "«")
                .replace("&raquo;", "»").replace("&copy;", "©")
                .replace("&reg;", "®").replace("&trade;", "™")
                .replace("&deg;", "°").replace("&plusmn;", "±")
                .replace("&times;", "×").replace("&divide;", "÷")
                .replace("&minus;", "−").replace("&infin;", "∞")
                .replace("&ne;", "≠").replace("&le;", "≤")
                .replace("&ge;", "≥").replace("&yen;", "¥")
                .replace("&euro;", "€").replace("&pound;", "£")
                .replace("&cent;", "¢").replace("&sect;", "§")
                .replace("&para;", "¶").replace("&dagger;", "†")
                .replace("&permil;", "‰").replace("&prime;", "′")
                .replace("&Prime;", "″").replace("&lsaquo;", "‹")
                .replace("&rsaquo;", "›").replace("&ldquo;", "“")
                .replace("&rdquo;", "”").replace("&lsquo;", "‘")
                .replace("&rsquo;", "’");
        // RDF feeds (まとめ) encode Japanese as numeric
        // character references (&#x65E5; / &#26085;).
        Matcher hex = Pattern.compile("&#x([0-9a-fA-F]+);",
                Pattern.CASE_INSENSITIVE).matcher(out);
        StringBuilder sb = new StringBuilder();
        while (hex.find()) {
            hex.appendReplacement(sb, Matcher.quoteReplacement(
                    numericEntity(hex.group(1), 16,
                            hex.group(0))));
        }
        hex.appendTail(sb);
        Matcher dec = Pattern.compile("&#(\\d+);").matcher(sb.toString());
        StringBuilder sb2 = new StringBuilder();
        while (dec.find()) {
            dec.appendReplacement(sb2, Matcher.quoteReplacement(
                    numericEntity(dec.group(1), 10,
                            dec.group(0))));
        }
        dec.appendTail(sb2);
        return sb2.toString();
    }

    /**
     * One numeric character reference body -> its string.
     * Overflow-safe (digit count capped before parsing, so
     * &#999999999999; cannot throw), astral code points use
     * Character.toChars instead of truncating to char, and
     * invalid values (0, surrogates, above U+10FFFF) become
     * U+FFFD. Overlong digit strings stay literal.
     */
    static String numericEntity(String digits, int radix,
            String literal) {
        // U+10FFFF is 6 hex / 7 decimal digits; anything
        // longer (beyond leading zeros) is not a code point.
        String trimmed = digits.replaceFirst("^0+(?!$)", "");
        if (trimmed.length() > (radix == 16 ? 6 : 7)) {
            return literal;
        }
        long codePoint;
        try {
            codePoint = Long.parseLong(trimmed, radix);
        } catch (NumberFormatException e) {
            return literal;
        }
        if (codePoint <= 0 || codePoint > 0x10FFFF
                || (codePoint >= 0xD800
                        && codePoint <= 0xDFFF)) {
            return "\uFFFD";
        }
        return new String(Character.toChars((int) codePoint));
    }

    /** Decodes a JSON string body (escapes included) via the JSON parser. */
    private static String decodeJsonString(String body) {
        try {
            return new JSONObject("{\"v\":\"" + body + "\"}")
                    .optString("v", body);
        } catch (Exception e) {
            return body.replace("\\n", "\n").replace("\\\"", "\"")
                    .replace("\\\\", "\\");
        }
    }

    private static String sha1(String text) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-1");
        byte[] hash = digest.digest(text.getBytes(StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        for (byte b : hash) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private static String fetchText(String url) throws Exception {
        return decodeText(fetchBytes(url, 4 * 1024 * 1024));
    }

    // ---- conditional feed requests (ETag / Last-Modified) ----
    // Feed/list endpoints (RSS, ranking and index pages,
    // public JSON lists) are re-fetched every sync cycle
    // even when unchanged; the NHK editorial index alone
    // is ~107KB per cycle. The last response body plus its
    // validators are kept in news/feedcache/<hash>.json
    // (public feed content, same plaintext treatment as
    // article bodies in the store; no auth or cookies are
    // involved, so redirect following stays as fetchBytes
    // always did and the authenticated helpers with their
    // redirect guards are untouched). A 304 reuses the
    // cached body and the refresh proceeds exactly as with
    // a fresh download; servers without validators simply
    // never store a cache and behave as before. Article,
    // comment and image fetches stay unconditional.
    private static File feedCacheFile(Context context,
            String url) {
        File dir = new File(dir(context), "feedcache");
        return new File(dir,
                sha256Hex(url).substring(0, 32) + ".json");
    }

    /** True when a stored feed cache may be revalidated. */
    static boolean feedCacheUsable(String cachedUrl, String url,
            String etag, String lastModified, String body) {
        return url != null && url.equals(cachedUrl)
                && body != null && !body.isEmpty()
                && ((etag != null && !etag.isEmpty())
                        || (lastModified != null
                                && !lastModified.isEmpty()));
    }

    /**
     * True when a feed response may be stored for later
     * revalidation: it must carry a validator, and
     * Cache-Control: no-store forbids storage outright.
     * no-cache only demands revalidation before use, which
     * the conditional request always does, so it stores.
     */
    static boolean shouldStoreFeedCache(String cacheControl,
            String etag, String lastModified) {
        if ((etag == null || etag.isEmpty())
                && (lastModified == null
                        || lastModified.isEmpty())) {
            return false;
        }
        if (cacheControl != null) {
            for (String token : cacheControl.toLowerCase(
                    Locale.ROOT).split(",")) {
                if (token.trim().equals("no-store")) return false;
            }
        }
        return true;
    }

    /** 304 only counts when validators were actually sent. */
    static boolean isNotModifiedResponse(int status,
            boolean validatorsSent) {
        return status == 304 && validatorsSent;
    }

    private static JSONObject loadFeedCache(Context context,
            String url) {
        try {
            File file = feedCacheFile(context, url);
            if (!file.exists() || file.length() == 0
                    || file.length() > 8L * 1024 * 1024) {
                return null;
            }
            JSONObject cached = new JSONObject(new String(
                    readAll(new FileInputStream(file)),
                    StandardCharsets.UTF_8));
            return feedCacheUsable(cached.optString("url"), url,
                    cached.optString("etag"),
                    cached.optString("lastModified"),
                    cached.optString("body")) ? cached : null;
        } catch (Throwable e) {
            return null;
        }
    }

    private static void storeFeedCache(Context context,
            String url, FetchResponse response, String body,
            JSONObject previous) {
        File file = feedCacheFile(context, url);
        try {
            if (!shouldStoreFeedCache(response.cacheControl,
                    response.etag, response.lastModified)
                    || body.isEmpty()) {
                // No validator on the fresh copy: drop any
                // older cache so its stale validators are
                // never sent against this newer body.
                file.delete();
                new File(file.getPath() + ".bak").delete();
                return;
            }
            if (previous != null
                    && body.equals(previous.optString("body"))
                    && (response.etag == null ? ""
                            : response.etag).equals(
                                    previous.optString("etag"))
                    && (response.lastModified == null ? ""
                            : response.lastModified).equals(
                                    previous.optString(
                                            "lastModified"))) {
                return; // identical cache already on disk
            }
            JSONObject cached = new JSONObject();
            cached.put("url", url);
            cached.put("etag", response.etag == null
                    ? "" : response.etag);
            cached.put("lastModified",
                    response.lastModified == null
                            ? "" : response.lastModified);
            cached.put("body", body);
            atomicReplace(file, cached.toString()
                    .getBytes(StandardCharsets.UTF_8));
        } catch (Exception ignored) {
            // Cache is an optimization; a failed write just
            // means the next cycle downloads in full.
        }
    }

    /**
     * Feed/list GET with ETag / Last-Modified revalidation:
     * 304 returns the cached body without downloading it
     * again. Any cache problem degrades to a plain fetch.
     */
    private static String fetchFeedText(Context context,
            String url) throws Exception {
        JSONObject cached = loadFeedCache(context, url);
        String etag = cached == null ? ""
                : cached.optString("etag");
        String lastModified = cached == null ? ""
                : cached.optString("lastModified");
        FetchResponse response = fetchBytesConditional(url,
                4 * 1024 * 1024, etag, lastModified);
        if (response.notModified) {
            if (cached != null) return cached.optString("body");
            // 304 with nothing cached (validators were not
            // sent, so this is a misbehaving server): fetch
            // once more unconditionally.
            response = fetchBytesConditional(url,
                    4 * 1024 * 1024, "", "");
        }
        String text = decodeText(response.bytes);
        storeFeedCache(context, url, response, text, cached);
        return text;
    }

    /**
     * Decodes a fetched page/feed honoring its declared charset.
     * livedoor-blog matome pages (jin115, itainews) are EUC-JP;
     * decoding them as UTF-8 garbled the whole thread body.
     * The declaration (XML encoding= / meta charset=) is ASCII
     * in every supported encoding, so sniff the head as ASCII.
     */
    static String decodeText(byte[] bytes) {
        if (bytes == null) return "";
        if (bytes.length >= 3
                && (bytes[0] & 0xFF) == 0xEF
                && (bytes[1] & 0xFF) == 0xBB
                && (bytes[2] & 0xFF) == 0xBF) {
            return new String(bytes, 3, bytes.length - 3,
                    StandardCharsets.UTF_8);
        }
        if (bytes.length >= 2
                && (bytes[0] & 0xFF) == 0xFF
                && (bytes[1] & 0xFF) == 0xFE) {
            return new String(bytes,
                    java.nio.charset.StandardCharsets.UTF_16LE);
        }
        if (bytes.length >= 2
                && (bytes[0] & 0xFF) == 0xFE
                && (bytes[1] & 0xFF) == 0xFF) {
            return new String(bytes,
                    java.nio.charset.StandardCharsets.UTF_16BE);
        }
        int head = Math.min(bytes.length, 8192);
        String ascii = new String(bytes, 0, head,
                StandardCharsets.US_ASCII).toLowerCase(Locale.ROOT);
        Matcher m = Pattern.compile(
                "(?:charset|encoding)\\s*=\\s*[\"']?([a-z0-9._-]+)")
                .matcher(ascii);
        String charset = m.find() ? m.group(1) : "utf-8";
        if (charset.equals("x-sjis") || charset.equals("sjis")
                || charset.equals("shift-jis")) {
            charset = "Shift_JIS";
        }
        try {
            return new String(bytes,
                    java.nio.charset.Charset.forName(charset));
        } catch (Exception e) {
            return new String(bytes, StandardCharsets.UTF_8);
        }
    }

    static boolean isRetryableStatus(int status) {
        return status == 408 || status == 429 || status >= 500;
    }

    static long retryBackoffMs(int attempt) {
        return 800L << attempt; // 800ms, 1.6s between 3 attempts
    }

    /**
     * GET with retries: transient Yahoo/network failures (timeout,
     * 429, 5xx, truncated body) used to fail the whole refresh or
     * silently parse a cut-off page. Non-retryable 4xx fail fast.
     */
    // Whole-fetch deadline (retries included), Kakuyomu parity:
    // readTimeout alone resets on every chunk, so a slow-drip
    // server could hold a refresh (and the store lock behind
    // it) for hours under the byte cap.
    static final long FETCH_DEADLINE_MS = 30_000;

    /** One GET outcome: body + validators, or notModified. */
    private static final class FetchResponse {
        byte[] bytes;
        String etag;
        String lastModified;
        String cacheControl;
        boolean notModified;
    }

    private static byte[] fetchBytes(String url, int maxBytes)
            throws Exception {
        return fetchBytesConditional(url, maxBytes, "", "").bytes;
    }

    private static FetchResponse fetchBytesConditional(String url,
            int maxBytes, String etag, String lastModified)
            throws Exception {
        checkParallelTaskLive();
        // Cleartext is blocked by the manifest; upgrade so
        // http-only image/feed URLs still work over https.
        if (url != null && url.startsWith("http://")) {
            url = "https://" + url.substring(7);
        }
        Exception last = null;
        long retryAfterMs = 0;
        long deadline = System.currentTimeMillis()
                + FETCH_DEADLINE_MS;
        for (int attempt = 0; attempt < FETCH_ATTEMPTS; attempt++) {
            checkParallelTaskLive();
            long remaining = deadline - System.currentTimeMillis();
            if (remaining <= 0) break;
            if (attempt > 0) {
                Thread.sleep(Math.min(Math.max(
                        retryBackoffMs(attempt - 1),
                        retryAfterMs), remaining));
            }
            if (fetchCancelled()) {
                throw new java.io.IOException("cancelled");
            }
            HttpURLConnection conn = (HttpURLConnection)
                    new URL(url).openConnection();
            conn.setRequestProperty("User-Agent", UA);
            boolean validatorsSent = false;
            if (etag != null && !etag.isEmpty()) {
                conn.setRequestProperty("If-None-Match", etag);
                validatorsSent = true;
            }
            if (lastModified != null && !lastModified.isEmpty()) {
                conn.setRequestProperty("If-Modified-Since",
                        lastModified);
                validatorsSent = true;
            }
            conn.setConnectTimeout(
                    (int) Math.min(10000, remaining));
            conn.setReadTimeout(
                    (int) Math.min(15000, remaining));
            conn.setInstanceFollowRedirects(true);
            boolean fullyRead = false;
            try {
                int status = conn.getResponseCode();
                if (status == 429) {
                    String retryAfter =
                            conn.getHeaderField("Retry-After");
                    try {
                        retryAfterMs = Math.min(10_000L,
                                Long.parseLong(retryAfter.trim())
                                        * 1000L);
                    } catch (Exception ignored) {
                        retryAfterMs = 0;
                    }
                }
                if (isNotModifiedResponse(status,
                        validatorsSent)) {
                    // Unchanged: no body follows, and the
                    // connection stays reusable.
                    FetchResponse response = new FetchResponse();
                    response.notModified = true;
                    fullyRead = true;
                    return response;
                }
                if (status < 200 || status >= 300) {
                    java.io.IOException e = new java.io.IOException(
                            "HTTP " + status + " " + url);
                    if (!isRetryableStatus(status)) throw e;
                    last = e;
                    continue;
                }
                long expected = conn.getContentLengthLong();
                byte[] bytes;
                try (InputStream in = conn.getInputStream()) {
                    bytes = readAll(in, maxBytes, deadline);
                }
                if (expected > 0 && bytes.length < expected) {
                    last = new java.io.IOException("truncated "
                            + bytes.length + "/" + expected);
                    continue;
                }
                fullyRead = true;
                FetchResponse response = new FetchResponse();
                response.bytes = bytes;
                response.etag = conn.getHeaderField("ETag");
                response.lastModified =
                        conn.getHeaderField("Last-Modified");
                response.cacheControl =
                        conn.getHeaderField("Cache-Control");
                return response;
            } catch (java.net.MalformedURLException e) {
                throw e; // bad/relative URL: retrying cannot help
            } catch (java.io.IOException e) {
                if (e.getMessage() != null
                        && (e.getMessage().startsWith("response over")
                        || e.getMessage().startsWith("cancelled")
                        || (e.getMessage().startsWith("HTTP ")
                        && !isRetryableStatus(Integer.parseInt(
                                e.getMessage().substring(5, 8)))))) {
                    throw e;
                }
                last = e;
            } finally {
                // Fully-read body: keep the connection in
                // the keep-alive pool (enrich fetches hit
                // the same hosts hundreds of times per
                // cycle; disconnect forced a TLS handshake
                // per request). Errors/partial reads still
                // disconnect so a poisoned socket is dropped.
                if (!fullyRead) conn.disconnect();
            }
        }
        throw last != null ? last
                : new java.io.IOException("fetch failed " + url);
    }

    private static byte[] readAll(InputStream in) throws Exception {
        return readAll(in, Integer.MAX_VALUE);
    }

    static byte[] readAll(InputStream in, int maxBytes) throws Exception {
        return readAll(in, maxBytes,
                System.currentTimeMillis() + FETCH_DEADLINE_MS);
    }

    static byte[] readAll(InputStream in, int maxBytes,
            long deadlineMs) throws Exception {
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int read;
        while ((read = in.read(buffer)) != -1) {
            out.write(buffer, 0, read);
            if (out.size() > maxBytes) {
                // Never hand back a silently truncated page: the
                // parsers would treat it as empty/garbled data.
                throw new java.io.IOException(
                        "response over " + maxBytes + " bytes");
            }
            if (System.currentTimeMillis() > deadlineMs) {
                throw new java.io.IOException(
                        "fetch deadline exceeded");
            }
        }
        return out.toByteArray();
    }
}
