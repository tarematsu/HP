package com.tarematsu.news;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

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
    private static final String RSS_URL =
            "https://news.yahoo.co.jp/rss/topics/top-picks.xml";
    private static final int MAX_ARTICLES = 300;
    private static final int FETCH_ARTICLES = 30;
    private static final long MAX_AGE_MS = 30L * 24 * 60 * 60 * 1000;
    /** Comments prefetched per article at refresh time (popular first). */
    static final int PREFETCH_COMMENTS = 50;
    /** Extra comments fetched per tap of the "コメント追加取得" button. */
    static final int MORE_COMMENTS = 50;
    private static final int COMMENTS_PER_PAGE = 10;
    private static final String UA =
            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 "
                    + "(KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";

    private NewsStore() {}

    static File dir(Context context) {
        File dir = new File(context.getFilesDir(), "news");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    static File imageFile(Context context, String name) {
        return new File(new File(dir(context), "img"), name);
    }

    static synchronized JSONArray load(Context context) {
        JSONObject root = loadRoot(context);
        JSONArray articles = root.optJSONArray("articles");
        if (articles == null) return new JSONArray();
        // Clean boilerplate out of articles cached by older versions and
        // persist the cleaned copy so it stays gone offline.
        boolean changed = false;
        for (int i = 0; i < articles.length(); i++) {
            JSONObject article = articles.optJSONObject(i);
            if (article == null) continue;
            String body = article.optString("body");
            String cleaned = cleanBody(body);
            if (!cleaned.equals(body)) {
                try {
                    article.put("body", cleaned);
                    changed = true;
                } catch (Exception ignored) {
                }
            }
        }
        if (changed) {
            try {
                writeStore(context, articles, root.optLong("fetchedAt", 0));
            } catch (Exception ignored) {
            }
        }
        return articles;
    }

    static synchronized long lastFetch(Context context) {
        return loadRoot(context).optLong("fetchedAt", 0);
    }

    private static JSONObject loadRoot(Context context) {
        try {
            File file = new File(dir(context), "articles.json");
            if (!file.exists()) return new JSONObject();
            String text = new String(readAll(new FileInputStream(file)),
                    StandardCharsets.UTF_8);
            return new JSONObject(text);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static void writeStore(Context context, JSONArray articles,
                                   long fetchedAt) throws Exception {
        JSONObject root = new JSONObject();
        root.put("fetchedAt", fetchedAt);
        root.put("articles", articles);
        File file = new File(dir(context), "articles.json");
        try (FileOutputStream os = new FileOutputStream(file)) {
            os.write(root.toString().getBytes(StandardCharsets.UTF_8));
        }
    }

    /** Fetches RSS + article bodies/images/comments. Returns article count. */
    static synchronized int refresh(Context context) throws Exception {
        String rss = fetchText(RSS_URL);
        List<JSONObject> items = parseRss(rss);
        JSONArray previous = load(context);
        JSONArray out = new JSONArray();
        long now = System.currentTimeMillis();
        int fetched = 0;
        for (JSONObject item : items) {
            if (fetched >= FETCH_ARTICLES) break;
            String url = item.optString("url");
            JSONObject cached = findByUrl(previous, url);
            if (cached != null && cached.optString("body").length() > 0) {
                // Top up comments for articles cached before comment
                // prefetching existed (or not yet at the prefetch target).
                if (needsCommentPrefetch(cached)) {
                    try {
                        fetchComments(cached, PREFETCH_COMMENTS);
                    } catch (Exception ignored) {
                    }
                }
                out.put(cached);
                fetched++;
                continue;
            }
            try {
                enrich(context, item);
            } catch (Exception ignored) {
                // Keep headline-only entry; body may load next refresh.
            }
            item.put("fetchedAt", now);
            out.put(item);
            fetched++;
        }
        // Keep still-fresh previous articles not in the current RSS.
        for (int i = 0; i < previous.length() && out.length() < MAX_ARTICLES; i++) {
            JSONObject old = previous.optJSONObject(i);
            if (old == null) continue;
            if (now - old.optLong("fetchedAt", 0) > MAX_AGE_MS) continue;
            if (findByUrl(out, old.optString("url")) == null) out.put(old);
        }
        writeStore(context, out, now);
        pruneImages(context, out);
        return out.length();
    }

    private static boolean needsCommentPrefetch(JSONObject article) {
        if (article.optBoolean("commentsExhausted", false)) return false;
        JSONArray comments = article.optJSONArray("comments");
        int have = comments == null ? 0 : comments.length();
        // Legacy cache entries have no commentPages field at all.
        return have < PREFETCH_COMMENTS
                && article.optInt("commentPages", 0)
                        < PREFETCH_COMMENTS / COMMENTS_PER_PAGE;
    }

    /**
     * Fetches the next batch of comments for one article (online),
     * appends them to the cached copy and persists it.
     * Returns how many new comments were added.
     */
    static synchronized int fetchMoreComments(Context context,
                                              JSONObject article)
            throws Exception {
        JSONArray comments = article.optJSONArray("comments");
        int before = comments == null ? 0 : comments.length();
        if (before == 0 && article.optBoolean("commentsExhausted", false)) {
            // Nothing was ever extracted; allow a fresh retry from page 1
            // instead of treating the article as fully fetched.
            article.put("commentPages", 0);
            article.put("commentsExhausted", false);
        }
        fetchComments(article, before + MORE_COMMENTS);
        JSONArray after = article.optJSONArray("comments");
        int added = (after == null ? 0 : after.length()) - before;
        // Persist into the stored list (matched by URL).
        JSONObject root = loadRoot(context);
        JSONArray stored = root.optJSONArray("articles");
        if (stored != null) {
            JSONObject match = findByUrl(stored, article.optString("url"));
            if (match != null && match != article) {
                match.put("comments", article.optJSONArray("comments"));
                match.put("commentCount", article.optInt("commentCount", 0));
                match.put("commentPages", article.optInt("commentPages", 0));
                match.put("commentsExhausted",
                        article.optBoolean("commentsExhausted", false));
            }
            writeStore(context, stored, root.optLong("fetchedAt", 0));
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
        String commentsUrl = item.optString("commentsUrl");
        if (commentsUrl.isEmpty()) {
            String url = item.optString("url");
            if (url.isEmpty()) return;
            commentsUrl = url + "/comments";
            item.put("commentsUrl", commentsUrl);
        }
        JSONArray comments = item.optJSONArray("comments");
        if (comments == null) comments = new JSONArray();
        // Normalize legacy string comments to objects.
        comments = normalizeComments(comments);
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < comments.length(); i++) {
            JSONObject c = comments.optJSONObject(i);
            if (c != null) seen.add(commentKey(c));
        }
        int page = item.optInt("commentPages", 0);
        boolean exhausted = item.optBoolean("commentsExhausted", false);
        while (!exhausted && comments.length() < targetTotal) {
            page++;
            String pageUrl = commentsUrl
                    + (commentsUrl.contains("?") ? "&" : "?")
                    + "order=recommended&page=" + page;
            String html = fetchText(pageUrl);
            int count = extractCommentCount(html);
            if (count > item.optInt("commentCount", 0)) {
                item.put("commentCount", count);
            }
            List<JSONObject> found = extractComments(html);
            int added = 0;
            for (JSONObject c : found) {
                if (seen.add(commentKey(c))) {
                    comments.put(c);
                    added++;
                }
            }
            item.put("commentPages", page);
            if (added == 0) exhausted = true;
            int total = item.optInt("commentCount", 0);
            if (total > 0 && comments.length() >= total) exhausted = true;
            if (!exhausted && comments.length() < targetTotal) {
                Thread.sleep(150); // be gentle between pages
            }
        }
        item.put("comments", comments);
        item.put("commentsExhausted", exhausted);
        if (item.optInt("commentCount", 0) < comments.length()) {
            item.put("commentCount", comments.length());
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
        for (int i = 0; i < array.length(); i++) {
            JSONObject o = array.optJSONObject(i);
            if (o != null && url.equals(o.optString("url"))) return o;
        }
        return null;
    }

    private static List<JSONObject> parseRss(String rss) throws Exception {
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
                    : link;
            JSONObject item = new JSONObject();
            item.put("title", unescape(title));
            item.put("url", url);
            item.put("commentsUrl", comments);
            item.put("pubDate", pubDate);
            item.put("pubEpoch", parsePubDate(pubDate));
            item.put("source", "");
            item.put("body", "");
            item.put("image", "");
            item.put("videoUrl", "");
            item.put("comments", new JSONArray());
            item.put("commentCount", 0);
            item.put("commentPages", 0);
            item.put("commentsExhausted", false);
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

    private static void enrich(Context context, JSONObject item) throws Exception {
        String html = fetchText(item.optString("url"));
        String image = meta(html, "og:image");
        String video = meta(html, "og:video");
        if (video.isEmpty()) video = meta(html, "og:video:url");
        item.put("body", extractBody(html));
        item.put("videoUrl", video);
        String source = extractSource(html, item.optString("title"));
        if (!source.isEmpty()) item.put("source", source);
        int count = extractCommentCount(html);
        if (count > 0) item.put("commentCount", count);
        if (!image.isEmpty()) {
            String name = sha1(image) + ".img";
            File file = imageFile(context, name);
            if (!file.exists()) {
                file.getParentFile().mkdirs();
                byte[] bytes = fetchBytes(image, 2 * 1024 * 1024);
                try (FileOutputStream os = new FileOutputStream(file)) {
                    os.write(bytes);
                }
            }
            item.put("image", name);
        }
        // Prefetch the most popular comments for offline reading.
        try {
            fetchComments(item, PREFETCH_COMMENTS);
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

    private static String extractBody(String html) {
        // Drop <noscript> blocks first: that is where the
        // "JavaScriptの設定を有効にしてください" boilerplate lives.
        String cleaned = html.replaceAll(
                "(?is)<noscript[^>]*>.*?</noscript>", " ");
        // Article body paragraphs; fall back to all long paragraphs.
        StringBuilder sb = new StringBuilder();
        Matcher m = Pattern.compile("<p[^>]*>(.*?)</p>", Pattern.DOTALL)
                .matcher(cleaned);
        while (m.find() && sb.length() < 20000) {
            String text = stripTags(m.group(1)).trim();
            if (text.length() >= 30 && !isBoilerplate(text)) {
                if (sb.length() > 0) sb.append("\n\n");
                sb.append(text);
            }
        }
        return cleanBody(sb.toString());
    }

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
            String p = paragraph.trim();
            if (p.isEmpty() || isBoilerplate(p)) continue;
            if (sb.length() > 0) sb.append("\n\n");
            sb.append(p);
        }
        return sb.toString().trim();
    }

    private static boolean isBoilerplate(String text) {
        if (text.contains("JavaScriptの設定")
                || text.contains("JavaScriptを有効")
                || text.contains("すべての機能を利用するためには")
                || text.contains("Cookieの設定を有効")
                || text.contains("ブラウザの設定でJavaScript")) {
            return true;
        }
        // Author line, e.g. "西山守桜美林大学准教授/コンサルタント"
        // + "フォロー12/18(金) 8:17（写真:…）".
        return text.length() < 150
                && text.contains("フォロー")
                && Pattern.compile("\\d{1,2}/\\d{1,2}\\([日月火水木金土]\\)")
                        .matcher(text).find();
    }

    /** Total comment count as shown on the original pages, or 0. */
    static int extractCommentCount(String html) {
        int best = 0;
        String[] patterns = {
            "\"(?:commentCount|commentsCount|totalCommentCount"
                    + "|commentTotalCount)\"\\s*:\\s*(\\d+)",
            "コメント\\s*[（(]?\\s*([0-9,]+)\\s*件",
            "([0-9,]+)\\s*件のコメント",
            "ヤフコメ\\s*[（(]?\\s*([0-9,]+)\\s*件",
        };
        for (String pattern : patterns) {
            Matcher m = Pattern.compile(pattern).matcher(html);
            while (m.find()) {
                try {
                    int value = Integer.parseInt(
                            m.group(1).replace(",", ""));
                    if (value > best) best = value;
                } catch (NumberFormatException ignored) {
                }
            }
        }
        return best;
    }

    /**
     * Extracts comments from a comments page. Tries, in order: embedded
     * JSON state (__NEXT_DATA__ and similar), JSON string fields, and
     * comment-class HTML paragraphs. Best-effort by design.
     */
    static List<JSONObject> extractComments(String html) {
        List<JSONObject> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        // 1) Embedded JSON state.
        Matcher scripts = Pattern.compile(
                "<script[^>]*>(\\{.*?\\})</script>", Pattern.DOTALL)
                .matcher(html);
        while (scripts.find() && out.size() < 100) {
            try {
                JSONObject json = new JSONObject(scripts.group(1));
                collectComments(json, out, seen, 0);
            } catch (Exception ignored) {
            }
        }
        if (!out.isEmpty()) return out;
        // 2) JSON string fields anywhere in the page.
        Matcher fields = Pattern.compile(
                "\"(?:comment|commentBody|commentText)\"\\s*:\\s*"
                        + "\"((?:\\\\.|[^\"\\\\]){5,2000})\"").matcher(html);
        while (fields.find() && out.size() < 100) {
            addComment(out, seen, "", "", decodeJsonString(fields.group(1)),
                    0, 0, 0);
        }
        if (!out.isEmpty()) return out;
        // 3) HTML paragraphs whose class mentions comments.
        Matcher paras = Pattern.compile(
                "<p[^>]*class=\"[^\"]*[Cc]omment[^\"]*\"[^>]*>(.*?)</p>",
                Pattern.DOTALL).matcher(html);
        while (paras.find() && out.size() < 100) {
            String text = stripTags(paras.group(1)).trim();
            if (text.length() >= 5) {
                addComment(out, seen, "", "", text, 0, 0, 0);
            }
        }
        return out;
    }

    /** Recursively collects comment-like objects from embedded JSON. */
    private static void collectComments(Object node, List<JSONObject> out,
                                        Set<String> seen, int depth) {
        if (depth > 12 || out.size() >= 100) return;
        if (node instanceof JSONArray) {
            JSONArray array = (JSONArray) node;
            for (int i = 0; i < array.length(); i++) {
                collectComments(array.opt(i), out, seen, depth + 1);
            }
            return;
        }
        if (!(node instanceof JSONObject)) return;
        JSONObject obj = (JSONObject) node;
        String text = firstString(obj,
                "comment", "commentBody", "commentText", "body", "text");
        boolean commentLike = text.length() >= 5
                && (hasAny(obj, "userName", "nickname", "authorName",
                        "displayName", "user", "author")
                    || hasAny(obj, "goodCount", "agreeCount", "likeCount",
                        "positiveCount", "replyCount", "reactions")
                    || hasAny(obj, "postedAt", "createdAt", "commentedAt"));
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
            String time = firstString(obj, "postedAt", "createdAt",
                    "commentedAt", "time", "date");
            addComment(out, seen, name, formatTime(time),
                    stripTags(text).trim(),
                    firstInt(obj, "goodCount", "agreeCount", "likeCount",
                            "positiveCount"),
                    firstInt(obj, "badCount", "disagreeCount",
                            "negativeCount"),
                    firstInt(obj, "replyCount", "repliesCount"));
        }
        Iterator<String> keys = obj.keys();
        while (keys.hasNext()) {
            collectComments(obj.opt(keys.next()), out, seen, depth + 1);
        }
    }

    private static void addComment(List<JSONObject> out, Set<String> seen,
                                   String name, String time, String text,
                                   int good, int bad, int reply) {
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
            c.put("bad", bad);
            c.put("reply", reply);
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
        File imgDir = new File(dir(context), "img");
        File[] files = imgDir.listFiles();
        if (files == null) return;
        List<String> keep = new ArrayList<>();
        for (int i = 0; i < articles.length(); i++) {
            JSONObject o = articles.optJSONObject(i);
            if (o != null && !o.optString("image").isEmpty()) {
                keep.add(o.optString("image"));
            }
        }
        for (File file : files) {
            if (!keep.contains(file.getName())) file.delete();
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

    private static String unescape(String text) {
        return text.replace("&amp;", "&").replace("&lt;", "<")
                .replace("&gt;", ">").replace("&quot;", "\"")
                .replace("&#39;", "'").replace("&nbsp;", " ");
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
        return new String(fetchBytes(url, 4 * 1024 * 1024),
                StandardCharsets.UTF_8);
    }

    private static byte[] fetchBytes(String url, int maxBytes) throws Exception {
        HttpURLConnection conn =
                (HttpURLConnection) new URL(url).openConnection();
        conn.setRequestProperty("User-Agent", UA);
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(15000);
        conn.setInstanceFollowRedirects(true);
        try (InputStream in = conn.getInputStream()) {
            return readAll(in, maxBytes);
        } finally {
            conn.disconnect();
        }
    }

    private static byte[] readAll(InputStream in) throws Exception {
        return readAll(in, Integer.MAX_VALUE);
    }

    private static byte[] readAll(InputStream in, int maxBytes) throws Exception {
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int read;
        while ((read = in.read(buffer)) != -1) {
            out.write(buffer, 0, read);
            if (out.size() > maxBytes) break;
        }
        return out.toByteArray();
    }
}
