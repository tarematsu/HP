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
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Yahoo!ニュース top-picks RSS + article pages, cached to local storage
 * for offline viewing. Articles older than 30 days (or beyond 300 items)
 * and their images are deleted on refresh.
 */
final class NewsStore {
    private static final String RSS_URL =
            "https://news.yahoo.co.jp/rss/topics/top-picks.xml";
    private static final int MAX_ARTICLES = 300;
    private static final int FETCH_ARTICLES = 30;
    private static final long MAX_AGE_MS = 30L * 24 * 60 * 60 * 1000;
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
        try {
            File file = new File(dir(context), "articles.json");
            if (!file.exists()) return new JSONArray();
            String text = new String(readAll(new FileInputStream(file)),
                    StandardCharsets.UTF_8);
            return new JSONObject(text).optJSONArray("articles") == null
                    ? new JSONArray()
                    : new JSONObject(text).getJSONArray("articles");
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    static synchronized long lastFetch(Context context) {
        try {
            File file = new File(dir(context), "articles.json");
            if (!file.exists()) return 0;
            String text = new String(readAll(new FileInputStream(file)),
                    StandardCharsets.UTF_8);
            return new JSONObject(text).optLong("fetchedAt", 0);
        } catch (Exception e) {
            return 0;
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
        JSONObject root = new JSONObject();
        root.put("fetchedAt", now);
        root.put("articles", out);
        File file = new File(dir(context), "articles.json");
        try (FileOutputStream os = new FileOutputStream(file)) {
            os.write(root.toString().getBytes(StandardCharsets.UTF_8));
        }
        pruneImages(context, out);
        return out.length();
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
            item.put("body", "");
            item.put("image", "");
            item.put("videoUrl", "");
            item.put("comments", new JSONArray());
            items.add(item);
        }
        return items;
    }

    private static void enrich(Context context, JSONObject item) throws Exception {
        String html = fetchText(item.optString("url"));
        String image = meta(html, "og:image");
        String video = meta(html, "og:video");
        if (video.isEmpty()) video = meta(html, "og:video:url");
        item.put("body", extractBody(html));
        item.put("videoUrl", video);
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
        // Comments: best-effort text extraction from the comments page.
        try {
            String commentsUrl = item.optString("commentsUrl");
            if (!commentsUrl.isEmpty()) {
                String page = fetchText(commentsUrl);
                item.put("comments", extractComments(page));
            }
        } catch (Exception ignored) {
        }
    }

    private static String extractBody(String html) {
        // Article body paragraphs; fall back to all long paragraphs.
        StringBuilder sb = new StringBuilder();
        Matcher m = Pattern.compile("<p[^>]*>(.*?)</p>", Pattern.DOTALL)
                .matcher(html);
        while (m.find() && sb.length() < 20000) {
            String text = stripTags(m.group(1)).trim();
            if (text.length() >= 30) {
                if (sb.length() > 0) sb.append("\n\n");
                sb.append(text);
            }
        }
        return sb.toString();
    }

    private static JSONArray extractComments(String html) {
        JSONArray out = new JSONArray();
        // Comment bodies appear as long text nodes; keep a bounded sample.
        Matcher m = Pattern.compile(
                "\"comment\"\\s*:\\s*\"([^\"]{10,500})\"").matcher(html);
        while (m.find() && out.length() < 20) {
            try {
                out.put(unescapeJson(m.group(1)));
            } catch (Exception ignored) {
            }
        }
        return out;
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
        return unescape(html.replaceAll("<[^>]+>", ""));
    }

    private static String unescape(String text) {
        return text.replace("&amp;", "&").replace("&lt;", "<")
                .replace("&gt;", ">").replace("&quot;", "\"")
                .replace("&#39;", "'").replace("&nbsp;", " ");
    }

    private static String unescapeJson(String text) {
        return text.replace("\\n", "\n").replace("\\\"", "\"")
                .replace("\\\\", "\\");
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
